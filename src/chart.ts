import { cap } from './keys';
import * as THREE from 'three';
import type { Fighter } from './arena';
import { AREAS, areaAt, GASH, PLAY_RADIUS, SHIPS, STACK_ROCKS } from './areas';
import './chart.css';
import type { Landmark } from './landmarks';
import { FAMILIES, FAMILY_IDS } from './evolution';
import { SIGNS, sign, type Sign } from './icons';
import { heightAt } from './relief';
import { ROADS } from './roads';
import { FIRST, LAST, type Moment } from './match/rules';
import type { Part, Stage } from './stage';

/** Ce qu'un module peut dessiner sur la carte. `cercle` prend un rayon en mètres. */
export type MarkKind = 'croix' | 'carcasse' | 'feu' | 'drapeau' | 'cercle';
export interface MarkLook {
  color?: string;
  label?: string;
  /** Pour un cercle. */
  radius?: number;
}
/** Ce que la carte demande à main. */
interface Links {
  /** Le géant choisi, ou rien. */
  readonly goal: Landmark | null;
  /** Le titan, tant qu'il porte des pièces. */
  readonly titan: THREE.Vector3 | null;
  /** Où en est le mur de tempête, dans une vraie partie. */
  readonly moment: Moment | null;
  /** On a touché la carte : aller là, ou vers ce géant. */
  go(x: number, z: number): void;
  headTo(l: Landmark): void;
}
interface Mark extends MarkLook {
  x: number;
  z: number;
  kind: MarkKind;
}
/** Où l'on a vu quelqu'un pour la dernière fois. */
interface Sighting {
  x: number;
  z: number;
  at: number;
}

/** L'os pour ce qui est là, la braise pour mon but, le rouge pour le danger. */
const INK = '#e4d8c0';
const DARK = '#0f0c0a';
const HOT = '#f59a3c';
const RED = '#ff5a3c';
/** Mètres du centre au bord de la plaque. */
const SPAN = PLAY_RADIUS + 115;
/** On garde en tête un moment celui qu'on ne voit plus. */
const RECALL = 45;
/** Jusqu'où une colonne de poussière se voit, par temps clair. */
const FAR = 1200;

type Ink = CanvasRenderingContext2D;

/** Mètres entre deux relevés du relief, et entre deux courbes de niveau. */
const SURVEY = 300;
const LEVELS = [-14, -9, -4, 1, 6, 11, 16, 22];

/** Le relief relevé une fois pour toutes : les hauteurs, et leur ombre portée. Le désert est le même à chaque partie. */
let survey: { heights: Float32Array; relief: HTMLCanvasElement } | null = null;
function measure() {
  if (survey) return survey;
  const heights = new Float32Array(SURVEY * SURVEY);
  const step = (SPAN * 2) / (SURVEY - 1);
  // Sur la carte, +z monte et +x va à gauche.
  for (let j = 0; j < SURVEY; j++) for (let i = 0; i < SURVEY; i++) heights[j * SURVEY + i] = heightAt(SPAN - i * step, SPAN - j * step);
  const relief = document.createElement('canvas');
  relief.width = relief.height = SURVEY;
  const c = relief.getContext('2d')!;
  const image = c.createImageData(SURVEY, SURVEY);
  const h = (i: number, j: number) => heights[Math.min(SURVEY - 1, Math.max(0, j)) * SURVEY + Math.min(SURVEY - 1, Math.max(0, i))];
  for (let j = 0; j < SURVEY; j++) for (let i = 0; i < SURVEY; i++) {
    const slope = (h(i + 1, j) - h(i - 1, j) + h(i, j + 1) - h(i, j - 1)) / (4 * step);
    const light = Math.min(1.7, Math.max(0.45, 1 + slope * 1.5 + h(i, j) * 0.006));
    const o = (j * SURVEY + i) * 4;
    [image.data[o], image.data[o + 1], image.data[o + 2], image.data[o + 3]] = [62 * light, 50 * light, 38 * light, 255];
  }
  c.putImageData(image, 0, 0);
  return (survey = { heights, relief });
}

/** La plaque et tout ce qui ne bouge pas : le vrai relief du désert, gravé dans du bronze noirci. Dessinée une fois par taille. */
function plate(side: number, small: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d')!;
  const k = side / (SPAN * 2);
  const u = small ? side / 124 : side / 560;
  const X = (x: number) => side / 2 - x * k;
  const Y = (z: number) => side / 2 - z * k;
  const mid = side / 2;
  const { heights, relief } = measure();
  c.fillStyle = '#14100d';
  c.fillRect(0, 0, side, side);
  c.save();
  c.beginPath();
  c.arc(mid, mid, (PLAY_RADIUS + 25) * k, 0, 6.284);
  c.clip();
  c.imageSmoothingQuality = 'high';
  c.drawImage(relief, 0, 0, side, side);
  // Les régions : à peine une teinte.
  const [salt, dunes, scrap, , stacks, port] = AREAS;
  for (const [area, color] of [[salt, '210,204,190'], [dunes, '170,92,44'], [scrap, '0,0,0'], [stacks, '140,70,44'], [port, '170,164,150']] as const) {
    const [x, y, r] = [X(area.x), Y(area.z), area.r * k];
    const tint = c.createRadialGradient(x, y, r * 0.55, x, y, r);
    tint.addColorStop(0, `rgba(${color},0.2)`);
    tint.addColorStop(1, `rgba(${color},0)`);
    c.fillStyle = tint;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Les courbes de niveau, vraies elles aussi.
  c.lineCap = c.lineJoin = 'round';
  if (!small) {
    const cell = side / (SURVEY - 1);
    LEVELS.forEach((level, n) => {
      c.beginPath();
      for (let j = 0; j < SURVEY - 1; j++) for (let i = 0; i < SURVEY - 1; i++) {
        const o = j * SURVEY + i;
        const at = [heights[o], heights[o + 1], heights[o + SURVEY + 1], heights[o + SURVEY]].map((v) => v - level);
        let pen = false;
        for (let e = 0; e < 4; e++) {
          const [p, q] = [at[e], at[(e + 1) % 4]];
          if (p > 0 === q > 0) continue;
          const t = p / (p - q);
          const [x, y] = [[i + t, j], [i + 1, j + t], [i + 1 - t, j + 1], [i, j + 1 - t]][e];
          if (pen) c.lineTo(x * cell, y * cell);
          else c.moveTo(x * cell, y * cell);
          pen = !pen;
        }
      }
      c.strokeStyle = `rgba(214,190,148,${n % 3 ? 0.13 : 0.26})`;
      c.lineWidth = (n % 3 ? 0.6 : 0.9) * u;
      c.stroke();
    });
  }
  // Les routes : deux filets, un seul sur la petite.
  const trace = (color: string, width: number) => {
    c.strokeStyle = color;
    c.lineWidth = width * u;
    for (const { points } of ROADS) {
      c.beginPath();
      points.forEach(([x, z], i) => (i % 4 === 0 || i === points.length - 1) && c.lineTo(X(x), Y(z)));
      c.stroke();
    }
  };
  if (small) trace('rgba(214,190,148,0.42)', 1);
  else {
    trace('rgba(214,190,148,0.6)', 4.4);
    trace('#2b221a', 2.8);
  }
  // La Balafre : une entaille.
  const cut = GASH.points;
  const lips = [1, -1].map((s) => cut.map(([x, z], i): [number, number] => {
    const [[ax, az], [bx, bz]] = [cut[Math.max(0, i - 1)], cut[Math.min(cut.length - 1, i + 1)]];
    const long = Math.hypot(bx - ax, bz - az);
    const wide = 32 * Math.min(1, i / 5, (cut.length - 1 - i) / 5);
    return [x - ((bz - az) / long) * s * wide, z + ((bx - ax) / long) * s * wide];
  }));
  c.fillStyle = '#0c0907';
  c.beginPath();
  for (const [x, z] of [...lips[0], ...lips[1].reverse()]) c.lineTo(X(x), Y(z));
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(214,190,148,0.34)';
  c.lineWidth = 0.8 * u;
  c.stroke();
  // Les Cheminées : des cotes, pas des dessins.
  c.fillStyle = 'rgba(12,9,7,0.75)';
  for (const [x, z, r] of small ? STACK_ROCKS.slice(0, 7) : STACK_ROCKS) {
    c.beginPath();
    c.arc(X(x), Y(z), Math.max(0.9 * u, r * k), 0, 6.284);
    c.fill();
    c.stroke();
  }
  // Les cargos du Port : une coque vue de haut.
  for (const { x, z, yaw, long, wide, part: [from, to] = [0, 1] } of SHIPS) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const at = (t: number, side: number) => [X(x + sin * (t - 0.5) * long + cos * side * wide * 0.5), Y(z + cos * (t - 0.5) * long - sin * side * wide * 0.5)] as const;
    c.beginPath();
    c.moveTo(...at(from, -0.8));
    c.lineTo(...at(Math.min(to, 0.75), -1));
    if (to > 0.75) c.lineTo(...at(to, 0));
    c.lineTo(...at(Math.min(to, 0.75), 1));
    c.lineTo(...at(from, 0.8));
    c.closePath();
    c.fill();
    c.stroke();
  }
  c.restore();
  // Le bord du plateau, et sa règle graduée.
  c.strokeStyle = 'rgba(201,165,102,0.75)';
  c.lineWidth = u;
  c.beginPath();
  c.arc(mid, mid, (PLAY_RADIUS + 25) * k, 0, 6.284);
  c.stroke();
  c.beginPath();
  const marks = small ? 24 : 72;
  for (let i = 0; i < marks; i++) {
    const [a, long] = [(i / marks) * 6.284, i % (marks / 8) ? 16 : 34];
    for (const d of [PLAY_RADIUS + 34, PLAY_RADIUS + 34 + long]) c[d > PLAY_RADIUS + 34 ? 'lineTo' : 'moveTo'](X(Math.sin(a) * d), Y(Math.cos(a) * d));
  }
  c.lineWidth = 0.8 * u;
  c.stroke();
  // Le haut de la plaque.
  c.fillStyle = '#c9a566';
  c.beginPath();
  c.moveTo(mid, Y(PLAY_RADIUS + (small ? 100 : 92)));
  c.lineTo(mid + (small ? 3 : 5) * u, Y(PLAY_RADIUS + 38));
  c.lineTo(mid - (small ? 3 : 5) * u, Y(PLAY_RADIUS + 38));
  c.fill();
  return canvas;
}

/** Les signes, prêts à être posés sur la plaque. */
const SHAPE = Object.fromEntries(Object.entries(SIGNS).map(([id, d]) => [id, new Path2D(d)])) as Record<Sign, Path2D>;

/** La carte. Pas un radar : on n'y voit que ce que ses yeux voient, et ce qu'on a vu il y a peu. */
export class Chart implements Part {
  private corner = document.createElement('button');
  private atlas = document.createElement('div');
  private foot = document.createElement('p');
  private pages: { canvas: HTMLCanvasElement; back: HTMLCanvasElement | null; small: boolean }[];
  private marks = new Map<string, Mark>();
  private seen = new Map<number, Sighting>();
  private known = new Set<string>();
  private here: string | null = null;
  private wait = 0;
  private look = 0;

  constructor(private stage: Stage, private links: Links) {
    this.corner.id = 'chart';
    this.corner.setAttribute('aria-label', 'Ouvrir la carte');
    const key = cap('M');
    this.atlas.id = 'atlas';
    this.atlas.hidden = true;
    const shut = document.createElement('button');
    shut.textContent = 'Fermer';
    this.pages = [true, false].map((small) => ({ canvas: document.createElement('canvas'), back: null, small }));
    this.corner.append(this.pages[0].canvas, key);
    // Les géants donnent des cartes de leur famille : la plaque dit quel signe est lequel.
    const legend = document.createElement('ul');
    for (const id of FAMILY_IDS) {
      const line = document.createElement('li');
      const box = document.createElement('i');
      box.className = 'sign';
      sign(box, id);
      line.append(box, FAMILIES[id].name);
      legend.append(line);
    }
    this.atlas.append(this.pages[1].canvas, legend, this.foot, shut);
    document.body.append(this.corner, this.atlas);
    this.corner.addEventListener('click', () => {
      this.corner.blur();
      this.toggle();
    });
    this.atlas.addEventListener('click', (e) => {
      if (e.target === shut) return this.toggle(false);
      this.touch(e.offsetX / this.pages[1].canvas.clientWidth, e.offsetY / this.pages[1].canvas.clientHeight);
    });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || stage.choosing || e.target instanceof HTMLInputElement) return;
      // La lettre, pas sa place : le M n'est pas au même endroit sur tous les claviers.
      if (e.key.toLowerCase() === 'm') this.toggle();
      else if (e.key === 'Escape' && !this.atlas.hidden) this.toggle(false);
    });
  }

  get open() {
    return !this.atlas.hidden;
  }
  toggle(open = this.atlas.hidden) {
    this.atlas.hidden = !open;
    this.corner.hidden = open;
    document.body.classList.toggle('mapping', !!open);
    this.foot.textContent = this.links.moment && this.links.moment.gathered > 0 ? 'Le mur avance. Seul le cercle en pointillés restera à l’abri.' : this.stage.hud.emptied;
    this.wait = 0;
    if (open) this.draw(this.pages[1]);
  }

  /** Ajoute ou déplace une marque ; `id` est à celui qui la pose. */
  mark(id: string, x: number, z: number, kind: MarkKind, look: MarkLook = {}) {
    this.marks.set(id, { x, z, kind, ...look });
  }
  unmark(id: string) {
    this.marks.delete(id);
  }

  begin() {
    this.marks.clear();
    this.seen.clear();
    this.known.clear();
    this.here = null;
    this.toggle(false);
  }

  update(dt: number) {
    if ((this.look -= dt) < 0) {
      this.look = 0.35;
      this.watch();
      this.enter();
    }
    if ((this.wait -= dt) > 0) return;
    // La petite n'a pas besoin de bouger souvent.
    this.wait = this.open ? 0.1 : 0.4;
    this.draw(this.pages[this.open ? 1 : 0]);
  }

  /** Le nom d'une zone, la première fois qu'on y entre. */
  private enter() {
    const { x, z } = this.stage.arena.me.machine.position;
    const area = areaAt(x, z);
    if ((area?.id ?? null) === this.here) return;
    this.here = area?.id ?? null;
    if (!area || this.known.has(area.id)) return;
    this.known.add(area.id);
    this.stage.hud.note(`${area.name} : ${area.hint}`, 4.5);
  }

  /** Qui voit-on d'ici ? Sa machine, ou la poussière qu'elle soulève. */
  private watch() {
    const { arena, time, storm } = this.stage;
    const { me } = arena;
    const lead = this.leader();
    for (const f of arena.fighters) {
      if (f === me) continue;
      const { position, body, plan, speed, buried } = f.machine;
      if (!f.alive) {
        this.seen.delete(f.id);
        continue;
      }
      // La fumée du plus lourd se voit de partout, sauf quand il est sous le sable.
      const plume = body.position.y + plan.h * 0.5 + (Math.abs(speed) > 2 ? 16 : 5);
      if (!buried && (f === lead || this.sees(position, plume, FAR - 900 * storm))) this.seen.set(f.id, { x: position.x, z: position.z, at: time });
    }
  }
  private sees(to: THREE.Vector3, top: number, range: number) {
    const from = this.stage.arena.me.machine;
    const [dx, dz] = [to.x - from.position.x, to.z - from.position.z];
    const d = Math.hypot(dx, dz);
    if (d > range) return false;
    const eye = from.body.position.y + from.plan.h * 0.5 + 10;
    const n = Math.min(40, Math.ceil(d / 14));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (heightAt(from.position.x + dx * t, from.position.z + dz * t) > eye + (top - eye) * t) return false;
    }
    return true;
  }
  private leader(): Fighter | null {
    const { fighters } = this.stage.arena;
    if (fighters.length < 2) return null;
    const first = fighters.reduce((a, b) => (b.weight > a.weight ? b : a));
    return first.weight > 0 && first.alive ? first : null;
  }

  private touch(u: number, v: number) {
    const [x, z] = [(0.5 - u) * SPAN * 2, (0.5 - v) * SPAN * 2];
    let best: Landmark | null = null;
    let least = 60;
    for (const l of this.stage.landmarks.list) {
      const d = Math.hypot(l.at.x - x, l.at.z + 20 - z);
      if (!l.taken && d < least) [best, least] = [l, d];
    }
    if (!this.stage.arena.me.alive) return;
    if (best) this.links.headTo(best);
    else {
      const far = Math.hypot(x, z);
      const k = far > PLAY_RADIUS - 5 ? (PLAY_RADIUS - 5) / far : 1;
      this.links.go(x * k, z * k);
    }
    this.toggle(false);
  }

  private draw(page: (typeof this.pages)[number]) {
    const { canvas, small } = page;
    const side = Math.round((canvas.clientWidth || (small ? 124 : 0)) * Math.min(2, devicePixelRatio));
    if (!side) return;
    if (canvas.width !== side || !page.back) {
      canvas.width = canvas.height = side;
      page.back = plate(side, small);
    }
    const c = canvas.getContext('2d')!;
    const { arena, landmarks, time } = this.stage;
    const k = side / (SPAN * 2);
    const u = small ? side / 124 : side / 560;
    const X = (x: number) => side / 2 - x * k;
    const Y = (z: number) => side / 2 - z * k;
    c.clearRect(0, 0, side, side);
    c.drawImage(page.back, 0, 0);
    c.lineCap = c.lineJoin = 'round';
    this.storm(c, side, k, u, small);
    for (const l of landmarks.list) this.giant(c, X(l.at.x), Y(l.at.z), l, u, small);
    // Les noms par-dessus les géants, sinon ils se cachent.
    if (!small) for (const [i, dy] of [-20, -285, -215, -112, -250, 62, 20].entries()) this.word(c, AREAS[i].name, X(AREAS[i].x), Y(AREAS[i].z + dy), 17 * u, 'rgba(228,216,192,0.62)', 2.4 * u);
    for (const m of this.marks.values()) this.stamp(c, X(m.x), Y(m.z), m, u, k, small);
    const { titan } = this.links;
    if (titan && this.sees(titan, titan.y + 30, FAR)) {
      const [x, y] = [X(titan.x), Y(titan.z)];
      this.sign(c, 'titan', x, y, (small ? 8 : 15) * u, RED);
      if (!small) this.word(c, 'Le Titan', x, y + 21 * u, 14 * u, RED);
    }
    const lead = this.leader();
    for (const f of arena.fighters) {
      const s = this.seen.get(f.id);
      if (f === arena.me || !s) continue;
      const age = time - s.at;
      if (age > RECALL) continue;
      this.dust(c, X(s.x), Y(s.z), f, age, f === lead, u, small);
    }
    this.me(c, X(arena.me.machine.position.x), Y(arena.me.machine.position.z), lead === arena.me, u, small);
  }

  private word(c: Ink, text: string, x: number, y: number, size: number, color = INK, spread = size * 0.05) {
    c.font = `${size}px "Plaque Colosses", "Bahnschrift", "Arial Narrow", sans-serif`;
    c.letterSpacing = `${spread}px`;
    c.textAlign = 'center';
    c.strokeStyle = 'rgba(15,12,10,0.8)';
    c.lineWidth = size * 0.22;
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  /** Un signe plein, cerné de noir pour rester lisible sur le relief. */
  private sign(c: Ink, id: Sign, x: number, y: number, size: number, color: string) {
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(size / 16, size / 16);
    c.strokeStyle = DARK;
    c.lineWidth = 4;
    c.stroke(SHAPE[id]);
    c.fillStyle = color;
    c.fill(SHAPE[id], 'evenodd');
    c.restore();
  }

  /** Le mur : tout ce qu'il a mangé est rayé, et le cercle suivant est en pointillés. Il s'annonce une minute avant. */
  private storm(c: Ink, side: number, k: number, u: number, small: boolean) {
    const { moment } = this.links;
    if (!moment || (moment.phase !== 'referme' && moment.phase !== 'dernier' && !moment.gathered)) return;
    const mid = side / 2;
    const wall = Math.min(moment.wall, PLAY_RADIUS + 60);
    const next = moment.wall > FIRST + 1 ? FIRST : LAST;
    c.save();
    c.beginPath();
    c.arc(mid, mid, (PLAY_RADIUS + 40) * k, 0, 6.284);
    c.arc(mid, mid, wall * k, 0, 6.284, true);
    c.clip('evenodd');
    c.fillStyle = 'rgba(122,44,20,0.5)';
    c.fillRect(0, 0, side, side);
    c.restore();
    c.strokeStyle = RED;
    c.lineWidth = (small ? 1.4 : 2.4) * u;
    if (moment.wall < PLAY_RADIUS) {
      c.beginPath();
      c.arc(mid, mid, wall * k, 0, 6.284);
      c.stroke();
    }
    if (moment.wall <= LAST + 1) return;
    c.setLineDash([(small ? 4 : 11) * u, (small ? 3 : 8) * u]);
    c.beginPath();
    c.arc(mid, mid, next * k, 0, 6.284);
    c.stroke();
    c.setLineDash([]);
  }

  /** Un géant : le signe de sa famille, à sa taille. Trop gros pour moi : un simple point. Vidé : plus rien, ou presque. */
  private giant(c: Ink, x: number, y: number, l: Landmark, u: number, small: boolean) {
    const goal = this.links.goal === l;
    const big = l.size > this.stage.arena.me.evolution.stats.bite;
    if (l.taken || (big && !goal)) {
      if (l.taken && small) return;
      c.fillStyle = l.taken ? 'rgba(228,216,192,0.16)' : 'rgba(228,216,192,0.42)';
      c.beginPath();
      c.arc(x, y, (small ? 1 : 2.6) * u, 0, 6.284);
      c.fill();
      return;
    }
    if (small && !goal) {
      c.fillStyle = DARK;
      c.fillRect(x - 1.9 * u, y - 1.9 * u, 3.8 * u, 3.8 * u);
      c.fillStyle = INK;
      c.fillRect(x - 1.2 * u, y - 1.2 * u, 2.4 * u, 2.4 * u);
      return;
    }
    this.sign(c, l.family, x, y, (small ? 7 : 8 + l.size * 2.4) * u, goal ? HOT : INK);
    if (!goal) return;
    c.strokeStyle = HOT;
    c.lineWidth = (small ? 1 : 1.6) * u;
    c.beginPath();
    c.arc(x, y, (small ? 6.5 : 16) * u, 0, 6.284);
    c.stroke();
    if (!small) this.word(c, l.name, x, y + 32 * u, 15 * u, HOT);
  }

  /** Un autre joueur : une pastille à sa couleur, qui s'efface quand on l'a perdu de vue. Un anneau de braise pour celui qui mène. */
  private dust(c: Ink, x: number, y: number, f: Fighter, age: number, lead: boolean, u: number, small: boolean) {
    const r = (small ? 2.9 : 5.5) * u * (0.8 + f.machine.plan.size * 0.2);
    c.globalAlpha = age < 1.5 ? 1 : Math.max(0.12, 0.7 * (1 - age / RECALL));
    c.beginPath();
    c.arc(x, y, r, 0, 6.284);
    c.strokeStyle = DARK;
    c.lineWidth = (small ? 1.6 : 2.6) * u;
    c.stroke();
    c.fillStyle = f.color;
    c.fill();
    if (lead) this.crown(c, x, y, r, u, small);
    if (!small) this.word(c, age < 1.5 ? f.name : `${f.name} ?`, x, y + r + 16 * u, 14 * u);
    c.globalAlpha = 1;
  }

  /** Le plus lourd de la partie. */
  private crown(c: Ink, x: number, y: number, r: number, u: number, small: boolean) {
    c.strokeStyle = HOT;
    c.lineWidth = (small ? 1.1 : 1.8) * u;
    c.beginPath();
    c.arc(x, y, r + (small ? 2.2 : 4.5) * u, 0, 6.284);
    c.stroke();
  }

  private me(c: Ink, x: number, y: number, lead: boolean, u: number, small: boolean) {
    const { machine: m, color } = this.stage.arena.me;
    const r = (small ? 6 : 11) * u;
    c.save();
    c.translate(x, y);
    // Sur le papier, +z monte et +x va à gauche.
    c.rotate(-m.yaw);
    c.beginPath();
    c.moveTo(0, -r);
    c.lineTo(r * 0.72, r * 0.8);
    c.lineTo(0, r * 0.4);
    c.lineTo(-r * 0.72, r * 0.8);
    c.closePath();
    c.strokeStyle = DARK;
    c.lineWidth = r * 0.6;
    c.stroke();
    c.strokeStyle = '#fff4dc';
    c.lineWidth = r * 0.24;
    c.fillStyle = color;
    c.stroke();
    c.fill();
    c.restore();
    if (lead) this.crown(c, x, y, r, u, small);
  }

  private stamp(c: Ink, x: number, y: number, m: Mark, u: number, k: number, small: boolean) {
    const r = (small ? 3 : 6) * u;
    const color = m.color ?? (m.kind === 'feu' ? HOT : RED);
    if (m.kind === 'carcasse') this.sign(c, 'carcasse', x, y, r * 2.4, color);
    else if (m.kind === 'cercle') {
      c.strokeStyle = color;
      c.lineWidth = (small ? 1 : 1.6) * u;
      c.setLineDash([r * 1.2, r * 0.9]);
      c.beginPath();
      c.arc(x, y, (m.radius ?? 100) * k, 0, 6.283);
      c.stroke();
      c.setLineDash([]);
    } else for (const [ink, width] of [[DARK, 0.9], [color, 0.4]] as const) {
      c.strokeStyle = ink;
      c.lineWidth = r * width;
      c.beginPath();
      if (m.kind === 'croix') {
        c.moveTo(x - r, y - r);
        c.lineTo(x + r, y + r);
        c.moveTo(x + r, y - r);
        c.lineTo(x - r, y + r);
      } else if (m.kind === 'feu') c.rect(x - r * 0.7, y - r * 0.7, r * 1.4, r * 1.4);
      else {
        c.moveTo(x, y);
        c.lineTo(x, y - r * 2.2);
        c.lineTo(x + r * 1.5, y - r * 1.6);
        c.lineTo(x, y - r);
      }
      c.stroke();
    }
    if (m.label && !small) this.word(c, m.label, x, m.kind === 'cercle' ? y : y + r + 14 * u, 14 * u, color);
  }
}
