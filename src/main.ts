import * as THREE from 'three';
import { createOceanAudio } from './audio/oceanAudio';
import { RENDER_CONFIG } from './constants';
import { generateBeachConfig } from './procedural/beachConfig';
import { generateFreshSeed } from './procedural/rng';
import { createTerrainUniforms } from './procedural/terrainHeight';
import { createBeachTerrain } from './scene/beachTerrain';
import { createBeachCamera } from './scene/camera';
import { detectQualityProfile } from './scene/deviceProfile';
import { createOceanSystem } from './scene/ocean';
import { createCoastalProps } from './scene/props';
import { createBeachRenderer, isWebGLAvailable, readViewportSize } from './scene/renderer';
import { createSkySystem } from './scene/sky';
import './styles.css';
import { createProceduralTextures } from './textures/proceduralTextures';
import { createOverlay, renderWebGLFallback } from './ui/overlay';

function bootstrap(): void {
  const canvas  = document.getElementById('beach-canvas') as HTMLCanvasElement | null;
  const overlayEl = document.getElementById('beach-overlay');
  if (!canvas || !overlayEl) return;

  if (!isWebGLAvailable()) {
    renderWebGLFallback(overlayEl);
    return;
  }

  const profile = detectQualityProfile();
  const seed    = generateFreshSeed();
  const config  = generateBeachConfig(seed);

  console.info(
    `[generated-beach] seed=${config.seed} mood=${config.skyMood} biome=${config.biome} waves=${config.waveRegime} tier=${profile.tier}`,
  );

  const scene         = new THREE.Scene();
  const beachRenderer = createBeachRenderer(canvas, config, profile);
  const textures      = createProceduralTextures(config, beachRenderer.maxAnisotropy, profile);
  const terrainUnis   = createTerrainUniforms(config.shoreline);
  const initialSize   = readViewportSize();

  const sky     = createSkySystem(scene, beachRenderer.renderer, config, profile);
  const terrain = createBeachTerrain(scene, config, textures, terrainUnis, profile);
  const ocean   = createOceanSystem(scene, config, textures, terrainUnis, profile);
  const props   = createCoastalProps(scene, config, textures, profile);
  const camera  = createBeachCamera(config, initialSize.width, initialSize.height);
  const audio   = createOceanAudio(config);
  const overlay = createOverlay(overlayEl, audio.getState(), audio.toggle);

  let rafId       = 0;
  let elapsed     = 0;
  let lastNow     = performance.now();
  let disposed    = false;
  let contextLost = false;

  const handleResize = () => {
    const { width, height } = beachRenderer.resize();
    camera.resize(width, height);
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  window.visualViewport?.addEventListener('resize', handleResize);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lastNow = performance.now();
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    cancelAnimationFrame(rafId);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    lastNow = performance.now();
    rafId = requestAnimationFrame(frame);
  });

  const frame = (now: number) => {
    if (disposed || contextLost) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.max(0, Math.min(rawDt, RENDER_CONFIG.maxDeltaSeconds));
    elapsed += dt;

    sky.update(elapsed);
    terrain.update(elapsed);
    const waveFrame = ocean.update(elapsed);
    props.update(elapsed);
    camera.update(elapsed);
    audio.update(waveFrame);

    beachRenderer.renderer.render(scene, camera.camera);
  };

  rafId = requestAnimationFrame(frame);

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('orientationchange', handleResize);
    window.visualViewport?.removeEventListener('resize', handleResize);
    overlay.dispose();
    audio.dispose();
    props.dispose();
    ocean.dispose();
    terrain.dispose();
    sky.dispose();
    textures.dispose();
    beachRenderer.dispose();
  };

  window.addEventListener('beforeunload', cleanup, { once: true });
}

bootstrap();
