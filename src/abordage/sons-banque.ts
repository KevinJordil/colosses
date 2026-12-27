import type { Bank } from '../audio/bank';
import type { Cut } from '../audio/orders';
import { engrave, recipe, type SoundId } from '../audio/recipes';
import { thin } from '../audio/tape';

/** Ce que l'abordage fait entendre, et rien d'autre : la banque du jeu grave aussi l'orchestre et les machines. Le plus pressé d'abord. */
export const LISTE = [
  'levier', 'clic', 'cran', 'balle', 'rafale', 'cogne', 'ruade', 'impact', 'bribe', 'tombe', 'botte', 'cri', 'treuil', 'pont',
  'tir_harpon', 'grappin', 'morsure', 'tension', 'racle', 'rail', 'arrache', 'coup', 'verrou', 'rivet', 'massif', 'chauffe', 'vapeur', 'trempe', 'casse',
  'pas', 'retombee', 'explosion', 'tole', 'alarme', 'cloche', 'cable_casse', 'chaine', 'grincement', 'ecroulement', 'corne', 'tonnerre',
] as const satisfies SoundId[];
type Id = (typeof LISTE)[number];
export interface Grave extends Cut { cle: string }
export const COMMANDES = LISTE.flatMap((id) => Array.from({ length: recipe(id).n }, (_, v) => ({ cle: id + v, taille: (): Cut => thin(engrave(id, v), recipe(id).loop) })));

/** Même guichet que la banque du jeu (`get`), pour la même table de mélange. Un son pas encore prêt se tait. */
export class Banque {
  private faits = new Map<string, AudioBuffer>();
  private dernier = new Map<string, number>();
  private reste: typeof COMMANDES = [];
  constructor() {
    try {
      const w = new Worker(new URL('./sons-forge.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Grave>) => this.range(data.cle, data);
      w.onerror = () => { w.terminate(); this.ici(); };
    } catch { this.ici(); }
  }
  /** Sans ouvrier, on grave ici, un son par image. */
  private ici() { this.reste = COMMANDES.filter(({ cle }) => !this.faits.has(cle)); }
  veille() { const c = this.reste.shift(); if (c) this.range(c.cle, c.taille()); }
  private range(cle: string, { data, rate }: Cut) {
    const b = new AudioBuffer({ length: data.length, sampleRate: rate, numberOfChannels: 1 });
    b.copyToChannel(data, 0);
    this.faits.set(cle, b);
  }
  get pret() { return this.faits.size >= COMMANDES.length; }
  /** Jamais deux fois la même version à la suite. */
  get(id: Id, v?: number) {
    const n = recipe(id).n;
    if (v === undefined) {
      const avant = this.dernier.get(id) ?? -1;
      v = Math.floor(Math.random() * (avant < 0 || n < 2 ? n : n - 1));
      if (n > 1 && avant >= 0 && v >= avant) v++;
      this.dernier.set(id, v);
    }
    return this.faits.get(id + v) ?? null;
  }
  /** La table ne se sert que de `get`. */
  get guichet() { return this as unknown as Bank; }
}
