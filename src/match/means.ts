import type { Fighter } from '../arena';
import type { Site } from '../sites';

/** Les petits bonshommes qu'on peut embaucher. */
export type Hand = 'tireur' | 'abordeur' | 'pillard' | 'mecano';

/** Un bâtiment qu'on démolit petit à petit. `left` de 1 (debout) à 0 (par terre) ; `busy` : quelqu'un y travaille. */
export interface Building {
  index: number;
  at: { x: number; z: number };
  r: number;
  size: number;
  left: number;
  busy: boolean;
}

/**
 * Tout ce qu'un robot peut faire d'autre que rouler, gratter et choisir ses cartes.
 * Le combat et l'équipage s'y branchent : `Object.assign(means, { … })`. En attendant, rien ne se passe.
 */
export interface Means {
  /** Ce que lui coûte un bonhomme, en ferraille de la soute. */
  price(f: Fighter, kind: Hand): number;
  /** Vrai si c'est embauché. */
  buy(f: Fighter, kind: Hand): boolean;
  /** Envoie ses abordeurs et ses pillards chez l'autre. Vrai s'ils sont partis. */
  board(f: Fighter, target: Fighter): boolean;
  /** Rappelle ceux qui sont chez les autres. */
  retreat(f: Fighter): void;
  /** Combien de bonshommes à soi, à bord. */
  aboard(f: Fighter): number;
  /** Combien d'intrus chez soi. */
  raiders(f: Fighter): number;
  /** Tire le harpon sur l'autre ; il tire et lâche tout seul. Vrai s'il est parti. */
  harpoon(f: Fighter, target: Fighter): boolean;
  /** Commence à viser : la salve partira après ce temps. Vrai si elle était prête. */
  salvo(f: Fighter, hold: number): boolean;
  /** Celui qui est à portée de bras. */
  rival(f: Fighter): Fighter | null;
  /** Cogne celui qui est à portée de bras : un coup rapide, ou un lourd qui s'arme d'abord. Vrai si le bras était prêt. */
  punch(f: Fighter, kind: 'vite' | 'lourd'): boolean;
  /** Lève ou baisse la garde. */
  guard(f: Fighter, on: boolean): void;
  /** Ce qu'elle fait de ses bras, et qui se voit : un coup lourd armé, la garde haute, ou rien pour se défendre. */
  stance(f: Fighter): 'arme' | 'garde' | 'ouvert' | null;
  /** Le blindage de cette machine est ouvert, là. */
  split(f: Fighter): boolean;
  /** À genoux : elle ne peut plus fuir, c'est le moment de l'aborder. */
  kneeling(f: Fighter): boolean;
  /** Amarrée à une autre : plus personne n'est au volant. */
  moored(f: Fighter): boolean;
  /** Des câbles lourds la tiennent déjà. */
  hooked(f: Fighter): boolean;
  /** Ce que pèsent ses gens dans une mêlée, capitaine compris. */
  brawn(f: Fighter): number;
  /** Ce qu'elle vaut au combat, vue de loin : taille, coque restante, tourelles. */
  threat(f: Fighter): number;
  /** Ses tourelles tirent sur une machine. */
  fighting(f: Fighter): boolean;
  /** Ceux qui lui tirent dessus en ce moment. */
  attackers(f: Fighter): Fighter[];
  /** Obus lourds annoncés : où, dans combien de secondes, et large comment. */
  shells(): readonly { to: { x: number; z: number }; left: number; radius: number; by: number }[];
  /** Reprend la pièce restée dans une carcasse. */
  feast(f: Fighter, s: Site): void;
  /** Intouchable, juste après son retour. */
  sheltered(f: Fighter): boolean;
  /** Son train a lâché : il se traîne. */
  lame(f: Fighter): boolean;
  /** Les bâtiments encore à démolir. */
  buildings(): readonly Building[];
  /** Ronge un bâtiment, tant qu'il est collé dessus. À appeler à chaque image. */
  gnaw(f: Fighter, b: Building, dt: number): void;
  /** Un bout de vieille route qui fait gagner du temps, point par point. */
  detour(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] | null;
  /** Où rôde le Titan ; null s'il ne fait de mal à personne. */
  titan(): { x: number; z: number } | null;
}

/** La carcasse d'une machine : tout le monde peut l'avaler, quelle que soit sa taille. */
export const isWreck = (s: Site) => !!(s as Site & { wreck?: unknown }).wreck;

export const means: Means = {
  price: () => Infinity,
  buy: () => false,
  board: () => false,
  retreat: () => {},
  aboard: () => 0,
  raiders: () => 0,
  harpoon: () => false,
  salvo: () => false,
  rival: () => null,
  punch: () => false,
  guard: () => {},
  stance: () => null,
  split: () => false,
  kneeling: () => false,
  moored: () => false,
  hooked: () => false,
  brawn: () => 1,
  fighting: () => false,
  attackers: () => [],
  shells: () => [],
  feast: () => {},
  sheltered: () => false,
  lame: () => false,
  titan: () => null,
  buildings: () => [],
  gnaw: () => {},
  detour: () => null,
  threat(f) {
    const { size, stats } = f.evolution;
    return [1, 2.3, 4.6][size - 1] * (0.35 + 0.65 * Math.min(1, f.hull / f.sturdy)) * (1 + 0.12 * (stats.guns - 1));
  },
};
