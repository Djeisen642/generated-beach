# Photorealistic Randomly Generated 3D Beach — Implementation Plan

## Goal Description

Build **generated-beach**, a full-viewport, photorealistic, procedurally generated 3D coastal scene that produces a unique beach on every visit — fulfilling the repository's vision: *"A website displaying a generated beach that will never be the same"*.

Each page load generates a fresh cryptographic/timestamp seed that determines the cove geometry, sand and rock palette, sky mood and time of day, wave regime, cloud cover, and placement of coastal rocks, driftwood, seashells, pebbles, dune grass, palms, and distant seabirds. The focal centerpiece is a depth-aware incoming ocean with shoaling Gerstner swells, translucent turquoise wave crests, lacy swash run-up foam, dynamic wet-sand sheen, sky/cloud Fresnel reflections, and optional synthesized surf audio locked to the live wave phase.

### Confirmed Decisions

- **Stack**: Vite + TypeScript + Three.js with direct GLSL shaders (lightweight, fast, minimal dependencies).
- **Camera**: Fixed, serene eye-level shoreline viewpoint composed straight out toward the ocean — no game controls, no drag-to-look, no scroll zoom. A very subtle breathing drift (disabled under `prefers-reduced-motion`) keeps the frame gently alive like standing at the water's edge.
- **Rendering**: Crisp full-resolution photorealistic rendering (device pixel ratio capped at `2` for smooth 60 FPS), ACES Filmic tone mapping, soft PCF shadows, and sky-baked PMREM image-based lighting.
- **Randomization**: Every visit randomizes terrain, cove shape, props, wave conditions, and time of day / sky mood. No clutter toolbar or "New Beach" / seed URL UI in v1 — reloading naturally yields a brand-new beach.
- **Audio**: Subtle synthesized ocean surf & breeze audio via Web Audio API, muted by default until toggled via a minimal floating button.

> [!NOTE]
> All magic numbers and raw string categories will be centralized into named constants (`src/constants.ts`) and string literal union types (`src/types.ts`). Documentation for each completed feature will be added under `docs/features/` during implementation.

---

## Architecture Overview

```mermaid
flowchart TD
  Seed["Fresh Seed (crypto / timestamp)"] --> RNG["PRNG + Noise (rng.ts, noise.ts)"]
  RNG --> Config["BeachConfig (beachConfig.ts)"]
  Config --> TerrainMath["Shared Heightfield (terrainHeight.ts)"]
  Config --> Textures["Procedural PBR Textures (proceduralTextures.ts)"]

  Config --> Sky["Sky Dome + Clouds + PMREM + Sun (sky.ts)"]
  Sky --> EnvMap["PMREM Environment & Directional Light"]

  TerrainMath --> BeachMesh["Adaptive Beach Terrain + Dynamic Wet Sand (beachTerrain.ts)"]
  Textures --> BeachMesh
  EnvMap --> BeachMesh

  TerrainMath --> OceanMesh["Depth-Aware Gerstner Ocean + Swash & Foam (ocean.ts)"]
  Sky --> OceanMesh
  Textures --> OceanMesh

  TerrainMath --> Props["Rocks, Driftwood, Shells, Grass, Palms, Gulls (props.ts)"]
  Textures --> Props
  EnvMap --> Props

  OceanMesh -- "Live Wave Phase & Intensity" --> Audio["Web Audio Surf & Breeze Engine (oceanAudio.ts)"]
  TerrainMath --> Camera["Eye-Level Shoreline Camera (camera.ts)"]
  Overlay["Minimal Audio Toggle (overlay.ts)"] --> Audio
```

### Proposed Directory Layout

```text
generated-beach/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── wrangler.jsonc
├── public/
│   └── _headers
├── docs/
│   ├── plans/
│   │   └── photorealistic-generated-beach.md
│   └── features/
│       ├── procedural-generation.md
│       ├── ocean-waves-and-swash.md
│       ├── terrain-and-props.md
│       ├── sky-and-lighting.md
│       ├── camera-framing.md
│       ├── ocean-audio.md
│       └── cloudflare-deployment.md
├── src/
│   ├── main.ts
│   ├── styles.css
│   ├── types.ts
│   ├── constants.ts
│   ├── procedural/
│   │   ├── rng.ts
│   │   ├── noise.ts
│   │   ├── beachConfig.ts
│   │   └── terrainHeight.ts
│   ├── textures/
│   │   └── proceduralTextures.ts
│   ├── scene/
│   │   ├── shaders/
│   │   │   ├── skyShaders.ts
│   │   │   ├── oceanShaders.ts
│   │   │   └── terrainPatches.ts
│   │   ├── renderer.ts
│   │   ├── sky.ts
│   │   ├── beachTerrain.ts
│   │   ├── ocean.ts
│   │   ├── props.ts
│   │   └── camera.ts
│   ├── audio/
│   │   └── oceanAudio.ts
│   └── ui/
│       └── overlay.ts
└── tests/
    ├── rng.test.ts
    ├── terrainHeight.test.ts
    └── beachConfig.test.ts
```

---

## User Review Required

> [!IMPORTANT]
> **Minimal UI by design**: This is a serene living scene, not a game. There are no camera/movement controls, no "New Beach" button, no seed URL parameter, and no interaction hints. The only UI element is a subtle floating audio mute/unmute button in the corner. Refreshing the page generates a completely new beach.

> [!IMPORTANT]
> **Cloudflare Custom Domain (`beach.jasonsuttles.dev`)**: The plan targets **Cloudflare Workers with Static Assets** (`wrangler.jsonc` + `routes` custom domain) assuming `jasonsuttles.dev` is already managed on Cloudflare DNS. If you prefer Cloudflare Pages connected to Git instead, the exact same `dist/` output and `public/_headers` work out of the box (Build command: `npm run build`, Output directory: `dist`).

> [!NOTE]
> **Procedural assets only (zero external downloads)**: All PBR textures (sand grain/ripples, rock strata, bleached driftwood bark, lacy foam bubbles, palm fronds), the atmospheric sky/clouds, and ocean audio are synthesized in-memory. The app loads instantly, works completely offline after bundling, and has no broken asset links or licensing concerns.

---

## Open Questions

None blocking implementation — all core stack, camera, rendering, procedural randomization, and audio decisions are confirmed. If you'd like any specific adjustments before we build (e.g., excluding `dusk` so beaches are always brightly lit, or keeping a seed readout hidden in the browser console only — we'll log the active seed to `console.info` for easy debugging without cluttering the viewport), let us know in your review feedback.

---

## Proposed Changes

### 1. Project Scaffolding & Tooling

Configure a clean TypeScript + Vite project with Vitest for pure logic tests and strict compiler checks.

#### [NEW] package.json
- Dependencies: `three`
- Dev dependencies: `typescript`, `vite`, `vitest`, `@types/three`, `wrangler`
- Scripts:
  - `dev`: `vite`
  - `build`: `tsc --noEmit && vite build`
  - `preview`: `vite preview`
  - `test`: `vitest run`
  - `typecheck`: `tsc --noEmit`
  - `deploy`: `npm run build && wrangler deploy`

#### [NEW] tsconfig.json
- Strict TypeScript (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `target: "ES2022"`, `moduleResolution: "bundler"`).

#### [NEW] vite.config.ts
- Standard Vite config with `build.target: 'es2022'` and Vitest environment settings.

#### [NEW] index.html
- Full-viewport dark coastal fallback background matching initial scene load to prevent white flash, semantic `<main>` / `<canvas>` container, proper `<meta name="viewport">`, and clean page title.

---

### 2. Core Types & Constants (Zero Magic Numbers/Strings)

#### [NEW] src/types.ts
Define strict string literal unions and data structures:
```ts
export type SkyMood = 'dawn' | 'morning' | 'midday' | 'golden-hour' | 'dusk';
export type BeachBiome = 'tropical' | 'golden-coast' | 'pacific-cove' | 'chalk-bay';
export type WaveRegime = 'calm' | 'rolling' | 'breezy' | 'swell';
export type ShellVariant = 'scallop' | 'conch' | 'spiral';
export type AudioState = 'muted' | 'active' | 'unsupported';
```
Interfaces: `BeachConfig`, `WaveComponent`, `SkyMoodPreset`, `BiomePalette`, `WaveRegimePreset`, `ShorelineParams`, `PropBudget`, `SeabirdState`, `WaveAudioFrame`.

#### [NEW] src/constants.ts
Centralize every numerical constant and preset table:
- `RENDER_CONFIG`: max pixel ratio (`2`), tone mapping exposure defaults, shadow map size (`2048`), shadow camera bounds, max delta time (`0.05` s).
- `WORLD_CONFIG`: terrain width (`260` m), terrain depth (`180` m), ocean width (`600` m), ocean depth (`420` m), sea level (`0` m), coordinate conventions (`+Z` inland, `-Z` ocean, `±X` coastline).
- `MESH_SEGMENTS`: adaptive grid segment counts for terrain (`220 × 180`), ocean (`240 × 200`), sky sphere (`64 × 32`).
- `SKY_MOOD_PRESETS`: typed `Record<SkyMood, SkyMoodPreset>` specifying sun elevation/azimuth ranges, zenith/horizon/Mie colors, turbidity, cloud coverage range, fog density, exposure, hemisphere intensity, and directional sun intensity.
- `BIOME_PALETTES`: typed `Record<BeachBiome, BiomePalette>` specifying dry sand color, wet sand darkening factor, shallow turquoise tint, deep ocean absorption color, rock tint, driftwood tint, grass tint, palm density multiplier, and headland prominence.
- `WAVE_REGIME_PRESETS`: typed `Record<WaveRegime, WaveRegimePreset>` specifying base amplitude, swell period range, steepness range, chop intensity, wave count (`6`), foam intensity, swash run-up distance, and audio surf scaling.
- `CAMERA_CONFIG`: eye height above terrain (`1.65` m), base FOV (`56°`), slight framing angle range toward the open ocean/cove flank, gentle pitch tilt balancing horizon (`~38–42%` from top for generous wet-sand/surf foreground + sky), and subtle breathing drift amplitude/frequency (reduced to `0` under `prefers-reduced-motion`).
- `AUDIO_CONFIG`: buffer duration, filter cutoff ranges, master gain, swell modulation smoothing, breeze gain range.
- `PROP_LIMITS`: min/max counts and slope/elevation/spacing constraints for rocks, headland boulders, driftwood, pebbles, shells, dune grass, palms, and distant seabirds.

---

### 3. Procedural Generation & Shared Heightfield

#### [NEW] src/procedural/rng.ts
- `generateFreshSeed()`: uses `crypto.getRandomValues(new Uint32Array(1))` with fallback to timestamp mixing.
- `createRng(seed: number)`: deterministic `mulberry32` PRNG exposing `next()`, `range(min, max)`, `int(min, max)`, `pick(items)`, `chance(probability)`, and `signed()`.

#### [NEW] src/procedural/noise.ts
- Seeded fast 2D value/gradient noise and 3D noise with smooth quintic interpolation.
- `fbm2D(x, z, octaves, lacunarity, gain)` and `ridged2D(x, z, octaves)` for natural dunes, coves, clouds, and rocky headlands.

#### [NEW] src/procedural/beachConfig.ts
- Pure function `generateBeachConfig(seed: number): BeachConfig` assembling:
  - Randomly chosen `SkyMood`, `BeachBiome`, `WaveRegime`.
  - Sun direction vector computed from randomized elevation & azimuth within the mood preset (always kept at a photogenic angle over the ocean or flanking horizon so the sun road glistens across incoming waves).
  - Cove curvature, headland left/right presence & amplitude, sand slope, berm height & offset, dune height & ridge frequency, submerged sandbar depth & distance.
  - 6 directional Gerstner `WaveComponent`s derived from `WaveRegime` (primary swell rolling straight toward `+Z`, secondary angled swell, and shorter chop components).
  - Wind direction aligned loosely with incoming waves + slight coastal cross-breeze.
  - Prop budgets tuned by biome and headland shapes.

#### [NEW] src/procedural/terrainHeight.ts
- **Single source of truth** shared between terrain mesh vertices, ocean depth calculations (mirrored identically in GLSL uniforms/functions), prop grounding, and camera placement:
  - `sampleTerrainHeight(x, z, config): number`
  - `sampleTerrainNormal(x, z, config): THREE.Vector3`
  - `sampleShorelineZ(x, config): number` (curve of the mean waterline along the cove)
  - `sampleDepth(x, z, config): number` (`seaLevel - terrainHeight`)
- Height profile layers:
  1. Smooth cove shoreline arc (`shoreZ(x)` combining cosine bend + low-frequency fBM).
  2. Monotonic offshore bathymetry slope with a subtle submerged sandbar that triggers realistic outer wave breaking.
  3. Gentle sloped swash zone (`+0.05` to `+0.11` grade) so incoming waves surge smoothly across wide glistening sand.
  4. Flat-to-rounded dry beach berm transitioning into undulating coastal dunes inland (`+Z`).
  5. Optional flanking rocky headlands at the left/right edges of the cove (`|x|` large) to frame the scene naturally.

---

### 4. Procedural PBR Textures

#### [NEW] src/textures/proceduralTextures.ts
Generate seamless canvas-based `THREE.CanvasTexture` assets once per beach seed (with proper `RepeatWrapping`, anisotropy capped by renderer capability, and disposal helper):
- **Sand albedo & high-frequency normal/roughness**: Warm mineral flecks (quartz, shell specks, dark olivine/basalt grains depending on biome), micro-pitting, and directional wind ripples.
- **Foam bubble lattice**: Tileable multi-scale Voronoi-like bubble cellular texture used by both ocean breaking foam and lacy receding swash edges.
- **Rock strata albedo/normal/roughness**: Layered sedimentary/coastal granite variation with salt-crust highlights and crevice darkening.
- **Driftwood bark albedo/normal**: Sun-bleached fibrous longitudinal grain with knot variations.
- **Palm frond alpha/albedo texture**: Feather-leaflet silhouette with midrib sheen and translucent sunlit green gradient.

---

### 5. Atmospheric Sky, Lighting & IBL

#### [NEW] src/scene/shaders/skyShaders.ts
Custom GLSL sky dome shader:
- Smooth Rayleigh zenith-to-horizon scattering gradient + Mie forward scattering aureole around `uSunDir`.
- Crisp solar disc with realistic limb softening and dynamic glow halo.
- Procedural multi-octave fBM cloud layer with wind advection, wispy cirrus streaks, cumulus undersides tinted by ambient sky/ground bounce, and bright sunlit silver linings near `uSunDir`.
- Subtle anti-banding hash dithering so smooth dusk/dawn gradients never show 8-bit banding.

#### [NEW] src/scene/sky.ts
- Builds the sky dome mesh (`THREE.BackSide`), updates cloud drift time each frame.
- Bakes a matching `PMREM` environment map using `THREE.CubeCamera` + `THREE.PMREMGenerator` directly from the generated sky dome once at startup so PBR reflections on wet sand, rocks, shells, and water are physically cohesive with the random sky and clouds.
- Configures directional sunlight with soft shadows (`PCFSoftShadowMap`, tightly bounded orthographic shadow frustum covering the foreground beach/rocks/palms) + subtle hemisphere sky/sand bounce light.

---

### 6. Adaptive Beach Terrain & Dynamic Wet Sand

#### [NEW] src/scene/shaders/terrainPatches.ts
Minimal, clean shader injections for `MeshStandardMaterial` via `onBeforeCompile` (preserving Three.js PBR lighting, shadows, PMREM IBL, fog, and ACES tone mapping):
- **Dynamic shoreline wetness**: Compute the instantaneous wave run-up boundary `runupZ(x, t)` using the same swell wave formula as the ocean. Sand recently washed by waves retains a decaying wetness value (fast soak-in, slower evaporation), visibly darkening albedo by ~45–55% and dropping roughness from `~0.92` (dry powdery sand) down to `~0.09` (mirror-like wet sand reflecting sky & sun glint!).
- **High-water wrack dampness band** and subtle darker damp gradient approaching the swash.
- **Dry sand quartz sparkle**: Subtle view-angle-dependent micro-glints from bright grains in direct sunlight.
- **Underwater sand caustics**: Animated dual-layer refracted solar caustic web projected smoothly onto the submerged seabed, fading gracefully with water depth.
- **Thin receding foam sheen**: Subtle dissolving bubble lace clinging briefly to the sand right behind the retreating swash edge.

#### [NEW] src/scene/beachTerrain.ts
- Builds an **adaptive non-uniform grid** concentrating high triangle density across the foreground swash zone, wet beach, and shoreline curve, while stretching cleanly toward the far dunes and submerged horizon.
- Computes vertex heights and exact analytical/finite-difference normals from `sampleTerrainHeight`.
- Exposes `update(elapsedTime, waveAudioFrame)` to sync shader uniforms with the live incoming ocean.

---

### 7. Photorealistic Incoming Ocean, Breaking Waves & Swash

#### [NEW] src/scene/shaders/oceanShaders.ts
The hero GLSL shader pair driving the incoming beach waves:

**Vertex Shader**:
- Evaluates the exact seabed height `terrainH` using the same mathematical parameters as `terrainHeight.ts` (passed as uniforms for zero mismatch!).
- Computes a 6-component **Gerstner wave stack** with directional spread traveling shoreward (`+Z`).
- Applies **depth-aware shoaling**:
  - As depth shrinks toward the surf zone, wave amplitude gently swells and crests steepen/pitch forward toward the beach so waves genuinely roll in and break.
  - Accumulates the wave Jacobian determinant `J` to identify sharp, folding wave crests for breaker foam placement.
- Computes a dynamic **swash bore run-up sheet** that surges inland smoothly along the wet slope, lifts slightly above terrain (`~0.012–0.04` m scaled by thickness) to eliminate z-fighting, and tapers seamlessly to zero thickness at its leading feathered edge.
- Computes smooth analytical wave tangent/bitangent normals.

**Fragment Shader**:
- Samples **two counter-drifting layers of procedural micro-ripple normals** blended with the vertex wave normal, distance-attenuated toward the horizon to eliminate specular aliasing.
- Computes **Schlick Fresnel** (`F0 = 0.02`) mixing:
  - **Sky + Sun Reflection**: Evaluates the exact sky shader color along the reflected view vector (including clouds and sun corona!) for authentic glistening sun-road shimmer across every approaching wave face.
  - **Beer-Lambert Depth Absorption**: Blends crisp sandy seabed tint + animated underwater caustics in shallow water → bright sea-glass turquoise in surf → deep marine teal/blue offshore.
- **Subsurface Scattering (SSS)**: Translucent emerald-aqua forward-scattered glow lighting up thin backlit wave crests near breaking!
- **Multi-Layer Foam**:
  - Breaker crest foam (steepness Jacobian + shallow shoaling zone + bubble texture).
  - Swash leading-edge bore foam (thick frothy white lip surging up the sand).
  - Receding lacy foam web dissolving gradually after wave peak.
- Soft alpha feathering at shallow edge (`smoothstep` on water thickness) so ocean meets wet sand with zero harsh polygon seams.
- Distance atmospheric fog blend matching the sky horizon color perfectly.

#### [NEW] src/scene/ocean.ts
- Builds an adaptive non-uniform ocean plane extending seamlessly to the far horizon with high vertex density concentrated across the foreground breaking surf & swash zone.
- Runs the same wave-phase calculation on CPU for the shoreline focal point (`getWaveAudioFrame(elapsedTime)`) so audio surf swells stay tightly synchronized with the waves visually arriving in front of the viewer!

---

### 8. Procedural Coastal Props & Ambient Life

#### [NEW] src/scene/props.ts
Every prop is grounded precisely on `sampleTerrainHeight(x, z, config)` with slope limits, spacing radii, and frustum awareness:
- **Coastal Rocks & Headland Boulders**: Displaced subdivided icosahedra with layered ridge/strata noise, slight vertical flattening, PBR rock textures, wet-band darkening near sea level, and shadow casting. Clustered naturally along cove flanks and subtle tide outcrops.
- **Weathered Driftwood**: Tapered curved `TubeGeometry` logs with optional forked branches resting along the berm/high-tide line, pitched to match the local terrain normal.
- **Pebbles & Seashells**: `THREE.InstancedMesh` scattering smooth dark/light pebbles near the wrack line and delicate curved shells (`scallop`, `conch`, `spiral` silhouettes) catching sunlit specular glints along the damp sand.
- **Dune Grass Tufts**: `THREE.InstancedMesh` of curved multi-blade grass fans clustered on dunes and behind the berm, swaying continuously in a vertex-shader wind ripple.
- **Coastal Palm Trees**: Procedurally bent ringed trunks and arched frond canopies (varied height/lean/rotation), placed along the inland dunes/flanking ridges to frame the shoreline vista without blocking the central ocean view.
- **Distant Seabirds**: Small flock (`2–5`) of minimalist gliding gulls with gentle wing-flap cycles cruising slowly high across the distant sky for natural coastal scale.

---

### 9. Fixed Eye-Level Shoreline Camera

#### [NEW] src/scene/camera.ts
- Composes a serene, natural standing viewpoint (`1.65` m eye height above local terrain) near the edge of the wet sand, angled gracefully outward over the incoming waves and open ocean horizon (never spinning around or drifting away from the beach).
- Slight per-seed framing variation (gentle lateral offset along the cove curve, subtle yaw toward a flanking headland/dune edge) so every visit feels like standing at a new natural vantage point looking out to sea.
- Zero pointer/keyboard/wheel controls — strictly non-game viewing.
- Subtle **breathing drift** (tiny vertical breath + micro lateral sway) that respects `prefers-reduced-motion` (disabled completely when reduced motion is requested).
- Updates camera projection cleanly on viewport resize (keeping the horizon nicely composed across both desktop widescreen and mobile portrait screens via responsive vertical FOV adaptation).

> [!TIP]
> Because the viewer always faces the ocean (`-Z`), terrain mesh density, wave geometry, shadow frustum coverage, and foreground prop scattering (driftwood, shells, pebbles, flanking rocks/palms) are concentrated directly within the forward coastal view — delivering higher photorealism per pixel and smoother 60 FPS performance without wasting budget behind the camera.

---

### 10. Synthesized Ocean Surf & Breeze Audio

#### [NEW] src/audio/oceanAudio.ts
Pure Web Audio API procedural soundscape (zero external audio files):
- Looping stereo-decorrelated brown/pink noise buffers generated once on user unlock.
- **Surf swell channel**: Low-pass filtered rumble + band-pass frothy crest hiss whose gain and cutoff frequency track the live `WaveAudioFrame` (swell approach → breaking roar → receding foamy fizz).
- **Coastal breeze channel**: Soft high-pass/band-pass air bed drifting slowly with randomized gusts.
- Gracefully handles suspended autoplay contexts, starts strictly `muted`, smoothly ramps gains (`setTargetAtTime`) to prevent pops/clicks on toggle, and reports `'unsupported'` if Web Audio is unavailable.

---

### 11. Minimalist UI, Renderer & App Bootstrap

#### [NEW] src/scene/renderer.ts
- Initializes `THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })` with ACES Filmic tone mapping, sRGB output, `PCFSoftShadowMap`, pixel ratio capped at `2`.
- Handles WebGL unavailable detection cleanly.
- Manages `ResizeObserver` and clean `dispose()`.

#### [NEW] src/ui/overlay.ts & src/styles.css
- Floating glassmorphic icon button in the corner toggling ocean audio (`aria-label`, `aria-pressed`, keyboard accessible, crisp SVG speaker icons).
- Accessible fallback banner if WebGL is unsupported.
- Clean responsive CSS using `100dvw` / `100dvh`, safe-area insets for mobile screens, and `prefers-reduced-motion` support.

#### [NEW] src/main.ts
- Orchestrates seed creation (logging seed cleanly via `console.info`), `BeachConfig` generation, renderer/sky/terrain/ocean/props/camera/audio/overlay initialization, clamped-`dt` `requestAnimationFrame` loop, `visibilitychange` handling, and cleanup on `beforeunload`.

---

### 12. Cloudflare Deployment (`beach.jasonsuttles.dev`)

Configure static hosting on Cloudflare Workers with Static Assets (zero runtime server cost, global edge CDN, automatic TLS for the custom subdomain):

#### [NEW] wrangler.jsonc
```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "generated-beach",
  "compatibility_date": "2026-12-29",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  },
  "routes": [
    {
      "pattern": "beach.jasonsuttles.dev",
      "custom_domain": true
    }
  ]
}
```
- Uses root base path (`/`) in Vite, ideal for the `beach.jasonsuttles.dev` subdomain.
- `index.html` includes clean `<meta>` tags (description, theme color, Open Graph URL `https://beach.jasonsuttles.dev`) and an inline SVG wave favicon so there are zero missing asset requests.

#### [NEW] public/_headers
- Cache Vite's content-hashed `/assets/*` bundles with `Cache-Control: public, max-age=31536000, immutable`.
- Serve `/index.html` with `Cache-Control: public, max-age=0, must-revalidate` so updates propagate immediately.
- Add baseline security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`).

---

### 13. Feature Documentation (Per User Rule #2)

During implementation, create concise documentation files inside `docs/features/`:
- `docs/features/procedural-generation.md`
- `docs/features/ocean-waves-and-swash.md`
- `docs/features/terrain-and-props.md`
- `docs/features/sky-and-lighting.md`
- `docs/features/camera-framing.md`
- `docs/features/ocean-audio.md`
- `docs/features/cloudflare-deployment.md`

---

## Verification Plan

### Automated Tests

Run after implementation:
```bash
npm test
npm run typecheck
npm run build
```

Unit tests in `tests/` (Vitest):
- `tests/rng.test.ts`: Same seed yields identical sequences; distinct seeds diverge; `range()` and `int()` stay strictly within bounds.
- `tests/terrainHeight.test.ts`: Offshore seabed slopes below sea level; inland dunes rise above sea level; `sampleTerrainNormal` returns unit-length upward normals; shoreline curve stays continuous with no `NaN`/`Infinity`.
- `tests/beachConfig.test.ts`: Sampling 100+ random seeds always yields valid `SkyMood`, `BeachBiome`, `WaveRegime`, finite positive wave periods/amplitudes, normalized sun vector above the horizon, and sensible prop counts.

### Deployment Validation

```bash
npx wrangler deploy --dry-run
```
Confirms `wrangler.jsonc`, static asset bundling (`./dist`), headers, and route configuration validate cleanly before authenticating and deploying live to `beach.jasonsuttles.dev`.

### Visual & Manual Verification

1. Start dev server (`npm run dev`) and inspect in the browser (using the built-in browser verification or manual check):
   - Confirm full-viewport crisp 3D beach renders cleanly with zero console errors or WebGL shader warnings.
   - Verify waves visibly roll toward shore, shoal, crest with translucent aqua light and white breaker foam, surge up the wet sand, and recede leaving glossy wet-sand reflections.
   - Reload the page 3–4 times to confirm each visit produces a distinctly different beach (varying sky mood/sun position, cove shape, sand/water tint, wave height, rocks, driftwood, palms/grass).
   - Verify the fixed ocean-facing framing keeps the horizon well-balanced across both widescreen desktop and narrow mobile viewports, with subtle breathing drift (and static when `prefers-reduced-motion` is active).
   - Verify the floating audio button toggles synthesized ocean surf & breeze cleanly with no clicks/pops and tracks the visual waves coming in.
   - Capture verification screenshots for the walkthrough artifact.
