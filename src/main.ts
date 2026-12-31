import * as THREE from "three";
import { RENDER_CONFIG, SKY_MOODS } from "./constants";
import {
  freshBeachSeed,
  generateBeachConfig,
  seedFromQuery,
} from "./procedural/beachConfig";
import { secondsToBigSet } from "./procedural/surf";
import { createTerrainUniforms } from "./procedural/terrainHeight";
import { createBeachTerrain } from "./scene/beachTerrain";
import { createBeachCamera } from "./scene/camera";
import { detectQualityProfile } from "./scene/deviceProfile";
import { createOceanSystem } from "./scene/ocean";
import { createCoastalProps } from "./scene/props";
import {
  createBeachRenderer,
  isWebGLAvailable,
  readViewportSize,
} from "./scene/renderer";
import { createSkySystem } from "./scene/sky";
import "./styles.css";
import { createProceduralTextures } from "./textures/proceduralTextures";
import { createFpsCounter } from "./ui/fpsCounter";
import { enableTapFullscreen } from "./ui/fullscreen";
import { renderWebGLFallback } from "./ui/overlay";

const LAST_MOOD_KEY = "generated-beach:last-mood";

function readPreviousMood(): (typeof SKY_MOODS)[number] | undefined {
  try {
    const storedMood = window.localStorage.getItem(LAST_MOOD_KEY);
    return SKY_MOODS.find((mood) => mood === storedMood);
  } catch (error) {
    console.warn("[generated-beach] Could not read the previous sky mood.", error);
    return undefined;
  }
}

function rememberMood(mood: (typeof SKY_MOODS)[number]): void {
  try {
    window.localStorage.setItem(LAST_MOOD_KEY, mood);
  } catch (error) {
    console.warn("[generated-beach] Could not save the current sky mood.", error);
  }
}

function bootstrap(): void {
  const canvas = document.getElementById(
    "beach-canvas",
  ) as HTMLCanvasElement | null;
  const overlayEl = document.getElementById("beach-overlay");
  if (!canvas || !overlayEl) return;

  if (!isWebGLAvailable()) {
    renderWebGLFallback(overlayEl);
    return;
  }

  const profile = detectQualityProfile();
  const seed =
    seedFromQuery(window.location.search) ?? freshBeachSeed(readPreviousMood());
  const config = generateBeachConfig(seed);
  rememberMood(config.skyMood);

  console.info(
    `[generated-beach] seed=${config.seed} mood=${config.skyMood} biome=${config.biome} waves=${config.waveRegime} tier=${profile.tier}`,
  );

  const scene = new THREE.Scene();
  const beachRenderer = createBeachRenderer(canvas, config, profile);
  const textures = createProceduralTextures(config, beachRenderer.maxAnisotropy);
  const terrainUnis = createTerrainUniforms(config.shoreline);
  const initialSize = readViewportSize();

  const sky = createSkySystem(scene, beachRenderer.renderer, config, profile);
  const terrain = createBeachTerrain(
    scene,
    config,
    textures,
    terrainUnis,
    profile,
  );
  const ocean = createOceanSystem(
    scene,
    config,
    textures,
    terrainUnis,
    profile,
  );
  const props = createCoastalProps(scene, config);
  const camera = createBeachCamera(
    config,
    initialSize.width,
    initialSize.height,
  );
  const params = new URLSearchParams(window.location.search);
  const countFrame = params.has("fps")
    ? createFpsCounter(overlayEl, () => beachRenderer.renderer.getPixelRatio())
    : undefined;
  let rafId = 0;
  // `?big` skips ahead to a set of big waves.
  let elapsed = params.has("big")
    ? secondsToBigSet(config.camera.standingX, config.waves[0], config.bigSets)
    : 0;
  let lastNow = performance.now();
  let disposed = false;
  let contextLost = false;

  const handleResize = () => {
    const { width, height } = beachRenderer.resize();
    camera.resize(width, height);
  };
  window.addEventListener("resize", handleResize);
  window.addEventListener("orientationchange", handleResize);
  window.visualViewport?.addEventListener("resize", handleResize);
  const disableTapFullscreen = enableTapFullscreen(canvas);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) lastNow = performance.now();
  });

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    contextLost = true;
    cancelAnimationFrame(rafId);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    lastNow = performance.now();
    rafId = requestAnimationFrame(frame);
  });

  const frame = (now: number) => {
    if (disposed || contextLost) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    beachRenderer.measureFrame(rawDt);
    countFrame?.(rawDt);
    const dt = Math.max(0, Math.min(rawDt, RENDER_CONFIG.maxDeltaSeconds));
    elapsed += dt;

    sky.update(elapsed);
    terrain.update(elapsed);
    ocean.update(elapsed);
    props.update(elapsed);
    camera.update(elapsed);

    beachRenderer.renderer.render(scene, camera.camera);
  };

  rafId = requestAnimationFrame(frame);

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", handleResize);
    window.removeEventListener("orientationchange", handleResize);
    window.visualViewport?.removeEventListener("resize", handleResize);
    disableTapFullscreen();
    props.dispose();
    ocean.dispose();
    terrain.dispose();
    sky.dispose();
    textures.dispose();
    beachRenderer.dispose();
  };

  window.addEventListener("beforeunload", cleanup, { once: true });
}

bootstrap();
