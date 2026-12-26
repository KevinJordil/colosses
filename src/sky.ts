import * as THREE from 'three';
import { air, DUST } from './materials';

/**
 * Le ciel d'une fin d'après-midi au désert : bleu passé au zénith, voilé de poussière claire à l'horizon,
 * des cirrus étirés par le vent très haut, et quelques bancs plus bas que le soleil éclaire par la tranche.
 */
const fragmentShader = /* glsl */ `
  varying vec3 d;
  ${DUST}
  /** Épaisseur d'une couche de nuages à cet endroit. */
  float cirrus(vec2 p) {
    vec2 w = vec2(0.86, 0.51);
    vec2 q = vec2(dot(p, w), dot(p, vec2(-w.y, w.x)));
    q += (texture2D(uDetail, p * 0.021).rg - 0.5) * 0.8;
    float streak = texture2D(uDetail, q * vec2(0.013, 0.085) - uTime * vec2(0.00022, 0.0)).r * 0.6 + texture2D(uDetail, q * vec2(0.045, 0.24) - uTime * vec2(0.0003, 0.0)).g * 0.4;
    float where = texture2D(uDetail, p * 0.011 + 0.3).r;
    return smoothstep(0.42, 0.85, streak * 0.7 + where * 0.45);
  }
  float bancs(vec2 p) {
    p -= uTime * vec2(0.0016, 0.0009);
    vec2 bent = p + (texture2D(uDetail, p * 0.05).rg - 0.5) * 0.9;
    float n = texture2D(uDetail, bent * 0.032).r * 0.62 + texture2D(uDetail, bent * 0.11 + 0.2).r * 0.26 + texture2D(uDetail, bent * 0.36).g * 0.12;
    return smoothstep(0.52 - 0.1 * uStorm, 0.78, n);
  }
  void main() {
    vec3 n = normalize(d);
    float h = max(n.y, 0.0);
    float toward = dot(n, uSun);
    float front = max(toward, 0.0);
    // L'air lui-même : profond en haut, plus clair et plus chaud à mesure que le regard traverse la poussière.
    float air0 = exp(-h * 3.2);
    vec3 col = mix(vec3(0.085, 0.145, 0.235), vec3(0.4, 0.4, 0.37), air0);
    col *= 0.86 + 0.3 * smoothstep(-0.8, 0.9, toward);
    // L'auréole : large et douce, puis serrée autour du disque.
    col += vec3(0.62, 0.42, 0.24) * (0.5 * pow(front, 5.0) + 0.9 * pow(front, 40.0));

    if (n.y > 0.01) {
      vec2 p = n.xz / (h + 0.09);
      vec2 s = normalize(uSun.xz);
      float lit = 0.35 + 0.65 * pow(front, 3.0);
      float c = cirrus(p * 2.1) * smoothstep(0.03, 0.25, h);
      col = mix(col, vec3(0.78, 0.71, 0.62) * (0.62 + 0.9 * lit), c * 0.42);
      if (uPlain < 0.5) {
        vec2 q = p * 3.4;
        float b = bancs(q);
        if (b > 0.0) {
          // Ce qui se trouve entre ce nuage et le soleil lui fait de l'ombre.
          float shade = bancs(q + s * 0.55) * 0.6 + bancs(q + s * 1.3) * 0.4;
          vec3 cloud = mix(vec3(0.92, 0.76, 0.58) * (0.75 + 1.5 * lit * lit), vec3(0.27, 0.265, 0.275), clamp(shade * 0.75 + b * 0.35, 0.0, 1.0));
          col = mix(col, cloud, b * 0.8 * smoothstep(0.02, 0.2, h));
        }
      }
    }
    col += vec3(26.0, 19.0, 12.0) * smoothstep(0.99955, 0.99975, toward) * (1.0 - 0.97 * uStorm);
    float bank = textureLod(uDetail, vec2(atan(n.x, n.z) * 0.477465 - uTime * 0.002, h * 0.8 + uTime * 0.0004), 0.0).r;
    // Une tempête qui vient ou qui tombe remplit d'abord le bas du ciel : une tour au loin n'y est jamais plus claire que lui.
    float veil = max(smoothstep(0.2 + 0.1 * bank, -0.02, n.y), min(1.0, uStorm * mix(4.0, 1.0, smoothstep(0.0, 0.65, n.y))) * mix(1.0, 0.82 + 0.18 * bank, smoothstep(0.0, 0.3, n.y)));
    col = mix(col, hazeToward(n, bank), veil * veil * (3.0 - 2.0 * veil));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createSky(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(2900, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: air,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader,
    }),
  );
}

/** Ce que reflète l'acier : le ciel, et le sable éclairé dessous, qui renvoie une lueur chaude dans les ombres. */
export function reflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  // Un ciel à lui : celui du décor suit la caméra, sur un calque que ce reflet ne voit pas.
  const sky = createSky();
  const world = new THREE.Scene();
  world.add(sky);
  const sand = new THREE.Mesh(new THREE.SphereGeometry(2500, 24, 12, 0, Math.PI * 2, Math.PI * 0.515, Math.PI * 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.205, 0.125), side: THREE.BackSide }));
  world.add(sand);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(world, 0.012, 1, 3000);
  sand.geometry.dispose();
  sand.material.dispose();
  sky.geometry.dispose();
  return texture;
}
