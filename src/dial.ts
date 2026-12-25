import type { Stage } from './stage';
import type { Leak } from './steam';
import './dial.css';

/** Pourquoi la pression ne monte pas, dit comme un conseil. */
const WHY: Record<Leak, string> = {
  '': 'La pression monte',
  arret: 'Roule tout droit',
  virage: 'Tu tournes trop',
  combat: 'Pas en combat',
  cable: 'Un câble te retient',
  metal: 'Le métal t’alourdit',
};
/** L'aiguille va de sept heures à cinq heures. */
const ARC = 240;
const R = 40;
const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
};
const arc = (from: number, to: number) => `M${point(from, R)}A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, R)}`;
const ticks = Array.from({ length: 9 }, (_, i) => -ARC / 2 + (ARC / 8) * i).map((a, i) => `M${point(a, 35)}L${point(a, i % 4 ? 31 : 28)}`).join('');

/**
 * Le manomètre, en bas à gauche : ma vitesse, et la pression. Rouler droit sans se battre la fait monter ;
 * quand elle retombe, une phrase dit pourquoi. Au poste de tir, le cadran du volant prend la place.
 */
export class Dial {
  private root = document.createElement('div');
  private needle: SVGElement;
  private lit: SVGElement;
  private pace: HTMLElement;
  private line: HTMLElement;
  private shown = '';
  /** La raison ne change pas à chaque image : elle doit tenir un peu pour être lue. */
  private leak: Leak = 'arret';
  private since = 0;

  constructor(private stage: Stage) {
    const { root } = this;
    root.id = 'dial';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `<svg viewBox="0 0 100 100"><circle class="rim" cx="50" cy="50" r="47"/><circle class="face" cx="50" cy="50" r="44.5"/><path class="track" d="${arc(-ARC / 2, ARC / 2)}"/><path class="lit" pathLength="100" d="${arc(-ARC / 2, ARC / 2)}"/><path class="ticks" d="${ticks}"/><path class="needle" d="M48.6 50L49.5 14H50.5L51.4 50z"/></svg><b></b><i>km/h</i><p></p>`;
    this.needle = root.querySelector('.needle')!;
    this.lit = root.querySelector('.lit')!;
    this.pace = root.querySelector('b')!;
    this.line = root.querySelector('p')!;
    document.body.append(root);
  }

  /** Nouvelle partie : la chaudière est froide. */
  begin() {
    this.shown = '';
    this.leak = 'arret';
    this.since = 0;
  }

  update(dt: number) {
    const { machine } = this.stage.arena.me;
    const { steam } = machine;
    const { leak } = machine.boiler;
    this.since = leak === this.leak ? 0 : this.since + dt;
    if (this.since > 0.35) this.leak = leak;
    const full = steam > 0.97;
    const speed = Math.round(Math.abs(machine.speed) * 3.6);
    const step = Math.round(steam * 200);
    const text = full ? 'Pleine vapeur !' : WHY[this.leak];
    const state = `${speed} ${step} ${text}`;
    if (state === this.shown) return;
    this.shown = state;
    this.pace.textContent = String(speed);
    this.line.textContent = text;
    this.needle.style.rotate = `${-ARC / 2 + (ARC * step) / 200}deg`;
    this.lit.style.strokeDasharray = `${step / 2} 200`;
    this.root.classList.toggle('full', full);
  }
}
