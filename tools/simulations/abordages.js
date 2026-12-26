// Joue des abordages en série, sans rien dessiner. Lancé par abordages.sh ; rend une ligne par combat.
(() => {
  const J = window.jeu;
  J.renderer.setAnimationLoop(null);
  document.body.style.display = 'none';
  const mute = (o, ...names) => { for (const n of names) if (o?.[n]) o[n] = () => {}; };
  mute(J.stage.particles, 'update', 'emit', 'spark'); mute(J.sound, 'update'); mute(J.hud, 'update'); mute(J.stage, 'dust', 'shake'); mute(J.units.look, 'update'); mute(J.choice, 'update'); mute(J.terrain, 'print', 'furrow', 'look'); mute(J.assault.ties, 'update');
  for (const p of J.parts) if (['Abilities', 'Chart', 'Dial', 'Rush', 'Guide', 'Scree', 'Wayside'].includes(p.constructor.name)) mute(p, 'update');
  // Seule la caisse de chaque machine bouge pour les règles : pas la peine de replacer toutes ses tôles à chaque pas.
  let deep = false;
  const whole = J.THREE.Object3D.prototype.updateMatrixWorld;
  const light = (o) => { if (o.__light) return; o.__light = true; o.updateMatrixWorld = function (force) { if (deep || force) return whole.call(this, force); if (this.matrixAutoUpdate) this.updateMatrix(); if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix); }; };
  const lighten = () => { light(J.rival.body); for (const f of J.arena.fighters) { light(f.machine.body); for (const c of f.machine.carts) light(c.body); } };
  const KITS = {
    chenilles: [{ pieces: ['coffre'] }, { forms: ['A'], pieces: ['canon', 'cheminees', 'pics'] }, { forms: ['A', 'B'], pieces: ['canon', 'donjon', 'wagon', 'pics', 'chaudiere'] }],
    roues: [{ pieces: ['camion'] }, { forms: ['B'], pieces: ['reacteur', 'flammes', 'enseigne'] }, { forms: ['A', 'A'], pieces: ['reacteur', 'avion', 'bidonville', 'canon'] }],
    pattes: [{ pieces: ['bidonville'] }, { forms: ['A'], pieces: ['cloche', 'vigie', 'acide'] }, { forms: ['B', 'B'], pieces: ['bidonville', 'grandroue', 'canon', 'orgue'] }],
  };
  const NAMES = Object.keys(KITS), CREW = [4, 8, 12], HANDS = ['abordeur', 'tireur', 'abordeur', 'mecano'];
  const rand = (n) => Math.floor(Math.random() * n);
  const dress = (f, { forms = [], pieces = [] }) => {
    const size = forms.length + 1;
    f.evolution.wear({ base: f.base, forms, pieces: [['mitrailleuse', 1], ...pieces.map((p) => [p, size])], shapes: [] });
    f.evolution.offers = []; f.machine.rebuild(); f.hull = f.sturdy;
  };
  const run = (s) => { for (let t = 0; t < s; t += 1 / 20) J.step(1 / 20); };
  /** `sizes` : tailles de l'attaquant et de l'abordé ; `full` : part de leurs places remplies ; `bold` : l'abordé est debout. */
  window.bout = ({ sizes, full = [0.7, 0.7], bold = false, levels = [1, 1] }) => {
    const bases = [NAMES[rand(3)], NAMES[rand(3)]];
    J.choose(false); J.bots.auto = true;
    J.begin({ seed: 1 + rand(1e6), me: 0, minutes: 20, seats: bases.map((base, id) => ({ id, name: 'AB'[id], color: ['#17b8ad', '#d9481f'][id], base, bot: id > 0, local: true, level: levels[id] })) });
    run(0.5);
    const [a, b] = J.arena.fighters;
    dress(a, KITS[bases[0]][sizes[0] - 1]); dress(b, KITS[bases[1]][sizes[1] - 1]);
    run(4.5); lighten(); deep = true; J.scene.updateMatrixWorld(true); deep = false;
    // Au calme : ni robots, ni Titan, ni tirs.
    const quiet = J.bots.update; J.bots.update = () => {};
    const p = a.machine.position;
    b.machine.land(p.x + a.machine.plan.w + b.machine.plan.w + 5, p.z + 2, a.machine.yaw); b.settle();
    for (const f of [a, b]) { f.machine.destination = null; f.purse = 1e6; const n = Math.round(CREW[f.evolution.size - 1] * full[f === a ? 0 : 1]); for (let i = 0; i < n; i++) J.units.hire(f, HANDS[i % 4]); }
    run(2);
    const s = J.assault.session, crew = [a, b].map((f) => J.units.aboard(f).total);
    let end = null; const off = { on: true }, t0 = performance.now();
    J.arena.on('reddition', (d) => { if (off.on) end = d; });
    b.hull = b.sturdy * (bold ? 0.8 : 0.28);
    if (!bold) J.arena.tell('kneel', { who: b.id, by: a.id });
    let t = 0, no = '';
    while (!s.of(a) && t < 25) { if (!s.hunting(a)) no = s.order(a, b); a.hull = Math.max(a.hull, a.sturdy * 0.8); J.step(1 / 20); t += 1 / 20; }
    const o = s.of(a);
    if (!o) { off.on = false; J.bots.update = quiet; return { sizes, bold, no: no || 'pas de prise', gap: +J.units.gap(a, b).toFixed(1), state: [J.combat?.running?.(), a.alive, b.alive] }; }
    let k = 0; const low = [100, 100];
    while (!end && k < 110) { J.step(1 / 20); k += 1 / 20; for (const i of [0, 1]) low[i] = Math.min(low[i], o.moral[i]); }
    off.on = false; J.bots.update = quiet;
    return { ms: Math.round(performance.now() - t0), sizes, bold, full, bases, levels, crew, won: end?.won, why: end?.why ?? 'rien', dur: +k.toFixed(1), moral: o.moral.map(Math.round), leak: o.leaking, grip: o.grip };
  };
})();
