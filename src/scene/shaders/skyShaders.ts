export const SKY_MATH_GLSL = /* glsl */`
// Value noise for sky & micro-ripple detail.
float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Worley-ish cellular distance for foam bubble structure.
float worleyNoise(vec2 p) {
  vec2 i = floor(p);
  float minDist = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 cell = i + neighbor;
      vec2 point = cell + vec2(
        fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453),
        fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453)
      );
      float d = length(p - point);
      minDist = min(minDist, d);
    }
  }
  return minDist;
}

// FBM cloud noise.
float cloudFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * skyNoise(p);
    p *= 2.1;
    a *= 0.5;
  }
  return v;
}

vec3 evaluateSky(
  vec3 dir,
  vec3 sunDir,
  vec3 zenithColor,
  vec3 horizonColor,
  vec3 sunColor,
  vec3 cloudLitColor,
  vec3 cloudShadowColor,
  float cloudCoverage,
  float turbidity,
  float mieStrength,
  float sunDiscGlow,
  vec2 windDir,
  float time,
  bool isSkyMesh
) {
  vec3 d = normalize(dir);
  // The horizon glow stays low, so the colour overhead shows in the frame.
  float horizonBlend = pow(clamp(1.0 - abs(d.y), 0.0, 1.0), 4.0);
  vec3 sky = mix(zenithColor, horizonColor, horizonBlend);

  // Mie forward scattering aureole.
  float sunDot = max(0.0, dot(d, sunDir));
  float mie = mieStrength * pow(sunDot, 12.0) * (0.5 + 0.5 * sunDot);
  sky += sunColor * mie * 0.6;

  // Solar disc with soft limb.
  float discAngle = acos(clamp(sunDot, -1.0, 1.0));
  // A core bright enough to read as the sun, inside a tight halo and a wide one.
  float disc = smoothstep(0.024, 0.016, discAngle) * sunDiscGlow * 5.0;
  float glow = (pow(sunDot, 600.0) * 0.9 + pow(sunDot, 32.0) * 0.35) * sunDiscGlow;
  sky += sunColor * (disc + glow);

  // Spherical coordinates keep cloud features at a useful scale across the dome.
  vec2 cloudUv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
  cloudUv *= vec2(1.8, 7.0);
  cloudUv += vec2(
    windDir.x * 2.2 + windDir.y * 0.9,
    windDir.y * 1.7 - windDir.x * 0.6
  );
  cloudUv += windDir * time * 0.012;

  float broadCloud = cloudFbm(cloudUv);
  float cloudThreshold = 0.68 - cloudCoverage * 0.42;
  float cloudMask = 0.0;
  // The detail moves the shape by less than 0.08, so clear sky needs no second pass.
  if (broadCloud + 0.08 > cloudThreshold) {
    float cloudDetail = cloudFbm(cloudUv * 3.1 + vec2(13.7, -8.2));
    float cloudShape = broadCloud + (cloudDetail - 0.5) * 0.16;
    cloudMask = smoothstep(cloudThreshold, cloudThreshold + 0.19, cloudShape)
              * smoothstep(-0.025, 0.16, d.y);
  }
  float sunOnCloud = max(0.0, dot(normalize(d + sunDir * 0.4), sunDir));
  vec3 cloudColor = mix(cloudShadowColor, cloudLitColor, 0.4 + 0.6 * sunOnCloud);
  sky = mix(sky, cloudColor, cloudMask * 0.92);

  // Anti-banding dither.
  float dither = (skyNoise(d.xz * 180.0 + time * 2.3) - 0.5) * 0.004;
  sky += dither;

  return max(vec3(0.0), sky);
}
`;

export const SKY_VERTEX_SHADER = /* glsl */`
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  // Pinned to the far plane, so the sky is only shaded where nothing else was drawn.
  gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
}
`;

export const SKY_FRAGMENT_SHADER = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform vec3 uCloudLitColor;
uniform vec3 uCloudShadowColor;
uniform float uCloudCoverage;
uniform float uTurbidity;
uniform float uMieStrength;
uniform float uSunDiscGlow;
uniform vec2 uWindDir;
uniform float uTime;
varying vec3 vWorldDir;

${SKY_MATH_GLSL}

void main() {
  vec3 color = evaluateSky(
    vWorldDir, uSunDir,
    uZenithColor, uHorizonColor, uSunColor,
    uCloudLitColor, uCloudShadowColor,
    uCloudCoverage, uTurbidity, uMieStrength, uSunDiscGlow,
    uWindDir, uTime, true
  );
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
