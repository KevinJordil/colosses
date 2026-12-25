// Pour refaire les photos : coller ce fichier dans la console du jeu de développement (npm run dev).
// Il faut, le temps des prises, deux choses qui ne sont pas dans le jeu livré :
//  - dans src/forge.ts, brace() doit sortir tout de suite si window.NOBRACE (sinon les étais cachent les pièces) ;
//  - dans vite.config.js, une adresse /photo-save?n=nom qui écrit le corps reçu dans photos/nom.webp.
// Les images vont ensuite dans src/assets/photos/.
// Cabine photo : une pièce en couleurs, le reste de la machine au trait. Outil de fabrication, pas livré.
window.NOBRACE = 1;
(async () => {
  const { THREE, scene, renderer } = jeu;
  const [{ Machine }, { Evolution }, { PIECES, PIECE_IDS }, { SHAPES, SHAPE_IDS }, { air }] = await Promise.all(['machine', 'evolution', 'pieces', 'shapes/kinds', 'materials'].map((m) => import(`/src/${m}.ts`)));
  const W = 960, H = 720;
  const color = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const lines = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
  const ink = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 n;varying float d;void main(){n=normalMatrix*normal;vec4 p=modelViewMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec3 n;varying float d;void main(){gl_FragColor=vec4(normalize(n),d);}', side: THREE.DoubleSide });
  const camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 400);
  const floats = new Float32Array(W * H * 4), half = new Uint16Array(W * H * 4);
  const read = (rt) => { renderer.readRenderTargetPixels(rt, 0, 0, W, H, half); const o = new Float32Array(half.length); for (let i = 0; i < o.length; i++) o[i] = THREE.DataUtils.fromHalfFloat(half[i]); return o; };
  const aces = (r, g, b) => { const lum = 0.3 * r + 0.6 * g + 0.1 * b, sat = window.SAT; [r, g, b] = [r, g, b].map((v) => Math.max(0, lum + (v - lum) * sat) * 1.12); // la même courbe que three
    const e = 1.5 / 0.6; [r, g, b] = [r * e, g * e, b * e];
    const i = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b].map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
    return [1.60475 * i[0] - 0.53108 * i[1] - 0.07367 * i[2], -0.10208 * i[0] + 1.10813 * i[1] - 0.00605 * i[2], -0.00327 * i[0] - 0.07276 * i[1] + 1.07602 * i[2]].map((v) => Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255);
  };
  const { arena } = jeu;
  const kick = new THREE.DirectionalLight('#b9d2ee', 0); kick.visible = false; scene.add(kick, kick.target);
  window.PHOTO = async ({ base, piece, shape, forms = [], extra = [], name, whole = false, team = '#17b8ad', way, save = true, figure = null, out: [OW, OH] = [384, 288], lift = null, light = 1, sat = 1.02 }) => {
    jeu.renderer.setAnimationLoop(null); window.SAT = sat;
    let m;
    if (figure) m = { root: figure, plan: { l: 1 }, fitted: () => null, shapes: new Map() };
    else {
    const ev = new Evolution(base);
    const size = forms.length + 1;
    ev.wear({ base, forms, pieces: [...extra, ...(piece ? [piece] : [])].map((p) => [p, size]), shapes: shape ? [[shape, size]] : [] });
    m = new Machine(ev, team, 7);
    m.equip(true);
    m.land(0, 0, 0);
    for (let i = 0; i < 90; i++) m.update(1 / 30, false);
    }
    const kept = scene.children.map((c) => [c, c.visible]);
    for (const c of scene.children) if (!c.isLight && c !== scene.children.find((x) => x.isDirectionalLight)?.target) c.visible = false;
    const bg = scene.background, fog = scene.fog; scene.background = null; scene.fog = null;
    scene.add(m.root); m.root.updateMatrixWorld(true);
    const suns = scene.children.filter((c) => c.isDirectionalLight && c !== kick);
    const part = piece ? m.fitted(piece)?.group : null;
    const target = part ?? (shape ? m.shapes.get(shape)?.cab : null) ?? m.root;
    const box = new THREE.Box3().setFromObject(whole ? m.root : target);
    const body = new THREE.Box3().setFromObject(m.root);
    const c = box.getCenter(new THREE.Vector3()), b = body.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, whole ? 0 : 1.1);
    const off = c.clone().sub(b);
    const side = way ?? [Math.abs(off.x) > 0.5 ? Math.sign(off.x) : 1, off.z < -m.plan.l * 0.3 ? -0.75 : 0.95];
    const dir = new THREE.Vector3(side[0] * 0.95, lift ?? (whole ? 0.32 : 0.5), side[1]).normalize();
    const dist = (r * (whole ? 0.92 : 1.08)) / Math.sin((camera.fov * Math.PI) / 360);
    camera.position.copy(c).addScaledVector(dir, dist); camera.near = Math.max(0.2, dist - r * 6); camera.far = dist + 200; camera.updateProjectionMatrix(); camera.lookAt(c); camera.updateMatrixWorld(true);
    const was = suns.map((s) => [s.position.clone(), s.target.position.clone(), s.intensity]);
    // Lumière de studio : une forte de côté, une froide derrière.
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    suns[0].position.copy(c).addScaledVector(dir, 55).addScaledVector(right, 95).add(new THREE.Vector3(0, 90, 0)); suns[0].target.position.copy(c); suns[0].target.updateMatrixWorld(); suns[0].color.set('#ffe2c0'); suns[0].color.set('#ffcf96'); suns[0].intensity = 6.2 * light;
    // Un contre-jour froid, et le reste dans l'ombre : on est dans une fonderie, pas dans un catalogue.
    kick.position.copy(c).addScaledVector(dir, -70).addScaledVector(right, -75).add(new THREE.Vector3(0, 60, 0)); kick.target.position.copy(c); kick.target.updateMatrixWorld(); kick.visible = true; kick.intensity = 9 * light;
    const soft = scene.children.filter((o) => o.isLight && !o.isDirectionalLight).map((o) => [o, o.intensity]); soft.forEach(([o, v]) => (o.intensity = v * 0.7)); const env = scene.environmentIntensity; scene.environmentIntensity = env * 0.8;
    const show = (only) => { const back = []; if (only) { const keep = new Set(); only.traverse((o) => keep.add(o)); m.root.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && !keep.has(o)) { back.push([o, o.layers.mask]); o.layers.mask = 0; } }); } return () => back.forEach(([o, k]) => (o.layers.mask = k)); };
    const old = renderer.getRenderTarget(), clear = renderer.getClearAlpha(); renderer.setClearColor(0, 0); const rs = renderer.autoClear; renderer.autoClear = true;
    camera.layers.enableAll();
    renderer.shadowMap.needsUpdate = true;
    const snap = () => {
      const undo = show(whole || !part && !shape ? null : target);
      renderer.setRenderTarget(color); renderer.render(scene, camera);
      const pic = read(color);
      if (whole) { undo(); return { pic, net: null }; }
      scene.overrideMaterial = ink; renderer.setRenderTarget(lines); renderer.render(scene, camera);
      const own = read(lines); undo();
      const l0 = []; target.traverse((o) => { if (o.isMesh || o.isPoints) { l0.push([o, o.layers.mask]); o.layers.mask = 0; } });
      renderer.setRenderTarget(lines); renderer.render(scene, camera); scene.overrideMaterial = null; l0.forEach(([o, k]) => (o.layers.mask = k));
      const net = read(lines);
      return { pic, net };
    };
    camera.clearViewOffset();
    const haze = air.uDensity.value; air.uDensity.value = 0;
    let { pic, net } = snap();
    // Le cadre : la pièce remplit l'image, sans coller le nez dessus.
    const [cols, rows] = [new Uint32Array(W), new Uint32Array(H)]; let all = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pic[((H - 1 - y) * W + x) * 4 + 3] > 0.5) { cols[x]++; rows[y]++; all++; }
    const edge = (l) => { let [s, i, j] = [0, 0, l.length - 1]; while (i < j && (s += l[i]) < all * 0.004) i++; s = 0; while (j > i && (s += l[j]) < all * 0.004) j--; return [i, j]; };
    const [[x0, x1], [y0, y1]] = [edge(cols), edge(rows)];
    const share = figure ? 0.86 : whole ? 0.93 : 0.74, tall = OW / OH;
    const w = Math.max(figure ? 1 : W * 0.2, ((x1 - x0) / share) * (W / H / Math.min(W / H, tall)), ((y1 - y0) / share) * (W / H)), h = (w * H) / W;
    camera.setViewOffset(W, H, (x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h);
    ({ pic, net } = snap());
    camera.clearViewOffset(); air.uDensity.value = haze;
    const near = w / W;
    renderer.setRenderTarget(old); renderer.setClearColor(0, clear); renderer.autoClear = rs;
    kick.visible = false; soft.forEach(([o, v]) => (o.intensity = v)); scene.environmentIntensity = env;
    scene.remove(m.root); scene.background = bg; scene.fog = fog; kept.forEach(([o, v]) => (o.visible = v));
    suns.forEach((s, i) => { s.position.copy(was[i][0]); s.target.position.copy(was[i][1]); s.intensity = was[i][2]; });
    // Le tirage
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d');
    const put = (fill) => { const im = g.createImageData(W, H); fill(im.data); const t = Object.assign(document.createElement('canvas'), { width: W, height: H }); t.getContext('2d').putImageData(im, 0, 0); return t; };
    const at = (x, y) => ((H - 1 - y) * W + x) * 4;
    if (net) {
      const sketch = put((d) => {
        for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
          const i = at(x, y), o = (y * W + x) * 4, D = net[i + 3];
          let e = 0;
          for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
            const a = at(x + dx, y + dy), q = at(x - dx, y - dy), A = net[a + 3], Q = net[q + 3];
            if (!A !== !Q) { e = 1.4; break; }
            if (!A) continue;
            const dn = 1 - (net[a] * net[q] + net[a + 1] * net[q + 1] + net[a + 2] * net[q + 2]);
            const dd = Math.abs(A + Q - 2 * (D || A)) / (0.012 * dist * near);
            e = Math.max(e, Math.min(1, dn * 0.9) * 0.75, Math.min(1.2, dd));
          }
          const u = (x / W) * 2 - 1, v = (y / H) * 2 - 1, fade = Math.min(1, Math.max(0, (1.02 - Math.max(Math.abs(u), Math.abs(v))) * 5));
          const line = Math.min(1, Math.max(0, e - 0.18) * 1.1) * fade * 0.55;
          d[o] = 214; d[o + 1] = 170; d[o + 2] = 104; d[o + 3] = line * 255;
        }
      });
      g.drawImage(sketch, 0, 0);
    }
    const cut = put((d) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = at(x, y), o = (y * W + x) * 4, a = Math.min(1, pic[i + 3]); if (a <= 0.01) continue; const [R, G, B] = aces(pic[i] / a, pic[i + 1] / a, pic[i + 2] / a); d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = a * 255; } });
    // Derrière la pièce, le trait s'efface : elle se détache.
    g.save(); g.globalCompositeOperation = 'destination-out'; g.shadowColor = '#000'; g.shadowBlur = 26; g.drawImage(cut, 0, 0); g.restore();

    g.drawImage(cut, 0, 0);
    const out = Object.assign(document.createElement('canvas'), { width: OW, height: OH }), z = out.getContext('2d'); z.imageSmoothingQuality = 'high'; { const cw = Math.min(W, (H * OW) / OH), ch = (cw * OH) / OW; z.drawImage(cv, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, OW, OH); };
    const blob = await new Promise((ok) => out.toBlob(ok, 'image/webp', 0.74));
    if (save) await fetch(`/photo-save?n=${name}`, { method: 'POST', body: blob });
    let filled = 0; for (let i = 3; i < pic.length; i += 4) if (pic[i] > 0.5) filled++;
    return { name, kb: +(blob.size / 1024).toFixed(1), part: !!part, fill: +(filled / W / H).toFixed(2) };
  };
  const { SCULPT, createCloth, HIP, SHOULDER } = await import('/src/units/clay.ts');
  const cloth = createCloth();
  window.FOLK = (kind, tint, { armL = 0, armR = 0, side = 0.14, sideR = -0.1, lean = 0, legL = 0, legR = 0, roll = 0, sack = 0 } = {}) => {
    const g = new THREE.Group(), torso = new THREE.Group(); g.rotation.z = roll; g.add(torso); torso.position.y = HIP; torso.rotation.x = lean;
    const add = (to, geo, x, y, rx, rz, k = 1) => { const i = new THREE.InstancedMesh(geo, cloth, 1); i.setMatrixAt(0, new THREE.Matrix4()); i.setColorAt(0, new THREE.Color(tint)); i.frustumCulled = false; i.castShadow = i.receiveShadow = true; i.position.set(x, y, 0); i.rotation.set(rx, 0, rz); i.scale.setScalar(k); to.add(i); return i; };
    const wide = { tireur: 0.36, abordeur: 0.58, pillard: 0.36, mecano: 0.5 }[kind];
    add(torso, SCULPT.BODIES[kind](), 0, -HIP, 0, 0);
    add(torso, (kind === 'abordeur' ? SCULPT.shield : SCULPT.hand)(), wide, SHOULDER - HIP, armL, side);
    add(torso, SCULPT.ARMS[kind](), -wide, SHOULDER - HIP, armR, sideR);
    if (sack) add(torso, SCULPT.sack(), 0, 0.1, -0.35, 0, sack).position.z = -0.6;
    add(g, SCULPT.leg(), 0.2, HIP, legL, 0); add(g, SCULPT.leg(), -0.2, HIP, legR, 0);
    return g;
  };
  const REST = { tireur: { armR: -2.6, sideR: -0.25, armL: 0.1 }, abordeur: { armR: -0.9, armL: -0.3 }, pillard: { armR: -0.7, armL: -0.4, sack: 0.95 }, mecano: { armR: -0.75, sideR: -0.2, armL: -0.2 } };
  window.CREW = async () => { const out = []; for (const [i, c] of ['#17b8ad', '#d9481f', '#d8b02a', '#8a5fd0', '#5fae3a', '#d85c9a'].entries()) for (const k of Object.keys(REST)) out.push((await PHOTO({ figure: FOLK(k, c, REST[k]), whole: true, name: `${k}-${i}`, way: [0.45, 0.9], lift: 0.22, out: [128, 128], light: 0.7, sat: 0.72 })).kb); return out; };
  // Une planche-contact pour tout voir d'un coup.
  window.SHEET = async (names, cols = 6) => { document.querySelector('#sheet')?.remove(); const s = document.createElement('div'); s.id = 'sheet'; s.style.cssText = `position:fixed;inset:0;z-index:999;background:radial-gradient(#4a2c16,#1a1512);display:grid;grid-template-columns:repeat(${cols},1fr);align-content:start;font:12px sans-serif;color:#ddd;overflow:auto`; for (const n of names) { const f = document.createElement('div'); f.innerHTML = `<img src="/photos/${n}.webp?${Math.random()}" style="width:100%;display:block">${n}`; s.append(f); } document.body.append(s); await Promise.all([...s.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); };
  Object.assign(window, { PIECE_IDS, SHAPE_IDS, PIECES });
  window.GO = async (jobs, sec = 26) => { const t0 = performance.now(), out = []; while (jobs.length && performance.now() - t0 < sec * 1000) { const j = jobs.shift(); try { const r = await PHOTO(j); if (r.fill < 0.02 || (j.piece && !r.part)) out.push(j.name + JSON.stringify(r)); } catch (e) { out.push(j.name + ' ' + e.message.slice(0, 120)); } } return 'reste ' + jobs.length + ' ' + out.join(' '); };
  const B = ['chenilles', 'roues', 'pattes'];
  window.JOBS = [...B.map((base) => ({ base, name: `base-${base}`, whole: true, way: [0.75, 0.8], extra: ['mitrailleuse'] })), ...B.flatMap((base) => ['A', 'B', 'AA', 'AB', 'BA', 'BB'].map((f) => ({ base, forms: [...f], name: `${base}-${f}`, whole: true, way: [0.8, 0.75], extra: ['mitrailleuse', 'chaudiere'] }))), ...B.flatMap((base) => SHAPE_IDS.map((shape) => ({ base, shape, name: `${base}-${shape}`, whole: true, way: [0.85, 0.7] }))), ...B.flatMap((base) => PIECE_IDS.map((piece) => ({ base, piece, name: `${base}-${piece}` })))];
  window.READY = 1;
})().catch((e) => (window.READY = String(e.stack)));
