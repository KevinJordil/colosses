import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { stripTypeScriptTypes } from 'node:module'; import { test } from 'node:test';
const dir = mkdtempSync(join(tmpdir(), 'abordage-'));
for (const f of ['regle', 'fil']) writeFileSync(join(dir, `${f}.mjs`), stripTypeScriptTypes(readFileSync(new URL(`../src/abordage/${f}.ts`, import.meta.url), 'utf8').replace(/from '\.\/(\w+)'/g, "from './$1.mjs'")));
const { Abordage, NIVEAUX, REGLE } = await import(pathToFileURL(join(dir, 'regle.mjs')));
const { Copie, photo, pose, raconte, serre, desserre } = await import(pathToFileURL(join(dir, 'fil.mjs')));

/** Un hasard qu'on peut rejouer. */
const des = (n) => () => ((n = (n * 1664525 + 1013904223) >>> 0), n / 2 ** 32);
const PAS = 1 / 60;

/** Deux joueurs, chacun sur sa page, `retard` secondes de trajet : la vraie mêlée d'un côté, sa copie de l'autre. */
function duel(graine, gens, retard, niveau = NIVEAUX.moyen) {
  const H = des(graine), boite = { a: [], b: [] }, ecarts = [], vus = { a: 0, b: 0 };
  let dits = [], vise = [null, null], recu = null, envoi = 0, avant = '';
  const vrai = new Abordage(gens, [niveau, null], (e) => {
    if (e.quoi === 'balle') vise[e.c] = serre(e.cible);
    if (e.quoi === 'arrache' && e.c === 1) vus.a++;
    const d = raconte(e); if (d) dits.push(d);
  }, H);
  vrai.loin = 1;
  vrai.camps[1].vise = () => desserre(recu, vrai.camps[0]);
  let mien = null;
  const copie = new Copie([gens[1], gens[0]], [niveau, null], (e) => { if (e.quoi === 'balle' && !e.c) mien = serre(e.cible); if (e.quoi === 'arrache' && !e.c) vus.b++; }, H);
  let t = 0;
  while ((vrai.fini === null || copie.fini === null) && t < 150) {
    t += PAS;
    vrai.pas(PAS); copie.pas(PAS);
    if ((envoi += PAS) >= 0.1 || vrai.fini !== null) { envoi = 0; boite.b.push([t + retard, JSON.stringify([photo(vrai, vise), dits])]); dits = []; }
    const geste = [copie.camps[0].tire ? 1 : 0, copie.camps[0].tire ? mien : null, copie.gestes.splice(0), copie.tirs.splice(0)], dit = JSON.stringify(geste.slice(0, 2));
    if (dit !== avant || geste[2].length || geste[3].length) { avant = dit; boite.a.push([t + retard, JSON.stringify(geste)]); }
    while (boite.a[0]?.[0] <= t) { const [feu, v, g, tirs] = JSON.parse(boite.a.shift()[1]); vrai.camps[1].gachette = !!feu; recu = v; for (const n of g) if (n === 1) vrai.grappin(1); else vrai.juge(1, n === 2); for (const o of tirs) { const c = desserre(o, vrai.camps[0]); if (c) vrai.porte(1, c); } }
    while (boite.b[0]?.[0] <= t) { const [e, d] = JSON.parse(boite.b.shift()[1]); copie.recoit(e, d); }
    if (vrai.fini === null && t > 1) ecarts.push(Math.abs(vrai.front + copie.front));
  }
  return { gagne: vrai.fini, copie: copie.fini, t: vrai.t, vus, ecart: ecarts.sort((a, b) => a - b)[Math.floor(ecarts.length * 0.95)] };
}

test('la copie voit la même fin, et le même front', () => {
  for (const [gens, retard] of [[[6, 6], 0.03], [[4, 9], 0.12], [[0, 5], 0.08], [[5, 0], 0.08], [[0, 0], 0.08]]) for (let i = 1; i <= 12; i++) {
    const r = duel(i * 7919, gens, retard);
    assert.notEqual(r.gagne, null, `${gens} : sans fin`);
    assert.equal(r.copie, r.gagne ? 0 : 1, `${gens} : pas le même gagnant`);
    assert.ok(r.ecart < 0.25, `${gens}, ${retard} s : fronts écartés de ${r.ecart.toFixed(2)}`);
    // Un costaud que j'ai vu partir est bien parti chez l'autre.
    assert.ok(Math.abs(r.vus.a - r.vus.b) <= 1, `arrachés : ${r.vus.b} vus, ${r.vus.a} comptés`);
  }
});
test('jouer sur la copie ne désavantage pas', () => {
  let n = 0; const N = 240;
  for (let i = 1; i <= N; i++) n += duel(i * 104729, [6, 6], 0.08).gagne === 0 ? 1 : 0;
  assert.ok(n / N > 0.38 && n / N < 0.62, `celui qui tient la mêlée gagne ${Math.round((100 * n) / N)} % du temps`);
});
test('une photo se retourne et se repose sans rien perdre', () => {
  const a = new Abordage([5, 7], [NIVEAUX.moyen, NIVEAUX.moyen], () => {}, des(5));
  for (let i = 0; i < 900 && a.fini === null; i++) a.pas(PAS);
  const b = new Abordage([7, 5], [null, null], () => {}, des(6)), c = new Abordage([5, 7], [null, null], () => {}, des(7));
  pose(b, photo(a), true);
  assert.ok(Math.abs(b.front + a.front) < 0.002);
  pose(c, photo(b), true);
  const [x, y] = [photo(a), photo(c)];
  assert.deepEqual(y.c[0].h, x.c[0].h); assert.deepEqual(y.c[1].k, x.c[1].k); assert.equal(y.front, x.front);
  assert.ok(JSON.stringify(x).length < 900, `${JSON.stringify(x).length} octets`);
  assert.equal(REGLE.foule, a.camps[0].hommes.length);
});
