/** Distance libre le long du prochain pas avant que les épaules se touchent.
 * Si les deux hommes se frôlent déjà, ils peuvent encore s'écarter. */
export function clearance(x: number, z: number, dx: number, dz: number, width: number) {
  const ahead = x * dx + z * dz;
  if (ahead <= 0) return Infinity;
  const across = x * dz - z * dx;
  if (Math.abs(across) >= width) return Infinity;
  return Math.max(0, ahead - Math.sqrt(width * width - across * across));
}

/** Une semelle en avance reste posée jusqu'à ce que la hanche la dépasse.
 * Mesurer le décalage de côté indépendamment de cette avance. */
export function needsStep(x: number, z: number, vx: number, vz: number, speed: number, span: number, scale: number) {
  if (speed < 0.05 * scale) return false;
  return x * vx + z * vz > span * speed || Math.abs(x * vz - z * vx) > 0.075 * scale * speed;
}
