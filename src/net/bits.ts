/** Une longue liste de oui et de non, en texte court. */
export function toBits(flags: ArrayLike<number>): string {
  const bytes = new Uint8Array(Math.ceil(flags.length / 8));
  for (let i = 0; i < flags.length; i++) if (flags[i]) bytes[i >> 3] |= 1 << (i & 7);
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

/** Appelle `yes` pour chaque oui. */
export function fromBits(text: string, yes: (index: number) => void) {
  const bytes = atob(text);
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes.charCodeAt(i);
    for (let b = 0; byte >> b; b++) if ((byte >> b) & 1) yes(i * 8 + b);
  }
}

/** Comme `toBits`, mais presque tout est vide : devant chaque groupe de huit octets, un octet dit lesquels sont écrits. Zéro : l'octet suivant compte les groupes vides à la suite. */
export function toSparse(flags: ArrayLike<number>): string {
  const out: number[] = [];
  let empty = 0;
  const skip = () => {
    if (empty) out.push(0, empty);
    empty = 0;
  };
  for (let from = 0; from < flags.length; from += 64) {
    let any = false;
    for (let k = from; k < from + 64 && !any; k++) any = !!flags[k];
    if (!any) {
      if (++empty === 255) skip();
      continue;
    }
    skip();
    const head = out.push(0) - 1;
    for (let k = 0; k < 8; k++) {
      let byte = 0;
      for (let b = 0; b < 8; b++) if (flags[from + k * 8 + b]) byte |= 1 << b;
      if (!byte) continue;
      out[head] |= 1 << k;
      out.push(byte);
    }
  }
  let text = '';
  for (let i = 0; i < out.length; i += 8192) text += String.fromCharCode(...out.slice(i, i + 8192));
  return btoa(text);
}

/** Appelle `yes` pour chaque oui. */
export function fromSparse(text: string, yes: (index: number) => void) {
  const bytes = atob(text);
  let i = 0;
  for (let from = 0; i < bytes.length; from += 64) {
    const head = bytes.charCodeAt(i++);
    if (!head) {
      from += 64 * (bytes.charCodeAt(i++) - 1);
      continue;
    }
    for (let k = 0; k < 8; k++) {
      if (!((head >> k) & 1)) continue;
      const byte = bytes.charCodeAt(i++);
      for (let b = 0; b < 8; b++) if ((byte >> b) & 1) yes(from + k * 8 + b);
    }
  }
}

/** Une courte liste de numéros : on n'écrit que l'écart avec le précédent, un ou deux octets chacun. */
export function toSteps(list: number[]): string {
  let text = '';
  let last = 0;
  for (const n of [...list].sort((a, b) => a - b)) {
    let step = n - last;
    last = n;
    for (; step > 127; step >>= 7) text += String.fromCharCode((step & 127) | 128);
    text += String.fromCharCode(step);
  }
  return btoa(text);
}

export function fromSteps(text: string, yes: (n: number) => void) {
  let [n, step, shift] = [0, 0, 0];
  for (const c of atob(text)) {
    const byte = c.charCodeAt(0);
    step |= (byte & 127) << shift;
    shift += 7;
    if (byte & 128) continue;
    yes((n += step));
    step = shift = 0;
  }
}
