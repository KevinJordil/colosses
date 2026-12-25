import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Fighter } from '../arena';
import type { Size } from '../evolution';
import { grit } from '../materials';
import { PIECES, type PieceId } from '../pieces';
import type { Site } from '../sites';
import { heightAt } from '../terrain';

const KEPT = ['position', 'normal', 'color', 'aSurf', 'aEdge'];

/** Le corps d'une machine détruite : sa vraie tôle, calcinée, en une seule pièce. */
function husk(f: Pick<Fighter, 'machine'>) {
  const { machine } = f;
  const { body } = machine;
  machine.root.updateMatrixWorld(true);
  const home = new THREE.Matrix4().makeRotationY(machine.yaw).setPosition(body.position).invert();
  const parts: THREE.BufferGeometry[] = [];
  const skip = new Set<THREE.Object3D>([machine.crew.group, machine.sifter.group, machine.rig.drive.group, ...machine.grabbers.map((g) => g.group)]);
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o)) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.material === grit) {
      const geo = o.geometry as THREE.BufferGeometry;
      if (KEPT.every((k) => geo.hasAttribute(k))) {
        const copy = new THREE.BufferGeometry();
        for (const k of KEPT) copy.setAttribute(k, geo.getAttribute(k).clone());
        copy.applyMatrix4(new THREE.Matrix4().multiplyMatrices(home, o.matrixWorld));
        const color = copy.getAttribute('color');
        // Brûlée : presque noire, avec la rouille qui ressort.
        for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * 0.3 + 0.012, color.getY(i) * 0.24 + 0.006, color.getZ(i) * 0.2 + 0.004);
        parts.push(copy);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(machine.rig.body);
  if (machine.body !== machine.rig.body) visit(machine.body);
  const geo = parts.length ? mergeGeometries(parts) : new THREE.BoxGeometry(2, 2, 2);
  for (const p of parts) p.dispose();
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  // Posée sur le bas de la caisse : un tuyau qui pend s'enfonce, il ne la tient pas en l'air.
  const low = parts.length ? -machine.plan.h / 2 : min.y;
  geo.translate(-(min.x + max.x) / 2, -low, -(min.z + max.z) / 2);
  return { geo, tall: max.y - low };
}

/** La carcasse, que n'importe qui peut avaler avec son grappin. Même nom chez tous, donc un seul l'aura. */
export function wreckOf(f: Pick<Fighter, 'machine' | 'name' | 'color'>, key: string, scrap: number, loot: PieceId | null): Site {
  const { machine } = f;
  const { plan, position, yaw } = machine;
  const { geo, tall } = husk(f);
  const mesh = new THREE.Mesh(geo, grit);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.worn = { material: grit, layers: mesh.layers.mask };
  const body = new THREE.Group();
  body.add(mesh);
  const group = new THREE.Group();
  group.add(body);
  const at = new THREE.Vector3(position.x, heightAt(position.x, position.z), position.z);
  const buried = plan.h * 0.16;
  group.position.copy(at).setY(at.y - buried);
  group.rotation.y = yaw;
  // Elle tombe de la hauteur où elle était ; combat.ts la fait s'affaisser.
  group.userData = { age: 0, body, tall: Math.max(0, machine.body.position.y - plan.h / 2 - at.y) / 0.55 };
  body.position.y = group.userData.tall * 0.55;
  return {
    family: PIECES[loot ?? 'mitrailleuse'].families[0],
    size: plan.size as Size,
    scrap, tall: Math.min(tall, plan.h * 1.5),
    half: Math.max(plan.w, plan.l) * 0.5,
    at, yaw, group, state: 'free', buried, sunk: buried, heart: null, key,
    wreck: { name: f.name, color: f.color, loot },
  };
}

/** Retire une carcasse pour de bon : la partie recommence. */
export function sink(site: Site) {
  site.group.removeFromParent();
  site.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
}
