// Ce que le bras, sa chaîne et sa prise traversent pour de vrai : des rayons le long de chacun, contre les tôles de la machine.
// studio.traverse('pattes2', 1.57) joue un ramassage entier ; rend la part des images où quelque chose passe à travers.
(() => {
  const { J, THREE, party, put, run, dress, KITS } = window.studio;
  const ray = new THREE.Raycaster();
  const [a, b, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** Les bouts droits du bras, dans le monde : [nom, départ, arrivée]. */
  const limbs = (g) => {
    if (g.limbs) return g.limbs();
    const w = (v) => g.group.localToWorld(v.clone());
    if (g.lower) return [['bras', w(g.hinge), w(g.knee)], ['bras', w(g.knee), w(g.wrist)], ['câble', w(g.wrist), w(g.claw.position)]];
    if (g.muzzle) return [['câble', w(g.muzzle), w(g.end)]];
    return g.lines.map(({ from, hook }) => ['câble', w(from), w(hook.position)]);
  };
  const solids = (m) => {
    const skip = new Set(m.grabbers.map((g) => g.group));
    const list = [];
    const visit = (o) => {
      if (skip.has(o) || !o.visible || o === m.crew.group) return;
      if (o.isMesh && !o.isInstancedMesh && o.geometry.hasAttribute('aSurf')) list.push(o);
      o.children.forEach(visit);
    };
    m.root.updateMatrixWorld(true);
    visit(m.root);
    return list;
  };
  const hit = (list, from, to, near) => {
    d.subVectors(to, from);
    const long = d.length();
    if (long < near * 1.6) return false;
    ray.set(from, d.divideScalar(long));
    [ray.near, ray.far] = [near, long - near * 0.4];
    const hits = [];
    for (const o of list) { o.raycast(ray, hits); if (hits.length) return hits[0]; }
    return null;
  };
  studio.traverse = (kit, way) => {
    const wear = typeof kit === 'string' ? KITS[kit] : kit;
    party([wear.base, 'roues']);
    run(0.5);
    const me = J.arena.me;
    dress(me, wear);
    run(5, 0.1);
    const m = me.machine, { u } = m.plan, size = m.evolution.size;
    const s = J.sites.list.filter((o) => o.state === 'free' && !o.heart && o.size <= size).sort((p, q) => q.size - p.size)[0];
    const away = Math.min(m.plan.reach * m.evolution.stats.reach * 0.85, Math.max(m.plan.l * 0.5, m.plan.w * 0.5, m.plan.gait ? m.plan.gait.spread + 0.6 * m.plan.gait.segment : 0) + s.half + 12);
    const stand = () => put(me, s.at.x - Math.sin(way) * away, s.at.z - Math.cos(way) * away, 0);
    stand();
    put(J.arena.fighters[1], s.at.x + 400, s.at.z + 400);
    run(0.6);
    // Une pièce qui mange toute seule occupe parfois le bras : on attend son tour.
    for (let i = 0; i < 300 && J.feeding.meals.length; i++) J.step(1 / 30);
    // Elle a pu rouler entre-temps : on la remet à sa place.
    if (s.state === 'free') stand();
    run(0.3);
    J.feeding.reel(m, s);
    const meal = J.feeding.meals.find((o) => o.site === s);
    studio.meal = meal;
    const seen = { images: 0, bras: 0, câble: 0, prise: 0 }, when = {}, spans = {}, touch = [];
    // À qui est la tôle touchée.
    const who = (o) => {
      const homes = [['siège', m.perch.group], ['tambour', m.sifter.group], ['équipage', m.crew.works], ...m.fittings.map((f) => [f.id, f.group]), ...[...m.shapes].flatMap(([id, f]) => [[id, f.cab], ...(f.pieces ?? []).map((q) => [id + '*', q.object])])];
      for (let p = o; p; p = p.parent) for (const [id, g] of homes) if (g === p) return id;
      for (let p = o; p; p = p.parent) if (p === m.rig.drive.group) return 'train';
      return 'caisse';
    };
    const note = (name, h) => { if (h && touch.length < 6) { const p = m.body.worldToLocal(h.point.clone()).divideScalar(u); touch.push(`${name}@${meal.phase}${meal.t.toFixed(1)}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` + `^${((m.skins[0].skin.peak?.(p.x * u, p.z * u) ?? -99) / u).toFixed(1)} ${who(h.object)}`); } return h; };
    let time = 0;
    for (let i = 0; i < 900; i++) {
      J.step(1 / 30);
      time += 1 / 30;
      if (!J.feeding.meals.includes(meal) || meal.phase === 'grind') break;
      spans[meal.phase] = +((spans[meal.phase] ?? 0) + 1 / 30).toFixed(2);
      if (i % 6) continue;
      const list = solids(m), bad = new Set();
      seen.images++;
      const g = m.grabbers[Math.max(0, meal.hand)];
      if (g) for (const [name, from, to] of limbs(g)) if (note(name, hit(list, from, to, 0.45 * u))) bad.add(name);
      if (meal.phase === 'lift' && meal.t < 0.86) {
        const { group, half, tall } = s, k = group.scale.x;
        for (const [x, z] of [[0.8, 0], [0, 0.8]]) {
          a.set(-x * half, tall * 0.45, -z * half); b.set(x * half, tall * 0.45, z * half);
          if (note('prise', hit(list, group.localToWorld(a), group.localToWorld(b), 0.01))) bad.add('prise');
        }
      }
      for (const n of bad) { seen[n]++; (when[n] ??= {})[meal.phase] = ((when[n] ??= {})[meal.phase] ?? 0) + 1; }
    }
    return { kit, way: +way.toFixed(2), s: +time.toFixed(1), fini: !J.feeding.meals.includes(meal) || meal.phase === 'grind', ...seen, when, spans, touch, pied: m.grabbers[0]?.foot.clone().divideScalar(u).toArray().map((v) => +v.toFixed(1)).join(), epaule: m.grabbers[0]?.reach && +(m.grabbers[0].reach.y / u).toFixed(1) };
  };
})();
