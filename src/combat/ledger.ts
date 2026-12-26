import type { Fighter } from '../arena';
import { fromBehind } from './body';
import type { Combat } from './combat';
import { TITAN } from './events';

/** De quoi vient un coup, avec les mots qu'on montre. */
export type Blow =
  | 'salve' | 'canon' | 'titan' | 'balles' | 'poste' | 'choc' | 'poing' | 'lourd' | 'pare' | 'boule' | 'saut' | 'flammes' | 'acide' | 'scie'
  | 'souffle' | 'abordage' | 'devoree' | 'fusil' | 'effondrement' | 'tempete' | 'autre';

/** Les coups d'une même sorte s'additionnent dans le même chiffre. */
export type Sort = 'tir' | 'salve' | 'choc' | 'feu' | 'equipage';

interface Word {
  /** Dans le bilan, puis dans « Nénette : … ». */
  many: string;
  one: string;
  sort: Sort;
  /** Quoi faire la prochaine fois. */
  advice: string;
}

export const BLOWS: Record<Blow, Word> = {
  salve: { many: 'Salves', one: 'salve', sort: 'salve', advice: 'Quand un cercle rouge s’ouvre sous toi, change de direction : la salve tombe à côté.' },
  canon: { many: 'Canon de siège', one: 'canon de siège', sort: 'salve', advice: 'Son gros obus est lent : tourne dès que le cercle rouge s’ouvre.' },
  titan: { many: 'Titan', one: 'obus lourd', sort: 'salve', advice: 'Près du Titan, ne t’arrête jamais : il vise longtemps avant de tirer.' },
  balles: { many: 'Tourelles', one: 'tourelles', sort: 'tir', advice: 'Ses tourelles tirent plus fort que les tiennes : éloigne-toi, ou prends des tourelles.' },
  poste: { many: 'Tirs visés', one: 'tir visé', sort: 'tir', advice: 'Quelqu’un te visait depuis son poste de tir : passe derrière une ruine.' },
  choc: { many: 'Chocs', one: 'choc', sort: 'choc', advice: 'Tourne avant le contact : un choc de côté ou de dos fait bien plus mal.' },
  poing: { many: 'Corps à corps', one: 'poing', sort: 'choc', advice: 'Ses coups rapides s’arrêtent sur une garde : lève-la avec le clic droit, puis réponds.' },
  lourd: { many: 'Coups lourds', one: 'coup lourd', sort: 'choc', advice: 'Son coup lourd se voit venir : dès que son bras se lève et fume, cogne vite, ça le coupe.' },
  pare: { many: 'Coups parés', one: 'paré', sort: 'choc', advice: 'Il était en garde : tiens le clic, un coup lourd brise sa garde.' },
  boule: { many: 'Boule', one: 'boule', sort: 'choc', advice: 'Sa boule ne frappe que de tout près : garde tes distances.' },
  saut: { many: 'Écrasement', one: 'saut', sort: 'choc', advice: 'Il t’a sauté dessus : bouge dès qu’il se tasse.' },
  flammes: { many: 'Flammes', one: 'flammes', sort: 'feu', advice: 'Ses flammes ne portent pas loin : recule.' },
  acide: { many: 'Acide', one: 'acide', sort: 'feu', advice: 'Il crache l’acide derrière lui : ne le suis pas de près.' },
  scie: { many: 'Scie', one: 'scie', sort: 'choc', advice: 'Sa scie coupe ce qui la touche : ne reste pas collé à lui.' },
  souffle: { many: 'Explosion', one: 'explosion', sort: 'choc', advice: 'Une machine détruite explose : éloigne-toi avant qu’elle saute.' },
  devoree: { many: 'Dévorée', one: 'dévorée', sort: 'equipage', advice: 'Abordée puis dévorée : garde ta vanne, et recrute des tireurs et un mécano.' },
  abordage: { many: 'Abordeurs', one: 'abordeurs', sort: 'equipage', advice: 'Son équipage t’a eu : recrute des tireurs, ils défendent ton pont.' },
  fusil: { many: 'Tireurs', one: 'tireurs', sort: 'equipage', advice: 'Ses tireurs te visaient de son pont : recrute les tiens.' },
  effondrement: { many: 'Bâtiment', one: 'bâtiment', sort: 'choc', advice: 'Recule dès qu’un bâtiment penche.' },
  tempete: { many: 'Tempête', one: 'tempête', sort: 'feu', advice: 'La tempête se referme : rentre dans le cercle calme, il est sur la carte.' },
  autre: { many: 'Autres coups', one: 'dégâts', sort: 'tir', advice: 'Quand ta coque baisse, fuis : elle se répare seule.' },
};
/** Trop de tirs dans le dos : c'est ça qu'il faut dire, pas l'arme. */
const TAIL = 'Tu lui montrais ton dos : là, chaque coup fait moitié plus mal. Fais-lui face.';
const EATEN = 'Blindage ouvert et coque presque vide, tu étais bon à dévorer : fuis dès qu’il s’ouvre.';

export interface Entry {
  t: number;
  who: number;
  by: number;
  blow: Blow;
  amount: number;
  /** Reçu dans le dos. */
  back: boolean;
}
export interface Share {
  blow: Blow;
  part: number;
}

/** Le bilan ne remonte pas plus loin, en secondes. */
const SPAN = 25;

/**
 * Le registre des coups : qui a touché qui, avec quoi, combien. Il écoute ce que l'arène raconte déjà,
 * il n'envoie rien : chacun tient le sien, et un joueur qui arrive commence une page blanche.
 */
export class Ledger {
  private pages: Entry[] = [];
  /** Le coup qui vient d'arriver, et ce qu'il devrait coûter. Écrit avant que le combat ne l'applique ; le vrai prix suit, avec `felt`. */
  last: Entry = { t: 0, who: -1, by: -1, blow: 'autre', amount: 0, back: false };
  /** Obus en l'air : de qui, quel genre, et quand ils tombent. */
  private flying: { by: number; blow: Blow; lands: number }[] = [];

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('shell', ({ by, warn, flight }) => {
      const { time } = combat.stage;
      this.flying = this.flying.filter((s) => s.lands > time - 1.5);
      // Le canon de siège part sans prévenir ; une salve égrène ses obus.
      this.flying.push({ by, blow: by === TITAN ? 'titan' : warn > 0 ? 'salve' : 'canon', lands: time + warn + flight });
    });
    arena.on('hurt', ({ who, by, amount, at, cause, zone }) => {
      const f = arena.fighter(who);
      if (!f?.alive) return;
      const blow = this.name(by, cause, zone, !at.some((c) => c));
      const from = arena.fighter(by)?.machine.position;
      this.last = { t: combat.stage.time, who, by, blow, amount: combat.foretell(f, [amount], cause, by) * f.sturdy, back: !!from && blow !== 'abordage' && fromBehind(f.machine, from) };
    });
    // La page ne garde que ce qui a vraiment coûté.
    arena.on('felt', ({ who, by, blow, share, back }) => {
      const f = arena.fighter(who);
      if (!f) return;
      const { time } = combat.stage;
      this.pages.push({ t: time, who, by, blow, amount: share * f.sturdy, back });
      if (this.pages.length > 60 && this.pages[0].t < time - SPAN) this.pages = this.pages.filter((e) => e.t > time - SPAN);
    });
  }

  begin() {
    this.pages = [];
    this.flying = [];
  }

  /** Quelqu'un repart à neuf : ses vieux coups ne comptent plus. */
  forget(who: number) {
    this.pages = this.pages.filter((e) => e.who !== who);
  }

  private name(by: number, cause: string, zone: string | undefined, nowhere: boolean): Blow {
    if (cause === 'obus') {
      const { time } = this.combat.stage;
      let [best, least] = [by === TITAN ? 'titan' as Blow : 'salve' as Blow, 1.5];
      for (const s of this.flying) if (s.by === by && Math.abs(s.lands - time) < least) [best, least] = [s.blow, Math.abs(s.lands - time)];
      return best;
    }
    // La main qui vise dit où elle touche ; les tourelles, non.
    if (cause === 'balles') return nowhere ? 'balles' : 'poste';
    if (cause === 'choc') {
      if (!nowhere) return 'choc';
      return zone === 'train' ? 'saut' : 'boule';
    }
    return cause in BLOWS ? (cause as Blow) : 'autre';
  }

  /** Ce qui a usé `who` ces dernières secondes, du pire au moindre. `by` : ne compte que ses coups. Les miettes sont laissées de côté. */
  shares(who: Fighter, by?: number): Share[] {
    const sums = new Map<Blow, number>();
    let all = 0;
    for (const e of this.pages) {
      if (e.who !== who.id || e.t < this.combat.stage.time - SPAN || (by !== undefined && e.by !== by)) continue;
      sums.set(e.blow, (sums.get(e.blow) ?? 0) + e.amount);
      all += e.amount;
    }
    if (!all) return [];
    return [...sums].map(([blow, sum]) => ({ blow, part: sum / all })).filter((s) => s.part >= 0.05).sort((a, b) => b.part - a.part).slice(0, 4);
  }

  /** Une seule leçon, tirée de ce qui a fait le plus mal. */
  advice(who: Fighter, cause: string): string {
    if (cause === 'devoree') return EATEN;
    const [worst] = this.shares(who);
    if (!worst) return cause in BLOWS ? BLOWS[cause as Blow].advice : BLOWS.autre.advice;
    const { sort } = BLOWS[worst.blow];
    if (sort === 'tir' || sort === 'choc') {
      let [tail, all] = [0, 0];
      for (const e of this.pages) if (e.who === who.id && e.by >= 0) {
        all += e.amount;
        if (e.back) tail += e.amount;
      }
      if (tail > all * 0.5) return TAIL;
    }
    return BLOWS[worst.blow].advice;
  }
}
