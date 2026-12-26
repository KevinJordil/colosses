import * as THREE from 'three';

/**
 * Ce qui ne bouge pas ne coûte rien. Le désert compte des milliers d'objets ; à chaque image, three.js recalcule la place de tous,
 * puis les parcourt un par un à chaque passe, même ceux qui ne se dessinent pas eux-mêmes (loom.ts, herd.ts).
 */

/** Position, rotation, taille et place dans le monde, telles qu'au dernier calcul. */
interface Placed extends THREE.Object3D {
  _placed?: Float64Array;
  _under?: THREE.Object3D | null;
  /** Caché pendant que son parent bougeait : sa place est à refaire quand il se remontre. */
  _late?: boolean;
}
const { updateMatrixWorld: PLAIN } = THREE.Object3D.prototype;
const { updateMatrixWorld: SKINNED } = THREE.SkinnedMesh.prototype;

/**
 * Comme `o.updateMatrixWorld()`, en sautant ce qui n'a pas bougé depuis la dernière fois.
 * `all` : aussi ce qui est caché, pour les règles, qui lisent des places. L'image s'en passe.
 */
export function settle(o: Placed, moved = false, all = false) {
  if (!all && !o.visible) {
    if (moved) o._late = true;
    return;
  }
  if (o._late) {
    moved = true;
    o._late = false;
  }
  const own = o.matrixAutoUpdate;
  let was = o._placed;
  const { x, y, z } = o.position;
  const q = o.quaternion;
  const s = o.scale;
  const w = o.matrixWorld.elements;
  // Ses propres mesures ont changé.
  const turned = !was || o.matrixWorldNeedsUpdate || was[0] !== x || was[1] !== y || was[2] !== z || was[3] !== q.x || was[4] !== q.y || was[5] !== q.z || was[6] !== q.w || was[7] !== s.x || was[8] !== s.y || was[9] !== s.z;
  // On vérifie aussi le résultat : du code a pu recalculer la place de l'objet entre-temps, puis l'avoir remis où il était.
  if (moved || (turned && (own || !was || o.matrixWorldNeedsUpdate)) || o._under !== o.parent || was![10] !== w[12] || was![11] !== w[13] || was![12] !== w[14] || was![13] !== w[0] || was![14] !== w[6] || was![15] !== w[8]) {
    if (own && turned) o.updateMatrix();
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    moved = true;
    was = o._placed ??= new Float64Array(16);
    was[0] = x; was[1] = y; was[2] = z;
    was[3] = q.x; was[4] = q.y; was[5] = q.z; was[6] = q.w;
    was[7] = s.x; was[8] = s.y; was[9] = s.z;
    was[10] = w[12]; was[11] = w[13]; was[12] = w[14]; was[13] = w[0]; was[14] = w[6]; was[15] = w[8];
    o._under = o.parent;
    const skin = o as unknown as THREE.SkinnedMesh;
    if (skin.isSkinnedMesh) skin.bindMatrixInverse.copy(skin.bindMode === THREE.AttachedBindMode ? skin.matrixWorld : skin.bindMatrix).invert();
  }
  const { children } = o;
  for (let i = 0, n = children.length; i < n; i++) {
    const c = children[i] as Placed;
    const { updateMatrixWorld } = c;
    // Caméras et bielles (relics.ts) ont leurs propres habitudes.
    if (updateMatrixWorld === PLAIN || updateMatrixWorld === SKINNED) settle(c, moved, all);
    else if (all || c.visible) c.updateMatrixWorld(moved);
  }
}

/** Un dessin en série qui règle son nombre au dernier moment ne dort jamais. */
const { onBeforeRender: QUIET, onBeforeShadow: DARK } = THREE.Object3D.prototype;

/** Les branches de la scène où il n'y a rien à dessiner, mises de côté le temps d'une image. */
export class Nap {
  private asleep: THREE.Object3D[] = [];

  /** Juste avant de dessiner, une fois que le métier et le troupeau ont pris les leurs. */
  begin(scene: THREE.Scene, layers: THREE.Layers) {
    this.asleep.length = 0;
    for (const o of scene.children) if (o.visible && !this.stirs(o, layers)) this.asleep.push(o);
    for (const o of this.asleep) o.visible = false;
  }
  end() {
    for (const o of this.asleep) o.visible = true;
    this.asleep.length = 0;
  }

  /** Y a-t-il quelque chose à dessiner, ici ou dessous ? Une lampe compte : l'éteindre ferait recompiler les matières. */
  private stirs(o: THREE.Object3D, layers: THREE.Layers): boolean {
    const m = o as THREE.InstancedMesh & THREE.Light & THREE.Sprite;
    let any = m.isLight || ((m.isMesh || m.isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) && o.layers.test(layers) && !(m.isInstancedMesh && !m.count && m.onBeforeRender === QUIET && m.onBeforeShadow === DARK));
    const { children } = o;
    const from = this.asleep.length;
    for (let i = 0, n = children.length; i < n; i++) {
      const c = children[i];
      if (!c.visible) continue;
      if (this.stirs(c, layers)) any = true;
      else this.asleep.push(c);
    }
    // Toute la branche dort : son pied suffit.
    if (!any) this.asleep.length = from;
    return !!any;
  }
}
