// Ce qui ramasse avec E : chaque machine, d'où que vienne l'épave. `bras_<machine>_<cote|avant|arriere>` pose la prise,
// `bras_t<dixièmes de seconde>` avance et reprend la photo : une suite d'images raconte le geste entier.
(() => {
  const { J, THREE, scenes, party, put, eye, run, sunAt, dress, KITS } = window.studio;
  const WAY = { avant: 0.25, cote: Math.PI / 2, gauche: -Math.PI / 2, arriere: Math.PI };
  let shot = null;
  const frame = () => {
    const { m, turn, k } = shot;
    const c = m.body.position;
    const s = J.feeding.meals[0]?.site.group.position ?? c;
    // Entre la machine et sa prise : on voit le bras en entier.
    eye(new THREE.Vector3(c.x + (s.x - c.x) * 0.3, c.y + 1.4 * m.plan.u, c.z + (s.z - c.z) * 0.3), m.plan.view * k, m.yaw + turn, m.plan.view * k * 0.3, 38);
    const meal = m === J.player ? J.feeding.meals[0] : null;
    return meal ? `${meal.phase} ${meal.t.toFixed(2)}` : 'fini';
  };
  for (const kit of Object.keys(KITS)) for (const [side, way] of Object.entries(WAY)) scenes[`bras_${kit}_${side}`] = () => {
    party([KITS[kit].base, 'roues']);
    run(1);
    // Les premières secondes, le départ tient les machines en place.
    const me = J.arena.me;
    dress(me, KITS[kit]);
    run(4.5);
    const m = me.machine;
    const size = m.evolution.size;
    const yaw = sunAt() + 0.7 - way;
    const s = J.sites.list.filter((o) => o.state === 'free' && !o.heart && o.size <= size).sort((a, b) => b.size - a.size)[0];
    const d = Math.min(m.plan.reach * m.evolution.stats.reach * 0.8, Math.max(m.plan.l, m.plan.w) * 0.5 + s.half + 9);
    const a = yaw + way;
    put(me, s.at.x - Math.sin(a) * d, s.at.z - Math.cos(a) * d, yaw);
    put(J.arena.fighters[1], s.at.x + 300, s.at.z + 300);
    run(1);
    J.feeding.reel(m, s);
    run(0.3, 1 / 40);
    shot = { m, turn: way + (side === 'arriere' ? 0.85 : -0.85), k: m.evolution.size > 2 ? 0.95 : 1.2 };
    return frame();
  };
  for (const n of [3, 5, 10, 15, 20, 30]) for (const x of 'abcdefgh') scenes[`bras_t${n}${x}`] = () => { run(n / 10, 1 / 40); return frame(); };
  // De près : la tourelle, les vérins, la griffe. `bras_pres` suit la photo d'avant.
  scenes.bras_pres = () => {
    const { m, turn } = shot, { u } = m.plan;
    const g = m.grabbers[0];
    const c = g.group.localToWorld(g.elbow.clone().lerp(g.shoulder, 0.3));
    eye(c, 8 * u, m.yaw + turn, 2.2 * u, 38);
  };
  scenes.bras_griffe = () => {
    const { m, turn } = shot, { u } = m.plan;
    const g = m.grabbers[0];
    eye(g.group.localToWorld(g.hook.clone()), 5 * u, m.yaw + turn, 1.6 * u, 38);
  };
  // Deux bras, deux prises, et la machine qui roule.
  scenes.bras_deux = () => {
    party(['pattes', 'roues']);
    run(1);
    const me = J.arena.me;
    dress(me, { base: 'pattes', forms: ['A'], pieces: ['harpon', 'cheminees'] });
    run(4.5);
    const m = me.machine;
    const [s, t] = J.sites.list.filter((o) => o.state === 'free' && !o.heart && o.size <= 2 && o.half < 4);
    const yaw = sunAt() + 0.7;
    put(me, s.at.x - Math.sin(yaw + 1.3) * 19, s.at.z - Math.cos(yaw + 1.3) * 19, yaw);
    put(J.arena.fighters[1], s.at.x + 300, s.at.z + 300);
    // La deuxième prise, de l'autre côté.
    const p = m.position;
    t.at.set(p.x + Math.sin(yaw - 1.2) * 19, 0, p.z + Math.cos(yaw - 1.2) * 19);
    t.at.y = J.heightAt(t.at.x, t.at.z);
    t.group.position.copy(t.at);
    run(0.4);
    J.feeding.reel(m, s, 0);
    J.feeding.reel(m, t, 1);
    m.destination = new THREE.Vector3(p.x + Math.sin(yaw) * 60, 0, p.z + Math.cos(yaw) * 60);
    run(0.5, 1 / 40);
    shot = { m, turn: 0.25, k: 1.35 };
    return m.grabbers.length + ' bras ' + frame();
  };
})();
