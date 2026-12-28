import { volume } from './audio';
import './menu.css';
import { cap, steering } from './keys';
import { onOptions, options, setOptions, type Options } from './settings';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

/** Ce que le menu demande au jeu. */
interface Links {
  /** Sur l'accueil : que les options et les touches. */
  readonly home: boolean;
  /** En ligne, personne ne peut arrêter le temps des autres. */
  readonly online: boolean;
  /** Échap sert d'abord à autre chose : fermer la carte, se lever du siège. */
  readonly busy: boolean;
  /** Le menu s'ouvre : on lâche tout. */
  release(): void;
  relearn(): void;
}

/** Pause et options : le même panneau, en jeu et sur l'accueil. */
export class Menu {
  private box = $<HTMLDialogElement>('#menu');

  constructor(private links: Links) {
    const { box } = this;
    $('#pause').addEventListener('click', () => this.open());
    $('#options').addEventListener('click', () => this.open());
    $('#resume').addEventListener('click', () => box.close());
    $('#relearn').addEventListener('click', () => {
      links.relearn();
      $('#relearn').textContent = 'Ils vont revenir';
    });
    // Un clic à côté du panneau le ferme.
    box.addEventListener('click', (e) => {
      const r = box.getBoundingClientRect();
      if (e.target === box && (e.clientX < r.x || e.clientX > r.right || e.clientY < r.y || e.clientY > r.bottom)) box.close();
    });
    // Tout ce qui mène ailleurs ferme aussi le menu.
    for (const id of ['#view', '#next', '#storm']) $(id).addEventListener('click', () => box.close());
    // Avant tout le monde : panneau ouvert, aucune touche ne doit atteindre la machine.
    addEventListener('keydown', (e) => {
      // Sauf B, qui coupe le son partout.
      if (box.open) return void (e.code !== 'KeyB' && e.stopImmediatePropagation());
      if (e.code !== 'Escape' || e.repeat || links.home || links.busy) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.open();
    }, true);
    this.dials();
    onOptions(() => this.keys());
  }

  get shown() {
    return this.box.open;
  }
  /** Le jeu doit-il attendre ? */
  get paused() {
    return this.box.open && !this.links.home && !this.links.online;
  }

  open() {
    const { home, online } = this.links;
    if (this.box.open) return;
    this.links.release();
    this.box.classList.toggle('home', home);
    $('#menu-title').textContent = home ? 'Options' : online ? 'Menu' : 'Pause';
    $('#menu-said').textContent = online && !home ? 'La partie continue sans toi.' : '';
    $('#resume').textContent = home ? 'Fermer' : 'Reprendre';
    $('#relearn').textContent = 'Revoir les conseils';
    this.box.showModal();
    $('#resume').focus();
  }
  close() {
    this.box.close();
  }

  private dials() {
    const place = $('#menu-options');
    const pick = <K extends keyof Options>(title: string, key: K, choices: [string, Options[K]][]) => {
      const box = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      const buttons = choices.map(([text, value]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.addEventListener('click', () => setOptions({ [key]: value }));
        return { b, value };
      });
      box.append(legend, ...buttons.map(({ b }) => b));
      place.append(box);
      onOptions((o) => buttons.forEach(({ b, value }) => b.setAttribute('aria-pressed', String(o[key] === value))));
    };
    /** Une glissière en pour cent. */
    const slide = (title: string, id: string, [least, most]: [number, number], get: () => number, set: (v: number) => void) => {
      const label = document.createElement('label');
      const [name, said, range] = [document.createElement('span'), document.createElement('output'), document.createElement('input')];
      name.textContent = title;
      range.type = 'range';
      range.id = id;
      [range.min, range.max, range.step] = [String(least), String(most), '5'];
      const show = () => {
        range.value = String(Math.round(get() * 100));
        said.textContent = range.value === '0' ? 'Aucun' : `${range.value} %`;
        range.style.setProperty('--full', `${((Number(range.value) - least) / (most - least)) * 100}%`);
      };
      range.addEventListener('input', () => {
        set(Number(range.value) / 100);
        show();
      });
      label.append(name, said, range);
      place.append(label);
      show();
      return show;
    };
    // Le son garde son réglage lui-même ; B le coupe, et la glissière le montre.
    volume.watch(slide('Volume général', 'volume', [0, 100], () => (volume.muted ? 0 : volume.get()), (v) => volume.set(v)));
    // La musique a le sien : à zéro, il ne reste que les machines.
    volume.watch(slide('Musique', 'music', [0, 100], volume.music, (v) => volume.setMusic(v)));
    volume.watch(slide('Bruitages', 'noise', [0, 100], volume.noise, (v) => volume.setNoise(v)));
    place.append(Object.assign(document.createElement('h3'), { textContent: 'Image et commandes' }));
    pick('Image', 'quality', [['Auto', 'auto'], ['Haute', 'haute'], ['Moyenne', 'moyenne'], ['Basse', 'basse'], ['Petit PC', 'mini']]);
    slide('Secousses de caméra', 'shaking', [0, 100], () => options.shake, (shake) => setOptions({ shake }));
    slide('Flou de mouvement', 'blurring', [0, 100], () => options.blur, (blur) => setOptions({ blur }));
    slide('Vitesse de la souris', 'mousing', [30, 250], () => options.mouse, (mouse) => setOptions({ mouse }));
    pick('Clavier', 'keys', [['QWERTZ', 'qwertz'], ['AZERTY', 'azerty'], ['QWERTY', 'qwerty']]);
  }

  private keys() {
    // Rangées par moment de jeu : on cherche ce qu'on veut faire, pas une lettre.
    const rows: [string, [string[], string][]][] = [
      ['Rouler', [
        [['steer'], 'Conduire'],
        [['Clic'], 'Vise : y aller, attraper, ronger'],
        [['souris'], 'Regarder autour'],
        [['ShiftLeft'], 'Sprinter'],
        [['Space'], 'Sauter : tiens, lâche'],
        [['KeyX'], 'Plonger sous le sable'],
        [['E'], 'Attraper'],
      ]],
      ['Se battre', [
        [['Clic', 'KeyC'], 'Tenir puis lâcher : foncer. Au contact : fracas, ou parade'],
        [['KeyQ'], 'Salve : tiens, lâche'],
        [['ClicD'], 'Poste de tir, ou volant'],
        [['F'], 'Au poste, tenu : le harpon'],
        [['G'], 'Grappins, ou les rappeler'],
        [['KeyR', 'KeyT', 'KeyY', 'KeyU'], 'Recruter'],
      ]],
      ['Regarder', [
        [['Tab'], 'Cartes, machine'],
        [['1', '2', '3'], 'Prendre une carte'],
        [['M'], 'Carte du désert'],
        [['V'], 'Vue au sol'],
        [['B'], 'Couper le son'],
      ]],
    ];
    $('#menu-keys dl').replaceChildren(...rows.flatMap(([title, list]) => [
      Object.assign(document.createElement('dt'), { className: 'part', textContent: title }),
      ...list.flatMap(([keys, what]) => {
        const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
        dt.append(...keys.map((k) => (k === 'steer' ? steering() : k === 'souris' ? 'Souris' : cap(k))));
        dd.textContent = what;
        return [dt, dd];
      }),
    ]));
  }
}
