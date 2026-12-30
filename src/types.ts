export type SkyMood = 'dawn' | 'morning' | 'midday' | 'golden-hour' | 'dusk';
export type BeachBiome = 'tropical' | 'golden-coast' | 'pacific-cove' | 'chalk-bay';
export type WaveRegime = 'calm' | 'rolling' | 'breezy' | 'swell';
export type ShellVariant = 'scallop' | 'conch' | 'spiral';
export type AudioState = 'muted' | 'active' | 'unsupported';

export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface WaveComponent {
  readonly dirX: number;
  readonly dirZ: number;
  readonly amplitude: number;
  readonly wavelength: number;
  readonly steepness: number;
  /** Angular frequency omega = sqrt(g * k), artistic-scaled */
  readonly speed: number;
  readonly phase: number;
}

export interface ShorelineParams {
  readonly baseOffsetZ: number;
  readonly coveAmplitude: number;
  readonly coveFrequency: number;
  readonly coveNoiseAmp: number;
  readonly coveNoiseFreq: number;
  readonly covePhase: number;
  readonly beachSlope: number;
  readonly seabedSlope: number;
  readonly bermHeight: number;
  readonly bermOffsetZ: number;
  readonly duneHeight: number;
  readonly duneFreq: number;
  readonly sandbarDepth: number;
  readonly sandbarDist: number;
  readonly sandbarWidth: number;
  readonly leftHeadlandHeight: number;
  readonly leftHeadlandX: number;
  readonly rightHeadlandHeight: number;
  readonly rightHeadlandX: number;
  readonly noiseSeedOffsetX: number;
  readonly noiseSeedOffsetZ: number;
}

export interface SkyMoodPreset {
  readonly id: SkyMood;
  readonly sunElevationDeg: { readonly min: number; readonly max: number };
  readonly sunAzimuthDeg: { readonly min: number; readonly max: number };
  readonly zenithColor: string;
  readonly horizonColor: string;
  readonly sunColor: string;
  readonly cloudLitColor: string;
  readonly cloudShadowColor: string;
  readonly hazeColor: string;
  readonly fogDensity: number;
  readonly turbidity: number;
  readonly cloudCoverage: { readonly min: number; readonly max: number };
  readonly sunIntensity: number;
  readonly hemiSkyColor: string;
  readonly hemiGroundColor: string;
  readonly hemiIntensity: number;
  readonly exposure: number;
  readonly mieStrength: number;
  readonly sunDiscGlow: number;
}

export interface BiomePalette {
  readonly id: BeachBiome;
  readonly sandDryColor: string;
  readonly sandWarmColor: string;
  readonly sandFleckDark: string;
  readonly sandFleckLight: string;
  readonly wetDarkening: number;
  readonly waterShallowColor: string;
  readonly waterMidColor: string;
  readonly waterDeepColor: string;
  readonly sssColor: string;
  readonly rockColor: string;
  readonly rockAccentColor: string;
  readonly driftwoodColor: string;
  readonly grassBaseColor: string;
  readonly grassTipColor: string;
  readonly palmFrondColor: string;
  readonly palmDensity: number;
  readonly headlandProminence: number;
}

export interface WaveRegimePreset {
  readonly id: WaveRegime;
  readonly primaryAmplitude: { readonly min: number; readonly max: number };
  readonly primaryWavelength: { readonly min: number; readonly max: number };
  readonly steepness: { readonly min: number; readonly max: number };
  readonly chopScale: number;
  readonly foamIntensity: { readonly min: number; readonly max: number };
  readonly swashRunup: { readonly min: number; readonly max: number };
  readonly swashPeriod: { readonly min: number; readonly max: number };
  readonly audioGainScale: number;
}

export interface CameraFraming {
  readonly standingX: number;
  readonly standingZOffsetFromShore: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly baseFovDeg: number;
}

export interface PropBudget {
  readonly headlandBoulderCount: number;
  readonly shoreRockCount: number;
  readonly driftwoodCount: number;
  readonly pebbleCount: number;
  readonly shellCount: number;
  readonly grassTuftCount: number;
  readonly palmCount: number;
  readonly seabirdCount: number;
}

export interface BeachConfig {
  readonly seed: number;
  readonly skyMood: SkyMood;
  readonly biome: BeachBiome;
  readonly waveRegime: WaveRegime;
  readonly skyPreset: SkyMoodPreset;
  readonly biomePalette: BiomePalette;
  readonly wavePreset: WaveRegimePreset;
  readonly sunDirection: Vec3;
  readonly cloudCoverage: number;
  readonly windDirection: Vec2;
  readonly windSpeed: number;
  readonly waves: readonly WaveComponent[];
  readonly swashRunup: number;
  readonly swashPeriod: number;
  readonly foamIntensity: number;
  readonly shoreline: ShorelineParams;
  readonly props: PropBudget;
  readonly camera: CameraFraming;
}

export interface WaveAudioFrame {
  readonly swellEnergy: number;
  readonly breakerEnergy: number;
  readonly swashEnergy: number;
  readonly breezeGust: number;
  readonly runupProgress: number;
}
