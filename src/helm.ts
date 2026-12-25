import type { Fighter } from './arena';
import type { Machine } from './machine';
import './helm.css';

/** Mètres du centre au bord du cadran. */
const RANGE = 90;
/** Rayon du cadran, en unités du dessin. */
const R = 66;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Ma machine vue de dessus, l'avant en haut, dans un carré de 60 : sa caisse et ce qui la porte. */
function shape({ plan, evolution }: Machine) {
  const k = 50 / Math.max(plan.l, plan.w * 1.5);
  const [w, l] = [plan.w * k * 0.5, plan.l * k * 0.5];
  const rows = [-0.72, 0, 0.72];
  const under = evolution.base === 'chenilles'
    ? [-1, 1].map((s) => `<rect x="${s * (w + 3) - 4}" y="${-l - 1}" width="8" height="${2 * l + 2}" rx="2"/>`)
    : evolution.base === 'roues'
      ? [-1, 1].flatMap((s) => rows.map((y) => `<rect x="${s * (w + 3) - 3}" y="${y * l - 5}" width="6" height="10" rx="2"/>`))
      : [-1, 1].flatMap((s) => rows.map((y) => `<path d="M${s * w} ${y * l}L${s * (w + 11)} ${y * l + 4}" stroke-width="4"/>`));
  return `<g class="under">${under.join('')}</g><rect class="body" x="${-w}" y="${-l}" width="${2 * w}" height="${2 * l}"/><rect class="left" x="${-w}" y="${-l}" width="${2 * w}" height="${2 * l}"/><path class="nose" d="M0 ${-l - 18}l11 14h-22z"/>`;
}

/**
 * Le cadran du poste de tir : ma machine vue de dessus. Le haut du cadran, c'est là où je vise ;
 * la machine tourne dessous et montre où elle va. Autour, le cadre de tôle du poste : on est dedans.
 */
export class Helm {
  private root = Object.assign(document.createElement('div'), { id: 'helm' });
  private ship: SVGGElement;
  private dots: SVGCircleElement[];
  private pace = document.createElement('b');
  private body: unknown = null;
  private left: SVGRectElement | null = null;

  constructor(room: HTMLElement) {
    this.root.innerHTML = `<svg viewBox="-74 -74 148 148" aria-hidden="true"><circle class="dial" r="${R}"/><path class="aim" d="M0 0L-15 -${R - 3}A${R} ${R} 0 0 1 15 -${R - 3}z"/><g class="ship"></g>${'<circle class="foe" r="4.5"/>'.repeat(4)}</svg>`;
    this.ship = this.root.querySelector('.ship')!;
    this.dots = [...this.root.querySelectorAll<SVGCircleElement>('.foe')];
    this.root.append(this.pace);
    // Les montants du poste, vissés autour de la vue.
    const frame = Object.assign(document.createElement('div'), { id: 'turret' });
    frame.innerHTML = '<i></i><i></i><i></i><i></i>';
    room.prepend(frame);
    room.append(this.root);
  }

  /** `yaw` : où je regarde, en angle du monde. */
  update(me: Fighter, yaw: number, fighters: readonly Fighter[]) {
    const { machine } = me;
    if (this.body !== machine.plan) {
      this.body = machine.plan;
      this.ship.innerHTML = shape(machine);
      this.left = this.ship.querySelector('.left');
    }
    const turn = wrap(yaw - machine.yaw);
    this.ship.style.transform = `rotate(${turn.toFixed(3)}rad)`;
    const share = Math.max(0, me.hull / me.sturdy);
    // La caisse se vide avec la coque.
    this.left!.style.transform = `scaleY(${share.toFixed(3)})`;
    this.root.classList.toggle('low', share < 0.3);
    let n = 0;
    for (const f of fighters) {
      if (f === me || !f.alive || n >= this.dots.length) continue;
      const [dx, dz] = [f.machine.position.x - machine.position.x, f.machine.position.z - machine.position.z];
      const d = Math.hypot(dx, dz);
      if (d > RANGE * 1.6) continue;
      const a = yaw - Math.atan2(dx, dz);
      const r = Math.min(1, d / RANGE) * (R - 5);
      const dot = this.dots[n++];
      dot.style.transform = `translate(${(Math.sin(a) * r).toFixed(1)}px, ${(-Math.cos(a) * r).toFixed(1)}px)`;
      dot.style.display = '';
    }
    for (; n < this.dots.length; n++) this.dots[n].style.display = 'none';
    const speed = Math.round(Math.abs(machine.speed) * 3.6);
    const said = speed < 2 ? 'À l’arrêt' : `${speed} km/h`;
    if (this.pace.textContent !== said) this.pace.textContent = said;
  }
}
