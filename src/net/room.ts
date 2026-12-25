import { sure } from '../sure';
import { LEVEL_NAMES } from '../match/persona';
import { LENGTHS } from '../match/rules';
import { dial } from '../match/table';
import { COLORS } from '../arena';
import type { DriveId } from '../drives';
import { machinePhoto } from '../photos';
import { BASES } from '../evolution';
import type { Status, Ticket, Why } from './link';
import type { Online } from './online';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const WHY: Record<Why, string> = {
  absent: 'Ce salon n’existe pas ou il est fini. Demande un nouveau lien, ou ouvre ton salon.',
  full: 'Ce salon est complet : 6 joueurs au maximum.',
  old: 'Le jeu a été mis à jour. Recharge la page.',
  busy: 'Le serveur est complet. Réessaie plus tard.',
  elsewhere: 'Tu joues déjà dans un autre onglet.',
  closed: 'Le salon s’est fermé : plus personne n’y jouait.',
  stop: 'Le serveur redémarre. Réessaie dans une minute.',
  unreachable: `Impossible de joindre le serveur.${import.meta.env.DEV ? ' Lance aussi « npm run serve ».' : ' Vérifie ta connexion et réessaie.'}`,
  '': '',
};

/** Ce que ce navigateur retient. En navigation privée, il peut refuser : tant pis. */
const NAME = 'colosses.pseudo';
const TICKET = 'colosses.salon';
function read(store: () => Storage, key: string) {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}
function write(store: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch { /* rien à faire */ }
}
const tab = () => sessionStorage;
const home = () => localStorage;

/** L'écran du salon : qui est là, avec quoi, et le lien à envoyer. */
export class RoomScreen {
  private name = $<HTMLInputElement>('#nick');
  private picked: DriveId = 'chenilles';
  private ready = false;
  private typing: ReturnType<typeof setTimeout> | undefined;
  private dials: ReturnType<typeof dial>[];

  /** Durée et force choisies à l'accueil, à dire au serveur dès que le salon existe. */
  private wish: { minutes: number; level: number } | null = null;

  constructor(private online: Online, choices: () => { minutes: number; level: number }) {
    this.name.value = read(home, NAME) ?? '';
    this.name.addEventListener('input', () => {
      clearTimeout(this.typing);
      this.typing = setTimeout(() => this.rename(), 300);
    });
    this.name.addEventListener('change', () => this.rename());
    this.name.addEventListener('keydown', (e) => e.key === 'Enter' && this.name.blur());
    $('#friends').addEventListener('click', () => {
      this.wish = choices();
      this.enter('');
    });
    for (const id of ['#copy', '#invite']) $(id).addEventListener('click', () => this.copy($(id)));
    $('#less').addEventListener('click', () => this.robots(-1));
    $('#more').addEventListener('click', () => this.robots(1));
    const rules = $('#rules');
    const say = (more: object) => this.online.link?.say({ k: 'rules', ...more });
    this.dials = [
      dial(rules, 'Durée', LENGTHS.map((n) => [`${n} min`, n] as [string, number]), () => this.online.room?.minutes ?? 20, (minutes) => say({ minutes })),
      dial(rules, 'Force des robots', LEVEL_NAMES.map((n, i) => [n, i] as [string, number]), () => this.online.room?.level ?? 1, (level) => say({ level })),
    ];
    $('#start').addEventListener('click', () => {
      if (this.online.hosting) return this.online.link?.say({ k: 'go' });
      this.ready = !this.ready;
      this.online.link?.set({ ready: this.ready });
    });
    $('#leave').addEventListener('click', () => this.online.leave());
    $('#quit').addEventListener('click', () => sure($('#quit')) && this.online.leave());
    $('#again').addEventListener('click', () => sure($('#again')) && this.online.link?.say({ k: 'again' }));
    online.changed = () => this.draw();
    online.stated = (status, why) => this.state(status, why);
    addEventListener('hashchange', () => this.arrive());
  }

  /** La machine choisie, ici ou dans le salon. */
  set base(id: DriveId) {
    if (id === this.picked) return;
    this.picked = id;
    if (this.online.room?.phase === 'lobby') this.online.link?.set({ base: id });
  }

  private get code() {
    return /^#([a-z]{5})$/i.exec(location.hash)?.[1].toUpperCase() ?? '';
  }

  /** Ouvert par un lien d'invitation : droit dans le salon. */
  arrive() {
    const { code } = this;
    if (code && code !== this.online.link?.code) this.enter(code);
  }

  private enter(code: string) {
    // Cet onglet, sinon ce navigateur : on retrouve sa place après un rechargement ou un onglet fermé.
    const parse = (text: string | null): Ticket | null => (text ? (JSON.parse(text) as Ticket) : null);
    const [mine, shared] = [parse(read(tab, TICKET)), parse(read(home, TICKET))];
    const sure = mine?.code === code;
    this.ready = false;
    this.online.open({ name: this.name.value.trim(), base: this.picked }, code, sure ? mine : shared, !sure);
  }

  private rename() {
    clearTimeout(this.typing);
    const name = this.name.value.trim();
    write(home, NAME, name || null);
    if (this.online.room?.phase === 'lobby') this.online.link?.set({ name });
  }

  private robots(more: number) {
    const bots = this.online.room?.seats.filter((s) => s.bot).length ?? 0;
    this.online.link?.say({ k: 'bots', n: bots + more });
  }

  private get address() {
    return `${location.href.split('#')[0]}#${this.online.link?.code ?? ''}`;
  }

  private async copy(button: HTMLElement) {
    const said = button.textContent!;
    if (button.dataset.said) return;
    button.dataset.said = said;
    let done = true;
    try {
      await navigator.clipboard.writeText(this.address);
    } catch {
      // Sans https, le navigateur ne prête pas le presse-papiers : l'ancienne méthode marche encore.
      const box = document.createElement('textarea');
      box.value = this.address;
      box.style.cssText = 'position:fixed;opacity:0';
      document.body.append(box);
      box.select();
      done = document.execCommand('copy');
      box.remove();
    }
    button.textContent = done ? 'Lien copié : envoie-le' : this.address;
    setTimeout(() => {
      button.textContent = said;
      delete button.dataset.said;
    }, done ? 2200 : 12000);
  }

  private state(status: Status, why: Why) {
    const { link } = this.online;
    document.body.classList.toggle('inroom', status !== 'over');
    $('#why').textContent = WHY[why];
    $('#line').hidden = status !== 'lost';
    if (status === 'on' && link) {
      const ticket = JSON.stringify({ code: link.code, token: link.token } satisfies Ticket);
      write(tab, TICKET, ticket);
      write(home, TICKET, ticket);
      if (this.code !== link.code) history.replaceState(null, '', `#${link.code}`);
    }
    // Parti de soi-même, ou plus rien à rejoindre : le lien ne vaut plus rien.
    if (status === 'over' && ['', 'absent', 'closed', 'stop'].includes(why)) {
      write(tab, TICKET, null);
      write(home, TICKET, null);
      history.replaceState(null, '', location.pathname + location.search);
    }
    this.draw();
  }

  private draw() {
    if (this.wish && this.online.hosting && this.online.room?.phase === 'lobby') {
      const { minutes, level } = this.wish;
      this.wish = null;
      this.online.link?.say({ k: 'rules', minutes, level });
    }
    const { room, link, hosting } = this.online;
    document.body.classList.toggle('hosting', hosting);
    $('#room-code').textContent = link?.code || '…';
    const seats = room?.seats ?? [];
    // Le serveur fait foi : il l'efface au retour d'une partie.
    this.ready = seats.find((s) => s.id === link?.you)?.ready ?? false;
    const bots = seats.filter((s) => s.bot).length;
    const humans = seats.length - bots;
    const boss = seats.find((s) => s.id === room?.host);
    $('#seats').replaceChildren(...COLORS.map((color, id) => {
      const s = seats.find((o) => o.id === id);
      const li = document.createElement('li');
      li.style.setProperty('--family', color);
      const [name, what] = [document.createElement('b'), document.createElement('span')];
      li.append(name, what);
      if (!s) {
        li.className = 'free';
        name.textContent = 'Place libre';
        return li;
      }
      const me = s.id === link?.you;
      const ok = s.bot || s.id === room!.host || s.ready;
      li.className = `${me ? 'me' : ''} ${ok && s.on ? 'ok' : ''}`;
      name.textContent = s.name;
      const doing = s.bot ? 'robot' : !s.on ? 'connexion perdue' : s.id === room!.host ? 'hôte' : s.ready ? 'prêt' : 'pas prêt';
      what.textContent = `${me ? 'toi, ' : ''}${doing}`;
      li.title = BASES[s.base]?.name ?? '';
      li.append(machinePhoto(s.base));
      return li;
    }));
    for (const { box, show } of this.dials) {
      show();
      (box as HTMLFieldSetElement).disabled = !hosting;
    }
    this.dials[1].box.hidden = !bots;
    $('#bots').textContent = String(bots);
    $<HTMLButtonElement>('#less').disabled = !bots;
    $<HTMLButtonElement>('#more').disabled = seats.length >= COLORS.length;
    const late = seats.filter((s) => !s.bot && s.id !== room!.host && !s.ready).length;
    const start = $<HTMLButtonElement>('#start');
    start.disabled = !room;
    start.textContent = hosting ? 'Lancer la partie' : this.ready ? 'Prêt !' : 'Je suis prêt';
    start.setAttribute('aria-pressed', String(!hosting && this.ready));
    $('#todo').textContent = !room
      ? 'Connexion au salon…'
      : hosting
        ? humans < 2
          ? 'Envoie le lien à tes amis : un clic et ils sont là.'
          : late
            ? `${late} ${late > 1 ? 'amis ne sont pas prêts' : 'ami n’est pas prêt'}`
            : 'Tout le monde est prêt !'
        : `${boss?.name ?? 'L’hôte'} lancera la partie.`;
  }
}
