// How the surf moves: crests travel to the shoreline, then run up the sand and drain back.
// The GLSL below mirrors the TypeScript.
import { WORLD_CONFIG } from '../constants';
import type { BigSets, WaveComponent } from '../types';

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

/** Wave count at the shoreline: it passes a whole number as each crest arrives. */
export function shoreCycles(x: number, time: number, wave: WaveComponent): number {
  return (Math.PI / 2 - wavePhase(x, 0, time, wave)) / TWO_PI;
}

/** A repeatable 0 to 1 draw for one wave. */
function draw(index: number, salt: number): number {
  const wrapped = ((index % 997) + 997) % 997;
  return fract(Math.sin(wrapped * 12.9898 + salt * 78.233) * 43758.5453);
}

const mod = (v: number, n: number): number => v - Math.floor(v / n) * n;

/**
 * 0 to 1: how far this wave belongs to a big set. One set of three lands somewhere in every
 * stretch of span waves, so the wait between sets varies. It uses only whole numbers,
 * so the CPU and GPU agree on which waves they are.
 */
export function bigness(index: number, { span }: BigSets): number {
  const block = Math.floor(index / span);
  const b = mod(block, 101);
  const first = 1 + mod(mod(b * b * 37 + b * 11 + 5, 101), span - 3);
  return [0.65, 1, 0.45][index - block * span - first] ?? 0;
}

/** bigness, eased from each wave to the next so it can follow a point on the water. */
function bignessAt(count: number, sets: BigSets): number {
  const n = Math.floor(count);
  const t = count - n;
  const from = bigness(n, sets);
  return from + (bigness(n + 1, sets) - from) * t * t * (3 - 2 * t);
}

/**
 * Wave count this many wavelengths out, where `shore` is the count at the shoreline. A big wave
 * comes in faster: its crest stands further out and still lands on time.
 */
export function crestCount(shore: number, out: number, sets: BigSets): number {
  if (out <= 0) return shore + out;
  const gain = (1 - 1 / sets.speed) * (1 - Math.exp(-out));
  let behind = out;
  for (let i = 0; i < 2; i++) behind = out - gain * bignessAt(shore + behind, sets);
  return shore + behind;
}

/** Elapsed time that puts the next big set just offshore of x. */
export function secondsToBigSet(x: number, wave: WaveComponent, sets: BigSets): number {
  let index = 2;
  while (bigness(index, sets) === 0) index += 1;
  const period = wave.wavelength / wave.speed;
  return Math.max(0, (index - 1.5 - shoreCycles(x, 0, wave)) * period);
}

/**
 * How far this wave climbs relative to a typical one. Heights follow a Rayleigh draw, and a slow
 * swell in the index groups the bigger ones into sets of about three.
 */
export function waveSize(index: number, sets: BigSets): number {
  const height = Math.sqrt(-Math.log(Math.max(1 - draw(index, 1), 0.02))) / 0.886;
  const set = 1 + 0.24 * Math.sin(index * 0.9) + 0.12 * Math.sin(index * 0.37 + 2);
  // Run-up grows with about the square root of wave height.
  const typical = Math.max(0.6, Math.min(1.45, Math.sqrt((0.3 + 0.7 * height) * set)));
  return typical + (sets.size - typical) * bigness(index, sets);
}

/** Each wave reaches the sand a little early or late, in cycles. */
export function waveDelay(index: number): number {
  return draw(index, 2) * 0.18;
}

/** Run-up of one wave: zero before it lands and after it has drained. */
export function waveRunup(index: number, cycles: number, sets: BigSets): number {
  const start = index + waveDelay(index);
  const duration = (index + 1 + waveDelay(index + 1) - start) * WORLD_CONFIG.swashOverlap;
  const since = (cycles - start) / duration;
  return since <= 0 || since >= 1 ? 0 : swashShape(since) * waveSize(index, sets);
}

/** Water's edge at a moment, where 1 is the top of a typical wave. */
export function swashRunup(cycles: number, sets: BigSets): number {
  let index = Math.floor(cycles);
  if (cycles < index + waveDelay(index)) index -= 1;
  return Math.max(waveRunup(index, cycles, sets), waveRunup(index - 1, cycles, sets));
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
const float SWASH_OVERLAP = ${glsl(WORLD_CONFIG.swashOverlap)};
uniform vec4 uBigSets; // span, size, crest, speed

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

float waveDraw(float index, float salt) {
  return fract(sin(mod(index, 997.0) * 12.9898 + salt * 78.233) * 43758.5453);
}

float wholeMod(float v, float n) {
  return v - n * floor((v + 0.5) / n); // safe where v is a whole multiple of n
}

float bigness(float index) {
  float span = uBigSets.x;
  float block = floor((index + 0.5) / span);
  float b = wholeMod(block, 101.0);
  float first = 1.0 + wholeMod(wholeMod(b * b * 37.0 + b * 11.0 + 5.0, 101.0), span - 3.0);
  float place = index - block * span - first;
  if (abs(place) < 0.5) return 0.65;
  if (abs(place - 1.0) < 0.5) return 1.0;
  return abs(place - 2.0) < 0.5 ? 0.45 : 0.0;
}

float bignessAt(float count) {
  float n = floor(count);
  return mix(bigness(n), bigness(n + 1.0), smoothstep(0.0, 1.0, count - n));
}

float crestCount(float shore, float wavelengthsOut) {
  if (wavelengthsOut <= 0.0) return shore + wavelengthsOut;
  float gain = (1.0 - 1.0 / uBigSets.w) * (1.0 - exp(-wavelengthsOut));
  float behind = wavelengthsOut;
  for (int i = 0; i < 2; i++) behind = wavelengthsOut - gain * bignessAt(shore + behind);
  return shore + behind;
}

float waveSize(float index) {
  float height = sqrt(-log(max(1.0 - waveDraw(index, 1.0), 0.02))) / 0.886;
  float set = 1.0 + 0.24 * sin(index * 0.9) + 0.12 * sin(index * 0.37 + 2.0);
  return mix(clamp(sqrt((0.3 + 0.7 * height) * set), 0.6, 1.45), uBigSets.y, bigness(index));
}

// Tongues of water that run ahead of or behind their neighbours. New for every wave.
float swashLobe(float x, float index) {
  float broad = 0.8 + 0.8 * waveDraw(index, 3.0);
  float fine = 2.1 + 1.5 * waveDraw(index, 4.0);
  return sin(x * broad + 6.283 * waveDraw(index, 5.0) + 1.7 * sin(x * 0.41 + 6.283 * waveDraw(index, 6.0))) * 0.62
       + sin(x * fine + 1.9 * sin(x * 0.67) + 6.283 * waveDraw(index, 7.0)) * 0.38;
}

// When wave number index starts up the sand at x. Some come in slanted.
float swashStart(float x, float index) {
  float slant = (waveDraw(index, 8.0) - 0.5) * 0.006 * clamp(x, -25.0, 25.0);
  return index + waveDraw(index, 2.0) * 0.18 + slant + swashLobe(x, index) * 0.04;
}

// Furthest wave number index climbs at x, metres inland of the shoreline.
float swashReach(float x, float index, float maxRunup) {
  float ragged = (0.08 + 0.16 * waveDraw(index, 9.0)) * swashLobe(x * 0.62 + 4.0, index);
  // The biggest ease off as they near eight metres, so they stop short of where you stand
  // without all flattening against the same line.
  float climb = maxRunup * 1.1 * waveSize(index);
  return climb / pow(1.0 + pow(climb / 8.0, 4.0), 0.25) * (1.0 + ragged);
}

// Wave count at the shoreline: it passes a whole number as each crest arrives.
float shoreCycles(float x, float time, vec4 wave0, float omega0) {
  return (1.57079632679 - wavePhase(wave0.xy, wave0.z, wave0.w, omega0, x, 0.0, time)) / 6.28318530718;
}

// The wave now on the sand.
float swashIndex(float x, float cycles) {
  float index = floor(cycles);
  if (cycles < swashStart(x, index)) index -= 1.0;
  return index;
}

// The small tongues along the front of wave number index, metres.
float swashFingers(float x, float index) {
  return sin(x * 5.3 + 6.283 * waveDraw(index, 10.0) + 2.0 * sin(x * 1.1)) * 0.11;
}

// One wave's edge, metres inland: zero before it lands and after it has drained.
float waveOffset(float x, float index, float cycles, float maxRunup) {
  float start = swashStart(x, index);
  float since = (cycles - start) / ((swashStart(x, index + 1.0) - start) * SWASH_OVERLAP);
  if (since <= 0.0 || since >= 1.0) return 0.0;
  float s = swashShape(since);
  return s * swashReach(x, index, maxRunup) + swashFingers(x, index) * smoothstep(0.1, 0.8, s);
}

// The water's edge: a new wave rushes up over the one still draining.
float swashRunupOffset(float x, float time, float maxRunup, vec4 wave0, float omega0) {
  float cycles = shoreCycles(x, time, wave0, omega0);
  float index = swashIndex(x, cycles);
  return max(waveOffset(x, index, cycles, maxRunup), waveOffset(x, index - 1.0, cycles, maxRunup));
}

float boreZone(float offshore, float breakAt) {
  return (1.0 - smoothstep(breakAt * 0.7, breakAt * 1.1, offshore)) * smoothstep(-0.5, 0.8, offshore);
}

// x: height of the white water running in, y: its foam, both 0 to about 1.4.
vec2 bore(float x, float offshore, float time, vec4 wave0, float omega0, float breakAt) {
  float cycles = crestCount(shoreCycles(x, time, wave0, omega0),
                            wave0.z * normalize(wave0.xy).y * shoalDistance(offshore) / 6.28318530718);
  float nearest = floor(cycles);
  vec2 result = vec2(0.0);
  for (int k = -1; k <= 1; k++) {
    float index = nearest + float(k);
    float since = cycles - swashStart(x, index);
    float face = since >= 0.0 ? exp(-6.0 * since) : smoothstep(-0.12, 0.0, since);
    float froth = since >= 0.0 ? exp(-since * 6.28318530718 / omega0 / 2.5) : smoothstep(-0.05, 0.0, since);
    float size = waveSize(index);
    // Bigger waves break further out, but only so far: the mesh is too coarse there for a tall step.
    result = max(result, vec2(face, froth) * size * size * boreZone(offshore, breakAt * min(size, 1.2)));
  }
  return result;
}
`;
