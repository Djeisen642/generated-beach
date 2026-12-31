export type QualityTier = 'low' | 'mid' | 'high';

export interface QualityProfile {
  readonly tier: QualityTier;
  readonly terrainSegX: number;
  readonly terrainSegZ: number;
  readonly oceanSegX: number;
  readonly oceanSegZ: number;
  readonly shadowMapSize: number;
  readonly pmremCubeSize: number;
  readonly maxPixelRatio: number;
}

export function detectQualityProfile(): QualityProfile {
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency ?? 2;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;

  const isLow = isMobile || cores <= 2 || memory <= 2;
  const isHigh = !isMobile && cores >= 8 && memory >= 8;

  if (isLow) {
    return {
      tier: 'low',
      terrainSegX: 110,
      terrainSegZ: 90,
      oceanSegX: 120,
      oceanSegZ: 110,
      shadowMapSize: 1024,
      pmremCubeSize: 128,
      maxPixelRatio: 2,
    };
  }

  if (isHigh) {
    return {
      tier: 'high',
      terrainSegX: 220,
      terrainSegZ: 170,
      oceanSegX: 240,
      oceanSegZ: 210,
      shadowMapSize: 2048,
      pmremCubeSize: 256,
      maxPixelRatio: 2,
    };
  }

  return {
    tier: 'mid',
    terrainSegX: 160,
    terrainSegZ: 130,
    oceanSegX: 180,
    oceanSegZ: 160,
    shadowMapSize: 1024,
    pmremCubeSize: 192,
    maxPixelRatio: 1.5,
  };
}
