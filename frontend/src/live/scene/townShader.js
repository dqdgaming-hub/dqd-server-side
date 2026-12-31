/**
 * One material for the whole neighbourhood: walls with windows, shops, tiled roofs, roads, parked cars — so a phone
 * draws the street in a single step.  What a surface looks like is worked out per pixel from its "kind"; the light on it
 * comes ready-made from light/town.js (per corner for houses, from a map of the ground for roads and cars).
 *
 * The kind travels in the pattern coordinates: u = kind · SHIFT + u.  tint.w is the slot (see town.js): things in the way
 * sink into the ground.  Colours that shine by themselves (windows, shops, lamps) are meant as seen on the screen.
 */
import * as THREE from "three";
import { RANGE } from "../light/bake.js";
import { THINGS } from "../town.js";

export const SHIFT = 512;
export const KIND = { plain: 0, windows: 1, balcony: 2, office: 3, cottage: 4, shop: 5, roof: 6, tiles: 7, land: 8, road: 9, bare: 10, kerb: 11, paving: 12, rail: 13, lamp: 14, zebra: 15, body: 20, glass: 21, head: 22, tail: 23, trim: 24 };

/** GLSL shared with leaves and lamp glow, which have materials of their own: how far a thing has sunk, how hazy it is. */
export const SINK = `uniform float uSink[ ${THINGS.length} ];`;
export const HAZE = "uniform vec2 uFog; uniform vec3 uHaze;\nfloat haze( vec3 p ) { return smoothstep( uFog.x, uFog.y, length( p.xz - vec2( 0.0, 2.0 ) ) ); }";

const vertexShader = `
${SINK}
attribute vec4 tint; attribute vec4 irr;
varying vec3 vTint, vIrr, vPos, vN; varying vec2 vQ; varying float vY; flat varying float vKind, vSlot;
void main() {
  vKind = floor( ( uv.x + 256.0 ) / ${SHIFT}.0 ); vQ = vec2( uv.x - vKind * ${SHIFT}.0, uv.y );
  vSlot = floor( tint.w * 255.0 + 0.5 ); vTint = tint.rgb * tint.rgb; vIrr = irr.rgb * irr.rgb * ${RANGE.toFixed(2)};
  vec4 p = modelMatrix * vec4( position, 1.0 ); vY = p.y; p.y -= uSink[ int( vSlot ) ];
  vPos = p.xyz; vN = mat3( modelMatrix ) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const fragmentShader = `
uniform float uGain, uDark, uLit, uCalm, uOpen[ 9 ]; uniform vec3 uTop, uLow, uSun; uniform vec4 uRect; uniform sampler2D uNoise, uShops, uGround;
${HAZE}
varying vec3 vTint, vIrr, vPos, vN; varying vec2 vQ; varying float vY; flat varying float vKind, vSlot;

float hash( vec2 p ) { vec3 q = fract( p.xyx * vec3( 0.1031, 0.103, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/* how much of a pixel that is w wide lies between a and b */
float band( float x, float a, float b, float w ) { return clamp( ( min( x + 0.5 * w, b ) - max( x - 0.5 * w, a ) ) / w, 0.0, 1.0 ); }
float rect( vec2 p, vec4 r, vec2 w ) { return band( p.x, r.x, r.z, w.x ) * band( p.y, r.y, r.w, w.y ); }
/* lines every so many metres; an even grey once they are finer than a pixel */
float lines( float x, float every, float thick, float w ) { float d = ( fract( x / every + 0.5 ) - 0.5 ) * every; return mix( band( d, -0.5 * thick, 0.5 * thick, w ), thick / every, smoothstep( every * 0.35, every * 0.9, w ) ); }
vec3 skyIn( vec3 r ) { return mix( uLow * 0.2, mix( uLow, uTop, clamp( r.y * 1.5, 0.0, 1.0 ) ), smoothstep( -0.06, 0.06, r.y ) ) + ( 1.0 - uDark ) * vec3( 1.0, 0.9, 0.7 ) * pow( max( dot( r, uSun ), 0.0 ), 220.0 ) * 3.0; }

void main() {
  int kind = int( vKind + 0.5 );
  vec3 N = normalize( vN ), V = normalize( cameraPosition - vPos ), alb = vTint, lit = vIrr, shine = vec3( 0.0 );
  vec2 wq = max( fwidth( vQ ), vec2( 1e-5 ) ), g = abs( N.y ) > 0.7 ? vPos.xz : vec2( vPos.x * N.z - vPos.z * N.x, vY );
  vec3 fine = texture2D( uNoise, g * 0.13 ).rgb, wide = texture2D( uNoise, g * 0.021 + 0.37 ).rgb;
  float on = 0.0, mirror = 0.0;

  if ( kind == 0 ) alb *= 0.88 + 0.22 * fine.g;
  else if ( kind <= 4 ) { /* a wall: one cell per window and floor */
    vec2 m = vec2( 3.1, 3.05 ), id = floor( vQ ), c = ( vQ - id ) * m, w = wq * m;
    vec2 lean = vec2( V.x * N.z - V.z * N.x, V.y ) / max( dot( V, N ), 0.18 );
    float s = hash( id + vec2( vSlot * 7.0, vSlot * 3.0 + floor( N.x * 2.0 + N.z * 5.0 + 0.5 ) ) ), s2 = fract( s * 91.7 ), house = hash( vec2( vSlot, 3.0 ) );
    vec4 r = kind == 3 ? vec4( 0.05, 0.85, 3.05, 2.5 ) : kind == 4 ? vec4( 1.0, 0.95, 2.05, 2.15 ) : vec4( 0.9, 0.95, 2.2, 2.3 );
    float door = 0.0;
    if ( kind == 2 && c.x < 1.6 ) { r = vec4( 0.5, 0.06, 1.42, 2.2 ); door = 1.0; } else if ( kind == 2 ) r = vec4( 1.8, 0.95, 2.8, 2.2 );
    if ( id.y < 0.5 && s < 0.3 ) { r = vec4( 0.6, 0.0, 2.5, 2.45 ); door = 2.0; }
    float dirt = texture2D( uNoise, vec2( g.x * 0.31, vY * 0.022 + house ) ).b * smoothstep( 0.35, 0.75, wide.g );
    alb *= ( 0.86 + 0.24 * fine.g ) * ( 1.0 - 0.42 * smoothstep( 0.35, 0.8, dirt ) );
    alb = mix( alb, vec3( 0.66, 0.63, 0.57 ), 0.55 * ( band( c.y, 0.0, 0.13, w.y ) + rect( c, r + vec4( -0.1, -0.08, 0.1, 0.1 ), w ) ) );
    alb *= 1.0 - 0.32 * smoothstep( 1.9, 2.75, c.y ) * step( 0.5, id.y + 0.6 ); /* shade under the ledge */
    alb *= 0.72 + 0.28 * smoothstep( 0.0, 0.7, vY ); /* splashed and dusty near the ground */
    float hole = rect( c, r, w );
    if ( hole > 0.0 ) {
      vec2 p = c - lean * 0.17, k = ( p - r.xy ) / ( r.zw - r.xy ); float seen = rect( p, r, w );
      vec3 inside; float glassy = 0.0;
      if ( door > 1.5 ) { inside = mix( vec3( 0.2, 0.25, 0.27 ), vec3( 0.32, 0.27, 0.2 ), step( 0.5, house ) ) * ( 0.62 + 0.5 * lines( p.y, 0.12, 0.06, w.y ) ); }
      else {
        float bar = 1.0 - rect( p, r + vec4( 0.055, 0.055, -0.055, -0.055 ), w ); bar = max( bar, lines( p.x - r.x, ( r.z - r.x ) / ( kind == 3 ? 3.0 : 2.0 ), 0.045, w.x ) );
        float rods = kind == 3 || door > 0.5 ? 0.0 : lines( p.y - r.y, 0.15, 0.022, w.y );
        vec3 frame = kind == 3 ? vec3( 0.42, 0.44, 0.45 ) : mix( vec3( 0.13, 0.075, 0.04 ), vec3( 0.55, 0.54, 0.5 ), step( 0.55, house ) ), cloth = mix( vec3( 0.5, 0.42, 0.3 ), vec3( 0.28, 0.38, 0.42 ), step( 0.5, fract( s2 * 7.3 ) ) );
        float folds = 0.78 + 0.22 * sin( p.x * 41.0 + s * 20.0 ) * clamp( 1.0 - w.x * 12.0, 0.0, 1.0 );
        inside = mix( mix( vec3( 0.022, 0.028, 0.033 ), cloth * 0.45 * folds, step( 0.45, s2 ) * 0.8 ), frame, max( bar, rods * 0.6 ) ); glassy = 1.0 - max( bar, rods );
        /* somebody is at home */
        float home = step( s2, uLit * ( kind == 3 ? 0.55 : 1.0 ) ) * uDark, tone = fract( s2 * 23.0 );
        vec3 lamp = tone < 0.6 ? vec3( 1.0, 0.66, 0.3 ) : tone < 0.92 ? vec3( 0.86, 0.94, 1.0 ) : vec3( 0.45, 0.6, 1.0 );
        shine = lamp * ( 0.5 + 0.5 * k.y ) * ( tone > 0.3 ? folds : 1.0 ) * ( 0.55 + 0.45 * fract( s * 17.0 ) ); on = home * hole * seen * ( 1.0 - max( bar, rods * 0.75 ) ) * 0.92;
      }
      alb = mix( alb, mix( vTint * 0.4, inside, seen ), hole ); mirror = hole * seen * glassy * ( 0.1 + 0.6 * pow( 1.0 - max( dot( N, V ), 0.0 ), 3.0 ) );
    }
  }
  else if ( kind == 5 ) { /* a shop: the sign flat on the wall, everything below it further in */
    float n = floor( vQ.x ); vec2 p = vec2( vQ.x - n, vQ.y ), m = vec2( 3.66, 3.2 ), q = p;
    float open = step( 0.5, uOpen[ int( n ) ] ), in_ = 1.0, board = step( 0.773, p.y );
    if ( board < 0.5 ) { vec2 lean = vec2( V.x * N.z - V.z * N.x, V.y ) / max( dot( V, N ), 0.25 ); q = p - lean * mix( 0.12, 0.75, open ) / m; in_ = rect( q, vec4( 0.012, -0.03, 0.988, 0.768 ), wq ); q = clamp( q, vec2( 0.016, 0.004 ), vec2( 0.984, 0.765 ) ); }
    vec2 s = vec2( 0.2, 0.25 ), at = vec2( ( mod( n, 5.0 ) + q.x ) * s.x, 1.0 - ( floor( n / 5.0 ) + 2.0 * ( 1.0 - open ) + 1.0 - q.y ) * s.y );
    vec3 t = textureGrad( uShops, at, dFdx( vQ ) * s, dFdy( vQ ) * s ).rgb;
    alb = mix( vTint * 0.35, t, in_ ) * mix( mix( 0.9, 0.5, open ), 1.0, board );
    shine = mix( t * mix( 0.3, 1.0, in_ ), t * 1.05, board ); on = open * uDark * 0.94;
  }
  else if ( kind == 6 ) { alb *= ( 0.74 + 0.34 * fine.g ) * ( 1.0 - 0.45 * smoothstep( 0.5, 0.85, wide.b + 0.35 * ( fine.g - 0.5 ) ) ) * ( 1.0 - 0.25 * max( lines( vPos.x, 3.4, 0.05, wq.x ), lines( vPos.z, 3.4, 0.05, wq.y ) ) ); }
  else if ( kind == 7 ) { /* clay tiles: u along the ridge, v up the slope */
    float y = vQ.y / 0.32, row = floor( y ), x = vQ.x / 0.24 + 0.5 * mod( row, 2.0 ), near = clamp( 1.5 - 1.4 * max( wq.x / 0.24, wq.y / 0.32 ), 0.0, 1.0 );
    float t = ( 0.8 + 0.4 * hash( vec2( floor( x ), row ) ) ) * ( 0.8 + 0.28 * sin( fract( x ) * 6.283 ) ) * ( 1.0 - 0.5 * smoothstep( 0.24, 0.0, fract( y ) ) );
    alb *= mix( 0.86, t, near ) * ( 1.0 - 0.5 * smoothstep( 0.45, 0.8, wide.b ) ) * ( 0.85 + 0.3 * fine.g );
  }
  else if ( kind == 13 ) { float bar = max( lines( vQ.x, 0.13, 0.034, wq.x ), max( band( vQ.y, 0.0, 0.09, wq.y ), band( vQ.y, 0.92, 1.01, wq.y ) ) ); alb = mix( vec3( 0.05 ), alb, bar ); }
  else if ( kind == 14 ) { shine = vTint; on = uDark; alb = vec3( 0.75 ); }
  else { /* on the ground: light from its map */
    vec4 e = texture2D( uGround, ( vPos.xz - uRect.xy ) * uRect.zw ); lit = e.rgb * e.rgb * ${RANGE.toFixed(2)};
    if ( kind < 20 ) lit *= e.a; else lit *= 0.34 + 0.66 * clamp( dot( N, normalize( vec3( 0.0, 1.0, 0.0 ) + uSun * ( 1.0 - uDark ) * 0.7 ) ), 0.0, 1.0 );
    vec2 wp = max( fwidth( vPos.xz ), vec2( 1e-4 ) );
    if ( kind == 8 ) { float grass = smoothstep( 0.4, 0.62, wide.b + 0.4 * ( fine.g - 0.5 ) ); alb = mix( vTint * ( 0.75 + 0.5 * fine.r ), vec3( 0.105, 0.17, 0.045 ) * ( 0.55 + 0.9 * fine.r ), grass ); }
    else if ( kind == 12 ) { vec2 t = floor( vPos.xz / 0.6 ); float near = 1.0 - smoothstep( 0.2, 0.7, max( wp.x, wp.y ) ); alb *= ( 0.8 + 0.2 * hash( t ) * near + 0.18 * fine.g ) * ( 1.0 - 0.4 * max( lines( vPos.x, 0.6, 0.022, wp.x ), lines( vPos.z, 0.6, 0.022, wp.y ) ) ) * ( 1.0 - 0.3 * smoothstep( 0.55, 0.85, wide.b ) ); }
    else if ( kind == 11 ) alb = mix( vec3( 0.62, 0.6, 0.54 ), vec3( 0.03 ), band( mod( vQ.x, 1.6 ), 0.0, 0.8, wq.x ) ) * ( 0.7 + 0.45 * fine.g );
    else if ( kind < 20 ) { /* asphalt */
      alb = vec3( 0.05, 0.052, 0.056 ) * ( 0.62 + 0.8 * fine.r ) * ( 0.8 + 0.4 * wide.g );
      float side = abs( vQ.y ), wear = ( 0.72 + 0.28 * smoothstep( 0.15, 0.5, fine.g ) ) * smoothstep( 0.02, 0.4, fine.r + 0.35 * wide.g );
      if ( kind == 9 ) {
        alb *= 1.0 - 0.2 * exp( -16.0 * ( side - 0.95 ) * ( side - 0.95 ) ) - 0.2 * exp( -16.0 * ( side - 2.35 ) * ( side - 2.35 ) );
        alb = mix( alb, vec3( 0.2, 0.165, 0.12 ), 0.5 * smoothstep( 2.7, 3.4, side + 0.5 * ( fine.g - 0.5 ) ) );
        float white = band( mod( vQ.x, 4.8 ), 0.0, 2.2, wq.x ) * band( side, -0.06, 0.06, wq.y ) + band( side, 2.98, 3.09, wq.y );
        alb = mix( alb, vec3( 0.62 ), min( white, 1.0 ) * wear * 0.86 );
      } else if ( kind == 10 ) alb = mix( alb, vec3( 0.17, 0.145, 0.11 ), 0.42 * smoothstep( 0.45, 0.75, wide.b ) );
      else alb = mix( alb, vec3( 0.66 ), band( mod( vQ.x, 1.0 ), 0.24, 0.76, wq.x ) * wear * 0.88 );
    }
    else if ( kind == 20 ) mirror = 0.035 + 0.3 * pow( 1.0 - max( dot( N, V ), 0.0 ), 3.0 );
    else if ( kind == 21 ) mirror = 0.09 + 0.55 * pow( 1.0 - max( dot( N, V ), 0.0 ), 3.0 );
    else if ( kind == 22 ) { shine = vec3( 1.0, 0.94, 0.82 ); on = uDark; }
    else if ( kind == 23 ) { shine = vec3( 0.95, 0.07, 0.05 ); on = 0.25 + 0.7 * uDark; }
  }

  vec3 c = alb * lit * uGain * 0.3183;
  #ifdef TONE_MAPPING
    c = toneMapping( c );
  #endif
  c += mirror * skyIn( reflect( -V, N ) );
  c = mix( c, shine, on );
  c = mix( c, vec3( dot( c, vec3( 0.3, 0.59, 0.11 ) ) ), uCalm );
  gl_FragColor = vec4( mix( c, uHaze, haze( vPos ) ), 1.0 );
  #include <colorspace_fragment>
}`;

/** @param U the uniforms shared by all materials (materials.js) */
export function townMaterial(U) {
  const own = ["Gain", "Dark", "Lit", "Calm", "Open", "Top", "Low", "Sun", "Rect", "Noise", "Shops", "Ground", "Fog", "Haze", "Sink"];
  const m = new THREE.ShaderMaterial({ uniforms: Object.fromEntries(own.map((n) => [`u${n}`, U[n.toLowerCase()]])), vertexShader, fragmentShader });
  m.name = "town";
  return m;
}
/** What the street's materials share: filled by materials.js. */
export const townUniforms = () => ({
  dark: { value: 1 }, lit: { value: 0.4 }, calm: { value: 0 }, open: { value: new Array(9).fill(1) }, top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) },
  rect: { value: new THREE.Vector4(-54, -48, 1 / 108, 1 / 104) }, noise: { value: null }, shops: { value: null }, ground: { value: null }, fog: { value: new THREE.Vector2(26, 48) }, haze: { value: new THREE.Color() }, sink: { value: new Array(THINGS.length).fill(0) },
});
