import { voice, type Instrument } from './instruments';
import { noteKey, ORDERS, type Cut, type Order } from './orders';
import { recipe, type SoundId } from './recipes';

/** Les sons gravés, à mesure qu'ils arrivent. Un son pas encore prêt se tait, rien d'autre. */
export class Bank {
  private made = new Map<string, AudioBuffer>();
  /** Sans ouvrier, on grave ici, un son par pas de jeu. */
  private todo: Order[] = [];
  /** La dernière version jouée de chaque son : jamais deux fois la même à la suite. */
  private heard = new Map<string, number>();
  /** Octets de sons gardés, pour les essais. */
  weight = 0;

  constructor() {
    try {
      const worker = new Worker(new URL('./forge.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: { key, data, rate } }: MessageEvent<Cut & { key: string }>) => this.store(key, { data, rate });
      worker.onerror = () => {
        worker.terminate();
        this.fallback();
      };
    } catch {
      this.fallback();
    }
  }

  /** Sans ouvrier, graver bloque l'image : les bruits seulement, tant pis pour la musique. */
  private fallback() {
    this.todo = ORDERS.filter(({ key, music }) => !music && !this.made.has(key));
  }

  private store(key: string, { data, rate }: Cut) {
    const buffer = new AudioBuffer({ length: data.length, sampleRate: rate, numberOfChannels: 1 });
    buffer.copyToChannel(data, 0);
    this.made.set(key, buffer);
    this.weight += data.byteLength;
  }

  /** À appeler de temps en temps : ne fait rien si l'ouvrier travaille. */
  tend() {
    const next = this.todo.shift();
    if (next) this.store(next.key, next.cut());
  }

  private version(name: string, n: number) {
    if (n < 2) return 0;
    const last = this.heard.get(name) ?? -1;
    let v = Math.floor(Math.random() * (last < 0 ? n : n - 1));
    if (last >= 0 && v >= last) v++;
    this.heard.set(name, v);
    return v;
  }

  get(id: SoundId, v = this.version(id, recipe(id).n)) {
    return this.made.get(id + v) ?? null;
  }

  /** Une note de l'orchestre. `r` : laquelle de ses hauteurs gravées. */
  note(id: Instrument, r: number) {
    return this.made.get(noteKey(id, r, this.version(id + r, voice(id).n ?? 1))) ?? null;
  }

  /** Le hangar, une oreille à la fois. */
  hall(side: 0 | 1) {
    return this.made.get(`~hall${side}`) ?? null;
  }

  get ready() {
    return this.made.size;
  }
  /** Tout est gravé. */
  get full() {
    return this.made.size >= ORDERS.length;
  }
}
