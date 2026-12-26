// Même épave, trois outils. Le point de vue est à hauteur du crochet.
(() => {
  const { J, scenes, party, put, eye, run, sunAt } = window.studio;
  for (const base of ['chenilles', 'roues', 'pattes']) scenes['prise_' + base] = () => {
    party([base, 'roues']);
    run(8);
    const a = sunAt() + 0.95;
    const s = J.sites.list.find(s => s.size === 1 && s.state === 'free' && !s.heart &&
      J.player.obstacles.every(o => Math.hypot(o.x - s.at.x - 14 * Math.sin(a), o.z - s.at.z - 14 * Math.cos(a)) > o.r + 10));
    const p = s.at.clone();
    put(J.arena.me, p.x + 14 * Math.sin(a), p.z + 14 * Math.cos(a), a + Math.PI);
    run(0.4);
    if (Math.hypot(J.player.position.x - p.x, J.player.position.z - p.z) > 16) throw new Error('Machine éloignée de la prise');
    J.feeding.reel(J.player, s);
    run(0.85, 1 / 40);
    const focus = p.clone().lerp(J.player.body.position, 0.25);
    focus.y += s.tall * 0.6;
    eye(focus, 13, a - 1.42, 3.8, 41);
    const m = J.feeding.meals[0];
    return [m?.phase, m?.pin?.toArray().map(x => x.toFixed(2)).join(' / ')].join(' ');
  };
})();
