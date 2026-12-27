// ------------------------------------------------------------------ L'image
const L = 1600, H = 800, MOI = '#e08a3c', LUI = '#6fb5a4', ROUGE = '#ff4a2a', OR = '#ffc24a', CIEL = '#7fd0ff';
let A;
const TAILLE = 1.52, OMBRE = [-0.08, 1.15];
/** Du front (−1 chez moi, 1 chez lui) au plancher, en hauteurs d'homme. */
const sol = (f) => Math.min(6.15, f * (f < 0 ? 3.3 : 5.3));
const large = (z, x = 0) => z * (2.45 - 1.75 * clamp((x - 4.1) / 1.6));
/** Trois marches en arc de chaque côté du disque : la hauteur du sol, en hauteurs d'homme. */
function niveau(x, z) {
  if (Math.atan2(Math.abs(z), Math.abs(x)) > 0.98) return 0;
  const r = Math.hypot(x, z); let h = 0;
  for (const s of [3.25, 3.65, 4.05]) h += 0.2 * clamp((r - s + 0.08) / 0.16);
  return h;
}
/** Un point de l'arène, à l'image. `k` : pixels pour une hauteur d'homme, à cet endroit. */
function ici(x, y, z) {
  y += niveau(x, z);
  const m = MAT, w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return { x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * L, y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H, k: (m[8] / w) * 0.5 * L };
}
/** Les Suies restent sombres, les Haubans prennent le jour : pas de halo, c'est la tenue qui dit qui est qui. */
function lumiere(img, filtre) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.filter = filtre; g.drawImage(img, 0, 0);
  return c;
}
function silhouette(img) {
  const c = document.createElement('canvas'); c.width = img.width / 2; c.height = img.height / 2;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#1c0f07'; g.fillRect(0, 0, c.width, c.height);
  return c;
}
const CANON = { x: 5.9, y: 2.42, z: 0 };
/** Les bouts de mes quatre tubes, dans l'image. */
const TUBES = [[716, 455], [742, 455], [858, 455], [884, 455]];

class Scene {
  constructor({ gens = [6, 6], niveaux = [null, null], muet = false } = {}) {
    Object.assign(this, { muet, t: 0, bits: [], mots: [], traits: [], shake: 0, freeze: 0, lent: 1, eclair: 0, rouge: 0, recul: 0, temps: 0, fin: 0, avance: 0, but: { x: L / 2, y: 300 }, serie: 0, depuis: 9, tube: 0, appris: {}, cable: [null, null] });
    this.jeu = new Abordage({ gens, niveaux, dit: (quoi, d) => this.entend(quoi, d) });
    if (!niveaux[0]) this.jeu.camps[0].vise = () => this.cible(this.but.x + rnd(-16, 16), this.but.y + rnd(-16, 16));
  }
  son(name, ...a) { if (!this.muet) Son[name](...a); }
  mot(text, size, color, y = 385, life = 1.2, x = L / 2) { this.mots = this.mots.filter((m) => Math.abs(m.y - y) > 60); this.mots.push({ text, size, color, x, y, life, t: 0 }); }
  place(h) { const x = sol(h.x); return { x, z: h.gros || h.i !== undefined ? large(h.z, x) : h.z * 2.7 }; }
  /** Où est ce que le grappin peut prendre, chez le camp c. */
  prise(c, quoi) {
    const k = this.jeu.camps[c];
    if (quoi === 'gros' && k.gros) { const p = this.place(k.gros); return ici(p.x, 1.7, p.z); }
    if (quoi === 'tonneau') { const p = this.place(k.tonneau); return ici(p.x, 0.6, p.z); }
    return c ? ici(CANON.x, CANON.y + 0.6, CANON.z) : { x: L / 2, y: 610, k: 130 };
  }
  vole(c, sorte, x, z, how, grand = 1, y = 0) {
    const d = c ? 1 : -1, v = how === 'souffle' || how === 'grappin' ? 1 : how === 'balle' ? 0.45 : 0.15;
    this.bits.push({ kind: 'corps', c, sorte, x, z, y, vx: d * rnd(1, 4.5) * v * (how === 'grappin' ? -1.4 : 1), vz: rnd(-4, 4) * v, vy: 2 + rnd(4, 7.5) * v, a: 0, w: rnd(-9, 9) * v, grand, t: 0, life: how === 'coup' ? 0.8 : 1.5 });
  }
  entend(quoi, d) {
    const j = this.jeu;
    if (quoi === 'tombe') {
      const p = this.place(d.h);
      this.vole(d.h.c, d.h.sorte, p.x, p.z, d.how);
      this.eclats(p.x, 0.7, p.z, d.how === 'coup' ? 3 : 8);
      if (d.how === 'balle') this.son('chair'); else if (d.how === 'coup') this.son('lame');
      if (d.h.c && d.how !== 'coup') { this.serie++; this.depuis = 0; if (this.serie >= 5 && this.serie % 5 === 0) this.mot(`${this.serie} d’affilée !`, 58 + 2 * Math.min(20, this.serie), OR, 385, 0.9); }
    } else if (quoi === 'balle') this.balle(d);
    else if (quoi === 'tinte') { const p = ici(sol(d.x), 1.3, large(d.z)); this.etincelles(p.x + rnd(-20, 20), p.y + rnd(-20, 20), 3); if (Math.random() < 0.3) this.son('tinte'); }
    else if (quoi === 'boum') {
      const x = sol(d.x), z = Math.abs(d.z) > 0.01 ? d.z * 2.7 : 0, p = ici(x, 0.4, z);
      this.bits.push({ kind: 'boule', x: p.x, y: p.y, vx: 0, vy: 0, s: p.k * 2.3, t: 0, life: 0.45 });
      this.etincelles(p.x, p.y, 60); this.poussiere(x, z, 26); this.jolt(0.9);
      if (d.c === 0) this.mot(d.n > 1 ? `Boum ! ${d.n} d’un coup` : 'Boum !', 90, OR, 385, 1.2);
    } else if (quoi === 'costaud') this.son('pas');
    else if (quoi === 'pietine') { this.poussiere(sol(d.x), large(d.z), 8); this.son('pas'); this.shake = Math.max(this.shake, calm ? 0 : 5); }
    else if (quoi === 'gros-tombe') { this.vole(d.c, 'g', sol(d.x), large(d.z), d.how === 'grappin' ? 'grappin' : 'souffle', 1.75, 0.4); if (d.how !== 'grappin') { this.jolt(0.5); if (d.c) this.mot('Costaud à terre !', 70, OR); } }
    else if (quoi === 'surchauffe') { if (!d.c) { this.son('hiss2'); this.mot('Ça brûle !', 70, '#ff9a5c', 470, 0.9); } }
    else if (quoi === 'froid') { if (!d.c) this.son('tic'); }
    else if (quoi === 'lance') { this.son('part'); this.cable[d.c] = { quoi: d.quoi, t: 0 }; }
    else if (quoi === 'mord') { this.son('tinte'); if (d.c && d.quoi === 'canon') this.son('sifflet'); const p = this.prise(1 - d.c, d.quoi); this.etincelles(p.x, p.y, 12); }
    else if (quoi === 'rate') { this.cable[d.c] = null; if (!d.c) { this.mot('Raté, ça lâche', 60, '#ffd9b0', 385, 0.9); this.son('tic'); } else if (d.quoi === 'canon') this.mot('Il a raté !', 60, CIEL, 385, 0.9); }
    else if (quoi === 'arrache') {
      const p = this.prise(1 - d.c, d.quoi); this.cable[d.c] = null; this.etincelles(p.x, p.y, 50); this.son('pare'); this.jolt(d.quoi === 'gros' ? 1 : 0.6);
      if (!d.c) { this.eclair = 0.9; this.mot(d.quoi === 'gros' ? 'Arraché !' : d.quoi === 'canon' ? 'Plus de sulfateuse !' : 'Attrape !', d.quoi === 'canon' ? 90 : 120, OR, 385, 1.3); }
      else if (d.quoi === 'gros') this.mot('Il t’a pris ton costaud', 60, '#ff9a80', 385, 1.1);
      if (d.quoi === 'canon' && !d.c) this.bits.push({ kind: 'canon', x: p.x, y: p.y, vx: rnd(-160, 160), vy: -420, a: 0, w: 7, t: 0, life: 1.4 });
    } else if (quoi === 'panne') { if (!d.c) { this.rouge = 0.8; this.mot('Ta sulfateuse est bloquée !', 74, ROUGE, 385, 1.4); } }
    else if (quoi === 'repare') { if (!d.c) { this.son('pare'); this.mot('Réparée', 60, CIEL, 385, 0.8); } }
    else if (quoi === 'coupe') { this.cable[1 - d.c] = null; this.son('pare'); this.jolt(0.5); if (!d.c) { this.mot('Coupé !', 120, CIEL, 385, 1.2); this.etincelles(L / 2, 560, 50); } else this.mot('Il a coupé ton câble', 60, '#ffd9b0', 385, 1); }
    else if (quoi === 'tot') { if (!d.c) this.mot('Trop tôt', 60, '#ffd9b0', 385, 0.7); }
    else if (quoi === 'fin') { this.mots = []; this.son('sifflet'); this.jolt(1); this.fin = 0.001; this.cable = [null, null]; const k = j.camps[d.gagne ? 0 : 1]; for (const h of k.hommes) if (h.etat !== 'bas') { const p = this.place(h); this.vole(h.c, h.sorte, p.x, p.z, 'souffle'); h.etat = 'bas'; h.t = 99; } k.gros = null; for (const o of j.camps) o.tire = o.gachette = false; }
  }
  balle({ c, sur }) {
    if (c === 0) {
      const [mx, my] = this.nez(this.tube = (this.tube + 1) % 4), x = this.but.x + rnd(-16, 16), y = this.but.y + rnd(-16, 16);
      this.traits.push({ x0: mx, y0: my, x1: x, y1: y, t: 0 });
      this.recul = 1; this.shake = Math.max(this.shake, calm ? 0 : 3.4);
      this.bits.push({ kind: 'douille', x: this.tube < 2 ? mx - 60 : mx + 60, y: my + 150, vx: (this.tube < 2 ? -1 : 1) * rnd(160, 360), vy: -rnd(260, 480), a: 0, w: rnd(-20, 20), t: 0, life: 0.8 });
      this.son('rafale');
      if (!sur) { this.etincelles(x, y, 2); this.bits.push({ kind: 'sable', x, y, vx: rnd(-20, 20), vy: -60, s: rnd(10, 20), t: 0, life: 0.45 }); }
    } else {
      const o = ici(CANON.x - 0.6, CANON.y + 0.3, 0), p = sur ? this.place(sur) : null, q = p ? ici(p.x, 0.7, p.z) : { x: rnd(450, 1150), y: rnd(330, 700) };
      this.traits.push({ x0: o.x + rnd(-26, 26), y0: o.y, x1: q.x, y1: q.y, t: 0, lui: true });
      if (!sur) this.etincelles(q.x, q.y, 1);
      if (Math.random() < 0.4) this.son('loin');
    }
  }
  /** Le bout d'un tube, une fois ma sulfateuse tournée vers ce que je vise. */
  nez(i) { const [x, y] = TUBES[i], a = this.angle; return [L / 2 + (x - L / 2) + Math.sin(a) * (H - y) * 1.1 + a * 60, y + this.creux]; }
  get angle() { return clamp((this.but.x - L / 2) / 900, -0.75, 0.75) * 0.75; }
  get creux() { return clamp((this.but.y - 300) / 500, -0.5, 1) * 95 + 96 + (this.jeu.camps[0].panne > 0 ? 150 : 0); }
  jolt(k) { this.shake = Math.max(this.shake, calm ? 0 : 26 * k); this.freeze = 0.04 + 0.07 * k; this.lent = 0.4; this.son('choc', k * 0.8); }
  eclats(x, y, z, n) { const p = ici(x, y, z); this.etincelles(p.x, p.y, n); }
  etincelles(x, y, n) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(80, 560); this.bits.push({ kind: 'feu', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, t: 0, life: rnd(0.12, 0.5) }); } }
  poussiere(x, z, n) { const p = ici(x, 0.1, z); for (let i = 0; i < n; i++) this.bits.push({ kind: 'sable', x: p.x + rnd(-130, 130), y: p.y + rnd(-30, 24), vx: rnd(-1, 1) * 260, vy: -rnd(10, 110), s: rnd(26, 60), t: 0, life: rnd(0.4, 1.2) }); }

  // ---- Les gestes du joueur
  cible(x, y) {
    const j = this.jeu, marge = doigt ? 30 : 12, dans = (p, h, l) => Math.abs(x - p.x) < p.k * l + marge && y > p.y - p.k * h - marge && y < p.y + marge;
    const o = j.camps[1], b = o.tonneau;
    if (b.etat === 'la') { const p = this.place(b); if (dans(ici(p.x, 0, p.z), 1.1, 0.35)) return { tonneauDe: 1 }; }
    let best = null, least = 1e9;
    for (const h of o.hommes) if (h.etat !== 'bas') { const q = this.place(h), p = ici(q.x, 0, q.z), d = Math.abs(x - p.x); if (dans(p, 1.3, 0.4) && d < least) [best, least] = [h, d]; }
    if (best) return best;
    if (o.gros) { const q = this.place(o.gros); if (dans(ici(q.x, 0, q.z), 2.3, 0.7)) return o.gros; }
    return null;
  }
  /** Une seule touche pour le grappin : elle lance, arrache, ou coupe celui d'en face. */
  grappin() {
    const j = this.jeu; if (j.fini) return;
    const mien = j.reste(0), sien = j.camps[1].grappin.cible === 'canon' && !j.camps[1].grappin.coupe ? j.reste(1) : null;
    if (sien !== null && (mien === null || sien < mien)) return void j.coupe(0);
    if (mien !== null) return void j.tire(0);
    const g = j.camps[0].grappin;
    if (g.etat !== 'pret') { if (g.etat === 'repos') this.mot('Le grappin remonte', 48, '#ffd9b0', 470, 0.6); return; }
    const v = this.visee();
    if (v) j.lance(0, v.quoi); else this.mot('Accroche ce qui brille', 52, '#ffd9b0', 470, 0.9);
  }
  visee() {
    let best = null, least = doigt ? 1e9 : 240;
    for (const p of this.jeu.prises(0)) { const q = this.prise(1, p.quoi), d = Math.hypot(q.x - this.but.x, q.y - this.but.y) - (doigt && p.quoi === 'gros' ? 600 : 0); if (d < least) [best, least] = [p, d]; }
    return best;
  }

  pas(dt) {
    const j = this.jeu;
    this.t += dt;
    for (const m of this.mots) m.t += dt;
    this.mots = this.mots.filter((m) => m.t < m.life);
    this.shake *= Math.exp(-dt * 7);
    this.eclair = Math.max(0, this.eclair - dt * 5); this.rouge = Math.max(0, this.rouge - dt * 1.2);
    if ((this.freeze -= dt) > 0) return;
    this.lent += (1 - this.lent) * Math.min(1, dt * 6); dt *= this.lent;
    this.recul = Math.max(0, this.recul - dt * 12);
    this.avance += (j.front - this.avance) * Math.min(1, dt * 7);
    if ((this.depuis += dt) > 1.6) this.serie = 0;
    for (const c of this.cable) if (c) c.t += dt;
    for (const o of this.traits) o.t += dt;
    this.traits = this.traits.filter((o) => o.t < 0.08);
    for (const b of this.bits) {
      b.t += dt; b.x += b.vx * dt;
      if (b.kind === 'corps') { b.z += b.vz * dt; b.a += b.w * dt; b.vy -= 14 * dt; b.y += b.vy * dt; const vide = Math.hypot(b.x, b.z) > 3.3 && Math.atan2(Math.abs(b.z), Math.abs(b.x)) > 0.98; if (b.y < 0 && !vide) { b.y = 0; b.vy = b.vy < -4 ? -b.vy * 0.3 : 0; b.vx *= 0.5; b.vz *= 0.5; b.w *= b.vy ? 0.6 : 0; } }
      else { b.y += b.vy * dt; if (b.kind === 'feu' || b.kind === 'douille' || b.kind === 'canon') { b.vy += 1200 * dt; b.a = (b.a ?? 0) + (b.w ?? 0) * dt; } }
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
    if (this.fin) { this.fin += dt; return; }
    const moi = j.camps[0];
    if (moi.bloque && Math.random() < dt * 40) this.bits.push({ kind: 'vapeur', x: this.nez(Math.floor(rnd(0, 4)))[0] + rnd(-30, 30), y: 560 + this.creux, vx: rnd(-50, 50), vy: -rnd(120, 280), s: rnd(26, 56), t: 0, life: rnd(0.5, 1) });
    if (j.camps[1].panne > 0 && Math.random() < dt * 18) { const p = this.prise(1, 'canon'); this.bits.push({ kind: 'vapeur', noir: true, x: p.x + rnd(-20, 20), y: p.y, vx: rnd(-20, 20), vy: -90, s: rnd(14, 28), t: 0, life: 0.9 }); }
    if ((this.temps -= dt) < 0) { this.temps = 0.62 - 0.26 * Math.abs(j.front); this.son('tambour', 0.16 + 0.2 * Math.abs(j.front)); }
    j.pas(dt);
  }

  // ---- Le dessin
  pose(g, nom, n, x, y, z, taille, a = 0, alpha = 1) {
    const im = A[nom], p = ici(x, y, z), s = im.height, k = p.k * TAILLE * taille * 1.74;
    n = Math.min(n, im.width / s - 1);
    g.globalAlpha = alpha; g.save(); g.translate(p.x, p.y - k * 0.4); if (a) g.rotate(a);
    g.drawImage(im, n * s, 0, s, s, -k / 2, -k / 2, k, k);
    g.restore(); g.globalAlpha = 1;
  }
  /** L'ombre couchée au sol, à l'opposé du soleil. */
  portee(g, nom, n, x, z, taille, alpha = 0.5) {
    const im = A['ombre_' + nom], p = ici(x, 0, z), s = im.height, k = p.k * TAILLE * taille * 1.74;
    n = Math.min(n, im.width / s - 1);
    g.save(); g.globalAlpha = alpha; g.translate(p.x, p.y); g.transform(1, 0, OMBRE[0], -OMBRE[1], 0, 0);
    g.drawImage(im, n * s, 0, s, s, -k / 2, -k * 0.9, k, k); g.restore();
  }
  ombre(g, x, z, taille = 1, alpha = 0.4) { const p = ici(x, 0, z); g.fillStyle = `rgba(20,10,4,${alpha})`; g.beginPath(); g.ellipse(p.x - p.k * 0.1, p.y, p.k * 0.46 * taille, p.k * 0.24 * taille, 0, 0, TAU); g.fill(); }
  anneau(g, x, y, reste, pile, color, texte, k = 1) {
    const now = reste < pile, r = 62 * k;
    g.lineWidth = 14 * k; g.strokeStyle = '#140c07d0'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.lineWidth = 9 * k; g.strokeStyle = now ? '#fff6da' : color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    if (now) { g.fillStyle = '#fff3d060'; g.fill(); }
    const R = r + 190 * k * Math.max(0, reste - pile * 0.4);
    g.lineWidth = 12 * k; g.strokeStyle = '#140c0790'; g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke();
    g.lineWidth = (now ? 12 : 7) * k; g.strokeStyle = now ? '#ffffff' : color; g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke();
    this.ecrit(g, now ? 'Vas-y !' : texte, x, y + 11 * k, 32 * k, '#ffffff');
  }
  ecrit(g, text, x, y, size, color, align = 'center') { g.font = `${size}px Plaque, Bahnschrift, sans-serif`; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = size * 0.17; g.strokeStyle = '#120a06e0'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); }
  /** Un crochet de laiton qui flotte au-dessus de ce qu'on peut prendre. */
  crochet(g, x, y, k, fort) {
    k *= 0.8;
    g.save(); g.translate(x, y + Math.sin(this.t * 5) * 5); g.scale(k, k);
    const trace = () => { g.beginPath(); g.moveTo(0, -30); g.lineTo(0, 6); g.arc(-11, 6, 11, 0, Math.PI * 0.95); g.stroke(); g.beginPath(); g.moveTo(0, 6); g.arc(11, 6, 11, Math.PI, Math.PI * 0.05, true); g.stroke(); };
    g.lineCap = 'round'; g.lineWidth = 16; g.strokeStyle = '#140c07e0'; trace(); g.lineWidth = 8; g.strokeStyle = fort ? '#fff3c8' : OR; g.shadowColor = OR; g.shadowBlur = fort ? 30 : 14; trace();
    g.restore();
  }
  chaine(g, x0, y0, x1, y1, mou) {
    g.lineCap = 'round';
    for (const [w, c, d] of [[13, '#140c07', []], [8, '#a9834a', [13, 9]], [3, '#f3d79a', [13, 9]]]) { g.lineWidth = w; g.strokeStyle = c; g.setLineDash(d); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + mou, x1, y1); g.stroke(); }
    g.setLineDash([]);
  }

  /** Les machines roulent : le sable file dessous, et le foyer d'en face respire. */
  vent(g) {
    const o = this.air ??= Object.assign(document.createElement('canvas'), { width: L / 4, height: H / 4 }), h = o.getContext('2d'), t = this.t;
    h.clearRect(0, 0, o.width, o.height);
    for (let i = 0; i < 34; i++) {
      const p = ((i * 0.6180339) % 1), y = (0.16 + 0.84 * p) * o.height, v = 60 + 190 * p, w = (34 + 60 * p) * (1 + 0.4 * Math.sin(i * 3)), x = ((i * 137 + t * v) % (o.width + 2 * w)) - w;
      h.globalAlpha = 0.16 + 0.2 * p; h.drawImage(A.nuage, x - w, y - w * 0.16, w * 2, w * 0.32);
    }
    h.globalAlpha = 1; h.globalCompositeOperation = 'destination-out'; h.drawImage(A.masque, 0, 0, o.width, o.height); h.globalCompositeOperation = 'source-over';
    g.drawImage(o, 0, 0, L, H);
    const d = ici(6.2, 0.7, 0), r = 250 + 22 * Math.sin(t * 9) + 14 * Math.sin(t * 23), f = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, r);
    f.addColorStop(0, 'rgba(255,150,60,0.42)'); f.addColorStop(0.5, 'rgba(255,110,30,0.13)'); f.addColorStop(1, 'rgba(255,90,20,0)');
    g.globalCompositeOperation = 'lighter'; g.fillStyle = f; g.fillRect(d.x - r, d.y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
  }
  dessine(g, { nu = false } = {}) {
    const j = this.jeu, sh = this.shake, [moi, lui] = j.camps;
    g.save();
    g.translate(rnd(-sh, sh) - (this.but.x - L / 2) * 0.012, rnd(-sh, sh));
    g.drawImage(A.fond, 0, 0, L, H); g.drawImage(A.fond, 0, 0, 4, H, -40, 0, 40, H); g.drawImage(A.fond, L - 4, 0, 4, H, L, 0, 40, H);
    this.vent(g);

    // Le balcon d'en face.
    const q = ici(CANON.x, CANON.y, 0), tir = lui.tire && !this.fin;
    this.pose(g, 'chef', 0, CANON.x + 0.25, CANON.y - 0.1, 0.05, 1.45, lui.panne > 0 ? Math.sin(this.t * 14) * 0.12 : 0);
    if (lui.panne <= 0) { const k = q.k * 3.1; g.drawImage(A.sienne, q.x - k / 2 + (tir ? rnd(-2, 2) : 0), q.y - k * 0.72 + (tir ? rnd(-2, 2) : 0), k, k); }

    // Tout le monde, du plus loin au plus près.
    const gens = [];
    for (const k of j.camps) {
      for (const h of k.hommes) if (h.etat !== 'bas') gens.push({ ...this.place(h), h });
      if (k.gros) gens.push({ ...this.place(k.gros), g: k.gros });
      if (k.tonneau.etat === 'la') gens.push({ ...this.place(k.tonneau), b: k.tonneau });
    }
    for (const b of this.bits) if (b.kind === 'corps') gens.push({ x: b.x, z: b.z, v: b });
    gens.sort((a, b) => b.x - a.x);
    for (const o of gens) {
      const c = (o.h ?? o.g ?? o.b ?? o.v).c, qui = c ? 'lui' : 'moi';
      if (o.v) {
        const b = o.v; if (b.y < 0.6) this.ombre(g, o.x, o.z, b.grand, 0.3);
        this.pose(g, qui + b.sorte + '_vole', b.t < 0.12 ? 0 : 1, o.x, b.y, o.z, b.grand, b.a, clamp((b.life - b.t) * 3.5));
      } else if (o.b) {
        const p = ici(o.x, 0, o.z), k = p.k * 1.5; this.ombre(g, o.x, o.z, 1);
        g.drawImage(A.tonneau, p.x - k / 2, p.y - k * 0.82, k, k);
      } else if (o.g) {
        this.ombre(g, o.x, o.z, 1.5, 0.3);
        const m = o.g, f = m.t / REGLE.pietine, n = f > 0.92 ? 2 : f > 0.86 ? 1 : f < 0.2 ? 3 : 0;
        const pris = this.cable[1 - c]?.quoi === 'gros' && j.reste(1 - c) !== null;
        this.portee(g, qui + (m.arrive ? 'g_fort' : 'g_marche'), m.arrive ? n : Math.floor(this.t * 9) % 6, o.x, o.z, 1.75);
        this.pose(g, qui + (m.arrive ? 'g_fort' : 'g_marche'), m.arrive ? n : Math.floor(this.t * 9) % 6, o.x, 0, o.z, 1.75, pris ? Math.sin(this.t * 40) * 0.05 : 0);
        if (m.pv < REGLE.cuir) { const p = ici(o.x, 2.75, o.z), w = p.k * 1.3; g.fillStyle = '#140d09'; g.fillRect(p.x - w / 2 - 3, p.y - 3, w + 6, 14); g.fillStyle = c ? LUI : MOI; g.fillRect(p.x - w / 2, p.y, w * m.pv / REGLE.cuir, 8); }
      } else {
        const { h } = o; this.ombre(g, o.x, o.z, 0.8, 0.3);
        if (this.fin) this.pose(g, qui + h.sorte + '_tape', Math.floor(this.t * 6 + h.i) % 2, o.x, Math.abs(Math.sin(this.t * 8 + h.i)) * 0.2, o.z, 1);
        else if (h.etat === 'vient') { const n = Math.floor(this.t * 12 + h.i * 3) % 6; this.portee(g, qui + h.sorte + '_marche', n, o.x, o.z, 1); this.pose(g, qui + h.sorte + '_marche', n, o.x, 0, o.z, 1); }
        else {
          const f = (this.t * 1.3 + h.i * 0.37 + c * 0.5) % 1, n = f < 0.4 ? 0 : f < 0.45 ? 1 : f < 0.52 ? 2 : f < 0.75 ? 3 : 4;
          this.portee(g, qui + h.sorte + '_tape', n, o.x, o.z, 1);
          this.pose(g, qui + h.sorte + '_tape', n, o.x + (c ? -1 : 1) * (n === 2 || n === 3 ? 0.16 : 0), 0, o.z, 1);
          if (n === 2 && Math.random() < 0.03) { this.eclats(o.x, 0.9, o.z, 3); this.son('lame'); }
        }
      }
    }
    for (const b of this.bits) {
      const r1 = 1 - b.t / b.life;
      if (b.kind === 'feu') { g.strokeStyle = r1 > 0.6 ? '#fff0c0' : '#ff9a30'; g.lineWidth = 3 * r1 + 1; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.03, b.y - b.vy * 0.03); g.stroke(); }
      else if (b.kind === 'sable' || b.kind === 'vapeur') { const r = b.s * (1.8 - 0.8 * r1), c = b.kind === 'sable' ? '196,160,112' : b.noir ? '40,32,28' : '236,230,220', f = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r); f.addColorStop(0, `rgba(${c},${0.42 * r1})`); f.addColorStop(1, `rgba(${c},0)`); g.fillStyle = f; g.beginPath(); g.arc(b.x, b.y, r, 0, TAU); g.fill(); }
      else if (b.kind === 'boule') { const r = b.s * (0.35 + 0.75 * (1 - r1 * r1)), f = g.createRadialGradient(b.x, b.y - r * 0.2, 0, b.x, b.y - r * 0.2, r); f.addColorStop(0, `rgba(255,248,214,${r1})`); f.addColorStop(0.35, `rgba(255,176,56,${r1 * 0.95})`); f.addColorStop(0.75, `rgba(196,60,12,${r1 * 0.75})`); f.addColorStop(1, 'rgba(60,20,8,0)'); g.fillStyle = f; g.beginPath(); g.arc(b.x, b.y - r * 0.2, r, 0, TAU); g.fill(); }
      else if (b.kind === 'canon') { const k = q.k * 3.1; g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.globalAlpha = clamp(r1 * 3); g.drawImage(A.sienne, -k / 2, -k / 2, k, k); g.restore(); g.globalAlpha = 1; }
    }
    for (const o of this.traits) {
      const r1 = 1 - o.t / 0.08;
      // La balle file : un trait court, qui part du tube.
      const a = o.t / 0.08 * 0.55, e = Math.min(1, a + 0.5), X = (u) => o.x0 + (o.x1 - o.x0) * u, Y = (u) => o.y0 + (o.y1 - o.y0) * u;
      g.strokeStyle = o.lui ? `rgba(255,120,80,${r1})` : `rgba(255,232,160,${r1})`; g.lineWidth = o.lui ? 3 : 7; g.beginPath(); g.moveTo(X(a), Y(a)); g.lineTo(X(e), Y(e)); g.stroke();
      const s = o.lui ? 26 : 74, f = g.createRadialGradient(o.x0, o.y0, 0, o.x0, o.y0, s); f.addColorStop(0, `rgba(255,244,200,${r1})`); f.addColorStop(0.4, `rgba(255,170,60,${r1 * 0.7})`); f.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = f; g.fillRect(o.x0 - s, o.y0 - s, s * 2, s * 2);
    }

    // Les câbles, le mien et le sien.
    for (const c of [0, 1]) {
      const k = this.cable[c]; if (!k) continue;
      const p = this.prise(1 - c, k.quoi), o = c ? ici(CANON.x, CANON.y + 0.4, 0.5) : { x: 1130, y: 830 }, u = clamp(k.t / REGLE.vole), x = o.x + (p.x - o.x) * u, y = o.y + (p.y - o.y) * u;
      this.chaine(g, o.x, o.y, x, y, u < 1 ? 60 : Math.sin(this.t * 45) * 7); this.crochet(g, x, y - 8, 0.9, true);
    }
    g.restore();

    // Ma sulfateuse.
    const a = this.angle, tr = moi.tire ? 3 : 0;
    g.save(); g.translate(L / 2 + a * 60 + rnd(-tr, tr), H + this.creux + 9 * this.recul + rnd(-tr, tr)); g.transform(1, 0, -Math.tan(a) * 1.1, 1, 0, 0);
    g.drawImage(A.duo, -L * 0.5, -H + 60, L, H);
    // Les tubes rougissent.
    if (moi.chaud > 0.35) { g.globalCompositeOperation = 'lighter'; for (const [x, y] of TUBES) { const f = g.createLinearGradient(0, y - H, 0, y - H + 150); f.addColorStop(0, `rgba(255,90,20,${0.85 * (moi.chaud - 0.35) / 0.65})`); f.addColorStop(1, 'rgba(255,60,10,0)'); g.strokeStyle = f; g.lineWidth = 22; g.lineCap = 'round'; const i = x < L / 2 ? -1 : 1; g.beginPath(); g.moveTo(x - L / 2, y - H + 6); g.lineTo(x - L / 2 + i * 62, y - H + 150); g.stroke(); } g.globalCompositeOperation = 'source-over'; }
    g.restore();
    for (const b of this.bits) if (b.kind === 'douille') { g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = '#4a3214'; g.fillRect(-9, -3, 18, 6); g.fillStyle = '#a87a34'; g.fillRect(-9, -3, 18, 3); g.fillStyle = '#e8c27a'; g.fillRect(-9, -2, 14, 1); g.restore(); }

    if (this.rouge > 0) { const f = g.createRadialGradient(L / 2, H / 2, 260, L / 2, H / 2, 900); f.addColorStop(0, 'rgba(160,20,5,0)'); f.addColorStop(1, `rgba(170,20,5,${0.85 * this.rouge})`); g.fillStyle = f; g.fillRect(0, 0, L, H); }
    if (this.eclair > 0) { g.fillStyle = `rgba(255,240,205,${0.45 * this.eclair})`; g.fillRect(0, 0, L, H); }

    // Ce qui se prend au grappin, puis les cercles.
    let ordre = '';
    if (moi.grappin.etat === 'pret' && !this.fin) {
      const v = nu ? null : this.visee();
      for (const p of j.prises(0)) { const s = this.prise(1, p.quoi); this.crochet(g, s.x, s.y - (p.quoi === 'canon' ? -6 : s.k * (p.quoi === 'gros' ? 1.35 : 0.9)), p.quoi === 'gros' ? 1.15 : 0.85, v?.quoi === p.quoi); }
      if (lui.gros?.arrive) ordre = doigt ? 'Un costaud ! Grappin' : 'Un costaud ! Clic droit : grappin';
    }
    const bouton = doigt ? 'Attends' : 'Clic droit', mien = j.reste(0), sien = lui.grappin.cible === 'canon' ? j.reste(1) : null;
    if (mien !== null) { const p = this.prise(1, moi.grappin.cible); this.anneau(g, p.x, Math.max(130, p.y), mien, REGLE.pile, OR, bouton); ordre = 'Arrache au bon moment'; }
    if (sien !== null && !lui.grappin.coupe) { this.anneau(g, L / 2, 560, sien, REGLE.pile, CIEL, bouton, 1.25); ordre = 'Il tient ta sulfateuse : coupe !'; }
    if (nu) return;
    if (!this.fin && moi.panne <= 0) this.viseur(g, moi);
    if (!ordre && this.t < 6 && !this.fin) ordre = doigt ? 'Glisse le doigt : arrose les verts' : 'Tiens le clic : arrose les verts';
    if (moi.panne > 0) ordre = 'Bloquée, on répare…';
    this.front(g);
    if (ordre && !this.fin) this.ecrit(g, ordre, L / 2, 236, 50, '#ffe9c4');
    for (const m of this.mots) { const u = m.t / m.life, s = 1 + 0.5 * Math.max(0, 1 - m.t * 9); g.globalAlpha = clamp((1 - u) * 4); this.ecrit(g, m.text, m.x, m.y - 26 * u, m.size * s, m.color); g.globalAlpha = 1; }
    if (this.fin > 0.7) {
      const won = j.fini.gagne === 0; g.fillStyle = `rgba(16,10,6,${0.6 * clamp((this.fin - 0.7) * 2)})`; g.fillRect(0, 0, L, H);
      this.ecrit(g, won ? 'Gagné !' : 'Perdu', L / 2, 370, 170, won ? OR : ROUGE); this.ecrit(g, won ? 'Son pont est à toi' : 'Ils ont pris ton pont', L / 2, 450, 50, '#fff1cf');
    }
  }
  /** Le viseur dit aussi si ça chauffe. */
  viseur(g, k) {
    const { x, y } = this.but, r = 40, c = k.bloque ? ROUGE : k.chaud > 0.75 ? '#ff8a3c' : '#ffe9c4';
    g.lineWidth = 9; g.strokeStyle = '#140c07b0'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.lineWidth = 3; g.strokeStyle = '#ffe9c480'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    if (k.chaud > 0.02) { g.lineWidth = 8; g.strokeStyle = c; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * k.chaud); g.stroke(); }
    g.fillStyle = c; g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill();
    if (k.bloque) this.ecrit(g, 'Trop chaud', x, y + 82, 36, '#ff9a5c');
  }
  /** La seule jauge : où en est le front. */
  front(g) {
    const w = 560, x = L / 2 - w / 2, y = 20, h = 26, m = x + w * (0.5 + 0.5 * this.avance), [a, b] = this.jeu.gens;
    g.fillStyle = '#140d09'; g.fillRect(x - 9, y - 9, w + 18, h + 18); g.strokeStyle = '#8a6a3c'; g.lineWidth = 3; g.strokeRect(x - 9, y - 9, w + 18, h + 18);
    const f = (c0, c1) => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, c0); q.addColorStop(1, c1); return q; };
    g.fillStyle = f('#f0a457', '#8a4314'); g.fillRect(x, y, m - x, h); g.fillStyle = f('#8fcfbe', '#2f655a'); g.fillRect(m, y, x + w - m, h);
    g.fillStyle = f('#fff0c4', '#c09448'); g.fillRect(m - 7, y - 10, 14, h + 20); g.strokeStyle = '#1a110a'; g.lineWidth = 2; g.strokeRect(m - 7, y - 10, 14, h + 20);
    this.ecrit(g, `Toi ${a}`, x - 28, y + 27, 40, '#ffbf7d', 'right'); this.ecrit(g, `Lui ${b}`, x + w + 28, y + 27, 40, '#a4dccd', 'left');
  }
}

// ------------------------------------------------------------------ La page
const toile = document.querySelector('#jeu'), g = toile.getContext('2d'), $ = (s) => document.querySelector(s);
const auto = new URLSearchParams(location.search).get('auto');
const ROBOT = { vise: 0.42, pile: 0.42, lent: 2 };
let scene, gens = [6, 6], joue = false, vue = { k: 1, x: 0, y: 0, d: 1 };
function cadre() {
  const r = toile.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
  toile.width = Math.round(r.width * d); toile.height = Math.round(r.height * d);
  const k = Math.max(toile.width / L, toile.height / H);
  vue = { k, x: (toile.width - L * k) / 2, y: (toile.height - H * k) / 2, d };
}
function neuf() { scene = new Scene({ gens, niveaux: [auto ? NIVEAUX[auto] : null, ROBOT] }); window.demo = scene; }
function lance() { Son.wake(); neuf(); joue = true; $('#depart').hidden = true; toile.focus(); }
const point = (e) => { const r = toile.getBoundingClientRect(); return { x: ((e.clientX - r.left) * vue.d - vue.x) / vue.k, y: ((e.clientY - r.top) * vue.d - vue.y) / vue.k }; };
const feu = (on) => { if (joue && !auto) scene.jeu.camps[0].gachette = on; };
toile.addEventListener('pointermove', (e) => { scene.but = point(e); });
toile.addEventListener('pointerdown', (e) => {
  e.preventDefault(); toile.focus(); Son.wake(); scene.but = point(e);
  if (!joue) return;
  if (e.button === 2) scene.grappin(); else if (e.button === 0) { try { toile.setPointerCapture(e.pointerId); } catch {} feu(true); }
});
// Clic gauche tenu, le clic droit n'arrive pas comme un nouvel appui : on le lit dans les boutons.
let droit = false;
toile.addEventListener('pointermove', (e) => { const on = !!(e.buttons & 2); if (e.pointerType === 'mouse' && on && !droit && (e.buttons & 1) && joue) scene.grappin(); droit = on; if (e.pointerType === 'mouse') feu(!!(e.buttons & 1)); });
addEventListener('pointerup', (e) => { if (e.button === 0 && e.target !== $('#crochet')) feu(false); droit = false; });
addEventListener('pointercancel', () => feu(false));
toile.addEventListener('contextmenu', (e) => e.preventDefault());
$('#crochet').addEventListener('pointerdown', (e) => { e.preventDefault(); if (joue) scene.grappin(); });
addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === toile) { e.preventDefault(); if (!e.repeat && joue) scene.grappin(); } });
addEventListener('blur', () => feu(false));
$('#depart').onclick = lance;
for (const b of document.querySelectorAll('nav button')) b.onclick = () => { for (const o of document.querySelectorAll('nav button')) o.setAttribute('aria-pressed', o === b); gens = b.dataset.gens.split(',').map(Number); lance(); };
$('#son').onclick = (e) => { Son.on = !Son.on; e.target.setAttribute('aria-pressed', !Son.on); e.target.textContent = Son.on ? 'Couper le son' : 'Remettre le son'; };

/** Quatre images de la règle, avec les vrais dessins. */
function vignettes() {
  const gros = (s, c = 1) => { s.jeu.camps[c].gros = { gros: true, c, x: s.jeu.front + 0.06, z: 0.1, pv: REGLE.cuir, t: 0.5, arrive: true }; };
  const cas = [
    [{ x: 800, y: 430, k: 1.25 }, (s) => { s.but = { x: 880, y: 330 }; const k = s.jeu.camps[0]; k.tire = true; k.chaud = 0.6; for (let i = 0; i < 4; i++) { const [x, y] = s.nez(i); s.traits.push({ x0: x, y0: y, x1: 880 + i * 12, y1: 330, t: 0.015 }); } for (const h of s.jeu.camps[1].hommes.slice(0, 4)) { h.etat = 'bas'; s.vole(1, h.sorte, sol(0.2), large(rnd(-0.2, 0.6)), 'balle', 1, 0.9); } }],
    [{ x: 800, y: 350, k: 1.45 }, (s) => { gros(s); s.but = { x: 0, y: 0 }; }],
    [{ x: 800, y: 330, k: 1.6 }, (s) => { gros(s); const g = s.jeu.camps[0].grappin; Object.assign(g, { etat: 'cercle', cible: 'gros', t: REGLE.cercle - 0.42 }); s.cable[0] = { quoi: 'gros', t: 1 }; }],
    [{ x: 800, y: 470, k: 1.3 }, (s) => { Object.assign(s.jeu.camps[1].grappin, { etat: 'cercle', cible: 'canon', t: REGLE.cercle - 0.4 }); s.jeu.camps[0].grappin.etat = 'repos'; s.cable[1] = { quoi: 'canon', t: 1 }; }],
  ];
  document.querySelectorAll('.bande canvas').forEach((c, i) => {
    const s = new Scene({ muet: true }), [v, met] = cas[i];
    for (const k of s.jeu.camps) for (const h of k.hommes) { h.etat = 'la'; h.x = k.dir * (h.rang + 0.02); }
    met(s);
    for (const b of s.bits) { b.t = 0.09; b.a = rnd(-1, 1); if (b.kind !== 'corps') { b.x += b.vx * 0.09; b.y += b.vy * 0.09; } }
    s.shake = 0; s.t = 0.4;
    c.width = 640; c.height = 400;
    const h = c.getContext('2d'), k = v.k * 640 / L;
    h.setTransform(k, 0, 0, k, 320 - v.x * k, 200 - v.y * k);
    s.dessine(h, { nu: true });
  });
}
(async () => {
  const [images] = await Promise.all([Promise.all(Object.entries(PIX).map(async ([k, v]) => [k, await load(v)])), document.fonts.load('40px Plaque')]);
  A = Object.fromEntries(images);
  for (const k of Object.keys(A)) if (/^(moi|lui)|chef/.test(k)) { A['ombre_' + k] = silhouette(A[k]); A[k] = lumiere(A[k], k.startsWith('moi') ? 'brightness(0.92) contrast(1.16)' : 'brightness(1.16) contrast(1.06) saturate(1.12)'); }
  A.nuage = document.createElement('canvas'); A.nuage.width = A.nuage.height = 64;
  { const q = A.nuage.getContext('2d'), f = q.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(226,188,136,1)'); f.addColorStop(1, 'rgba(226,188,136,0)'); q.fillStyle = f; q.fillRect(0, 0, 64, 64); }
  neuf(); cadre(); vignettes();
  addEventListener('resize', cadre);
  let last = performance.now();
  if (auto) lance();
  requestAnimationFrame(function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (joue) for (let n = 0; n < 2; n++) scene.pas(dt / 2);
    if (auto && scene.jeu.camps[0].robot.homme) { const p = scene.place(scene.jeu.camps[0].robot.homme), q = ici(p.x, 0.6, p.z); scene.but.x += (q.x - scene.but.x) * 0.3; scene.but.y += (q.y - scene.but.y) * 0.3; }
    g.setTransform(vue.k, 0, 0, vue.k, vue.x, vue.y);
    scene.dessine(g, { nu: !joue });
    $('#crochet').textContent = scene.jeu.reste(0) !== null ? 'Arrache' : scene.jeu.camps[1].grappin.cible === 'canon' && scene.jeu.reste(1) !== null ? 'Coupe' : 'Grappin';
    if (scene.fin > 1.4 && $('#depart').hidden) { $('#depart').textContent = 'Rejouer'; $('#depart').hidden = false; $('#depart').style.top = '74%'; }
    requestAnimationFrame(loop);
  });
})();
