import * as THREE from 'three';
import { air } from './materials';

/**
 * Des ombres douces comme au soleil : nettes au pied d'une roue, floues sous le haut d'une tour. Le soleil n'est pas un point ;
 * plus l'objet est loin de son ombre, plus le bord s'étale.
 * Pour chaque point : on cherche d'abord ce qui le cache, et à quelle distance ; puis on lit l'ombre dans un disque de cette largeur.
 *
 * Remplace le calcul de three pour toutes les matières à la fois : à importer avant qu'aucune ne serve.
 * three compare déjà les profondeurs pendant la lecture (`sampler2DShadow`), ce qui cache la distance. Mais il remplit aussi,
 * pour rien, l'image en couleurs de la carte d'ombres : on y range la profondeur entière, et la distance ne coûte aucune passe de plus.
 */

/** Réglages lus par toutes les matières : lectures (0 : l'ombre simple de three), largeur et profondeur de la carte en mètres, largeur du flou par mètre, flou le plus large. */
export const dial = new Float32Array(5);
/** Le flou grandit de tant par mètre entre l'objet et son ombre. Le vrai soleil ferait 0,009 ; celui du film est voilé de poussière. */
const SPREAD = 0.03;
const WIDEST = 1.5;

/** La lampe de la scène qu'on dessine. */
let lamp: THREE.DirectionalLight | null = null;
let gpu: THREE.WebGLRenderer | null = null;
/** La profondeur de la carte d'ombres du moment. Toujours le même objet pour les matières ; ce qu'il montre change avec la scène. */
class Raw extends THREE.ExternalTexture {
  override clone() {
    return this;
  }
}
const raw = new Raw();
Object.defineProperty(raw, 'sourceTexture', {
  get: () => (lamp?.shadow.map && gpu ? ((gpu.properties.get(lamp.shadow.map.texture) as { __webglTexture?: WebGLTexture }).__webglTexture ?? null) : null),
  set: () => {},
});

const { ShaderChunk, ShaderLib } = THREE;
/** Un morceau de three a changé de forme : mieux vaut le dire que perdre les ombres sans bruit. */
function swap(from: string, a: string, b: string) {
  if (!from.includes(a)) throw new Error(`soft.ts : three a changé, introuvable : ${a.slice(0, 60)}`);
  return from.replace(a, b);
}

ShaderLib.depth.fragmentShader = swap(ShaderLib.depth.fragmentShader, 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = packDepthToRGBA( fragCoordZ );');

ShaderChunk.shadowmap_pars_fragment += /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
#define SOFT_SHADOWS
uniform highp sampler2D softRaw;
uniform float softDial[ 5 ];
/** Pente de la surface vue du soleil : sans elle, un disque large ferait de l'ombre au sol sur lui-même. */
vec2 softSlope = vec2( 0.0 );
float softDepth( ivec2 cell ) { return dot( texelFetch( softRaw, cell, 0 ), vec4( 0.99609375, 0.99609375 / 256.0, 0.99609375 / 65536.0, 1.0 / 16777216.0 ) ); }
float softShadow( sampler2DShadow map, vec2 size, float strength, float bias, float radius, vec4 coord ) {
  float lit = 1.0;
  vec3 at = coord.xyz / coord.w;
  if ( softDial[ 0 ] < 0.5 ) lit = getShadow( map, size, strength, bias, radius, coord );
  else if ( at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0 && at.z <= 1.0 ) {
    bool fine = softDial[ 0 ] > 1.5;
    float wide = softDial[ 1 ], deep = softDial[ 2 ], spread = softDial[ 3 ] * 0.5, most = softDial[ 4 ];
    float dot1 = wide / size.x;
    // Pente en mètres par mètre ; au-delà, la surface est presque de profil et ne reçoit rien.
    vec2 slope = softSlope * deep / wide;
    float steep = length( slope );
    slope *= min( 1.0, 6.0 / max( steep, 1e-4 ) );
    float slack = 0.03 + dot1 * ( 0.7 + 0.6 * min( steep, 6.0 ) );
    // Un bruit fixe à l'écran, différent d'un point à son voisin : il tourne le disque.
    float turn = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
    int looks = fine ? 12 : 7;
    float gaps = 0.0, hits = 0.0;
    bool open = false;
    for ( int i = 0; i < 12; i ++ ) {
      if ( i >= looks ) break;
      // Serré au centre : une ombre proche se joue sur quelques centimètres.
      float k = ( float( i ) + 0.5 ) / float( looks );
      float r = max( most * k * k, dot1 * 0.5 );
      float a = float( i ) * 2.399963 + turn;
      vec2 off = vec2( cos( a ), sin( a ) ) * r;
      ivec2 cell = clamp( ivec2( ( at.xy + off / wide ) * size ), ivec2( 0 ), ivec2( size ) - 1 );
      float gap = ( at.z - softDepth( cell ) ) * deep + dot( slope, off );
      if ( gap < slack ) open = true;
      // Il ne compte que si son propre flou arrive jusqu'ici : ce qui passe loin au-dessus ne brouille pas le pied d'une roue.
      else if ( r <= gap * spread + dot1 * 1.5 ) { gaps += gap; hits += 1.0; }
    }
    lit = 0.0;
    float disc = max( min( gaps / max( hits, 1.0 ) * spread, most ), dot1 * 0.85 );
    // Tout était caché, partout où l'on a regardé : la moitié des lectures suffit. Aucune, et le bord poivrerait.
    int reads = disc < dot1 * 2.0 ? 5 : ! fine ? 10 : open ? 24 : 12;
    for ( int i = 0; i < 24; i ++ ) {
      if ( i >= reads ) break;
      vec2 off = vogelDiskSample( i, reads, turn ) * disc;
      lit += texture( map, vec3( at.xy + off / wide, at.z + ( dot( slope, off ) - slack ) / deep ) );
    }
    lit /= float( reads );
    lit = mix( 1.0, lit, strength );
  }
  return lit;
}
#endif
`;

ShaderChunk.lights_fragment_begin = /* glsl */ `
#ifdef SOFT_SHADOWS
{
  // Mesurée ici, hors de toute branche : dedans, la carte graphique ne sait plus dériver.
  vec3 softX = dFdx( vDirectionalShadowCoord[ 0 ].xyz ), softY = dFdy( vDirectionalShadowCoord[ 0 ].xyz );
  float softTurn = softX.x * softY.y - softX.y * softY.x;
  if ( abs( softTurn ) > 1e-16 ) softSlope = vec2( softY.y * softX.z - softX.y * softY.z, softX.x * softY.z - softY.x * softX.z ) / softTurn;
}
#else
#define softShadow getShadow
#endif
` + swap(ShaderChunk.lights_fragment_begin, 'getShadow( directionalShadowMap[ i ],', 'softShadow( directionalShadowMap[ i ],');

for (const kind of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) Object.assign(ShaderLib[kind].uniforms, { softRaw: { value: raw }, softDial: { value: dial } });

/** Les ombres de cette scène viennent de cette lampe. À dire une fois ; ensuite tout se règle seul d'après la qualité (`air.uPlain`, taille de la carte). */
export function soften(scene: THREE.Scene, light: THREE.DirectionalLight) {
  const { shadow } = light, simple = shadow.normalBias;
  scene.onBeforeRender = (renderer) => {
    [gpu, lamp] = [renderer as THREE.WebGLRenderer, light];
    const { camera } = shadow, soft = soften.on && air.uPlain.value < 0.5;
    dial.set([soft ? (shadow.mapSize.x > 2048 ? 2 : 1) : 0, camera.right - camera.left, camera.far - camera.near, SPREAD, WIDEST]);
    // La pente est comptée à part : plus besoin de décoller l'ombre de son objet.
    shadow.normalBias = soft ? Math.min(simple, 0.04) : simple;
  };
}

/** Éteint : l'ombre simple, avec le reste des belles matières. */
soften.on = true;

const [side, up, spot] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** Fait avancer la lampe d'un point entier de sa carte à la fois : sinon le bord des ombres frémit dès que la machine roule. */
export function steady(light: THREE.DirectionalLight) {
  const { camera, mapSize } = light.shadow, step = (camera.right - camera.left) / mapSize.x;
  const ray = spot.copy(light.position).sub(light.target.position).normalize();
  // Les mêmes axes que la caméra de l'ombre (`lookAt`).
  side.crossVectors(camera.up, ray).normalize();
  up.crossVectors(ray, side);
  for (const axis of [side, up]) {
    const over = light.target.position.dot(axis);
    const back = Math.round(over / step) * step - over;
    light.position.addScaledVector(axis, back);
    light.target.position.addScaledVector(axis, back);
  }
}
