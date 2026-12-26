import * as THREE from 'three';

/** Profil d'une chaîne tendue au-dessus des crêtes. Les creux ne retiennent pas le câble. */
export function chainPath(a: THREE.Vector3, b: THREE.Vector3, world: THREE.Matrix4, height: (x: number, z: number) => number, margin: number) {
  const start = a.clone().applyMatrix4(world), end = b.clone().applyMatrix4(world);
  const count = Math.min(48, Math.ceil(start.distanceTo(end) / 0.65));
  const path = [start], indices = [0];
  for (let i = 1; i <= count; i++) {
    const p = start.clone().lerp(end, i / count);
    if (i < count) {
      p.y = height(p.x, p.z) + margin;
      if (p.y <= THREE.MathUtils.lerp(start.y, end.y, i / count)) continue;
    }
    while (path.length > 1) {
      const j = path.length - 1;
      if ((path[j].y - path[j - 1].y) * (i - indices[j]) > (p.y - path[j].y) * (indices[j] - indices[j - 1])) break;
      path.pop();
      indices.pop();
    }
    path.push(p);
    indices.push(i);
  }
  if (path.length <= 2) return [a, b];
  const inverse = world.clone().invert();
  return path.map(p => p.applyMatrix4(inverse));
}

/** Premier morceau de tôle rencontré depuis le lanceur, ou par le dessus pour une pince.
 * On ne lance les rayons qu'une fois. La prise reste dans le repère de l'épave,
 * même quand elle se redresse, pivote ou rapetisse à l'entrée du broyeur. */
export function gripPoint(group: THREE.Group, half: number, tall: number, from: THREE.Vector3 | null, side = 0) {
  group.updateWorldMatrix(true, true);
  const center = group.getWorldPosition(new THREE.Vector3());
  const origin = from ?? center.clone().setY(center.y + 4 * (tall + half));
  const right = new THREE.Vector3(center.z - origin.z, 0, origin.x - center.x).normalize();
  const ray = new THREE.Raycaster();
  const solids: THREE.Mesh[] = [];
  group.traverseVisible((o) => {
    if (o instanceof THREE.Mesh && o.material.visible !== false && ray.layers.test(o.layers)) solids.push(o);
  });
  // Au travers d'une baie vide, essayer les montants, puis le toit depuis le dessus.
  const aim = new THREE.Vector3();
  const hits: THREE.Intersection[] = [];
  for (const [x, y] of [[side, 0.7], [side, 0.48], [0, 0.6], [-0.38, 0.55], [0.38, 0.55], [0, 0.34]]) {
    if (from) aim.copy(center).addScaledVector(right, x * half).y += y * tall;
    else {
      origin.set(center.x + x * half, origin.y, center.z + (y - 0.7) * half);
      aim.copy(origin).y = center.y;
    }
    ray.set(origin, aim.sub(origin).normalize());
    // Herd désactive le test des couches des originaux pour le rendu groupé.
    // Les triangles locaux restent ceux de l'épave et servent toujours à la prise.
    hits.length = 0;
    for (const mesh of solids) mesh.raycast(ray, hits);
    const hit = hits.sort((a, b) => a.distance - b.distance)[0];
    if (hit && hit.point.y > center.y + tall * 0.18) return group.worldToLocal(hit.point);
  }
  if (from) return gripPoint(group, half, tall, null);
  return new THREE.Vector3(0, tall, 0);
}
