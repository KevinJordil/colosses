import type { Topic } from './pieces';

/** Un dessin par sujet, au trait, dans un carré de 24. */
const DRAWN: Record<Topic, string> = {
  vitesse: '<path d="M4 5l7 7-7 7M12 5l7 7-7 7"/>',
  agilite: '<path d="M5 20v-7a6 6 0 0 1 6-6h8M15 3l4 4-4 4"/>',
  sprint: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6.500C10.5 9 11 10 11.5 11 12.5 8.5 12.5 6 12 3z"/>',
  sable: '<path d="M3 9h18l-3 5H6zM8 9v5M12 9v5M16 9v5"/><path d="M8 18v.1M12 18v.1M16 18v.1M10 21v.1M14 21v.1M8 5l2-2 2 2-2 2zM14 4h3v2h-3z"/>',
  large: '<path d="M3 12h18M7 7l-5 5 5 5M17 7l5 5-5 5"/>',
  profond: '<path d="M2 8h20M12 3v13M7 12l5 5 5-5M4 21h16"/>',
  debris: '<path d="M5 3v8a7 7 0 0 0 14 0V3h-4.500v8a2.5 2.5 0 0 1-5 0V3zM5 7h4.500M14.5 7H19"/>',
  grappin: '<path d="M12 2v13M12 15v4a4 4 0 0 1-8 0v-3l-2 2M12 19a4 4 0 0 0 8 0v-3l2 2M9 5h6"/>',
  broyeur: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.800M16.2 16.200L19 19M19 5l-2.8 2.800M7.8 16.200L5 19"/><circle cx="12" cy="12" r="6.5"/>',
  epave: '<path d="M2 17h20M4 17l2-7h7l3 4h4v3M8 10v4h5"/><circle cx="7.5" cy="18.5" r="2.2"/><circle cx="17" cy="18.5" r="2.2"/><path d="M15 3l-2 4M19 5l-3 3"/>',
  tourelle: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  tempete: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M8 10h6a1.5 1.5 0 1 0-1.5-1.500M8 13h8"/>',
  ferraille: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z"/><circle cx="12" cy="12" r="3.5"/>',
  carte: '<rect x="4" y="3" width="12" height="17" rx="1"/><path d="M8 22h12V8M10 8v7M6.5 11.500h7"/>',
  vue: '<path d="M2 12c3-5 6.5-7 10-7s7 2 10 7c-3 5-6.5 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="3"/>',
  garde: '<path d="M4 20l9-9 3-6 4 2-3 6-8 8zM20 20l-6-6M8 9L4 5l3-2 4 5"/>',
  poing: '<path d="M2 9h6v6H2zM8 10.500h5v3H8zM13 6h6v12h-6zM19 8h2.500v8H19"/><path d="M4 5.500V3M9 7l1-3M9 17l1 3"/>',
  canon: '<path d="M3 15l12-7 3 5-12 7zM17 9l4-2M19 13l3-1"/><circle cx="8" cy="18" r="3"/>',
  fumee: '<path d="M8 21v-5h8v5zM12 16v-2M7 13a3 3 0 0 1 0-6 5 5 0 0 1 9-2 4 4 0 0 1 2 8z"/>',
  scie: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M12 6l2-3M17 8.500l3.500-.5M18 13.500l3 2M14.500 17.500l.5 3.500M9 17.500l-3 2M6 13l-3.500-.5M7.500 8L6 4.500"/>',
  ruine: '<path d="M5 21V8l5-5v6l4-3v7l5-3v11zM10 21l2-5-2-3"/>',
  robot: '<rect x="5" y="8" width="14" height="9" rx="1"/><path d="M12 8V4M10 4h4M9 12v.1M15 12v.1M8 17v4M16 17v4M2 11v4M22 11v4"/>',
  forteresse: '<path d="M4 17V9h4V5h3v4h9v8zM15 9V3"/><circle cx="7" cy="19" r="2.5"/><circle cx="16.5" cy="19" r="2.5"/><path d="M11 13h5"/>',
  geantes: '<circle cx="8" cy="13" r="7"/><circle cx="8" cy="13" r="2"/><path d="M12 7a7 7 0 1 1 1 12M10 11h8M8 6v4M8 16v4M1 13h4"/>',
  ciseaux: '<path d="M4 21h16M4 3h16M6 21l12-9L6 3M18 21L6 12l12-9"/>',
  soufflet: '<path d="M2 5v14M22 5v14M5 4l2.500 3L10 4l2.500 3L15 4l2.500 3L20 4M5 20l2.500-3L10 20l2.500-3L15 20l2.500-3L20 20M5 4v16M20 4v16"/>',
  voiles: '<path d="M11 2v17M12 3c7 3 8 9 7 13h-7M10 6c-5 3-6 6-6 10h6M3 19h18l-3 3H6z"/>',
  grue: '<path d="M7 22V3M3 7h18M7 3l12 4M7 3L3 7M4 22h6M18 7v7M16 17a2 2 0 1 0 2-3M7 11h2M7 15h2"/>',
  foreuse: '<path d="M2 6h5v12H2zM7 5l14 7-14 7zM10 6.500l-1 11.500M14 8.500l-1.500 7.500M17.500 10.200l-1 3.500"/>',
  machoires: '<path d="M3 11C4 5 10 3 21 5l-2 4-2.500-2-1.500 3-3-2-1.500 3zM3 13c1 6 7 8 18 6l-2-4-2.500 2-1.500-3-3 2-1.500-3z"/>',
  attelage: '<path d="M10 2h4v5h-4zM2 14h5v6H2zM17 14h5v6h-5zM9.500 15h5v6h-5zM11 7l-6 7M13 7l6 7M12 7v8"/>',
  ville: '<path d="M2 21h20M4 21v-7h8v7M12 21V10h8v11M6 14V8h7M8 8V4h6v6M11 4V1M7 17v.1M15.5 14v.1M15.5 17.500v.1M11 7v.1M17 10V6l2-1"/>',
  batterie: '<path d="M2 5h15v14H2zM5 8h5v3H5zM5 14h5v3H5zM10 9.500h9M10 15.500h9M21 8.500v2M21 14.500v2M2 5L5 2h11l1 3"/>',
};

export function icon(topic: Topic) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = DRAWN[topic];
  return svg;
}

/** Les signes de la carte et des repères : pleins, sans détail, lisibles à treize pixels. Dans un carré de 16. */
export const SIGNS = {
  acier: 'M3 1h10v3H9.7v8H13v3H3v-3h3.3V4H3z',
  moteurs: 'M8 .5l6.5 3.75v7.5L8 15.5l-6.5-3.75v-7.5zM8 5a3 3 0 1 0 .01 0z',
  cuivre: 'M1 3h1.5v1H7a5 5 0 0 1 5 5v3.5h1V14H7v-1.5h1V9a1 1 0 0 0-1-1H2.5v1H1z',
  chimie: 'M8 .5c3 4 5 6.3 5 9a5 5 0 0 1-10 0c0-2.7 2-5 5-9z',
  carcasse: 'M8 .5L15.5 8 8 15.5 .5 8zM8 4L4 8l4 4 4-4z',
  coeur: 'M8 .5L15.5 8 8 15.5 .5 8zM8 5a3 3 0 1 0 .01 0z',
  titan: 'M8 1l7.5 13.5H.5zM7 6v4h2V6zM7 11.3v1.7h2v-1.7z',
  gauche: 'M10.5 1.5l2 2L8 8l4.5 4.5-2 2L4 8z',
  droite: 'M5.5 1.5l-2 2L8 8l-4.5 4.5 2 2L12 8z',
} as const;
export type Sign = keyof typeof SIGNS;
/** Pose un signe dans sa case, s'il a changé. */
export function sign(box: HTMLElement, name: Sign) {
  if (box.dataset.sign === name) return;
  box.dataset.sign = name;
  box.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="${SIGNS[name]}"/></svg>`;
}
