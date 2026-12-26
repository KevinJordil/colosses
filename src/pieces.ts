import type { DriveId } from './drives';
import type { Family } from './evolution';
import type { PathId } from './paths';
import type { ShapeId } from './shapes/kinds';

/** Où une pièce cherche à se souder. `drum` : sur le tambour, avec lequel elle bouge. */
export type Zone = 'top' | 'mast' | 'side' | 'front' | 'back' | 'drum';

/** Ce qu'une pièce ajoute. Tout s'additionne. */
export interface Boost {
  /** Vitesse de pointe. La somme de toutes les pièces reste sous 0,12 : un petit bat toujours un gros. */
  speed: number;
  /** Virages et démarrages. */
  agility: number;
  /** Secondes de sprint. */
  sprint: number;
  /** Largeur de sable grattée. */
  wide: number;
  /** Part du métal profond atteinte, sous ce que tout le monde gratte. */
  deep: number;
  /** Rendement du sable. */
  sift: number;
  /** Débris avalés au-delà du tambour, en parts de sa largeur. */
  vacuum: number;
  reach: number;
  reel: number;
  digest: number;
  /** Câbles, chaînes ou bras en plus. */
  hands: number;
  bite: number;
  ram: number;
  /** 1 : loin ; 2 : tout, même en tempête. */
  radar: number;
  guns: number;
  fireRate: number;
  fireRange: number;
  /** Part de la tempête arrêtée. */
  shelter: number;
  /** Freinage évité, câble tendu ou métal dur. */
  grip: number;
  /** Ferraille en plus sur les épaves. */
  loot: number;
  /** Ferraille en plus sur tout. */
  greed: number;
  /** Cartes en plus à chaque choix. */
  choices: number;
  /** Petites forteresses qui suivent et grattent. */
  pups: number;
  /** Robots qui courent ramasser les débris. */
  scouts: number;
  /** Coque en plus, en part de la coque de base. */
  hull: number;
  /** Coque rendue par seconde, même sous le feu, en part de la coque pleine. */
  patch: number;
  /** Vitesse à laquelle la coque se répare au calme, en plus de 1. */
  mend: number;
  /** Dégâts des chocs. */
  bash: number;
  /** Dégâts en plus dans le dos de l'ennemi. */
  ambush: number;
  /** Dégâts de la salve, et vitesse à laquelle elle se recharge. */
  salvo: number;
  reload: number;
  /** Places à bord, force de l'équipage, et part du prix en moins. */
  room: number;
  might: number;
  hire: number;
  /** Force de la pleine vapeur : la vitesse gagnée en roulant longtemps sans se battre. */
  steam: number;
}

/** Le sujet d'une pièce : son dessin sur la carte. */
export type Topic = 'vitesse' | 'agilite' | 'sprint' | 'sable' | 'large' | 'profond' | 'debris' | 'grappin' | 'broyeur' | 'epave' | 'tourelle' | 'tempete' | 'ferraille' | 'carte' | 'vue' | 'ruine' | 'poing' | 'canon' | 'fumee' | 'scie' | 'robot' | 'forteresse' | ShapeId;

export type Rarity = 'commun' | 'rare' | 'epique' | 'legendaire';
/** Du plus courant au plus rare. */
export const RARITIES: Record<Rarity, { name: string; color: string }> = {
  commun: { name: 'Commun', color: '#e9e6de' },
  rare: { name: 'Rare', color: '#3f8cff' },
  epique: { name: 'Épique', color: '#b14cff' },
  legendaire: { name: 'Légendaire', color: '#ffae1a' },
};
/** Chance qu'un tirage cache une légendaire. Jamais avant la première croissance, et cinq fois moins une fois qu'on en a une. */
export const legendOdds = (heart: boolean, size: number, owned: number) => (size < 2 ? 0 : (heart ? 0.08 : 0.03) / (owned ? 5 : 1));
export const RARITY_IDS = Object.keys(RARITIES) as Rarity[];

export interface PieceKind {
  name: string;
  /** Prix et solidité au moment de la voler. La couleur d'une carte, elle, dit sa voie. */
  rarity: Rarity;
  /** Sa voie. Absente : on ne la propose plus, mais une machine peut encore la porter. */
  path?: PathId;
  /** Ce qu'elle fait, en une phrase concrète : qui, quoi, quand. */
  does?: string;
  /** Sa limite : ce qu'elle ne fait pas, ou ce qu'elle coûte. `@places` : le prix d'une recrue, calculé sur ma machine. */
  but?: string;
  /** La touche qu'elle donne, si elle en donne une. */
  key?: 'Espace';
  named?: Partial<Record<DriveId, string>>;
  families: Family[];
  zone: Zone;
  topic: Topic;
  /** Ce qu'on lit en premier : un chiffre ou un mot. */
  big: string;
  /** Ce que ce chiffre change, en quelques mots. */
  what: string;
  boost: Partial<Boost>;
  /** Ce que la pièce fait en plus à un ennemi, en trois mots. */
  fight?: string;
  /** Double tout ce que la machine fait déjà dans ce domaine. */
  double?: 'sift' | 'loot' | 'greed';
  /** Proposée seulement si cette pièce est déjà montée. */
  needs?: PieceId;
  /** Naît de deux pièces déjà montées, qui restent en place. */
  combo?: [PieceId, PieceId];
}

export type PieceId =
  | 'mitrailleuse' | 'flanc' | 'refroidisseur' | 'camion' | 'helice' | 'ancre' | 'graisse' | 'alambic' | 'fouets' | 'tamis' | 'arrosage' | 'herisson'
  | 'brasero' | 'volant' | 'longuevue' | 'affuts' | 'phare' | 'chaudiere' | 'reacteur' | 'rateau' | 'pics' | 'chalut' | 'boule' | 'cloche'
  | 'aimant' | 'treuil' | 'cheminees' | 'flammes' | 'marteau' | 'coffre' | 'etrave' | 'rafistoleurs' | 'ferrailleurs' | 'rejeton' | 'trieurs' | 'bras'
  | 'canon' | 'fumigene' | 'scie'
  | 'soufflerie' | 'tunnelier' | 'acide' | 'harpon' | 'wagon' | 'vigie' | 'bandit' | 'bidonville' | 'enseigne' | 'cracheur' | 'moissonneuse' | 'orgue'
  | 'donjon' | 'meute' | 'grandroue' | 'godets' | 'machoire' | 'avion' | 'clocher';

/** Chaque pièce n'existe qu'une fois par machine, et ne fait qu'une chose. */
export const PIECES: Record<PieceId, PieceKind> = {
  // L'ordre ne compte pas ; la voie de chaque pièce, si. Celles qui n'en ont pas ne sont plus proposées.
  mitrailleuse: { name: 'Mitrailleuse', rarity: 'commun', path: 'arsenal', families: ['acier'], zone: 'top', topic: 'tourelle', big: '+1', what: 'tourelle', does: 'Elle tire toute seule sur l’ennemi le plus proche.', boost: { guns: 1 } },
  flanc: { name: 'Tourelle de flanc', rarity: 'rare', path: 'arsenal', families: ['acier'], zone: 'side', topic: 'tourelle', big: '+1', what: 'tourelle, et une salve plus forte', does: 'La tourelle tire toute seule. Et chacune de tes salves fait 20 % de dégâts en plus.', boost: { guns: 1, salvo: 0.2 } },
  refroidisseur: { name: 'Citerne de refroidissement', rarity: 'rare', path: 'arsenal', families: ['chimie'], zone: 'side', topic: 'tourelle', big: 'Cadence', what: 'tes tourelles tirent plus vite', does: 'De l’eau coule sur les canons. Au poste de tir, ta mitrailleuse chauffe aussi moins vite.', but: 'Ta salve, elle, ne tape presque pas plus fort.', boost: { fireRate: 0.5 } },
  camion: { name: 'Moteur de camion', rarity: 'rare', path: 'bolide', families: ['moteurs'], zone: 'top', topic: 'vitesse', big: '+7 %', what: 'de vitesse, tout le temps', does: 'Un deuxième moteur : tu vas plus vite partout, même en plein combat.', boost: { speed: 0.07 } },
  helice: { name: 'Hélice de cargo', rarity: 'rare', path: 'bolide', families: ['moteurs'], zone: 'back', topic: 'vitesse', big: '+50 %', what: 'de pleine vapeur', does: 'La pleine vapeur, c’est la vitesse que tu gagnes en roulant droit 4 secondes. Tu voyages et tu fuis plus vite.', but: 'Elle retombe dès que tu te bats.', boost: { steam: 0.5 } },
  ancre: { name: 'Ancre de paquebot', rarity: 'commun', families: ['acier'], zone: 'back', topic: 'agilite', big: '+40 %', what: 'd’agilité', boost: { agility: 0.4 } },
  graisse: { name: 'Citerne à graisse', rarity: 'rare', path: 'bolide', families: ['chimie', 'moteurs'], zone: 'back', topic: 'agilite', big: 'Glisse', what: 'ceux qui te poursuivent', does: 'Quand on te suit, tu lâches des flaques de graisse : qui roule dedans perd presque la moitié de sa vitesse.', but: 'Elle ne sert à rien contre un ennemi devant toi.', boost: { agility: 0.2 } },
  alambic: { name: 'Alambic à gnôle', rarity: 'rare', path: 'bolide', families: ['cuivre', 'chimie'], zone: 'side', topic: 'sprint', big: '+2 s', what: 'de sprint', does: 'Chaque sprint dure 2 secondes de plus : pour rattraper, ou pour filer.', boost: { sprint: 2 }, needs: 'reacteur' },
  fouets: { name: 'Fouets à chaînes', rarity: 'commun', families: ['acier'], zone: 'drum', topic: 'sable', big: '+25 %', what: 'de métal du sable', boost: { sift: 0.25 } },
  tamis: { name: 'Grand tamis', rarity: 'commun', families: ['cuivre', 'acier'], zone: 'side', topic: 'sable', big: '+25 %', what: 'de métal du sable', boost: { sift: 0.25 } },
  arrosage: { name: 'Rampe d’arrosage', rarity: 'commun', families: ['chimie'], zone: 'drum', topic: 'sable', big: '+20 %', what: 'de métal du sable', boost: { sift: 0.2 } },
  herisson: { name: 'Toit en hérisson', rarity: 'rare', path: 'rempart', families: ['acier'], zone: 'top', topic: 'epave', big: 'Pique', what: 'ceux qui te rentrent dedans', does: 'Qui te percute reçoit 80 % des dégâts qu’il te fait.', but: 'Contre les balles et les obus, les pics ne font rien.', boost: { hull: 0.1 } },
  brasero: { name: 'Couronne de feu', rarity: 'commun', families: ['chimie', 'acier'], zone: 'top', topic: 'broyeur', big: '+25 %', what: 'de vitesse du broyeur', boost: { digest: 0.25 } },
  volant: { name: 'Volant d’inertie', rarity: 'rare', path: 'arsenal', families: ['moteurs', 'acier'], zone: 'side', topic: 'canon', big: '+50 %', what: 'de recharge pour ta salve', does: 'Ta salve est prête en 11 secondes au lieu de 17.', but: 'Elle ne tape pas plus fort : elle revient plus souvent.', boost: { reload: 0.5 } },
  longuevue: { name: 'Longue-vue de phare', rarity: 'commun', families: ['cuivre'], zone: 'mast', topic: 'vue', big: '260 m', what: 'de vue sur les épaves', boost: { radar: 1 } },
  affuts: { name: 'Nid de mitrailleuses', rarity: 'rare', path: 'arsenal', families: ['acier'], zone: 'top', topic: 'tourelle', big: '+2', what: 'tourelles', does: 'Elles tirent toutes seules sur l’ennemi le plus proche.', boost: { guns: 2 } },
  phare: { name: 'Lanterne de phare', rarity: 'rare', path: 'arsenal', families: ['cuivre'], zone: 'mast', topic: 'tourelle', big: '+60 %', what: 'de portée de tir', does: 'Tes tourelles et ta salve touchent l’ennemi avant qu’il puisse te répondre.', but: 'Elles ne font pas plus de dégâts.', boost: { fireRange: 0.6 } },
  chaudiere: { name: 'Chaudière de locomotive', rarity: 'rare', path: 'bolide', families: ['moteurs', 'cuivre'], zone: 'side', topic: 'agilite', big: '+70 %', what: 'd’agilité', does: 'Tu tournes et tu démarres bien plus vite : pour passer dans le dos de l’ennemi, là où ça fait le plus mal.', boost: { agility: 0.7 } },
  reacteur: { name: 'Réacteur d’avion', rarity: 'rare', path: 'bolide', families: ['moteurs'], zone: 'side', topic: 'sprint', big: 'Sprint', what: 'avec la touche Espace', does: 'Tiens Espace : tu vas 60 % plus vite pendant 2,6 secondes, pour attaquer ou pour fuir. La jauge remonte en 4 secondes.', key: 'Espace', boost: { sprint: 2.6 } },
  rateau: { name: 'Ailes de râteau', rarity: 'rare', path: 'ogre', families: ['acier'], zone: 'drum', topic: 'large', big: '+35 %', what: 'de largeur grattée', does: 'Tu ratisses plus de sable à chaque passage, donc tu ramasses plus de ferraille et tu grandis plus vite.', boost: { wide: 0.35 } },
  pics: { name: 'Pics de forage', rarity: 'rare', path: 'ogre', families: ['acier'], zone: 'drum', topic: 'profond', big: '2e couche', what: 'de métal sous le sable', does: 'Tu trouves de la ferraille même là où quelqu’un est déjà passé.', boost: { deep: 0.7 } },
  chalut: { name: 'Chalut à ferraille', rarity: 'rare', families: ['cuivre', 'acier'], zone: 'back', topic: 'sable', big: '+45 %', what: 'de métal du sable', boost: { sift: 0.45 } },
  boule: { name: 'Boule de démolition', rarity: 'rare', path: 'rempart', families: ['acier', 'moteurs'], zone: 'top', topic: 'debris', big: 'Cogne', what: 'toute seule, de près', does: 'Dès qu’un ennemi est au contact, la boule le frappe toutes les 3 secondes.', but: 'De loin, elle ne sert à rien.', boost: {} },
  cloche: { name: 'Bourdon fêlé', rarity: 'rare', path: 'ville', families: ['cuivre'], zone: 'top', topic: 'robot', big: '+40 %', what: 'de force pour ton équipage', does: 'Ceux que tu recrutes tapent plus fort et tiennent plus longtemps, à l’abordage comme en défense.', but: 'Sans équipage, elle ne sert à rien.', boost: { might: 0.4 } },
  aimant: { name: 'Aimant de casse', rarity: 'rare', path: 'ogre', families: ['cuivre', 'acier'], zone: 'top', topic: 'grappin', big: '+40 %', what: 'de portée de grappin', does: 'Tu attrapes les épaves de plus loin, et elles arrivent 40 % plus vite.', boost: { reach: 0.4, reel: 0.4 } },
  treuil: { name: 'Treuil de mine', rarity: 'rare', families: ['moteurs', 'acier'], zone: 'top', topic: 'grappin', big: '+80 %', what: 'de vitesse du grappin', boost: { reel: 0.8 } },
  cheminees: { name: 'Forêt de cheminées', rarity: 'rare', families: ['moteurs'], zone: 'top', topic: 'broyeur', big: '+50 %', what: 'de vitesse du broyeur', boost: { digest: 0.5 } },
  flammes: { name: 'Lance-flammes', rarity: 'rare', path: 'rempart', families: ['chimie'], zone: 'front', topic: 'broyeur', big: 'Brûle', what: 'l’ennemi devant toi, de près', does: 'Le feu s’allume tout seul. Et ton broyeur avale les épaves 40 % plus vite.', but: 'De loin, il ne sert à rien.', boost: { digest: 0.4 } },
  marteau: { name: 'Marteau-pilon', rarity: 'rare', path: 'ogre', families: ['acier', 'moteurs'], zone: 'top', topic: 'epave', big: '+40 %', what: 'de ferraille par épave', does: 'Il écrase tout ce que tu avales pour en tirer plus : tu grandis plus vite.', but: 'Le sable, lui, ne rapporte pas plus.', boost: { loot: 0.4 } },
  coffre: { name: 'Portes de coffre-fort', rarity: 'rare', path: 'rempart', families: ['acier'], zone: 'side', topic: 'tempete', big: '+30 %', what: 'de coque', does: 'Deux portes de banque sur tes flancs : tu encaisses bien plus de coups avant de tomber.', boost: { hull: 0.3 } },
  etrave: { name: 'Étrave de brise-glace', rarity: 'rare', path: 'rempart', families: ['acier'], zone: 'front', topic: 'ruine', big: 'Éperon', what: 'tes chocs font deux fois plus mal', does: 'Fonce droit sur l’ennemi : le choc te blesse aussi deux fois moins. Elle renverse même des ruines plus grosses.', but: 'De loin, elle ne sert à rien.', boost: { ram: 1 } },
  rafistoleurs: { name: 'Rafistoleurs', rarity: 'rare', path: 'ville', families: ['cuivre', 'moteurs'], zone: 'top', topic: 'robot', big: 'Réparent', what: 'ta coque, même sous le feu', does: 'Des ouvriers ressoudent sans arrêt : un cinquième de ta coque revient chaque minute.', boost: { patch: 0.0035 } },
  canon: { name: 'Canon de siège', rarity: 'rare', path: 'arsenal', families: ['acier'], zone: 'top', topic: 'canon', big: '1 obus', what: 'énorme, toutes les 6 secondes', does: 'Il tire tout seul. Il fait très mal à une machine lente ou à l’arrêt.', but: 'Une machine qui tourne sans arrêt l’évite souvent.', boost: {} },
  fumigene: { name: 'Pots à fumée', rarity: 'rare', path: 'bolide', families: ['chimie', 'moteurs'], zone: 'back', topic: 'fumee', big: 'Fumée', what: 'dès qu’on te tire dessus', does: 'Les tourelles ennemies ne te voient plus pendant 6 secondes : profites-en pour filer.', but: 'Elle ne sort que toutes les 24 secondes.', boost: {} },
  scie: { name: 'Scie à câbles', rarity: 'rare', path: 'rempart', families: ['acier', 'cuivre'], zone: 'side', topic: 'scie', big: 'Coupe', what: 'les câbles qui t’accrochent', does: 'Harpon ou abordage : chaque câble lâche en 3 secondes. Elle entaille aussi l’ennemi collé à toi.', boost: {} },
  ferrailleurs: { name: 'Ferrailleurs', rarity: 'rare', path: 'ville', families: ['cuivre', 'moteurs'], zone: 'side', topic: 'robot', big: '3 glaneurs', what: 'ramassent les débris', does: 'Ils courent autour de toi et te rapportent la ferraille que tu laisses derrière.', but: 'Ils ne se battent pas.', boost: { scouts: 3 } },
  rejeton: { name: 'Rejeton', rarity: 'rare', path: 'ville', families: ['moteurs', 'acier'], zone: 'back', topic: 'forteresse', big: '+1 machine', what: 'petite, qui te suit', does: 'Elle gratte le sable à côté de toi et te rapporte sa ferraille.', but: 'Elle ne se bat pas.', boost: { pups: 1 } },
  trieurs: { name: 'Trieurs', rarity: 'rare', path: 'ogre', families: ['cuivre', 'acier'], zone: 'top', topic: 'sable', big: '+45 %', what: 'de métal du sable', does: 'Ils fouillent le sable à la main : tu grandis plus vite rien qu’en roulant.', but: 'Les épaves, elles, ne rapportent pas plus.', boost: { sift: 0.45 } },
  bras: { name: 'Bras fous', rarity: 'epique', families: ['moteurs', 'cuivre'], zone: 'side', topic: 'debris', big: '+100 %', what: 'de portée de ramassage', boost: { vacuum: 1 } },
  soufflerie: { name: 'Soufflerie de tunnel', rarity: 'rare', path: 'ogre', families: ['moteurs'], zone: 'top', topic: 'debris', big: '×2', what: 'portée de ramassage', does: 'Elle aspire les débris que tu frôles, sans devoir passer dessus.', boost: { vacuum: 1.1 } },
  tunnelier: { name: 'Têtes de tunnelier', rarity: 'epique', families: ['moteurs', 'acier'], zone: 'drum', topic: 'sable', big: '+80 %', what: 'de métal du sable', fight: 'éperonne deux fois plus fort', boost: { sift: 0.8 } },
  acide: { name: 'Cuve d’acide', rarity: 'rare', path: 'ogre', families: ['chimie'], zone: 'back', topic: 'epave', big: '+1 taille', what: 'd’épaves à avaler', does: 'Tu dissous des épaves trop grosses pour les autres. L’acide ronge aussi l’ennemi qui te suit de près.', boost: { bite: 1 } },
  harpon: { name: 'Deuxième harpon', rarity: 'rare', path: 'ogre', families: ['acier', 'moteurs'], zone: 'top', topic: 'grappin', big: '2 épaves', what: 'tirées à la fois', does: 'Tu n’attends plus d’avoir fini la première. Et ton broyeur avale 30 % plus vite.', boost: { hands: 1, digest: 0.3 }, named: { chenilles: 'Deuxième jeu de chaînes', pattes: 'Deuxième bras' } },
  wagon: { name: 'Toit de wagon', rarity: 'rare', path: 'rempart', families: ['acier'], zone: 'top', topic: 'tempete', big: 'Répare ×2', what: 'quand on te laisse tranquille', does: 'Hors combat, ta coque remonte deux fois plus vite : tu y retournes plus tôt.', but: 'Sous le feu, elle ne répare rien de plus.', boost: { mend: 1, hull: 0.12 } },
  vigie: { name: 'Nid de vigie', rarity: 'rare', path: 'ville', families: ['cuivre', 'acier'], zone: 'mast', topic: 'vue', big: 'Tout voir', what: 'même en tempête', does: 'Épaves et géants s’affichent de très loin. Et tu peux recruter une personne de plus.', boost: { radar: 2, room: 1 } },
  bandit: { name: 'Machine à sous', rarity: 'epique', families: ['cuivre'], zone: 'side', topic: 'carte', big: '+1 carte', what: 'à chaque choix', boost: { choices: 1 } },
  bidonville: { name: 'Bidonville', rarity: 'rare', path: 'ville', families: ['cuivre', 'acier'], zone: 'top', topic: 'ferraille', big: '+4 places', what: 'pour ton équipage', does: 'Tu peux recruter 4 personnes de plus, pour tirer, aborder, piller ou réparer.', but: '@places', boost: { room: 4 } },
  enseigne: { name: 'Enseigne de motel', rarity: 'rare', path: 'ville', families: ['cuivre', 'chimie'], zone: 'mast', topic: 'ferraille', big: '−35 %', what: 'sur le prix de l’équipage', does: 'Chaque personne que tu recrutes te coûte un tiers de ferraille en moins.', but: 'Elle ne donne pas de place en plus.', boost: { hire: 0.35 } },
  // Combinaisons : deux pièces déjà montées en font naître une troisième, épique.
  cracheur: { name: 'Cracheur de feu', rarity: 'epique', path: 'bolide', families: ['moteurs', 'chimie'], zone: 'back', topic: 'sprint', big: 'Sprint de feu', what: 'brûle qui te suit', does: 'Ton réacteur et ton lance-flammes ensemble : avec Espace, tu vas deux fois plus vite et tout brûle derrière toi.', key: 'Espace', boost: { sprint: 2.4 }, combo: ['reacteur', 'flammes'] },
  moissonneuse: { name: 'Moissonneuse', rarity: 'epique', path: 'ogre', families: ['acier', 'cuivre'], zone: 'drum', topic: 'sable', big: '+90 %', what: 'de métal du sable', does: 'Tes ailes et ton aimant ensemble : une bande de sable entière y passe, et tu grandis plus vite.', but: 'Les épaves, elles, ne rapportent pas plus.', boost: { sift: 0.9 }, combo: ['rateau', 'aimant'] },
  orgue: { name: 'Orgue à vapeur', rarity: 'legendaire', path: 'arsenal', families: ['cuivre', 'moteurs'], zone: 'mast', topic: 'tourelle', big: 'Rafales', what: 'tes tourelles s’emballent', does: 'Elles tirent bien plus vite, au rythme des tuyaux. Ta salve aussi se recharge plus vite.', boost: { fireRate: 1 } },
  donjon: { name: 'Donjon', rarity: 'epique', path: 'arsenal', families: ['acier'], zone: 'mast', topic: 'tourelle', big: '+4', what: 'tourelles', does: 'Ton nid et ton canon réunis dans une tour qui tire toute seule, dans tous les sens.', boost: { guns: 4 }, combo: ['affuts', 'canon'] },
  // Légendaires : une par voie ou presque, et on les voit de l'autre bout du désert.
  meute: { name: 'Meute', rarity: 'legendaire', path: 'ville', families: ['moteurs', 'acier'], zone: 'back', topic: 'forteresse', big: '+3 machines', what: 'petites, qui te suivent', does: 'Elles grattent le sable autour de toi et te rapportent toute leur ferraille.', but: 'Elles ne se battent pas.', boost: { pups: 3 } },
  grandroue: { name: 'Grande roue de foire', rarity: 'legendaire', path: 'ville', families: ['cuivre', 'moteurs'], zone: 'mast', topic: 'ferraille', big: '+8 places', what: 'pour ton équipage', does: 'Tu peux recruter 8 personnes de plus, pour tirer, aborder, piller ou réparer.', but: '@places', boost: { room: 8 } },
  godets: { name: 'Roue à godets', rarity: 'legendaire', path: 'ogre', families: ['acier', 'moteurs'], zone: 'drum', topic: 'sable', big: '×2', what: 'métal du sable', does: 'Une roue d’excavatrice à la place du tambour : tu grandis bien plus vite, rien qu’en roulant.', but: 'Les épaves, elles, ne rapportent pas plus.', boost: {}, double: 'sift' },
  machoire: { name: 'Gueule de pelle géante', rarity: 'legendaire', path: 'ogre', families: ['acier', 'chimie'], zone: 'front', topic: 'epave', big: '×2', what: 'ferraille par épave', does: 'Chaque épave rapporte le double. Et tes chocs font deux fois plus mal.', but: 'Le sable, lui, ne rapporte pas plus.', boost: {}, double: 'loot' },
  avion: { name: 'Demi-avion de ligne', rarity: 'legendaire', path: 'bolide', families: ['moteurs'], zone: 'top', topic: 'sprint', big: 'Sprint', what: 'sans fin', does: 'Tiens Espace aussi longtemps que tu veux : tu vas 60 % plus vite, pour attaquer ou pour fuir.', key: 'Espace', boost: { sprint: 600 } },
  clocher: { name: 'Clocher volé', rarity: 'legendaire', path: 'rempart', families: ['cuivre', 'acier'], zone: 'mast', topic: 'tempete', big: '+60 %', what: 'de coque, et rien ne te freine', does: 'Ni la tempête, ni un câble, ni le métal dur ne te ralentissent.', boost: { hull: 0.6, shelter: 1, grip: 1 } },
};

export const PIECE_IDS = Object.keys(PIECES) as PieceId[];
/** Celles qu'on propose encore. */
export const IN_PLAY = PIECE_IDS.filter((id) => PIECES[id].path);
export const pieceName = (id: PieceId, base: DriveId) => PIECES[id].named?.[base] ?? PIECES[id].name;

/** Ce qu'une pièce change, en chiffres comparables. « Double » vaut un doublement ; la coque se lit dans sa phrase. */
function worth(id: PieceId): Record<string, number> {
  const { boost, double, fight = '' } = PIECES[id];
  const [, hull] = /^coque \+(\d+)/.exec(fight) ?? [];
  const all: Record<string, number> = { ...boost };
  if (double) all[double] = (all[double] ?? 0) + 1;
  if (hull) all.hull = Number(hull) / 100;
  else if (fight) all[fight] = 1;
  return all;
}

/** Vrai si `a` ne fait rien que `b` ne fasse au moins aussi bien : les montrer ensemble, ce n'est pas un choix. */
export function eclipsed(a: PieceId, b: PieceId) {
  const [mine, other] = [Object.entries(worth(a)), worth(b)];
  // Un canon ou des pots à fumée ne se comparent à rien.
  return mine.length > 0 && mine.every(([key, n]) => (other[key] ?? 0) >= n);
}

/** Somme d'un effet sur toutes les pièces montées. */
export function total(ids: Iterable<PieceId>, key: keyof Boost) {
  let sum = 0;
  for (const id of ids) sum += PIECES[id].boost[key] ?? 0;
  return sum;
}
