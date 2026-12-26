import type { Fighter } from '../arena';
import { keyline } from '../keys';
import { calm, touch } from '../settings';
import { movesOf } from '../shapes/powers';
import { gapOf } from './body';
import type { Combat } from './combat';
import type { Foresee } from './foresee';
import { reachOf } from './fists';
import './cue.css';

/** Un geste à faire maintenant. */
interface Order {
  /** Le même geste garde le même nom : c'est lui qu'on apprend. */
  id: string;
  /** `[X]` dessine une touche. */
  line: string;
  /** Les touches qui y répondent : dès qu'on appuie, la consigne dit bravo. */
  keys: string[];
  /** Maintenant ou jamais : elle bat, et elle revient toujours. */
  now?: boolean;
  /** Ce qu'il reste de temps pour le faire, de 1 à 0. */
  left?: number;
}

const KEY = 'colosses.gestes';
/** Fait tant de fois, un geste ordinaire est su : on n'en parle plus. */
const LEARNED = 4;
/** Une consigne ordinaire reste tant de secondes, puis se tait autant. */
const SAYS = 5;
const HUSH = 9;
/** Elle ne clignote pas : le temps de la lire. */
const LEAST = 0.45;
/** Le bravo, en secondes. */
const CHEER = 0.5;

/**
 * La bonne touche au bon moment : une seule consigne à l'écran, juste au-dessus de ma vie. Esquive d'abord, puis l'occasion à saisir,
 * puis ce qu'on apprend. Rien n'est bonus ni pénalité : elle dit ce qui existe déjà, pile quand ça sert.
 */
export class Cue {
  private root = document.createElement('div');
  private line = document.createElement('span');
  private bar = document.createElement('i');
  private shown: Order | null = null;
  private age = 0;
  private cheer = 0;
  private drawn = '';
  private known: Record<string, number> = {};
  /** Secondes pendant lesquelles chaque geste ordinaire se tait. */
  private hush = new Map<string, number>();

  constructor(private combat: Combat, private foresee: Foresee) {
    this.root.id = 'cue';
    this.root.setAttribute('role', 'status');
    this.root.hidden = true;
    this.root.append(this.line, this.bar);
    document.querySelector('#gauges')!.before(this.root);
    try {
      this.known = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
    } catch { /* on réapprendra */ }
    addEventListener('keydown', (e) => !e.repeat && this.press(e.code), true);
    addEventListener('mousedown', (e) => document.body.classList.contains('locked') && this.press(e.button === 2 ? 'ClicD' : 'Clic'), true);
  }

  begin() {
    this.shown = null;
    this.cheer = this.age = 0;
    this.hush.clear();
    this.root.hidden = true;
  }

  private press(code: string) {
    const { shown } = this;
    if (!shown || this.cheer > 0 || !shown.keys.includes(code)) return;
    this.cheer = CHEER;
    this.known[shown.id] = (this.known[shown.id] ?? 0) + 1;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.known));
    } catch { /* tant pis */ }
    this.root.classList.add('done');
    if (!calm()) this.root.animate([{ scale: 1.16 }, { scale: 1 }], { duration: 180, easing: 'ease-out' });
  }

  update(dt: number, foe: Fighter | null) {
    const { root } = this;
    for (const [id, left] of this.hush) if (left <= dt) this.hush.delete(id); else this.hush.set(id, left - dt);
    if (this.cheer > 0 && (this.cheer -= dt) > 0) return;
    this.age += dt;
    const { classList } = document.body;
    const away = classList.contains('seated') || classList.contains('boarding') || classList.contains('choosing') || classList.contains('fallen');
    let next = away ? null : this.think(foe);
    if (next && !next.now) {
      const same = this.shown?.id === next.id;
      if (this.hush.has(next.id) || ((this.known[next.id] ?? 0) >= LEARNED && next.id !== 'salve')) next = null;
      else if (same && this.age > SAYS) {
        this.hush.set(next.id, HUSH);
        next = null;
      }
    }
    if (!away && !next?.now && this.shown && this.age < LEAST) return;
    if (next?.id !== this.shown?.id) this.age = 0;
    this.shown = next;
    if (root.hidden === !!next) root.hidden = !next;
    root.classList.remove('done');
    if (!next) return;
    const drawn = `${next.line}${next.now}`;
    if (drawn !== this.drawn) {
      this.drawn = drawn;
      this.line.replaceChildren(...keyline(next.line));
      root.classList.toggle('now', !!next.now);
    }
    this.bar.style.scale = `${(next.left ?? 0).toFixed(2)} 1`;
  }

  /** Ce que ma machine sait faire pour ne pas être là quand ça tombe. */
  private dodge(left: number): Order {
    const { me } = this.combat.stage.arena;
    const { machine } = me;
    const can = movesOf(machine);
    const finger = touch();
    const fit = machine.breath > 0.25;
    const base = { now: true, left: Math.min(1, left / 2) };
    if (can.includes('Plongée') && !machine.buried) return { ...base, id: 'plonge', line: `${finger ? 'Plongée' : 'Tiens [KeyX]'} : enterre-toi !`, keys: ['KeyX'] };
    if (can.includes('Sprint') && fit) return { ...base, id: 'file', line: `${finger ? 'Sprint' : 'Tiens [Maj]'} : file avant l’obus !`, keys: ['ShiftLeft'] };
    return { ...base, id: 'tourne', line: finger ? 'Change de direction !' : '[KeyA] [KeyD] tourne : l’obus tombe à côté', keys: ['KeyA', 'KeyD'] };
  }

  /** La seule chose à faire maintenant. */
  private think(foe: Fighter | null): Order | null {
    const { combat, foresee } = this;
    const { me } = combat.stage.arena;
    if (!me.alive || combat.of(me).safe > 0 || combat.moored(me) || combat.kneeling(me) || !combat.running()) return null;
    if (foresee.shells > 0) return this.dodge(foresee.falls);
    if (!foe || combat.of(foe).safe > 0 || combat.moored(foe)) return null;
    const { fists, salvo } = combat;
    const finger = touch();
    // Souris prise, on cogne au clic ; au curseur, à la touche.
    const mouse = document.body.classList.contains('locked');
    const [hitKey, wardKey] = mouse ? ['Clic', 'ClicD'] : ['KeyC', 'KeyZ'];
    // Au doigt, pas de touche à dessiner : on nomme le bouton, dans une vraie phrase.
    const hit = finger ? '« Cogner »' : `[${hitKey}]`;
    const ward = finger ? '« Garde »' : `[${wardKey}]`;
    const fire = finger ? '« Salve »' : '[KeyQ]';
    const tap = (button: string, why: string) => (finger ? `Touche ${button} : ${why}` : `${button} ${why[0].toUpperCase()}${why.slice(1)}`);
    const gap = gapOf(me.machine, foe.machine) - reachOf(me);
    if (combat.kneeling(foe)) {
      if (gap < 40) return { id: 'aborde', line: finger ? 'Touche « Aborder » !' : '[KeyG] Aborde-le !', keys: ['KeyG'], now: true };
      return { id: 'rejoins', line: 'Il est à genoux : va te coller à lui', keys: [] };
    }
    if (salvo.mine.aiming) return salvo.mine.held >= 1 ? { id: 'lache', line: finger ? 'Lâche !' : `Lâche ${fire} !`, keys: [], now: true } : null;
    const ram = foresee.ram(foe);
    if (ram && !ram.mine && !ram.slow && ram.me > 0.02) return { id: 'encaisse', line: `Tiens ${ward} : il te fonce dedans !`, keys: [wardKey], now: true };
    const near = gap <= 0;
    const tired = fists.charge(me) < 0.35;
    if (gap < 4 && foe.machine.cocked) {
      return tired
        ? { id: 'pare', line: `Tiens ${ward} : son coup lourd arrive`, keys: [wardKey], now: true }
        : { id: 'coupe', line: tap(hit, 'coupe son coup lourd !'), keys: [hitKey], now: true };
    }
    if (me.machine.cocked) return fists.winding(me) >= 1 ? { id: 'frappe', line: finger ? 'Lâche !' : `Lâche ${hit} !`, keys: [], now: true } : null;
    const open = combat.armour.open(foe);
    if (open > 0) {
      const left = open / 6.5;
      if (near && !tired) return { id: 'lourd', line: `Tiens ${hit} : coup lourd, il est ouvert !`, keys: [hitKey], now: true, left };
      if (!near && salvo.mine.charge >= 1 && salvo.mine.shown) return { id: 'ouvert', line: `Tiens ${fire} : salve, il est ouvert !`, keys: ['KeyQ'], now: true, left };
      if (!near) return { id: 'fonce', line: 'Il est ouvert : fonce dessus !', keys: [], now: true, left };
      return null;
    }
    if (gap < 4) {
      if (fists.bare(foe)) return { id: 'nu', line: tap(hit, 'sa garde est brisée !'), keys: [hitKey], now: true };
      if (foe.machine.guard) return { id: 'brise', line: `Tiens ${hit} : brise sa garde`, keys: [hitKey] };
      if (tired) return { id: 'garde', line: `Tiens ${ward} : tu te protèges`, keys: [wardKey] };
      return { id: 'cogne', line: finger ? `Touche ${hit}` : `${hit} Cogne`, keys: [hitKey] };
    }
    if (ram) return null;
    if (salvo.mine.charge >= 1 && salvo.mine.shown) return { id: 'salve', line: `Tiens ${fire}, puis lâche : ta salve est prête`, keys: ['KeyQ'] };
    return null;
  }
}
