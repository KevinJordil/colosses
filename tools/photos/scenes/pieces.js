(() => {
  const { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt, KITS, assault } = window.studio;
  // --- Agent « pieces » : le Titan sous toutes les coutures, les pièces de près, les effets de tir
  const titan = (turn, away, up, look, fov = 44) => () => {
    party(['roues', 'pattes']); run(6);
    const t = J.rival.body.position;
    eye(new THREE.Vector3(t.x, t.y + look, t.z), away, sunAt() + turn, up, fov);
  };
  scenes.titan_loin = titan(0.7, 150, -8, 12, 40);
  scenes.titan_face = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 4, t.z), 78, J.rival.yaw + 0.55, -6, 44); };
  scenes.titan_flanc = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 3, t.z), 46, J.rival.yaw + 1.45, 2, 44); };
  scenes.titan_dos = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 6, t.z), 70, J.rival.yaw + 2.7, 14, 44); };
  /** À hauteur d'homme, au pied : c'est là qu'il doit écraser. */
  scenes.titan_pied = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; const a = J.rival.yaw + 0.9; const c = J.camera; const x = t.x + Math.sin(a) * 52, z = t.z + Math.cos(a) * 52; c.clearViewOffset(); c.fov = 58; c.near = 0.1; c.position.set(x, J.heightAt(x, z) + 1.8, z); c.lookAt(t.x, t.y + 4, t.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); };
  /** Les effets, sur un bout de sable nu : `t` secondes après le départ. */
  const show = (draw, t, away = 26, turn = 1.1, up = 4) => () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position;
    const at = V(p.x + 60, p.z + 60, 0.5);
    draw(at);
    for (let k = 0; k < t; k += 1 / 60) J.stage.particles.update(1 / 60);
    eye(at.setY(at.y + 3), away, sunAt() + turn, up, 46);
  };
  const blast = (at) => J.stage.particles.blast?.(at, 7);
  scenes.souffle1 = show(blast, 0.05);
  scenes.souffle2 = show(blast, 0.3);
  scenes.souffle3 = show(blast, 0.8);
  scenes.souffle4 = show(blast, 2);
  scenes.fumees = () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position; const at = V(p.x + 60, p.z + 60, 0.5); const q = at.clone(); const j = (n) => (Math.random() - 0.5) * n;
    for (let k = 0; k < 4; k += 1 / 60) {
      if (Math.random() < 0.13) J.stage.particles.emit(q.copy(at).setX(at.x - 7), [j(1) + 2, 5, j(1)], { color: '#171210', size: 0.7, grow: 4, opacity: 0.8, life: 3 });
      if (Math.random() < 0.13) J.stage.particles.emit(q.copy(at).setX(at.x + 9), [j(1) + 1, 4, j(1)], { color: '#d8cdbd', size: 0.5, grow: 3, opacity: 0.45, life: 2 });
      if (Math.random() < 0.5) J.stage.particles.emit(q.copy(at), [j(4), 1 + Math.random() * 3, j(4)], { color: '#8a6340', size: 0.6, grow: 2.6, opacity: 0.5, life: 1.6 });
      if (Math.random() < 0.6) J.stage.particles.emit(q.copy(at).setZ(at.z + 6), [j(2), 5, j(2)], { color: Math.random() < 0.3 ? '#ffd08a' : '#ff5a14', power: 3, size: 0.5, grow: 0.9, heat: 1, life: 0.6 });
      if (Math.random() < 0.06) J.stage.particles.spark(q.copy(at).setZ(at.z - 6), 14);
      J.stage.particles.update(1 / 60);
    }
    eye(at.setY(at.y + 3), 24, sunAt() + 1.6, 3, 46);
  };
  /** Neuf grosses bouffées isolées, de trois âges, sur le ciel : si un bord de carré existe, il se voit ici. */
  scenes.bords = () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position, at = V(p.x + 60, p.z + 60, 30), a = sunAt() + 1.6, q = at.clone();
    for (const age of [0, 1, 2]) {
      for (const k of [-1, 0, 1]) {
        q.copy(at).add(new THREE.Vector3(Math.cos(a) * k * 15, (1 - age) * 11, -Math.sin(a) * k * 15));
        J.stage.particles.emit(q, [0, 0, 0], k < 0 ? { color: '#0f0c0a', size: 4, grow: 3, opacity: 1, life: 4 } : k ? { color: '#d8cdbd', size: 4, grow: 3, opacity: 1, life: 4 } : { color: '#ff6a1c', size: 4, grow: 3, heat: 1, ball: true, life: 4 });
      }
      for (let k = 0; k < 1; k += 1 / 60) J.stage.particles.update(1 / 60);
    }
    eye(at, 44, a, -6, 46);
  };
  /** Pleine course, vue de flanc puis de trois quarts arrière : la poussière doit faire une traînée. */
  const dash = (kit, turn, k, hull = 1) => () => {
    scenes[kit](); for (let n = 0; n < 200; n++) J.step(1 / 30);
    const m = J.arena.me.machine;
    const key = (type) => dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', key: 'w', bubbles: true }));
    key('keydown'); J.arena.me.hull = J.arena.me.sturdy * hull;
    for (let n = 0; n < 150; n++) J.step(1 / 30);
    key('keyup');
    const c = m.position.clone(); c.x -= Math.sin(m.yaw) * m.plan.view * 0.35; c.z -= Math.cos(m.yaw) * m.plan.view * 0.35;
    eye(c.setY(m.body.position.y), m.plan.view * k, m.yaw + turn, m.plan.view * 0.16, 44);
    return `${(m.speed * 3.6).toFixed(0)} km/h, ${J.stage.particles.live.length} bouffées, surface ${J.stage.particles.live.reduce((n, q) => n + (Math.hypot(q.p.x - m.position.x, q.p.z - m.position.z) < 90 ? (q.size + q.grow * Math.sqrt(q.age / q.life)) ** 2 * (q.kind === 0 && q.along ? (1 + q.along.length()) ** 0.28 : 1) : 0), 0).toFixed(0)} m²`;
  };
  /** Le fumigène du premier : de loin, à portée de tir, puis de tout près. `who` : 0, moi, 1, l'autre. */
  const flare = (who, far, tall, aim) => () => {
    scenes.duel(); const f = J.arena.fighters[who]; J.arena.fighters.forEach((o) => { o.weight = o === f ? 900 : 10; });
    for (let n = 0; n < 120; n++) J.step(1 / 30);
    let u; J.scene.traverse((o) => { if (o.material?.uniforms?.uTalls) u = o.material.uniforms; });
    const v = u.uSpots.value[0]; eye(new THREE.Vector3(v.x, v.y + aim, v.z), far, 2.4, tall, 42);
    return `large ${v.w.toFixed(1)}, haut ${u.uTalls.value[0].x}, teinte ${u.uTints.value[0].toArray().map((n) => n.toFixed(2))}`;
  };
  scenes.fumigene_loin = flare(1, 420, 30, 20);
  scenes.fumigene_moi = flare(0, 420, 30, 20);
  scenes.fumigene_mi = flare(1, 70, 8, 16);
  scenes.fumigene_pres = flare(1, 9, 3, 8);
  scenes.course_flanc = dash('roues1', 1.5, 1.15);
  scenes.course_blessee = dash('roues1', 1.5, 1.15, 0.45);
  scenes.course_dos = dash('roues1', 2.6, 1.1);
  scenes.course_chenilles = dash('chenilles2', 1.9, 1.1);
  /** Une pièce seule sur une machine de taille 2, de près. */
  const close = (kit, k, turn, up = 0.1, lift = 0.5) => () => { scenes[kit](); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y + m.plan.h * lift, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * up, 42); };
  scenes.pres_chenilles3 = close('chenilles3', 0.6, 0.9);
  scenes.pres_chenilles3b = close('chenilles3', 0.6, 2.6);
  scenes.pres_roues3 = close('roues3', 0.6, 2.2);
  scenes.pres_pattes3 = close('pattes3', 0.6, 1.2);
  scenes.pres_roues2 = close('roues2', 0.6, 2);
  scenes.pres_pattes2 = close('pattes2', 0.6, 0.9);
  /** Une machine qui saute, vue par une autre. */
  const wreckage = (t) => () => {
    scenes.duel();
    const [me, foe] = J.arena.fighters;
    const at = foe.machine.position.clone().setY(foe.machine.body.position.y);
    J.combat.destroy?.(foe, me.id, 'tir') ?? (foe.hull = 0);
    for (let k = 0; k < t; k += 1 / 30) J.step(1 / 30);
    // De côté, ni dans une machine ni sous une dune.
    const away = Math.atan2(at.x - me.machine.position.x, at.z - me.machine.position.z);
    let turn = away + 1.35, best = -1e9;
    for (const d of [1.1, 1.5, 1.9, -1.1, -1.5, -1.9, 2.6]) {
      const [x, z] = [Math.sin(away + d), Math.cos(away + d)];
      let hill = 0; for (let r = 8; r <= 48; r += 4) hill = Math.max(hill, J.heightAt(at.x + x * r, at.z + z * r) - at.y);
      const near = Math.min(...J.arena.fighters.map((f) => f === foe ? 99 : Math.hypot(f.machine.position.x - at.x - x * 46, f.machine.position.z - at.z - z * 46)));
      const score = Math.min(near, 40) - hill * 4; if (score > best) best = score, turn = away + d;
    }
    eye(at.clone().setY(at.y + 5), 46, turn, 7, 46);
  };
  scenes.explose1 = wreckage(0.4);
  scenes.explose2 = wreckage(0.8);
  scenes.explose3 = wreckage(2.5);
  scenes.explose4 = wreckage(7);
  /** Une pièce, montée, de près : `p_canon`, `p_aimant`… et `p2_…` pour l'autre côté. */
  const PIECES = 'mitrailleuse affuts canon fumigene scie flanc etrave coffre wagon herisson boule marteau chaudiere cheminees volant refroidisseur camion reacteur helice graisse alambic enseigne phare longuevue vigie bidonville cloche rafistoleurs ferrailleurs rejeton trieurs bras aimant treuil soufflerie acide harpon flammes cracheur orgue donjon meute grandroue godets machoire avion clocher rateau pics fouets tunnelier moissonneuse arrosage tamis brasero bandit chalut ancre'.split(' ');
  for (const id of PIECES) for (const [tag, more] of [['p_', 0], ['p2_', 1.6]]) scenes[tag + id] = () => {
    party(['chenilles', 'roues']); run(1);
    const f = J.arena.me;
    dress(f, { forms: ['A'], pieces: id === 'mitrailleuse' ? [] : [id] });
    run(1);
    const m = f.machine;
    // Les tôles se coulent par petits bouts : on attend que la pièce soit posée.
    for (let k = 0; k < 40 && (m.busy || !m.fittings.some((x) => x.id === id)); k++) run(0.25);
    run(1);
    const w = m.fittings.find((x) => x.id === id);
    if (!w) return 'pas montée';
    w.group.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    w.group.traverse((o) => { if (o.isMesh) box.union(new THREE.Box3().setFromObject(o)); });
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    const b = m.body.position;
    const out = Math.hypot(c.x - b.x, c.z - b.z) > m.plan.w * 0.3 ? Math.atan2(c.x - b.x, c.z - b.z) : sunAt() + 0.7;
    eye(c, size * 0.95, out + 0.45 + more, size * 0.22, 36);
  };
  /** Les araignées qui réparent : on en suit une sur la tôle. */
  scenes.araignees = () => {
    party(['chenilles', 'roues']); run(1); const f = J.arena.me; dress(f, { forms: ['A'], pieces: ['rafistoleurs'] }); run(1);
    const m = f.machine; for (let k = 0; k < 60 && !(m.tinkers && m.tinkers.group.visible); k++) run(0.25); run(2);
    if (!m.tinkers) return 'pas là';
    const { group, all, k } = m.tinkers, b = m.body.position, at = V(b.x + 40, b.z + 40, 0);
    J.scene.add(group); group.rotation.set(0, 0, 0); group.scale.setScalar(1); group.visible = true;
    // Une seule : sur un petit pont, les quatre attendent au même endroit.
    group.children.forEach((o) => (o.count = Math.min(o.count, o.count > 4 ? 2 : 1)));
    const place = new THREE.Matrix4(); group.children[0].getMatrixAt(0, place); group.position.copy(at).sub(new THREE.Vector3().setFromMatrixPosition(place));
    eye(at.setY(at.y + 0.4 * k), 3.2 * k, sunAt() + 0.6, 1.4 * k, 40);
    return `${group.children.length} maillages, ${group.children[0].count}, échelle ${k.toFixed(2)}`;
  };
  /** Le scieur de câble, sorti de sa cachette pour la photo. */
  scenes.scieur = () => {
    party(['roues', 'pattes']); run(1); const { man } = J.harpoon ?? {}; if (!man) return 'pas de harpon';
    const p = J.arena.me.machine.position, at = V(p.x + 40, p.z + 40, 0); J.scene.attach(man.root); man.root.visible = true;
    man.root.position.copy(at); man.root.rotation.set(0, sunAt(), 0); eye(at.clone().setY(at.y + 1.7), 5.4, sunAt() + 0.6, 0.5, 42);
  };
  /** Le siège du harponneur, de près. */
  scenes.perchoir = () => {
    scenes.roues1(); const m = J.arena.me.machine; const o = m.perch.root ?? m.perch.mast; o.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3());
    c.y = box.max.y - 1.2; eye(c, 7, m.yaw + 0.8, 1.2, 40);
  };
  /** La gueule fendue, une fois tout retombé : de face, puis dedans. */
  const maw = (turn, k, up) => () => {
    party(['chenilles', 'roues']); run(1);
    const f = J.arena.me, m = f.machine;
    dress(f, { forms: ['A', 'B'], pieces: ['canon', 'wagon', 'chaudiere'], shapes: ['machoires'] });
    for (let n = 0; n < 60 && (n < 12 || m.busy); n++) run(0.25);
    run(4);
    const c = m.body.position;
    eye(new THREE.Vector3(c.x, c.y + m.plan.h * 0.1, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * up, 40);
  };
  scenes.gueule1 = maw(0.55, 0.85, 0.16);
  scenes.gueule2 = maw(-0.9, 0.6, 0.05);
  /** Bouches à feu, à l'instant du coup : une balle, un obus, et l'obus une demi-seconde après. */
  scenes.bouches = () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position; const at = V(p.x + 60, p.z + 60, 4); const w = new THREE.Vector3(1, 0.15, 0).normalize();
    const { particles } = J.stage;
    particles.muzzle(at.clone().setX(at.x + 2).setZ(at.z - 6), w, 3.5, true);
    for (let k = 0; k < 0.6; k += 1 / 60) particles.update(1 / 60);
    particles.muzzle(at.clone().setX(at.x - 9), w, 1.5);
    particles.muzzle(at.clone().setX(at.x - 2), w, 3.5, true);
    particles.update(0.03);
    eye(at, 24, sunAt() + 1.6, 1, 46);
  };
  /** La couvée et les ferrailleurs, de près. */
  const brood = (turn, away, up) => () => {
    scenes.roues3(); const m = J.arena.me.machine; m.pack.muster(3, 3, m.lead); run(2);
    const p = m.pack.pups[1], q = p.position; eye(q.clone().setY(J.heightAt(q.x, q.z) + 2.6), away, p.yaw + turn, up, 42);
  };
  scenes.couvee = brood(0.6, 11, 1.6);
  scenes.couvee_face = brood(0.05, 10, 0.6);
  scenes.couvee_dos = brood(3.7, 11, 2);
  const scrap = (turn, away) => () => {
    scenes.roues3(); const m = J.arena.me.machine; m.pack.muster(1, 3, m.lead); run(2);
    const c = m.pack.scouts[0], q = c.at; eye(new THREE.Vector3(q.x, J.heightAt(q.x, q.z) + 2.6, q.z), away, c.yaw + turn, 1, 42);
  };
  scenes.ferrailleurs = scrap(0.5, 8);
  scenes.ferrailleurs_face = scrap(0, 7);
  scenes.ferrailleurs_dos = scrap(2.6, 7.5);
  /** Le vrai compte : en jeu les machines sont tissées (loom.ts), une photo prise tout de suite ne l'est pas. */
  /** La même machine, montage fini. */
  for (const name of ['chenilles3', 'roues3', 'pattes3', 'chenilles2', 'pattes2', 'roues2']) scenes['long_' + name] = () => {
    scenes[name](); for (let k = 0; k < 10; k += 1 / 30) J.step(1 / 30);
    portrait(J.arena.me, 0.75);
  };
  for (const name of ['jeu3', 'duel', 'titan', 'abordage1', 'chenilles3']) scenes['tisse_' + name] = () => {
    scenes[name]();
    const count = () => { const { calls, triangles } = J.renderer.info.render; return `${calls} d ${(triangles / 1e6).toFixed(2)} M`; };
    J.draw(); const raw = count();
    for (let k = 0; k < 90; k++) J.draw();
    const groups = new Map();
    J.scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry) return;
      let top = o; while (top.parent && top.parent !== J.scene) top = top.parent;
      const g = o.geometry, n = Math.min(g.index ? g.index.count : g.getAttribute('position')?.count ?? 0, g.drawRange.count) / 3 * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1);
      const key = J.scene.children.indexOf(top) + ':' + (top.name || top.type); const e = groups.get(key) ?? [0, 0]; e[0]++; e[1] += n; groups.set(key, e);
    });
    const list = [...groups].sort((a, b) => b[1][1] - a[1][1]).slice(0, 9).map(([k, [n, t]]) => `${k} ${n}m ${(t / 1e3).toFixed(0)}k`).join(', ');
    return `brut ${raw}, tissé ${count()} [${list}]`;
  };
  /** De quoi est fait un poids : triangles par taille de forme (nombre de sommets), pour savoir quoi alléger. */
  const weigh = (root) => {
    const by = new Map(); let total = 0;
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const g = o.geometry; const counts = g.userData.counts ?? [g.getAttribute('position')?.count ?? 0];
      const trim = !g.hasAttribute('aSurf') ? 't' : 'p';
      for (const c of counts) { const k = trim + c / 3; const e = by.get(k) ?? [0, 0]; e[0]++; e[1] += c / 3; by.set(k, e); total += c / 3; }
    });
    return `${(total / 1e3).toFixed(0)}k : ` + [...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 26).map(([k, [n, t]]) => `${k}x${n}=${(t / 1e3).toFixed(0)}k`).join(' ');
  };
  scenes.poids_titan = () => { party(['roues', 'pattes']); run(3); J.draw(); return 'corps ' + weigh(J.rival.model.body) + '\n roues ' + weigh(J.rival.drive.group) + '\n village ' + weigh(J.rival.village.group) + '\n modules ' + weigh(J.rival.mounts.group); };
  scenes.poids_jeu3 = () => { scenes.jeu3(); J.draw(); const m = J.arena.me.machine; return weigh(m.root); };
  /** Qui pèse, une fois tissé : les vingt plus gros maillages, et à qui ils sont. */
  scenes.lourds = () => {
    scenes.jeu3(); for (let k = 0; k < 90; k++) J.draw();
    const all = [];
    const owners = [['moi', J.arena.fighters[0].machine.root], ['foe1', J.arena.fighters[1].machine.root], ['foe2', J.arena.fighters[2].machine.root], ['titan', J.rival.body]];
    J.scene.traverseVisible((o) => {
      if (!o.isMesh) return; const g = o.geometry; const n = Math.min(g.index ? g.index.count : g.getAttribute('position')?.count ?? 0, g.drawRange.count) / 3 * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1);
      let top = o; const path = []; while (top && top !== J.scene) { path.push(top.name || top.constructor.name + top.parent?.children.indexOf(top)); top = top.parent; }
      let who = ''; for (const [w, r] of owners) { let q = o; while (q) { if (q === r) who = w; q = q.parent; } }
      all.push([n, who, o.material.type ?? '', 'L' + o.layers.mask, o.castShadow ? 'ombre' : '', path.reverse().join('/').slice(0, 90)]);
    });
    return '\n' + all.sort((a, b) => b[0] - a[0]).slice(0, 34).map((x) => (x[0] / 1e3).toFixed(0) + 'k ' + x.slice(1).join(' ')).join('\n');
  };
  /** L'étendard et le fumigène du premier, de près. */
  scenes.etendard = () => {
    scenes.roues1(); const m = J.arena.me.machine, b = m.body.position, k = 1.15 * m.plan.u ** 0.75;
    let flag; J.scene.traverse((o) => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.material.alphaTest === 0.5) flag = o; });
    if (!flag) return 'pas de drapeau';
    const g = flag.parent; g.visible = true; g.scale.setScalar(k); g.position.set(b.x, b.y + m.plan.h * 0.5, b.z);
    if (flag.material.color.getHexString() === 'ffffff') flag.material.color.set(J.arena.me.color).offsetHSL(0.02, -0.26, -0.13).lerp(new THREE.Color('#6b5b48'), 0.25);
    const p = flag.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), t = 3, slant = x * 2.1 + (y - 3.1) * 1.3; p.setZ(i, (Math.sin(slant - t * 4.3) * 0.2 + Math.sin(slant * 2.3 - t * 6.1 + y * 2) * 0.075) * Math.min(1, x * 0.7) + Math.sin(x * 7 - t * 13 + y * 3) * 0.03 * x); p.setY(i, y - x * x * 0.055 - (3.95 - y) * x * 0.02 + Math.sin(slant * 0.9 - t * 3.7) * 0.05 * x); }
    p.needsUpdate = true; flag.geometry.computeVertexNormals();
    const c = new THREE.Vector3(1.5, 3, 0).applyMatrix4(new THREE.Matrix4().compose(g.position, g.quaternion, g.scale)); eye(c, 6.5 * k, sunAt() + 0.5, 0.3, 40);
  };
})();
