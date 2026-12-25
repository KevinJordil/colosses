/** Le plus long pas de jeu : au-delà, les machines traverseraient les ruines. */
const STEP = 0.05;
/** Retard rattrapé d'un coup, en secondes. */
const CATCH = 0.5;
/** Sans image depuis ce temps-là, c'est que l'onglet est caché. */
const ASLEEP = 0.15;

/**
 * Donne le rythme. Seul, un pas par image, et le jeu ralentit si le PC ne suit pas.
 * En ligne, le temps est le même pour tous : on rattrape chaque retard, même onglet caché. Le navigateur n'y dessine plus et
 * ralentit ses minuteries, mais celles d'un ouvrier gardent leur rythme. Sans ça, changer d'onglet figerait ta machine
 * chez tes amis, et tous les robots si tu es l'hôte.
 */
export class Heart {
  private last = performance.now() / 1000;

  constructor(private online: () => boolean, private step: (dt: number) => void) {
    try {
      const code = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }));
      new Worker(code).onmessage = () => {
        if (online() && performance.now() / 1000 - this.last > ASLEEP) this.catchUp();
      };
    } catch { /* pas d'ouvrier : la machine s'arrêtera onglet caché, rien de plus */ }
  }

  /** À chaque image ; `dt` : ce que dit l'horloge de l'écran. */
  frame(dt: number) {
    if (this.online()) return this.catchUp();
    this.last = performance.now() / 1000;
    this.step(Math.min(dt, STEP));
  }

  private catchUp() {
    const now = performance.now() / 1000;
    let left = Math.min(CATCH, now - this.last);
    this.last = now;
    for (; left > 1e-4; left -= STEP) this.step(Math.min(left, STEP));
  }
}
