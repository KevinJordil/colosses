// Injecté dans la page : arrête l'horloge du jeu et sait mettre en place chaque scène, toujours pareille.
(() => {
  const J = window.jeu, { THREE } = J;
  J.renderer.setAnimationLoop(null);
  const COLORS = ['#17b8ad', '#d9481f', '#d8b02a', '#6a4bbd'];
  const SIZE = { L: 1280, H: 720 };
  const seats = (bases) => bases.map((base, id) => ({ id, name: ['Toi', 'Rouille', 'Suie', 'Clou'][id], color: COLORS[id], base, bot: id > 0, local: true, level: 1 }));
  const party = (bases, seed = 4242, minutes = 20) => {
    J.choose(false);
    J.begin({ seed, me: 0, minutes, seats: seats(bases) });
  };
  const run = (seconds, dt = 1 / 20) => { for (let t = 0; t < seconds; t += dt) J.step(dt); };
  /** Place l'œil à la main : distance, angle autour de la cible, hauteur, champ. */
  const eye = (target, away, turn, up, fov = 40, lookUp = 0) => {
    const c = J.camera;
    c.clearViewOffset();
    c.fov = fov;
    c.near = 0.1;
    c.position.set(target.x + Math.sin(turn) * away, 0, target.z + Math.cos(turn) * away);
    c.position.y = Math.max(J.heightAt(c.position.x, c.position.z) + 0.6, target.y + up);
    c.lookAt(target.x, target.y + lookUp, target.z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  };
  /** Habille une machine : formes, pièces, transformations. */
  const dress = (f, { forms = [], pieces = [], shapes = [] } = {}) => {
    const size = Math.min(3, forms.length + 1);
    f.evolution.wear({ base: f.base, forms, pieces: [['mitrailleuse', 1], ...pieces.map((p) => [p, size])], shapes: shapes.map((p) => [p, size]) });
    f.evolution.offers = [];
    f.machine.rebuild();
    if (f === J.arena.me) J.outfit();
    f.hull = f.sturdy;
  };
  const put = (f, x, z, yaw = 0) => { f.machine.land(x, z, yaw); f.machine.destination = null; f.settle(); };
  const V = (x, z, up = 0) => new THREE.Vector3(x, J.heightAt(x, z) + up, z);
  /** Le soleil éclaire de ce côté-là : pour se mettre à contre-jour ou non. */
  const sunAt = () => { const l = J.scene.children.find((o) => o.isDirectionalLight && o.castShadow); return Math.atan2(l.position.x - l.target.position.x, l.position.z - l.target.position.z); };
  /** Cadre une machine comme le ferait un photographe. `turn` : par rapport à son avant. */
  const portrait = (f, turn = 0.8, k = 1.35, up = 0.35, fov = 36) => {
    const m = f.machine, { h } = m.plan;
    const c = m.body.position.clone();
    eye(new THREE.Vector3(c.x, c.y + h * 0.3, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * k * up * 0.6, fov);
  };
  const scenes = {};
  const take = async (name, L, H, q) => {
    if (!scenes[name]) throw new Error('scène inconnue ; il y a : ' + Object.keys(scenes).join(', '));
    const parent = J.renderer.domElement.parentElement;
    if (SIZE.L !== L || SIZE.H !== H || parent.clientWidth !== L) {
      Object.assign(parent.style, { width: L + 'px', height: H + 'px', right: 'auto', bottom: 'auto' });
      Object.assign(SIZE, { L, H });
    }
    if (J.quality.level !== q) J.quality.level = q;
    dispatchEvent(new Event('resize'));
    const note = (await scenes[name]()) ?? '';
    // Deux images : la première prépare ce qui se fait en différé.
    J.draw();
    const t = performance.now();
    J.draw();
    const png = J.renderer.domElement.toDataURL('image/png');
    const { calls, triangles } = J.renderer.info.render;
    return { png, note: `${note} | image ${Math.round(performance.now() - t)} ms, ${calls} dessins, ${(triangles / 1e6).toFixed(2)} M triangles` };
  };
  window.studio = { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt };

  // --- Les machines : trois bases, trois tailles, avec des pièces de voies différentes
  const KITS = {
    chenilles1: { base: 'chenilles', forms: [], pieces: ['coffre'] },
    chenilles2: { base: 'chenilles', forms: ['A'], pieces: ['canon', 'cheminees', 'pics'] },
    chenilles3: { base: 'chenilles', forms: ['A', 'B'], pieces: ['canon', 'donjon', 'wagon', 'pics', 'chaudiere'], shapes: ['machoires'] },
    roues1: { base: 'roues', forms: [], pieces: ['camion'] },
    roues2: { base: 'roues', forms: ['B'], pieces: ['reacteur', 'flammes', 'enseigne'] },
    roues3: { base: 'roues', forms: ['A', 'A'], pieces: ['reacteur', 'avion', 'bidonville', 'canon'], shapes: ['geantes'] },
    pattes1: { base: 'pattes', forms: [], pieces: ['bidonville'] },
    pattes2: { base: 'pattes', forms: ['A'], pieces: ['cloche', 'vigie', 'acide'] },
    pattes3: { base: 'pattes', forms: ['B', 'B'], pieces: ['bidonville', 'grandroue', 'canon', 'orgue'], shapes: ['ville'] },
  };
  for (const [name, kit] of Object.entries(KITS)) scenes[name] = () => {
    party([kit.base, 'roues']);
    run(1);
    const f = J.arena.me;
    dress(f, kit);
    run(4);
    portrait(f, 0.75);
  };
  /** De tout près : c'est là que la matière se juge. */
  scenes.gros_plan = () => { scenes.chenilles2(); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y + m.plan.h * 0.2, c.z), m.plan.view * 0.42, m.yaw + 1.3, 1.6, 42); };
  scenes.gros_plan_roues = () => { scenes.roues2(); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y, c.z), m.plan.view * 0.42, m.yaw + 1.1, 1.2, 42); };
  /** Ce que voit vraiment le joueur. */
  scenes.jeu1 = () => { party(['roues', 'chenilles', 'pattes']); const p = J.arena.me.machine; J.headTo?.(J.landmarks.list[0]); run(9); };
  scenes.jeu3 = () => { party(['chenilles', 'roues', 'pattes']); run(1); dress(J.arena.me, KITS.chenilles3); run(3); J.setView('commander'); J.headTo?.(J.landmarks.list[2]); run(7); };
  scenes.accueil = () => { J.choose(true); run(2); };

  // --- Le désert
  const bare = (x, z, away, turn, up, fov = 45, lookUp = 0) => () => { party(['roues', 'pattes']); put(J.arena.me, x + 400, z + 400); run(0.5); eye(V(x, z), away, turn, up, fov, lookUp); };
  scenes.sable = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 24, p.z + 24), 7, sunAt() + 2.2, 1.7, 50); };
  scenes.dunes = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 90, p.z + 60), 70, sunAt() + 2.4, 9, 50, 2); };
  scenes.contrejour = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 60, p.z + 60), 60, sunAt() + Math.PI + 0.25, 8, 50, 4); };
  scenes.vue_large = () => { party(['roues', 'pattes']); run(0.5); eye(V(0, 0), 420, 0.6, 60, 50, 0); };
  scenes.sel = bare(-420, 260, 60, 1, 5);
  scenes.tempete = () => { party(['chenilles', 'roues']); run(1); dress(J.arena.me, KITS.chenilles2); run(118, 0.1); J.setView('commander'); run(3); };
  const ZONES = {};
  scenes.canyon = () => { party(['roues', 'pattes']); run(0.5); eye(V(-200, -690), 90, 1.2, 14, 55, 6); };
  scenes.cargo = () => { party(['roues', 'pattes']); run(0.5); const g = J.terrain.group; const s = studio.ships?.[0]; eye(V(s?.x ?? 0, s?.z ?? 0), 90, 1, 14, 50, 8); };

  // --- Les objets du désert
  const giant = (family, k) => () => {
    party(['roues', 'pattes']);
    run(0.5);
    const list = J.landmarks.list.filter((l) => l.family === family && !l.asleep);
    const l = list[k % list.length];
    const s = l.scale ?? l.size;
    eye(V(l.at.x, l.at.z, 9 * (l.size ** 0.6)), 46 * l.size ** 0.7, sunAt() + 1, 3, 46, 1);
    return `${l.name} taille ${l.size} (${list.length} de cette famille)`;
  };
  for (const family of ['acier', 'moteurs', 'cuivre', 'chimie']) for (const k of [0, 1]) scenes[`geant_${family}${k + 1}`] = giant(family, k);
  /** Une traînée de débris, à hauteur d'homme. */
  scenes.debris = () => {
    party(['roues', 'pattes']); run(0.5);
    const l = J.landmarks.list.find((o) => o.size === 2 && !o.asleep) ?? J.landmarks.list[0];
    const a = Math.atan2(-l.at.x, -l.at.z);
    eye(V(l.at.x + Math.sin(a) * 34, l.at.z + Math.cos(a) * 34), 15, sunAt() + 1.2, 2.6, 48);
  };
  const wreck = (k) => () => {
    party(['roues', 'pattes']); run(0.5);
    const list = J.sites.list.filter((s) => !s.heart && s.group.visible);
    const s = list[Math.floor((list.length * k) / 4) % list.length];
    const p = s.group.position;
    eye(V(p.x, p.z, 1), 6 + 5 * s.size, sunAt() + 0.9, 2.2, 44);
    return `${s.family} taille ${s.size}`;
  };
  for (const k of [0, 1, 2, 3]) scenes[`epave${k + 1}`] = wreck(k);
  const house = (k) => () => {
    party(['roues', 'pattes']); run(0.5);
    const seen = [...new Set(J.buildings.list.map((b) => b.model.name ?? b.name))];
    const b = J.buildings.list.find((o) => (o.model.name ?? o.name) === seen[k % seen.length]);
    const x = b.x ?? b.at?.x ?? b.group.position.x, z = b.z ?? b.at?.z ?? b.group.position.z;
    eye(V(x, z, b.model.tall * 0.4), Math.max(24, b.model.tall * 1.9), sunAt() + 0.9, 3, 46);
    return seen[k % seen.length];
  };
  for (let k = 0; k < 9; k++) scenes[`batiment${k + 1}`] = house(k);
  scenes.titan = () => { party(['roues', 'pattes']); run(1); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 6, t.z), 62, sunAt() + 0.9, 4, 44); };

  // --- Les gens
  const TRADES = ['tireur', 'abordeur', 'pillard', 'mecano'];
  scenes.equipage = () => {
    party(['pattes', 'roues']); run(1);
    const f = J.arena.me;
    dress(f, KITS.pattes2); run(3);
    f.purse = 1e5;
    for (const t of [...TRADES, ...TRADES]) J.units.buy(f, t);
    run(14);
    const crew = J.units.all.filter((u) => u.owner === f && u.alive && u.mode === 0);
    const at = new THREE.Vector3();
    // Celui qui a le plus de monde autour de lui.
    const near = (u) => crew.filter((o) => o.p.distanceTo(u.p) < 5).length;
    const u = crew.sort((p, q) => near(q) - near(p))[0];
    if (u) at.copy(u.p); else at.copy(f.machine.body.position);
    eye(at.setY(at.y + 1.2), 8, sunAt() + 0.5, 2.6, 40);
    return `${crew.length} à bord`;
  };
  // --- L'abordage, dans les yeux du capitaine
  const assault = (t, kits = [KITS.chenilles2, KITS.roues2]) => () => {
    party([kits[0].base, kits[1].base]);
    run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, kits[0]); dress(foe, kits[1]);
    run(3);
    const p = me.machine.position;
    put(foe, p.x + me.machine.plan.w + foe.machine.plan.w + 5, p.z + 2, me.machine.yaw);
    for (const f of [me, foe]) { f.purse = 1e5; for (const k of ['abordeur', 'abordeur', 'tireur', 'mecano']) J.units.buy(f, k); }
    run(6);
    foe.hull = foe.sturdy * 0.28;
    J.assault.session.order(me, foe);
    let waited = 0;
    while (!J.assault.on && waited < 40) { J.step(1 / 20); waited += 1 / 20; }
    run(t);
    return J.assault.on ? `à bord après ${waited.toFixed(1)} s` : 'PAS D’ABORDAGE';
  };
  scenes.abordage1 = assault(4.5);
  scenes.abordage2 = assault(12);
  /** Le même, vu de l'extérieur. */
  scenes.abordage_dehors = () => { const note = assault(8)(); const [a, b] = J.arena.fighters; const m = a.machine.position.clone().lerp(b.machine.position, 0.5); eye(m.setY(a.machine.body.position.y + 2), 34, a.machine.yaw + 0.5, 9, 42); return note; };
  scenes.duel = () => {
    party(['chenilles', 'roues']); run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, KITS.chenilles3); dress(foe, KITS.roues2); run(3);
    const p = me.machine.position;
    put(foe, p.x + 38, p.z + 16, 2.4); J.setView('commander'); run(5);
  };

  // --- Agent « gens » : des portraits en pose, sans jouer la partie, et des gestes à la première personne
  const ACT = { idle: 0, walk: 1, climb: 2, shoot: 3, swing: 4, hurl: 5, hit: 6, smash: 7, loot: 8, fix: 9, down: 10, dead: 11, hang: 12, leap: 13, tumble: 14, roll: 15, run: 16, cheer: 19 };
  /**
   * Des gens debout dans le sable. Chacun : [métier, geste, instant du geste, x, z, cap, plus]. `plus.pace` : il marche, en tailles par seconde.
   * Rend le milieu du groupe. `turn` : d'où l'œil les regarde, par rapport au soleil.
   */
  const pose = (list, { tall = 1.8, long = 1.6, turn = 0.7 } = {}) => {
    party(['roues', 'pattes']); run(0.5);
    const { units, arena } = J;
    const f = arena.me, foe = arena.fighters[1];
    J.units.hire?.(f, 'mecano');
    const p = f.machine.position;
    const mid = V(p.x + 34, p.z + 30);
    const Person = units.all[0]?.constructor ?? window.studio.Person;
    window.studio.Person = Person;
    units.all.length = 0;
    const face = sunAt() + turn;
    const [s, c] = [Math.sin(face), Math.cos(face)];
    const crowd = list.map(([kind, act, beat, x, z, yaw, more = {}], i) => {
      const u = new Person(900 + i, kind, more.foe ? foe : f, 100, 100, 1, tall);
      u.mode = more.mode ?? 0;
      u.act = ACT[act];
      u.load = more.load ?? 0;
      const goal = { x: mid.x + c * x + s * z, z: mid.z - s * x + c * z };
      return { u, act, beat, pace: more.pace ?? 0, yaw: face + yaw, goal, up: more.up ?? 0 };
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
        u.at.x = x; u.at.z = z; u.at.y = J.heightAt(x, z) + o.up; u.at.host = -1;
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
  /** Deux camps mêlés, comme on les voit d'en haut en jouant. */
  scenes.gens_loin = shot(Array.from({ length: 24 }, (_, i) => [FIVE[i % 4], ['idle', 'walk', 'shoot', 'hit'][i % 4], 0.4, ((i * 7) % 12) - 6, ((i * 5) % 9) - 4, i * 1.3, { foe: i % 2 > 0, load: 20, pace: i % 4 === 1 ? 1 : 0 }]), 38, 26, 40, 0.8, { tall: 2.2 });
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
