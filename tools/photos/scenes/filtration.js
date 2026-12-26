// Comparaison du trajet de la matière sur les trois châssis, en marche.
(() => {
  const { J, scenes, run, eye, sunAt } = window.studio;
  for (const base of ['chenilles', 'roues', 'pattes']) {
    scenes['filtre_' + base] = () => {
      scenes[base + '1']();
      J.setView('commander');
      J.headTo(J.landmarks.list[2]);
      run(7);
      const m = J.player, s = m.sifter;
      const center = s.contact.clone().lerp(m.body.position, 0.36);
      center.y += s.radius * 1.75;
      const side = Math.sin(sunAt() - m.yaw) < 0 ? -1 : 1;
      eye(center, Math.max(s.width * 1.65, m.plan.l * 1.95), m.yaw + side * 1.02, s.radius * 4.2, 40);
      return [m.speed, s.flow, s.discharge, s.metal].map(v => v.toFixed(2)).join(' / ');
    };
  }
})();
