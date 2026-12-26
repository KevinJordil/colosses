// Les scènes où l'on juge l'écran : ma vie, la leur, ce qui va se passer. Injecté après plateau.js, photographié par ecran.mjs.
(() => {
  const { J, scenes, party, dress, put } = window.studio;
  const ecrans = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const KITS = {
    /** Les trois gestes à la fois : sprint, saut, plongée. */
    tout: { base: 'roues', forms: ['A'], pieces: ['reacteur', 'canon'], shapes: ['ciseaux', 'foreuse'] },
    chenilles1: { base: 'chenilles' }, roues1: { base: 'roues' }, pattes1: { base: 'pattes' },
    chenilles2: { base: 'chenilles', forms: ['A'], pieces: ['canon', 'cheminees', 'pics'] },
    roues2: { base: 'roues', forms: ['B'], pieces: ['reacteur', 'flammes', 'enseigne'] },
    pattes2: { base: 'pattes', forms: ['A'], pieces: ['cloche', 'vigie', 'acide'] },
    chenilles3: { base: 'chenilles', forms: ['A', 'B'], pieces: ['canon', 'donjon', 'wagon', 'pics', 'chaudiere'], shapes: ['machoires'] },
    pattes3: { base: 'pattes', forms: ['A', 'B'], pieces: ['cloche', 'vigie', 'acide', 'canon'] },
    roues3: { base: 'roues', forms: ['A', 'A'], pieces: ['reacteur', 'avion', 'canon'], shapes: ['geantes'] },
  };
  const go = (seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) J.step(dt); };
  const key = (code, down = true) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: '' }));
  const drop = () => { for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'Space']) key(c, false); };
  /** Une partie déjà lancée, sans pilotes : chacun reste où on le pose. `kits` : le mien d'abord. */
  const table = (kits) => {
    drop();
    if (J.view === 'seat') { J.setView('commander'); document.body.classList.remove('seated', 'locked'); document.querySelector('#seat').hidden = true; }
    party(kits.map((k) => KITS[k].base));
    J.bots.update = () => {};
    go(1);
    J.arena.fighters.forEach((f, i) => dress(f, KITS[kits[i]]));
    // Le compte à rebours, et l'abri du départ.
    go(9, 1 / 15);
    for (const f of J.arena.fighters) J.combat.of(f).safe = 0;
    return J.arena.fighters;
  };
  /** Pose l'adversaire à `gap` mètres bord à bord, dans la direction `turn` (0 : droit devant moi), tourné de `face` par rapport à moi. */
  const facing = (me, foe, gap, turn = 0, face = Math.PI) => {
    const { near } = J.combat, m = me.machine;
    const d = gap + near.bulkOf(m) + near.bulkOf(foe.machine);
    put(foe, m.position.x + Math.sin(m.yaw + turn) * d, m.position.z + Math.cos(m.yaw + turn) * d, m.yaw + face);
  };
  const share = (f, k) => { f.hull = f.sturdy * k; };

  /** Le corps à corps, geste par geste. `foe` à 8 mètres, de face. */
  const ring = (kits = ['chenilles2', 'roues2']) => { const [me, foe] = table(kits); facing(me, foe, 8, 0.12, Math.PI); go(1); return [me, foe, J.combat.fists]; };
  ecrans.boxe = () => { ring(); };
  ecrans.rapide = () => { const [me, , f] = ring(); f.press(me); f.release(me); go(0.22); };
  ecrans.arme = () => { const [me, , f] = ring(); f.press(me); go(1.3); };
  ecrans.lourd = () => { const [me, , f] = ring(); f.press(me); go(1.2); f.release(me); go(0.2); };
  ecrans.ilarme = () => { const [, foe, f] = ring(); f.press(foe); go(0.9); };
  ecrans.garde = () => { const [me, , f] = ring(); f.guard(me, true); go(0.6); };
  ecrans.ilgarde = () => { const [me, foe, f] = ring(); f.guard(foe, true); go(0.5); f.press(me); f.release(me); go(0.5); };
  ecrans.casse = () => { const [me, foe, f] = ring(); J.arena.tell('split', { who: foe.id, by: me.id }); go(0.8); f.press(me); go(1); };
  ecrans.petits = () => { const [me, foe, f] = ring(['roues1', 'pattes1']); f.press(foe); go(0.9); f.press(me); f.release(me); go(0.2); };
  ecrans.gros = () => { const [me, , f] = ring(['chenilles3', 'pattes3']); f.press(me); go(1.3); };
  ecrans.gestes = () => { ring(['tout', 'roues2']); };
  ecrans.aborde = () => { const [me, foe] = ring(); share(foe, 0.31); J.combat.hurt(foe, me.id, foe.sturdy * 0.1, null, 'choc'); go(1); };

  /** Le retour, une taille en dessous, et la vengeance écrite sur celui qui m'a eu. */
  ecrans.revenu = () => {
    const [me, foe] = ring();
    me.weight = 2000;
    J.combat.die(me, foe.id, 'obus');
    go(9);
    const p = me.machine.position;
    foe.machine.land(p.x + Math.sin(me.machine.yaw) * 45, p.z + Math.cos(me.machine.yaw) * 45, me.machine.yaw + 1.2);
    go(1);
  };

  /** Les mêmes, vus de côté et sans l'interface : `boxe_vu`, `lourd_vu`… */
  for (const n of ['boxe', 'rapide', 'arme', 'lourd', 'garde', 'ilgarde', 'ilarme', 'petits', 'gros', 'casse']) ecrans[`${n}_vu`] = () => {
    ecrans[n]();
    const [me, foe] = J.arena.fighters, { u } = me.machine.plan;
    window.studio.bare = true;
    const mid = me.machine.body.position.clone().lerp(foe.machine.body.position, 0.5);
    window.studio.eye(mid, 21 * u, me.machine.yaw + 1.2, 6 * u, 45);
  };

  /** À distance de tir : on se regarde, les tourelles usent. */
  ecrans.duel = () => { const [me, foe] = table(['chenilles2', 'roues2']); facing(me, foe, 34, 0.5, 2.2); share(me, 0.82); share(foe, 0.7); go(4); };
  /** Une petite contre une énorme : leurs vies n'ont rien à voir. */
  ecrans.petit_gros = () => { const [me, foe] = table(['roues1', 'chenilles3']); facing(me, foe, 26, 0.4, 2.4); go(4); };
  /** On fonce dedans : que va-t-il se passer ? De face, de flanc, dans le dos. */
  const charge = (kits, face, k = [0.8, 0.75]) => () => {
    const [me, foe] = table(kits);
    facing(me, foe, 40, 0, face); share(me, k[0]); share(foe, k[1]);
    key('KeyW');
    const { gapOf } = J.combat.near;
    for (let t = 0; t < 12 && gapOf(me.machine, foe.machine) > 9 + me.machine.speed * 0.5; t += 1 / 30) J.step(1 / 30);
    const note = `${gapOf(me.machine, foe.machine).toFixed(0)} m, ${me.machine.speed.toFixed(1)} m/s`;
    return note;
  };
  ecrans.fonce_face = charge(['chenilles2', 'roues2'], Math.PI);
  ecrans.fonce_flanc = charge(['chenilles2', 'roues2'], Math.PI / 2);
  ecrans.fonce_dos = charge(['roues2', 'pattes2'], 0);
  ecrans.fonce_gros = charge(['roues1', 'chenilles3'], Math.PI, [0.6, 1]);
  /** L'instant d'après : le choc est donné. */
  ecrans.choc = async () => { const [me, foe] = table(['chenilles2', 'roues2']); facing(me, foe, 30, 0, Math.PI / 2); share(me, 0.8); share(foe, 0.75); key('KeyW'); let hit = false; const off = J.arena.on('hurt', (h) => { hit ||= h.cause === 'choc'; }); for (let t = 0; t < 12 && !hit; t += 1 / 30) J.step(1 / 30); go(0.35); off?.(); };
  /** On tient la salve. */
  ecrans.salve = () => { const [me, foe] = table(['chenilles2', 'roues2']); facing(me, foe, 30, 0.5, 0.3); J.combat.salvo.of(me).charge = 1; go(1.2); J.combat.salvo.of(me).charge = 1; key('KeyQ'); go(1.4); };
  /** Elle vient de tomber. */
  ecrans.salve_touche = () => { ecrans.salve(); key('KeyQ', false); go(2.1); };
  /** Au poste de tir. */
  ecrans.poste = () => { const [me, foe] = table(['pattes2', 'chenilles2']); facing(me, foe, 24, 0.2, 2.4); share(foe, 0.6); go(1); J.sit(); go(2); J.trigger?.(true); go(1.2); };
  /** Je prends cher. */
  ecrans.je_souffre = () => { const [me, foe] = table(['roues2', 'chenilles2']); facing(me, foe, 24, 2.4, -0.7); share(me, 0.62); go(1.5); J.combat.hurt(me, foe.id, 60, [0, 0, -2], 'obus'); go(0.45); };
  ecrans.je_meurs = () => { const [me, foe] = table(['roues2', 'chenilles2']); facing(me, foe, 24, 0.6, 2.6); share(me, 0.36); share(foe, 0.8); go(1.5); };
  ecrans.genoux = () => { const [me, foe] = table(['chenilles2', 'roues2']); facing(me, foe, 18, 0.4, 2.2); share(foe, 0.31); go(0.5); J.combat.hurt(foe, me.id, 40, [0, 0, 1], 'obus'); go(1.2); };
  /** À quatre, tout le monde se tape. */
  ecrans.quatre = () => { const [me, a, b, c] = table(['chenilles2', 'roues2', 'pattes2', 'roues1']); facing(me, a, 26, 0.3, 2.5); facing(me, b, 30, -0.7, 1.2); facing(me, c, 34, 1.1, 3); share(me, 0.55); share(a, 0.4); share(b, 0.85); go(4); };
  /** Trois adversaires collés devant : le pire pour les étiquettes. */
  ecrans.melee = () => { const [me, a, b, c] = table(['chenilles2', 'roues2', 'pattes2', 'roues1']); facing(me, a, 14, 0, 2.5); facing(me, b, 13, -0.75, 1.2); facing(me, c, 13, 0.7, 3); share(me, 0.7); share(a, 0.45); share(b, 0.85); share(c, 0.6); go(3); };
  /** Loin de tout : l'écran doit être calme. */
  ecrans.calme = () => { table(['roues1', 'pattes1']); J.headTo(J.landmarks.list[2]); go(6); };
  /** Le moment de choisir : trois pièces, dont une contre celui qui domine ; trois transformations ; deux façons de grandir. */
  const deal = (kit, offers) => async () => { const [me, foe] = table([kit, 'roues3']); facing(me, foe, 60, 0.4, 2.2); me.evolution.offers = offers; J.choice.show(true); for (let i = 0; i < 90; i++) { go(1 / 60, 1 / 60); J.draw(); await wait(30); } const r = document.querySelector('#offers').getBoundingClientRect(); return `table de ${Math.round(r.top)} à ${Math.round(r.bottom)}`; };
  const piece = (id, against) => ({ kind: 'piece', id, ...(against ? { against: { name: 'Bertille', path: against } } : {}) });
  ecrans.cartes = deal('pattes2', [piece('grandroue'), piece('phare', 'bolide'), piece('helice')]);
  ecrans.cartes_formes = deal('roues2', ['ville', 'foreuse', 'voiles'].map((id) => ({ kind: 'shape', id })));
  ecrans.cartes_grandir = deal('chenilles1', ['A', 'B'].map((form) => ({ kind: 'form', form })));
  ecrans.abordage = () => { drop(); const n = scenes.abordage1(); return n; };
  /** Le corps à corps, à `t` secondes du départ du coup : 0,3 elle s'arme, 0,5 elle touche, 1 elle rentre. */
  const cogne = (kits, t, turn = 0.3) => () => {
    const [me, foe] = table(kits);
    facing(me, foe, 5, turn, 2.2); go(1.2, 1 / 60);
    const was = foe.hull / foe.sturdy, off = foe.machine.position.clone();
    const gone = J.combat.fists.strike(me, null);
    go(t, 1 / 60);
    return `${gone ? 'parti' : 'REFUSÉ'}, vie ${(was * 100).toFixed(1)} → ${((foe.hull / foe.sturdy) * 100).toFixed(1)} %, repoussé de ${foe.machine.position.distanceTo(off).toFixed(1)} m`;
  };
  ecrans.cogne_arme = cogne(['chenilles2', 'roues2'], 0.32);
  ecrans.cogne = cogne(['chenilles2', 'roues2'], 0.54);
  ecrans.cogne_petit = cogne(['roues1', 'pattes1'], 0.54);
  ecrans.cogne_gros = cogne(['chenilles3', 'pattes2'], 0.54);
  ecrans.cogne_pattes = cogne(['pattes2', 'chenilles2'], 0.54, -0.5);
  ecrans.cogne_rentre = cogne(['chenilles2', 'roues2'], 1);
  /** L'abordage, étape par étape : ce que l'écran me dit de faire. */
  const deck = (move) => () => {
    drop(); scenes.abordage1();
    const { captain, session } = J.assault, me = J.arena.me, b = session.of(me);
    if (!b || !captain.body) return 'SANS CAPITAINE';
    const u = captain.body, side = session.side(b, me);
    for (const o of J.units.all) if (o.alive) o.life = Math.max(o.life, 1e5);
    u.life = u.full;
    const note = move(b, u, captain, side);
    go(0.1, 1 / 60);
    captain.see(J.camera, 1 / 60); J.assault.show(J.camera);
    return note ?? '';
  };
  const face = (c, u, s) => { const p = J.units.where(s, u.p.clone()); c.look.yaw = Math.atan2(p.x - u.p.x, p.z - u.p.z); c.look.pitch = -0.1; };
  const stand = (u, s, dx) => Object.assign(u.at, { host: s.host, deck: s.deck, x: s.x + dx * u.tall, y: s.y, z: s.z });
  ecrans.pont1 = deck((b, u, c, side) => { face(c, u, b.planks[1][side ? 'a' : 'b']); });
  ecrans.pont2 = deck((b, u, c, side) => { stand(u, b.planks[1][side ? 'a' : 'b'], -1); go(0.05, 1 / 60); face(c, u, b.valves[1 - side]); });
  ecrans.pont3 = deck((b, u, c, side) => { stand(u, b.valves[1 - side], 1.3); go(0.05, 1 / 60); face(c, u, b.valves[1 - side]); });
  ecrans.pont4 = deck((b, u, c, side) => { stand(u, b.valves[1 - side], 1.3); b.grip[1 - side] = 1; go(0.2, 1 / 60); face(c, u, b.valves[1 - side]); });
  ecrans.pont_alerte = deck((b, u, c, side) => { b.grip[side] = 0.5; go(0.05, 1 / 60); face(c, u, b.valves[side]); });
  /** Pendant que les treuils tirent : comment on gagne. `t` : secondes depuis l'amarrage. */
  const brief = (t) => () => {
    drop(); localStorage.removeItem('colosses-abordages');
    const [me, foe] = table(['chenilles2', 'roues2']);
    facing(me, foe, 5, 0.6, 2.2); share(foe, 0.31); go(0.3); J.combat.hurt(foe, me.id, 40, [0, 0, 1], 'obus'); go(1);
    const no = J.assault.session.order(me, foe);
    for (let k = 0; k < 900 && !J.assault.session.of(me); k++) J.step(1 / 30);
    const b = J.assault.session.of(me);
    while (b && b.t < t) J.step(1 / 60);
    J.assault.show(J.camera);
    return `${no || 'accepté'}, ${b ? b.t.toFixed(1) + ' s' : 'PAS AMARRÉ'}`;
  };
  ecrans.abordage_avant = brief(1.6);
  ecrans.abordage_debut = brief(5);
  /** Les trois états d'une machine abîmée. */
  for (const [n, k] of [[100, 1], [72, 0.72], [48, 0.48], [22, 0.22]]) ecrans[`etat${n}`] = () => { const [me, foe] = table(['chenilles2', 'roues2']); facing(me, foe, 300, 0, 0); share(me, k); J.combat.of(me).calm = -99; go(5); share(me, k); go(0.1); };
  /** Ce que l'écran annonce et affiche, contre la coque réellement perdue. Une ligne par essai, en pour cent de vie. */
  ecrans.promesses = () => {
    const said = [];
    const pc = (n) => (n * 100).toFixed(1);
    const { arena } = J, { board } = J.combat, hear = arena.hear;
    const TRIES = [[['chenilles2', 'roues2'], Math.PI / 2, 0], [['roues2', 'pattes2'], 0, 0], [['roues1', 'chenilles3'], Math.PI, 0], [['chenilles3', 'roues1'], Math.PI / 2, 0], [['pattes2', 'chenilles2'], Math.PI, 0.9]];
    for (const [kits, face, worn] of TRIES) {
      const [me, foe] = table(kits);
      facing(me, foe, 40, 0, face); key('KeyW');
      if (worn) J.combat.armour.of(foe).worn = worn;
      let last = null, vow = null;
      const lost = {}, shown = {};
      let off = 0, hits = 0;
      // La coque juste avant et juste après chaque coup, contre ce que le registre en dit.
      arena.hear = function (type, data, from) {
        const f = type === 'hurt' && arena.fighter(data.who), was = f && f.hull;
        hear.call(this, type, data, from);
        if (!f || !(was > 0)) return;
        const real = (was - Math.max(0, f.hull)) / f.sturdy, said = board.ledger.last.amount / f.sturdy;
        hits++; off = Math.max(off, Math.abs(real - said));
        if (data.cause === 'choc') { vow ??= last; lost[f.id] ??= real; shown[f.id] ??= said; }
      };
      for (let t = 0; t < 12 && !vow; t += 1 / 30) { J.step(1 / 30); const r = board.foresee.ram(foe); if (r && !r.slow) last = { ...r }; }
      delete arena.hear; drop();
      said.push(`${kits.join(' > ')} : annoncé ${pc(vow?.his ?? NaN)} / ${pc(vow?.me ?? NaN)}, affiché ${pc(shown[foe.id] ?? 0)} / ${pc(shown[me.id] ?? 0)}, perdu ${pc(lost[foe.id] ?? 0)} / ${pc(lost[me.id] ?? 0)} ; ${hits} coups, écart max affiché ${pc(off)}`);
    }
    return said.join('\n');
  };
  /** La boiterie, en roulant : le même trajet, blessée puis saine, et ce qui change d'une image à l'autre. */
  ecrans.boite = () => {
    const said = [];
    for (const [kit, a, b] of [['roues2', 0, 1], ['chenilles3', 0, 1], ['pattes1', 0, 1]]) {
      const runs = [a, b].map((ache) => {
        const [me, foe] = table([kit, 'roues1']);
        facing(me, foe, 300, 0, 0); key('KeyW');
        const run = [];
        for (let i = 0; i < 240; i++) {
          J.combat.of(me).ache = ache; J.step(1 / 30);
          const { position: p, body, speed } = me.machine;
          run.push({ x: p.x, z: p.z, v: speed, roll: (body.rotation.z * 180) / Math.PI, y: body.position.y });
        }
        drop();
        return run;
      });
      const d = runs[1].map((b, i) => ({ roll: b.roll - runs[0][i].roll, y: b.y - runs[0][i].y, off: Math.hypot(b.x - runs[0][i].x, b.z - runs[0][i].z) })).slice(90);
      const span = (k) => `${Math.min(...d.map((o) => o[k])).toFixed(2)} à ${Math.max(...d.map((o) => o[k])).toFixed(2)}`;
      const beats = d.filter((o, i) => i && i < d.length - 1 && Math.abs(o.roll) > Math.abs(d[i - 1].roll) && Math.abs(o.roll) >= Math.abs(d[i + 1].roll) && Math.abs(o.roll) > 3.5).length;
      said.push(`${kit} ${a}/${b} : gîte en plus ${span('roll')} degrés, hauteur ${span('y')} m, ${beats} à-coups en 5 s, écart de trajet ${Math.max(...d.map((o) => o.off)).toFixed(2)} m`);
    }
    return said.join('\n');
  };
  /** Ce que coûtent les plaies à dessiner : quatre machines à bout, avec et sans. */
  ecrans.cout = () => {
    ecrans.melee();
    for (const f of J.arena.fighters) share(f, 0.2);
    go(1.5);
    const { info } = J.renderer, auto = info.autoReset;
    const count = () => { info.autoReset = false; info.reset(); J.draw(); info.autoReset = auto; return [info.render.calls, info.render.triangles]; };
    const seen = [...J.combat.wounds.bodies.values()].flatMap((w) => w.parts.flatMap((p) => [p.torn, p.fire]));
    const avec = count(); seen.forEach((m) => { m.visible = false; });
    const sans = count(); seen.forEach((m) => { m.visible = true; });
    return `avec ${avec}, sans ${sans} (appels, triangles)`;
  };
  /** Ce que coûtent les bras à dessiner : quatre machines au contact, avec et sans. */
  ecrans.coutbras = () => {
    ecrans.melee();
    go(1);
    const { info } = J.renderer, auto = info.autoReset;
    const count = () => { info.autoReset = false; info.reset(); J.draw(); info.autoReset = auto; return [info.render.calls, info.render.triangles]; };
    const arms = [...J.combat.fists.stances.values()].flatMap((s) => s.rams.map((r) => r.root)).filter((o) => o.visible);
    const avec = count(); arms.forEach((o) => { o.visible = false; });
    const sans = count(); arms.forEach((o) => { o.visible = true; });
    return `${arms.length} bras : avec ${avec}, sans ${sans} (appels, triangles)`;
  };
  /** Les cartes sur la table, en plein duel. */
  ecrans.cartes = async () => { ecrans.duel(); document.querySelector('#next').click(); go(2); J.choice.show(true); go(3); await wait(3500); };
  /** Les annonces du haut, toutes à la fois : on les force, pour voir si elles se marchent dessus. */
  ecrans.annonces = () => {
    ecrans.duel();
    const raid = document.querySelector('#raid');
    raid.hidden = false; raid.className = 'danger'; raid.textContent = 'Rouille t’aborde : 3 à bord !';
    J.hud.note('La moitié de ta coque est partie', 9);
    const boxes = ['#level', '#voie', '#ranks', '#raid', '#note', '#hint', '#hooked', '#chart', '#pause'].map((q) => [q, document.querySelector(q)]).filter(([, o]) => o && !o.hidden && getComputedStyle(o).visibility !== 'hidden' && o.getBoundingClientRect().width > 0).map(([q, o]) => [q, o.getBoundingClientRect()]);
    const bad = [];
    boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, t]) => { const [w, h] = [Math.min(r.right, t.right) - Math.max(r.left, t.left), Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top)]; if (w > 1 && h > 1) bad.push(`${a}/${b} ${w.toFixed(0)}x${h.toFixed(0)}`); }));
    return `vus : ${boxes.map(([q]) => q).join(' ')} ; se recouvrent : ${bad.join(', ') || 'aucun'}`;
  };
  /** La salve : « jusqu'à » annoncé, contre ce qu'elle retire vraiment à une cible arrêtée, de flanc puis de dos. */
  ecrans.promesses_salve = () => {
    const said = [];
    const { arena } = J, { board } = J.combat, hear = arena.hear;
    for (const [kits, face, worn] of [[['chenilles2', 'roues2'], Math.PI / 2, 0], [['chenilles2', 'roues2'], 0, 0], [['chenilles3', 'roues1'], Math.PI / 2, 0], [['roues2', 'pattes2'], Math.PI / 2, 0.9]]) {
      const [me, foe] = table(kits);
      facing(me, foe, 30, 0.5, face); J.combat.salvo.of(me).charge = 1; go(1.2); J.combat.salvo.of(me).charge = 1;
      if (worn) J.combat.armour.of(foe).worn = worn;
      let vow = 0, lost = 0, hits = 0, back = 0;
      arena.hear = function (type, data, from) {
        const f = type === 'hurt' && data.who === foe.id && foe, was = foe.hull;
        hear.call(this, type, data, from);
        if (f && board.ledger.last.blow === 'salve') { hits++; back += board.ledger.last.back ? 1 : 0; lost += (was - Math.max(0, foe.hull)) / foe.sturdy; }
      };
      key('KeyQ');
      for (let i = 0; i < 75; i++) { J.step(1 / 30); vow = board.foresee.salvo?.share ?? vow; }
      key('KeyQ', false);
      go(5);
      delete arena.hear; drop();
      said.push(`${kits.join(' > ')}${worn ? ' (blindage usé)' : ''} : annoncé jusqu'à ${(vow * 100).toFixed(1)}, perdu ${(lost * 100).toFixed(1)}, ${hits} obus au but sur ${J.combat.salvo.weight(me).n}, dont ${back} dans le dos`);
    }
    return said.join('\n');
  };
  /** Où sont percés les trous de chaque machine : rien à voir, une ligne par machine. */
  ecrans.trous = () => {
    const said = [];
    for (const kit of ['pattes2', 'roues3']) {
      const [me] = table([kit, 'roues2']);
      share(me, 0.2); go(1);
      const { w, h, l } = me.machine.plan;
      const parts = J.combat.wounds.bodies.get(me.machine)?.parts ?? [];
      said.push(`${kit} ${[w, h, l].map((n) => n.toFixed(1))} : ` + parts.map((b) => b.at.map((o) => (o.size ? o.p.toArray().map((n) => n.toFixed(1)).join(',') : 'RIEN')).join(' ')).join(' | '));
    }
    return said.join('\n');
  };
  /** Le menu d'accueil, la pause, et la fin d'une partie. */
  ecrans.accueil = async () => { drop(); J.choose(true); go(2); await wait(900); };
  ecrans.pause = async () => { ecrans.duel(); document.querySelector('#pause').click(); await wait(700); };
  ecrans.fin = async () => { ecrans.quatre(); J.match.finish(J.match.tally.result()); go(4); await wait(1600); };
  ecrans.fin_perdue = async () => { const [me, a] = ecrans.quatre() ?? J.arena.fighters; a.weight = 90; me.weight = 12; go(0.2); J.match.finish(J.match.tally.result()); go(4); await wait(1600); };
  ecrans.detruit = async () => { const [me, foe] = table(['roues2', 'chenilles2']); facing(me, foe, 24, 0.6, 2.6); share(me, 0.3); go(1); J.combat.hurt(me, foe.id, 30, [0, 0, -2], 'obus'); go(0.6); J.combat.die(me, foe.id, 'obus'); go(3); await wait(500); };
  /** Les mêmes blessures vues sur l'autre, de flanc, de dos, par-dessus : `k` pour cent de vie. */
  for (const base of ['chenilles', 'roues', 'pattes']) for (const n of [1, 2, 3]) for (const k of [100, 72, 48, 22]) ecrans[`plaie_${base}${n}_${k}`] = () => {
    const [me, foe] = table(['roues1', base + n]);
    facing(me, foe, 160, 0, Math.PI / 2); share(foe, k / 100); J.combat.of(foe).calm = -99; go(3); share(foe, k / 100); go(0.1);
    const { position: o, plan, yaw } = foe.machine, r = Math.max(plan.l, plan.h) * 1.9;
    const c = J.camera;
    c.clearViewOffset(); c.fov = 42; c.updateProjectionMatrix();
    c.position.set(o.x + Math.sin(yaw + 2.2) * r, foe.machine.body.position.y + plan.h * 0.9, o.z + Math.cos(yaw + 2.2) * r);
    c.lookAt(foe.machine.body.position); c.updateMatrixWorld();
    window.studio.bare = true;
    return `${J.renderer.info.render.triangles} triangles`;
  };

  // Le navigateur caché n'a pas de souris : on lui fait lire les règles d'un écran à souris, ou tactile.
  if (!window.studio.pointer) {
    const asked = matchMedia.bind(window);
    window.matchMedia = (q) => (/hover|pointer/.test(q) ? { matches: /none|coarse/.test(q) === !!window.studio.finger, addEventListener() {}, removeEventListener() {} } : asked(q));
    window.studio.pointer = () => {
      const finger = !!window.studio.finger;
      const visit = (rules) => { for (const r of rules) { if (r.media) { r.said ??= r.media.mediaText; if (/hover|pointer/.test(r.said)) r.media.mediaText = r.said.replace(/\((hover|pointer): (none|coarse)\)/g, finger ? '(min-width: 1px)' : '(max-width: 0px)').replace(/\((hover|pointer): (hover|fine)\)/g, finger ? '(max-width: 0px)' : '(min-width: 1px)'); } if (r.cssRules) visit(r.cssRules); } };
      for (const s of document.styleSheets) visit(s.cssRules);
    };
  }
  const pose = async (name, q) => {
    if (!ecrans[name]) throw new Error('scène inconnue ; il y a : ' + Object.keys(ecrans).join(', '));
    const parent = J.renderer.domElement.parentElement;
    for (const p of ['width', 'height', 'right', 'bottom']) parent.style[p] = '';
    if (J.quality.level !== q) J.quality.level = q;
    window.studio.pointer();
    dispatchEvent(new Event('resize'));
    await wait(60);
    window.studio.bare = false;
    if (document.querySelector('#menu').open) document.querySelector('#menu').close();
    if (name !== 'accueil' && document.body.classList.contains('choosing')) J.choose(false);
    const note = (await ecrans[name]()) ?? '';
    // Pour regarder une machine : pas d'interface, et la caméra où la scène l'a mise.
    document.querySelectorAll('body > :not(script, style)').forEach((e) => { if (!e.contains(J.renderer.domElement)) e.style.visibility = window.studio.bare ? 'hidden' : ''; });
    if (window.studio.bare) { J.draw(); return note; }
    // Les noms cherchent leur place quelques fois par seconde, en vrai temps ; les plaques finissent d'entrer.
    for (let i = 0; i < 5; i++) { J.combat.board.update(1e-4); J.draw(); J.caption(); await wait(130); }
    J.draw(); J.caption();
    return note;
  };
  Object.assign(window.studio, { ecrans, pose, go, key, table, facing, share });
})();
// Le cadran de la vanne, avec l'interface.
(() => { const { ecrans, scenes } = window.studio; if (ecrans) for (const n of ['vanne', 'vanne_mienne']) ecrans[n] = () => scenes[n](); })();
