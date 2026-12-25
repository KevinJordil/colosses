import { COLORS, type Seat, type Setup } from '../arena';
import type { DriveId } from '../drives';
import { seeded } from '../random';
import type { Level } from './match';
import { cast, LEVEL_NAMES } from './persona';
import { LENGTHS } from './rules';

/** Une rangée de boutons dont un seul est enfoncé. */
export function dial<T>(place: HTMLElement, title: string, options: [string, T][], get: () => T, set: (v: T) => void) {
  const box = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = title;
  box.append(legend);
  const buttons = options.map(([text, value]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      set(value);
      show();
    });
    box.append(b);
    return { b, value };
  });
  const show = () => buttons.forEach(({ b, value }) => b.setAttribute('aria-pressed', String(get() === value)));
  show();
  place.append(box);
  return { box, show };
}

/** La tablée pour jouer contre des robots : combien, de quelle force, pour combien de temps. Se glisse sous le choix de la machine. */
export class Table {
  count = 3;
  level: Level = 1;
  minutes: number = 20;

  constructor(place: HTMLElement) {
    const group = <T,>(title: string, options: [string, T][], get: () => T, set: (v: T) => void) => dial(place, title, options, get, set).box;
    const alone = () => [strength, length].forEach((b) => (b.hidden = !this.count));
    group('Robots', [['Aucun', 0], ['1', 1], ['2', 2], ['3', 3], ['5', 5]] as [string, number][], () => this.count, (v) => {
      this.count = v;
      alone();
    });
    const strength = group('Force', LEVEL_NAMES.map((n, i) => [n, i as Level] as [string, Level]), () => this.level, (v) => (this.level = v));
    const length = group('Durée', LENGTHS.map((n) => [`${n} min`, n] as [string, number]), () => this.minutes, (v) => (this.minutes = v));
    alone();
  }

  /** La partie prête à lancer, moi à la première place. */
  setup(seed: number, base: DriveId): Setup {
    const me: Seat = { id: 0, name: 'Toi', color: COLORS[0], base, bot: false, local: true };
    if (!this.count) return { seed, me: 0, seats: [me] };
    const others = cast(seeded(seed + 211), this.count).map(({ name, base: b }, i): Seat => ({ id: i + 1, name, color: COLORS[i + 1], base: b, bot: true, local: true, level: this.level }));
    return { seed, me: 0, seats: [me, ...others], minutes: this.minutes };
  }
}
