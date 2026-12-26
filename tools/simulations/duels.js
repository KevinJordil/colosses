// Des duels de charges, sans image. Dans la page de dev, après plateau.js et ecran-scenes.js : `await duels()`.
// Chacun fonce dès qu'il peut, avec l'adresse d'un robot ; on compte jusqu'à la mise à genoux.
window.duels = async ({ pairs, times = 8, nerve = 0.4, most = 150 } = {}) => {
  const J = window.jeu, { table, facing } = window.studio;
  const SIDES = ['chenilles', 'roues', 'pattes'];
  pairs ??= [1, 2, 3].flatMap((n) => SIDES.flatMap((a, i) => SIDES.slice(i).map((b) => [a + n, b + n]))).concat([['roues1', 'chenilles2'], ['roues2', 'pattes3'], ['roues1', 'chenilles3']]);
  const out = [];
  const c = J.combat.charge;
  for (const kits of pairs) {
    const r = { duel: kits.join(' / '), t: [], n: [], fracas: 0, pare: 0, wins: 0, none: 0, rushes: 0, miss: 0 };
    const { nerve: was, auto } = c;
    c.nerve = () => nerve; c.auto = () => true;
    const count = { crash: 0, parry: 0, rush: 0 };
    let down = null, live = true;
    const hear = J.arena.hear;
    J.arena.hear = function (type, data, from) {
      if (type in count) count[type]++;
      if (live && type === 'crash' && data.fracas) r.fracas++;
      if (type === 'kneel') down = data.who;
      return hear.call(this, type, data, from);
    };
    for (let k = 0; k < times; k++) {
      c.auto = () => false;
      const [me, foe] = table(kits);
      facing(me, foe, 26, 0, Math.PI);
      c.auto = () => true;
      Object.assign(count, { crash: 0, parry: 0, rush: 0 }); down = null;
      const rest = [0.5 + Math.random(), 0.5 + Math.random()];
      let t = 0;
      for (; t < most && down === null; t += 1 / 30) {
        [me, foe].forEach((f, i) => {
          const o = i ? me : foe, m = f.machine, p = o.machine.position;
          const gap = J.combat.near.gapOf(m, o.machine);
          m.destination = gap > c.reach(f) * 0.7 ? p.clone() : null;
          if (c.heating(f) || c.rushing(f) || (rest[i] -= 1 / 30) > 0) return;
          rest[i] = 1.8 + 1.8 * Math.random();
          c.order(f, 0.6 + 0.4 * Math.random());
        });
        J.step(1 / 30);
      }
      if (down === null) r.none++; else { r.t.push(t); if (down === foe.id) r.wins++; }
      r.n.push(count.crash - count.parry); r.pare += count.parry; r.rushes += count.rush; r.miss += count.rush - count.crash;
      await new Promise((ok) => setTimeout(ok, 0));
    }
    J.arena.hear = hear; Object.assign(c, { nerve: was, auto });
    const mean = (l) => +(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)).toFixed(1);
    out.push(`${r.duel} : ${mean(r.t)} s (${Math.round(Math.min(...r.t))}-${Math.round(Math.max(...r.t))}), ${mean(r.n)} charges reçues, dont fracas ${mean([r.fracas / times])}, parées ${mean([r.pare / times])}, ratées ${mean([r.miss / times])}, gagne ${r.wins}/${times}${r.none ? `, sans fin ${r.none}` : ''}`);
  }
  return out;
};
