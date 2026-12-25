import * as THREE from 'three';
import { decals, glow, grit, OVERLAY, shredded } from './materials';
import { Batch, IRON } from './parts';
import { seeded } from './random';

/**
 * Prépare les matières pendant le chargement. Sinon, la carte graphique les découvre la première fois qu'elles sont à l'écran,
 * et l'image se fige : au premier obus, au premier mur marqué, à la première épave broyée.
 */

/** Un échantillon de chaque matière qui n'est pas encore dans le décor. */
function swatches() {
  const group = new THREE.Group();
  const b = new Batch(seeded(1));
  b.box(0.01, 0.01, 0.01, IRON, [0, 0, 0]);
  b.light(0.01, 0.01, 0.01, '#ffffff', 1, [0, 0, 0]);
  b.decal('stripes', 0.01, 0.01, [0, 0, 0]);
  const pieces = b.build();
  const [solid, light] = pieces.children as THREE.Mesh[];
  const add = (mesh: THREE.Mesh, layer = 0, shadow = false) => {
    mesh.layers.set(layer);
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  group.add(pieces);
  add(new THREE.Mesh(solid.geometry, shredded(new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e4))), 0, true);
  add(new THREE.InstancedMesh(solid.geometry, grit, 1), 0, true);
  add(new THREE.InstancedMesh(light.geometry, glow, 1));
  add(new THREE.Mesh(pieces.children[2] instanceof THREE.Mesh ? pieces.children[2].geometry : light.geometry, decals), OVERLAY);
  const flat = { transparent: true, depthWrite: false };
  for (const material of [
    new THREE.MeshBasicMaterial({ ...flat, side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial(),
    new THREE.MeshBasicMaterial({ ...flat, vertexColors: true, side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ ...flat, vertexColors: true, depthTest: false, side: THREE.DoubleSide }),
  ]) add(new THREE.Mesh(light.geometry, material), OVERLAY);
  add(new THREE.InstancedMesh(light.geometry, new THREE.MeshBasicMaterial(flat), 1), OVERLAY);
  return group;
}

/** `paint` : dessine une image comme en jeu. */
export function warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget, at: THREE.Vector3, paint: () => void) {
  const extra = swatches();
  // Sous le sable, aux pieds de la machine.
  extra.position.copy(at).y -= 6;
  scene.add(extra);
  extra.updateMatrixWorld(true);
  // Toutes partent ensemble : le pilote les prépare en parallèle.
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(before);
  paint();
  extra.removeFromParent();
  // Les bâtiments, les troupes et le sable des tamis jettent leurs matières à chaque partie : sans ceci, il faudrait tout refaire à la suivante.
  for (const program of renderer.info.programs ?? []) (program as unknown as { usedTimes: number }).usedTimes++;
  // On ne libère que les formes : jeter une matière jetterait aussi ce qu'on vient de préparer.
  extra.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
}
