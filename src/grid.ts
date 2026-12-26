/** La grille du relief : un point tous les `GRID` mètres. À part, pour les ouvriers qui n'ont pas besoin du relief lui-même. */
export const GRID = 2;
/** Demi-côté couvert ; au-delà, le plateau est plat. */
export const EXTENT = 1504;
export const SIDE = (EXTENT * 2) / GRID + 1;
/** D'où vient le vent, sans three. */
export const BREEZE = { x: 0.86, y: 0.51 };
