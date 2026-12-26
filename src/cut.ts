/** Empreinte du rouleau, élargie seulement par les accessoires d'aspiration.
 * Le bord arrière couvre la distance parcourue depuis l'image précédente. */
export function cut(width: number, radius: number, yaw: number, travel: number, vacuum: number) {
  const half = width * 0.5;
  const reach = radius * 0.85 + half * vacuum;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return {
    range: Math.hypot(half, travel) + reach,
    touches(dx: number, dz: number) {
      const along = dx * sin + dz * cos;
      const side = Math.abs(dx * cos - dz * sin);
      if (side > half * (1 + vacuum)) return false;
      const over = Math.max(0, side - half);
      const ahead = Math.max(0, along, -along - travel);
      return over * over + ahead * ahead <= reach * reach;
    },
  };
}
