/**
 * What is on the TVs and the theatre screen: drawn live by the graphics card, so nothing has to be downloaded.
 * Free place → a calm start screen that says so; in use → a race, a football match, a film or the game's own picture.
 */
import * as THREE from "three";
import { canvasTexture } from "./materials.js";

export const SHOW = { off: 0, idle: 1, art: 2, race: 3, football: 4, film: 5, drive: 6, feed: 7 };

const FRAGMENT = `
  uniform float show, time, seed, wide, ratio; uniform sampler2D art, card, feed; uniform vec4 g[ 6 ]; varying vec2 vUv;
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float box( vec2 p, vec2 c, vec2 h, float r ) { vec2 q = abs( p - c ) - h + r; return smoothstep( 0.004, -0.004, length( max( q, 0.0 ) ) - r ); }

  // PS5-style start screen: slow ribbons of light and drifting dust
  vec3 idle( vec2 p, float t ) {
    vec3 c = mix( vec3( 0.01, 0.03, 0.09 ), vec3( 0.03, 0.16, 0.36 ), p.y );
    for ( int i = 0; i < 4; i++ ) { float k = float( i ), y = 0.42 + 0.13 * sin( p.x * ( 1.6 + k * 0.5 ) + t * ( 0.18 + k * 0.05 ) + k * 1.7 ) + 0.05 * sin( p.x * 5.0 - t * 0.3 + k ), d = abs( p.y - y ); c += mix( vec3( 0.05, 0.3, 0.62 ), vec3( 0.16, 0.62, 0.7 ), k / 3.0 ) * ( 0.0045 / ( d + 0.012 ) + exp( -d * 9.0 ) * 0.09 ); }
    vec2 g = p * vec2( 16.0, 9.0 ) + vec2( t * 0.12, -t * 0.2 ); vec2 id = floor( g ); float h = hash( id );
    c += step( 0.8, h ) * smoothstep( 0.07, 0.0, length( fract( g ) - 0.5 + 0.3 * sin( vec2( t + h * 9.0, t * 0.7 + h * 5.0 ) ) ) ) * vec3( 0.5, 0.8, 1.0 ) * 0.5;
    return c;
  }
  // driving into the evening sun
  vec3 race( vec2 p, float t ) {
    float bend = sin( t * 0.33 ) * 0.9 + sin( t * 0.71 ) * 0.4, hor = 0.56 + 0.008 * sin( t * 9.0 );
    vec3 c;
    if ( p.y > hor ) {
      float y = ( p.y - hor ) / ( 1.0 - hor ); c = mix( vec3( 1.0, 0.62, 0.32 ), vec3( 0.16, 0.24, 0.5 ), pow( y, 0.6 ) );
      float x = p.x + bend * 0.12 + t * 0.004; c += vec3( 1.0, 0.8, 0.5 ) * exp( -length( ( p - vec2( 0.62 - bend * 0.12, hor + 0.09 ) ) * vec2( 1.78, 1.0 ) ) * 11.0 );
      float m = 0.1 + 0.11 * noise( vec2( x * 5.0, 3.0 ) ) + 0.05 * noise( vec2( x * 16.0, 7.0 ) ); c = mix( c, vec3( 0.36, 0.27, 0.42 ), smoothstep( 0.006, -0.006, y - m ) );
      float n = 0.03 + 0.09 * noise( vec2( x * 11.0 + 5.0, 1.0 ) ); c = mix( c, vec3( 0.13, 0.17, 0.13 ), smoothstep( 0.006, -0.006, y - n ) );
    } else {
      float d = 0.09 / ( hor - p.y + 0.004 ), x = ( p.x - 0.5 ) * d * 9.0 - bend * d * d * 0.035, go = t * 13.0 + d * 11.0, near = clamp( ( hor - p.y ) * 2.4, 0.0, 1.0 );
      c = mix( vec3( 0.18, 0.27, 0.12 ), vec3( 0.23, 0.33, 0.15 ), step( 0.5, fract( go * 0.09 ) ) );
      float road = smoothstep( 1.72, 1.66, abs( x ) ), kerb = smoothstep( 2.0, 1.94, abs( x ) ) - road;
      c = mix( c, mix( vec3( 0.86, 0.12, 0.1 ), vec3( 0.93 ), step( 0.5, fract( go * 0.42 ) ) ), kerb ); c = mix( c, vec3( 0.2, 0.2, 0.22 ) + 0.03 * noise( vec2( x * 30.0, go * 9.0 ) ), road );
      c = mix( c, vec3( 0.9 ), road * smoothstep( 0.05, 0.03, abs( abs( x ) - 0.55 ) ) * step( 0.5, fract( go * 0.2 ) ) * 0.8 ); c = mix( c, vec3( 0.95, 0.72, 0.5 ), ( 1.0 - near ) * 0.55 );
    }
    // the car ahead and your own bonnet
    float rx = 0.5 + 0.09 * sin( t * 0.45 ) + bend * 0.05; vec2 q = p - vec2( rx, 0.47 );
    c = mix( c, vec3( 0.04 ), box( q, vec2( 0.0, -0.052 ), vec2( 0.05, 0.012 ), 0.004 ) ); c = mix( c, vec3( 0.1, 0.32, 0.72 ), box( q, vec2( 0.0, -0.022 ), vec2( 0.05, 0.026 ), 0.014 ) ); c = mix( c, vec3( 0.06, 0.08, 0.12 ), box( q, vec2( 0.0, 0.016 ), vec2( 0.034, 0.018 ), 0.012 ) ); c = mix( c, vec3( 1.0, 0.16, 0.1 ), box( q, vec2( 0.036, -0.02 ), vec2( 0.01, 0.005 ), 0.002 ) + box( q, vec2( -0.036, -0.02 ), vec2( 0.01, 0.005 ), 0.002 ) );
    float hood = smoothstep( 0.006, -0.006, p.y - 0.14 + 0.62 * ( p.x - 0.5 ) * ( p.x - 0.5 ) + 0.004 * sin( t * 23.0 ) ); c = mix( c, mix( vec3( 0.42, 0.03, 0.04 ), vec3( 0.95, 0.35, 0.24 ), smoothstep( 0.0, 0.15, p.y ) ), hood ); c = mix( c, vec3( 0.95 ), hood * smoothstep( 0.05, 0.045, abs( p.x - 0.5 ) ) * 0.85 );
    // speed and lap
    vec2 g = ( p - vec2( 0.88, 0.2 ) ) * vec2( 1.78, 1.0 ); float r = length( g ), a = atan( g.x, g.y ) / 2.4, sp = 0.35 + 0.3 * sin( t * 0.6 ) + 0.05 * sin( t * 3.1 );
    c = mix( c, vec3( 0.03 ), smoothstep( 0.135, 0.13, r ) * 0.6 ); c = mix( c, a < sp ? mix( vec3( 0.2, 0.85, 1.0 ), vec3( 1.0, 0.3, 0.2 ), smoothstep( 0.1, 0.9, a ) ) : vec3( 0.3 ), smoothstep( 0.006, 0.0, abs( r - 0.11 ) - 0.009 ) * step( abs( a ), 1.0 ) );
    c = mix( c, vec3( 0.03 ), box( p, vec2( 0.11, 0.9 ), vec2( 0.085, 0.045 ), 0.01 ) * 0.6 ); c = mix( c, vec3( 0.95 ), box( p, vec2( 0.085, 0.912 ), vec2( 0.045, 0.012 ), 0.004 ) + box( p, vec2( 0.07, 0.882 ), vec2( 0.03, 0.007 ), 0.003 ) );
    return c;
  }
  // top of a palm: four fronds to each side that bend down at their ends
  float crown( vec2 f, float h ) {
    float s = abs( f.x ), side = step( 0.0, f.x ), a = 0.0;
    for ( int i = 0; i < 4; i++ ) { float n = float( i ), m = 1.5 - 0.72 * n + 0.25 * sin( h * 40.0 + n * 2.1 + side * 1.7 ), far = 1.6 + 0.35 * sin( n * 1.9 + h * 20.0 + side ), q = s / far, y = f.y - m * s + ( 0.66 - 0.06 * n ) * s * s, hang = ( 0.4 * ( 1.0 - q ) + 0.12 ) * ( 0.5 + 0.5 * fract( s * 5.0 + n * 0.3 ) ); a = max( a, smoothstep( 1.0, 0.94, q ) * smoothstep( 0.05, 0.0, y ) * smoothstep( -hang - 0.05, -hang + 0.03, y ) ); }
    return a;
  }
  // a car from behind: q in car widths, from the middle of its wheels
  vec4 rear( vec2 q, float tone ) {
    vec3 paint = tone < 0.5 ? vec3( 0.1, 0.32, 0.72 ) : tone < 1.5 ? vec3( 0.82, 0.83, 0.85 ) : tone < 2.5 ? vec3( 0.62, 0.07, 0.07 ) : tone < 3.5 ? vec3( 0.07, 0.08, 0.1 ) : vec3( 0.88, 0.62, 0.08 );
    float e = 0.018, body = smoothstep( e, -e, length( max( abs( q - vec2( 0.0, 0.36 ) ) - vec2( 0.4, 0.12 ), 0.0 ) ) - 0.09 ), roof = smoothstep( e, -e, length( max( abs( q - vec2( 0.0, 0.62 ) ) - vec2( 0.27 - ( q.y - 0.62 ) * 0.28, 0.12 ), 0.0 ) ) - 0.05 ), tyre = smoothstep( e, -e, length( max( abs( vec2( abs( q.x ) - 0.36, q.y - 0.12 ) ) - vec2( 0.06, 0.1 ), 0.0 ) ) - 0.02 ), glass = smoothstep( e, -e, length( max( abs( q - vec2( 0.0, 0.63 ) ) - vec2( 0.24 - ( q.y - 0.62 ) * 0.28, 0.075 ), 0.0 ) ) - 0.03 );
    vec3 c = vec3( 0.03 ); c = mix( c, paint * ( 0.55 + 0.7 * smoothstep( 0.2, 0.55, q.y ) ), body ); c = mix( c, paint * 1.1, roof ); c = mix( c, mix( vec3( 0.05, 0.06, 0.09 ), vec3( 0.75, 0.5, 0.38 ), smoothstep( 0.55, 0.74, q.y ) * 0.6 ), glass );
    float lamp = smoothstep( e, -e, length( max( abs( vec2( abs( q.x ) - 0.38, q.y - 0.42 ) ) - vec2( 0.055, 0.025 ), 0.0 ) ) - 0.012 ), plate = smoothstep( e, -e, length( max( abs( q - vec2( 0.0, 0.33 ) ) - vec2( 0.12, 0.03 ), 0.0 ) ) - 0.006 ), low = smoothstep( e, -e, length( max( abs( q - vec2( 0.0, 0.21 ) ) - vec2( 0.42, 0.02 ), 0.0 ) ) - 0.02 );
    c = mix( c, vec3( 0.06 ), low ); c = mix( c, vec3( 1.0, 0.2, 0.12 ), lamp ); c = mix( c, vec3( 0.92, 0.9, 0.8 ), plate );
    return vec4( c, max( max( body, roof ), max( tyre, low ) ) );
  }
  // the visitor's own drive (rules in play/race.js): g[0] = metres, speed, place on the road, bend; g[1] = steering, bump, ends in; g[2…5] = cars: how far ahead, place, colour
  vec3 drive( vec2 p, float t ) {
    float at = g[ 0 ].x, v = g[ 0 ].y, off = g[ 0 ].z, bend = g[ 0 ].w, st = g[ 1 ].x, bump = g[ 1 ].y; vec2 s = p;
    p -= 0.5; { float a = st * v * 0.045, c = cos( a ), n = sin( a ); p.x *= 1.78; p = vec2( p.x * c - p.y * n, p.x * n + p.y * c ); p.x /= 1.78; } p += 0.5; p.y += bump * 0.012 * sin( t * 61.0 ) + v * 0.0016 * sin( t * 37.0 ); p.x += bump * 0.006 * sin( t * 47.0 );
    float hor = 0.57; vec3 c;
    float turn = g[ 1 ].w, y = ( p.y - hor ) / ( 1.0 - hor ), x = p.x - turn;
    c = mix( vec3( 1.0, 0.56, 0.3 ), vec3( 0.13, 0.17, 0.42 ), pow( clamp( y, 0.0, 1.0 ), 0.55 ) ); float sd = length( ( vec2( fract( x + 0.12 ) - 0.62, p.y - hor - 0.075 ) ) * vec2( 1.78, 1.0 ) ); c += vec3( 1.0, 0.7, 0.4 ) * exp( -sd * 7.0 ) * 0.75; c = mix( c, vec3( 1.0, 0.93, 0.74 ), smoothstep( 0.05, 0.044, sd ) );
    c += vec3( 0.95, 0.4, 0.3 ) * smoothstep( 0.5, 0.8, noise( vec2( x * 4.0 + t * 0.01, y * 13.0 ) ) ) * 0.2 * smoothstep( 1.0, 0.3, y );
    float m = 0.12 + 0.13 * noise( vec2( x * 5.0 + 9.0, 3.0 ) ) + 0.05 * noise( vec2( x * 17.0, 7.0 ) ); c = mix( c, mix( vec3( 0.5, 0.3, 0.38 ), vec3( 0.24, 0.17, 0.32 ), y / 0.2 ), smoothstep( 0.005, -0.005, y - m ) ); float tr = 0.03 + 0.06 * noise( vec2( x * 24.0 + 5.0, 1.0 ) ) + 0.02 * noise( vec2( x * 90.0, 4.0 ) ); c = mix( c, vec3( 0.1, 0.09, 0.1 ), smoothstep( 0.005, -0.005, y - tr ) );
    if ( p.y < hor ) {
      float d = 0.09 / ( hor - p.y + 0.004 ), rx = ( p.x - 0.5 ) * d * 9.0 - bend * d * d * 0.035 + off, go = at * 0.462 + d * 11.0, near = clamp( ( hor - p.y ) * 2.4, 0.0, 1.0 ), fine = smoothstep( 6.0, 1.0, d );
      c = mix( vec3( 0.11, 0.17, 0.07 ), vec3( 0.15, 0.21, 0.09 ), step( 0.5, fract( go * 0.09 ) ) ) * ( 0.8 + 0.4 * noise( vec2( rx * 14.0, go * 5.0 ) ) * fine );
      float e = 0.02 + d * 0.012, road = smoothstep( 1.72 + e, 1.72 - e, abs( rx ) ), kerb = smoothstep( 1.96 + e, 1.96 - e, abs( rx ) ) - road; c = mix( c, mix( vec3( 0.75, 0.1, 0.08 ), vec3( 0.88 ), step( 0.5, fract( go * 0.42 ) ) ), kerb );
      vec3 tar = vec3( 0.13, 0.125, 0.14 ) + 0.035 * noise( vec2( rx * 40.0, go * 12.0 ) ) * fine + vec3( 0.5, 0.27, 0.14 ) * 0.34 * exp( -abs( p.x - 0.5 + turn * 0.4 ) * 3.0 ) * ( 1.0 - near ); c = mix( c, tar, road );
      c = mix( c, vec3( 0.93 ), road * smoothstep( 0.045 + e * 0.6, 0.03, abs( abs( rx ) - 0.55 ) ) * step( 0.5, fract( go * 0.2 ) ) * 0.85 ); c = mix( c, vec3( 0.93 ), road * smoothstep( 0.035 + e * 0.6, 0.02, abs( abs( rx ) - 1.6 ) ) * 0.8 ); c = mix( c, vec3( 0.86, 0.5, 0.34 ), pow( 1.0 - near, 3.0 ) * 0.7 );
    }
    // posts, palms and signs beside the road, far ones first
    for ( int i = 8; i >= 0; i-- ) {
      float gap = 21.0, k = float( i ) * gap - mod( at, gap ) + 3.0, id = floor( at / gap ) + float( i ), z = k / 23.8; if ( z < 0.09 || z > 7.5 ) continue;
      for ( int q = 0; q < 2; q++ ) { float side = q == 0 ? -1.0 : 1.0, h = hash( vec2( id, side ) ), px = 0.5 + ( side * ( 2.35 + h * 0.8 ) - off + bend * z * z * 0.035 ) / ( 9.0 * z ), py = hor + 0.004 - 0.09 / z, u = 0.0645 / z; vec2 w = vec2( ( p.x - px ) * 1.78, p.y - py ) / u; float fog = smoothstep( 7.0, 2.0, z ); vec3 far = vec3( 0.55, 0.33, 0.3 );
        if ( h < 0.62 ) { float up = w.y / 5.2, lean = side * 0.5 * up * up, trunk = smoothstep( 0.13, 0.07, abs( w.x + lean ) ) * step( 0.0, up ) * step( up, 1.0 ); vec2 f = w - vec2( -side * 0.5, 5.15 ); float leaf = abs( f.x ) < 2.1 && abs( f.y ) < 2.2 ? crown( f, h ) : 0.0; c = mix( c, mix( far, vec3( 0.06, 0.05, 0.05 ), fog ), clamp( trunk + leaf, 0.0, 1.0 ) * 0.96 ); }
        else if ( h < 0.86 ) { float pole = smoothstep( 0.07, 0.04, abs( w.x ) ) * step( 0.0, w.y ) * step( w.y, 5.6 ), arm = smoothstep( 0.05, 0.03, abs( w.y - 5.6 ) ) * step( 0.0, -w.x * side ) * step( -w.x * side, 1.5 ), glow = exp( -length( w - vec2( -side * 1.4, 5.5 ) ) * 2.2 ); c = mix( c, mix( far, vec3( 0.1, 0.1, 0.12 ), fog ), clamp( pole + arm, 0.0, 1.0 ) ); c += vec3( 1.0, 0.8, 0.5 ) * glow * 0.9; }
        else { float b = smoothstep( 0.03, 0.0, max( abs( w.x ) - 1.1, abs( w.y - 2.1 ) - 0.55 ) ), leg = smoothstep( 0.06, 0.03, abs( abs( w.x ) - 0.8 ) ) * step( 0.0, w.y ) * step( w.y, 1.6 ), ch = step( 0.5, fract( w.x * 0.9 * side - abs( w.y - 2.1 ) * 0.9 ) ); c = mix( c, vec3( 0.12 ), leg ); c = mix( c, mix( vec3( 0.95 ), vec3( 0.8, 0.12, 0.1 ), ch ), b ); }
      }
    }
    for ( int i = 2; i < 6; i++ ) { float z = max( 0.1, g[ i ].x / 23.8 ); if ( g[ i ].x < 2.0 || z > 7.0 ) continue; float px = 0.5 + ( g[ i ].y - off + bend * z * z * 0.035 ) / ( 9.0 * z ), py = hor + 0.004 - 0.09 / z; vec2 q = vec2( p.x - px, ( p.y - py ) / 1.78 ) / ( 0.0655 / z ); c *= 1.0 - 0.55 * smoothstep( 0.75, 0.3, length( q * vec2( 1.0, 5.0 ) ) ); if ( abs( q.x ) < 0.62 && q.y > -0.1 && q.y < 1.0 ) { vec4 k = rear( q, g[ i ].z ); c = mix( c, mix( vec3( 0.6, 0.36, 0.3 ), k.rgb, smoothstep( 8.0, 2.0, z ) ), k.a ); } }
    // your own bonnet, with the sunset in it
    vec2 b = s - vec2( 0.5, 0.0 ); b.y += bump * 0.01 * sin( t * 53.0 ) + 0.0025 * v * sin( t * 31.0 ); float edge = 0.135 - 0.62 * b.x * b.x, hood = smoothstep( 0.005, -0.005, b.y - edge ), up = clamp( b.y / 0.135, 0.0, 1.0 ); vec3 red = mix( vec3( 0.3, 0.015, 0.03 ), vec3( 0.86, 0.16, 0.1 ), up * up ); red += vec3( 1.0, 0.6, 0.35 ) * 0.4 * smoothstep( 0.03, 0.0, abs( b.y - edge + 0.016 ) ) + vec3( 1.0, 0.7, 0.45 ) * 0.22 * exp( -abs( b.x + turn * 0.3 - 0.08 ) * 16.0 ); red = mix( red, vec3( 0.95 ), smoothstep( 0.044, 0.04, abs( abs( b.x ) - 0.06 ) * 2.2 ) * 0.9 ); c = mix( c, red, hood );
    // speed, on the right
    vec2 q = ( s - vec2( 0.885, 0.2 ) ) * vec2( 1.78, 1.0 ); float r = length( q ), a = atan( q.x, q.y ) / 2.4, sp = v * 1.7 - 0.85; c = mix( c, vec3( 0.02, 0.03, 0.05 ), smoothstep( 0.142, 0.136, r ) * 0.7 ); c = mix( c, a < sp ? mix( vec3( 0.2, 0.85, 1.0 ), vec3( 1.0, 0.3, 0.2 ), smoothstep( 0.1, 0.85, a ) ) : vec3( 0.26 ), smoothstep( 0.006, 0.0, abs( r - 0.115 ) - 0.009 ) * step( abs( a ), 0.85 ) );
    c = mix( c, c * vec3( 1.0, 0.94, 0.9 ), 0.5 );
    return c;
  }
  // a match seen from the main stand
  vec3 football( vec2 p, float t ) {
    float pan = 0.5 * sin( t * 0.21 ) + 0.15 * sin( t * 0.53 ), hor = 0.84; vec3 c;
    if ( p.y > hor ) { c = mix( vec3( 0.12, 0.14, 0.2 ), vec3( 0.05, 0.06, 0.1 ), ( p.y - hor ) * 6.0 ); vec2 g = vec2( p.x * 150.0 + pan * 60.0, p.y * 85.0 ); float h = hash( floor( g ) ); c += ( 0.1 + 0.32 * step( 0.55, h ) ) * vec3( 0.8, 0.5 + 0.5 * h, 0.4 + 0.6 * fract( h * 7.0 ) ) * ( 0.75 + 0.25 * sin( t * 5.0 + h * 40.0 ) ); c = mix( c, vec3( 0.1, 0.45, 0.8 ), smoothstep( 0.03, 0.027, p.y - hor ) * 0.85 ); return c; }
    float d = 1.0 / ( 1.35 - p.y ), x = ( p.x - 0.5 ) * d * 2.6 + pan * 2.2, z = d * 2.0;
    c = mix( vec3( 0.13, 0.42, 0.13 ), vec3( 0.17, 0.5, 0.16 ), step( 0.5, fract( x * 0.9 ) ) ) * ( 0.94 + 0.1 * noise( vec2( x, z ) * 40.0 ) );
    float w = 0.009 * d, line = smoothstep( w, w * 0.4, abs( x ) ) + smoothstep( w, w * 0.4, abs( length( vec2( x, ( z - 2.35 ) * 1.5 ) ) - 0.62 ) ) + smoothstep( w, w * 0.4, abs( z - 3.7 ) ) + smoothstep( w, w * 0.4, abs( abs( x ) - 2.9 ) ); c = mix( c, vec3( 0.93 ), clamp( line, 0.0, 1.0 ) * 0.8 );
    for ( int i = 0; i < 13; i++ ) {
      float k = float( i ), s = t * ( 0.4 + 0.07 * mod( k, 4.0 ) ) + k * 2.4; vec2 q = vec2( sin( k * 1.7 ) * 1.9 + 0.5 * sin( s ) + 0.35 * sin( t * 0.3 ), 1.75 + mod( k * 0.37, 1.0 ) * 1.75 + 0.14 * cos( s * 0.8 ) );
      float dd = q.y / 2.0; vec2 at = vec2( ( q.x - pan * 2.2 ) / ( dd * 2.6 ) + 0.5, 1.35 - 1.0 / dd ); float u = 0.05 / dd, run = sin( t * 9.0 + k * 2.0 );
      vec2 e = ( p - at ) * vec2( 1.78, 1.0 ) / u;
      if ( i == 12 ) { c = mix( c, vec3( 0.98 ), smoothstep( 0.24, 0.16, length( e - vec2( 0.0, 0.2 + 0.7 * abs( sin( t * 1.9 ) ) ) ) ) ); continue; }
      c *= 1.0 - 0.45 * smoothstep( 1.0, 0.3, length( e * vec2( 1.2, 3.4 ) ) );
      vec3 kit = mod( k, 2.0 ) < 0.5 ? vec3( 0.86, 0.12, 0.14 ) : vec3( 0.94, 0.9, 0.3 );
      c = mix( c, vec3( 0.5, 0.33, 0.22 ), smoothstep( 0.14, 0.06, min( abs( e.x - run * 0.28 * ( 1.0 - e.y ) ), abs( e.x + run * 0.28 * ( 1.0 - e.y ) ) ) ) * step( 0.0, e.y ) * step( e.y, 1.0 ) );
      c = mix( c, kit, smoothstep( 0.08, -0.04, length( max( abs( e - vec2( 0.0, 1.35 ) ) - vec2( 0.16, 0.36 ), 0.0 ) ) - 0.1 ) ); c = mix( c, vec3( 0.2, 0.13, 0.1 ), smoothstep( 0.24, 0.16, length( e - vec2( 0.0, 2.05 ) ) ) );
    }
    c = mix( c, vec3( 0.06, 0.09, 0.2 ), box( p, vec2( 0.15, 0.925 ), vec2( 0.12, 0.032 ), 0.006 ) * 0.92 ); c = mix( c, vec3( 0.86, 0.12, 0.14 ), box( p, vec2( 0.046, 0.925 ), vec2( 0.008, 0.02 ), 0.0 ) ); c = mix( c, vec3( 0.94, 0.9, 0.3 ), box( p, vec2( 0.254, 0.925 ), vec2( 0.008, 0.02 ), 0.0 ) ); c = mix( c, vec3( 0.95 ), box( p, vec2( 0.095, 0.925 ), vec2( 0.028, 0.009 ), 0.002 ) + box( p, vec2( 0.205, 0.925 ), vec2( 0.028, 0.009 ), 0.002 ) );
    return c;
  }
  // the film: sunset on the backwaters, a houseboat drifting by
  vec3 film( vec2 p, float t ) {
    vec2 q = p; q.x += 0.02 * sin( t * 0.07 ); float hor = 0.44; bool water = q.y < hor; float y = water ? hor + ( hor - q.y ) * 0.9 : q.y, wob = water ? ( noise( vec2( q.x * 9.0, q.y * 70.0 + t * 1.4 ) ) - 0.5 ) * 0.05 * ( hor - q.y ) * 9.0 * 0.4 : 0.0, x = q.x + wob; y += wob * 0.5;
    vec3 c = mix( vec3( 1.0, 0.53, 0.2 ), vec3( 0.2, 0.16, 0.36 ), smoothstep( hor, 1.0, y ) ); c += vec3( 1.0, 0.72, 0.4 ) * exp( -abs( y - hor - 0.05 ) * 12.0 ) * 0.4;
    float s = length( ( vec2( x, y ) - vec2( 0.42, hor + 0.13 ) ) * vec2( 1.78, 1.0 ) ); c = mix( c, vec3( 1.0, 0.9, 0.62 ), smoothstep( 0.066, 0.06, s ) ); c += vec3( 1.0, 0.6, 0.25 ) * exp( -s * 6.0 ) * 0.5; c += vec3( 0.9, 0.42, 0.28 ) * smoothstep( 0.5, 0.75, noise( vec2( x * 3.0 + t * 0.01, y * 15.0 ) ) ) * 0.18;
    float far = 0.022 + 0.03 * noise( vec2( x * 26.0, 2.0 ) ) + 0.02 * noise( vec2( x * 70.0, 5.0 ) ); c = mix( c, vec3( 0.2, 0.1, 0.13 ), smoothstep( 0.004, -0.004, y - hor - far ) );
    for ( int i = 0; i < 6; i++ ) { // palms leaning over the water
      float k = float( i ), z = fract( k * 0.618 ), way = i < 3 ? 1.0 : -1.0, bx = i < 3 ? 0.015 + k * 0.07 : 0.83 + ( k - 3.0 ) * 0.075, h = 0.2 + 0.15 * z, up = ( y - hor ) / h, lean = way * ( 0.03 + 0.03 * z ), wide = mix( 0.0046, 0.0026, up );
      float tr = smoothstep( wide, wide - 0.0014, abs( x - bx - lean * up * up ) ) * step( 0.0, up ) * step( up, 1.0 ), sway = 0.05 * sin( t * 0.7 + k * 1.9 ); vec2 e = ( vec2( x, y ) - vec2( bx + lean, hor + h ) ) * vec2( 1.78, 1.0 ) / ( 0.046 + 0.012 * z ); e = vec2( e.x + e.y * sway, e.y - e.x * sway );
      float fr = abs( e.x ) < 2.1 && abs( e.y ) < 2.2 ? crown( e, 0.03 + z * 0.5 ) : 0.0; c = mix( c, vec3( 0.07, 0.035, 0.05 ), max( tr, fr ) );
    }
    vec2 b = vec2( x - fract( t * 0.012 + 0.2 ) * 1.3 + 0.15, y - hor + 0.018 ); float hull = box( b, vec2( 0.0, 0.012 ), vec2( 0.1, 0.013 ), 0.01 ), roof = smoothstep( 0.003, -0.003, length( vec2( b.x * 0.62, b.y - 0.022 ) ) - 0.05 ) * step( 0.028, b.y ); c = mix( c, vec3( 0.12, 0.055, 0.05 ), clamp( hull + roof, 0.0, 1.0 ) ); c = mix( c, vec3( 1.0, 0.75, 0.35 ), ( box( b, vec2( -0.03, 0.038 ), vec2( 0.007, 0.007 ), 0.001 ) + box( b, vec2( 0.0, 0.038 ), vec2( 0.007, 0.007 ), 0.001 ) + box( b, vec2( 0.03, 0.038 ), vec2( 0.007, 0.007 ), 0.001 ) ) * 0.9 );
    if ( water ) c = c * vec3( 0.72, 0.66, 0.74 ) + vec3( 1.0, 0.7, 0.4 ) * pow( noise( vec2( q.x * 34.0, q.y * 260.0 + t * 2.4 ) ), 7.0 ) * exp( -abs( q.x - 0.42 ) * 7.0 ) * 1.3;
    return c * step( 0.09, p.y ) * step( p.y, 0.91 );
  }
  void main() {
    vec3 c = vec3( 0.012, 0.014, 0.017 ) + 0.02 * smoothstep( 0.3, 1.2, vUv.x + vUv.y );
    float t = time + seed * 37.0;
    if ( show > 6.5 ) { c = texture2D( feed, vUv ).rgb; c = pow( ( c * ( 2.2 * c + 0.05 ) ) / ( c * ( 1.95 * c + 0.52 ) + 0.13 ), vec3( 1.0 / 2.2 ) ); }
    else if ( show > 5.5 ) { c = drive( vUv, time ); vec4 k = texture2D( card, vUv ); c = mix( c, k.rgb / max( k.a, 0.001 ), k.a ); }
    else if ( show > 4.5 ) c = film( vUv, t ); else if ( show > 3.5 ) c = football( vUv, t ); else if ( show > 2.5 ) c = race( vUv, t );
    else if ( show > 1.5 ) { float z = 0.9 + 0.05 * sin( t * 0.13 ); vec2 k = ratio > wide ? vec2( wide / ratio, 1.0 ) : vec2( 1.0, ratio / wide ); c = texture2D( art, ( vUv - 0.5 ) * z * k + 0.5 + vec2( 0.02 * sin( t * 0.17 ), 0.015 * cos( t * 0.11 ) ) * k ).rgb; c *= 0.94 + 0.06 * sin( t * 1.3 ) * sin( t * 0.7 ); }
    else if ( show > 0.5 ) { c = idle( vUv, t ); vec4 k = texture2D( card, vUv ); c = mix( c * ( 1.0 - 0.45 * k.a ), k.rgb / max( k.a, 0.001 ), k.a ); }
    gl_FragColor = vec4( c * smoothstep( 0.0, 0.004, min( min( vUv.x, 1.0 - vUv.x ) * wide, min( vUv.y, 1.0 - vUv.y ) ) ), 1.0 );
  }`;

const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([20, 24, 30, 255]), 1, 1); t.needsUpdate = true; return t; };

/** One screen: a rectangle w × h that faces +z. */
export function makeScreen(w, h, seed, redraw) {
  const card = canvasTexture(512, 288, null, { mip: false }), none = blank();
  card.colorSpace = THREE.NoColorSpace; card.premultiplyAlpha = true;
  const u = { show: { value: 0 }, time: { value: 0 }, seed: { value: seed }, wide: { value: w / h }, ratio: { value: 1 }, art: { value: none }, card: { value: card }, feed: { value: none }, g: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, fog: false, vertexShader: "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }", fragmentShader: FRAGMENT }));
  let src = "", text = "";
  return {
    mesh,
    show(what) { u.show.value = SHOW[what] ?? 0; },
    tick(t) { u.time.value = t; },
    /** Words on the start screen: a big line and a small one. */
    say(big, small, tone = "#7ef0b0") {
      if (text === big + small + tone) return;
      text = big + small + tone;
      const c = card.image.getContext("2d");
      c.clearRect(0, 0, 512, 288); c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = tone; c.font = `800 84px ${FONT}`; c.fillText(big, 256, 128, 480); c.fillStyle = "#eaf6ff"; c.font = `600 34px ${FONT}`; c.fillText(small, 256, 192, 480);
      card.needsUpdate = true; redraw();
    },
    /** Show a picture that is drawn somewhere else (play/stadium.js). */
    feed(texture) { u.feed.value = texture; u.show.value = SHOW.feed; },
    /** The visitor's drive: numbers of play/race.js, and what is written over it. */
    drive(r, sway) {
      const g = u.g.value, cars = [...r.cars].sort((a, b) => b.at - a.at); u.show.value = SHOW.drive; g[0].set(r.at, r.v / 62, r.x, r.bend); g[1].set(r.steer, r.bump, r.left, sway); cars.forEach((c, i) => g[i + 2].set(c.at - r.at, c.x, c.tone, 0));
      const secs = Math.ceil(r.left), key = `${secs}|${Math.floor(r.at / 10)}|${r.note}|${r.phase}|${Math.round(r.v / 2)}`; if (key === text) return; text = key;
      const c = card.image.getContext("2d"); c.clearRect(0, 0, 512, 288); c.textBaseline = "middle"; c.font = `700 23px ${FONT}`; c.textAlign = "left"; const way = `${(Math.floor(r.at / 10) / 100).toFixed(2)} KM`, w = c.measureText("0.00 KM").width; c.fillStyle = "rgba(6,12,20,.7)"; c.beginPath(); c.roundRect(12, 12, w + 24, 34, 8); c.fill(); c.beginPath(); c.roundRect(222, 12, 68, 34, 8); c.fill(); c.beginPath(); c.roundRect(12, 52, w + 24, 26, 8); c.fill();
      c.fillStyle = "#fff"; c.fillText(way, 24, 30); c.fillStyle = "#9fdcff"; c.font = `700 16px ${FONT}`; c.fillText(`${r.passed} PASSED`, 24, 66); c.font = `700 23px ${FONT}`; c.textAlign = "center"; c.fillStyle = secs <= 10 ? "#ff8a78" : "#fff"; c.fillText(`0:${String(secs).padStart(2, "0")}`, 256, 30);
      c.fillStyle = "#fff"; c.font = `800 27px ${FONT}`; c.fillText(String(Math.round(r.v * 3.6)), 453, 228); c.font = `600 11px ${FONT}`; c.fillText("KM/H", 453, 246);
      const say = r.phase === "end" ? "TIME!" : r.at < 25 ? "GO!" : r.note; if (say) { c.font = `800 ${say.length > 8 ? 34 : 58}px ${FONT}`; c.lineWidth = 7; c.lineJoin = "round"; c.strokeStyle = "rgba(4,10,18,.75)"; c.strokeText(say.toUpperCase(), 256, 96, 460); c.fillText(say.toUpperCase(), 256, 96, 460); }
      card.needsUpdate = true;
    },
    /** Picture of the game that is being played (from the site's catalogue); `then` runs once it is there. */
    picture(url, then) {
      if (url === src) { if (u.art.value !== none) then(); return; }
      src = url;
      const i = new Image(); i.crossOrigin = "anonymous";
      i.onload = () => { if (src !== url) return; const t = new THREE.Texture(i); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; if (u.art.value !== none) u.art.value.dispose(); u.art.value = t; u.ratio.value = i.width / i.height; then(); redraw(); };
      i.src = url;
    },
    dispose() { src = null; mesh.geometry.dispose(); mesh.material.dispose(); card.dispose(); if (u.art.value !== none) u.art.value.dispose(); none.dispose(); },
  };
}
