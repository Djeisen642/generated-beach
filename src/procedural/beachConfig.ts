import {
  BEACH_BIOMES,
  BIOME_PALETTES,
  CAMERA_CONFIG,
  PROP_LIMITS,
  SHORELINE_RANGES,
  SKY_MOODS,
  SKY_MOOD_PRESETS,
  WAVE_REGIMES,
  WAVE_REGIME_PRESETS,
  WORLD_CONFIG,
} from '../constants';
import type {
  BeachConfig,
  CameraFraming,
  PropBudget,
  ShorelineParams,
  Vec2,
  Vec3,
  WaveComponent,
  WaveRegimePreset,
} from '../types';
import { createRng, type SeededRng } from './rng';

const DEG_TO_RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

const WAVE_TEMPLATES = [
  { angleSpreadDeg: 0,   ampFactor: 1.00, lengthFactor: 1.00, steepnessFactor: 1.00 },
  { angleSpreadDeg: -16, ampFactor: 0.54, lengthFactor: 0.72, steepnessFactor: 0.85 },
  { angleSpreadDeg:  19, ampFactor: 0.36, lengthFactor: 0.52, steepnessFactor: 0.78 },
  { angleSpreadDeg: -28, ampFactor: 0.22, lengthFactor: 0.34, steepnessFactor: 0.65 },
  { angleSpreadDeg:  34, ampFactor: 0.14, lengthFactor: 0.22, steepnessFactor: 0.55 },
  { angleSpreadDeg: -42, ampFactor: 0.09, lengthFactor: 0.14, steepnessFactor: 0.45 },
] as const;

function computeSunDirection(elevationDeg: number, azimuthDeg: number): Vec3 {
  const el = elevationDeg * DEG_TO_RAD;
  const az = azimuthDeg * DEG_TO_RAD;
  const cosEl = Math.cos(el);
  return {
    x: Math.sin(az) * cosEl,
    y: Math.sin(el),
    z: -Math.cos(az) * cosEl,
  };
}

function buildWaveStack(
  rng: SeededRng,
  preset: WaveRegimePreset,
  baseAngleRad: number,
  period: number,
): readonly WaveComponent[] {
  const baseAmp = rng.range(preset.primaryAmplitude.min, preset.primaryAmplitude.max);
  // The main wave crosses the shallows at sqrt(g * h) and arrives once per period.
  const surfSpeed = Math.sqrt(WORLD_CONFIG.gravity * WORLD_CONFIG.surfDepthMeters);
  const baseLen = surfSpeed * period;
  const baseSteepness = rng.range(preset.steepness.min, preset.steepness.max);

  const waves: WaveComponent[] = [];
  let steepSum = 0;

  for (let i = 0; i < WORLD_CONFIG.waveComponentCount; i++) {
    const tpl = WAVE_TEMPLATES[i];
    const chopBoost = i >= 2 ? preset.chopScale : 1;
    const angle = baseAngleRad + (tpl.angleSpreadDeg + rng.range(-5, 5)) * DEG_TO_RAD;
    const jitter = i === 0 ? 1 : rng.range(0.92, 1.08);
    const wavelength = Math.max(2.4, baseLen * tpl.lengthFactor * jitter);
    const amplitude = baseAmp * tpl.ampFactor * chopBoost * rng.range(0.9, 1.1);

    // Shorter waves keep the deep-water ratio to the main one.
    const speed = surfSpeed * Math.sqrt(baseLen / wavelength);

    const rawSteep = Math.min(0.45, baseSteepness * tpl.steepnessFactor);
    const remaining = Math.max(0.02, WORLD_CONFIG.maxGerstnerSum - steepSum);
    const steepness = Math.min(rawSteep, remaining * (i === 0 ? 0.48 : 0.36));
    steepSum += steepness;

    waves.push({
      dirX: Math.sin(angle),
      dirZ: Math.max(0.25, Math.cos(angle)),
      amplitude,
      wavelength,
      steepness,
      speed,
      phase: rng.range(0, TWO_PI),
    });
  }
  return waves;
}

function buildShoreline(rng: SeededRng, headlandProminence: number): ShorelineParams {
  const leftActive = rng.chance(0.78);
  const rightActive = rng.chance(0.78);
  const baseH = () => rng.range(SHORELINE_RANGES.headlandHeight.min, SHORELINE_RANGES.headlandHeight.max);
  return {
    baseOffsetZ: rng.range(SHORELINE_RANGES.baseOffsetZ.min, SHORELINE_RANGES.baseOffsetZ.max),
    coveAmplitude: rng.range(SHORELINE_RANGES.coveAmplitude.min, SHORELINE_RANGES.coveAmplitude.max),
    coveFrequency: rng.range(SHORELINE_RANGES.coveFrequency.min, SHORELINE_RANGES.coveFrequency.max),
    coveNoiseAmp: rng.range(SHORELINE_RANGES.coveNoiseAmp.min, SHORELINE_RANGES.coveNoiseAmp.max),
    coveNoiseFreq: rng.range(SHORELINE_RANGES.coveNoiseFreq.min, SHORELINE_RANGES.coveNoiseFreq.max),
    covePhase: rng.range(-0.65, 0.65),
    beachSlope: rng.range(SHORELINE_RANGES.beachSlope.min, SHORELINE_RANGES.beachSlope.max),
    seabedSlope: rng.range(SHORELINE_RANGES.seabedSlope.min, SHORELINE_RANGES.seabedSlope.max),
    bermHeight: rng.range(SHORELINE_RANGES.bermHeight.min, SHORELINE_RANGES.bermHeight.max),
    bermOffsetZ: rng.range(SHORELINE_RANGES.bermOffsetZ.min, SHORELINE_RANGES.bermOffsetZ.max),
    duneHeight: rng.range(SHORELINE_RANGES.duneHeight.min, SHORELINE_RANGES.duneHeight.max),
    duneFreq: rng.range(SHORELINE_RANGES.duneFreq.min, SHORELINE_RANGES.duneFreq.max),
    sandbarDepth: rng.range(SHORELINE_RANGES.sandbarDepth.min, SHORELINE_RANGES.sandbarDepth.max),
    sandbarDist: rng.range(SHORELINE_RANGES.sandbarDist.min, SHORELINE_RANGES.sandbarDist.max),
    sandbarWidth: rng.range(SHORELINE_RANGES.sandbarWidth.min, SHORELINE_RANGES.sandbarWidth.max),
    leftHeadlandHeight: leftActive ? baseH() * headlandProminence : 0,
    leftHeadlandX: -rng.range(SHORELINE_RANGES.headlandMinX, SHORELINE_RANGES.headlandMaxX),
    rightHeadlandHeight: rightActive ? baseH() * headlandProminence : 0,
    rightHeadlandX: rng.range(SHORELINE_RANGES.headlandMinX, SHORELINE_RANGES.headlandMaxX),
    noiseSeedOffsetX: rng.range(-120, 120),
    noiseSeedOffsetZ: rng.range(-120, 120),
  };
}

function buildProps(rng: SeededRng, palmDensity: number): PropBudget {
  const maxPalms = Math.round(PROP_LIMITS.palms.max * palmDensity);
  return {
    headlandBoulderCount: rng.int(PROP_LIMITS.headlandBoulders.min, PROP_LIMITS.headlandBoulders.max),
    pebbleCount: rng.int(PROP_LIMITS.pebbles.min, PROP_LIMITS.pebbles.max),
    shellCount: rng.int(PROP_LIMITS.shells.min, PROP_LIMITS.shells.max),
    grassTuftCount: rng.int(PROP_LIMITS.grassTufts.min, PROP_LIMITS.grassTufts.max),
    palmCount: maxPalms > 0 ? rng.int(Math.min(2, maxPalms), maxPalms) : 0,
    seabirdCount: rng.int(PROP_LIMITS.seabirds.min, PROP_LIMITS.seabirds.max),
  };
}

function buildCamera(rng: SeededRng): CameraFraming {
  const standingX = rng.range(CAMERA_CONFIG.standingXRange.min, CAMERA_CONFIG.standingXRange.max);
  const standingZOffsetFromShore = rng.range(
    CAMERA_CONFIG.standingZOffsetRange.min,
    CAMERA_CONFIG.standingZOffsetRange.max,
  );
  const yawDeg = Math.max(
    CAMERA_CONFIG.yawRangeDeg.min,
    Math.min(
      CAMERA_CONFIG.yawRangeDeg.max,
      rng.range(CAMERA_CONFIG.yawRangeDeg.min, CAMERA_CONFIG.yawRangeDeg.max),
    ),
  );
  const pitchDeg = rng.range(CAMERA_CONFIG.pitchRangeDeg.min, CAMERA_CONFIG.pitchRangeDeg.max);
  return {
    standingX,
    standingZOffsetFromShore,
    yawRad: yawDeg * DEG_TO_RAD,
    pitchRad: pitchDeg * DEG_TO_RAD,
    baseFovDeg: CAMERA_CONFIG.baseFovDeg,
  };
}

export function generateBeachConfig(
  seed: number,
  previousMood?: BeachConfig['skyMood'],
): BeachConfig {
  const rng = createRng(seed);

  const moodChoices = previousMood
    ? SKY_MOODS.filter((mood) => mood !== previousMood)
    : SKY_MOODS;
  const skyMood = rng.pick(moodChoices);
  const biome = rng.pick(BEACH_BIOMES);
  const waveRegime = rng.pick(WAVE_REGIMES);

  const skyPreset = SKY_MOOD_PRESETS[skyMood];
  const biomePalette = BIOME_PALETTES[biome];
  const wavePreset = WAVE_REGIME_PRESETS[waveRegime];

  const camera = buildCamera(rng);
  const sunElevationDeg = rng.range(skyPreset.sunElevationDeg.min, skyPreset.sunElevationDeg.max);
  const cameraHeadingDeg = -camera.yawRad / DEG_TO_RAD;
  const sunAzimuthDeg = Math.max(
    skyPreset.sunAzimuthDeg.min,
    Math.min(
      skyPreset.sunAzimuthDeg.max,
      cameraHeadingDeg + rng.range(-12, 12),
    ),
  );
  const sunDirection = computeSunDirection(sunElevationDeg, sunAzimuthDeg);

  const swashPeriod = rng.range(wavePreset.swashPeriod.min, wavePreset.swashPeriod.max);
  const baseWaveAngleRad = camera.yawRad + rng.range(-4, 4) * DEG_TO_RAD;
  const windAngleRad = baseWaveAngleRad + rng.range(-24, 24) * DEG_TO_RAD;
  const windDirection: Vec2 = { x: Math.sin(windAngleRad), z: Math.cos(windAngleRad) };

  return {
    seed: rng.seed,
    skyMood,
    biome,
    waveRegime,
    skyPreset,
    biomePalette,
    wavePreset,
    sunDirection,
    cloudCoverage: rng.range(skyPreset.cloudCoverage.min, skyPreset.cloudCoverage.max),
    windDirection,
    windSpeed: rng.range(0.65, 1.4) * (waveRegime === 'breezy' ? 1.35 : 1),
    waves: buildWaveStack(rng, wavePreset, baseWaveAngleRad, swashPeriod),
    swashRunup: rng.range(wavePreset.swashRunup.min, wavePreset.swashRunup.max),
    swashPeriod,
    foamIntensity: rng.range(wavePreset.foamIntensity.min, wavePreset.foamIntensity.max),
    shoreline: buildShoreline(rng, biomePalette.headlandProminence),
    props: buildProps(rng, biomePalette.palmDensity),
    camera,
  };
}
