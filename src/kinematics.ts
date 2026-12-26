import * as THREE from 'three';

/** Le moyeu intérieur suit un rayon plus court. Sa roue braque davantage.
 * Au changement de sens, la direction se recentre progressivement. */
export function steering(speed: number, turn: number, x: number, z: number) {
  const along = speed - turn * x;
  const sign = THREE.MathUtils.clamp(speed / 0.3, -1, 1);
  return sign * THREE.MathUtils.clamp(Math.atan2(turn * z, Math.max(0.3, along * sign)), -0.45, 0.45);
}

const [ax, ay, az] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const basis = new THREE.Matrix4();
/** Place un membre (dessiné vers -Y) entre deux points. `across` : où garder son axe X, pour ce qui file vers l'avant et vrillerait sinon. */
export function aim(object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, across?: THREE.Vector3) {
  object.position.copy(from);
  ay.subVectors(from, to);
  // Aux deux ancrages confondus, garder le dernier repère valide.
  if (ay.lengthSq() < 1e-16) return;
  ay.normalize();
  if (across) ax.crossVectors(ay, az.crossVectors(across, ay));
  else ax.crossVectors(ay, az.set(0, 0, 1));
  if (ax.lengthSq() < 1e-10) {
    // Axe de référence parallèle au membre. Projeter l'ancien X dans
    // le plan normal, puis choisir un axe sûr si lui aussi est parallèle.
    ax.set(1, 0, 0).applyQuaternion(object.quaternion);
    ax.addScaledVector(ay, -ay.dot(ax));
    if (ax.lengthSq() < 1e-10) ax.crossVectors(ay, Math.abs(ay.z) < 0.9 ? az.set(0, 0, 1) : az.set(0, 1, 0));
  }
  ax.normalize();
  az.crossVectors(ax, ay);
  object.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
}

const acrossPin = new THREE.Vector3();
/** Orienter le tuyau avec la goupille, y compris quand la jambe tourne. */
export function aimRam(sleeve: THREE.Object3D, knuckle: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, pin: THREE.Vector3) {
  acrossPin.subVectors(from, to).normalize().cross(pin);
  // Les deux sens de l'axe sont équivalents. Garder le même côté pour
  // le raccord quand la goupille passe dans l'axe du tube.
  if (ax.set(1, 0, 0).applyQuaternion(sleeve.quaternion).dot(acrossPin) < 0) acrossPin.negate();
  aim(sleeve, from, to, acrossPin);
  aim(knuckle, to, from, acrossPin);
}

/** Contour extérieur d'une chenille tendue autour de ses galets. */
export function loopAround(circles: [number, number, number][], count: number) {
  const points: [number, number][] = [];
  for (const [z, y, r] of circles) for (let i = 0; i < 24; i++) points.push([z + Math.cos((i * Math.PI) / 12) * r, y + Math.sin((i * Math.PI) / 12) * r]);
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const hull: [number, number][] = [];
    for (const p of list) {
      while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  const hull = [...half(points), ...half([...points].reverse())];
  const lengths = hull.map((p, i) => Math.hypot(hull[(i + 1) % hull.length][0] - p[0], hull[(i + 1) % hull.length][1] - p[1]));
  const starts = [0];
  for (const length of lengths) starts.push(starts[starts.length - 1] + length);
  const total = starts[lengths.length];
  const pitch = total / count;
  // Une charnière est commune à deux patins. L'orientation suit la corde
  // entre les deux axes, même si l'un vient de quitter un galet.
  function point(distance: number, out: THREE.Vector2) {
    const d = ((distance % total) + total) % total;
    let i = 0, end = lengths.length;
    while (end - i > 1) {
      const mid = (i + end) >> 1;
      if (starts[mid] > d) end = mid;
      else i = mid;
    }
    const [a, b] = [hull[i], hull[(i + 1) % hull.length]];
    const t = (d - starts[i]) / lengths[i];
    out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
  }
  const rear = new THREE.Vector2(), front = new THREE.Vector2(), centre = new THREE.Vector2();
  return {
    pitch,
    at(distance: number, out: THREE.Matrix4) {
      point(distance - pitch / 2, rear);
      point(distance + pitch / 2, front);
      // Conserver le rayon au centre pour ne pas enfoncer la semelle dans la roue.
      point(distance, centre);
      const angle = Math.atan2(front.y - rear.y, front.x - rear.x);
      out.makeRotationX(-angle).setPosition(0, centre.y, centre.x);
    },
  };
}
