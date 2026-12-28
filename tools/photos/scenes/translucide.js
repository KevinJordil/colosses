// La lumière qui traverse : des visages de tout près, et des toiles, au soleil, à contre-jour et dans l'ombre.
(() => {
  const { J, THREE, scenes, party, run, eye, dress, V, sunAt } = window.studio;
  let foule = null;
  /** Des gens de l'abordage debout sur le sable. Chacun : [tenue, x, z, cap par rapport au soleil]. `cadre` : distance, angle de l'œil depuis le soleil, hauteur visée, plongée, champ. */
  const debout = (gens, { loin = 1.25, cap = 0.6, haut = 1.62, monte = 0.05, champ = 26, mur = false } = {}) => async () => {
    party(['roues', 'pattes']); run(0.5);
    const { Foule } = await import('/src/abordage/gens-troupe.ts'), { Squelette } = await import('/src/abordage/gens-squelette.ts'), { habits } = await import('/src/abordage/gens-chute.ts'), { N, AT } = await import('/src/abordage/gens-tenues.ts');
    foule ??= new Foule(J.scene, 8);
    J.flush?.();
    const p = J.arena.me.machine.position, mid = V(p.x + 34, p.z + 30), jour = sunAt();
    eye(mid.clone().setY(mid.y + haut), loin, jour + cap, monte, champ);
    foule.vide();
    for (const [tenue, x, z, vers] of gens) {
      const sq = new Squelette(1.02, 1), at = V(mid.x + Math.cos(jour + cap) * x + Math.sin(jour + cap) * z, mid.z - Math.sin(jour + cap) * x + Math.cos(jour + cap) * z);
      sq.place = (_i, q) => { q.y = J.heightAt(q.x, q.z); return true; };
      sq.put(at, jour + vers);
      for (let i = 0; i < 40; i++) sq.update(1 / 60);
      const mats = Array.from({ length: N }, () => new THREE.Matrix4());
      for (let i = 0; i < 16; i++) mats[i].copy(sq.mats[i]);
      mats[AT.gear].makeScale(0, 0, 0); mats[AT.tool].makeScale(0, 0, 0);
      habits(mats, 0.4, 1);
      foule.met(tenue, mats, 3, 1.02, J.camera.position);
    }
    foule.montre();
    J.scene.getObjectByName('mur-essai')?.removeFromParent();
    if (mur) {
      // Une tôle entre eux et le soleil : rien ne doit la traverser.
      const tole = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 0.1), new THREE.MeshStandardMaterial({ color: '#443a32' }));
      tole.name = 'mur-essai'; tole.castShadow = tole.receiveShadow = true;
      tole.position.set(mid.x + Math.sin(jour) * 2.2, mid.y + 1.5, mid.z + Math.cos(jour) * 2.2); tole.rotation.y = jour;
      J.scene.add(tole); tole.updateMatrixWorld(true);
    }
    setTimeout(() => { foule.vide(); foule.montre(); J.scene.getObjectByName('mur-essai')?.removeFromParent(); }, 0);
  };
  // `vers` : 0 il regarde le soleil ; `cap` : 0 l'œil a le soleil dans le dos, π il l'a dans les yeux.
  scenes.peau_soleil = debout([['hauban0', 0, 0, 0.9]], { cap: 0.75 });
  scenes.peau_cote = debout([['hauban0', 0, 0, 1.5]], { cap: 1.5 });
  scenes.peau_contre = debout([['hauban0', 0, 0, Math.PI - 0.25]], { cap: Math.PI - 0.2 });
  scenes.peau_profil = debout([['hauban0', 0, 0, Math.PI - 1.7]], { cap: Math.PI - 0.15 });
  scenes.peau_nuque = debout([['hauban1', 0, 0, 0.3]], { cap: Math.PI - 0.5, loin: 1.1 });
  scenes.peau_ombre = debout([['hauban0', 0, 0, 0.9]], { cap: 0.95, mur: true });
  scenes.manteaux_contre = debout([['hauban0', -0.9, 0, 2.7], ['hauban1', 0, 0.2, 0.2], ['hauban2', 0.95, 0, 3.4], ['suie0', 1.9, 0.1, 2.4]], { loin: 5.2, cap: Math.PI - 0.35, haut: 0.95, monte: 0.2, champ: 34 });
  scenes.manteaux_soleil = debout([['hauban0', -0.9, 0, 0.3], ['hauban1', 0, 0.2, 2.9], ['hauban2', 0.95, 0, 0.5], ['suie0', 1.9, 0.1, 0]], { loin: 5.2, cap: 0.5, haut: 0.95, monte: 0.2, champ: 34 });

  /** Un gaillard du bord, tête presque nue. `vers` : son cap, 0 face au soleil. */
  const gaillard = (i, vers, cap, loin = 1.3) => () => {
    party(['roues', 'pattes']); run(1);
    const man = J.player.crew.men[0], Cast = man.cast.constructor, Figure = man.figure.constructor, p = J.arena.me.machine.position, at = V(p.x + 34, p.z + 30);
    const cast = new Cast(i, [], J.arena.me.color), f = Figure.of(1.8);
    f.place = (_f, q) => { q.y = J.heightAt(q.x, q.z); return true; };
    f.put(at, sunAt() + vers);
    for (let k = 0; k < 60; k++) f.update(1 / 60);
    cast.group.visible = true; cast.draw(f); J.scene.add(cast.group); cast.group.updateMatrixWorld(true);
    eye(at.clone().setY(at.y + 1.66), loin, sunAt() + cap, 0.03, 24);
    setTimeout(() => cast.group.removeFromParent(), 0);
  };
  scenes.tete_soleil = gaillard(3, 0.8, 0.7);
  scenes.tete_cote = gaillard(3, 1.4, 1.5);
  scenes.tete_contre = gaillard(3, Math.PI - 0.5, Math.PI - 0.1);
  scenes.tete_nuque = gaillard(0, 0.25, Math.PI - 0.15);

  /** Une machine sous voiles, vue de `cap` par rapport au soleil. */
  const voiles = (cap, k, up, champ = 40, haut = 1.4) => () => {
    party(['roues', 'pattes']); run(1);
    const f = J.arena.me;
    dress(f, { forms: ['A'], pieces: ['camion'], shapes: ['voiles'] }); run(6);
    const { plan, body } = f.machine, c = body.position;
    eye(new THREE.Vector3(c.x, c.y + plan.h * haut, c.z), plan.view * k, sunAt() + cap, up, champ);
  };
  scenes.voiles_contre = voiles(Math.PI - 0.35, 1.15, 0.5);
  scenes.voiles_contre2 = voiles(Math.PI + 0.7, 1.0, 1);
  scenes.voiles_soleil = voiles(0.5, 1.15, 2);
  scenes.voiles_pres = voiles(Math.PI - 0.2, 0.6, -2, 40, 2);

  /** Le grand étendard, de près. */
  const etendard = (cap, k = 6.5) => () => {
    scenes.etendard();
    let flag; J.scene.traverse((o) => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.material.alphaTest === 0.5) flag = o; });
    const g = flag.parent; g.updateMatrixWorld(true);
    eye(new THREE.Vector3(1.5, 3, 0).applyMatrix4(g.matrixWorld), k * g.scale.x, sunAt() + cap, 0.3, 40);
  };
  scenes.etendard_contre = etendard(Math.PI - 0.4);
  scenes.etendard_contre2 = etendard(Math.PI + 0.6);
  scenes.etendard_soleil = etendard(0.5);

})();
