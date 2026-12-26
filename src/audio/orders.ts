import { forgeNote, hall, voice, type Instrument } from './instruments';
import { engrave, recipe, SOUND_IDS, type SoundId } from './recipes';
import { thin } from './tape';

/** Un son prêt : ses points, et combien par seconde. */
export interface Cut {
  data: Float32Array<ArrayBuffer>;
  rate: number;
}
/** Une chose à graver, et le nom sous lequel on la range. */
export interface Order {
  key: string;
  music: boolean;
  cut(): Cut;
}

export const noteKey = (id: Instrument, r: number, v: number) => `~${id}${r}.${v}`;

const sounds = (ids: SoundId[]) => ids.flatMap((id) => Array.from({ length: recipe(id).n }, (_, v): Order => ({ key: id + v, music: false, cut: () => thin(engrave(id, v), recipe(id).loop) })));
const notes = (...ids: Instrument[]) => ids.flatMap((id) => voice(id).roots.flatMap((_, r) => Array.from({ length: voice(id).n ?? 1 }, (_, v): Order => ({ key: noteKey(id, r, v), music: true, cut: () => thin(forgeNote(id, r, v), !!voice(id).loop) }))));

/** Ce qu'on entend dès l'accueil. */
const FIRST: SoundId[] = ['clic', 'levier', 'cran', 'papier', 'vent', 'moteur_chenilles_1', 'moteur_roues_1', 'moteur_pattes_1'];

/** Tout ce qu'il faut graver, dans l'ordre où on en a besoin : l'accueil, son thème, le jeu, puis la musique du combat. */
export const ORDERS: Order[] = [
  ...sounds(FIRST),
  ...([0, 1] as const).map((side): Order => ({ key: `~hall${side}`, music: true, cut: () => thin(hall(side)) })),
  ...notes('bourdon', 'cloche', 'baryton', 'pilon', 'soupape', 'orgue', 'cordes', 'basse', 'enclume', 'chaine', 'corne', 'fouet', 'fut', 'fracas', 'souffle'),
  ...sounds(SOUND_IDS.filter((id) => !FIRST.includes(id))),
  ...notes('archet', 'etouffe', 'accord', 'montee'),
  // On n'aborde personne avant plusieurs minutes.
  ...notes('vielle', 'chien', 'choeur', 'ho', 'pieds', 'bidon'),
];
