import type { Fate } from './boarding/events';
import type { Kit } from './arena';
import type { DriveId } from './drives';
import { granted, HEARTS, LEANS, PATH_IDS, PATHS, pathOf, shapePath, STEPS, tally, tierOf, type PathId, type Tally } from './paths';
import { eclipsed, IN_PLAY, legendOdds, PIECES, total, type Boost, type PieceId } from './pieces';
import type { Rng } from './random';
import { COUNTERS, REVANCHE, type Bully } from './revanche';
import { clashes, SHAPE_IDS, SHAPE_LEVELS, SHAPES, type ShapeId } from './shapes/kinds';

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
      A: { name: 'Usine large', effect: 'Plus large, sur une rangée de chenilles en plus' },
      B: { name: 'Convoi blindé', effect: 'Plus longue, avec un train de chenilles en plus derrière' },
    },
  },
  roues: {
    name: 'Roues',
    pitch: 'Un morceau de paquebot sur des roues dépareillées, le plus rapide, avec un grappin qui porte loin',
    growth: 'Devient un train de la route',
    forms: {
      A: { name: 'Train de route', effect: 'Une remorque de plus derrière toi' },
      B: { name: 'Monstre', effect: 'Des roues énormes, et une cabine perchée tout en haut' },
    },
  },
  pattes: {
    name: 'Pattes',
    pitch: 'Un haut-fourneau qui marche : il attrape et pivote sur place',
    growth: 'Devient une tour qui marche',
    forms: {
      A: { name: 'Plateforme', effect: 'Plus longue, avec deux pattes en plus' },
      B: { name: 'Tour', effect: 'Un étage de plus, sur des pattes bien plus longues' },
    },
  },
};

/** `against` : proposée exprès contre celui qui me domine, son nom et sa voie. */
export type Offer = { kind: 'piece'; id: PieceId; against?: { name: string; path: PathId } } | { kind: 'form'; form: Form } | { kind: 'shape'; id: ShapeId };

/** Ferraille cumulée pour atteindre chaque niveau. Pas de niveaux plus lointains : seul le premier les atteindrait, et il s'envolerait. */
const LEVELS = [0, 35, 105, 220, 390, 620, 920, 1330, 1900, 2650, 3600, 4800];
export const TOP_LEVEL = LEVELS.length;
/** Niveaux où la machine change de taille au lieu de gagner un module. */
const GROWTH = [4, 8];
/** Cœurs de géants qui donnent une carte, à chaque taille. */
const HEART_CARDS = 2;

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
  /** Parts en plus : coque, réparation sous le feu (par seconde), réparation au calme. */
  hull: number;
  patch: number;
  mend: number;
  bash: number;
  ambush: number;
  salvo: number;
  reload: number;
  /** Places en plus à bord. */
  room: number;
  might: number;
  /** Ce qu'on paie pour quelqu'un, de 0 à 1. */
  hire: number;
  steam: number;
}

/** Pourquoi une carte est conseillée, ou ce qu'elle ferait avancer. */
export interface Advice {
  path: PathId;
  /** Pièces de cette voie avant et après ce choix. */
  from: number;
  to: number;
  /** Palier que ce choix ouvre tout de suite, de 1 à 3 ; 0 sinon. */
  opens: number;
  /** La carte conseillée, une seule par tirage, et la raison en une phrase. */
  best: boolean;
  why: string;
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
  /** Pièces arrachées à l'abordage. Elles comptent double dans leur voie, donnent moitié plus, et ne se volent plus. */
  readonly trophies = new Set<PieceId>();
  /** Places gagnées en enrôlant, en plus de celles des pièces. */
  quarters = 0;
  /** Ce que vaut chaque sort du prochain vaincu, de 0 à 3 : celui qu'on vient de choisir retombe, les deux autres montent. */
  stakes: Record<Fate, number> = { devorer: 1, arracher: 1, enroler: 1 };
  /** Les propositions en attente d'un choix. */
  offers: Offer[] = [];
  /** Cœurs de géants avalés : chacun donne un choix dans sa famille. */
  private hearts: Family[] = [];
  /** Cœurs qui ont déjà donné une carte, par taille : au-delà, un cœur ne vaut plus que sa ferraille. */
  private fed = [0, 0, 0];
  /** Famille du cœur dont viennent les propositions, sinon null. */
  gift: Family | null = null;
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

  /** Ferraille à retrouver après une destruction : jusque-là, elle compte plusieurs fois pour grandir. */
  arrears = 0;
  /** Celui qui me domine en ce moment, dit par la partie ; rien quand je mène. */
  bully: Bully | null = null;
  /** Tirages déjà faits : le tout premier est du pur hasard. */
  drawn = 0;

  /** Grandir : la ferraille compte plusieurs fois tant qu'on n'a pas retrouvé ce qu'on avait avant d'être détruit, et pas au-delà. */
  private grow(won: number) {
    const fast = Math.min(won * REVANCHE.back, Math.max(0, this.arrears - this.scrap));
    this.scrap += fast + (won - fast / REVANCHE.back);
  }
  /** Loin derrière le premier, on ramasse plus : du poids pour de vrai, jusqu'à l'avoir de nouveau en vue. */
  get windfall() {
    return this.bully?.far ? REVANCHE.gain : 1;
  }

  gain(scrap: number, family?: Family, points = 1) {
    const won = scrap * this.stats.greed * this.windfall;
    this.grow(won);
    this.earned += won;
    if (family) this.finds[family] += points;
    this.advance();
  }

  /** Ferraille reprise telle quelle, sans bonus : elle ne se multiplie pas de main en main. Elle aide quand même à rattraper son retard. */
  recover(scrap: number) {
    this.grow(scrap);
    this.earned += scrap;
    this.advance();
  }

  /** Le cœur d'un géant : une pièce de sa famille, en plus des niveaux. */
  heart(family: Family) {
    // Peu de choix, mais qui comptent : deux cœurs par taille donnent une carte.
    if (this.fed[this.size - 1] >= HEART_CARDS) return;
    this.fed[this.size - 1]++;
    this.hearts.push(family);
    this.advance();
  }

  /** Plus rien à ouvrir à cette taille : on grandit. Le métal est fini, personne ne doit rester coincé. */
  outgrow() {
    const next = GROWTH[this.size - 1];
    if (next) this.scrap = Math.max(this.scrap, LEVELS[next - 1] * this.cost);
    this.advance();
  }

  /** Combien de choix attendent, celui de la table compris. */
  get waiting() {
    if (!this.offers.length) return 0;
    let n = 1 + this.hearts.length;
    for (let l = this.level; l < TOP_LEVEL && this.scrap >= LEVELS[l] * this.cost; l++) n++;
    return n;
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
      // Un niveau de transformation en montre deux, et une pièce de la voie qu'on suit : refuser de se transformer est un vrai choix.
      const wild = SHAPE_LEVELS.includes(this.level) ? this.transform(2) : [];
      const plain = this.draw();
      if (wild.length > 1) {
        const mine = plain.filter((o) => o.kind === 'piece' && pathOf(o.id) === this.leaning[0]);
        this.offers = this.shuffle([...wild.map((id): Offer => ({ kind: 'shape', id })), ...(mine.length ? mine : plain).slice(0, 1)]);
      } else this.offers = plain;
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
    return { base: this.base, forms: [...this.forms], pieces: [...this.pieces], shapes: [...this.shapes], trophies: [...this.trophies] };
  }

  /** Prend exactement ce corps-là : copie d'une machine simulée ailleurs. */
  wear({ forms, pieces, shapes, trophies = [] }: Kit) {
    this.trophies.clear();
    for (const id of trophies) this.trophies.add(id);
    this.tallied = null;
    this.forms = [...forms];
    this.pieces.clear();
    for (const [id, born] of pieces) this.pieces.set(id, born);
    this.shapes.clear();
    for (const [id, born] of shapes) this.shapes.set(id, born);
  }

  /** Où on en est : niveau, trouvailles, cartes sur la table. Le corps, lui, est dans `kit`. */
  get progressed() {
    const { scrap, level, arrears, drawn, finds, hearts, gift, offers, fed, quarters, stakes } = this;
    return { scrap, level, arrears, drawn, finds, hearts, gift, offers, fed, quarters, stakes };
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

  /** Une pièce prise sur le pont d'un vaincu : la même, en mieux. Celle qu'on avait déjà y gagne aussi. */
  honour(id: PieceId) {
    this.steal(id);
    this.trophies.add(id);
    this.tallied = null;
  }

  /** On a choisi : ce sort-là rapportera moins la prochaine fois, les deux autres davantage. */
  settle(what: Fate) {
    const { stakes } = this;
    for (const k of Object.keys(stakes) as Fate[]) stakes[k] = k === what ? 0 : Math.min(3, stakes[k] + 1);
  }

  /** Une pièce qu'on vient de nous arracher. */
  lose(id: PieceId) {
    this.trophies.delete(id);
    return this.pieces.delete(id);
  }

  /** Ce qu'on retrouverait, détruite maintenant : une taille en dessous, quelques niveaux de moins. */
  get fallback(): { size: Size; level: number } {
    const size = Math.max(1, this.size - 1) as Size;
    const [least, most] = [size > 1 ? GROWTH[size - 2] : 1, GROWTH[size - 1] - 1];
    return { size, level: Math.max(least, Math.min(most, this.level - REVANCHE.drop)) };
  }

  /** Les pièces qui la suivraient : `first` à coup sûr, puis les plus belles, une par niveau. `lost` reste dans l'épave. */
  spared(first: PieceId | null, lost: PieceId | null = null): PieceId[] {
    const { level } = this.fallback;
    const kept: PieceId[] = [];
    for (const id of new Set([...(first ? [first] : []), ...this.prized()])) {
      const { needs, combo } = PIECES[id];
      if (kept.length >= level || !this.pieces.has(id) || (id === lost && id !== first) || id === 'mitrailleuse') continue;
      // Une pièce qui se monte sur une autre ne vient pas sans elle.
      if ((needs && !kept.includes(needs)) || combo?.some((c) => !kept.includes(c))) continue;
      kept.push(id);
    }
    return kept;
  }

  /** Détruite : on revient une taille en dessous, avec une part de ses pièces. */
  restart(first: PieceId | null, lost: PieceId | null = null) {
    const { size, level } = this.fallback;
    const kept = this.spared(first, lost);
    this.arrears = Math.max(this.arrears * 0.6, this.scrap * REVANCHE.whole);
    this.scrap = LEVELS[level - 1] * this.cost;
    this.level = level;
    this.wear({
      base: this.base,
      forms: this.forms.slice(0, size - 1),
      shapes: [...this.shapes].filter(([, born]) => born <= size),
      pieces: [['mitrailleuse', 1], ...kept.map((id): [PieceId, Size] => [id, Math.min(size, this.pieces.get(id)!) as Size])],
      trophies: [...this.trophies].filter((id) => kept.includes(id)),
    });
    this.offers = [];
    this.hearts = [];
    this.fed = [0, 0, 0];
    this.gift = null;
    this.quarters = 0;
  }

  /** Régions encore d'origine : ce sont les seules qu'on propose de refaire. */
  get free(): ShapeId[] {
    const taken = [...this.shapes.keys()];
    return SHAPE_IDS.filter((id) => !clashes(id, taken));
  }

  /** Pièces par voie, et paliers ouverts. */
  get tally(): Tally {
    return tally([...this.pieces.keys(), ...this.trophies], this.shapes.keys());
  }

  /** La voie où on est le plus avancé, puis les autres. À égalité, celle que la base préfère. */
  /** Ses pièces, de la plus chère à la moins chère : légendaires, puis celles de sa voie, la mitrailleuse du départ en dernier. */
  prized(ids: Iterable<PieceId> = this.pieces.keys()): PieceId[] {
    const order = this.leaning;
    const rank = (id: PieceId) => {
      const path = pathOf(id);
      return id === 'mitrailleuse' ? 99 : PIECES[id].rarity === 'legendaire' ? -1 : path ? order.indexOf(path) : 9;
    };
    return [...ids].sort((a, b) => rank(a) - rank(b));
  }

  get leaning(): PathId[] {
    const n = this.tally;
    const lean = LEANS[this.base].map(([id]) => id);
    const taste = (id: PathId) => n[id] + (lean.includes(id) ? 0.5 - lean.indexOf(id) * 0.2 : 0);
    return [...PATH_IDS].sort((a, b) => taste(b) - taste(a));
  }

  /** Ce que chaque carte sur la table fait avancer. Une seule est conseillée, et on dit pourquoi. */
  get advice(): (Advice | null)[] {
    const n = this.tally;
    const [main] = this.leaning;
    const list = this.offers.map((offer): Advice | null => {
      const path = offer.kind === 'form' ? null : offer.kind === 'shape' ? shapePath(offer.id) : pathOf(offer.id);
      if (!path) return null;
      const [from, to] = [n[path], n[path] + 1];
      return { path, from, to, opens: tierOf(to) > tierOf(from) ? tierOf(to) : 0, best: false, why: '' };
    });
    const worth = (a: Advice) => a.from * 2 + (a.opens ? 3 : 0) + (a.path === main ? 1 : 0);
    const [best] = list.filter((a) => a !== null).sort((a, b) => worth(b) - worth(a));
    if (!best || worth(best) <= 0) return list;
    const { name, tiers } = PATHS[best.path];
    best.best = true;
    const next = STEPS[tierOf(best.to)];
    const left = next ? next - best.to : 0;
    if (best.opens) best.why = `Ouvre le palier « ${tiers[best.opens - 1].name} »`;
    else if (best.from) best.why = left ? `Tu es ${name} : encore ${left} ${left > 1 ? 'pièces' : 'pièce'} après celle-ci pour « ${tiers[tierOf(best.to)].name} »` : `Tu es ${name} jusqu’au bout : elle te renforce encore`;
    else best.why = LEANS[this.base].find(([id]) => id === best.path)?.[1] ?? 'Une bonne voie pour commencer';
    return list;
  }

  /** Des transformations de voies différentes : celle qu'on suit d'abord. */
  private transform(count: number): ShapeId[] {
    const order = this.leaning;
    const left = this.free.map((id) => ({ id, k: order.indexOf(shapePath(id)) + this.rng() * 2.2 })).sort((a, b) => a.k - b.k).map(({ id }) => id);
    const picked: ShapeId[] = [];
    for (const id of left) if (picked.length < count && !picked.some((o) => SHAPES[o].region === SHAPES[id].region)) picked.push(id);
    return picked;
  }

  /** Légendaires déjà montées. */
  private get legends() {
    return [...this.pieces.keys()].filter((id) => PIECES[id].rarity === 'legendaire').length;
  }

  /**
   * Trois cartes, trois directions : la voie qu'on suit, celle qui vient ensuite, et une ouverture.
   * Choisir, c'est donc choisir où on va. Jamais quelle carte est la plus rare : elles se valent.
   * Le cœur d'un géant ne donne que ses voies à lui.
   * Le tout premier tirage est du pur hasard. Ensuite, si quelqu'un me domine, la troisième carte sert contre lui.
   */
  private draw(only?: Family): Offer[] {
    const { pieces, rng } = this;
    const n = this.tally;
    const pool = IN_PLAY.filter((id) => {
      const { needs, combo } = PIECES[id];
      return !pieces.has(id) && (!needs || pieces.has(needs)) && (!combo || combo.every((c) => pieces.has(c)));
    });
    const picked: PieceId[] = [];
    const topics = () => picked.map((id) => PIECES[id].topic);
    const from = (path: PathId, golden = false) => {
      let left = pool.filter((id) => pathOf(id) === path && !picked.includes(id) && (PIECES[id].rarity === 'legendaire') === golden && !picked.some((o) => eclipsed(id, o) || eclipsed(o, id)));
      const fresh = left.filter((id) => !topics().includes(PIECES[id].topic));
      if (fresh.length) left = fresh;
      return left.length ? left[Math.floor(rng() * left.length)] : null;
    };
    const order = this.leaning;
    const [main, second, ...rest] = order;
    const other = rest[Math.floor(rng() * rest.length)];
    const blind = !this.drawn++ && !only;
    const luck = [...PATH_IDS].map((id) => ({ id, k: blind ? rng() : 0 })).sort((a, b) => a.k - b.k).map(({ id }) => id);
    const { bully } = this;
    const foe = blind || only || !REVANCHE.against || !bully?.path ? null : { name: bully.name, path: bully.path };
    // Bien engagé dans une voie, elle offre deux de ses cartes ; sinon, trois voies différentes.
    const wants = only ? [...HEARTS[only], ...HEARTS[only], ...HEARTS[only]].slice(0, 3) : blind ? luck.slice(0, 3) : n[main] >= STEPS[0] ? [main, rng() < 0.5 ? main : second, other] : [main, second, other];
    // Une combinaison possible passe toujours en premier, à la place d'une carte de sa voie si elle y est.
    const [combo] = pool.filter((id) => PIECES[id].combo && !only);
    if (combo) {
      picked.push(combo);
      const same = wants.indexOf(pathOf(combo)!);
      wants.splice(same < 0 ? 1 : same, 1);
    }
    if (rng() < legendOdds(!!only, this.size, this.legends) * (bully ? REVANCHE.luck : 1)) {
      const gold = from(wants[0], true);
      if (gold) {
        picked.push(gold);
        wants.shift();
      }
    }
    const helps = (id: PieceId) => !!foe && id in COUNTERS[foe.path];
    for (const [i, path] of wants.entries()) {
      let id = from(path);
      // La dernière place, si rien de déjà tiré ne sert contre lui.
      if (foe && i === wants.length - 1 && !picked.some(helps)) {
        const against = pool.filter((o) => helps(o) && !picked.includes(o) && !picked.some((p) => eclipsed(o, p) || eclipsed(p, o)));
        if (against.length) id = against[Math.floor(rng() * against.length)];
      }
      if (id) picked.push(id);
    }
    // Une voie épuisée : on complète avec ce qui reste, en suivant ses préférences.
    for (const path of only ? HEARTS[only] : order) while (picked.length < 3) {
      const id = from(path);
      if (!id) break;
      picked.push(id);
    }
    const [marked] = picked.filter(helps).reverse();
    return this.shuffle(picked.map((id): Offer => (foe && id === marked ? { kind: 'piece', id, against: foe } : { kind: 'piece', id })));
  }

  /** La carte conseillée n'est pas toujours à la même place. */
  private shuffle(offers: Offer[]) {
    for (let i = offers.length - 1; i > 0; i--) {
      const k = Math.floor(this.rng() * (i + 1));
      [offers[i], offers[k]] = [offers[k], offers[i]];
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

  /** Ce que les trophées donnent en plus : la moitié de leur effet, et au moins un pour ce qui se compte. */
  private pride(key: keyof Boost) {
    let sum = 0;
    for (const id of this.trophies) {
      const v = PIECES[id].boost[key] ?? 0;
      sum += Number.isInteger(v) ? Math.ceil(v / 2) : v / 2;
    }
    return sum;
  }

  private reckon(): Stats {
    const tiers = this.tally;
    const sum = (key: keyof Boost) => total(this.pieces.keys(), key) + this.pride(key) + granted(tiers, key);
    const fire = this.pieces.has('cracheur');
    return {
      speed: 1 + sum('speed'),
      agility: 1 + sum('agility'),
      sprint: sum('sprint'),
      sprintPower: fire ? 2 : 1.6,
      wide: sum('wide'),
      deep: Math.min(1, sum('deep')),
      // Les roues ont le tambour le plus étroit : ce qu'elles soulèvent, elles le trient mieux.
      sift: this.twice('sift') * (1 + sum('sift')) * [1, 1.15, 1.35][this.size - 1] * (this.base === 'roues' ? 1.15 : 1),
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
      greed: (1 + sum('greed')) * this.twice('greed') * (this.base === 'roues' ? 1.12 : 1),
      loot: (1 + sum('loot')) * this.twice('loot'),
      pups: sum('pups'),
      scouts: sum('scouts'),
      hull: sum('hull'),
      patch: sum('patch'),
      mend: 1 + sum('mend'),
      bash: 1 + sum('bash'),
      ambush: sum('ambush'),
      // Plus d'obus, aussi (shapes/battery.ts) : en tout, la salve double.
      salvo: (1 + sum('salvo')) * (this.shapes.has('batterie') ? 1.25 : 1),
      reload: 1 + sum('reload'),
      room: sum('room') + (this.shapes.has('ville') ? 6 : 0),
      might: 1 + sum('might'),
      hire: Math.max(0.35, 1 - sum('hire')),
      steam: 1 + sum('steam'),
    };
  }
}
