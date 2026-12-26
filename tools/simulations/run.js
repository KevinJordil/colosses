// Joue les parties que donne le collecteur, l'une après l'autre, sans rien dessiner.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  while (!window.jeu) await sleep(200);
  const J = jeu, { arena } = J;
  J.renderer.setAnimationLoop(null);
  J.renderer.setPixelRatio(0.1);
  // La page ne montre rien : ni mise en page, ni animation.
  document.body.style.display = 'none';
  const COLORS = ['#17b8ad', '#d9481f', '#d8b02a', '#6a4bbd', '#4f8f2f', '#b0407f'];
  const DT = 1 / 20;
  // Tout ce qui ne sert qu'aux yeux et aux oreilles : sans effet sur les règles, et la moitié du temps de calcul.
  const mute = (o, ...names) => { for (const n of names) if (o?.[n]) o[n] = () => {}; };
  mute(J.stage.particles, 'update', 'emit', 'spark');
  mute(J.sound, 'update');
  mute(J.hud, 'update');
  mute(J.stage, 'dust', 'shake');
  mute(J.rig, 'solve');
  mute(J.units.look, 'update');
  mute(J.choice, 'update');
  mute(J.terrain, 'print', 'furrow');
  for (const p of J.parts) if (['Abilities', 'Chart', 'Dial', 'Rush', 'Guide', 'Scree', 'Wayside'].includes(p.constructor.name)) mute(p, 'update');
  // Chaque machine recalculait à chaque pas la place de toutes ses tôles. Ici, sa caisse suffit : ce qui sert aux règles demande sa place au moment voulu.
  let deep = false;
  const whole = J.THREE.Object3D.prototype.updateMatrixWorld;
  const light = (o) => {
    if (o.__light) return;
    o.__light = true;
    o.updateMatrixWorld = function (force) {
      if (deep || force) return whole.call(this, force);
      if (this.matrixAutoUpdate) this.updateMatrix();
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix);
    };
  };
  const lighten = () => { light(J.rival.body); for (const f of arena.fighters) { light(f.machine.body); for (const c of f.machine.carts) light(c.body); } };
  const settleAll = () => { deep = true; J.scene.updateMatrixWorld(); deep = false; };
  // Les mécanos du décor : ils ne réparent rien pour de vrai (l'équipage recruté, lui, est dans units).
  const still = () => mute(Object.getPrototypeOf(arena.fighters[0].machine.crew), 'update');
  let R = null, clock = () => 0;
  const add = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
  const sizeOf = (id) => arena.fighter(id)?.evolution.size ?? 0;
  const tap = (k, f) => arena.on(k, (d) => { if (R) f(d); });
  tap('hurt', ({ who, by, amount, cause, zone }) => { add(R.dmg, cause, amount); add(R.dealt[by] ??= {}, cause, amount); add(R.taken, who, amount / (arena.fighter(who)?.sturdy ?? 1)); if (zone && zone !== 'coque') add(R.n, 'zone_' + (zone === 'train' ? 'train' : 'tourelle')); if (!R.first) R.first = clock(); });
  tap('down', ({ who, by, cause, scrap }) => { const s = arena.fighter(who); R.downs.push({ t: Math.round(clock()), who, by, cause, sw: s.evolution.size, sb: sizeOf(by), ww: Math.round(s.weight), wb: Math.round(arena.fighter(by)?.weight ?? 0), scrap: Math.round(scrap ?? 0), lead: J.match.leader?.id === who }); });
  for (const k of ['split', 'devour', 'shell', 'rob', 'robbed', 'broken', 'reborn', 'frenzy', 'crack', 'smoke', 'grease', 'clash', 'swing']) tap(k, (d) => { add(R.n, k); if (k === 'split') add(R.splits, d.by); if (k === 'clash') add(R.n, d.what); if (k === 'swing') add(R.n, d.kind ?? 'bras'); });
  tap('taken', ({ key, who }) => { const [kind, id] = key.split(':'); const heart = kind === 'site' && J.sites.list[Number(id)]?.heart; add(R.took[who] ??= {}, heart ? 'coeur' : kind === 'site' ? 'epave' : kind); });
  // Combat en trois temps : canonnade, grappins, abordage.
  const PATHS = await (await fetch('/tables.json')).json();
  const open = new Map();
  tap('kneel', ({ who, by }) => { R.knees.push([Math.round(clock()), who, by, Math.round(heat[who] ?? 0)]); heat[who] = 0; });
  tap('jet', ({ by, who, n }) => { add(R.n, 'jet'); const k = by + '>' + who; if (!cast.has(k)) cast.set(k, clock()); });
  tap('lache', ({ why }) => add(R.n, 'lache_' + why));
  tap('amarre', ({ by, who, bold, far }) => { const k = by + '>' + who; open.set(k, { t: clock(), bold, far, throwing: +(clock() - (cast.get(k) ?? clock())).toFixed(1), crew: [J.units.aboard(arena.fighter(by)).total, J.units.aboard(arena.fighter(who)).total], size: [sizeOf(by), sizeOf(who)] }); cast.delete(k); });
  tap('reddition', ({ by, who, won, why }) => { const o = open.get(by + '>' + who); if (o) R.bouts.push({ ...o, t: Math.round(o.t), dur: +(clock() - o.t).toFixed(1), by, who, won, why }); open.delete(by + '>' + who); });
  tap('sort', ({ by, what, stake, pieces }) => { add(R.n, 'sort_' + what); R.sorts.push([Math.round(clock()), by, what, stake, pieces?.length ?? 0]); });
  const cast = new Map(); let heat = {};
  const pathOf = (o) => PATHS[o.id] ?? null;

  // D'où vient la ferraille : on regarde qui appelle, une fois sur douze.
  let tick = 0;
  const NAMES = [['forage', 'sable'], ['graze', 'sable'], ['Graze', 'sable'], ['swallow', 'epaves'], ['Feeding', 'epaves'], ['feast', 'carcasse'], ['devour', 'carcasse'], ['gobble', 'carcasse'], ['nurse', 'rejetons'], ['Chores', 'tourelles'], ['Buildings', 'batiments'], ['knock', 'ruines'], ['others', 'ruines'], ['Units', 'equipage'], ['Powers', 'transformation'], ['Combat', 'combat'], ['trigger', 'tir'], ['bring', 'robots']];
  const watch = (f) => {
    const e = f.evolution; if (e.__w) return; e.__w = true;
    const { gain, choose, recover } = e;
    e.gain = function (scrap, family, points) { const before = e.earned; gain.call(e, scrap, family, points); if (R && ++tick % 12 === 0) { const s = new Error().stack; const hit = NAMES.find(([n]) => s.includes(n)); add(R.from, hit ? hit[1] : 'autre', (e.earned - before) * 12); if (!hit && R.odd.length < 3) R.odd.push(s.split('\n').slice(1, 6).map((l) => l.trim().slice(3, 60)).join('<')); } };
    e.recover = function (scrap) { if (R) add(R.from, 'carcasse', scrap); recover.call(e, scrap); };
    e.choose = function (i) { if (R?.job.random) i = Math.floor(Math.random() * e.offers.length); const want = R?.job.seats[f.id]?.path; const j0 = e.offers.findIndex((o) => o.against); if (want && j0 >= 0 && Math.random() < 0.5) i = j0; else if (want) { const j = e.offers.findIndex((o) => pathOf(o) === want); if (j >= 0) i = j; } const seen = e.offers.map((o) => o.id ?? o.form); const offer = choose.call(e, i); if (R && offer) R.picks.push([f.id, Math.round(clock()), offer.kind, offer.id ?? offer.form, seen]); return offer; };
  };

  // Celui de l'écran relâche aussi sa bordée : sans ça, il visait toute la partie.
  const loose = () => { const me = arena.fighters[0], b = J.combat.salvo.of(me); if (b.held !== null && b.held > (b.until || 0.8)) J.combat.salvo.release(me); };
  // Une version à l'essai sans refaire le jeu : { "PATHS.ogre.tiers.0.boost.hull": 0.1 }. Tout revient en place à la partie d'après.
  const kept = new Map();
  const tune = (set = {}) => {
    const at = (path) => { const keys = path.split('.'), last = keys.pop(); return [keys.reduce((o, k) => o[k], J.rules), last]; };
    for (const [path, v] of kept) { const [o, k] = at(path); o[k] = v; }
    kept.clear();
    for (const [path, v] of Object.entries(set)) { const [o, k] = at(path); kept.set(path, o[k]); o[k] = v; }
  };
  const party = async (job) => {
    J.choose(false); J.bots.auto = true;
    J.begin({ seed: job.seed, me: 0, minutes: job.minutes, seats: job.seats.map((s, id) => ({ id, name: s.name, color: COLORS[id], base: s.base, bot: id > 0, local: true, level: s.level })) });
    still(); clock = () => J.stage.time;
    open.clear(); cast.clear(); heat = {}; let lastBeat = -1, was = {}, move = {}, calm = 0, worst = 0, leads = 0, leader = null, quiet = {}, t0 = performance.now(), i = 0;
    const limit = job.cut ?? job.minutes * 60 + 20;
    while (!J.match.result && J.stage.time < limit) {
      // Une mort au hasard, dévorée par le plus lourd des autres : ce que coûte la mort elle-même, sans mêler la faiblesse de qui meurt d'habitude.
      if (job.fell && !R.felled && J.stage.time >= job.fell.t) {
        const f = arena.fighters[job.fell.who], by = arena.fighters.filter((o) => o !== f && o.alive).sort((a, b) => b.weight - a.weight)[0];
        if (f.alive && by && !J.assault.session.of(f) && !J.assault.session.of(by)) {
          R.felled = { t: Math.round(J.stage.time), who: f.id, by: by.id, before: arena.fighters.map((o) => [Math.round(o.weight), o.evolution.size]) };
          J.combat.finish(f, by.id);
        }
      }
      J.step(DT); loose();
      if (i++ % 8 === 0) { lighten(); settleAll(); }
      if (i % 10 === 0) {
        for (const f of arena.fighters) {
          watch(f);
          const b = J.bots.brains.get(f); if (b) add(R.moods, f.alive ? b.mood : 'mort', 0.5);
          const hot = J.combat.firing.has(f) || [...J.combat.firing].some(([, p]) => p === f);
          const p = f.machine.position, w = was[f.id]; const m = (move[f.id] ??= { far: 0, t: 0, steam: 0, stuck: 0, still: 0, worst: 0 });
          if (w && f.alive) { const d = Math.hypot(p.x - w[0], p.z - w[1]); if (d < 40) { m.far += d; m.t += 0.5; m.steam += f.machine.steam > 0.6 ? 0.5 : 0; const moored = !!J.assault.session.of(f); m.still = d < 0.15 && !moored ? m.still + 0.5 : 0; m.worst = Math.max(m.worst, m.still); } }
          was[f.id] = [p.x, p.z]; if (!Number.isFinite(f.hull + f.weight + f.purse + p.x + p.z)) add(R.n, 'NaN');
          if (hot) heat[f.id] = (heat[f.id] ?? 0) + 0.5;
          const q = (quiet[f.id] ??= { now: 0, worst: 0, hot: 0, fights: 0, was: 0, busy: 0 });
          if (hot) { q.hot += 0.5; if (q.now > 8) q.fights++; q.worst = Math.max(q.worst, q.now); q.now = 0; } else if (f.alive) q.now += 0.5;
        }
        if (J.match.leader && J.match.leader !== leader) { leader = J.match.leader; leads++; R.leads.push([Math.round(J.stage.time), leader.id]); }
      }
      const m = Math.floor(J.stage.time / 60);
      if (m !== lastBeat) { lastBeat = m; R.line.push(arena.fighters.map((f) => [Math.round(f.weight), f.evolution.size, f.evolution.level, Math.round(f.purse)])); }
      if (i % 200 === 0) { await breathe(); }
    }
    R.wall = Math.round(performance.now() - t0);
    R.end = Math.round(J.stage.time);
    R.stuck = J.assault.session.bouts.filter((b) => b.t > 130).length; R.rank = [...arena.fighters].sort((a, b) => b.weight - a.weight).map((f) => f.id);
    R.men = arena.fighters.map((f) => { const b = J.bots.brains.get(f); return { id: f.id, base: f.base, who: b?.persona.id, level: job.seats[f.id].level, weight: Math.round(f.weight), size: f.evolution.size, lvl: f.evolution.level, kit: f.evolution.kit, alive: f.alive, quiet: quiet[f.id], move: Object.fromEntries(Object.entries(move[f.id] ?? {}).map(([k, v]) => [k, Math.round(v)])), tally: { ...f.evolution.tally }, path: job.seats[f.id].path ?? null, stall: +(b?.stall ?? 0).toFixed(1), rescues: b?.rescues, crew: J.units.aboard(f).total, purse: Math.round(f.purse) }; });
  };

  const duel = async (job) => {
    J.choose(false); J.bots.auto = false;
    J.begin({ seed: job.seed, me: 0, minutes: 20, seats: job.seats.map((s, id) => ({ id, name: s.name, color: COLORS[id], base: s.base, bot: id > 0, local: true, level: s.level })) });
    still(); for (let i = 0; i < 90; i++) J.step(DT);
    J.bots.auto = true;
    const [a, b] = arena.fighters;
    job.seats.forEach((s, i) => { const f = arena.fighters[i]; f.evolution.wear({ base: f.base, forms: s.forms, pieces: s.pieces, shapes: s.shapes }); f.evolution.offers = []; f.machine.rebuild(true); f.feeding.rebase(f.machine); f.hull = f.sturdy; f.purse = 0; f.weight = [30, 700, 3000][s.forms.length]; J.combat.of(f).safe = 0; });
    a.machine.land(0, 0, 0); b.machine.land(0, 60 + 14 * job.size, Math.PI);
    open.clear(); cast.clear(); heat = {};
    job.seats.forEach((s, i) => (s.crew ?? []).forEach((k) => J.units.hire(arena.fighters[i], k)));
    // Un joueur qui harcèle : il garde `kite` mètres entre les deux, hors de portée des tourelles, et tire lui-même au poste de tir
    // (deux balles sur trois touchent, et l'arme refroidit quatre secondes sur dix). L'autre joue comme il veut : il mange, il fuit ou il se retourne.
    const kiter = job.kite ? arena.fighters[job.seats.findIndex((s) => s.path === job.by)] : null;
    if (kiter) {
      const foe = kiter === a ? b : a, m = kiter.machine, e = foe.machine;
      let turn = 1, near = 0;
      J.bots.brains.set(kiter, { stall: 0, seen: new Map(), update(dt) {
        const gap = J.combat.near.gapOf(m, e), dx = m.position.x - e.position.x, dz = m.position.z - e.position.z, d = Math.hypot(dx, dz) || 1;
        // Trop près, il file droit à l'opposé ; à la bonne distance, il tourne autour ; et il ne sort pas du désert.
        const flee = J.THREE.MathUtils.clamp((job.kite + 12 - gap) / 24, -1, 1), out = Math.hypot(m.position.x, m.position.z) > 420;
        if (out && !near) { turn = -turn; near = 1; } else if (!out) near = 0;
        // Autour de lui, toujours du côté de son dos.
        const off = J.combat.soft(e, m.position, m) > 1 ? 0 : 1; if (!out && off) turn = Math.sin(Math.atan2(dx, dz) - e.yaw) > 0 ? 1 : -1;
        const x = (dx / d) * flee + (dz / d) * turn * off * (1 - Math.abs(flee)) - (out ? m.position.x / 420 : 0), z = (dz / d) * flee - (dx / d) * turn * off * (1 - Math.abs(flee)) - (out ? m.position.z / 420 : 0);
        m.facing = null; m.destination = new J.THREE.Vector3(m.position.x + x * 60, 0, m.position.z + z * 60);
        m.calm();
        if (gap < J.combat.gunner.reach(m.plan.u) && !R.knees.length) {
          const one = J.combat.gunner.sting?.(kiter, foe, d) ?? ([3, 5.4, 8.8][m.plan.size - 1] * 1.4 / 11) * J.combat.soft(e, m.position, m);
          J.combat.hurt(foe, kiter.id, one * 11 * 0.61 * 0.67 * dt, null, 'balles');
          add(R.n, 'feu', dt);
        }
        if (J.combat.salvo.ready(kiter)) J.combat.salvo.order(kiter, 1.3);
        add(R.n, 'dos', J.combat.soft(e, m.position, m) > 1 ? dt : 0); add(R.n, 'recul', gap * dt);
      } });
    }
    let t = 0; clock = () => t; const t0 = performance.now(); let i = 0;
    while (t < (kiter ? 150 : 260) && !R.downs.length && !R.bouts.length) {
      t += DT;
      for (const [f, o] of [[a, b], [b, a]]) {
        f.evolution.offers = []; const br = J.bots.brains.get(f); if (!br || kiter) { br?.seen.set(o.id, { x: o.machine.position.x, z: o.machine.position.z, at: J.stage.time, threat: 0.5 }); continue; }
        br.mood = 'chasse'; br.prey = o; br.until = 1e9; br.seen.set(o.id, { x: o.machine.position.x, z: o.machine.position.z, at: J.stage.time, threat: 0.5 });
        if (!R.knees.length) br.think = 9;
        if (J.combat.firing.get(f) === o || J.combat.firing.get(o) === f) heat[f.id] = (heat[f.id] ?? 0) + DT;
      }
      J.step(DT); loose(); if (i++ % 8 === 0) { lighten(); settleAll(); } if (i % 200 === 0) await breathe();
    }
    R.wall = Math.round(performance.now() - t0); R.end = +t.toFixed(1); if (kiter) R.kiter = kiter.id;
    R.men = [a, b].map((f) => ({ id: f.id, base: f.base, hull: +(f.hull / f.sturdy).toFixed(2), alive: f.alive }));
  };

  let played = 0;
  const errors = []; addEventListener('error', (e) => errors.push(e.message));
  for (;;) {
    const job = await (await fetch('/next', { method: 'POST' })).json();
    if (!job) break;
    R = { job, dmg: {}, dealt: {}, taken: {}, n: {}, downs: [], took: {}, from: {}, odd: [], picks: [], moods: {}, line: [], leads: [], splits: {}, first: 0, knees: [], bouts: [], sorts: [] };
    tune(job.tune);
    try { await (job.kind === 'duel' ? duel : party)(job); } catch (e) { R.crash = String(e.stack ?? e).slice(0, 400); }
    R.errors = errors.splice(0).slice(0, 3); R.faults = [...(J.faults?.entries?.() ?? [])].slice(0, 5).map(String);
    const done = R; R = null;
    await fetch('/done', { method: 'POST', body: JSON.stringify(done) });
    // Une page qui enchaîne trop de parties garde des restes en mémoire : on repart d'une page neuve.
    if (++played >= 10) return location.reload();
  }
  document.title = 'fini';
})();
