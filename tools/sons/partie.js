// Injecté dans la page : joue de vraies scènes du jeu et rend tout le son qu'elles font, hors du temps réel.
(() => {
  const J = window.jeu, { THREE } = J;
  J.renderer.setAnimationLoop(null);
  J.renderer.setPixelRatio(0.1);
  // Rien à montrer, mais il faut garder les tailles : sans elles, la caméra n'est plus nulle part.
  document.body.style.visibility = 'hidden';
  const COLORS = ['#17b8ad', '#d9481f', '#d8b02a', '#6a4bbd'];
  /** Le même hasard à chaque fois : on compare un avant et un après. */
  let dice = 1;
  const roll = () => { dice = (dice + 0x6d2b79f5) | 0; let t = Math.imul(dice ^ (dice >>> 15), 1 | dice); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = roll;
  const run = (seconds, dt = 1 / 20) => { for (let t = 0; t < seconds; t += dt) J.step(dt); };
  const party = (bases, seed = 4242) => {
    J.choose(false);
    J.begin({ seed, me: 0, minutes: 20, seats: bases.map((base, id) => ({ id, name: ['Toi', 'Rouille', 'Suie', 'Clou'][id], color: COLORS[id], base, bot: id > 0, local: true, level: 1 })) });
    J.bots.auto = false;
    run(6);
  };
  const dress = (f, forms, pieces = [], shapes = []) => {
    const size = Math.min(3, forms.length + 1);
    f.evolution.wear({ base: f.base, forms, pieces: [['mitrailleuse', 1], ...pieces.map((p) => [p, size])], shapes: shapes.map((p) => [p, size]) });
    f.evolution.offers = [];
    f.machine.rebuild(true);
    if (f === J.arena.me) J.outfit();
    f.hull = f.sturdy;
    J.combat.of(f).safe = 0;
  };
  const put = (f, x, z, yaw = 0) => { f.machine.land(x, z, yaw); f.machine.destination = null; f.settle(); };
  /** Ma main sur l'avant, comme au clavier. */
  const press = (on) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyW', bubbles: true }));
  const FORMS = [[], ['A'], ['A', 'B']];
  /** Un terrain plat et vide : le milieu du lac de sel est dur, alors on prend le sable au départ. */
  const FLAT = [60, 60];
  const scenes = {};
  /** On roule seul, tranquillement. */
  for (const base of ['roues', 'chenilles', 'pattes']) scenes[`calme_${base}`] = { long: 24, set: () => { party([base, 'roues']); put(J.arena.fighters[1], -900, 900); J.headTo(J.landmarks.list[0]); run(2); } };
  scenes.calme_gros = { long: 24, set: () => { party(['chenilles', 'roues']); dress(J.arena.me, FORMS[2], ['canon']); put(J.arena.fighters[1], -900, 900); J.headTo(J.landmarks.list[0]); run(2); } };
  scenes.calme_arret = { long: 16, set: () => { party(['roues', 'roues']); put(J.arena.fighters[1], -900, 900); run(3); } };
  /** Je fonce dans quelqu'un. */
  const ram = (a, sa, b, sb, away = 46) => ({
    long: 8.5,
    set: () => {
      party([a, b]);
      const [me, foe] = J.arena.fighters;
      dress(me, FORMS[sa - 1]); dress(foe, FORMS[sb - 1]); run(3);
      put(me, FLAT[0], FLAT[1], 0); put(foe, FLAT[0], FLAT[1] + away + me.machine.plan.l / 2 + foe.machine.plan.l / 2, Math.PI / 2);
      run(0.4);
      for (const f of [me, foe]) J.combat.of(f).safe = 0;
    },
    still: true,
    each: (t) => press(t < 7 && !banc.hit),
  });
  scenes.choc_petits = ram('roues', 1, 'roues', 1);
  scenes.choc_moyens = ram('chenilles', 2, 'pattes', 2, 50);
  scenes.choc_geants = ram('chenilles', 3, 'chenilles', 3, 60);
  scenes.choc_ecrase = ram('chenilles', 3, 'roues', 1, 60);
  scenes.choc_pattes = ram('pattes', 3, 'roues', 3, 60);
  /** Quatre machines énormes qui se tirent dessus et se rentrent dedans. */
  scenes.bataille = { long: 30, set: () => {
    party(['chenilles', 'roues', 'pattes', 'chenilles']);
    J.arena.fighters.forEach((f, i) => { dress(f, FORMS[2], ['canon', 'flammes', 'boule', 'cheminees'].slice(0, 2 + (i % 3))); });
    run(2);
    J.arena.fighters.forEach((f, i) => put(f, FLAT[0] + Math.sin(i * 1.57) * 42, FLAT[1] + Math.cos(i * 1.57) * 42, i * 1.57 + Math.PI));
    J.bots.auto = true;
  }, each: () => { for (const f of J.arena.fighters) { f.hull = Math.max(f.hull, f.sturdy * 0.6); J.combat.of(f).safe = 0; } } };
  scenes.tempete = { long: 20, set: () => { party(['chenilles', 'roues']); put(J.arena.fighters[1], -900, 900); J.headTo(J.landmarks.list[0]); run(112, 0.1); } };
  /** De l'amarrage à la fin, avec mon capitaine qui reste planté là. */
  scenes.abordage = { long: 50, set: () => {
    party(['chenilles', 'roues']);
    const [me, foe] = J.arena.fighters;
    dress(me, FORMS[1], ['canon']); dress(foe, FORMS[1], ['reacteur']); run(3);
    const p = me.machine.position;
    put(foe, p.x + me.machine.plan.w + foe.machine.plan.w + 5, p.z + 2, me.machine.yaw);
    for (const f of [me, foe]) { f.purse = 1e5; for (const k of f === me ? ['abordeur', 'abordeur', 'abordeur', 'tireur', 'mecano'] : ['abordeur', 'tireur']) J.units.buy(f, k); }
    run(6);
    foe.hull = foe.sturdy * 0.28;
    J.assault.session.order(me, foe);
    let waited = 0;
    while (!J.assault.session.of(me) && waited < 40) { J.step(1 / 20); waited += 1 / 20; }
    if (!J.assault.session.of(me)) throw new Error('pas d’abordage');
  } };

  /** Le même, mais mon équipage tourne la vanne d'en face, puis elle se rend. */
  scenes.vanne = { ...scenes.abordage, long: 46, each: (t) => {
    const b = J.assault.session.of(J.arena.me);
    if (!b || b.end) return;
    b.moral[0] = Math.max(b.moral[0], 70);
    b.grip[1] = Math.max(0, Math.min(1, (t - 14) / 18));
    b.moral[1] = t > 36 ? 0 : Math.max(b.moral[1], 40);
  } };
  /** Contre un géant mort, puis contre un immeuble. */
  const wall = (find) => ({ long: 7, still: true, set: () => {
    party(['chenilles', 'roues']);
    const me = J.arena.me;
    dress(me, FORMS[1]); put(J.arena.fighters[1], -900, 900); run(2);
    const { x, z, r } = find();
    const d = r + me.machine.plan.handling.girth + 26;
    const a = Math.atan2(x, z);
    put(me, x - Math.sin(a) * d, z - Math.cos(a) * d, a);
    run(0.4);
  }, each: (t) => press(t < 6) });
  scenes.choc_geant_mort = wall(() => J.landmarks.list.filter((l) => !l.asleep && !l.taken).sort((a, b) => a.at.length() - b.at.length())[0].obstacle);
  scenes.choc_immeuble = wall(() => { const b = J.buildings.list.filter((o) => !o.down).sort((p, q) => p.at.length() - q.at.length())[0]; return { x: b.at.x, z: b.at.z, r: b.r }; });

  /** Des coups choisis, sans rien autour : `[seconde, son, mètres, force, vitesse]`, et l'endroit où l'on est. */
  const parade = (zone, list, long) => ({ long, bare: zone, set: () => { party(['roues', 'roues']); }, list });
  scenes.lointain = parade('', [[0.2, 'explosion', 8], [4, 'explosion', 90], [8, 'explosion', 220], [12, 'explosion', 450], [16.5, 'canon', 8], [20, 'canon', 180], [24, 'canon', 400]], 28);
  scenes.faille = parade('faille', [[0.2, 'canon', 8], [5, 'explosion', 60], [10, 'choc_2', 20]], 15);
  /** Le pire : vingt-quatre gros coups au même instant, tout contre l'oreille. */
  scenes.vingt = parade('faille', ['canon', 'bordee', 'explosion', 'destruction', 'choc_3', 'choc_2', 'choc_1', 'coque', 'plie', 'debris', 'mur_choc', 'maillons', 'jantes', 'verins', 'coup', 'ecroulement', 'geant_craque', 'fente', 'retombee', 'devore', 'fissure', 'rafale', 'impact', 'bloc'].map((id) => [0.2, id, 5]), 7);
  /** Les mêmes chocs, plusieurs fois : jamais deux pareils. */
  scenes.variantes = parade('', [...Array(12)].map((_, i) => [0.2 + 3.4 * i, 'choc', 6, 0.5 + 0.12 * (i % 4), 1 + (i / 4 | 0)]), 41);

  const code = (ctx) => {
    const out = [0, 1].map((c) => { const x = ctx.getChannelData(c), y = new Int16Array(x.length); for (let i = 0; i < x.length; i++) y[i] = Math.round(Math.max(-1, Math.min(1, x[i])) * 32767); return y; });
    return out.map((y) => { const b = new Uint8Array(y.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  };
  const RATE = 48000;
  const [BOTS, GUNS] = J.guns ??= [J.bots.update.bind(J.bots), J.combat.turrets.update.bind(J.combat.turrets)];
  window.banc = {
    J, scenes, party, run, dress, put, hit: 0, log: [],
    async take(name, { music = 0.7, noise = 0.7, long } = {}) {
      const s = scenes[name];
      if (!s) throw new Error('scène inconnue ; il y a : ' + Object.keys(scenes).join(', '));
      dice = 77;
      // Personne ne pense ni ne tire : on n'entend que le choc.
      J.bots.update = s.still ? () => {} : BOTS;
      J.combat.turrets.update = s.still ? () => J.combat.turrets.aims.clear() : GUNS;
      const { sound } = J;
      sound.open(new OfflineAudioContext(2, 128, RATE));
      const { volume } = banc;
      volume?.setMusic(music); volume?.setNoise(noise);
      await s.set();
      banc.hit = 0; banc.log = [];
      const seconds = long ?? s.long;
      const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE);
      sound.open(ctx);
      sound.held = false;
      if (!volume) { sound.mixer.tune(music); sound.mixer.sounds(noise); }
      press(false);
      const { play } = sound.mixer;
      let voices = 0;
      sound.mixer.play = (id, o) => { const v = play.call(sound.mixer, id, o); if (v) banc.log.push([+ctx.currentTime.toFixed(2), id, +(o?.gain ?? 1).toFixed(2)]); voices = Math.max(voices, sound.mixer.live.length); return v; };
      const DT = 1 / 30;
      let ms = 0;
      const beat = (k) => ctx.suspend(k * DT).then(() => {
        const t = performance.now();
        if (s.list) {
          // La table seule : le jeu n'avance pas.
          const m = sound.mixer, e = m.where, now = k * DT;
          if (k === 1) m.around(s.bare);
          for (const [at, id, far, gain = 1, size = 1] of s.list) if (at > now - DT && at <= now) {
            const spot = { x: e.x + far * 0.3, y: e.y, z: e.z + far };
            const gear = ['maillons', 'jantes', 'verins'][Math.floor(Math.random() * 3)];
            if (id === 'choc') sound.crashes.clash({ at: spot, force: gain, big: size, small: Math.max(1, size - (at % 2 > 1 ? 1 : 0)), gear: [gear, gear], horn: false, wave: false });
            else m.play(id, { at: spot, gain });
          }
        } else {
          s.each?.(k * DT);
          J.step(DT);
          if (k % 4 === 0) J.scene.updateMatrixWorld();
          sound.hold(false);
        }
        if (banc.watch) banc.log.push([+(k * DT).toFixed(2), banc.watch()]);
        ms += performance.now() - t;
        if ((k + 1) * DT < seconds - 0.01) beat(k + 1);
        ctx.resume();
      });
      beat(1);
      const t = performance.now();
      const buffer = await ctx.startRendering();
      return { voies: code(buffer), rate: RATE, log: banc.log, note: `rendu ${Math.round(performance.now() - t)} ms dont jeu ${Math.round(ms)}, ${voices} voix au plus, ${sound.mixer.dropped} refusées, pannes ${sound.faults}, musique ${JSON.stringify(sound.music.tally)}` };
    },
  };
  if (!J.heard) J.arena.on('hurt', ({ cause, amount, who, by }) => { if (cause === 'choc') { banc.hit++; banc.log.push([+(J.sound.mixer?.now ?? 0).toFixed(2), `CHOC ${by}>${who} ${amount} sur ${Math.round(J.arena.fighter(who).sturdy)}`]); } });
  J.heard = true;
})();
