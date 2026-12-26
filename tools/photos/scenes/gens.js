(() => {
  const { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt, KITS, assault } = window.studio;
  // --- Agent « gens » : des portraits en pose, sans jouer la partie, et des gestes à la première personne
  const ACT = { idle: 0, walk: 1, climb: 2, shoot: 3, swing: 4, hurl: 5, hit: 6, smash: 7, loot: 8, fix: 9, down: 10, dead: 11, hang: 12, leap: 13, tumble: 14, roll: 15, run: 16, cheer: 19 };
  /**
   * Des gens debout dans le sable. Chacun : [métier, geste, instant du geste, x, z, cap, plus]. `plus.pace` : il marche, en tailles par seconde.
   * Rend le milieu du groupe. `turn` : d'où l'œil les regarde, par rapport au soleil.
   */
  const pose = (list, { tall = 1.8, long = 1.6, turn = 0.7, mode = 3 } = {}) => {
    party(['roues', 'pattes']); run(0.5);
    const { units, arena } = J;
    const f = arena.me, foe = arena.fighters[1];
    J.units.hire?.(f, 'mecano');
    const p = f.machine.position;
    const mid = V(p.x + 34, p.z + 30);
    const Person = units.all[0]?.constructor ?? window.studio.Person;
    window.studio.Person = Person;
    units.all.length = 0;
    J.scene.getObjectByName('gaillards')?.removeFromParent();
    const face = sunAt() + turn;
    const [s, c] = [Math.sin(face), Math.cos(face)];
    const crowd = list.map(([kind, act, beat, x, z, yaw, more = {}], i) => {
      const u = new Person(900 + i, kind, more.foe ? foe : f, 100, 100, 1, tall);
      u.mode = more.mode ?? mode;
      u.act = ACT[act];
      u.load = more.load ?? 0;
      const goal = { x: mid.x + c * x + s * z, z: mid.z - s * x + c * z };
      return { u, act, beat, pace: more.pace ?? 0, yaw: face + yaw, goal, up: more.up ?? 0, host: more.host ?? -1 };
    });
    let t = units.time;
    const steps = Math.round(long * 60);
    for (let k = 0; k <= steps; k++) {
      const left = (steps - k) / 60;
      t += 1 / 60;
      for (const o of crowd) {
        const { u } = o;
        const back = left * o.pace * tall;
        const [x, z] = [o.goal.x - Math.sin(o.yaw) * back, o.goal.z - Math.cos(o.yaw) * back];
        u.at.x = x; u.at.z = z; u.at.y = J.heightAt(x, z) + o.up; u.at.host = o.host;
        u.p.set(x, u.at.y, z);
        u.yaw = u.face = o.yaw;
        u.beat = Math.max(0, o.beat - left);
        u.stride = (steps - k) * -o.pace * 6.5 / 60;
        if (!units.all.includes(u)) units.all.push(u);
      }
      units.look.update(1 / 60, t);
    }
    units.time = t;
    return { mid, face, crowd };
  };
  const shot = (list, away, up, fov, lookUp, o = {}) => () => {
    const { mid, face } = pose(list, o);
    J.camera.position.set(mid.x + Math.sin(face) * away, mid.y, mid.z + Math.cos(face) * away);
    eye(mid.clone().setY(mid.y + (lookUp ?? 1)), away, face + (o.side ?? 0), up, fov);
    // Les habits fins ne sortent que si l'œil est déjà à sa place.
    J.units.look.update(1 / 600, J.units.time);
  };
  const FIVE = ['tireur', 'abordeur', 'pillard', 'mecano', 'capitaine'];
  scenes.gens_rang = shot(FIVE.map((k, i) => [k, 'idle', 1, (i - 2) * 1.35, 0, 0.25 - i * 0.12, { load: 20 }]), 7.2, 0.35, 34, 0.95);
  scenes.gens_dos = shot(FIVE.map((k, i) => [k, 'idle', 1, (i - 2) * 1.35, 0, Math.PI + 0.3, { load: 60 }]), 7.2, 0.5, 34, 0.95);
  for (const k of FIVE) {
    scenes[`gens_${k}`] = shot([[k, 'idle', 1, 0, 0, 0.35, { load: 25 }]], 3.1, 0.25, 36, 1.0);
    scenes[`buste_${k}`] = shot([[k, 'idle', 1, 0, 0, 0.45, { load: 25 }]], 1.7, 0.1, 30, 1.5);
  }
  /** Au travail, au combat, à terre. */
  scenes.gens_action = shot([['tireur', 'shoot', 0.4, -3.2, 0, 1.2], ['abordeur', 'hit', 0.12, -1.4, 0.2, 0.9], ['pillard', 'loot', 1, 0.1, 0.4, 0.5, { load: 40 }], ['mecano', 'fix', 1, 1.6, 0.4, -0.5], ['capitaine', 'shoot', 0.4, 3.1, 0, -0.9]], 7.6, 0.9, 36, 0.8);
  scenes.gens_marche = shot([['tireur', 'walk', 1, -2.9, 0, 0.9, { pace: 0.9 }], ['abordeur', 'run', 1, -1.2, 0, 0.9, { pace: 2.2 }], ['pillard', 'run', 1, 0.5, 0.2, 0.9, { pace: 2.1, load: 60 }], ['mecano', 'walk', 1, 1.8, 0, 0.9, { pace: 0.8 }], ['capitaine', 'run', 1, 3.2, 0, 0.9, { pace: 2.4 }]], 7.6, 0.7, 36, 0.85);
  scenes.gens_chute = shot([['tireur', 'down', 0.4, -3.2, 0, 1.4], ['abordeur', 'smash', 0.25, -1.5, 0, 0.9], ['pillard', 'dead', 1.2, 0.2, 0.3, 1.1], ['mecano', 'smash', 0.05, 1.7, 0, -0.6], ['capitaine', 'leap', 0.4, 3.1, 0, -1, { mode: 1, up: 0.5 }]], 7.6, 1.1, 36, 0.8);
  /** Les quatre gaillards du bord, sur le sable, tels qu'on les voit sur les machines. */
  scenes.gens_bord = () => {
    const { mid, face } = pose([]);
    const man = J.player.crew.men[0], Cast = man.cast.constructor, Figure = man.figure.constructor;
    const group = Object.assign(new THREE.Group(), { name: 'gaillards' });
    J.scene.add(group);
    const tools = ['marteau', 'chalumeau', 'burette', 'pelle'];
    let tris = [];
    for (const [row, back] of [[0, 0], [1, Math.PI]]) for (let i = 0; i < 4; i++) {
      const cast = new Cast(i, [tools[i]], J.arena.me.color), f = Figure.of(1.8);
      cast.group.visible = true;
      f.tool = tools[i]; f.held = 1;
      const [x, z] = [(i - 1.5) * 1.15 + row * 0.5, -row * 1.5];
      const p = V(mid.x + Math.cos(face) * x + Math.sin(face) * z, mid.z - Math.sin(face) * x + Math.cos(face) * z);
      p.y = J.heightAt(p.x, p.z);
      f.place = (foot, q) => { q.y = J.heightAt(q.x, q.z); return true; };
      f.put(p, face + back + 0.3 - i * 0.2);
      for (let k = 0; k < 60; k++) f.update(1 / 60);
      cast.draw(f); group.add(cast.group);
      if (!row) tris.push(Math.round(cast.meshes.reduce((s, m) => s + m.geometry.attributes.position.count / 3, 0)));
    }
    eye(mid.clone().setY(mid.y + 0.95), 6.2, face, 0.35, 34);
    return 'triangles ' + tris.join(' ');
  };
  /** Le même équipage chez lui : on se met à quelques pas d'un homme sorti. */
  scenes.gens_machine = async () => {
    party(['chenilles', 'roues']); run(1);
    const f = J.arena.me;
    dress(f, KITS.chenilles2); run(5);
    const { crew } = f.machine;
    // Le relevé du pont prend du vrai temps : on le fait d'un trait.
    for (const _ of crew.footing.survey());
    crew.settle(); run(24);
    crew.group.updateMatrixWorld(true);
    const out = crew.men.filter((m) => m.out && m.below <= 0).map((m) => crew.group.localToWorld(m.figure.pos.clone()));
    if (!out.length) return 'PERSONNE DEHORS';
    // L'homme le mieux dégagé, vu du côté où rien ne le cache.
    const ray = new THREE.Raycaster(), solid = [];
    f.machine.root.updateMatrixWorld(true);
    f.machine.root.traverseVisible((o) => { if (o.isMesh && !crew.group.getObjectById(o.id)) solid.push(o); });
    const distances = () => {
      const hits = [];
      for (const o of solid) o.raycast(ray, hits);
      return hits.map(h => h.distance);
    };
    let best = null;
    for (const p of out) for (let i = 0; i < 16; i++) for (const up of [1.2, 3, 5]) {
      const from = new THREE.Vector3(p.x, p.y + 0.8, p.z), to = new THREE.Vector3(p.x + Math.sin(i * 0.3927) * 7, p.y + 0.8 + up, p.z + Math.cos(i * 0.3927) * 7);
      ray.set(from, to.clone().sub(from).normalize()); ray.near = 0; ray.far = 9;
      // Dans les deux sens : une tôle ne se touche que par devant.
      const hits = distances();
      ray.set(to, from.clone().sub(to).normalize());
      const free = Math.min(9, ...hits, ...distances().filter(d => d < to.distanceTo(from)).map(d => to.distanceTo(from) - d));
      const score = free + Math.cos(i * 0.3927 - sunAt()) * 1.5 - up * 0.2;
      if (!best || score > best.score) best = { score, p, a: i * 0.3927, up };
    }
    eye(best.p.clone().setY(best.p.y + 0.8), 7, best.a, best.up, 34);
    return `${out.length} dehors sur ${crew.men.length}`;
  };
  /** Deux camps mêlés, comme on les voit d'en haut en jouant. */
  scenes.gens_loin = shot(Array.from({ length: 24 }, (_, i) => [FIVE[i % 4], ['idle', 'walk', 'shoot', 'hit'][i % 4], 0.4, ((i * 7) % 12) - 6, ((i * 5) % 9) - 4, i * 1.3, { foe: i % 2 > 0, load: 20, host: 90, pace: i % 4 === 1 ? 1 : 0 }]), 38, 26, 40, 0.8, { tall: 2.2, mode: 0 });
  /** Ce qui flotte au-dessus de ceux qui sont chez l'ennemi. */
  scenes.gens_plomb = shot([['tireur', 'idle', 1, -1.6, 0, 0.3, { host: 90 }], ['abordeur', 'idle', 1, 0, 0, 0.2, { foe: true, host: 90 }], ['mecano', 'idle', 1, 1.6, 0, 0, { host: 90 }]], 8, 0.8, 38, 1.5, { mode: 0 });
  /** À la première personne : on refait vivre les mains image par image, sans rien changer à la partie. */
  const fists = (key, after, turn = 0, pitch = null) => () => {
    const note = assault(3)();
    const { captain } = J.assault;
    if (!captain.arms) return note;
    for (let t = 0; t < 1; t += 1 / 60) captain.see(J.camera, 1 / 60);
    captain.look.yaw += turn;
    if (pitch !== null) captain.look.pitch = pitch;
    for (const k of ['shot', 'swing', 'kick', 'load']) captain.arms[k] = 9;
    if (key) captain.arms[key] = 0;
    for (let t = 0; t < after; t += 1 / 60) captain.see(J.camera, 1 / 60);
    return note;
  };
  scenes.mains = fists('', 0.1);
  scenes.mains_tir = fists('shot', 0.05);
  scenes.mains_coup = fists('swing', 0.26);
  scenes.mains_leve = fists('swing', 0.14);
  scenes.mains_recharge = fists('load', 0.9);
  scenes.mains_botte = fists('kick', 0.2);
  /** Le pont, sous les pieds puis derrière soi. */
  // Vu de dehors face au soleil : c'est là que la tôle brûlait.
  const against = (aside, up) => () => {
    const note = assault(8)(), [a, b] = J.arena.fighters, m = a.machine.position.clone().lerp(b.machine.position, 0.5);
    const sun = J.scene.children.find((o) => o.isDirectionalLight && o.castShadow), way = sun.position.clone().sub(sun.target.position);
    window.studio.eye(m.setY(a.machine.body.position.y + 2), 30, Math.atan2(-way.x, -way.z) + aside, up, 42);
    return note;
  };
  scenes.pont_contre = against(0, 15);
  scenes.pont_contre2 = against(0.8, 9);
  scenes.pont_sol = fists('', 0.1, 0.6, -0.55);
  scenes.pont_dos = fists('', 0.1, 2.75, -0.05);
  scenes.pont_cote = fists('', 0.1, 1.2, -0.12);
  scenes.pont_porte = fists('', 0.1, 2.2, 0.05);
  scenes.pont_vanne = fists('', 0.1, -2.3, -0.05);
  /** Ce que pèse chaque morceau des deux flancs, en milliers de triangles. */
  scenes.pont_poids = () => {
    fists('', 0.1)();
    const all = [];
    J.scene.traverse((o) => { if (o.name === 'flanc') { const one = []; o.traverse((m) => m.isMesh && one.push(((m.geometry.drawRange.count === Infinity ? m.geometry.attributes.position.count : m.geometry.drawRange.count) / 3000).toFixed(1))); all.push(one.join(' ')); } });
    return all.join(' / ') + ` | ${J.renderer?.info?.render?.triangles ?? ''}`;
  };
  /** Les mains toutes seules au-dessus du sable : pour juger la matière sans attendre un abordage. `zoom` : [x, y, largeur] de la partie agrandie, en parts d'image. */
  const alone = (key, after, { sun = 0.9, zoom = null, pitch = -0.12 } = {}) => async () => {
    party(['roues', 'pattes']); run(0.5);
    const { Arms } = await import('/src/boarding/arms.ts');
    window.studio.arms?.group.removeFromParent();
    const arms = (window.studio.arms = new Arms('#17b8ad'));
    J.scene.add(arms.group);
    const p = J.arena.me.machine.position, c = J.camera;
    c.clearViewOffset();
    c.fov = 74; c.near = 0.07;
    const at = V(p.x + 34, p.z + 30, 1.7);
    c.position.copy(at);
    c.rotation.set(pitch, sunAt() + sun, 0, 'YXZ');
    if (zoom) c.setViewOffset(1000, 562.5, zoom[0] * 1000, zoom[1] * 562.5, zoom[2] * 1000, zoom[2] * 562.5);
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    for (let t = 0; t < 1; t += 1 / 60) arms.update(1 / 60, c, 0, 0, { x: 0, y: 0 });
    if (key) arms[key] = 0;
    for (let t = 0; t < after; t += 1 / 60) arms.update(1 / 60, c, 0, 0, { x: 0, y: 0 });
    arms.group.visible = true;
    arms.group.updateMatrixWorld(true);
    // La scène suivante n'en veut pas.
    const was = J.begin;
    void was;
    setTimeout(() => arms.group.removeFromParent(), 0);
  };
  scenes.poing = alone('', 0.1);
  scenes.poing_dos = alone('', 0.1, { sun: 2.6 });
  scenes.poing_arme = alone('', 0.1, { zoom: [0.55, 0.5, 0.42] });
  scenes.poing_arme2 = alone('', 0.1, { sun: 2.6, zoom: [0.55, 0.5, 0.42] });
  scenes.poing_marteau = alone('', 0.1, { zoom: [0.12, 0.3, 0.42] });
  scenes.poing_marteau2 = alone('', 0.1, { sun: 2.6, zoom: [0.1, 0.55, 0.42] });
  scenes.poing_tir = alone('shot', 0.07);
  scenes.poing_leve = alone('swing', 0.13);
  scenes.poing_coup = alone('swing', 0.24);
  scenes.poing_recharge = alone('load', 0.95);
  scenes.poing_botte = alone('kick', 0.18);
})();

// Le volant de la vanne, instant par instant : la prise, le tour, le raté, grande ouverte, et vu de dehors.
(() => {
  const { J, scenes, assault, run } = window.studio;
  const seize = (whose, grip, tale) => () => {
    const note = assault(4.4)();
    const { captain, session } = J.assault, b = session.of(J.arena.me);
    if (!b || !captain.body) return note + ' SANS CAPITAINE';
    const side = whose === 'his' ? 1 : 0, v = b.valves[side], u = captain.body;
    for (const o of J.units.all) if (o !== u && o.alive) o.life = 1e6;
    Object.assign(u.at, { host: v.host, deck: v.deck, x: v.x + 1.3 * u.tall, y: v.y, z: v.z + 0.35 * u.tall }); u.life = u.full;
    b.grip[side] = grip;
    run(0.1);
    const p = J.units.where(v, u.p.clone()); captain.look.yaw = Math.atan2(p.x - u.p.x, p.z - u.p.z); captain.look.pitch = -0.3;
    const go = (s) => { for (let k = 0; k < s * 60; k++) { J.step(1 / 60); captain.see(J.camera, 1 / 60); } };
    const push = (good) => { const w = captain.wheel; if (!w) return; w.stall = 0; w.from = good ? 0 : 0.9; w.to = good ? 1 : 0.95; w.t = 0.3; captain.wish.turn = true; go(1 / 60); };
    captain.wish.turn = true; go(1 / 60);
    const extra = tale({ go, push, b, side, u, v, captain });
    J.assault.show?.(J.camera);
    return `${note} volant ${captain.wheel ? 'tenu' : 'lâché'}, ouverture ${b.grip[side].toFixed(2)}${extra ?? ''}`;
  };
  // Tombé : ce que l'on voit en attendant de ressortir.
  scenes.capitaine_tombe = seize('mine', 0.3, ({ go, u }) => { u.life = 0; go(1.6); });
  scenes.volant_vient = seize('his', 0.3, ({ go }) => go(0.28));
  scenes.volant_prise = seize('his', 0.3, ({ go }) => go(1.1));
  scenes.volant_tour = seize('his', 0.3, ({ go, push }) => { go(1); push(true); go(0.2); });
  scenes.volant_reprise = seize('his', 0.3, ({ go, push }) => { go(1); push(true); go(0.62); });
  scenes.volant_rate = seize('his', 0.3, ({ go, push }) => { go(1); push(false); go(0.16); });
  scenes.volant_ouvert = seize('his', 0.88, ({ go, push }) => { go(1); push(true); go(0.45); });
  scenes.volant_mien = seize('mine', 0.6, ({ go, push }) => { go(1); push(true); go(0.2); });
  const outside = (dx, dy, dz, whose = 'his') => seize(whose, 0.3, ({ go, push, u, captain }) => {
    go(1); push(true); go(0.22);
    J.units.look.inside = null;
    // Le tour n'est pas passé par l'arène : on le note à sa place.
    const { ties } = J.assault; ties.cranked.set(J.arena.me.id, ties.time); go(0.05);
    // Les curieux s'écartent de l'objectif.
    for (const o of J.units.all) if (o !== u && o.p.distanceTo(u.p) < 4 * u.tall) o.p.y -= 30;
    for (let k = 0; k < 40; k++) J.units.look.inside = null, J.units.look.update(1 / 60, J.units.time + k / 60);
    const h = captain.helm, t = u.tall;
    if (captain.arms) captain.arms.group.visible = false;
    const eye = h.stand.clone().addScaledVector(h.right, dx * t).setY(h.stand.y + dy * t);
    eye.addScaledVector(h.out.clone().setY(0).normalize(), dz * t);
    J.camera.position.copy(eye); J.camera.lookAt(h.at.x, h.at.y - 0.05 * t, h.at.z); J.camera.updateMatrixWorld();
    J.units.look.update(1 / 600, J.units.time + 0.68);
  });
  scenes.volant_dehors = outside(1.5, 0.9, 0.9);
  scenes.volant_dehors2 = outside(-1.7, 0.7, 0.1);
})();
