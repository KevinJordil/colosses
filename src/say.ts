/**
 * Écrit sans réveiller la feuille de style. Remplacer le texte d'une balise fait revoir au navigateur toutes les règles
 * qui regardent dedans (`:has`, `:empty`), cinq millisecondes par image ; changer les lettres du même texte, rien.
 */
export function say(e: Element, text: string) {
  const n = e.firstChild;
  if (text && n?.nodeType === 3 && !n.nextSibling) {
    if ((n as Text).data !== text) (n as Text).data = text;
  } else if (e.textContent !== text) e.textContent = text;
}

/** La taille de la fenêtre. Gardée ici : la demander à chaque image oblige le navigateur à finir sa mise en page. */
export const glass = { w: 1, h: 1 };
if (typeof innerWidth === 'number') {
  const look = () => Object.assign(glass, { w: innerWidth, h: innerHeight });
  look();
  // Avant tous les autres : resize() et les panneaux s'en servent.
  addEventListener('resize', look, true);
}
