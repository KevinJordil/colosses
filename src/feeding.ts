import * as THREE from 'three';
import type { Grabber, Task } from './grabbers';
import { gripPoint } from './grip';
import type { Machine } from './machine';
import { shredded } from './materials';
import { shredWith, type Site, type Sites } from './sites';
import { wrap, type Route, type Spot } from './reach';
import type { Crane } from './shapes/sky';
import { heightAt } from './terrain';

interface Meal {
  site: Site;
  /** Quel bras, quel grappin. */
  hand: number;
  /** Le grappin vole, l'épave s'arrache du sable, elle traîne, elle monte, elle est broyée. */
  phase: 'fly' | 'pull' | 'haul' | 'hoist' | 'lift' | 'grind';
  /** Pêchée par la grue : elle passe par les airs et ne retient rien. */
  crane?: boolean;
  t: number;
  span: number;
  /** Longueur de câble. */
  rope: number;
  /** Position dans le repère du corps. */
  from: THREE.Vector3;
  now: THREE.Vector3;
  /** Échelle finale pour passer dans la gueule. */
  fit: number;
  yaw: number;
  spin: number;
  /** Prise locale sur la tôle, conservée jusqu'au lâcher. */
  pin?: THREE.Vector3;
  /** Où le bras l'amène au sol, autour de son pied. */
  spot?: Spot;
  /** Dans combien de temps il regarde à nouveau s'il y a mieux. */
  look?: number;
  /** Par où il la passe au-dessus de la machine, et d'où elle part. */
  route?: Route & { yaw: number; r: number };
}

export type Verdict = 'ok' | 'far' | 'aside' | 'big' | 'busy';

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Devant une gueule, le moment de la levée où la griffe s'ouvre. */
const FREE = 0.86;

/** Le grappin se lance à la main ; la suite prend son temps, et pèse sur la machine. */
export class Feeding {
  readonly meals: Meal[] = [];
  /** Épaves jetées en l'air par une retombée, en route vers la gueule. Tenu par `Powers`. */
  readonly aloft = new Set<Site>();
  onSwallow: (site: Site) => void = () => {};
  /** Une épave vient d'être accrochée : il faut la réclamer aux autres. */
  onTake: (site: Site) => void = () => {};
  /** Copie d'une machine simulée ailleurs : elle ne prend que ce qu'on lui dit. */
  remote = false;
  /** Le grappin a mordu. */
  onBite: (site: Site) => void = () => {};
  /** L'épave remue le sable ; `force` de 0 à 1. */
  onDrag: (site: Site, force: number) => void = () => {};
  private plane = new THREE.Plane();
  private shred = shredded(this.plane);
  private v = new THREE.Vector3();
  private n = new THREE.Vector3();
  private hung = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private plumb = new THREE.Vector3();
  private hold = new THREE.Vector3();
  private w = new THREE.Vector3();

  private craneGrip(m: Meal, who: Machine, lift: number) {
    const { group, half, tall } = m.site;
    m.pin ??= gripPoint(group, half, tall, null);
    // L'origine est au niveau de la poulie. Les quatre dents dépassent de 0,71.
    who.body.worldToLocal(group.localToWorld(this.hung.copy(m.pin)));
    this.hung.y += (0.64 + lift) * who.plan.u;
    return this.hung;
  }

  constructor(private sites: Sites) {}

  get grinding() {
    return this.meals.some((m) => m.phase === 'grind');
  }

  /** La grue descend son grappin sur ce qui traîne, tout autour, sans qu'on demande rien. */
  private fish(who: Machine) {
    const crane = who.shape<Crane>('grue');
    if (this.remote || !crane || who.busy || who.air || this.meals.some((m) => m.crane)) return;
    const { stats } = who.evolution;
    const range = who.plan.reach * 1.25 * stats.reach + crane.jib * 0.4;
    let best: Site | null = null;
    let least = range;
    for (const s of this.sites.list) {
      if (s.state !== 'free' || s.size > stats.bite || s.heart) continue;
      const d = s.at.distanceTo(who.position) - s.half;
      if (d < least) [best, least] = [s, d];
    }
    if (!best) return;
    best.state = 'caught';
    this.onTake(best);
    this.meals.push({ site: best, hand: -1, crane: true, phase: 'fly', t: 0, span: 1.1, rope: 0, from: new THREE.Vector3(), now: new THREE.Vector3(), fit: this.fit(who, best), yaw: 0, spin: 0 });
  }

  /** Ce que les mâchoires happent en passant. */
  private gobble(who: Machine) {
    if (this.remote || !who.shapes.has('machoires') || who.busy || who.air) return;
    const { plan, position, yaw } = who;
    const { stats } = who.evolution;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    for (const s of this.sites.list) {
      if (s.state !== 'free' || s.size > stats.bite || this.meals.filter((m) => m.phase === 'lift').length > 1) continue;
      const [dx, dz] = [s.at.x - position.x, s.at.z - position.z];
      const [side, ahead] = [dx * cos - dz * sin, dx * sin + dz * cos];
      if (ahead < 0 || ahead > plan.l * 0.5 + 5 * plan.u + s.half * 1.4 || Math.abs(side) > plan.w * 0.75 + s.half) continue;
      s.state = 'caught';
      this.onTake(s);
      const now = who.body.worldToLocal(s.group.position.clone());
      this.meals.push({ site: s, hand: -1, phase: 'lift', t: 0, span: 0.75, rope: 0, from: now, now: now.clone(), fit: this.fit(who, s), yaw: Math.atan2(Math.sin(s.yaw - yaw), Math.cos(s.yaw - yaw)), spin: 0 });
      this.onBite(s);
    }
  }

  /** Une épave passe par l'avant : le tambour doit se lever. */
  get entering() {
    return this.meals.some((m) => m.phase === 'grind' || m.phase === 'lift');
  }

  /** Ce que les câbles retiennent, de 0 à 1. */
  get load() {
    return this.meals.some((m) => m.phase === 'pull') ? 1 : this.meals.some((m) => m.phase === 'haul') ? 0.7 : 0;
  }

  /** La machine a changé de corps : ce qui était en l'air repart de là où c'était. */
  rebase(who: Machine) {
    for (const m of this.meals) {
      m.fit = this.fit(who, m.site);
      m.pin = m.spot = m.route = undefined;
      if (m.phase !== 'lift' && m.phase !== 'grind' && m.phase !== 'hoist') continue;
      m.crane = false;
      m.hand = Math.max(0, m.hand);
      who.body.worldToLocal(m.from.copy(m.site.group.position));
      m.now.copy(m.from);
      m.t = 0;
      m.span = 1.2;
      if (m.phase === 'grind') shredWith(m.site, null);
      m.phase = 'lift';
    }
  }

  private fit(who: Machine, site: Site) {
    const { intake, h } = who.plan;
    const room = intake.mode === 'front' ? Math.min(intake.w / (site.half * 1.9), (h * 0.72) / site.tall) : intake.w / (site.half * 1.9);
    return Math.min(1, Math.max(0.16, room));
  }

  /** Le bras qui s'occupe de cette prise. */
  private arm(who: Machine, m: Meal): Grabber | undefined {
    return m.crane || m.hand < 0 ? undefined : who.grabbers[m.hand];
  }

  /** Cherche au sol, du côté de la prise, une place d'où la lever sans rien toucher ; vrai si elle a changé. */
  private aside(who: Machine, m: Meal, arm: Grabber) {
    const p = who.body.worldToLocal(this.hold.copy(m.site.group.position));
    const before = m.spot;
    m.look = 0.15;
    m.spot = arm.reach.spot(p.x - arm.foot.x, p.y + m.site.tall * 0.8, p.z - arm.foot.z, m.site.half + 0.35 * who.plan.u, before);
    return !before || Math.abs(wrap(before.yaw - m.spot.yaw)) > 0.01;
  }

  /** Tirée tout droit, elle passerait à travers une roue ou une patte : elle en fait le tour. */
  private skirt(who: Machine, m: Meal, arm: Grabber) {
    const { position } = m.site.group;
    const p = who.body.worldToLocal(this.hold.copy(position));
    const [dx, dz] = [p.x - arm.foot.x, p.z - arm.foot.z];
    const r = Math.hypot(dx, dz) || 1e-3;
    const least = arm.reach.clear(Math.atan2(dx, dz), m.site.half * 0.9);
    if (r >= least) return;
    p.x += dx * (least / r - 1);
    p.z += dz * (least / r - 1);
    who.body.localToWorld(p);
    position.x = p.x;
    position.z = p.z;
  }

  /** Point vers lequel tire le câble, au sol. */
  private hitch(who: Machine, m: Meal, out: THREE.Vector3) {
    const { plan, yaw, position } = who;
    const { site } = m;
    const arm = this.arm(who, m);
    if (arm && m.spot) return who.body.localToWorld(out.set(arm.foot.x + Math.sin(m.spot.yaw) * m.spot.r, -plan.mount.ride, arm.foot.z + Math.cos(m.spot.yaw) * m.spot.r));
    const ahead = plan.intake.mode === 'front' ? plan.l * 0.5 + 1.6 * plan.u + site.half : 0;
    return out.set(position.x + Math.sin(yaw) * ahead, 0, position.z + Math.cos(yaw) * ahead);
  }

  /** Peut-on lancer sur cette épave, là, maintenant ? */
  judge(who: Machine, site: Site): Verdict {
    const { stats, pieces } = who.evolution;
    const burning = who.sprinting && pieces.has('cracheur');
    if (!site.wreck && site.size > stats.bite + (burning ? 1 : 0)) return 'big';
    const [dx, dz] = [site.at.x - who.position.x, site.at.z - who.position.z];
    if (Math.hypot(dx, dz) - site.half > who.plan.reach * stats.reach) return 'far';
    // Le bulldozer n'a que sa gueule : il doit faire face.
    if (who.plan.intake.mode === 'front' && Math.cos(Math.atan2(dx, dz) - who.yaw) < 0.35) return 'aside';
    if (who.busy || who.air || this.meals.filter((m) => m.hand >= 0).length >= (burning ? 6 : stats.meals)) return 'busy';
    return 'ok';
  }

  launch(who: Machine, site: Site): Verdict {
    if (site.state !== 'free') return 'busy';
    const verdict = this.judge(who, site);
    if (verdict !== 'ok') return verdict;
    const hands = Math.max(1, who.grabbers.length);
    const hand = Array.from({ length: hands }, (_, i) => i).find((i) => !this.meals.some((m) => m.hand === i && m.phase !== 'grind')) ?? this.meals.length % hands;
    this.reel(who, site, hand);
    this.onTake(site);
    return 'ok';
  }

  /** Une machine vaincue est déjà gagnée : elle vient, de si loin que ce soit et quoi qu'on mange déjà. */
  claim(who: Machine, site: Site) {
    if (site.state !== 'free') return;
    this.reel(who, site, this.meals.length % Math.max(1, who.grabbers.length));
    this.onTake(site);
  }

  /** Vrai si le bras est encore occupé par une autre prise. */
  private queued(who: Machine, m: Meal) {
    if (m.crane || m.hand < 0 || (who.sprinting && who.evolution.pieces.has('cracheur'))) return false;
    for (const o of this.meals) {
      if (o === m) return false;
      if (o.hand === m.hand && !o.crane && o.phase !== 'grind') return true;
    }
    return false;
  }

  /** Le câble part, sans rien vérifier. */
  reel(who: Machine, site: Site, hand = 0) {
    site.state = 'caught';
    const d = site.group.position.distanceTo(who.body.position);
    const p = who.body.worldToLocal(this.v.copy(site.group.position));
    const arm = who.grabbers[hand];
    // Le bras se tourne, puis la griffe part : la moitié du temps chacun.
    const span = arm ? THREE.MathUtils.clamp(2 * arm.swing(Math.atan2(p.x - arm.foot.x, p.z - arm.foot.z)), 0.7, 1.6) : THREE.MathUtils.clamp(d / 30, 0.35, 1.3);
    this.meals.push({ site, hand, phase: 'fly', t: 0, span, rope: d, from: new THREE.Vector3(), now: new THREE.Vector3(), fit: this.fit(who, site), yaw: 0, spin: 0 });
  }

  /** Tout ce qu'elle tient, au bout d'un câble ou en l'air. */
  get held(): Site[] {
    return [...this.meals.map((m) => m.site), ...this.aloft];
  }

  /** Quelqu'un d'autre l'avait eue avant : on lâche. */
  forfeit(site: Site) {
    const i = this.meals.findIndex((m) => m.site === site);
    if (i < 0) return;
    this.meals.splice(i, 1);
    shredWith(site, null);
    site.group.scale.setScalar(1);
  }

  update(dt: number, who: Machine) {
    const { stats, pieces } = who.evolution;
    const { plan, body } = who;
    // Le cracheur de feu, lui, avale tout ce qu'il frôle.
    this.fish(who);
    this.gobble(who);
    const eager = who.shapes.has('machoires') ? 2.2 : 1;
    const crane = who.shape<Crane>('grue');
    if (crane) crane.load = null;
    if (!this.remote && who.sprinting && pieces.has('cracheur')) for (const s of this.sites.list) if (s.state === 'free') this.launch(who, s);

    const { intake, u } = plan;
    const front = intake.mode === 'front';
    const [ix, iy, iz] = intake.at;
    // La lame de coupe : devant pour la gueule, à plat pour la trémie.
    this.n.set(0, front ? 0 : 1, front ? 1 : 0).transformDirection(body.matrixWorld);
    this.plane.setFromNormalAndCoplanarPoint(this.n, this.v.set(ix, iy, iz).applyMatrix4(body.matrixWorld));

    for (let i = this.meals.length - 1; i >= 0; i--) {
      const m = this.meals[i];
      const { site } = m;
      const { group } = site;
      // Une grosse prise pour ta taille prend plus de temps.
      const heavy = [0.6, 0.8, 1.25, 2][THREE.MathUtils.clamp(site.size - who.evolution.size + 1, 0, 3)];
      if (m.phase === 'fly' && this.queued(who, m)) continue;
      m.t = Math.min(1, m.t + dt / m.span);
      const next = (phase: Meal['phase'], span: number) => {
        m.phase = phase;
        m.span = span;
        m.t = 0;
      };

      if (m.crane && crane && (m.phase === 'fly' || m.phase === 'hoist')) {
        if (m.phase === 'fly') {
          // Le grappin descend dessus ; l'épave ne bouge pas encore.
          body.worldToLocal(m.now.copy(group.position));
          crane.load = this.craneGrip(m, who, (1 - smooth(m.t)) * 6);
          if (m.t < 1) continue;
          m.from.copy(m.now);
          m.yaw = Math.atan2(Math.sin(site.yaw - who.yaw), Math.cos(site.yaw - who.yaw));
          next('hoist', 2.7 * Math.sqrt(heavy));
          this.sites.loosen(site);
          this.onBite(site);
        }
        const { foot } = crane;
        const polar = (p: THREE.Vector3): [number, number] => [Math.atan2(p.x - foot.x, p.z - foot.z), Math.hypot(p.x - foot.x, p.z - foot.z)];
        const goal = front ? this.v.set(ix, iy - plan.h * 0.3, iz + site.half * m.fit * 1.05 + 1.2 * u) : this.v.set(ix, iy + 0.25 * u, iz);
        const [a0, r0] = polar(m.from);
        const [a1, r1] = polar(goal);
        // D'abord droit vers le haut, puis la tour tourne, puis ça descend dans la gueule.
        const [up, round, down] = [smooth(Math.min(1, m.t / 0.4)), smooth(THREE.MathUtils.clamp((m.t - 0.16) / 0.62, 0, 1)), smooth(THREE.MathUtils.clamp((m.t - 0.74) / 0.26, 0, 1))];
        const a = a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * round;
        const r = THREE.MathUtils.lerp(r0, r1, round);
        const high = Math.max(plan.h * 0.5 + 1.4 * u, goal.y + 1.5 * u) + site.tall * m.fit * 0.3;
        m.now.set(foot.x + Math.sin(a) * r, THREE.MathUtils.lerp(THREE.MathUtils.lerp(m.from.y, high, up), goal.y, down), foot.z + Math.cos(a) * r);
        group.position.copy(m.now).applyMatrix4(body.matrixWorld);
        group.scale.setScalar(THREE.MathUtils.lerp(1, m.fit, round));
        this.q.setFromAxisAngle(this.up, m.yaw + Math.sin(who.time * 1.4) * 0.3).premultiply(body.quaternion);
        group.quaternion.slerp(this.q, Math.min(1, dt * 4));
        crane.load = this.craneGrip(m, who, 0);
        if (m.t < 0.3) this.onDrag(site, 1 - m.t * 3);
        if (m.t >= 1) {
          m.spin = 0;
          next('grind', (2.4 * heavy) / stats.digest);
          shredWith(site, this.shred);
        }
        continue;
      }
      if (m.crane && !crane && (m.phase === 'fly' || m.phase === 'hoist')) {
        // La grue n'est plus là : on lâche tout.
        this.meals.splice(i, 1);
        site.state = 'free';
        continue;
      }

      if (m.phase === 'fly' || m.phase === 'pull' || m.phase === 'haul') {
        const p = group.position;
        const arm = this.arm(who, m);
        // La place change de côté quand la machine tourne : le câble se rend, la prise ne saute pas.
        m.look = (m.look ?? 0) - dt;
        const moved = arm && (m.phase === 'fly' ? !m.spot : m.look <= 0) && this.aside(who, m, arm);
        if (m.phase === 'fly') {
          if (m.t >= 1) {
            next('pull', 1.3 * heavy);
            this.sites.loosen(site);
            this.onBite(site);
          }
        } else {
          const goal = this.hitch(who, m, this.v);
          let [dx, dz] = [p.x - goal.x, p.z - goal.z];
          let d = Math.hypot(dx, dz) || 1e-3;
          if (m.phase === 'pull') {
            // Le câble se tend, l'épave s'arrache peu à peu.
            m.rope = Math.max(d, 1);
            site.sunk = site.buried * (1 - smooth(m.t));
            group.rotateY(Math.sin(who.time * 31) * dt * 0.24);
            this.onDrag(site, 1);
            if (m.t >= 1) next('haul', 1);
          } else {
            // Le bras l'amène plus loin sur le côté qu'avant : le treuil tourne plus vite, le temps reste le même.
            const reel = (((arm ? 3.3 : 2.3) + (arm ? 2.2 : 1.5) * u) * stats.reel) / Math.sqrt(heavy);
            if (moved) m.rope = Math.max(m.rope, d);
            m.rope = Math.min(m.rope, d) - reel * dt;
            if (m.rope < d) {
              const k = Math.max(0, m.rope) / d;
              [dx, dz, d] = [dx * k, dz * k, d * k];
              p.x = goal.x + dx;
              p.z = goal.z + dz;
              if (arm) this.skirt(who, m, arm);
            }
            this.onDrag(site, 0.45);
            const close = arm ? 0.45 * u : front ? 0.8 * u : Math.max(plan.w, plan.l * 0.5) * 0.6 + site.half + 1.2 * u;
            if (d < close) {
              next('lift', (arm ? 2 : front ? 0.9 : 1.5) * Math.sqrt(heavy));
              body.worldToLocal(m.from.copy(p));
              const off = site.yaw - who.yaw;
              m.yaw = Math.atan2(Math.sin(off), Math.cos(off));
              m.now.copy(m.from);
              continue;
            }
          }
          p.y = heightAt(p.x, p.z) - site.half * 0.08 - site.sunk;
          site.at.set(p.x, heightAt(p.x, p.z), p.z);
        }
        body.worldToLocal(m.now.copy(p));
        continue;
      }

      if (m.phase === 'lift') {
        const t = smooth(m.t);
        const arm = this.arm(who, m);
        if (arm) this.carry(who, m, arm);
        else if (front) {
          m.now.set(THREE.MathUtils.lerp(m.from.x, ix, Math.min(1, t * 1.3)), 0, THREE.MathUtils.lerp(m.from.z, iz + site.half * m.fit * 1.05, t));
          // Hissée tout de suite : elle passe par-dessus le tambour, qui s'enfonce.
          m.now.y = THREE.MathUtils.lerp(m.from.y, iy - plan.h * 0.3, 1 - (1 - t) ** 3) + Math.sin(Math.PI * t) * 0.75 * u;
        } else {
          // Décoller avant de traverser le flanc, descendre seulement au-dessus de la trémie.
          const high = Math.max(m.from.y, iy + 0.25 * u, plan.h * 0.5) + site.half * 0.55 + 1.3 * u;
          m.now.lerpVectors(m.from, this.v.set(ix, iy + 0.25 * u, iz), THREE.MathUtils.smoothstep(m.t, 0.26, 0.83));
          m.now.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(m.from.y, high, THREE.MathUtils.smoothstep(m.t, 0, 0.46)), iy + 0.25 * u, THREE.MathUtils.smoothstep(m.t, 0.7, 1));
          m.spin = 0.22 * Math.sin(t * Math.PI * 2) * (1 - t);
        }
        if (m.t >= 1) {
          next('grind', (2.4 * heavy) / stats.digest / eager);
          shredWith(site, this.shred);
        }
      } else if (front) m.now.set(ix, iy - plan.h * 0.3, iz + site.half * m.fit * (1.05 - m.t * 2.15) + (m.crane || m.route ? 1.2 * u * (1 - m.t) : 0));
      else m.now.set(ix, iy + 0.25 * u - m.t * (site.tall * m.fit * 1.25 + 0.3 * u), iz);

      const shudder = m.phase === 'grind' ? Math.sin(who.time * 40) * 0.026 : 0;
      group.position.copy(m.now).applyMatrix4(body.matrixWorld);
      group.scale.setScalar(THREE.MathUtils.lerp(1, m.fit, m.phase === 'lift' ? (m.route ? THREE.MathUtils.smoothstep(m.t, 0.34, 0.8) : smooth(m.t)) : 1));
      m.yaw *= Math.exp(-3 * dt);
      this.q.setFromAxisAngle(this.up, m.yaw + m.spin + shudder).premultiply(body.quaternion);
      group.quaternion.slerp(this.q, 1 - Math.exp(-dt * (m.phase === 'lift' ? 6 : 18)));
      if (m.phase === 'grind' && m.t >= 1) {
        this.meals.splice(i, 1);
        this.sites.swallow(site);
        this.onSwallow(site);
      }
    }
    crane?.clasp();
    this.plumb.set(0, 1, 0).applyQuaternion(this.q.copy(body.quaternion).invert());
    who.grabbers.forEach((g, i) => {
      const m = this.meals.find((o) => o.hand === i && !o.crane && o.phase !== 'grind' && o.phase !== 'hoist' && !(o.phase === 'lift' && front && o.t > FREE));
      if (!m) return g.update(dt, null, this.plumb, who.time);
      const { group, half, tall } = m.site;
      m.pin ??= gripPoint(group, half, tall, null);
      if (!m.spot) this.aside(who, m, g);
      const pin = body.worldToLocal(group.localToWorld(this.v.copy(m.pin)));
      const phase: Task['phase'] = m.phase === 'fly' ? 'fly' : m.phase === 'lift' ? 'lift' : 'drag';
      g.update(dt, { pin, phase, t: m.t, spot: m.spot! }, this.plumb, who.time);
    });
  }

  /** Levée tout droit à côté de la machine, passée par-dessus, puis posée dans la bouche. */
  private carry(who: Machine, m: Meal, arm: Grabber) {
    const { plan } = who;
    const { intake: { at: [ix, iy, iz], w, mode }, u } = plan;
    const { half, tall } = m.site;
    const { reach, foot } = arm;
    // Les mâchoires s'ouvrent haut : on pose devant elles, pas dessous.
    const ledge = who.shapes.has('machoires') ? Math.max(0, plan.l * 0.5 + 1.6 * u - iz) : 0;
    const lip = ledge ? 1.6 * u : 0;
    const goal = mode === 'front' ? this.hold.set(ix, iy - plan.h * 0.3, iz + half * m.fit * 1.05 + 1.2 * u) : this.hold.set(ix, iy + 0.25 * u, iz);
    const polar = (p: THREE.Vector3) => ({ yaw: Math.atan2(p.x - foot.x, p.z - foot.z), r: Math.hypot(p.x - foot.x, p.z - foot.z) });
    const to = polar(this.w.copy(goal).setZ(goal.z + ledge));
    if (!m.route) {
      const from = polar(m.from);
      const high = m.pin?.y ?? tall;
      m.route = { ...from, ...reach.route(from, to, half, m.fit, high + arm.hang, { x: goal.x, y: goal.y + 0.7 * u, z: goal.z, r: Math.max(w * 0.6, half * m.fit) }) };
    }
    const { route, t } = m;
    const ease = THREE.MathUtils.smoothstep;
    // On ne tourne qu'une fois assez haut, on ne descend qu'une fois au-dessus.
    const last = mode === 'front' ? FREE : 1;
    const round = ease(t, 0.3 * last, 0.82 * last);
    const yaw = route.yaw + route.sweep * round;
    const r = THREE.MathUtils.lerp(route.r, to.r, round);
    const over = Math.max(route.over, m.from.y, goal.y);
    // Devant une gueule, la griffe lâche au bord : la prise finit seule, tirée par le broyeur.
    if (mode === 'front' && t > FREE) {
      const k = (t - FREE) / (1 - FREE);
      m.now.set(goal.x, goal.y + lip * (1 - k), goal.z + ledge * (1 - k * k * (3 - 2 * k)));
      return;
    }
    m.now.set(foot.x + Math.sin(yaw) * r, THREE.MathUtils.lerp(THREE.MathUtils.lerp(m.from.y, over, ease(t, 0, 0.4 * last)), goal.y + lip, ease(t, 0.76 * last, last)), foot.z + Math.cos(yaw) * r);
    m.spin = 0.16 * Math.sin(t * Math.PI * 2) * (1 - t);
  }
}
