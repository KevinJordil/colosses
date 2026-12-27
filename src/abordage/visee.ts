import * as THREE from 'three';
import type { Monde } from './monde';
import { DOOR, fut, M, niveau, SAND, WALL } from './plan';
import type { Camp, Cible } from './regle';

const [p, a, b, on, hit] = Array.from({ length: 5 }, () => new THREE.Vector3());
/** Le premier que rencontre ce rayon, dans le camp `sur`. `marge` : de quoi pardonner, en mètres. `point` : où la balle finit. */
export function viser(ray: THREE.Ray, { regle, reperes }: Monde, sur: Camp, marge: number, point: THREE.Vector3): Cible | null {
  let best: Cible | null = null, near = 1e9;
  const essai = (cible: Cible, at: THREE.Vector3, tall: number, r: number) => {
    a.copy(at).setY(at.y + r); b.copy(at).setY(at.y + tall - r * 0.6);
    const d = Math.sqrt(ray.distanceSqToSegment(a, b, on, hit)) - r, far = ray.origin.distanceTo(hit) + Math.max(0, d) * 14;
    if (d < marge && far < near) { near = far; best = cible; point.copy(hit); }
  };
  const k = regle.camps[sur];
  for (const h of k.hommes) if (h.etat !== 'bas') essai({ quoi: 'homme', h }, reperes.pieds[sur][h.i], M * 1.05, 0.32);
  if (k.gros) essai({ quoi: 'gros', g: k.gros }, reperes.gros[sur], M * 1.7, 0.62);
  if (k.tonneau.la) essai({ quoi: 'tonneau', b: k.tonneau }, fut(sur, k.tonneau.cote, p), 1.35, 0.42);
  if (!best) sable(ray, point);
  // Personne ne la garde : sa porte prend les balles.
  if (!best && k.seul && point.x > WALL - 2.2 && Math.abs(point.z) < DOOR.half + 0.6 + marge && point.y < 6.2) best = { quoi: 'porte', c: sur };
  return best;
}
/** Où finit une balle qui ne touche personne : le mur, le plancher, ou le sable. */
function sable(ray: THREE.Ray, out: THREE.Vector3) {
  for (let t = 4; t < 90; t += 0.25) {
    ray.at(t, out);
    if (out.x > WALL && out.y < 6.3 && Math.abs(out.z) < 8 && out.y > SAND) { out.x = WALL; return; }
    if (out.y <= niveau(out.x, out.z)) return;
  }
}
