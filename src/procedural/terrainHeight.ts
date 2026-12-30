import { WORLD_CONFIG } from '../constants';
import type { BeachConfig, ShorelineParams, Vec3 } from '../types';

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function sampleShorelineZFromParams(x: number, s: ShorelineParams): number {
  const cove = -Math.cos(x * s.coveFrequency + s.covePhase) * s.coveAmplitude + s.coveAmplitude;
  const wave1 = Math.sin(x * s.coveNoiseFreq + s.noiseSeedOffsetX * 0.13) * s.coveNoiseAmp * 0.65;
  const wave2 = Math.sin(x * s.coveNoiseFreq * 2.17 - s.noiseSeedOffsetZ * 0.19) * s.coveNoiseAmp * 0.35;
  return s.baseOffsetZ - cove * 0.55 + wave1 + wave2;
}

export function sampleShorelineZ(x: number, config: BeachConfig): number {
  return sampleShorelineZFromParams(x, config.shoreline);
}

export function sampleTerrainHeightFromParams(x: number, z: number, s: ShorelineParams): number {
  const shoreZ = sampleShorelineZFromParams(x, s);
  const d = z - shoreZ;

  const landBlend = smoothstep(-2.5, 4.5, d);
  const slope = s.seabedSlope + (s.beachSlope - s.seabedSlope) * landBlend;
  let height = d * slope;

  const bermMask = smoothstep(s.bermOffsetZ * 0.45, s.bermOffsetZ, d);
  height += bermMask * s.bermHeight * 0.58;

  const duneMask = smoothstep(s.bermOffsetZ + 2, s.bermOffsetZ + 24, d);
  const duneWaveA = Math.sin(x * s.duneFreq * 0.9 + s.noiseSeedOffsetX * 0.21) * 0.5 + 0.5;
  const duneWaveB = Math.sin(z * s.duneFreq * 1.15 - x * s.duneFreq * 0.38 + s.noiseSeedOffsetZ * 0.17) * 0.5 + 0.5;
  height += duneMask * s.duneHeight * (0.48 + 0.52 * duneWaveA * (0.55 + 0.45 * duneWaveB));

  const barDist = d + s.sandbarDist;
  const barProfile = Math.exp(-(barDist * barDist) / Math.max(8, s.sandbarWidth * s.sandbarWidth));
  height += Math.max(0, 0.72 * barProfile * Math.min(1, s.sandbarDepth));

  const microSand =
    Math.sin(x * 0.23 + z * 0.17 + s.noiseSeedOffsetX) * 0.045 +
    Math.sin(x * 0.41 - z * 0.29 + s.noiseSeedOffsetZ) * 0.025;
  height += microSand * smoothstep(-4, 6, d);

  if (s.leftHeadlandHeight > 0.01) {
    const dx = (x - s.leftHeadlandX) / 22;
    const dz = (d + 10) / 28;
    const falloff = Math.exp(-(dx * dx + dz * dz));
    const ridge = 0.78 + 0.22 * Math.sin(x * 0.26 + z * 0.18 + s.noiseSeedOffsetX);
    height += s.leftHeadlandHeight * falloff * ridge;
  }

  if (s.rightHeadlandHeight > 0.01) {
    const dx = (x - s.rightHeadlandX) / 22;
    const dz = (d + 10) / 28;
    const falloff = Math.exp(-(dx * dx + dz * dz));
    const ridge = 0.78 + 0.22 * Math.sin(x * 0.24 - z * 0.2 + s.noiseSeedOffsetZ);
    height += s.rightHeadlandHeight * falloff * ridge;
  }

  return height;
}

export function sampleTerrainHeight(x: number, z: number, config: BeachConfig): number {
  return sampleTerrainHeightFromParams(x, z, config.shoreline);
}

export function sampleDepth(x: number, z: number, config: BeachConfig): number {
  return WORLD_CONFIG.seaLevel - sampleTerrainHeight(x, z, config);
}

export function sampleTerrainNormal(x: number, z: number, config: BeachConfig): Vec3 {
  const eps = WORLD_CONFIG.normalSampleEpsilon;
  const hL = sampleTerrainHeight(x - eps, z, config);
  const hR = sampleTerrainHeight(x + eps, z, config);
  const hD = sampleTerrainHeight(x, z - eps, config);
  const hU = sampleTerrainHeight(x, z + eps, config);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

// Shared GLSL — mirrored exactly from the TS above.
export const SHARED_TERRAIN_GLSL = /* glsl */`
const float SWASH_BREAKER_DISTANCE = ${WORLD_CONFIG.swashBreakerDistance};
const float SWASH_PEAK_CYCLE = ${WORLD_CONFIG.swashPeakCycle};
const float SWASH_ENVELOPE_POWER = ${WORLD_CONFIG.swashEnvelopePower};

uniform float uBaseOffsetZ;
uniform float uCoveAmp;
uniform float uCoveFreq;
uniform float uCoveNoiseAmp;
uniform float uCoveNoiseFreq;
uniform float uCovePhase;
uniform float uBeachSlope;
uniform float uSeabedSlope;
uniform float uBermHeight;
uniform float uBermOffsetZ;
uniform float uDuneHeight;
uniform float uDuneFreq;
uniform float uSandbarDepth;
uniform float uSandbarDist;
uniform float uSandbarWidth;
uniform float uLeftHeadlandH;
uniform float uLeftHeadlandX;
uniform float uRightHeadlandH;
uniform float uRightHeadlandX;
uniform float uNoiseOffsetX;
uniform float uNoiseOffsetZ;

float sampleShorelineZ(float x) {
  float cove = -cos(x * uCoveFreq + uCovePhase) * uCoveAmp + uCoveAmp;
  float wave1 = sin(x * uCoveNoiseFreq + uNoiseOffsetX * 0.13) * uCoveNoiseAmp * 0.65;
  float wave2 = sin(x * uCoveNoiseFreq * 2.17 - uNoiseOffsetZ * 0.19) * uCoveNoiseAmp * 0.35;
  return uBaseOffsetZ - cove * 0.55 + wave1 + wave2;
}

float sampleTerrainHeight(float x, float z) {
  float shoreZ = sampleShorelineZ(x);
  float d = z - shoreZ;

  float landBlend = smoothstep(-2.5, 4.5, d);
  float slope = mix(uSeabedSlope, uBeachSlope, landBlend);
  float height = d * slope;

  float bermMask = smoothstep(uBermOffsetZ * 0.45, uBermOffsetZ, d);
  height += bermMask * uBermHeight * 0.58;

  float duneMask = smoothstep(uBermOffsetZ + 2.0, uBermOffsetZ + 24.0, d);
  float duneWaveA = sin(x * uDuneFreq * 0.9 + uNoiseOffsetX * 0.21) * 0.5 + 0.5;
  float duneWaveB = sin(z * uDuneFreq * 1.15 - x * uDuneFreq * 0.38 + uNoiseOffsetZ * 0.17) * 0.5 + 0.5;
  height += duneMask * uDuneHeight * (0.48 + 0.52 * duneWaveA * (0.55 + 0.45 * duneWaveB));

  float barDist = d + uSandbarDist;
  float barW = max(8.0, uSandbarWidth * uSandbarWidth);
  float barProfile = exp(-(barDist * barDist) / barW);
  height += max(0.0, 0.72 * barProfile * min(1.0, uSandbarDepth));

  float microSand =
    sin(x * 0.23 + z * 0.17 + uNoiseOffsetX) * 0.045 +
    sin(x * 0.41 - z * 0.29 + uNoiseOffsetZ) * 0.025;
  height += microSand * smoothstep(-4.0, 6.0, d);

  if (uLeftHeadlandH > 0.01) {
    float dx = (x - uLeftHeadlandX) / 22.0;
    float dz = (d + 10.0) / 28.0;
    float falloff = exp(-(dx * dx + dz * dz));
    float ridge = 0.78 + 0.22 * sin(x * 0.26 + z * 0.18 + uNoiseOffsetX);
    height += uLeftHeadlandH * falloff * ridge;
  }

  if (uRightHeadlandH > 0.01) {
    float dx = (x - uRightHeadlandX) / 22.0;
    float dz = (d + 10.0) / 28.0;
    float falloff = exp(-(dx * dx + dz * dz));
    float ridge = 0.78 + 0.22 * sin(x * 0.24 - z * 0.2 + uNoiseOffsetZ);
    height += uRightHeadlandH * falloff * ridge;
  }

  return height;
}

float swashShape(float phaseRad) {
  float c = mod(phaseRad / 6.28318530718, 1.0);
  float up = smoothstep(0.0, SWASH_PEAK_CYCLE, c);
  float down = 1.0 - smoothstep(SWASH_PEAK_CYCLE, 0.98, c);
  return pow(max(0.0, up * down), SWASH_ENVELOPE_POWER) * 1.48;
}

float swashRunupOffset(
  float x,
  float shoreZ,
  float time,
  float maxRunup,
  vec4 wave0,
  float omega0
) {
  vec2 samplePoint = vec2(x, shoreZ);
  // Phase falls with time: the short high-phase segment is the onshore push.
  float phaseOffset = SWASH_PEAK_CYCLE * 6.28318530718
                    - 1.57079632679
                    - wave0.z * normalize(wave0.xy).y * SWASH_BREAKER_DISTANCE;
  float phase0 = wave0.z * dot(normalize(wave0.xy), samplePoint)
               - omega0 * time + wave0.w + phaseOffset;
  float swash = min(1.35, swashShape(phase0) * 0.78);
  float scallop = sin(x * 0.27 + time * 0.08) * 0.32
                + sin(x * 0.59 - time * 0.05) * 0.16;
  return swash * maxRunup + scallop * smoothstep(0.1, 0.8, swash);
}
`;

export function createTerrainUniforms(s: ShorelineParams): Record<string, { value: number }> {
  return {
    uBaseOffsetZ: { value: s.baseOffsetZ },
    uCoveAmp: { value: s.coveAmplitude },
    uCoveFreq: { value: s.coveFrequency },
    uCoveNoiseAmp: { value: s.coveNoiseAmp },
    uCoveNoiseFreq: { value: s.coveNoiseFreq },
    uCovePhase: { value: s.covePhase },
    uBeachSlope: { value: s.beachSlope },
    uSeabedSlope: { value: s.seabedSlope },
    uBermHeight: { value: s.bermHeight },
    uBermOffsetZ: { value: s.bermOffsetZ },
    uDuneHeight: { value: s.duneHeight },
    uDuneFreq: { value: s.duneFreq },
    uSandbarDepth: { value: s.sandbarDepth },
    uSandbarDist: { value: s.sandbarDist },
    uSandbarWidth: { value: s.sandbarWidth },
    uLeftHeadlandH: { value: s.leftHeadlandHeight },
    uLeftHeadlandX: { value: s.leftHeadlandX },
    uRightHeadlandH: { value: s.rightHeadlandHeight },
    uRightHeadlandX: { value: s.rightHeadlandX },
    uNoiseOffsetX: { value: s.noiseSeedOffsetX },
    uNoiseOffsetZ: { value: s.noiseSeedOffsetZ },
  };
}
