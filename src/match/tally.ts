import type { Fighter } from '../arena';
import type { Stage } from '../stage';

/** Ce qu'on a vu chacun faire. Compté pour de vrai, sur les places : ça marche aussi pour les copies. */
interface Record {
  road: number;
  still: number;
  sand: number;
  led: number;
  hearts: number;
  wrecks: number;
  ruins: number;
  downs: number;
  kills: number;
  close: number;
  best: number;
  x: number;
  z: number;
}
export interface Award {
  who: number;
  title: string;
  said: string;
}
export interface Rank {
  who: number;
  weight: number;
  size: number;
  /** Qui l'a éliminé. Absent pour le vainqueur, négatif si ce n'est personne. */
  by?: number;
}
/** Le résultat, dit par l'hôte : le même pour tous. */
export interface Result {
  rank: Rank[];
  awards: Award[];
}

const clock = (s: number) => (s < 90 ? `${Math.round(s)} secondes` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`);

export class Tally {
  private records = new Map<number, Record>();
  private beat = 0;

  constructor(private stage: Stage) {}

  begin(fighters: Fighter[]) {
    this.records.clear();
    this.beat = 0;
    for (const f of fighters) this.open(f);
  }

  /** On compte à partir de l'arrivée de chacun, même en pleine partie. */
  private open({ id, machine }: Fighter) {
    const r: Record = { road: 0, still: 0, sand: 0, led: 0, hearts: 0, wrecks: 0, ruins: 0, downs: 0, kills: 0, close: 0, best: 0, x: machine.position.x, z: machine.position.z };
    this.records.set(id, r);
    return r;
  }

  /** Un bâtiment entier est tombé : ça compte comme une ruine. */
  razed(who: number) {
    const r = this.records.get(who);
    if (r) r.ruins++;
  }

  took(key: string, who: number) {
    const r = this.records.get(who);
    if (!r) return;
    const [kind, id] = key.split(':');
    if (kind === 'ruin') r.ruins++;
    if (kind === 'carcasse') r.wrecks++;
    if (kind !== 'site') return;
    if (this.stage.sites.list[Number(id)]?.heart) r.hearts++;
    else r.wrecks++;
  }

  /** `back` : elle peut encore revenir. */
  fell(who: number, by: number, back: boolean) {
    const [r, k] = [this.records.get(who), this.records.get(by)];
    if (r && back) r.downs++;
    if (k) k.kills++;
  }

  update(dt: number, leader: Fighter | null, outside: (f: Fighter) => boolean) {
    if ((this.beat += dt) < 0.5) return;
    const { fighters } = this.stage.arena;
    for (const f of fighters) {
      const r = this.records.get(f.id) ?? this.open(f);
      if (!f.alive) continue;
      const { x, z } = f.machine.position;
      const step = Math.hypot(x - r.x, z - r.z);
      // Une renaissance n'est pas un voyage.
      if (step < 30) r.road += step;
      if (step < 0.5) r.still += this.beat;
      [r.x, r.z] = [x, z];
      if (this.stage.storm > 0.5 || outside(f)) r.sand += this.beat;
      if (f === leader) r.led += this.beat;
      r.best = Math.max(r.best, f.weight);
      // Frôler, c'est passer à moins d'une longueur d'un plus lourd que soi.
      for (const o of fighters) if (o !== f && o.alive && o.weight > f.weight && Math.hypot(o.machine.position.x - x, o.machine.position.z - z) < 45) r.close += this.beat;
    }
    this.beat = 0;
  }

  get(id: number) {
    return this.records.get(id);
  }

  /** Classement et trois titres : le plus frappant d'abord, jamais deux fois la même personne si on peut. `outs` : les éliminés, du premier au dernier. */
  result(winner: number, outs: { who: number; by: number }[]): Result {
    const { fighters } = this.stage.arena;
    const fallen = (id: number) => (id === winner ? outs.length : outs.findIndex((o) => o.who === id));
    const rank = [...fighters].sort((a, b) => fallen(b.id) - fallen(a.id) || b.weight - a.weight).map((f) => ({ by: outs.find((o) => o.who === f.id && f.id !== winner)?.by, who: f.id, weight: Math.round(f.weight), size: f.evolution.size as number }));
    const kinds: { title: string; of: (r: Record, id: number) => number; from: number; usual: number; said: (v: number) => string }[] = [
      { title: 'Presque', of: (r, id) => (id === winner ? 0 : r.led), from: 45, usual: 200, said: (v) => `en tête pendant ${clock(v)}, et puis non` },
      { title: 'Increvable', of: (r) => r.downs, from: 1, usual: 1.6, said: (v) => `${v} fois en morceaux, ${v} fois de retour` },
      { title: 'Gros appétit', of: (r) => r.kills, from: 1, usual: 1.6, said: (v) => `${v} ${v > 1 ? 'machines envoyées' : 'machine envoyée'} à la casse` },
      { title: 'La sieste', of: (r) => r.still, from: 40, usual: 110, said: (v) => `${clock(v)} sans bouger d’un mètre` },
      { title: 'Grand voyageur', of: (r) => r.road, from: 2600, usual: 8500, said: (v) => `${(v / 1000).toFixed(1).replace('.', ',')} km de désert dans les pattes` },
      { title: 'Croque-mort', of: (r) => r.hearts, from: 2, usual: 3.6, said: (v) => `${v} cœurs de géants arrachés` },
      { title: 'Fond de poubelle', of: (r) => r.wrecks, from: 4, usual: 11, said: (v) => `${v} épaves ramassées` },
      { title: 'Du sable dans les dents', of: (r) => r.sand, from: 60, usual: 320, said: (v) => `${clock(v)} en pleine tempête` },
      { title: 'Urbaniste', of: (r) => r.ruins, from: 2, usual: 3, said: (v) => `${v} ruines renversées` },
      { title: 'Même pas peur', of: (r) => r.close, from: 15, usual: 60, said: (v) => `${clock(v)} collé à plus lourd que soi` },
    ];
    const found = kinds.flatMap(({ title, of, from, usual, said }) => {
      const all = [...this.records].map(([who, r]) => ({ who, v: of(r, who) })).sort((a, b) => b.v - a.v);
      const [first, second] = all;
      if (!first || first.v < from) return [];
      // Frappant : bien au-dessus de l'ordinaire, et du suivant.
      const force = first.v / usual + (second ? (first.v - second.v) / (first.v || 1) : 0) * 0.8;
      return [{ who: first.who, title, said: said(first.v), force }];
    }).sort((a, b) => b.force - a.force);
    const awards: typeof found = [];
    for (const a of found) if (awards.length < 3 && !awards.some((o) => o.who === a.who)) awards.push(a);
    for (const a of found) if (awards.length < 3 && !awards.includes(a)) awards.push(a);
    return { rank, awards: awards.map(({ who, title, said }) => ({ who, title, said })) };
  }
}
