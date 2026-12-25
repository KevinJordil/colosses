import type { Kit } from './arena';
import type { DriveId } from './drives';
import { eclipsed, oddsOf, PIECE_IDS, PIECES, RARITY_IDS, total, type Odds, type Boost, type PieceId } from './pieces';
import type { Rng } from './random';
import { SHAPE_IDS, SHAPE_LEVELS, SHAPE_ODDS, SHAPES, type ShapeId } from './shapes/kinds';

export type Family = 'acier' | 'moteurs' | 'cuivre' | 'chimie';
export const FAMILIES: Record<Family, { name: string; color: string }> = {
  acier: { name: 'Acier', color: '#d4dde2' },
  moteurs: { name: 'Moteurs', color: '#ff8a2a' },
  cuivre: { name: 'Cuivre', color: '#45c2a0' },
  chimie: { name: 'Chimie', color: '#a8f03c' },
};
export const FAMILY_IDS = Object.keys(FAMILIES) as Family[];

export type Size = 1 | 2 | 3;
/** Une façon de grandir. Chaque base a les deux siennes. */
export type Form = 'A' | 'B';

export const BASES: Record<DriveId, { name: string; pitch: string; growth: string; forms: Record<Form, { name: string; effect: string }> }> = {
  chenilles: {
    name: 'Chenilles',
    pitch: 'Une chaudière posée de travers, la gueule grande ouverte : il tire les épaves avec ses chaînes, droit devant',
    growth: 'Devient une usine',
    forms: {
      A: { name: 'Usine large', effect: 'S’élargit et se pose sur une rangée de chenilles en plus' },
      B: { name: 'Convoi blindé', effect: 'S’allonge, un train de chenilles en plus derrière' },
    },
  },
  roues: {
    name: 'Roues',
    pitch: 'Un morceau de paquebot sur des roues dépareillées, le plus rapide, avec un grappin qui porte loin',
    growth: 'Devient un train de la route',
    forms: {
      A: { name: 'Train de route', effect: 'Attelle une remorque de plus, avec ses modules' },
      B: { name: 'Monstre', effect: 'Roues énormes, cabine perchée' },
    },
  },
  pattes: {
    name: 'Pattes',
    pitch: 'Un haut-fourneau qui marche : il attrape et pivote sur place',
    growth: 'Devient une tour qui marche',
    forms: {
      A: { name: 'Plateforme', effect: 'S’allonge et gagne deux pattes' },
      B: { name: 'Tour', effect: 'Monte d’un étage sur des pattes bien plus longues' },
    },
  },
};

export type Offer = { kind: 'piece'; id: PieceId } | { kind: 'form'; form: Form } | { kind: 'shape'; id: ShapeId };

/** Ferraille cumulée pour atteindre chaque niveau. Pas de niveaux plus lointains : seul le premier les atteindrait, et il s'envolerait. */
const LEVELS = [0, 35, 105, 220, 390, 620, 920, 1330, 1900, 2650, 3600, 4800];
export const TOP_LEVEL = LEVELS.length;
/** Niveaux où la machine change de taille au lieu de gagner un module. */
const GROWTH = [4, 8];

/** Ce que valent ensemble la machine et toutes ses pièces. */
export interface Stats {
  /** Multiplicateurs. */
  speed: number;
  agility: number;
  /** Secondes de sprint ; 0 sans réacteur. */
  sprint: number;
  sprintPower: number;
  wide: number;
  deep: number;
  sift: number;
  vacuum: number;
  reach: number;
  reel: number;
  digest: number;
  /** Épaves tirées à la fois. */
  meals: number;
  /** Plus grosse épave avalable. */
  bite: number;
  /** Plus gros obstacle renversable. */
  ram: number;
  /** Portée des étiquettes d'épaves, en mètres. */
  radar: number;
  guns: number;
  fireRate: number;
  fireRange: number;
  /** Parts évitées, de 0 à 1. */
  shelter: number;
  grip: number;
  loot: number;
  /** Multiplie toute la ferraille gagnée. */
  greed: number;
  /** Petites forteresses et robots qui accompagnent la machine. */
  pups: number;
  scouts: number;
}

/** Le parcours d'un joueur : ce qu'il a trouvé, choisi, et ce qu'on lui propose. Aucun affichage ici. */
export class Evolution {
  scrap = 0;
  level = 1;
  forms: Form[] = [];
  /** Pièces montées, dans l'ordre, avec la taille qu'avait la machine en les trouvant. */
  readonly pieces = new Map<PieceId, Size>([['mitrailleuse', 1]]);
  /** Transformations montées, avec la taille d'alors. */
  readonly shapes = new Map<ShapeId, Size>();
  readonly finds: Record<Family, number> = { acier: 0, moteurs: 0, cuivre: 0, chimie: 0 };
  /** Les propositions en attente d'un choix. */
  offers: Offer[] = [];
  /** Cœurs de géants avalés : chacun donne un choix dans sa famille. */
  private hearts: Family[] = [];
  /** Famille du cœur dont viennent les propositions, sinon null. */
  gift: Family | null = null;
  /** Chances du tirage affiché. */
  odds: Odds = oddsOf(false, 1, 0);

  constructor(readonly base: DriveId, private rng: Rng) {}

  get size(): Size {
    return (1 + this.forms.length) as Size;
  }

  /** Ce que coûtent les niveaux : 1 en balade, plus dans une vraie partie, pour que la croissance dure. */
  cost = 1;

  /** Avancement vers le prochain niveau, de 0 à 1. */
  get progress() {
    if (this.level >= TOP_LEVEL) return 1;
    return Math.min(1, (this.scrap / this.cost - LEVELS[this.level - 1]) / (LEVELS[this.level] - LEVELS[this.level - 1]));
  }

  /** Ferraille manquante pour le prochain niveau. */
  get missing() {
    return this.level >= TOP_LEVEL ? 0 : Math.max(0, LEVELS[this.level] * this.cost - this.scrap);
  }

  /** Toute la ferraille gagnée avec ce corps ; la soute et le classement s'en nourrissent. */
  earned = 0;

  /** Niveau à rattraper après une destruction : jusque-là, la ferraille compte triple pour grandir. */
  arrears = 0;

  gain(scrap: number, family?: Family, points = 1) {
    const won = scrap * (1 + total(this.pieces.keys(), 'greed')) * this.twice('greed');
    this.scrap += won * (this.scrap < this.arrears ? 3 : 1);
    this.earned += won;
    if (family) this.finds[family] += points;
    this.advance();
  }

  /** Ferraille reprise telle quelle, sans bonus. */
  recover(scrap: number) {
    this.scrap += scrap;
    this.earned += scrap;
    this.advance();
  }

  /** Le cœur d'un géant : une pièce de sa famille, en plus des niveaux. */
  heart(family: Family) {
    this.hearts.push(family);
    this.advance();
  }

  /** Plus rien à ouvrir à cette taille : on grandit. Le métal est fini, personne ne doit rester coincé. */
  outgrow() {
    const next = GROWTH[this.size - 1];
    if (next) this.scrap = Math.max(this.scrap, LEVELS[next - 1] * this.cost);
    this.advance();
  }

  /** Un choix à la fois ; les cœurs passent d'abord. */
  private advance() {
    if (this.offers.length) return;
    this.gift = this.hearts.shift() ?? null;
    if (this.gift) {
      this.offers = this.draw(this.gift);
      if (this.offers.length) return;
      this.gift = null;
    }
    if (this.level >= TOP_LEVEL || this.scrap < LEVELS[this.level] * this.cost) return;
    this.level++;
    if (GROWTH.includes(this.level)) this.offers = [{ kind: 'form', form: 'A' }, { kind: 'form', form: 'B' }];
    else {
      const wild = SHAPE_LEVELS.includes(this.level) ? this.transform(3) : [];
      this.offers = wild.length > 1 ? wild : this.draw();
    }
  }

  choose(index: number): Offer | null {
    const offer = this.offers[index];
    if (!offer) return null;
    if (offer.kind === 'form') this.forms.push(offer.form);
    else if (offer.kind === 'shape') this.shapes.set(offer.id, this.size);
    else this.pieces.set(offer.id, this.size);
    this.offers = [];
    this.advance();
    return offer;
  }

  /** Tout ce qui décrit le corps, pour le redessiner ailleurs. */
  get kit(): Kit {
    return { base: this.base, forms: [...this.forms], pieces: [...this.pieces], shapes: [...this.shapes] };
  }

  /** Prend exactement ce corps-là : copie d'une machine simulée ailleurs. */
  wear({ forms, pieces, shapes }: Kit) {
    this.forms = [...forms];
    this.pieces.clear();
    for (const [id, born] of pieces) this.pieces.set(id, born);
    this.shapes.clear();
    for (const [id, born] of shapes) this.shapes.set(id, born);
  }

  /** Où on en est : niveau, trouvailles, cartes sur la table. Le corps, lui, est dans `kit`. */
  get progressed() {
    const { scrap, level, arrears, finds, hearts, gift, offers, odds } = this;
    return { scrap, level, arrears, finds, hearts, gift, offers, odds };
  }

  /** Reprend un parcours là où un autre ordinateur l'avait laissé. */
  carryOn({ finds, ...rest }: Evolution['progressed']) {
    Object.assign(this.finds, finds);
    Object.assign(this, rest);
  }

  /** Pièce arrachée à un autre. Faux si on l'avait déjà : elle ne vaut alors que son poids de ferraille. */
  steal(id: PieceId) {
    if (this.pieces.has(id)) return false;
    this.pieces.set(id, this.size);
    // Une carte sur la table proposait la même : on retire.
    if (this.offers.some((o) => o.kind === 'piece' && o.id === id)) this.offers = this.draw(this.gift ?? undefined);
    return true;
  }

  /** Une pièce qu'on vient de nous arracher. */
  lose(id: PieceId) {
    return this.pieces.delete(id);
  }

  /** Détruite : on repart de la plus petite taille, avec une seule pièce sauvée. */
  restart(kept: PieceId | null) {
    this.arrears = Math.max(this.arrears * 0.6, this.scrap * 0.6);
    this.scrap = 0;
    this.level = 1;
    this.wear({ base: this.base, forms: [], shapes: [], pieces: [['mitrailleuse', 1]] });
    if (kept) this.pieces.set(kept, 1);
    this.offers = [];
    this.hearts = [];
    this.gift = null;
  }

  /** Régions encore d'origine : ce sont les seules qu'on propose de refaire. */
  get free(): ShapeId[] {
    const taken = [...this.shapes.keys()].map((id) => SHAPES[id].region);
    return SHAPE_IDS.filter((id) => !taken.includes(SHAPES[id].region));
  }

  /** Des transformations tirées au sort, une par région : le choix, c'est quelle partie de soi on sacrifie. */
  private transform(count: number): Offer[] {
    const left = this.free;
    const picked: ShapeId[] = [];
    while (picked.length < count && left.length) {
      const id = left.splice(Math.floor(this.rng() * left.length), 1)[0];
      if (!picked.some((o) => SHAPES[o].region === SHAPES[id].region)) picked.push(id);
    }
    return picked.map((id) => ({ kind: 'shape', id }));
  }

  /** Légendaires déjà montées. */
  private get legends() {
    return [...this.pieces.keys()].filter((id) => PIECES[id].rarity === 'legendaire').length;
  }

  /** Des pièces tirées au sort, toutes différentes, surtout selon ce qu'on a trouvé. */
  private draw(only?: Family): Offer[] {
    const { pieces } = this;
    const known = (id: PieceId) => PIECES[id].families.reduce((s, f) => s + this.finds[f], 0);
    const pool = PIECE_IDS.filter((id) => {
      const { needs, combo } = PIECES[id];
      return !pieces.has(id) && (!needs || pieces.has(needs)) && (!combo || combo.every((c) => pieces.has(c)));
    });
    const odds = (this.odds = oddsOf(!!only, this.size, this.legends));
    const topic = (id: PieceId) => PIECES[id].topic;
    const draft = (left: PieceId[]) => {
      // Une famille jamais trouvée reste rare, sans être impossible.
      const weights = left.map((id) => (known(id) ? 1 + Math.sqrt(known(id)) : 0.15));
      let roll = this.rng() * weights.reduce((a, b) => a + b, 0);
      return left[Math.max(0, weights.findIndex((w) => (roll -= w) <= 0))];
    };
    // Une combinaison possible passe toujours en premier.
    const picked = pool.filter((id) => PIECES[id].combo).slice(0, 1);
    // La légendaire se joue une seule fois pour tout le tirage : il n'y en a donc jamais deux.
    const golden = pool.filter((id) => PIECES[id].rarity === 'legendaire' && !picked.some((o) => eclipsed(id, o) || eclipsed(o, id)));
    if (this.rng() < odds.legendaire && golden.length) picked.push(draft(golden));
    while (picked.length < 3 + total(pieces.keys(), 'choices')) {
      // Jamais deux cartes dont l'une fait la même chose en moins bien.
      let left = pool.filter((id) => !picked.includes(id) && !PIECES[id].combo && PIECES[id].rarity !== 'legendaire' && !picked.some((o) => eclipsed(id, o) || eclipsed(o, id)));
      if (!left.length) break;
      // La rareté d'abord. S'il n'en reste pas, on prend la plus proche en dessous, puis au-dessus.
      let roll = this.rng();
      const rank = Math.max(0, RARITY_IDS.slice(0, 3).findIndex((r) => (roll -= odds[r]) <= 0));
      const near = [rank, rank - 1, rank - 2, rank + 1, rank + 2].find((r) => left.some((id) => PIECES[id].rarity === RARITY_IDS[r]))!;
      left = left.filter((id) => PIECES[id].rarity === RARITY_IDS[near]);
      // Un cœur donne d'abord sa propre famille. Et jamais deux cartes sur le même sujet si on peut.
      for (const wish of [(id: PieceId) => !only || PIECES[id].families.includes(only), (id: PieceId) => !picked.some((o) => topic(o) === topic(id))]) {
        const kept = left.filter(wish);
        if (kept.length) left = kept;
      }
      picked.push(draft(left));
    }
    // La plus belle carte n'est pas toujours à la même place.
    for (let i = picked.length - 1; i > 0; i--) {
      const k = Math.floor(this.rng() * (i + 1));
      [picked[i], picked[k]] = [picked[k], picked[i]];
    }
    const offers = picked.map((id): Offer => ({ kind: 'piece', id }));
    // Un cœur de géant cache parfois une transformation, à la place d'une de ses cartes.
    if (only && offers.length > 2 && this.rng() < SHAPE_ODDS) {
      const [wild] = this.transform(1);
      if (wild) offers[Math.floor(this.rng() * offers.length)] = wild;
    }
    return offers;
  }

  private twice(what: 'sift' | 'loot' | 'greed') {
    return [...this.pieces.keys()].some((id) => PIECES[id].double === what) ? 2 : 1;
  }

  /** Ce que donnent les pièces, recalculé seulement quand elles ont changé : on le lit des centaines de fois par image. */
  get stats(): Stats {
    const { pieces, shapes, size, tallied } = this;
    let same = tallied !== null && tallied.size === size && tallied.shapes === shapes.size && tallied.pieces.length === pieces.size;
    if (same) {
      let i = 0;
      for (const id of pieces.keys()) if (tallied!.pieces[i++] !== id) { same = false; break; }
      for (const id of shapes.keys()) if (!tallied!.forms.includes(id)) { same = false; break; }
    }
    if (!same) this.tallied = { size, shapes: shapes.size, forms: [...shapes.keys()], pieces: [...pieces.keys()], stats: this.reckon() };
    return this.tallied!.stats;
  }
  private tallied: { size: number; shapes: number; forms: string[]; pieces: PieceId[]; stats: Stats } | null = null;

  private reckon(): Stats {
    const sum = (key: keyof Boost) => total(this.pieces.keys(), key);
    const fire = this.pieces.has('cracheur');
    return {
      speed: 1 + sum('speed'),
      agility: 1 + sum('agility'),
      sprint: sum('sprint'),
      sprintPower: fire ? 2 : 1.6,
      wide: sum('wide'),
      deep: Math.min(1, sum('deep')),
      sift: this.twice('sift') * (1 + sum('sift')) * [1, 1.15, 1.35][this.size - 1],
      vacuum: sum('vacuum'),
      reach: 1 + sum('reach'),
      reel: 1 + sum('reel'),
      digest: 1 + sum('digest'),
      meals: 1 + sum('hands'),
      bite: this.size + sum('bite') + (this.shapes.has('machoires') ? 1 : 0),
      ram: this.shapes.has('geantes') ? 3 : this.size + sum('ram'),
      radar: [100, 260, 2000][Math.min(2, sum('radar'))],
      guns: sum('guns'),
      fireRate: 1 + sum('fireRate'),
      fireRange: 1 + sum('fireRange'),
      shelter: Math.min(1, sum('shelter')),
      grip: Math.min(1, sum('grip')),
      greed: (1 + sum('greed')) * this.twice('greed'),
      loot: (1 + sum('loot')) * this.twice('loot'),
      pups: sum('pups'),
      scouts: sum('scouts'),
    };
  }
}
