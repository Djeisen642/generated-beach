// Foam and wet sand. Needs SKY_MATH_GLSL (skyNoise), SHARED_TERRAIN_GLSL and SURF_MOTION_GLSL before it.
export const SURF_FOAM_GLSL = /* glsl */ `
float foamPatches(vec2 p, float threshold) {
  float n = skyNoise(p) * 0.6 + skyNoise(p * 2.7 + 7.3) * 0.4;
  return smoothstep(threshold, threshold + 0.08, n);
}

// The white water of a broken wave on its way in.
float boreFoam(vec2 p, float time, vec4 wave0, float omega0, float breakAt) {
  float offshore = sampleShorelineZ(p.x) - p.y + (skyNoise(p * 0.9 + time * 0.13) - 0.5) * 2.0;
  if (offshore > breakAt * 1.35 || offshore <= -0.5) return 0.0; // no bore out here
  float front = min(bore(p.x, offshore, time, wave0, omega0, breakAt).y, 1.0);
  if (front <= 0.001) return 0.0;
  // The bubbles drift in with the water, so holes open without streaking.
  float holes = foamPatches(vec2(p.x * 2.3, (offshore + time * 0.4) * 2.3), mix(0.68, 0.3, front));
  float grain = 0.72 + 0.28 * skyNoise(p * 11.0 + time);
  return front * grain * mix(holes, 1.0, smoothstep(0.75, 1.0, front));
}

// x: foam, y: wet sand, z: the glossy film that is left just after the water goes, w: under water.
vec4 swashSurface(vec2 p, float time, float maxRunup, vec4 wave0, float omega0) {
  float inland = p.y - sampleShorelineZ(p.x);
  // Past the furthest any wave climbs, the sand is dry.
  if (inland > min(maxRunup * uBigSets.y * 1.4, 10.0) + 0.8) return vec4(0.0);
  // Well offshore every foam edge is metres away, and the sand is simply under water.
  if (inland < -4.0) return vec4(0.0, 1.0, 1.0, 1.0);
  float cycles = shoreCycles(p.x, time, wave0, omega0);
  float current = swashIndex(p.x, cycles);
  float period = 6.28318530718 / omega0;
  float ragged = (skyNoise(p * 1.6) - 0.5) * 0.4 + (skyNoise(p * 6.0) - 0.5) * 0.16;
  float newest = waveOffset(p.x, current, cycles, maxRunup);
  float older = waveOffset(p.x, current - 1.0, cycles, maxRunup);
  float level = inland - ragged; // how far up the beach the water finds this spot
  float covered = smoothstep(-0.06, 0.06, max(newest, older) - level); // under water

  float lip = 0.0;
  float riding = 0.0;
  float left = 0.0;
  float wet = 0.0;
  float gloss = 0.0;
  // The waves on the sand now and the one before them, which may have climbed higher.
  for (int back = 0; back < 3; back++) {
    float index = current - float(back);
    float start = swashStart(p.x, index);
    float duration = (swashStart(p.x, index + 1.0) - start) * SWASH_OVERLAP;
    // The furthest this wave's water gets here, fingers and all.
    float reach = max(swashReach(p.x, index, maxRunup) + swashFingers(p.x, index), 0.1);
    vec2 seed = vec2(waveDraw(index, 11.0), waveDraw(index, 12.0)) * 40.0;

    if (back < 2) {
      float edge = back == 0 ? newest : older;
      float depthBehind = edge - inland + ragged; // positive under this wave
      float draining = clamp(((cycles - start) / duration - SWASH_UPRUSH) / SWASH_BACKWASH, 0.0, 1.0);
      // The draining wave's thread shows only where the new one hasn't run over it.
      float shown = smoothstep(0.0, 0.3, edge) * (back == 0 ? 1.0 : step(newest, older));
      // Thick bubbly front on the way up, a thin thread on the way down.
      float lipWidth = mix(0.45 + 0.35 * waveSize(index), 0.28, draining);
      lip = max(lip, smoothstep(-0.04, 0.05, depthBehind)
          * (1.0 - smoothstep(lipWidth * 0.25, lipWidth, depthBehind))
          * mix(1.0, 0.3, draining) * shown);
      // Bubbles riding behind the front. Holes open in them as the water drains.
      float behind = smoothstep(0.1, 0.35, depthBehind) * (1.0 - smoothstep(1.2, 3.0, depthBehind));
      float open = mix(0.5, 0.7, draining) + 0.08 * clamp(depthBehind / 2.0, 0.0, 1.0)
                 - 0.14 * (waveSize(index) - 1.0);
      if (behind * shown > 0.0) {
        riding = max(riding, foamPatches(vec2(p.x * 2.6, -depthBehind * 2.2) + seed, open) * behind * shown);
      }
    }

    // Wet sand is where the water has been and nowhere past it. It has to take over before the
    // water has left, or slivers of dry sand flash between them, so judge both by the same level.
    float reached = smoothstep(-0.06, 0.06, reach - level); // as covered, at its furthest
    float height = clamp((level + 0.15) / reach, 0.0, 1.0);
    float uncovered = start + duration * (SWASH_UPRUSH + SWASH_BACKWASH * sqrt(1.0 - height));
    float age = (cycles - uncovered) * period;
    float gone = step(0.0, age) * reached;
    float fade = exp(-max(age, 0.0));
    wet = max(wet, gone * pow(fade, 1.0 / 8.0));
    gloss = max(gloss, gone * pow(fade, 1.0 / 1.1));

    // Foam left behind stays where it landed and pops over several seconds.
    float stranded = 0.0;
    if (gone > 0.0) {
      stranded = foamPatches(p * 6.5 + seed, mix(0.54, 0.77, clamp(age / 5.0, 0.0, 1.0)))
               * gone * pow(fade, 1.0 / 3.5);
    }
    float topAge = (cycles - start - duration * SWASH_UPRUSH) * period;
    // The line it leaves lies just inside its furthest edge, so it is born under the front
    // and shows only as the water draws off it, not drawn along bare sand.
    float mark = (1.0 - smoothstep(0.03, 0.14, abs(level - reach + 0.05))) * step(0.0, topAge);
    if (mark > 0.0) mark *= exp(-max(topAge, 0.0) / 4.0) * foamPatches(p * 4.0 + seed, 0.34);
    left = max(left, max(stranded * 0.65, mark * 0.6));
  }

  float grain = 0.78 + 0.22 * skyNoise(p * 11.0);
  // Old foam still shows through the thin water that runs back over it, but not out to sea.
  float lace = left * (1.0 - covered * 0.4) * smoothstep(-1.0, 0.0, level);
  float foam = clamp(max(max(lip, riding * 0.8), lace) * grain, 0.0, 1.0);
  return vec4(foam, max(wet, covered), max(gloss, covered), covered);
}
`;
