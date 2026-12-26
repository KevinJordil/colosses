// Ce qu'on mesure d'un son quand on ne peut pas l'écouter : force, crête, attaque, chute, bandes, spectrogramme.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

export const db = (v) => 20 * Math.log10(Math.max(1e-9, v));

/** `voies` : une ou deux bandes de points entre −1 et 1. */
export function writeWav(path, voies, rate) {
  const [n, c] = [voies[0].length, voies.length];
  const b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, voies[k][i])) * 32767), 44 + (i * c + k) * 2);
  writeFileSync(path, b);
}
export function readWav(path) {
  const b = readFileSync(path);
  const [c, rate, n] = [b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt32LE(40) / 2 / b.readUInt16LE(22)];
  return { rate, voies: Array.from({ length: c }, (_, k) => Float32Array.from({ length: n }, (_, i) => b.readInt16LE(44 + (i * c + k) * 2) / 32768)) };
}

function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x[i], y1, v];
    y[i] = v;
  }
  return y;
}
/** Le filtre de l'UIT : ce que l'oreille pèse (BS.1770). */
function ear(x, rate) {
  const K = Math.tan((Math.PI * 1681.974450955533) / rate), Q = 0.7071752369554196, V = 10 ** (3.999843853973347 / 20), Vb = V ** 0.4996667741545416;
  const a0 = 1 + K / Q + K * K;
  const y = biquad(x, [(V + (Vb * K) / Q + K * K) / a0, (2 * (K * K - V)) / a0, (V - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]);
  const k = Math.tan((Math.PI * 38.13547087602444) / rate), q = 0.5003270373238773, d = 1 + k / q + k * k;
  return biquad(y, [1, -2, 1, (2 * (k * k - 1)) / d, (1 - k / q + k * k) / d]);
}
/** Force sur chaque fenêtre de `span` secondes, tous les 0,1 s, en LUFS. */
export function loudness(voies, rate, span = 0.4) {
  const w = voies.map((v) => ear(v, rate));
  const [n, hop] = [Math.round(span * rate), Math.round(rate / 10)];
  const out = [];
  for (let s = 0; s === 0 || s + n <= w[0].length; s += hop) {
    let sum = 0;
    for (const v of w) for (let i = s; i < Math.min(v.length, s + n); i++) sum += v[i] * v[i];
    out.push(-0.691 + 10 * Math.log10(sum / n + 1e-12));
  }
  return out;
}
const mean = (l) => 10 * Math.log10(l.reduce((a, v) => a + 10 ** (v / 10), 0) / l.length);
export function integrated(voies, rate) {
  const all = loudness(voies, rate).filter((v) => v > -70);
  if (!all.length) return -99;
  const gate = mean(all) - 10;
  return mean(all.filter((v) => v > gate));
}

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    let t = re[i]; re[i] = re[j]; re[j] = t;
    t = im[i]; im[i] = im[j]; im[j] = t;
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) for (let p = i, cr = 1, ci = 0; p < i + half; p++) {
      const q = p + half, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
      const c = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = c;
    }
  }
}
const slice = (x, s, n) => {
  const [re, im] = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) re[i] = (x[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  return Float64Array.from({ length: n / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2);
};
export const BANDS = [[20, 80], [80, 250], [250, 1000], [1000, 4000], [4000, 16000]];
/** Part de chaque bande, en décibels sous le total. */
export function bands(x, rate) {
  const n = 4096, sums = BANDS.map(() => 0);
  for (let s = 0; s < x.length; s += n / 2) slice(x, s, n).forEach((p, k) => {
    const f = (k * rate) / n;
    BANDS.forEach(([a, b], i) => f >= a && f < b && (sums[i] += p));
  });
  const all = sums.reduce((a, b) => a + b, 1e-20);
  return sums.map((v) => Math.round(10 * Math.log10(v / all + 1e-9)));
}
/** Les pics francs du spectre, pour voir si les partiels sont inharmoniques. */
export function partials(x, rate, from = 0.05, count = 9) {
  const n = 16384, p = slice(x, Math.round(from * rate), n), out = [];
  for (let k = 8; k < p.length - 8; k++) {
    let top = true;
    for (let j = -7; j <= 7 && top; j++) if (p[k + j] > p[k]) top = false;
    if (top) out.push([(k * rate) / n, p[k]]);
  }
  return out.sort((a, b) => b[1] - a[1]).slice(0, count).map(([f]) => Math.round(f)).sort((a, b) => a - b);
}
export function envelope(x, rate, ms = 5) {
  const n = Math.max(1, Math.round((rate * ms) / 1000)), out = [];
  for (let s = 0; s < x.length; s += n) {
    let sum = 0;
    for (let i = s; i < Math.min(x.length, s + n); i++) sum += x[i] * x[i];
    out.push(Math.sqrt(sum / n));
  }
  return out;
}
/** Attaque : du dixième aux neuf dixièmes de la première grosse pointe, en ms. Chute : secondes pour perdre 20 et 40 dB. */
export function shape(x, rate) {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const lo = x.findIndex((v) => Math.abs(v) > top * 0.1), hi = x.findIndex((v) => Math.abs(v) > top * 0.7);
  const env = envelope(x, rate, 20), peak = Math.max(...env), at = env.indexOf(peak);
  const until = (d) => { let last = at; for (let i = at; i < env.length; i++) if (env[i] > peak * 10 ** (-d / 20)) last = i; return ((last - at) * 0.02); };
  return { attack: ((hi - lo) / rate) * 1000, d20: until(20), d40: until(40), crete: db(top) };
}

// --- L'image
function png(path, w, h, rgb) {
  const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcs[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const part = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}
/** En haut l'onde, en bas le spectrogramme : grave en bas, de 30 Hz à 12 kHz ; un trait par octave de 62 à 8000 Hz, et par demi-seconde. */
export function picture(path, x, rate, { w = 520, h = 260, wave = 60 } = {}) {
  const rgb = Buffer.alloc(w * (h + wave) * 3);
  const set = (px, y, c) => { if (px >= 0 && px < w && y >= 0 && y < h + wave) rgb.set(c, (y * w + px) * 3); };
  const n = 2048;
  let top = 1e-9;
  const cols = [];
  for (let c = 0; c < w; c++) {
    const p = slice(x, Math.round((c / w) * x.length - n / 2), n);
    const big = slice(x, Math.round((c / w) * x.length - 4096), 8192);
    const col = [];
    for (let y = 0; y < h; y++) {
      const f = 30 * 400 ** (1 - y / h), f2 = 30 * 400 ** (1 - (y - 1) / h);
      const [src, m] = f < 400 ? [big, 8192] : [p, n];
      let v = 0;
      for (let k = Math.max(1, Math.floor((f * m) / rate)); k <= Math.min(src.length - 1, Math.max(Math.floor((f * m) / rate), Math.floor((f2 * m) / rate))); k++) v = Math.max(v, src[k] / (m * m));
      col.push(v); top = Math.max(top, v);
    }
    cols.push(col);
  }
  cols.forEach((col, c) => col.forEach((v, y) => {
    const k = Math.max(0, 1 + (10 * Math.log10(v / top + 1e-12)) / 75);
    set(c, y + wave, [Math.min(255, k * 420), Math.max(0, Math.min(255, (k - 0.35) * 400)), Math.max(0, k < 0.5 ? k * 160 : (k - 0.75) * 900)]);
  }));
  for (let f = 62.5; f < 12000; f *= 2) { const y = Math.round(h * (1 - Math.log(f / 30) / Math.log(400))) + wave; for (let c = 0; c < w; c += f === 1000 ? 2 : 6) set(c, y, [90, 130, 150]); }
  for (let s = 0.5; s < x.length / rate; s += 0.5) { const c = Math.round((s * rate * w) / x.length); for (let y = 0; y < h + wave; y += s % 1 ? 8 : 3) set(c, y, [90, 130, 150]); }
  for (let c = 0; c < w; c++) {
    let [lo, hi] = [0, 0];
    for (let i = Math.floor((c * x.length) / w); i < ((c + 1) * x.length) / w; i++) [lo, hi] = [Math.min(lo, x[i]), Math.max(hi, x[i])];
    for (let y = Math.round((wave / 2) * (1 - hi)); y <= Math.round((wave / 2) * (1 - lo)); y++) set(c, y, [230, 200, 150]);
  }
  png(path, w, h + wave, rgb);
}
