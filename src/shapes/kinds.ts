import type { PathId } from '../paths';
import type { Plan } from '../plans';
import { scissorSpec } from './scissor';

/** Une transformation refait toute une région de la machine. Une seule par région. */
export type Region = 'dessous' | 'corps' | 'ciel' | 'nez' | 'queue';
export type ShapeId = 'geantes' | 'ciseaux' | 'soufflet' | 'voiles' | 'grue' | 'foreuse' | 'machoires' | 'attelage' | 'ville' | 'batterie';

export interface ShapeKind {
  name: string;
  region: Region;
  /** Sa voie, comme une pièce. */
  path: PathId;
  /** Ce qu'elle fait, en une phrase concrète. */
  does: string;
  /** Sa limite, comme pour une pièce. */
  but?: string;
  /** Ce qu'on lit en premier sur la carte, puis en petit. */
  big: string;
  what: string;
  /** Le geste qu'elle donne : il a sa touche et sa case dans la barre. */
  key?: string;
}

export const SHAPES: Record<ShapeId, ShapeKind> = {
  geantes: { name: 'Deux roues géantes', region: 'dessous', path: 'rempart', does: 'Tu roules dessus au lieu de les contourner. Même les épaves trop grosses pour ta gueule te rapportent leur ferraille.', big: 'Écrase', what: 'épaves et ruines sous tes roues' },
  ciseaux: { name: 'Ciseaux géants', region: 'dessous', path: 'bolide', does: 'Tiens [Espace], vise, lâche : tu sautes par-dessus un obstacle, ou sur un ennemi.', big: 'Bondit', what: 'et écrase en retombant, avec [Espace]', key: 'Saut' },
  soufflet: { name: 'Grand soufflet', region: 'corps', path: 'ogre', does: 'Ta machine respire : à chaque souffle, la ferraille proche vient à toi sans que tu passes dessus.', big: 'Aspire', what: 'les débris tout autour' },
  voiles: { name: 'Voiles de tempête', region: 'ciel', path: 'bolide', does: 'La tempête freine les autres de 30 %. Toi, elle te pousse : jusqu’à 50 % plus vite.', but: 'Par temps calme, elles ne servent à rien.', big: 'Vogue', what: 'poussé par la tempête' },
  grue: { name: 'Grue de chantier', region: 'ciel', path: 'ogre', does: 'Elle attrape les épaves autour de toi pendant que tu conduis ou que tu te bats.', big: 'Pêche', what: 'les épaves toute seule' },
  foreuse: { name: 'Foreuse géante', region: 'nez', path: 'bolide', does: 'Tiens [KeyX] : 5 secondes sous le sable, et personne ne peut te toucher. En surface, tes chocs font deux fois plus mal.', big: 'Plonge', what: 'sous le sable avec [KeyX]', key: 'Plongée' },
  machoires: { name: 'Mâchoires', region: 'nez', path: 'ogre', does: 'Tu gobes des épaves plus grosses, sans attendre le broyeur. Et tes chocs font deux fois plus mal.', big: '+1 taille', what: 'd’épaves, avalées d’un coup' },
  attelage: { name: 'Attelage en V', region: 'queue', path: 'ogre', does: 'Un tambour de plus de chaque côté : tu ratisses trois bandes de sable à la fois, donc tu grandis plus vite.', big: '×3', what: 'de largeur grattée' },
  ville: { name: 'Ville debout', region: 'ciel', path: 'ville', does: 'Tu peux recruter 6 personnes de plus, et elles arrivent deux fois plus vite.', but: '@places', big: '+6 places', what: 'pour ton équipage' },
  batterie: { name: 'Pont-batterie', region: 'corps', path: 'arsenal', does: 'Tiens la salve : les canons sortent. Lâche : ils tirent l’un après l’autre, en tout deux fois plus fort.', but: 'Tes tourelles, elles, ne changent pas.', big: 'Salve ×2', what: 'tes flancs s’ouvrent et tirent' },
};
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];
/** Celles qui ne vont pas ensemble, même dans deux régions : des roues plus hautes que la caisse boucheraient les canons. */
const CLASHES: readonly (readonly ShapeId[])[] = [['geantes', 'batterie']];
export const clashes = (id: ShapeId, taken: readonly ShapeId[]) => taken.some((o) => SHAPES[o].region === SHAPES[id].region || CLASHES.some((c) => c.includes(o) && c.includes(id)));
/** Vermillon de chantier : aucune rareté ne l'utilise. */
export const SHAPE_COLOR = '#ff5a3c';

/** Niveaux où le tirage montre des transformations. */
export const SHAPE_LEVELS = [3, 6, 10];

/** Longueur que le soufflet ajoute au milieu de la caisse. */
export const pleats = (plan: Plan) => plan.l * 0.46 + 1.1 * plan.u;
/** Où la caisse est coupée en deux pour le soufflet : jamais dans la trémie. */
export const seam = (plan: Plan) => plan.l * { chenilles: -0.16, roues: 0, pattes: 0.26 }[plan.base];
/** Rayon des deux roues géantes. */
export const giantRadius = (plan: Plan) => Math.max(plan.h * 0.95, Math.min(plan.l * 0.5, Math.max(plan.h * 1.4, plan.w * 0.8))) + 0.7 * plan.u;
export const giantWidth = (plan: Plan) => 0.62 * plan.u + plan.w * 0.1;
/** Hauteur de la caisse au repos sur ses ciseaux. */
export const scissorRest = (plan: Plan) => scissorSpec(plan).lift;

/** La foreuse : rayon du fût, longueur du cône, et où le cône commence. */
export const drillRadius = (plan: Plan) => ((plan.w + plan.h) / 4) * 1.22;
export const drillLength = (plan: Plan) => Math.max(plan.w, plan.h) * 0.95 + plan.l * 0.4;
/** Longueur du museau ajouté devant les mâchoires. */
export const snout = (plan: Plan) => plan.l * 0.3 + 0.9 * plan.u;

/** Une voile, une grue ou une foreuse rase la caisse à cette hauteur : il ne reste qu'un pont. */
export function deckAt(plan: Plan) {
  const { base, h, u, specs, mount } = plan;
  if (base === 'roues') return h * 0.3;
  if (base === 'pattes') return h * 0.02;
  // Au tiers de la chaudière, qui est posée plus ou moins haut selon les chenilles.
  const shoes = Math.max(...specs.map((s) => (s.kind === 'track' ? s.height : 0))) - mount.ride;
  return Math.max(shoes + 0.16 * u, -h * 0.32) + h * 0.36;
}

/** Le pont-batterie : son plancher, la hauteur de ses murs, et l'axe des canons au-dessus du plancher. */
export const BATTERY = { tall: 1.75, axis: 0.85 };
/** Plancher des canons : au-dessus de la caisse rasée, et assez haut pour que les tubes sortent par-dessus le train ou le museau. */
export function gunFloor({ specs, mount, gait, h, u, ...plan }: Plan, cut: number, lid: boolean) {
  const wheels = Math.max(-h, ...specs.map((s) => (s.kind === 'track' ? s.height : s.radius * 2.35) - mount.ride));
  const knees = gait ? Math.min(gait.hip[1] + (gait.segment / 13) * 7, h * 0.28) : -h;
  return Math.max(cut + 0.12 * u, Math.max(wheels, knees) + (0.4 - BATTERY.axis + (gait ? 0.2 : 0)) * u, lid ? gumAt({ specs, mount, gait, h, u, ...plan }) + h * 0.62 + 0.3 * u : -Infinity);
}

/** Où la caisse se fend pour devenir une gueule : tout ce qui est au-dessus se soulève. */
export const gumAt = (plan: Plan) => (plan.base === 'roues' ? plan.h * 0.02 : deckAt(plan));

/** Les cotes d'une machine transformée. Fonction pure, comme le plan de départ. */
export function reshape(stock: Plan, shapes: ShapeId[]): Plan {
  if (!shapes.length) return stock;
  const has = (id: ShapeId) => shapes.includes(id);
  const { u, w, h } = stock;
  const plan: Plan = { ...stock, shapes, stock, mount: { ...stock.mount }, handling: { ...stock.handling }, intake: { ...stock.intake } };
  let wide = 1;
  if (has('soufflet')) {
    const gap = pleats(stock);
    const [cut, half] = [seam(stock), gap / 2];
    plan.gap = gap;
    plan.l += gap;
    const push = (z: number) => z + (z >= cut ? half : -half);
    // Une seule chenille d'un bout à l'autre : on la coupe avec la caisse, sinon une moitié pend dans le vide.
    const lame = ![-1, 1].every((side) => stock.specs.some((s) => (s.z - cut) * side > 0));
    plan.specs = stock.specs.flatMap((s) => {
      if (s.kind !== 'track' || !lame) return [{ ...s, z: push(s.z) }];
      return [-1, 1].map((side) => {
        const end = s.z + (side * s.length) / 2;
        // Le bout reste où il était ; la coupe s'arrête un peu avant le soufflet.
        const length = Math.max(s.height * 1.5, Math.abs(end - cut) - 0.1 * u);
        // Si elle dépasse sous le soufflet, son arbre recule : les glissières restent contre la caisse.
        const over = length - Math.abs(end - cut);
        const pivot = side * Math.min(length * 0.16, Math.max(0, over + s.height * 0.42 - length / 2));
        return { ...s, length, pivot, z: end - (side * length) / 2 + side * half, steep: s.steep && side > 0 };
      });
    });
    plan.legs = stock.legs.map((s) => ({ ...s, z: push(s.z) }));
    const [x, y, z] = stock.intake.at;
    plan.intake.at = [x, y, push(z)];
    plan.reach += half;
    wide *= 1.16;
  }
  if (has('geantes')) {
    const r = giantRadius(stock);
    plan.specs = [];
    plan.legs = [];
    plan.gait = null;
    plan.mount.ride = r - h * 0.12;
    plan.handling.girth = w / 2 + 0.5 * u + giantWidth(stock) * 1.1;
    plan.handling.pivot = 1;
    wide *= 1.22;
  }
  if (has('ciseaux')) {
    plan.lift = scissorRest(stock);
    plan.mount.ride += plan.lift;
    if (stock.base === 'chenilles') {
      // Le bas de la tour déborde du châssis : les chenilles s'écartent pour que ses rails ne passent pas dans leurs glissières.
      const wide = stock.forms.includes('A');
      const edge = scissorSpec(stock).arm / 2 + 0.72 * u;
      const out = wide ? 0 : Math.max(0, edge - stock.mount.piston[0]);
      plan.specs = plan.specs.map((s) => ({ ...s, x: s.x + Math.sign(s.x) * out }));
      plan.mount.arm = [w * 0.4, wide ? -h * 0.3 - 0.1 * u : stock.mount.arm[1]];
      plan.mount.piston = [stock.mount.piston[0] + out, stock.mount.piston[1]];
    }
    if (plan.gait) {
      // La tour prend toute la largeur : les hanches s'écartent au bout de longues poutres, pour tourner à côté d'elle.
      const k = plan.gait.segment / 13;
      const [x, y] = plan.gait.hip;
      const more = Math.max(0, scissorSpec(stock).arm / 2 + 0.8 * u + 3.3 * k - x);
      plan.gait = { ...plan.gait, hip: [x + more, y], spread: plan.gait.spread + more, stub: x + more - 3.1 * k - w * 0.42 };
      plan.legs = plan.legs.map((s) => (s.spread ? { ...s, spread: s.spread + more } : s));
    }
    wide *= 1.24;
  }
  if (has('foreuse')) {
    // La gueule passe sous la foreuse, devant.
    plan.intake = { mode: 'front', at: [0, -h * 0.16, plan.l * 0.4], w: w * 0.86 };
    wide *= 1.16;
  }
  if (has('machoires')) {
    plan.intake = { mode: 'front', at: [0, gumAt(stock) + h * 0.12, plan.l * 0.36], w: w * 1.02 };
    wide *= 1.14;
  }
  if (has('voiles') || has('grue') || has('foreuse') || has('ville') || has('batterie')) {
    // Avec des mâchoires, c'est la mâchoire du haut qu'on rase : il en reste une épaisseur.
    plan.deck = has('machoires') ? Math.max(deckAt(stock), gumAt(stock)) + h * 0.26 : deckAt(stock);
    if (has('batterie')) {
      // La caisse est rasée au même endroit, mais on marche un étage plus haut : sur le toit de la batterie.
      plan.cut = plan.deck;
      plan.deck = gunFloor(stock, plan.cut, has('machoires')) + BATTERY.tall * u;
      wide *= 1.12;
    }
    const [x, , z] = plan.intake.at;
    if (plan.intake.mode === 'top') plan.intake.at = [x, plan.deck + 0.5 * u, z];
    if (has('voiles') || has('grue') || has('ville')) wide *= 1.28;
  }
  if (has('attelage')) wide *= 1.32;
  if (has('ciseaux') && stock.base === 'roues') {
    // La tour prend toute la largeur : les roues s'écartent, elles montent et descendent à côté d'elle.
    const more = Math.max(0, scissorSpec(stock).arm / 2 + 0.55 * u - (w * 0.5 - stock.mount.k * 2.25));
    plan.specs = plan.specs.map((s) => ({ ...s, x: s.x + Math.sign(s.x) * more }));
    plan.mount.piston = [stock.mount.piston[0] + more, stock.mount.piston[1]];
  }
  plan.view *= Math.min(1.6, wide);
  return plan;
}
