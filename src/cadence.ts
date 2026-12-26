/**
 * Quand dessiner. Le jeu avance à chaque battement de l'écran ; l'image, elle, peut en sauter un sur deux sur un écran à 144 Hz,
 * et ne se refait presque plus quand le jeu est en pause. Seul le dessin attend : les règles ne voient aucune différence.
 */
export class Cadence {
  private last = 0;
  private drawn = 0;
  /** Durée d'un battement de l'écran, en secondes ; jamais plus que celle d'un écran à 50 Hz. */
  private beat = 1 / 60;
  private gaps: number[] = [];
  private turn = 0;
  /** Temps depuis l'image d'avant, une fois `due` passé. */
  gap = 0;

  /** À chaque battement. `rate` : images par seconde qu'on ne cherche pas à dépasser. `now` en millisecondes. */
  due(now: number, rate: number) {
    this.listen((now - this.last) / 1000);
    this.last = now;
    const since = (now - this.drawn) / 1000;
    if (rate < 50) {
      // Une image de loin en loin : une horloge suffit.
      if (since < 1 / rate - this.beat / 2) return false;
    } else {
      // Toujours le même nombre de battements entre deux images, sinon le mouvement tremble.
      const each = Math.max(1, Math.floor((1 / this.beat + 3) / rate));
      if (++this.turn < each) return false;
    }
    this.turn = 0;
    this.gap = since;
    this.drawn = now;
    return true;
  }
  /** La taille a changé : la prochaine image n'attend pas. */
  hurry() {
    this.turn = 1e3;
    this.drawn = -1e9;
  }

  /** Le rythme de l'écran : les battements les plus courts, car les longs sont ceux où la carte a traîné. */
  private listen(gap: number) {
    if (gap <= 0.001 || gap > 0.1) return;
    if (this.gaps.push(gap) < 60) return;
    const sorted = this.gaps.sort((a, b) => a - b);
    this.beat = Math.min(1 / 50, sorted[12]);
    this.gaps = [];
  }
}
