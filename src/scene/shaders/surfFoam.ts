// Foam and wet sand. Needs SKY_MATH_GLSL (skyNoise), SHARED_TERRAIN_GLSL and SURF_MOTION_GLSL before it.
export const SURF_FOAM_GLSL = /* glsl */ `
float foamPatches(vec2 p, float threshold) {
  float n = skyNoise(p) * 0.6 + skyNoise(p * 2.7 + 7.3) * 0.4;
  return smoothstep(threshold, threshold + 0.08, n);
}

// The white water of a broken wave on its way in.
float boreFoam(vec2 p, float time, vec4 wave0, float omega0, float breakAt) {
  float offshore = sampleShorelineZ(p.x) - p.y + (skyNoise(p * 0.9) - 0.5) * 1.6;
  float zone = boreZone(offshore, breakAt);
  if (zone <= 0.0) return 0.0;
  float q = boreAge(p.x, offshore, time, wave0, omega0);
  float seconds = q * 6.28318530718 / omega0;
  float front = max(exp(-seconds / 1.3), smoothstep(0.95, 1.0, q));
  // The bubbles drift in with the water, so holes open without streaking.
  float holes = foamPatches(vec2(p.x * 2.3, (offshore + time * 1.4) * 2.3), mix(0.3, 0.68, min(q * 1.8, 1.0)));
  float grain = 0.72 + 0.28 * skyNoise(p * 11.0 + time);
  return zone * front * grain * mix(holes, 1.0, smoothstep(0.75, 1.0, front));
}

// x: foam, y: wet sand, z: the glossy film that is left just after the water goes.
vec3 swashSurface(vec2 p, float time, float maxRunup, vec4 wave0, float omega0) {
  float inland = p.y - sampleShorelineZ(p.x);
  if (inland > maxRunup * 1.6 + 1.0) return vec3(0.0);
  float a = swashArrival(p.x, time, wave0, omega0);
  float edge = swashRunupOffset(p.x, time, maxRunup, wave0, omega0);
  float reach = max(swashReach(p.x, maxRunup), 0.1);
  float period = 6.28318530718 / omega0;
  float ragged = (skyNoise(p * 1.6) - 0.5) * 0.4 + (skyNoise(p * 6.0) - 0.5) * 0.16;
  float depthBehind = edge - inland + ragged; // positive under water
  float draining = clamp((a - SWASH_UPRUSH) / SWASH_BACKWASH, 0.0, 1.0);

  // Thick bubbly front on the way up, a thin thread on the way down.
  float lipWidth = mix(0.7, 0.28, draining);
  float lip = smoothstep(-0.04, 0.05, depthBehind)
            * (1.0 - smoothstep(lipWidth * 0.25, lipWidth, depthBehind))
            * mix(1.0, 0.3, draining);

  // Bubbles riding behind the front. Holes open in them as the water drains.
  float behind = smoothstep(0.1, 0.35, depthBehind) * (1.0 - smoothstep(1.2, 3.0, depthBehind));
  float open = mix(0.5, 0.7, draining) + 0.08 * clamp(depthBehind / 2.0, 0.0, 1.0);
  float riding = foamPatches(vec2(p.x * 2.6, (inland - edge) * 2.2), open) * behind;

  // Seconds since the backwash uncovered this point.
  float height = clamp(inland / reach, 0.0, 1.0);
  float uncovered = SWASH_UPRUSH + SWASH_BACKWASH * sqrt(1.0 - height);
  float age = fract(a - uncovered) * period;

  float covered = smoothstep(-0.06, 0.06, depthBehind);
  float reached = 1.0 - smoothstep(-0.1, 0.15, inland - reach + ragged * 0.4);

  // Foam left behind stays where it landed and pops over a few seconds.
  float stranded = foamPatches(p * 6.5, mix(0.56, 0.78, min(age / 4.0, 1.0)))
                 * exp(-age / 2.5) * reached * (1.0 - covered);
  float topAge = fract(a - SWASH_UPRUSH) * period;
  float mark = (1.0 - smoothstep(0.03, 0.14, abs(inland - reach + ragged * 0.4)))
             * exp(-topAge / 4.0) * (1.0 - covered) * foamPatches(p * 4.0, 0.34);

  float grain = 0.78 + 0.22 * skyNoise(p * 11.0);
  float foam = clamp(max(max(lip, riding * 0.8), max(stranded * 0.65, mark * 0.6)) * grain, 0.0, 1.0);
  float wet = mix(reached * exp(-age / 8.0), 1.0, covered);
  float gloss = mix(reached * exp(-age / 1.1), 1.0, covered);
  return vec3(foam, wet, gloss);
}
`;
