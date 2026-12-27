import type { Monde } from './monde';

/** Prévient quand le joueur demande le grappin alors qu'il remonte : la règle, elle, ne dit rien. On écoute avant tout le monde, sans rien retenir. */
export function surRefus(monde: Monde, non: () => void) {
  let droit = false;
  const appui = () => {
    if (!monde.joue || monde.regle.fini !== null || monde.auto) return;
    const g = monde.regle.camps[0].grappin;
    // Un clic de trop juste après le cercle n'est pas une demande.
    if ((g.etat === 'remonte' || g.etat === 'arrache') && g.t > 0.35) non();
  };
  addEventListener('pointerdown', (e) => {
    if (e.button === 2) { droit = true; appui(); }
    else if (e.target instanceof Element && e.target.closest('.croc')) appui();
  }, true);
  // Clic gauche tenu, le droit n'arrive que dans les boutons d'un mouvement.
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const on = !!(e.buttons & 2);
    if (on && !droit) appui();
    droit = on;
  }, true);
  addEventListener('pointerup', (e) => { droit = !!(e.buttons & 2); }, true);
  addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'KeyF') && !e.repeat && !(e.target instanceof HTMLButtonElement)) appui(); }, true);
}
