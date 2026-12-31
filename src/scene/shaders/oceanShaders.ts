import { SURF_MOTION_GLSL } from "../../procedural/surf";
import { SHARED_TERRAIN_GLSL } from "../../procedural/terrainHeight";
import { SKY_MATH_GLSL } from "./skyShaders";
import { SURF_FOAM_GLSL } from "./surfFoam";

export const OCEAN_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSwashRunup;
uniform float uGravity;
uniform float uBreakerGamma;
uniform float uBreakAt;

// 6 Gerstner waves: xy = dir, z = amplitude A0, w = wavelength L0
uniform vec4 uWavesA[6];
// x = steepness Q, y = omega (angular freq), z = phase0
uniform vec3 uWavesB[6];

varying vec3 vWorldPos;
varying vec3 vWaveNormal;
varying float vDepth;
varying float vFoamBack;   // foam on back-face of crest (not peak!)
varying float vBreaking;   // breaker dissipation zone
varying float vShoreDist;
varying float vRunupOffset;
varying float vWaveFold;   // Jacobian fold — extra foam where surface folds

${SHARED_TERRAIN_GLSL}
${SURF_MOTION_GLSL}

const float TWO_PI = 6.28318530718;

float solveShallowWavelength(float L0, float depth) {
  float h = max(depth, 0.04);
  float L = max(0.35, L0 * sqrt(tanh(TWO_PI * h / max(L0, 0.1))));
  for (int i = 0; i < 3; i++) {
    float kh = min(12.0, TWO_PI * h / max(L, 0.2));
    L = max(0.35, L0 * tanh(kh));
  }
  return L;
}

float shoalingCoeff(float L0, float L, float h) {
  float k0 = TWO_PI / max(L0, 0.1);
  float k  = TWO_PI / max(L, 0.1);
  float kh2 = min(12.0, 2.0 * k * max(h, 0.05));
  float c0  = sqrt(uGravity / k0);
  float cg0 = 0.5 * c0;
  float c   = c0 * (L / max(L0, 0.1));
  float n   = 0.5 * (1.0 + kh2 / max(sinh(kh2), 0.001));
  float cg  = max(0.18, c * n);
  return clamp(sqrt(cg0 / cg), 0.92, 1.52);
}

void main() {
  vec4 baseWorld = modelMatrix * vec4(position, 1.0);
  float x0 = baseWorld.x;
  float z0 = baseWorld.z;

  float terrainH  = sampleTerrainHeight(x0, z0);
  float shoreZ    = sampleShorelineZ(x0);
  float stillDepth = max(0.0, -terrainH);
  float shoreDist  = z0 - shoreZ;
  float farAtten   = smoothstep(-630.0, -420.0, z0);

  vec3 displaced  = vec3(x0, 0.0, z0);
  vec3 tangent    = vec3(1.0, 0.0, 0.0);
  vec3 bitangent  = vec3(0.0, 0.0, 1.0);

  float totalFold   = 0.0;
  float breakPeak   = 0.0;
  // Phase measured from crest peak — negative = back of crest, positive = front face.
  float crestPhase0 = 0.0;

  for (int i = 0; i < 6; i++) {
    vec2  dir0 = normalize(uWavesA[i].xy);
    float A0   = uWavesA[i].z;
    float L0   = uWavesA[i].w;
    float k0   = TWO_PI / L0;
    float Q    = uWavesB[i].x;
    float omega = uWavesB[i].y;
    float ph0  = uWavesB[i].z;
    float groupPhase = k0 * 0.2 * dot(dir0, vec2(x0, z0))
                     - omega * 0.1 * uTime + ph0 * 0.5;
    float groupEnvelope = 1.0 + 0.12 * sin(groupPhase)
                        + 0.05 * sin(groupPhase * 0.67 + 1.4);

    float L  = solveShallowWavelength(L0, max(stillDepth, 0.08));
    float cR = clamp(L / L0, 0.28, 1.0);

    // Crests are measured from the shoreline, so they bend to it and always travel in.
    vec2  dir  = dir0;

    float ks       = (stillDepth > 0.02) ? shoalingCoeff(L0, L, stillDepth) : 1.0;
    float shoaledA = A0 * ks * farAtten * groupEnvelope;

    // McCowan breaking criterion (H/h >= gamma).
    float totalH   = 2.0 * shoaledA;
    float safeD    = max(stillDepth, 0.03);
    float bIdx     = totalH / safeD;
    float bOnset   = smoothstep(uBreakerGamma * 0.62, uBreakerGamma * 1.18, bIdx);
    float satA     = 0.5 * uBreakerGamma * safeD;
    float amp      = mix(shoaledA, min(shoaledA, satA), bOnset * 0.85);
    amp *= smoothstep(-0.18, 0.45, stillDepth);

    float offshore = shoreZ - z0;
    float kEff = k0 * (1.0 + SHOAL_BUNCHING * exp(-max(offshore, 0.0) / SHOAL_REACH));
    float phase = wavePhase(dir, k0, ph0, omega, x0, offshore, uTime);

    // A big wave comes in faster and stands taller, not only once it breaks.
    float crest = 0.0;
    float stretch = 1.0; // how that faster approach spreads the wave out to sea
    float foamOnset = bOnset;
    if (i == 0) {
      float shore = (0.25 * TWO_PI - wavePhase(dir, k0, ph0, omega, x0, 0.0, uTime)) / TWO_PI;
      float wavelengthsOut = (0.25 * TWO_PI - phase) / TWO_PI - shore;
      float count = crestCount(shore, wavelengthsOut); // whole at each crest
      float big = bignessAt(count);
      phase = (0.25 - count) * TWO_PI;
      stretch -= (1.0 - 1.0 / uBigSets.w) * big * exp(-max(wavelengthsOut, 0.0));
      // The extra height builds as it shoals; a sharp crest far out breaks up into teeth.
      crest = uBigSets.z * big * (1.0 - smoothstep(uBreakAt * 0.7, uBreakAt * 1.3, offshore));
      foamOnset = smoothstep(uBreakerGamma * 0.62, uBreakerGamma * 1.18, bIdx * (1.0 + crest));
    }

    float sinP = sin(phase);
    float cosP = cos(phase);

    // Track the primary wave phase relative to crest (sinP == 1 at crest peak).
    // Foam should live at the BACK of the crest: just past the peak, sinP slightly declining.
    if (i == 0) crestPhase0 = sinP;

    float steepBoost = 1.0 + 0.5 * bOnset;
    float qEff = min(0.9, Q * steepBoost) / max(0.001, kEff * max(amp, 0.001) * 4.5);

    float hOff = qEff * amp * cosP;
    displaced.x += dir.x * hOff;
    displaced.z += dir.y * hOff;
    displaced.y += amp * sinP * (1.0 + crest * max(sinP, 0.0));
    float steepness = amp * (1.0 + 2.0 * crest * max(sinP, 0.0)); // slope of that shape

    // Jacobian fold accumulation — high fold = crest crumbling.
    float fold = qEff * kEff * amp * sinP;
    totalFold += fold;

    if (i < 2) {
      breakPeak = max(breakPeak, foamOnset * smoothstep(0.3, 0.9, sinP) * (i == 0 ? 1.0 : 0.6));
    }

    tangent    += vec3(-dir.x * dir.x * qEff * kEff * amp * sinP, dir.x * kEff * steepness * cosP, -dir.x * dir.y * qEff * kEff * amp * sinP);
    bitangent  += vec3(-dir.x * dir.y * qEff * kEff * amp * sinP, dir.y * kEff * stretch * steepness * cosP, -dir.y * dir.y * qEff * kEff * amp * sinP);
  }

  // The broken wave: a step of white water running from the break point to the sand.
  vec4 wave0 = vec4(uWavesA[0].xy, TWO_PI / uWavesA[0].w, uWavesB[0].z);
  float omega0 = uWavesB[0].y;
  float boreAmp = uWavesA[0].z * 0.9;
  float offshore0 = shoreZ - z0;
  float rise = bore(x0, offshore0, uTime, wave0, omega0, uBreakAt).x
             * boreAmp * mix(0.5, 1.0, smoothstep(0.0, uBreakAt * 0.5, offshore0));
  float riseSlope = (bore(x0, offshore0 - 0.2, uTime, wave0, omega0, uBreakAt).x
                   - bore(x0, offshore0 + 0.2, uTime, wave0, omega0, uBreakAt).x) * boreAmp / 0.4;
  displaced.y += rise;
  bitangent.y += riseSlope;

  // Run-up starts as the primary crest reaches the shoreline.
  float runupOffset = swashRunupOffset(x0, uTime, uSwashRunup, wave0, omega0);
  float runupZ  = shoreZ + runupOffset;
  float behindEdge = runupZ - z0;
  float heightOk   = 1.0 - smoothstep(0.28, 0.78, terrainH);
  float inSwash    = smoothstep(-0.25, 0.35, behindEdge) * smoothstep(-8.0, -0.4, shoreDist) * heightOk;
  float swashThick = smoothstep(0.0, 1.8, behindEdge) * 0.044 * clamp(uSwashRunup / 4.0, 0.65, 1.25);

  float localTerrain = sampleTerrainHeight(displaced.x, displaced.z);
  float waterY = displaced.y;

  if (inSwash > 0.001) {
    float swashSurf = localTerrain + swashThick + 0.011 * smoothstep(0.0, 0.35, behindEdge);
    float bl = smoothstep(-2.2, 0.7, shoreDist) * inSwash;
    waterY = max(waterY, mix(waterY, swashSurf, bl));
  }

  float depth = waterY - localTerrain;
  // On the beach, hold the sheet just above the sand for a few metres past the water's edge.
  // The mesh is far coarser than that edge, so the pixels cut it, not the vertices.
  if (depth < 0.015 && behindEdge > -3.0 && shoreDist > 0.0 && heightOk > 0.1) {
    waterY = localTerrain + 0.015; // the drawn sand sits a few mm proud in places
    depth  = 0.015;
  }
  displaced.y = waterY;

  vec3 normal = normalize(cross(bitangent, tangent));
  if (normal.y < 0.0) normal = -normal;

  // Foam on the BACK of the crest (sinP just past peak, still high but declining).
  // crestPhase0 ranges -1..1; foam zone = 0.4..0.9 (back face, not front face or trough).
  float backFaceFoam = smoothstep(0.35, 0.85, crestPhase0) * (1.0 - smoothstep(0.85, 1.0, crestPhase0));
  float foldFoam     = max(0.0, totalFold - 0.15) * 1.8;

  vWorldPos    = displaced;
  vWaveNormal  = normal;
  vDepth       = max(0.0, depth);
  vFoamBack    = clamp(backFaceFoam * breakPeak + foldFoam, 0.0, 1.5);
  vBreaking    = clamp(breakPeak, 0.0, 1.0);
  vShoreDist   = shoreDist;
  vRunupOffset = behindEdge;
  vWaveFold    = clamp(totalFold, 0.0, 1.0);

  gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
}
`;

export const OCEAN_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3  uSunDir;
uniform vec3  uZenithColor;
uniform vec3  uHorizonColor;
uniform vec3  uSunColor;
uniform vec3  uCloudLitColor;
uniform vec3  uCloudShadowColor;
uniform vec3  uHazeColor;
uniform float uCloudCoverage;
uniform float uTurbidity;
uniform float uMieStrength;
uniform float uSunDiscGlow;
uniform float uFogDensity;
uniform vec2  uWindDir;
uniform float uFoamIntensity;
uniform vec2 uWaveDirection;

// Per-channel Beer-Lambert absorption — red absorbed fastest, giving teal shallows.
uniform vec3  uAbsorb;
uniform vec3  uScatter;
uniform vec3  uDeepColor;
uniform vec3  uSssColor;
uniform vec3  uSandTint;

uniform sampler2D uFoamTex;

varying vec3  vWorldPos;
varying vec3  vWaveNormal;
varying float vDepth;
varying float vFoamBack;
varying float vBreaking;
varying float vShoreDist;
varying float vRunupOffset;
varying float vWaveFold;

uniform float uSwashRunup;
uniform float uBreakAt;
uniform vec4 uWavesA[6];
uniform vec3 uWavesB[6];

${SKY_MATH_GLSL}
${SHARED_TERRAIN_GLSL}
${SURF_MOTION_GLSL}
${SURF_FOAM_GLSL}

// Multi-octave micro-ripple normal for close-up surface detail.
vec3 microRippleNormal(vec2 p, float t, float strength) {
  float eps = 0.06;
  vec2 drift1 = vec2(t * 0.09, t * 0.14);
  vec2 drift2 = vec2(-t * 0.07, t * 0.11);
  float h0 = skyNoise(p * 1.1 + drift1) * 0.5
           + skyNoise(p * 2.6 + drift2) * 0.3
           + skyNoise(p * 5.8 - drift1 * 0.5) * 0.2;
  float hx = skyNoise((p + vec2(eps, 0.0)) * 1.1 + drift1) * 0.5
           + skyNoise((p + vec2(eps, 0.0)) * 2.6 + drift2) * 0.3
           + skyNoise((p + vec2(eps, 0.0)) * 5.8 - drift1 * 0.5) * 0.2;
  float hy = skyNoise((p + vec2(0.0, eps)) * 1.1 + drift1) * 0.5
           + skyNoise((p + vec2(0.0, eps)) * 2.6 + drift2) * 0.3
           + skyNoise((p + vec2(0.0, eps)) * 5.8 - drift1 * 0.5) * 0.2;
  return normalize(vec3((h0 - hx) * strength, 1.0, (h0 - hy) * strength));
}

// Cellular bubble pattern for foam — Worley-based, breaks into distinct rafts.
float bubblePattern(vec2 p) {
  float w1 = worleyNoise(p * 4.2);
  float w2 = worleyNoise(p * 8.8);
  float w3 = worleyNoise(p * 18.0);
  // Invert: cell centres give 0, edges give ~1 → rafts of bubbles at edges.
  float cell = (1.0 - w1 * 0.6) * (1.0 - w2 * 0.3) * (1.0 - w3 * 0.1);
  return clamp(cell, 0.0, 1.0);
}

void main() {
  vec3  toCam  = cameraPosition - vWorldPos;
  float dist   = length(toCam);
  vec3  viewDir = toCam / max(dist, 1e-4);
  vec3  sunDir  = normalize(uSunDir);

  float edgeAlpha = smoothstep(0.002, 0.048, vDepth);
  if (vRunupOffset < -2.0 && vShoreDist > 0.25) discard;
  if (edgeAlpha < 0.01) discard;

  // Surface normal — macro wave + micro ripples, fading with distance.
  float detailFade = 1.0 - smoothstep(18.0, 160.0, dist);
  float rippleStr  = mix(0.4, 2.0, detailFade) * (0.5 + 0.5 * smoothstep(0.0, 0.4, vDepth));
  vec3  microN     = microRippleNormal(vWorldPos.xz * 0.38, uTime, rippleStr);
  vec3  N = normalize(vec3(
    vWaveNormal.x + microN.x * 0.72,
    max(0.14, vWaveNormal.y),
    vWaveNormal.z + microN.z * 0.72
  ));

  float NdotV  = max(dot(N, viewDir), 0.0);
  float NdotL  = max(dot(N, sunDir), 0.0);

  // Schlick Fresnel — F0 = 0.02 for water, but reduce reflection strength overall
  float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
  // Clamp reflection mix much lower — real water shows more transmission than reflection at most angles
  float reflMix = clamp(fresnel * 0.4 + 0.01, 0.01, 0.65);

  // Sky reflection (evaluates same sky shader along reflected ray).
  vec3 reflDir = reflect(-viewDir, N);
  reflDir.y = max(reflDir.y, 0.01);
  vec3 skyRefl = evaluateSky(reflDir, sunDir,
    uZenithColor, uHorizonColor, uSunColor,
    uCloudLitColor, uCloudShadowColor,
    uCloudCoverage, uTurbidity, uMieStrength, uSunDiscGlow,
    uWindDir, uTime, false);

  // Sun specular — tight glint + broad softness.
  vec3  halfV    = normalize(sunDir + viewDir);
  float specHard = pow(max(dot(N, halfV), 0.0), 580.0) * 5.0;
  float specSoft = pow(max(dot(N, halfV), 0.0), 90.0) * 0.22;
  vec3  sunGlint = uSunColor * (specHard + specSoft) * (0.3 + 0.7 * detailFade);

  // Beer-Lambert volumetric absorption with SEPARATE RGB rates.
  // Red absorbed at 1.6, green at 0.65, blue at 0.42 → teal/emerald shallows.
  float viewDepth = vDepth / max(0.28, NdotV);
  vec3  trans     = exp(-uAbsorb * viewDepth);
  // Scatter contribution - brightens shallow water with the biome tint
  vec3  body = mix(uScatter, uDeepColor, smoothstep(0.8, 4.0, vDepth));
  vec3  scattered = body * (1.0 - exp(-viewDepth * 0.8));

  // Animated caustics on the seabed.
  float cA = skyNoise(vWorldPos.xz * 3.5 + vec2(uTime * 0.18, -uTime * 0.14));
  float cB = skyNoise(vWorldPos.xz * 5.1 - vec2(uTime * 0.12, uTime * 0.19));
  float caustics = pow(1.0 - abs(cA - cB), 5.5) * exp(-vDepth * 1.6) * max(sunDir.y, 0.1);

  // Seabed colour: sand visible through shallow water, absorbed to deep blue.
  vec3 sandSeen = uSandTint * (0.65 + 0.42 * caustics);
  // Transmitted colour blends sand→scatter→deep absorption as depth increases.
  vec3 transmitted = mix(sandSeen, scattered, smoothstep(0.05, 1.5, vDepth));
  transmitted = transmitted * trans + scattered * 0.4;
  transmitted *= mix(0.60, 1.15, NdotL * 0.65 + 0.35);

  // SSS — translucent aqua glow on backlit thin crests.
  float backLight = pow(clamp(dot(viewDir, -sunDir + N * 0.35), 0.0, 1.0), 3.2);
  float crestGlow = smoothstep(0.02, 0.3, vWorldPos.y) * (1.0 - smoothstep(0.25, 3.5, vDepth));
  float sss       = (backLight * 0.65 + 0.18 * max(sunDir.y, 0.0)) * crestGlow
                  * (1.0 - smoothstep(40.0, 140.0, dist));
  transmitted    += uSssColor * sss * 0.55;

  vec3 color = mix(transmitted, skyRefl, reflMix);
  // Thin water over sand can't throw the full glint.
  color += sunGlint * (0.35 + 0.25 * fresnel) * smoothstep(0.03, 0.6, vDepth);

  // ── FOAM ──────────────────────────────────────────────────────────────────
  // Foam sits on the BACK of the crest and advects shoreward with the surge.
  // Pattern: Worley cellular bubbles, NOT smooth value-noise blobs.

  // Foam UVs drift shoreward with the wave, anchoring bubbles to the crest.
  float waveAdvect = uTime * 0.018;
  vec2 foamDrift = -normalize(uWaveDirection) * waveAdvect;
  vec2 foamUvA = vWorldPos.xz * 1.2 + foamDrift;
  vec2 foamUvB = vWorldPos.xz * 2.6 + foamDrift * 0.68;
  vec2 foamUvC = vWorldPos.xz * 6.0 + foamDrift * 0.35;

  // Foam texture from sampler (fine detail). Sampled outside the branch so mipmaps stay correct.
  vec3  ftex  = texture2D(uFoamTex, foamUvA * 0.5).rgb;
  vec3  ftex2 = texture2D(uFoamTex, foamUvB * 0.3).rgb;

  // Breaking wave foam — back of crest, Worley bubble structure.
  // Everything here only scales these two down, so below the threshold there is no foam to build.
  float crestFoam = 0.0;
  if (vFoamBack + vWaveFold * 0.5 > 0.22) {
    float bubbles  = bubblePattern(foamUvA);
    float bubbles2 = bubblePattern(foamUvB * vec2(0.9, 1.1));
    float fine     = skyNoise(foamUvC) * 0.5 + skyNoise(foamUvC * 1.8) * 0.5;
    vec2 breakerUv = vWorldPos.xz * vec2(0.12, 0.07)
                   - normalize(uWaveDirection) * uTime * 0.008;
    float breakerField = skyNoise(breakerUv) * 0.65
                       + skyNoise(breakerUv * 2.3 + vec2(9.2, -4.7)) * 0.35;
    float breakerPatch = smoothstep(0.4, 0.72, breakerField);
    float foamDetail = ftex.r * 0.55 + ftex2.g * 0.3 + fine * 0.15;

    // Threshold: foam only where vFoamBack is high (back face) AND bubbles present.
    float crestFoamRaw = vFoamBack * bubbles * (0.6 + 0.4 * foamDetail);
    crestFoamRaw *= mix(0.18, 1.0, breakerPatch);
    // Add extra foam at Jacobian fold (surface crumbling).
    crestFoamRaw += vWaveFold * bubbles2 * 0.5;
    crestFoam = smoothstep(0.22, 0.58, crestFoamRaw) * uFoamIntensity;
  }

  // Surf: the bore coming in, then the front that climbs the sand.
  vec4 wave0 = vec4(uWavesA[0].xy, 6.28318530718 / uWavesA[0].w, uWavesB[0].z);
  float incoming = boreFoam(vWorldPos.xz, uTime, wave0, uWavesB[0].y, uBreakAt);
  vec4 swash = swashSurface(vWorldPos.xz, uTime, uSwashRunup, wave0, uWavesB[0].y);

  // Open-water whitecaps — small, only close to camera.
  float capNoise  = skyNoise(vWorldPos.xz * 0.9 - normalize(uWaveDirection) * uTime * 0.02) * 0.6
                  + skyNoise(vWorldPos.xz * 2.1 + normalize(uWaveDirection) * uTime * 0.014) * 0.4;
  float whitecaps = smoothstep(0.72, 0.94, capNoise) * (1.0 - smoothstep(10.0, 70.0, dist)) * 0.18 * uFoamIntensity;

  float surfFoam = max(incoming, swash.x) * min(uFoamIntensity + 0.25, 1.0);
  float totalFoam = clamp(max(max(crestFoam, surfFoam), whitecaps), 0.0, 1.0);

  // Foam colour: lit by sky + sun, slightly warm on sunlit face.
  float foamSunFace = clamp(0.4 + 0.6 * NdotL, 0.0, 1.0);
  vec3  foamLit     = mix(vec3(0.90, 0.93, 0.96), uCloudLitColor, 0.2);
  vec3  foamShade   = mix(vec3(0.55, 0.62, 0.70), uHorizonColor * 0.7, 0.2);
  vec3  foamColor   = mix(foamShade, foamLit, foamSunFace);
  color = mix(color, foamColor, totalFoam * 0.92);

  // Atmospheric fog.
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.3));
  float horizonFade = smoothstep(300.0, 540.0, dist);
  color = mix(color, uHazeColor, clamp(max(fog, horizonFade), 0.0, 1.0));

  float alpha = clamp(max(edgeAlpha * smoothstep(0.006, 0.14, vDepth + totalFoam * 0.1), totalFoam * 0.94), 0.0, 1.0);
  // Up the beach the water ends where the sand shader says it does.
  alpha *= mix(1.0, swash.w, smoothstep(-0.2, 0.3, vShoreDist));
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
