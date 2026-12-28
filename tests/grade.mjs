// L'étalonnage : des gris propres, et des couleurs d'équipe qui se distinguent dans chaque ambiance, aussi pour un daltonien.
// node --test tests/grade.mjs     (DETAIL=1 : les nombres)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const { LOOKS, blend, develop, oklab } = await import('../src/grade.ts');
const COLORS = readFileSync(new URL('../src/arena.ts', import.meta.url), 'utf8').match(/COLORS = \[([^\]]+)\]/)[1].match(/#\w{6}/g);

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), shown = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = (h) => [1, 3, 5].map((i) => linear(parseInt(h.slice(i, i + 2), 16) / 255));
const times = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
/** AgX, comme three.js : ce que l'étalonnage reçoit. */
const INSET = [[0.856627153315983, 0.0951212405381588, 0.0482516061458583], [0.137318972929847, 0.761241990602591, 0.101439036467562], [0.11189821299995, 0.0767994186031903, 0.811302368396859]];
const OUTSET = [[1.1271005818144368, -0.11060664309660323, -0.016493938717834573], [-0.1413297634984383, 1.157823702216272, -0.016493938717834257], [-0.14132976349843826, -0.11060664309660294, 1.2519364065950405]];
const WIDE = [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0113], [0.0164, 0.088, 0.8956]], BACK = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]];
const agx = (rgb) => {
  const c = times(INSET, times(WIDE, rgb.map((v) => v * 1.22))).map((v) => {
    const x = Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / (4.026069 + 12.47393))), a = x * x, b = a * a;
    return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + 0.4298 * a + 0.1191 * x - 0.00232;
  });
  return times(BACK, times(OUTSET, c).map((v) => Math.max(0, v) ** 2.2)).map((v) => shown(Math.min(1, Math.max(0, v))));
};
/** Le tirage d'avant, pour comparer. */
const before = (r, g, b) => {
  let c = [r, g, b].map((v) => v + (v * v * (3 - 2 * v) - v) * 0.52);
  const luma = () => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, l = luma();
  c = c.map((v) => l + (v - l) * 1.16);
  const t = Math.min(1, Math.max(0, (l - 0.1) / 0.7)), k = t * t * (3 - 2 * t);
  return c.map((v, i) => Math.min(1, Math.max(0, v + [-0.006, 0, 0.008][i] * (1 - k) + [0.008, 0.002, -0.008][i] * k)));
};
/** Ce que voit un daltonien (Machado 2009, sur la lumière) : sans rouge, sans vert, sans bleu. */
const EYES = {
  ordinaire: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanope: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranope: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanope: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
/** Une vieille peinture au soleil du soir, puis à l'ombre ; dans la tempête, la poussière passe devant. */
const LIGHTS = { soleil: [2.6, 1.7, 0.95], ombre: [0.42, 0.42, 0.46] };
const seen = (color, light, dust) => agx(hex(color).map((v, i) => (v * 0.8 + 0.02) * light[i] * (1 - dust) + [0.34, 0.2, 0.1][i] * dust));
const apart = (a, b, eye) => { const [p, q] = [a, b].map((c) => oklab(...times(EYES[eye], c.map(linear)).map((v) => shown(Math.min(1, Math.max(0, v)))))); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const closest = (grade, eye, light, dust) => { let least = [Infinity]; const c = COLORS.map((h) => grade(...seen(h, light, dust))); for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) { const d = apart(c[i], c[j], eye); if (d < least[0]) least = [d, `${COLORS[i]} ${COLORS[j]}`]; } return least; };

for (const [mood, look] of Object.entries(LOOKS)) {
  test(`${mood} : les gris montent sans marche ni teinte criarde`, () => {
    let last = -1;
    for (let i = 0; i <= 64; i++) {
      const c = develop(i / 64, i / 64, i / 64, look), l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
      assert.ok(l >= last - 1e-6, `le gris ${i} redescend`);
      assert.ok(Math.max(...c) - Math.min(...c) < 0.05, `le gris ${i} est teinté : ${c}`);
      last = l;
    }
    assert.ok(develop(0, 0, 0, look).every((v) => v < 0.05) && develop(1, 1, 1, look).every((v) => v > 0.9));
  });
  test(`${mood} : les couleurs d'équipe restent aussi faciles à distinguer qu'avant`, () => {
    for (const eye of Object.keys(EYES)) for (const [light, tint] of Object.entries(LIGHTS)) {
      const dust = mood === 'tempete' ? 0.45 : 0, [was] = closest(before, eye, tint, dust), [is, pair] = closest((...c) => develop(...c, look), eye, tint, dust);
      if (process.env.DETAIL) console.log(mood.padEnd(9), eye.padEnd(12), light.padEnd(7), 'avant', was.toFixed(3), 'après', is.toFixed(3), pair);
      assert.ok(is > was * 0.97, `${eye}, ${light} : ${pair} se confondent (${is.toFixed(3)} au lieu de ${was.toFixed(3)})`);
    }
  });
}
test('les ambiances se partagent toujours toute l’image', () => {
  for (const s of [{}, { storm: 1, salt: 0.6, scrap: 0.4, last: true, hull: 0 }, { deck: true, last: true, storm: 1 }]) assert.ok(Math.abs(Object.values(blend(s)).reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(blend({}).desert, 1);
  assert.equal(blend({ deck: true, storm: 1, hull: 0 }).abordage, 1);
});
