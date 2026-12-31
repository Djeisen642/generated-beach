// How the surf moves: crests travel to the shoreline, then run up the sand and drain back.
// The GLSL below mirrors the TypeScript.
import { WORLD_CONFIG } from '../constants';
import type { WaveComponent } from '../types';

const TWO_PI = Math.PI * 2;
const BACKWASH = WORLD_CONFIG.swashBackwashShare;
const UPRUSH = 1 - BACKWASH;
const { shoalBunching, shoalReachMeters } = WORLD_CONFIG;

const fract = (v: number): number => v - Math.floor(v);

/**
 * Run-up (0 to 1) by cycles since a crest reached the shoreline. On a slope gravity slows the
 * uprush to a stop, then the backwash starts from rest, speeds up and lasts longer.
 */
export function swashShape(sinceArrival: number): number {
  const a = fract(sinceArrival);
  if (a < UPRUSH) {
    const left = 1 - a / UPRUSH;
    return 1 - left * left;
  }
  const drained = (a - UPRUSH) / BACKWASH;
  return 1 - drained * drained;
}

/** Stretches distance near shore so crests slow and bunch. It only ever increases. */
export function shoalDistance(offshore: number): number {
  if (offshore <= 0) return offshore * (1 + shoalBunching);
  return offshore + shoalBunching * shoalReachMeters * (1 - Math.exp(-offshore / shoalReachMeters));
}

/** Phase of a wave at a distance offshore. A crest sits where this is PI/2 (mod 2 PI). */
export function wavePhase(x: number, offshore: number, time: number, wave: WaveComponent): number {
  const length = Math.hypot(wave.dirX, wave.dirZ);
  const k = TWO_PI / wave.wavelength;
  const travelled = (wave.dirX * x - wave.dirZ * shoalDistance(offshore)) / length;
  return k * travelled + wave.phase - wave.speed * k * time;
}

export function cyclesSinceArrival(x: number, time: number, wave: WaveComponent): number {
  return fract((Math.PI / 2 - wavePhase(x, 0, time, wave)) / TWO_PI);
}

export function breakDistance(amplitude: number): number {
  const { breakMetersPerAmplitude, breakMinMeters, breakMaxMeters } = WORLD_CONFIG;
  return Math.max(breakMinMeters, Math.min(breakMaxMeters, amplitude * breakMetersPerAmplitude));
}

const glsl = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/** Needs SHARED_TERRAIN_GLSL before it. wave0 is (dirX, dirZ, wavenumber, phase). */
export const SURF_MOTION_GLSL = /* glsl */ `
const float SWASH_BACKWASH = ${glsl(BACKWASH)};
const float SWASH_UPRUSH = 1.0 - SWASH_BACKWASH;
const float SHOAL_BUNCHING = ${glsl(shoalBunching)};
const float SHOAL_REACH = ${glsl(shoalReachMeters)};

float swashShape(float sinceArrival) {
  float a = fract(sinceArrival);
  if (a < SWASH_UPRUSH) {
    float left = 1.0 - a / SWASH_UPRUSH;
    return 1.0 - left * left;
  }
  float drained = (a - SWASH_UPRUSH) / SWASH_BACKWASH;
  return 1.0 - drained * drained;
}

float shoalDistance(float offshore) {
  if (offshore <= 0.0) return offshore * (1.0 + SHOAL_BUNCHING);
  return offshore + SHOAL_BUNCHING * SHOAL_REACH * (1.0 - exp(-offshore / SHOAL_REACH));
}

float wavePhase(vec2 dir, float k, float phase0, float omega, float x, float offshore, float time) {
  vec2 n = normalize(dir);
  return k * (n.x * x - n.y * shoalDistance(offshore)) + phase0 - omega * time;
}

// Tongues of water that run ahead of or behind their neighbours along the beach.
float swashLobe(float x) {
  return sin(x * 1.35 + 1.7 * sin(x * 0.41)) * 0.6 + sin(x * 2.9 + 1.9 * sin(x * 0.67) + 2.0) * 0.4;
}

// Cycles since the primary crest reached the shoreline at x.
float swashArrival(float x, float time, vec4 wave0, float omega0) {
  float shorePhase = wavePhase(wave0.xy, wave0.z, wave0.w, omega0, x, 0.0, time);
  return fract((1.57079632679 - shorePhase) / 6.28318530718 - swashLobe(x) * 0.035);
}

// Furthest the water climbs at x, metres inland of the shoreline.
float swashReach(float x, float maxRunup) {
  return maxRunup * 1.15 * (1.0 + 0.16 * swashLobe(x * 0.62 + 4.0));
}

float swashRunupOffset(float x, float time, float maxRunup, vec4 wave0, float omega0) {
  float s = swashShape(swashArrival(x, time, wave0, omega0));
  float fingers = sin(x * 5.3 + 2.0 * sin(x * 1.1)) * 0.09 * smoothstep(0.1, 0.8, s);
  return s * swashReach(x, maxRunup) + fingers;
}

// Cycles since the crest that is breaking toward shore passed this point.
float boreAge(float x, float offshore, float time, vec4 wave0, float omega0) {
  float travel = wave0.z * normalize(wave0.xy).y * shoalDistance(offshore) / 6.28318530718;
  return fract(swashArrival(x, time, wave0, omega0) + travel);
}

// Where between the break point and the shoreline the bore is running.
float boreZone(float offshore, float breakAt) {
  return (1.0 - smoothstep(breakAt * 0.7, breakAt * 1.1, offshore)) * smoothstep(-0.5, 0.8, offshore);
}

float boreHeight(float x, float offshore, float time, vec4 wave0, float omega0, float amplitude, float breakAt) {
  float q = boreAge(x, offshore, time, wave0, omega0);
  float face = max(exp(-6.0 * q), smoothstep(0.88, 1.0, q));
  return face * boreZone(offshore, breakAt) * amplitude * mix(0.5, 1.0, smoothstep(0.0, breakAt * 0.5, offshore));
}
`;
