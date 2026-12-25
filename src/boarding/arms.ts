import * as THREE from 'three';
import { BRASS, CHROME, RUBBER } from '../machinery';
import { Batch, IRON, metal, placed, RUSTY, type Mat } from '../parts';
import { seeded } from '../random';
import { CASTING, STEEL } from '../relics';

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build();
};
const LEATHER: Mat = { c: '#5a3a20', m: 0, r: 0 };
const GLOVE: Mat = { c: '#241c16', m: 0, r: 0 };
const WOOD: Mat = { c: '#573820', m: 0, r: 0 };

/** Dessinés grands, posés tout près de l'œil : la même image, sans jamais traverser un mur. */
const SMALL = 0.5;

/** Une manche de cuir et un gant qui serre quelque chose, la main à l'origine, le bras vers l'arrière. */
function sleeve(b: Batch, team: string, side: number) {
  b.beam([0, -0.03, -0.06], [side * 0.1, -0.2, -0.5], 0.1, LEATHER, true);
  b.cyl(0.074, 0.066, 0.05, BRASS, [side * 0.012, -0.05, -0.1], [1.25, 0, 0], 12);
  b.cyl(0.085, 0.078, 0.07, metal(team, 0.5), [side * 0.045, -0.07, -0.2], [1.25, 0, 0], 12);
  b.box(0.1, 0.085, 0.12, GLOVE, [0, 0, 0]);
  // Quatre doigts fermés dessus.
  for (let i = 0; i < 4; i++) b.box(0.03, 0.05, 0.05, GLOVE, [-side * 0.045, 0.035, -0.045 + i * 0.03], [0, 0, side * 0.4]);
}

/** Ce que je tiens : à droite le pistolet, à gauche la grosse clé. Dessinés dans l'axe +Z, à un mètre de l'œil. */
export class Arms {
  readonly group = new THREE.Group();
  private pistol: THREE.Group;
  private wrench = new THREE.Group();
  private tool: THREE.Group;
  private boot: THREE.Group;
  private nose = new THREE.Object3D();
  /** Secondes depuis le dernier tir, coup de clé, coup de pied, début de recharge. */
  shot = 9;
  swing = 9;
  kick = 9;
  load = 9;
  private sway = new THREE.Vector2();

  constructor(team: string) {
    this.pistol = build(401, (b) => {
      sleeve(b, team, 1);
      // Un bout de tuyau, une crosse de bois, un ressort de soupape.
      b.box(0.06, 0.16, 0.08, WOOD, [0, -0.02, 0], [0.35, 0, 0]);
      b.cyl(0.042, 0.042, 0.46, IRON, [0, 0.1, 0.24], 'z', 12);
      b.cyl(0.052, 0.052, 0.05, BRASS, [0, 0.1, 0.45], 'z', 12);
      b.cyl(0.052, 0.052, 0.05, BRASS, [0, 0.1, 0.2], 'z', 12);
      b.box(0.075, 0.1, 0.18, CASTING, [0, 0.09, 0.05]);
      b.beam([0, 0.14, -0.03], [0, 0.2, -0.1], 0.026, STEEL);
      b.tube([[0.05, 0.08, 0.02], [0.1, 0.12, 0.1], [0.05, 0.12, 0.22]], [0.011], BRASS, 10, 6);
      b.box(0.01, 0.025, 0.02, BRASS, [0, 0.155, 0.44]);
    });
    this.nose.position.set(0, 0.1, 0.5);
    this.pistol.add(this.nose);
    const arm = build(404, (b) => sleeve(b, team, -1));
    this.tool = build(402, (b) => {
      // La clé du bord : un manche entouré de chiffon, une mâchoire ébréchée.
      b.at(placed([0, 0.02, 0], [-1.05, 0, 0]), () => {
        b.box(0.05, 0.03, 0.7, RUSTY, [0, 0, 0.26]);
        for (let i = 0; i < 4; i++) b.cyl(0.036, 0.036, 0.04, i % 2 ? RUBBER : LEATHER, [0, 0, -0.06 + i * 0.04], 'z', 8);
        b.box(0.17, 0.05, 0.1, STEEL, [0, 0, 0.64]);
        b.box(0.05, 0.05, 0.15, STEEL, [0.065, 0, 0.74]);
        b.box(0.05, 0.05, 0.12, CHROME, [-0.065, 0, 0.73]);
        b.cyl(0.03, 0.03, 0.06, BRASS, [0, 0, 0.62], 'y', 8);
      });
    });
    this.wrench.add(arm, this.tool);
    this.boot = build(403, (b) => {
      b.beam([0, -0.5, -0.5], [0, -0.1, 0.1], 0.17, LEATHER, true);
      b.box(0.17, 0.14, 0.34, GLOVE, [0, -0.02, 0.24], [-0.9, 0, 0]);
      b.box(0.18, 0.05, 0.36, CASTING, [0, 0.03, 0.31], [-0.9, 0, 0]);
      for (let i = 0; i < 3; i++) b.box(0.19, 0.02, 0.03, BRASS, [0, 0.0 + i * 0.05, 0.2 + i * 0.03], [-0.9, 0, 0]);
    });
    this.group.add(this.pistol, this.wrench, this.boot);
    // Posés devant l'œil : ils ne font d'ombre à personne, et rien ne passe devant.
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = false;
      o.frustumCulled = false;
    });
    this.group.scale.setScalar(SMALL);
    this.group.visible = false;
  }

  muzzle(out: THREE.Vector3) {
    return this.nose.getWorldPosition(out);
  }

  /** `stride` fait balancer les bras avec les pas ; `turn` les fait traîner derrière le regard. */
  update(dt: number, camera: THREE.Camera, stride: number, moving: number, turn: { x: number; y: number }) {
    this.shot += dt;
    this.swing += dt;
    this.kick += dt;
    this.load += dt;
    const { sway } = this;
    sway.x += (THREE.MathUtils.clamp(turn.x, -0.06, 0.06) - sway.x) * Math.min(1, dt * 9);
    sway.y += (THREE.MathUtils.clamp(turn.y, -0.05, 0.05) - sway.y) * Math.min(1, dt * 9);
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    // La caméra regarde vers -Z ; ce qu'on tient est dessiné vers +Z.
    this.group.rotateY(Math.PI);
    const bob = Math.sin(stride) * 0.012 * moving;
    const lift = Math.abs(Math.cos(stride)) * 0.012 * moving;
    const back = Math.exp(-this.shot * 9);
    // Il baisse le canon, glisse trois cartouches, et remonte.
    const down = this.load < 2.1 ? Math.min(1, this.load / 0.25, (2.1 - this.load) / 0.3) : 0;
    this.pistol.position.set(-0.27 + bob + sway.x, -0.27 + lift - down * 0.16 + sway.y, 0.5 - back * 0.13);
    this.pistol.rotation.set(-back * 0.5 + down * 0.75, 0.07, down * -0.5);
    // La clé part de l'épaule, traverse l'image, et revient.
    const s = this.swing / 0.52;
    const hit = s < 1 ? (s < 0.3 ? -s / 0.3 * 0.5 : s < 0.55 ? -0.5 + ((s - 0.3) / 0.25) * 1.9 : 1.4 * (1 - (s - 0.55) / 0.45)) : 0;
    // Le bras avance à peine : c'est le poignet qui abat la clé.
    const out = Math.max(0, hit);
    this.wrench.position.set(0.36 + bob - out * 0.1 + sway.x, -0.33 - lift + out * 0.05 + sway.y, 0.5 + out * 0.16);
    this.wrench.rotation.set(0, -0.12 - out * 0.2, 0);
    this.tool.rotation.set(0.12 + hit * 0.62, -out * 0.3, -0.18 + out * 0.42);
    const k = this.kick / 0.42;
    this.boot.visible = k < 1;
    if (k < 1) this.boot.position.set(-0.05, -0.62 + Math.sin(k * Math.PI) * 0.34, 0.25 + Math.sin(k * Math.PI) * 0.5);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}
