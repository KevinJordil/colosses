import * as THREE from 'three';
import { crustMaps, grainMaps, WAVES } from './grain';
import { COMMON, oreMap, weathered } from './materials';
import { BRINE, BRINE_END, BRINE_HEAD, BRINE_LIGHT, mirrorMaps } from './mirror';
import { rutMaps } from './ruts';

/** Ce que le sol lit : hauteurs, zones et routes (ground.ts les remplit), et l'œil, qui décide du niveau de détail. */
export const soilMaps = {
  uHeights: { value: null as THREE.Texture | null },
  uZones: { value: null as THREE.Texture | null },
  uRoads: { value: null as THREE.Texture | null },
  /** Demi-côté couvert, pas de la grille, dernier numéro de ligne. */
  uGround: { value: new THREE.Vector3(1, 2, 1) },
  uEye: { value: new THREE.Vector3() },
  uReach: { value: 230 },
};

/** Le sol : rides du vent qui bifurquent, gravier dans les creux, sable qui coule sur les pentes raides, et une matière par zone. */
export const soil = new THREE.MeshStandardMaterial();
soil.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, oreMap, soilMaps, grainMaps, crustMaps, rutMaps, mirrorMaps);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', /* glsl */ `#include <common>
      varying vec3 vLp;
      attribute vec3 aPatch;
      uniform highp sampler2D uHeights; uniform vec3 uGround; uniform vec3 uEye; uniform float uReach;
      float tall(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(int(uGround.z))), 0).r; }
      /** La hauteur vue de loin : la moyenne de la case, sinon les falaises se hérissent de dents. */
      float seen(vec2 p, float cell) {
        ivec2 c = ivec2(floor((p + uGround.x) / uGround.y + 0.5));
        int r = int(cell / uGround.y * 0.34);
        if (r < 1) return tall(c);
        return tall(c) * 0.28 + (tall(c + ivec2(r, 0)) + tall(c - ivec2(r, 0)) + tall(c + ivec2(0, r)) + tall(c - ivec2(0, r))) * 0.12
          + (tall(c + ivec2(r, r)) + tall(c - ivec2(r, r)) + tall(c + ivec2(r, -r)) + tall(c + ivec2(-r, r))) * 0.06;
      }`)
    .replace('#include <beginnormal_vertex>', /* glsl */ `
      vec2 spot = aPatch.xy + position.xz * aPatch.z;
      // En approchant du niveau suivant, un point sur deux rejoint son voisin : ni couture, ni saut.
      float slide = clamp((distance(uEye.xz, spot) / (uReach * aPatch.z / uGround.y) - 0.8) / 0.18, 0.0, 1.0);
      vec2 mate = spot - fract(position.xz * 0.5) * 2.0 * aPatch.z;
      vec2 at = mix(spot, mate, slide);
      float level = mix(seen(spot, aPatch.z), seen(mate, aPatch.z * 2.0), slide);
      vec3 objectNormal = vec3(0.0, 1.0, 0.0);`)
    .replace('#include <begin_vertex>', 'vec3 transformed = vec3(at.x, level, at.y);\nvLp = transformed;');
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform vec3 diffuse;', /* glsl */ `uniform vec3 diffuse;
      uniform sampler2D uOre; uniform float uOreSpan; uniform sampler2D uZones; uniform sampler2D uRoads; uniform vec3 uGround;
      uniform sampler2D uRipples; uniform sampler2D uPebbles; uniform sampler2D uLit; uniform sampler2D uRuts; uniform vec3 uRutsAt; uniform sampler2D uRock; uniform sampler2D uSalt;
            ${COMMON.replace('varying vec3 vLn;', '')}`)
    .replace(
      '#include <color_fragment>',
      /* glsl */ `
      vec2 xz = vLp.xz;
      float away = length(vViewPosition);
      // Au plus simple : les grandes couleurs, les petites rides et les ombres restent ; le détail qu'on lit de près s'en va.
      bool rich = uPlain < 1.5;
      // Ce qui n'existe qu'ici ou là (roche, sel, bitume, ornières) n'est lu que là où il pèse. Dans une branche, la carte graphique
      // ne sait plus à quelle distance on lit : on lui donne le pas d'un pixel, mesuré avant.
      vec3 stepX = dFdx(vLp), stepY = dFdy(vLp);
      #define AT(map, k, o) textureGrad(map, xz * k + o, stepX.xz * k, stepY.xz * k)
      #define TA(map, k, o) textureGrad(map, xz.yx * k + o, stepX.zx * k, stepY.zx * k)
      #define LESS 0.004
      // Le relief vu de près : sa pente, le plein soleil et les creux, lus dans une carte et non sur les triangles.
      // Au loin, le maillage est large : on lit la carte aussi floue que lui, sinon la crête des falaises fait des créneaux.
      vec4 lay = textureLod(uLit, ((xz + uGround.x) / uGround.y + 0.5) / (uGround.z + 1.0), clamp(log2(max(away, 1.0) / 170.0), 0.0, 3.2));
      vec2 slope = lay.rg * 2.0 - 1.0;
      slope = slope * abs(slope) * 2.5;
      float sunny = smoothstep(0.02, 0.98, lay.b);
      float hollow = smoothstep(0.52, 0.85, lay.a);
      float crest = smoothstep(0.47, 0.25, lay.a);
      float steep = length(slope);
      vec3 relief = normalize(vec3(-slope.x, 1.0, -slope.y));

      vec4 far = texture2D(uDetail, xz * 0.0027);
      vec4 broad = texture2D(uDetail, xz * 0.013 + 0.3);
      vec4 fine = texture2D(uDetail, xz * 0.083);
      vec4 grain = texture2D(uDetail, xz.yx * 0.61);
      vec2 wind = vec2(0.86, 0.51);
      vec2 blow = vec2(dot(xz, wind), dot(xz, vec2(-wind.y, wind.x)));
      // Les zones se mélangent par taches, pas en dégradé.
      vec4 lie = texture2D(uZones, xz / (2.0 * uGround.x) + 0.5);
      vec4 zone = smoothstep(0.32, 0.68, lie + ((broad.r - 0.5) * 0.9 + (fine.r - 0.5) * 0.35) * lie * (1.0 - lie) * 4.0);
      float salt = zone.r;

      // --- Les couches : la route, la roche, puis ce que le vent a posé dessus
      vec4 road = texture2D(uRoads, ((xz + uGround.x) / uGround.y + 0.5) / (uGround.z + 1.0));
      float off = abs(road.r * 2.0 - 1.0) * 16.0;
      float tar = road.g * (1.0 - smoothstep(6.9, 7.3, off + (fine.r - 0.5) * 3.4 + (broad.g - 0.5) * 2.0 + (grain.r - 0.5) * 0.7));
      float drift = broad.r * 0.55 + fine.r * 0.33 + grain.r * 0.12 + smoothstep(3.0, 9.0, off) * 0.09;
      tar *= 1.0 - 0.96 * smoothstep(0.56, 0.66, drift);
      float cliff = smoothstep(0.55, 1.15, steep + (fine.r - 0.5) * 0.5 + (grain.r - 0.5) * 0.25) * smoothstep(0.05, 0.4, lie.a);
      float loose = (1.0 - salt * 0.94) * (1.0 - tar) * (1.0 - cliff);

      // --- Le sable
      float patches = smoothstep(0.3, 0.75, far.r * 0.5 + broad.r * 0.5);
      vec3 earth = mix(vec3(0.335, 0.222, 0.128), vec3(0.455, 0.325, 0.2), patches);
      earth *= mix(vec3(1.0), vec3(0.9, 0.94, 1.0), smoothstep(0.35, 0.7, far.g));
      // Hautes dunes : un sable plus roux, plus propre.
      earth = mix(earth, mix(vec3(0.36, 0.185, 0.085), vec3(0.5, 0.29, 0.145), patches), zone.g);
      // Dans les creux, le vent a emporté le sable fin : il reste une croûte plus sombre et du gravier.
      float crust = clamp(hollow * 1.1 + smoothstep(0.56, 0.7, broad.a * 0.5 + far.a * 0.5) * 0.55 - zone.g * 0.8 - steep * 0.8, 0.0, 1.0) * loose;
      crust *= smoothstep(0.3, 0.55, broad.g * 0.5 + fine.r * 0.5);
      earth = mix(earth, vec3(0.225, 0.152, 0.098), crust * 0.62);
      // Et les crêtes gardent le plus clair.
      earth *= 1.0 + 0.12 * crest * loose;

      // Les rides : petites partout où le sable est meuble, longues sur les étendues. Le vent tourne un peu d'un endroit à l'autre.
      // Lu flou exprès : un virage large et doux. Avec du détail, le sable prendrait des veines de bois.
      vec2 bend = vec2(textureLod(uDetail, xz * 0.0042, 4.6).r, textureLod(uDetail, xz.yx * 0.0035 + 0.7, 4.6).r) - 0.5;
      vec2 bent = blow + bend * vec2(15.0, 8.0) + (textureLod(uDetail, xz * 0.031, 3.0).r - 0.5) * vec2(1.1, 0.0);
      vec4 small = texture2D(uRipples, bent / ${(WAVES * 0.42).toFixed(3)});
      vec4 long4 = vec4(0.5, 0.5, 0.45, 0.0);
      if (rich) long4 = texture2D(uRipples, (blow + bend * vec2(17.0, 9.0)) / ${(WAVES * 3.6).toFixed(3)} + 0.31);
      // Une pente raide coule : les rides s'y effacent, des langues de sable descendent.
      float slip = smoothstep(0.36, 0.6, steep) * loose;
      float calm = smoothstep(0.62, 0.36, fine.r * 0.35 + broad.g * 0.65);
      float ridged = loose * (1.0 - slip) * (1.0 - crust * 0.8) * mix(0.35, 1.0, calm) * (1.0 - zone.b * 0.7);
      float swell = loose * (1.0 - slip) * (1.0 - crust * 0.6) * (0.35 + 0.65 * patches) * (1.0 - zone.b * 0.8);
      float ore = texture2D(uOre, xz / uOreSpan + 0.5).r;
      float buried = smoothstep(0.1, 0.5, ore);
      vec2 tilt = (small.rg * 2.0 - 1.0) * 1.15 * ridged + (long4.rg * 2.0 - 1.0) * 0.62 * swell;
      // Les gros grains se rassemblent sur les crêtes ; le creux des rides garde une poussière plus sombre.
      earth *= 1.0 + (small.b - 0.45) * 0.11 * ridged + (long4.b - 0.45) * 0.05 * swell;
      if (rich && slip > LESS) {
        vec2 down = slope / max(steep, 0.001);
        // Seize directions fixes, mêlées deux à deux : en suivant la pente point par point, la texture s'enroule autour des bosses comme du bois.
        float turn = atan(down.y, down.x) * 2.5464791, near = floor(turn), between = smoothstep(0.25, 0.75, turn - near);
        vec2 across = stepX.xz, along = stepY.xz;
        vec4 tongue = vec4(0.0), thread = vec4(0.0);
        for (int k = 0; k < 2; k++) {
          float aim = (near + float(k)) * 0.3926991;
          mat2 fall = mat2(-sin(aim), cos(aim), cos(aim), sin(aim));
          float part = k == 0 ? 1.0 - between : between;
          tongue += part * textureGrad(uDetail, (fall * xz) * vec2(0.21, 0.016), (fall * across) * vec2(0.21, 0.016), (fall * along) * vec2(0.21, 0.016));
          thread += part * textureGrad(uDetail, (fall * xz) * vec2(0.83, 0.05) + 0.4, (fall * across) * vec2(0.83, 0.05), (fall * along) * vec2(0.83, 0.05));
        }
        tilt += vec2(-down.y, down.x) * ((tongue.r - 0.5) * 0.24 + (thread.g - 0.5) * 0.2) * slip;
        earth *= 1.0 + (tongue.r - 0.5) * 0.14 * slip;
      }

      // La Casse : sable noir de rouille et d'huile.
      vec3 grime = mix(vec3(0.03, 0.025, 0.024), vec3(0.115, 0.066, 0.043), smoothstep(0.35, 0.7, broad.g * 0.35 + fine.a * 0.4 + broad.r * 0.35));
      float oily = zone.b * smoothstep(0.62, 0.72, broad.r * 0.6 + fine.r * 0.4);
      earth = mix(earth, grime, zone.b * (0.74 + 0.22 * smoothstep(0.3, 0.6, broad.r + fine.g * 0.3)));
      // La roche : rouge, en bancs, lue de côté pour ne pas s'étirer.
      earth = mix(earth, mix(vec3(0.27, 0.142, 0.09), vec3(0.37, 0.215, 0.135), fine.g), zone.a * 0.7 * (1.0 - tar));
      float rough = 0.95;
      float stoneH = 0.0;
      vec3 crag = vec3(0.0);
      // Les cartes de relief : seulement quand les matières sont complètes. bite : leur pente, dans le repère du monde.
      bool fineRelief = uPlain < 0.5;
      vec2 bite = vec2(0.0);
      float carvedSalt = 0.0;
      if (!rich) {
        // La roche en deux lectures : ses bancs, et le vernis sombre.
        vec4 bank = texture2D(uDetail, vec2(vLp.y * 0.046, (xz.x + xz.y) * 0.004));
        earth = mix(earth, mix(vec3(0.125, 0.066, 0.04), vec3(0.285, 0.172, 0.108), smoothstep(0.3, 0.7, bank.g)) * (0.68 + 0.5 * fine.g), cliff);
      } else if (cliff > LESS) {
        // Deux faces fixes plutôt que l'axe de la pente : il tourne d'un point à l'autre, et la roche prenait un air de bois veiné.
        vec2 face = pow(abs(slope), vec2(3.0)) + 1e-5;
        face /= face.x + face.y;
        // La face presque de profil ne pèse rien : on ne la lit pas.
        face = max(face - 0.03, 0.0);
        face /= face.x + face.y;
        #define WALL(name, k) vec4 name = vec4(0.0); { const vec2 K = k; if (face.x > 0.0) name += textureGrad(uDetail, vLp.zy * K, stepX.zy * K, stepY.zy * K) * face.x; if (face.y > 0.0) name += textureGrad(uDetail, vLp.xy * K + 0.37, stepX.xy * K, stepY.xy * K) * face.y; }
        const vec3 O = vec3(0.0);
        WALL(s0, vec2(0.021, 0.033))
        WALL(s1, vec2(0.11, 0.19))
        WALL(s2, vec2(0.53, 0.71))
        WALL(curtain, vec2(0.06, 0.011))
        WALL(s3, vec2(2.1, 2.6))
        WALL(slab, vec2(0.075, 0.05))
        // Des bancs presque plats, qui ondulent à peine : trop de courbes, et la paroi a l'air pétrie.
        float layer = vLp.y * 0.42 + (textureLod(uDetail, vLp.zy * 0.013, 4.0).r * face.x + textureLod(uDetail, vLp.xy * 0.013 + 0.37, 4.0).r * face.y) * 1.5 + s1.r * 0.1;
        // Leur pas suit la hauteur, et un peu le reste.
        vec2 stride = vec2(abs(stepX.y) * 0.42 + length(stepX.xz) * 0.05, abs(stepY.y) * 0.42 + length(stepY.xz) * 0.05);
        #define BANK(k, v) textureGrad(uDetail, vec2(layer * k, v), vec2(stride.x * k, 0.0), vec2(stride.y * k, 0.0))
        float band = BANK(0.11, far.r * 0.2).g * 0.7 + s1.r * 0.3;
        vec3 stone = mix(vec3(0.125, 0.066, 0.04), vec3(0.255, 0.148, 0.09), smoothstep(0.3, 0.7, band));
        stone = mix(stone, vec3(0.33, 0.235, 0.155), smoothstep(0.6, 0.74, BANK(0.043, 0.7).r) * 0.8);
        // Le vernis du désert coule en rideaux sombres.
        stone *= 1.0 - 0.3 * smoothstep(0.52, 0.78, curtain.r * 0.6 + s1.g * 0.2 + s0.g * 0.2);
        float crack = smoothstep(0.8, 1.0, s1.a) * 0.3 + smoothstep(0.8, 0.96, s2.a) * 0.3;
        // Entre deux bancs, un joint creux et sombre ; en travers, des fentes qui découpent la pierre en blocs.
        float sheet = BANK(0.19, 0.13).g;
        float sharp = 0.05 + 0.0014 * away;
        float bedding = (1.0 - smoothstep(0.0, sharp, abs(sheet - 0.52 + (s2.r - 0.5) * 0.07))) * smoothstep(0.35, 0.6, s1.g * 0.6 + s0.g * 0.4) * (1.0 - smoothstep(60.0, 220.0, away));
        float split = smoothstep(0.84, 0.97, slab.a) * (1.0 - smoothstep(90.0, 260.0, away));
        stone *= (0.56 + 0.42 * s2.g + 0.42 * s3.g) * (1.0 - 0.5 * crack) * (1.0 - 0.5 * bedding) * (1.0 - 0.5 * split);
        earth = mix(earth, stone, cliff);
        // Le relief de la paroi : des bancs durs qui débordent, des joints verticaux, des bosses larges.
        // Lu flou exprès : du détail fin ici couvrirait la roche de taches noires, comme un pelage.
        float e = clamp(away * 0.006, 0.22, 2.4);
        float soft = 2.4 + log2(1.0 + away * 0.02);
        #define LUMP(o) (textureLod(uDetail, (vLp.zy + o.zy) * vec2(0.05, 0.09), soft).r * face.x + textureLod(uDetail, (vLp.xy + o.xy) * vec2(0.05, 0.09) + 0.37, soft).r * face.y)
        #define JOINT(o) (textureLod(uDetail, (vLp.zy + o.zy) * vec2(0.045, 0.011), soft).g * face.x + textureLod(uDetail, (vLp.xy + o.xy) * vec2(0.045, 0.011) + 0.37, soft).g * face.y)
        #define BED(y) textureLod(uDetail, vec2((layer + (y) * 0.42) * 0.052, 0.31), 2.0 + log2(1.0 + away * 0.012)).r
        #define RELIEF(o) (LUMP(o) * 2.3 + smoothstep(0.42, 0.6, BED(o.y)) * 0.75 + smoothstep(0.36, 0.56, JOINT(o)) * 0.55)
        const vec3 OX = vec3(1.0, 0.0, 1.0);
        const vec3 OY = vec3(0.0, 1.0, 0.0);
        float bed0 = BED(0.0), joint0 = JOINT(O);
        float r0 = LUMP(O) * 2.3 + smoothstep(0.42, 0.6, bed0) * 0.75 + smoothstep(0.36, 0.56, joint0) * 0.55;
        vec3 ex = OX * e;
        vec3 ey = OY * e;
        vec2 rise = vec2(RELIEF(ex) - r0, RELIEF(ey) - r0) / e;
        // Sous un banc et dans un joint, l'ombre reste ; sur l'arête, la pierre est usée et claire.
        float ledge = smoothstep(0.42, 0.6, bed0);
        float seam = 1.0 - smoothstep(0.38, 0.5, joint0);
        earth *= mix(1.0, (0.78 + 0.34 * ledge) * (1.0 - 0.22 * seam) * (1.0 - 0.3 * clamp(rise.y, 0.0, 1.0)), cliff);
        rise *= min(1.0, 0.7 / max(length(rise), 1e-3));
        stoneH += (s2.g * 0.15 + s3.g * 0.05 - bedding * 0.1 - split * 0.14) * cliff * (1.0 - smoothstep(20.0, 80.0, away));
        // De près, la pierre : bancs, fentes, grain rongé. La carte suit les mêmes couches que la couleur.
        vec2 chisel = vec2(0.0);
        if (fineRelief) {
          stoneH = 0.0;
          // La pierre affleure dès que la pente est raide, même sous un voile de sable.
          float stony0 = smoothstep(0.0, 0.6, cliff);
          float high = layer / 0.42;
          vec2 climb = stride / 0.42;
          #define SLAB(name, k, o) vec4 name = vec4(0.0); { if (face.x > 0.0) name += textureGrad(uRock, vec2(vLp.z, high) * k + o, vec2(stepX.z, climb.x) * k, vec2(stepY.z, climb.y) * k) * face.x; if (face.y > 0.0) name += textureGrad(uRock, vec2(vLp.x, high) * k + o + 0.37, vec2(stepX.x, climb.x) * k, vec2(stepY.x, climb.y) * k) * face.y; }
          SLAB(big, 0.087, 0.0)
          float tight = 1.0 - smoothstep(14.0, 45.0, away);
          vec4 tiny = vec4(0.5, 0.5, 0.76, 0.8);
          if (tight > 0.0) { SLAB(bits, 0.41, 0.23) tiny = mix(tiny, bits, tight); }
          chisel = ((big.rg - 0.5) * 1.8 + (tiny.rg - 0.5) * 1.2) * (1.0 - smoothstep(160.0, 520.0, away)) * stony0;
          earth *= mix(1.0, (0.3 + 0.88 * big.a) * (0.4 + 0.75 * tiny.a), stony0);
          rough = mix(rough, clamp(big.b * 0.6 + tiny.b * 0.5, 0.5, 1.0), cliff);
        }
        crag = vec3(face.y * chisel.x, chisel.y, face.x * chisel.x);
        crag += (vec3(face.y, 0.0, face.x) * rise.x + vec3(0.0, 1.0, 0.0) * rise.y) * cliff * mix(1.0, 0.32, smoothstep(50.0, 240.0, away)) * (1.0 - smoothstep(300.0, 800.0, away));
      }
      // Le lac de sel : des plaques, leurs bourrelets, et la poussière qui les ternit.
      if (salt > LESS) {
        vec4 cell = AT(uDetail, 0.031, 0.17 + (fine.rg - 0.5) * 0.012);
        float rib = smoothstep(0.7, 0.93, cell.a);
        float net = smoothstep(0.74, 0.94, AT(uDetail, 0.21, 0.0).a);
        vec3 white = mix(vec3(0.5, 0.445, 0.37), vec3(0.76, 0.725, 0.66), smoothstep(0.28, 0.72, broad.r * 0.6 + fine.r * 0.4));
        white *= 0.86 + 0.2 * grain.g;
        white = mix(white, white * vec3(0.74, 0.7, 0.66), net * 0.5);
        white = mix(white, vec3(0.8, 0.78, 0.73), rib * 0.7);
        earth = mix(earth, white, salt);
        rough = mix(rough, 0.72 + 0.2 * fine.g, salt);
        stoneH += (rib * 0.055 + net * -0.018 + grain.g * 0.012) * salt;
      }

      // La croûte, de près : bourrelets de cristaux, cloques, plaques polies. Elle sert aussi aux creux durcis.
      float baked = max(salt, crust * 0.55);
      if (fineRelief && baked > LESS) {
        const mat2 turned2 = mat2(0.6, 0.8, -0.8, 0.6);
        vec4 rime = AT(uSalt, 0.23, 0.0);
        // La même en plus grand et de travers : on ne voit pas le motif revenir.
        vec4 rime2 = textureGrad(uSalt, turned2 * xz * 0.071 + 0.4, turned2 * stepX.xz * 0.071, turned2 * stepY.xz * 0.071);
        bite = ((rime.rg - 0.5) * 0.75 + (rime2.rg - 0.5) * turned2 * 0.7) * baked * (1.0 - smoothstep(90.0, 320.0, away));
        float bump = rime.a * 0.5 + rime2.a * 0.5;
        earth *= mix(1.0, 0.76 + 0.5 * bump, baked * 0.8);
        rough = mix(rough, clamp(rime.b * 0.55 + rime2.b * 0.55, 0.3, 1.0), salt);
        rough -= (0.8 - rime.b) * 0.16 * crust * (1.0 - salt);
        // La hauteur des bourrelets sert encore à l'eau, qui les laisse dépasser ; leur pente, elle, vient de la carte.
        stoneH += (bump - 0.5) * 0.06 * salt;
        carvedSalt = salt;
      }

      // Du gravier, là où le vent n'a laissé que lui.
      float stony = clamp(crust * 1.15 + buried * 0.6 + zone.a * 0.55 * (1.0 - cliff) + zone.b * 0.25 + smoothstep(0.62, 0.78, broad.a) * 0.25 * loose, 0.0, 1.0) * (1.0 - salt) * (1.0 - tar);
      float near = 1.0 - smoothstep(26.0, 75.0, away);
      vec4 stones = vec4(0.0), stones2 = vec4(0.0);
      float bit = 0.0, bit2 = 0.0;
      if (rich && stony * near > LESS) {
        stones = AT(uPebbles, 0.25, bend * 0.3);
        bit = stones.b * smoothstep(0.0, 0.45, stony - stones.a * 0.55) * near;
      }
      if (rich && stony > 0.1) {
        const mat2 askew = mat2(0.8, -0.6, 0.6, 0.8);
        stones2 = textureGrad(uPebbles, askew * xz * 0.097, askew * stepX.xz * 0.097, askew * stepY.xz * 0.097);
        bit2 = stones2.b * smoothstep(0.1, 0.5, stony - stones2.a * 0.5);
      }
      earth = mix(earth, mix(vec3(0.13, 0.095, 0.072), vec3(0.42, 0.335, 0.25), stones2.a) * (0.8 + 0.4 * grain.g), bit2 * 0.8);
      earth = mix(earth, mix(vec3(0.15, 0.105, 0.075), vec3(0.45, 0.35, 0.25), stones.a), bit * 0.85);
      // Un caillou verni par le vent luit un peu ; le sable, jamais.
      if (fineRelief) rough = mix(rough, 0.84 + 0.1 * stones.a, max(bit, bit2 * 0.7));
      tilt = mix(tilt, (stones.rg * 2.0 - 1.0) * 1.3, bit) + (stones2.rg * 2.0 - 1.0) * 0.75 * bit2;

      // Le métal enfoui : sable noirci de rouille, semé d'éclats qui brillent. Il disparaît là où on a gratté.
      float seam = smoothstep(0.14, 0.74, ore * (0.24 + 0.82 * fine.r + 0.68 * broad.g));
      earth = mix(earth, mix(vec3(0.062, 0.044, 0.037), vec3(0.165, 0.082, 0.048) * (1.0 - 0.45 * zone.b), smoothstep(0.3, 0.7, fine.a)), seam * (0.55 - 0.23 * zone.b));
      // Des bouts de tôle et des boulons, couchés de travers : ternes, un sur six accroche encore la lumière.
      float fleck = 0.0, glint = 0.0;
      vec3 scrap = vec3(0.0);
      if (ore > 0.12 && away < 95.0) {
        float plenty = ore * (0.2 + 0.86 * broad.r) * (1.0 - smoothstep(30.0, 95.0, away));
        for (int i = 0; i < 2; i++) {
          vec2 q = i == 0 ? xz * 1.8 : mat2(0.8, -0.6, 0.6, 0.8) * xz * 3.1;
          vec4 h = fract(sin(vec4(dot(floor(q), vec2(127.1, 311.7)), dot(floor(q), vec2(269.5, 183.3)), dot(floor(q), vec2(419.2, 371.9)), dot(floor(q), vec2(53.7, 97.3)))) * 43758.5453);
          vec2 c = fract(q) - 0.5 - (h.xy - 0.5) * 0.36 + (texture2D(uDetail, q * 0.31).rg - 0.5) * (i == 0 ? 0.2 : 0.12);
          float turn = h.z * 6.2832;
          c = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * c;
          float rim = max(abs(c.x + c.y * (h.w - 0.5)) / (0.1 + 0.2 * h.w), abs(c.y) / (0.045 + 0.13 * h.y * h.y));
          float soft = 0.06 + fwidth(rim);
          float one = (1.0 - smoothstep(1.0 - min(soft, 0.9), 1.0 + soft, rim)) * smoothstep(0.0, 0.16, plenty - h.x * 0.75 - h.z * 0.3);
          if (one <= fleck) continue;
          fleck = one;
          glint = one * step(0.84, h.w);
          scrap = mix(mix(vec3(0.05, 0.038, 0.032), vec3(0.18, 0.092, 0.052), h.y), vec3(0.24, 0.22, 0.185), step(0.72, fract(h.x * 7.0)));
        }
      }
      earth = mix(earth, mix(scrap * (0.75 + 0.5 * fine.g), vec3(0.31, 0.27, 0.21), glint), fleck * 0.76);

      // Les vieilles routes : bitume gris de soleil, fendu, dont le bord part en miettes sous le sable.
      if (tar > LESS) {
        float rift = min(1.0, smoothstep(0.78, 0.9, AT(uDetail, 0.047, 0.6).a) + 0.6 * smoothstep(0.82, 0.94, TA(uDetail, 0.13, 0.0).a));
        vec3 asphalt = mix(vec3(0.085, 0.08, 0.076), vec3(0.155, 0.143, 0.13), fine.g * 0.6 + grain.g * 0.4) * (0.8 + 0.45 * broad.g);
        // Les ornières, polies par les pneus.
        asphalt *= 1.0 - 0.16 * (smoothstep(1.4, 0.5, abs(off - 3.4)));
        asphalt = mix(asphalt, vec3(0.34, 0.24, 0.15), rift * 0.8);
        float paint = (1.0 - smoothstep(0.1, 0.16, off)) * smoothstep(0.52, 0.56, road.b) + (1.0 - smoothstep(0.08, 0.14, abs(off - 6.2)));
        asphalt = mix(asphalt, vec3(0.44, 0.41, 0.35), paint * smoothstep(0.6, 0.42, grain.r * 0.4 + fine.r * 0.3 + broad.g * 0.3) * 0.85);
        // Une peau de sable traîne partout sur la chaussée.
        asphalt = mix(asphalt, earth, 0.14 + 0.5 * smoothstep(0.42, 0.58, drift));
        earth = mix(earth, asphalt, tar);
        rough = mix(rough, 0.86, tar);
        stoneH += (grain.g * 0.02 - rift * 0.09) * tar;
      }

      // Les ornières : un fond tassé et plus sombre, des bourrelets de sable remué, la marque des crampons.
      vec2 apart = abs(xz - uRutsAt.xy) / uRutsAt.z;
      float fresh = (1.0 - smoothstep(0.38, 0.46, max(apart.x, apart.y))) * (1.0 - tar * 0.86) * (1.0 - cliff * 0.7);
      vec3 rut = vec3(0.0);
      vec2 cut = vec2(0.0);
      if (fresh > LESS) {
        #define RUT(o) textureGrad(uRuts, (xz + o) / uRutsAt.z, stepX.xz / uRutsAt.z, stepY.xz / uRutsAt.z).rgb
        rut = RUT(vec2(0.0)) * fresh;
        float px = max(0.1, away * 0.0016);
        const vec3 DEEP = vec3(-0.3, 0.15, -0.055);
        cut = (vec2(dot(RUT(vec2(px, 0.0)), DEEP), dot(RUT(vec2(0.0, px)), DEEP)) * fresh - dot(rut, DEEP)) / px;
      }
      float turned = max(rut.r, rut.g);
      tilt *= 1.0 - turned * 0.85;
      earth *= 1.0 - (0.2 * rut.r + 0.16 * rut.b) + 0.06 * rut.g;
      earth = mix(earth, earth * vec3(0.8, 0.75, 0.7), rut.r * salt * 0.8);
      tilt += (vec2(grain.g, fine.g) - 0.5) * 0.5 * rut.g;

      // Le grain : visible seulement de tout près.
      float close = 1.0 - smoothstep(4.0, 22.0, away);
      vec2 dustGrain = vec2(0.5);
      float quartz = 0.0;
      if (rich && close > 0.0) {
        vec4 g1 = AT(uPebbles, 1.7, 0.0), g2 = TA(uPebbles, 1.7, 0.5);
        dustGrain = vec2(g1.a, g2.a);
        if (fineRelief) {
          // Les gros grains, avec leur vraie pente ; ils sont de quartz, donc moins mats que la poussière autour.
          bite += (g1.rg + g2.gr - 1.0) * 0.34 * close * loose;
          quartz = max(g1.b * step(0.55, g1.a), g2.b * step(0.55, g2.a)) * close * loose;
          rough -= quartz * 0.14;
        }
      }
      earth *= 1.0 + ((dustGrain.x - 0.5) * 0.34 * close + (grain.g - 0.5) * 0.16 + (fine.g - 0.5) * 0.12) * (1.0 - tar * 0.5);
      tilt += (dustGrain - 0.5) * (fineRelief ? 0.16 : 0.3) * close * loose;

      // Des voiles de sable filent au ras du sol.
      float veil = 0.0;
      if (rich || uStorm > 0.25) veil = texture2D(uDetail, vec2(blow.x * 0.0065 - uTime * 0.16, blow.y * 0.035)).r * texture2D(uDetail, vec2(blow.x * 0.017 - uTime * 0.31, blow.y * 0.08 + 0.4)).g;
      veil = smoothstep(0.26, 0.5, veil) * (0.13 + 0.72 * uStorm) * (1.0 - 0.6 * max(cliff, zone.b * (1.0 - uStorm)));
      earth = mix(earth, vec3(0.47, 0.345, 0.225), veil);
      tilt *= 1.0 - veil * 0.6;
      bite *= (1.0 - veil * 0.6) * (1.0 - turned * 0.8);
      diffuseColor.rgb = earth;
      stoneH *= 1.0 - smoothstep(60.0, 260.0, away);
      ${BRINE}
      bite *= 1.0 - film;`,
    )
    // L'eau du lac de sel (mirror.ts).
    .replace('uniform vec3 diffuse;', `uniform vec3 diffuse;${BRINE_HEAD}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${BRINE_LIGHT}`)
    .replace('#include <dithering_fragment>', `#include <dithering_fragment>${BRINE_END}`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(rough, 0.42, glint), 0.5, oily * 0.7);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = glint * 0.5;')
    .replace('#include <normal_fragment_maps>', /* glsl */ `
      // Les rides penchent la pente du terrain. Le vent les pousse : leur axe suit la même rotation.
      vec2 lean = wind * tilt.x + vec2(-wind.y, wind.x) * tilt.y;
      normal = normalize((viewMatrix * vec4(normalize(relief - vec3(lean.x + cut.x + bite.x, 0.0, lean.y + cut.y + bite.y) * relief.y - crag), 0.0)).xyz);
      normal = bumped(-vViewPosition, normal, stoneH * (1.0 - carvedSalt), 1.0);`)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directDiffuse *= mix(0.04, 1.0, sunny) * (1.0 - 0.3 * rut.r * (1.0 - rut.g));\nreflectedLight.directSpecular *= sunny;\nreflectedLight.indirectDiffuse *= 1.0 - 0.35 * hollow * loose;')
    // Tout au loin, le plateau se perd dans la poussière avant que le sol ne s'arrête.
    .replace('#include <premultiplied_alpha_fragment>', /* glsl */ `
      vec3 sight = (vec4(vDustView, 0.0) * viewMatrix).xyz;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeToward(normalize(sight), 0.5), smoothstep(1100.0, 2500.0, length(sight)));`);
};
weathered(soil, 'soil');
