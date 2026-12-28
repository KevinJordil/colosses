import * as THREE from 'three';
import { Half } from './half';
import { heightAt } from './terrain';
import { decals, decalsLoom, glow, glowLoom, grit, gritLoom, loomDepth, loomFlow, loomPast, loomShadow, loomSlots, OVERLAY } from './materials';
import { Welder } from './weld';

/**
 * Le métier à tisser. Une machine, c'est deux cents morceaux qui bougent chacun à leur façon, donc deux cents appels de dessin,
 * à chaque passe. Ici, leurs triangles sont recopiés bout à bout dans quelques grandes pièces (des toiles) ; la carte graphique lit
 * la place de chaque morceau dans une petite texture remplie à chaque image. Même image, dix fois moins d'appels.
 *
 * Rien ne change pour le jeu : les morceaux d'origine restent dans la scène, bougent, se cachent et se détachent comme avant.
 * Ils ne sont simplement plus dessinés eux-mêmes tant qu'une toile les montre.
 */

/** Sommets par toile : au-delà, la copie et l'envoi se sentiraient. */
const MOST = 110_000;
/** Images sans nouveau morceau avant de tisser : pendant une croissance, il en arrive sans arrêt. */
const CALM = 24;
/** Ce qui se tisse : la tôle, ce qui brille, et les pochoirs. */
interface Fabric {
  material: THREE.Material;
  /** `half` : rangé sur deux octets (half.ts). */
  kinds: [name: string, size: number, half?: true][];
  /** Fait et reçoit des ombres. */
  solid: boolean;
  /** Passe aussi dans la pré-passe de profondeur. */
  deep: boolean;
  mask: number;
}
const FABRICS = new Map<THREE.Material, Fabric>([
  [grit, { material: gritLoom, kinds: [['position', 3], ['normal', 3, true], ['color', 3, true], ['aSurf', 4, true], ['aEdge', 4, true]], solid: true, deep: true, mask: 1 }],
  [glow, { material: glowLoom, kinds: [['position', 3], ['color', 3]], solid: false, deep: true, mask: 1 }],
  [decals, { material: decalsLoom, kinds: [['position', 3], ['normal', 3], ['uv', 2]], solid: false, deep: false, mask: 1 << OVERLAY }],
]);
/** Matrices par ligne de texture, et lignes. */
const ROW = loomSlots.width / 4;
const SLOTS = ROW * loomSlots.height;

/** Le calque d'un morceau tissé : il garde sa valeur, que ses copies reprennent, mais ne se montre plus. */
export class Woven extends THREE.Layers {
  override test() {
    return false;
  }
}

interface Part {
  mesh: THREE.Mesh;
  stuff: THREE.Material;
  geometry: THREE.BufferGeometry;
  /** Sa place dans la texture des matrices. */
  slot: number;
  verts: number;
  seen: number;
  shown: boolean;
  layers: THREE.Layers;
  centre: THREE.Vector3;
  radius: number;
  /** Place qu'il occupait avant de partir. */
  gone: number;
}

/** Une toile : des morceaux fondus en un seul dessin. */
export class Sheet {
  readonly mesh: THREE.Mesh;
  /** La même, pour la passe de profondeur. */
  readonly pre: THREE.Mesh;
  /** Et pour l'image des vitesses (blur.ts). */
  readonly flow: THREE.Mesh;
  readonly geometry = new THREE.BufferGeometry();
  /** Taille de chaque forme, de la plus grande à la plus petite, et où elle finit dans l'index : de loin, on s'arrête plus tôt. */
  private sizes: Float32Array;
  private ends: Uint32Array;

  constructor(readonly parts: Part[], readonly verts: number, readonly stuff: THREE.Material, readonly view: View) {
    const fabric = FABRICS.get(stuff)!;
    const { geometry } = this;
    const slots = new Uint16Array(verts);
    const shapes: { from: number; count: number; size: number }[] = [];
    let at = 0;
    for (const part of parts) {
      slots.fill(part.slot, at, at + part.verts);
      const e = part.mesh.matrixWorld.elements;
      const scale = Math.hypot(e[0], e[1], e[2]);
      const p = part.geometry.getAttribute('position').array as Float32Array;
      const counts: ArrayLike<number> = part.geometry.userData.counts ?? [part.verts];
      let from = 0;
      for (let k = 0; k < counts.length; k++) {
        const count = counts[k];
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = from * 3, end = (from + count) * 3; i < end; i += 3) {
          const x = p[i], y = p[i + 1], z = p[i + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
        shapes.push({ from: at + from, count, size: Math.hypot(x1 - x0, y1 - y0, z1 - z0) * scale });
        from += count;
      }
      at += part.verts;
    }
    for (const [name, n, half] of fabric.kinds) {
      const all = new (half ? Half : Float32Array)(verts * n);
      let i = 0;
      for (const { geometry: g, verts: v } of parts) {
        const attribute = g.getAttribute(name) as THREE.BufferAttribute;
        all.set(attribute.array, i);
        // L'original lit désormais dans la toile : une seule copie en mémoire.
        attribute.array = all.subarray(i, i + v * n);
        i += v * n;
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(all, n));
    }
    const welder = new Welder(fabric.kinds.map(([name]) => geometry.getAttribute(name) as THREE.BufferAttribute));
    geometry.setAttribute('aPart', new THREE.BufferAttribute(slots, 1));
    shapes.sort((a, b) => b.size - a.size);
    const index = new Uint32Array(verts);
    this.sizes = new Float32Array(shapes.length);
    this.ends = new Uint32Array(shapes.length);
    let w = 0;
    shapes.forEach(({ from, count, size }, k) => {
      w = welder.shape(index, w, from, count);
      this.sizes[k] = size;
      this.ends[k] = w;
    });
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere();

    this.mesh = new THREE.Mesh(geometry, fabric.material);
    this.pre = new THREE.Mesh(geometry, loomDepth);
    this.flow = new THREE.Mesh(geometry, loomFlow);
    this.flow.visible = false;
    this.mesh.castShadow = this.mesh.receiveShadow = fabric.solid;
    this.mesh.customDepthMaterial = loomShadow;
    this.mesh.layers.set(OVERLAY);
    if (!fabric.deep) this.pre.layers.mask = this.flow.layers.mask = 0;
    for (const m of [this.mesh, this.pre, this.flow]) {
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
      // La pré-passe ne sert qu'aux creux et aux contacts : un boulon de trois pixels n'y change rien.
      const spare = m === this.pre ? 3 : m === this.flow ? 5 : 1;
      m.onBeforeRender = () => this.cut(this.finest() * spare);
    }
    this.mesh.onBeforeShadow = () => this.cut(this.view.shade * 3);
    // Les originaux ne sont plus dessinés : la carte graphique peut les oublier.
    for (const p of parts) p.geometry.dispose();
  }

  /** Sous cette taille, à cette distance, une forme ne remplit même plus un pixel. */
  private finest() {
    const { center, radius } = this.geometry.boundingSphere!;
    return Math.max(this.view.floor, Math.max(0, center.distanceTo(this.view.eye) - radius) * this.view.pixel);
  }

  private cut(least: number) {
    const { sizes, ends } = this;
    let [lo, hi] = [0, sizes.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sizes[mid] >= least) lo = mid + 1;
      else hi = mid;
    }
    this.geometry.setDrawRange(0, lo ? ends[lo - 1] : 0);
  }

  free() {
    this.mesh.removeFromParent();
    this.pre.removeFromParent();
    this.flow.removeFromParent();
    this.geometry.dispose();
  }
}

/** Ce qu'il faut savoir du regard pour écarter ce qui ne se verrait pas. */
interface View {
  eye: THREE.Vector3;
  /** Taille d'un détail visible, en mètres par mètre de distance. */
  pixel: number;
  /** Dans l'eau du Miroir : la plus petite forme à dessiner, en mètres, même tout près. Zéro ailleurs. */
  floor: number;
  /** Plus petit détail qui laisse une ombre. */
  shade: number;
}

class Cloth {
  readonly parts = new Map<THREE.Mesh, Part>();
  sheets: Sheet[] = [];
  fresh: THREE.Mesh[] = [];
  count = 0;
  calm = 0;
  used = 0;
  /** À l'écran, ou assez près pour y jeter une ombre. */
  near = true;
  /** Ses dessins en série de cette image : patins, godets. */
  rows: THREE.InstancedMesh[] = [];
  /** Hauteur du sable dessous : la poussière monte depuis là. */
  sand = 0;
  constructor(readonly root: THREE.Object3D) {}
}

/** Une machine à dessiner, et la sphère qui la contient. */
export interface Actor {
  root: THREE.Object3D;
  at: THREE.Vector3;
  reach: number;
}

/** Ce qui est dessiné en série (équipage, patins, maillons) n'est jamais trié par three.js : on le saute quand sa machine est hors champ. */
class Shy extends THREE.Layers {
  constructor(private cloth: Cloth, mask: number) {
    super();
    this.mask = mask;
  }
  test(layers: THREE.Layers) {
    return this.cloth.near && super.test(layers);
  }
}

export class Loom {
  readonly group = new THREE.Group();
  /** Les mêmes toiles, sans matière, pour la pré-passe de profondeur. Une scène à part : la parcourir ne coûte rien. */
  readonly depths = new THREE.Scene();
  /** Et une troisième fois, pour l'image des vitesses : vide de tout travail tant que `trace` n'est pas appelé. */
  readonly flows = new THREE.Scene();
  readonly view: View = { eye: new THREE.Vector3(), pixel: 0, floor: 0, shade: 0 };
  /** Pour comparer : sans le métier, tout se dessine comme avant. */
  enabled = true;
  private cloths = new Map<THREE.Object3D, Cloth>();
  /** Tissées d'avance, pour des corps encore en construction. */
  private ahead: Cloth[] = [];
  private stamp = 0;
  private free: number[] = [];
  private top = 0;
  private data = loomSlots.image.data as Float32Array;
  /** Les places de l'image d'avant ; rien tant que le flou de mouvement est éteint. */
  private past: Float32Array | null = null;
  private base = new THREE.Matrix4();
  private box = new THREE.Box3();
  private c = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  private sights = [new THREE.Frustum(), new THREE.Frustum(), new THREE.Frustum()];
  /** Au chargement : tisse tout de suite, pour que ses matières soient prêtes. */
  hurry = false;
  /** Déjà une toile tissée à cette image. */
  private busy = false;

  constructor() {
    this.group.matrixWorldAutoUpdate = this.depths.matrixWorldAutoUpdate = this.flows.matrixWorldAutoUpdate = false;
  }

  /** Juste avant de dessiner, une fois toutes les matrices à jour. */
  weave(actors: Iterable<Actor>, camera: THREE.Camera, light: THREE.Camera, glass?: THREE.Camera) {
    this.stamp++;
    this.busy = false;
    const { ball, sights } = this;
    // Sans eau à l'image, son regard est celui de la caméra.
    [camera, light, glass ?? camera].forEach((c, i) => sights[i].setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)));
    for (const { root, at, reach } of actors) {
      if (!this.enabled) break;
      let cloth = this.cloths.get(root);
      if (!cloth) this.cloths.set(root, (cloth = new Cloth(root)));
      cloth.used = this.stamp;
      cloth.sand = heightAt(at.x, at.z);
      ball.center.copy(at);
      ball.radius = reach;
      cloth.near = sights.some((s) => s.intersectsSphere(ball));
      this.follow(cloth);
    }
    for (const cloth of [...this.cloths.values()]) if (cloth.used !== this.stamp) this.drop(cloth);
    // Un corps abandonné en route, ou dont la machine n'est plus là.
    for (const a of [...this.ahead]) if (!this.enabled || !a.root.children.length || a.root.userData.scrapped) {
      this.ahead.splice(this.ahead.indexOf(a), 1);
      this.drop(a);
    }
    if (!this.top) return;
    loomSlots.clearUpdateRanges();
    for (let i = 0; i < this.top; i += ROW) loomSlots.addUpdateRange(i * 16, Math.min(ROW, this.top - i) * 16);
    loomSlots.needsUpdate = true;
  }

  /**
   * Où était chaque morceau dans l'image d'avant, pour en tirer sa vitesse. À appeler après `weave`, une fois par image dessinée.
   * `now`, `was` : du monde à l'image, maintenant et avant. `held` : la machine que la caméra suit ; `ride` : ce que sa caisse a fait depuis.
   * Elle, on ne compte que ce qui tourne ou bat par rapport à sa caisse. `most` : au-delà de ce trajet, c'est une téléportation.
   */
  trace(now: THREE.Matrix4, was: THREE.Matrix4, held: THREE.Object3D | null, ride: THREE.Matrix4, most: number) {
    const { data, base } = this, out = loomPast.image.data as Float32Array;
    const fresh = !this.past;
    const past = (this.past ??= new Float32Array(data.length));
    let any = false;
    for (const { root, sheets, near } of this.cloths.values()) {
      const own = root === held;
      if (own) base.multiplyMatrices(now, ride);
      else base.copy(was);
      const b = base.elements, still = (own ? now : was).elements;
      for (const sheet of sheets) {
        let stirs = own;
        if (near && !fresh && sheet.mesh.visible) for (const { slot, shown } of sheet.parts) {
          if (slot < 0 || !shown) continue;
          const i = slot * 16;
          const known = past[i + 15] !== 0 && Math.abs(past[i + 12] - data[i + 12]) + Math.abs(past[i + 13] - data[i + 13]) + Math.abs(past[i + 14] - data[i + 14]) < most;
          if (known && !stirs) for (let k = 0; k < 15; k++) if (k !== 3 && Math.abs(past[i + k] - data[i + k]) > 2e-4) {
            stirs = true;
            break;
          }
          const m = known ? b : still, p = known ? past : data;
          for (let c = 0; c < 4; c++) {
            const j = i + c * 4, x = p[j], y = p[j + 1], z = p[j + 2], w = c === 3 ? 1 : 0;
            for (let l = 0; l < 4; l++) out[j + l] = m[l] * x + m[4 + l] * y + m[8 + l] * z + m[12 + l] * w;
          }
        }
        any ||= stirs && !own;
        sheet.flow.visible = stirs && near && !fresh && sheet.mesh.visible;
      }
    }
    past.set(this.top ? data.subarray(0, this.top * 16) : data);
    if (fresh || !this.top) return false;
    loomPast.clearUpdateRanges();
    for (let i = 0; i < this.top; i += ROW) loomPast.addUpdateRange(i * 16, Math.min(ROW, this.top - i) * 16);
    loomPast.needsUpdate = true;
    return any;
  }
  /** Le flou s'éteint, ou l'image a sauté : on ne sait plus rien d'avant. */
  forget() {
    this.past = null;
  }
  /** Ce qui se dessine en série sur les machines visibles, et sur laquelle. */
  *rows(): Generator<[THREE.InstancedMesh, THREE.Object3D]> {
    for (const { root, near, rows } of this.cloths.values()) if (near) for (const m of rows) yield [m, root];
  }

  /**
   * Tisse un corps qui n'est pas encore dans la scène, une toile par étape. Le jour où il prend sa place, tout est déjà sur la carte
   * graphique : le changement ne coûte rien. `root` se vide quand ses enfants passent sur la vraie machine.
   */
  *prepare(root: THREE.Object3D) {
    if (!this.enabled) return;
    root.updateMatrixWorld(true);
    const cloth = new Cloth(root);
    const list: THREE.Mesh[] = [];
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      if ((o as THREE.Mesh).isMesh && fits(o as THREE.Mesh)) list.push(o as THREE.Mesh);
      o.children.forEach(visit);
    };
    visit(root);
    this.ahead.push(cloth);
    yield;
    for (const stuff of FABRICS.keys()) for (let left = list.filter((m) => m.material === stuff); left.length > 1; left = left.filter((m) => !cloth.parts.has(m))) {
      const size = cloth.sheets.length;
      this.knit(cloth, stuff, left.map((mesh) => this.part(mesh)));
      const sheet = cloth.sheets[size];
      if (!sheet) break;
      // Envoyée à la carte graphique dès la prochaine image, sans rien montrer.
      for (const p of sheet.parts) this.data.fill(0, p.slot * 16, p.slot * 16 + 16);
      sheet.mesh.frustumCulled = false;
      yield;
    }
  }

  /** Le corps préparé est arrivé : ses toiles sont à cette machine. */
  private claim(cloth: Cloth) {
    for (const a of this.ahead) {
      const [first] = a.parts.keys();
      if (!first || !within(first, cloth.root)) continue;
      for (const [mesh, part] of a.parts) cloth.parts.set(mesh, part);
      for (const sheet of a.sheets) sheet.mesh.frustumCulled = true;
      cloth.sheets.push(...a.sheets);
      this.ahead.splice(this.ahead.indexOf(a), 1);
      return;
    }
  }

  private follow(cloth: Cloth) {
    if (this.ahead.length) this.claim(cloth);
    const { parts, fresh } = cloth;
    fresh.length = cloth.rows.length = 0;
    this.visit(cloth.root, cloth);
    for (const part of parts.values()) if (part.seen !== this.stamp) {
      if (!within(part.mesh, cloth.root) || part.mesh.geometry !== part.geometry || part.mesh.material !== part.stuff) this.release(cloth, part);
      else if (part.shown) {
        part.shown = false;
        this.data.fill(0, part.slot * 16, part.slot * 16 + 16);
      }
    }
    for (const sheet of [...cloth.sheets]) {
      const live = sheet.parts.filter((p) => p.slot >= 0);
      if (!live.length) this.unpick(cloth, sheet);
      else this.surround(sheet, live);
    }
    // On attend que plus rien n'arrive, puis on tisse, une toile par image au plus.
    cloth.calm = fresh.length === cloth.count ? cloth.calm + 1 : 0;
    cloth.count = fresh.length;
    if (!this.hurry && (cloth.calm < CALM || this.busy)) return;
    // Une matière à la fois.
    for (const stuff of FABRICS.keys()) {
      const alike = fresh.filter((m) => m.material === stuff);
      if (alike.length > 1) return this.knit(cloth, stuff, alike.map((mesh) => this.part(mesh)));
    }
    this.tidy(cloth);
  }

  private visit(o: THREE.Object3D, cloth: Cloth) {
    if (!o.visible) return;
    if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      const part = cloth.parts.get(mesh);
      if (part) {
        if (mesh.geometry === part.geometry && mesh.material === part.stuff) {
          part.seen = this.stamp;
          part.shown = true;
          this.data.set(mesh.matrixWorld.elements, part.slot * 16);
          this.data[part.slot * 16 + 3] = cloth.sand;
        }
      } else if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        if (!(mesh.layers instanceof Shy)) mesh.layers = new Shy(cloth, mesh.layers.mask);
        if (mesh.material === grit) cloth.rows.push(mesh as THREE.InstancedMesh);
      } else if (fits(mesh)) cloth.fresh.push(mesh);
    }
    for (const child of o.children) this.visit(child, cloth);
  }

  private part(mesh: THREE.Mesh): Part {
    const { geometry, layers } = mesh;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    return { mesh, stuff: mesh.material as THREE.Material, geometry, slot: -1, verts: geometry.getAttribute('position').count, seen: this.stamp, shown: true, layers, centre: center, radius, gone: -1 };
  }

  /** Fond ces morceaux en une toile ; ce qui déborde attend l'image suivante. */
  private knit(cloth: Cloth, stuff: THREE.Material, list: Part[]) {
    const taken: Part[] = [];
    let verts = 0;
    for (const p of list) {
      if (taken.length && verts + p.verts > MOST) continue;
      if (p.slot < 0) {
        const slot = this.free.pop() ?? (this.top < SLOTS ? this.top++ : -1);
        if (slot < 0) break;
        p.slot = slot;
        if (this.past) this.past[slot * 16 + 15] = 0;
      }
      taken.push(p);
      verts += p.verts;
    }
    if (!taken.length) return;
    this.busy = true;
    const sheet = new Sheet(taken, verts, stuff, this.view);
    for (const p of taken) {
      this.data.set(p.mesh.matrixWorld.elements, p.slot * 16);
      this.data[p.slot * 16 + 3] = cloth.sand;
      if (!(p.mesh.layers instanceof Woven)) {
        const hidden = new Woven();
        hidden.mask = p.layers.mask;
        p.mesh.layers = hidden;
      }
      cloth.parts.set(p.mesh, p);
    }
    this.surround(sheet, taken);
    cloth.sheets.push(sheet);
    // Le reste suit dès l'image d'après.
    cloth.count = Math.max(0, cloth.fresh.length - taken.length);
    cloth.calm = CALM;
    this.group.add(sheet.mesh);
    this.depths.add(sheet.pre);
    this.flows.add(sheet.flow);
  }

  /** Les petites toiles des pièces soudées une par une finissent dans une seule. */
  private tidy(cloth: Cloth) {
    for (const stuff of FABRICS.keys()) if (this.gather(cloth, stuff)) return;
  }
  private gather(cloth: Cloth, stuff: THREE.Material) {
    const small = cloth.sheets.filter((s) => s.stuff === stuff).filter((s) => s.verts < MOST * 0.4 || s.parts.reduce((n, p) => n + (p.slot < 0 ? p.verts : 0), 0) > s.verts * 0.4);
    if (small.length < 3) return false;
    const [a, b, ...rest] = small.sort((s, t) => s.verts - t.verts);
    const batch = [a, b];
    let verts = a.verts + b.verts;
    for (const s of rest) if (verts + s.verts <= MOST) batch.push(s), (verts += s.verts);
    const live = batch.flatMap((s) => s.parts.filter((p) => p.slot >= 0));
    if (live.reduce((n, p) => n + p.verts, 0) > MOST) return false;
    for (const s of batch) this.unpick(cloth, s);
    this.knit(cloth, stuff, live);
    return true;
  }

  /** Où est la toile, pour ne pas la dessiner hors champ. */
  private surround(sheet: Sheet, live: Part[]) {
    const { box, c } = this;
    box.makeEmpty();
    let any = false;
    for (const p of live) {
      if (!p.shown) continue;
      any = true;
      const e = p.mesh.matrixWorld.elements;
      c.copy(p.centre).applyMatrix4(p.mesh.matrixWorld);
      const r = p.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
      const { min, max } = box;
      if (c.x - r < min.x) min.x = c.x - r; if (c.x + r > max.x) max.x = c.x + r;
      if (c.y - r < min.y) min.y = c.y - r; if (c.y + r > max.y) max.y = c.y + r;
      if (c.z - r < min.z) min.z = c.z - r; if (c.z + r > max.z) max.z = c.z + r;
    }
    sheet.mesh.visible = sheet.pre.visible = any;
    if (any) box.getBoundingSphere(sheet.geometry.boundingSphere!);
  }

  /** Rend un morceau à lui-même : il est parti, ou il a changé. */
  private release(cloth: Cloth, part: Part) {
    cloth.parts.delete(part.mesh);
    if (part.mesh.layers instanceof Woven) {
      part.layers.mask = part.mesh.layers.mask;
      part.mesh.layers = part.layers;
    }
    this.data.fill(0, part.slot * 16, part.slot * 16 + 16);
    // La place ne resservira qu'une fois la toile défaite : ses sommets la lisent encore.
    part.shown = false;
    part.gone = part.slot;
    part.slot = -1;
  }

  private unpick(cloth: Cloth, sheet: Sheet) {
    cloth.sheets.splice(cloth.sheets.indexOf(sheet), 1);
    sheet.free();
    for (const p of sheet.parts) if (p.gone >= 0) this.free.push(p.gone);
  }

  private drop(cloth: Cloth) {
    cloth.near = true;
    for (const p of [...cloth.parts.values()]) this.release(cloth, p);
    for (const s of [...cloth.sheets]) this.unpick(cloth, s);
    this.cloths.delete(cloth.root);
  }

  /** Les toiles d'une machine, pour la montrer ailleurs que dans le désert ; la matière dit si c'est de la tôle ou de la lumière. */
  sheetsOf(root: THREE.Object3D): readonly Sheet[] {
    return this.cloths.get(root)?.sheets ?? [];
  }

  /** Pour les mesures. */
  get stats() {
    const sheets = [...this.cloths.values()].flatMap((c) => c.sheets);
    return { roots: this.cloths.size, sheets: sheets.length, parts: [...this.cloths.values()].reduce((n, c) => n + c.parts.size, 0), slots: this.top - this.free.length };
  }
}

/** Ce maillage peut-il être fondu avec d'autres ? */
function fits(mesh: THREE.Mesh) {
  const fabric = FABRICS.get(mesh.material as THREE.Material);
  if (!fabric || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.layers.mask !== fabric.mask || mesh.castShadow !== fabric.solid || mesh.renderOrder) return false;
  const { geometry } = mesh;
  return !geometry.index && fabric.kinds.every(([name, n, half]) => {
    const a = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
    return a?.itemSize === n && a.array instanceof (half ? Half : Float32Array);
  }) && mesh.matrixWorld.determinant() > 0;
}

function within(o: THREE.Object3D | null, root: THREE.Object3D) {
  while (o && o !== root) o = o.parent;
  return !!o;
}
