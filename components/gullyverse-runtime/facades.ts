import { streetFrontages, streetGrade } from "./street-frontages";

/**
 * Façade weathering in world space (docs/runtime/MATERIAL-PASS-PLAN.md): per-façade definitions that the surface
 * shaders read as constants, so the weathering follows gravity and the building, not a random cloud.
 *
 *  - Rain streaks run down from horizontal features (the slab edge, sills, sign boards): narrow vertical runs, darker
 *    and slightly smoother, fading with distance below their source. Plaster walls of the façade only.
 *  - The road edge: a muddy silt band on the ground along the façade's base, feathered by noise into the road, starting
 *    just past the open drain (built as geometry in zone-dressing.ts). Ground only.
 *
 * Coordinates: the façade's wall line passes through `centre` (x, z) with outward normal `facing` (x, z); s runs along
 * the wall to the viewer's right (r = (f.z, −f.x)), d out from the wall.
 */
export type Facade = {
  name: string;
  centre: [number, number];
  facing: [number, number];
  /** Wall extent along s, and the walking-surface height in front of it. */
  span: [number, number];
  ground: number;
  /** Rain-streak sources: [s0, s1, y] (streaks run down from y). */
  streaks: [number, number, number][];
  /** Silt band on the ground: from d0 (past the drain) feathering out to d1. */
  silt: [number, number];
  /** Standing puddles on the ground: [s, d, half length along s, half width along d]. */
  puddles: [number, number, number, number][];
  /** The façade kit's tile skirting (10 cm grid from s = 0 and from `bottom`), for grout-aware graffiti. */
  dado?: { bottom: number; top: number; door: [number, number]; window: [number, number, number] };
};

export const facades: Facade[] = [
  {
    name: "accommodation",
    centre: [-16.884, -17.546],
    facing: [0.947, 0.3214],
    span: [-3.05, 4.7],
    ground: 7.2,
    // Balcony lip, ground-floor soffit, window sill, three board rims, and the window awning.
    streaks: [[-3.0, 4.6, 11.55], [-3.0, 4.6, 9.98], [1.55, 2.95, 7.97], [-0.76, 0.8, 9.1], [-0.87, 0.87, 8.58],
      [-0.64, 0.74, 8.15], [1.45, 3.05, 9.62], [4.03, 4.8, 8.41], [4.03, 4.8, 7.76]],
    silt: [0.42, 1.0],
    // Doorstep pools, a shallow run along the road side of the gutter, and condensate where the AC hose ends.
    puddles: [[-1.69, 0.91, 1.03, 0.32], [-1.36, 1.24, 0.7, 0.31], [-0.78, 1.43, 0.48, 0.22],
      [0.56, 0.73, 0.82, 0.21], [1.52, 0.84, 0.94, 0.25],
      [3.64, 0.67, 0.78, 0.23], [4.2, 1.07, 0.64, 0.37],
      [-1.19, 3.12, 0.92, 0.31], [-0.5, 3.42, 0.62, 0.21], [0.15, 4.1, 1.09, 0.52],
      [1.1, 4.72, 0.72, 0.43], [2.13, 4.62, 0.55, 0.36], [2.63, 4.93, 0.42, 0.29], [-1.55, 4.84, 0.72, 0.26]],
    dado: { bottom: 7.34, top: 8.24, door: [-2.47, -1.18], window: [1.6, 2.85, 7.95] },
  },
];

// Centers of the lamp lenses in the accommodation wall frame, shared with the wet-road shader.
export const accommodationLights = {
  sign: { s: 0, d: 0.3, y: 9.99, width: 0.73, colour: "#ffdaa3" },
  service: { s: 4.37, d: 0.73, y: 9.65, width: 0.28, colour: "#ffd199" },
} as const;

const f = (v: number) => v.toFixed(4);
function frame(x: { facing: readonly [number, number] }) {
  const [fx, fz] = x.facing, n = Math.hypot(fx, fz), ux = fx / n, uz = fz / n;
  return { ux, uz, rx: uz, rz: -ux };
}

/** GLSL (plaster): `float breezeFacadeStreak(vec3 p, sampler2D sheet)` — 0 … 1 rain-streak amount. */
export function streakCode() {
  const blocks = facades.map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const sources = x.streaks.map(([s0, s1, y]) => `
      if (s > ${f(s0)} && s < ${f(s1)} && p.y < ${f(y)}) {
        float below = ${f(y)} - p.y;
        // Narrow runs (the sheet's damp channel is stretched vertically), longer where the run is heavier.
        float run = texture2D(sheet, vec2(s * 0.61 + ${f(y * 0.37)}, p.y * 0.08)).a;
        float edge = smoothstep(${f(s0)}, ${f(s0 + 0.08)}, s) * (1.0 - smoothstep(${f(s1 - 0.08)}, ${f(s1)}, s));
        st = max(st, smoothstep(0.35, 0.85, run) * exp(-below / (0.25 + 1.6 * run)) * edge);
      }`).join("");
    return `{
    vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
    float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
    if (abs(d) < 0.5 && s > ${f(x.span[0])} && s < ${f(x.span[1])}) {${sources}
    }
  }`;
  }).join("\n  ");
  const street = streetFrontages.filter(x => x.runoff.length).map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const sources = x.runoff.map(([a, b, y]) => `
      if (s > ${f(a)} && s < ${f(b)}) {
        float below = ${f(y)} + slope - p.y;
        if (below > 0.0 && below < 2.55) {
          float run = texture2D(sheet, vec2(s * 0.73 + ${f(y * 0.43)}, p.y * 0.054)).a;
          float rim = smoothstep(${f(a)}, ${f(a + 0.11)}, s) * (1.0 - smoothstep(${f(b - 0.11)}, ${f(b)}, s));
          st = max(st, smoothstep(0.38, 0.79, run) * exp(-below / (0.24 + 1.04 * run)) * rim);
        }
      }`).join("");
    return `{
      vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
      float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
      if (abs(d) < 0.48 && s > ${f(x.span[0])} && s < ${f(x.span[1])}) {
        float slope = ${x.lane ? `clamp(7.2 - (p.z + 14.0) * 0.05, 6.0, 7.2) - ${f(streetGrade(x.centre[1]))}` : "0.0"};
        ${sources}
      }
    }`;
  }).join("\n");
  return `float breezeFacadeStreak(vec3 p, sampler2D sheet) {
  float st = 0.0;
  ${blocks}
  ${street}
  return st;
}`;
}

/** One bounds check per added frontage for packed silt, puddle and damp-asphalt masks. */
export function streetWeatherCode() {
  const bodies = streetFrontages.map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const pools = x.puddles.map(([s, d, a, b]) => `
        r = length((vec2(along, depth) - vec2(${f(s)}, ${f(d)}) + shoreShift) / vec2(${f(a)}, ${f(b)})) + shore;
        wet = max(wet, 1.0 - smoothstep(0.65, 1.01, r));
        saturatedRim = max(saturatedRim, (1.0 - smoothstep(0.63, 1.46 + 0.16 * grit, r)) * (0.48 + 0.52 * grit));`).join("");
    return `{
      vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
      float along = dot(q, vec2(${f(rx)}, ${f(rz)})), depth = dot(q, vec2(${f(ux)}, ${f(uz)}));
      if (along > ${f(x.span[0] - 0.58)} && along < ${f(x.span[1] + 0.58)} && depth > 0.16 && depth < ${f(x.wetReach)}) {
        float fade = smoothstep(${f(x.span[0] - 0.58)}, ${f(x.span[0] + 0.33)}, along) *
          (1.0 - smoothstep(${f(x.span[1] - 0.34)}, ${f(x.span[1] + 0.58)}, along));
        float gutter = ${x.carvesGutter === false ? "0.0" : "smoothstep(0.19, 0.45, depth) * (1.0 - smoothstep(0.68, 1.16, depth + 0.27 * (grit - 0.5)))"};
        float film = smoothstep(0.52, 0.86, depth) * (1.0 - smoothstep(${f(x.wetReach * 0.5)}, ${f(x.wetReach)}, depth));
        // A shared displacement gives adjacent pools one uneven shoreline where they meet.
        vec2 shoreUV = p.xz;
        vec2 shoreShift = vec2(sin(dot(shoreUV, vec2(6.83, -2.51))), sin(dot(shoreUV, vec2(2.46, 7.72)))) * 0.073;
        float shore = (grit - 0.47) * 0.60 + sin(dot(shoreUV, vec2(-10.32, 12.89))) * 0.074;
        float wet = 0.0, saturatedRim = 0.0, r = 0.0;
        ${pools}
        m = max(m, vec3(gutter * mix(0.24, 0.56, grit), wet,
          max(saturatedRim * 0.84, film * mix(0.20, ${x.carvesGutter === false ? "0.37" : "0.76"}, grit))) * fade);
      }
    }`;
  }).join("\n");
  return `vec3 breezeStreetWeather(vec3 p, float grit) {
    vec3 m = vec3(0.0);
    if (abs(p.y - clamp(7.2 - (p.z + 14.0) * 0.05, 6.0, 7.2)) > 0.23) return m;
    ${bodies}
    return m;
  }
  // Two rendered concrete step faces in the locked plaza survey. Preserve their geometry and soften the black seam.
  float breezeStreetRiser(vec3 p, float normalY) {
    if (abs(normalY) > 0.42 || p.y < 7.10 || p.y > 7.285) return 0.0;
    float west = 0.0, east = 0.0;
    if (p.z > -37.05 && p.z < -25.15) west = 1.0 - smoothstep(0.012, 0.046, abs(p.x + 14.7475));
    if (p.z > -22.55 && p.z < -13.95) {
      float profile = 15.202 + 0.32 * (p.z + 19.78);
      east = (1.0 - smoothstep(0.023, 0.071, abs(p.x - profile))) * smoothstep(-22.55, -21.97, p.z);
    }
    return max(west, east);
  }`;
}

/** GLSL (ground): `float breezeSilt(vec3 p, float noise)` — 0 … 1 mud amount along façade bases. */
export function siltCode() {
  const blocks = facades.map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const [d0, d1] = x.silt;
    return `{
    vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
    float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
    float along = smoothstep(${f(x.span[0] - 0.3)}, ${f(x.span[0] + 0.4)}, s) * (1.0 - smoothstep(${f(x.span[1] - 0.4)}, ${f(x.span[1] + 0.3)}, s));
    float reach = ${f(d1)} + 0.72 * (noise - 0.5);
    float gutter = smoothstep(${f(d0 - 0.12)}, ${f(d0 + 0.04)}, d);
    mud = max(mud, along * gutter * (1.0 - smoothstep(reach - 0.34, reach + 0.16, d)));
  }`;
  }).join("\n  ");
  const roadFilm = facades.map(x => {
    const { ux, uz, rx, rz } = frame(x);
    return `{
    vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
    float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
    float runoff = smoothstep(${f(x.span[0] - 1.7)}, ${f(x.span[0] + 0.45)}, s)
      * (1.0 - smoothstep(${f(x.span[1] - 0.25)}, ${f(x.span[1] + 1.5)}, s));
    float road = smoothstep(0.40, 0.79, d) * (1.0 - smoothstep(4.2, 6.6, d));
    film = max(film, runoff * road * mix(0.31, 0.81, smoothstep(0.21, 0.8, noise)));
  }`;
  }).join("\n  ");
  const puddles = facades.map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const water = x.puddles.map(([s0, d0, hs, hd]) => `{
      vec2 e = vec2((s - ${f(s0)}) / ${f(hs)}, (d - ${f(d0)}) / ${f(hd)});
      float r = length(e) + 0.8 * (noise - 0.5);
      float sheen = 0.3 * (1.0 - smoothstep(0.58, 1.5, r));
      wet = max(wet, max(sheen, 1.0 - smoothstep(0.48, 0.99, r)));
    }`).join("\n    ");
    return `{
    vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
    float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
    if (s > ${f(x.span[0] - 2)} && s < ${f(x.span[1] + 2)} && d > 0.0 && d < 6.25) {
    ${water}
    }
  }`;
  }).join("\n  ");
  return `float breezeSilt(vec3 p, float noise) {
  float mud = 0.0;
  ${blocks}
  return mud;
}
float breezeFacadePuddle(vec3 p, float noise) {
  float wet = 0.0;
  ${puddles}
  return wet;
}
float breezeFacadeRoadFilm(vec3 p, float noise) {
  float film = 0.0;
  ${roadFilm}
  return film;
}`;
}

/** GLSL (ground): softened lens reflections in the runoff around the accommodation façade. */
export function roadReflectionCode() {
  const facade = facades[0];
  const { ux, uz, rx, rz } = frame(facade);
  const sources = Object.values(accommodationLights).map(({ s, d, y, width }) =>
    `light += breezeLensReflection(p, ray, vec3(${f(s)}, ${f(y)}, ${f(d)}), ${f(width / 2)}, blur);`).join("\n  ");
  const [contactLightX, contactLightZ] = streetFrontages[0].centre.map((v, i) =>
    v + 0.38 * streetFrontages[0].facing[i]);
  return `vec2 breezeAccommodationPlane(vec2 p) {
  vec2 q = p - vec2(${f(facade.centre[0])}, ${f(facade.centre[1])});
  return vec2(dot(q, vec2(${f(rx)}, ${f(rz)})), dot(q, vec2(${f(ux)}, ${f(uz)})));
}
// Trowelled asphalt repairs beside the drain and across the approach. Thin edges catch packed dirt.
vec2 breezeAsphaltPatch(vec2 q, vec2 center, vec2 halfSize, mat2 axes, float grit) {
  vec2 uv = axes * (q - center);
  vec2 rim = abs(uv) - halfSize;
  float edge = max(rim.x, rim.y) + 0.085 * (grit - 0.5) + 0.021 * sin(uv.x * 21.0 + uv.y * 13.0);
  float fill = 1.0 - smoothstep(-0.095, 0.045, edge);
  float seam = 1.0 - smoothstep(0.01, 0.055, abs(edge + 0.025));
  return vec2(fill, seam);
}
vec2 breezeAccommodationRoadPatches(vec3 p, float grit) {
  vec2 q = breezeAccommodationPlane(p.xz);
  if (abs(p.y - ${f(facade.ground)}) > 0.14 || q.x < -4.7 || q.x > 4.3 || q.y < 0.51 || q.y > 6.1) return vec2(0.0);
  vec2 drain = breezeAsphaltPatch(q, vec2(0.74, 1.05), vec2(1.45, 0.32), mat2(0.99, -0.08, 0.08, 0.99), grit);
  vec2 cover = breezeAsphaltPatch(q, vec2(-1.59, 3.12), vec2(0.71, 0.56), mat2(0.89, -0.46, 0.46, 0.89), grit);
  vec2 crossing = breezeAsphaltPatch(q, vec2(2.18, 3.16), vec2(1.45, 0.43), mat2(0.96, 0.29, -0.29, 0.96), grit);
  return max(max(drain * vec2(0.68, 1.0), cover), crossing * vec2(0.63, 0.71));
}
float breezeAccommodationBounce(vec3 p) {
  if (abs(p.y - ${f(facade.ground)}) > 0.17) return 0.0;
  vec2 q = breezeAccommodationPlane(p.xz);
  float along = smoothstep(-5.9, -2.9, q.x) * (1.0 - smoothstep(4.65, 7.15, q.x));
  float nearLane = mix(1.40, 0.88, smoothstep(-1.8, 2.4, q.x));
  return along * nearLane * smoothstep(0.36, 1.23, q.y) * (1.0 - smoothstep(4.8, 8.7, q.y));
}
float breezeLensReflection(vec3 p, vec3 ray, vec3 lens, float halfWidth, float blur) {
  vec2 q = breezeAccommodationPlane(p.xz + ray.xz * ((lens.y - p.y) / ray.y));
  float s = abs(q.x - lens.x);
  float d = abs(q.y - lens.z);
  return (1.0 - smoothstep(halfWidth * 0.68, halfWidth + blur, s)) *
    (1.0 - smoothstep(0.014, blur * 0.45 + 0.14, d));
}
vec3 breezeRoadReflection(vec3 p, float wetness, float grain) {
  if (wetness < 0.025 || abs(p.y - ${f(facade.ground)}) > 0.13) return vec3(0.0);
  vec3 ray = reflect(normalize(p - cameraPosition), vec3(0.0, 1.0, 0.0));
  if (ray.y <= 0.035) return vec3(0.0);
  float blur = mix(0.93, 0.34, wetness);
  float light = 0.0;
  ${sources}
  return vec3(1.0, 0.65, 0.34) * light * wetness * mix(0.3, 0.95, grain) * 0.115;
}
float breezeStreetLens(vec3 p, vec3 ray, vec3 lens, vec2 halfSize, float reach) {
  if (dot(p.xz - lens.xz, p.xz - lens.xz) > reach * reach) return 0.0;
  vec2 atLens = p.xz + ray.xz * ((lens.y - p.y) / ray.y);
  float edge = length((atLens - lens.xz) / halfSize);
  return 1.0 - smoothstep(0.24, 1.0, edge);
}
float breezeFrontageBounce(vec3 p) {
  if (p.z > -13.0 || abs(p.y - 7.2) > 0.21) return 0.0;
  vec2 contactDelta = p.xz - vec2(${f(contactLightX)}, ${f(contactLightZ)});
  vec2 contactPosition = vec2(dot(contactDelta, vec2(0.33610, 0.94183)), dot(contactDelta, vec2(-0.94183, 0.33610)));
  vec2 counter = (contactPosition - vec2(0.37, 1.94)) / vec2(2.25, 2.72);
  vec2 shutter = (p.xz - vec2(-13.93, -30.87)) / vec2(1.66, 1.01);
  vec2 mural = (p.xz - vec2(12.74, -30.37)) / vec2(1.65, 1.92);
  return 0.31 * exp(-dot(counter, counter)) + 0.19 * exp(-dot(shutter, shutter)) + 0.14 * exp(-dot(mural, mural));
}
vec3 breezeStreetReflection(vec3 p, float wetness, float grit) {
  if (wetness < 0.12 || abs(p.y - 7.2) > 0.22 || p.z > -14.0) return vec3(0.0);
  vec3 ray = reflect(normalize(p - cameraPosition), vec3(0.0, 1.0, 0.0));
  if (ray.y <= 0.035) return vec3(0.0);
  ray.xz += vec2(grit - 0.50, 0.50 - grit) * 0.061;
  float width = mix(0.58, 0.30, wetness);
  float beam = breezeStreetLens(p, ray, vec3(${f(contactLightX)}, 10.01, ${f(contactLightZ)}), vec2(width, 0.75), 6.0);
  beam += breezeStreetLens(p, ray, vec3(-14.265, 9.764, -31.10), vec2(width, 0.9), 6.0);
  beam += breezeStreetLens(p, ray, vec3(14.68, 11.10, -30.21), vec2(width, 0.36), 6.5);
  beam += breezeStreetLens(p, ray, vec3(-15.57, 10.52, -43.30), vec2(width, 0.36), 6.5);
  beam += breezeStreetLens(p, ray, vec3(15.57, 10.52, -43.30), vec2(width, 0.36), 6.5);
  float window = breezeStreetLens(p, ray, vec3(${f(contactLightX)}, 8.75, ${f(contactLightZ)}), vec2(0.91, 0.96), 4.65);
  float bounce = breezeFrontageBounce(p) * (0.09 + 0.33 * pow(clamp(1.0 - ray.y, 0.0, 1.0), 4.0)) + 0.21 * window;
  return vec3(1.0, 0.66, 0.32) * (beam * 0.24 + bounce) * wetness * mix(0.40, 1.0, grit);
}
float breezeReflectedWall(vec3 p, vec3 ray, vec2 centre, vec2 facing, float width) {
  vec2 side = vec2(facing.y, -facing.x);
  float depth = dot(p.xz - centre, facing);
  float towards = dot(ray.xz, facing);
  if (depth < 0.12 || depth > 8.2 || towards > -0.04) return 0.0;
  float t = depth / -towards;
  vec3 hit = p + ray * t;
  float across = dot(hit.xz - centre, side);
  float horizontal = 1.0 - smoothstep(width * 0.69, width, abs(across));
  float vertical = smoothstep(7.2, 7.48, hit.y) * (1.0 - smoothstep(11.1, 12.72, hit.y));
  float joints = 0.49 + 0.34 * smoothstep(-0.31, 0.29, sin(across * 3.13 + 0.68)) + 0.17 * cos(across * 6.2);
  return horizontal * vertical * joints;
}
vec3 breezeWaterWallBounce(vec3 p, float grit) {
  if (p.z > -12.85 || p.z < -40.0) return vec3(0.0);
  vec3 ray = reflect(normalize(p - cameraPosition), vec3(0.0, 1.0, 0.0));
  if (ray.y < 0.045) return vec3(0.0);
  ray.xz += vec2(grit - 0.5, 0.5 - grit) * 0.087;
  float walls = breezeReflectedWall(p, ray, vec2(-15.85, -30.98), vec2(1.0, 0.0), 3.8);
  walls += breezeReflectedWall(p, ray, vec2(15.40, -31.445), vec2(-1.0, 0.0), 5.2);
  walls += breezeReflectedWall(p, ray, vec2(${f(contactLightX)}, ${f(contactLightZ)}), vec2(-0.94183, 0.33610), 3.35);
  float fresnel = 0.04 + 0.96 * pow(clamp(1.0 - ray.y, 0.0, 1.0), 5.0);
  return vec3(0.56, 0.42, 0.27) * walls * (0.042 + 0.83 * fresnel) * mix(0.49, 0.76, grit);
}`;
}

/** GLSL (decals): `float breezeDadoGrout(vec3 p)` — 1 on the tile skirting's grout lines, 0 elsewhere. */
export function groutCode() {
  const blocks = facades.filter(x => x.dado).map(x => {
    const { ux, uz, rx, rz } = frame(x), dd = x.dado!;
    return `{
    vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
    float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
    float top = (s > ${f(dd.window[0])} && s < ${f(dd.window[1])}) ? ${f(dd.window[2])} : ${f(dd.top)};
    if (abs(d) < 0.06 && s > ${f(x.span[0])} && s < ${f(x.span[1])} && !(s > ${f(dd.door[0])} && s < ${f(dd.door[1])}) && p.y > ${f(dd.bottom)} && p.y < top) {
      vec2 fr = abs(fract(vec2(s, p.y - ${f(dd.bottom)}) * 10.0) - 0.5);
      g = max(g, smoothstep(0.421, 0.473, max(fr.x, fr.y)));
    }
  }`;
  }).join("\n  ");
  const street = streetFrontages.filter(x => x.tileRuns.length).map(x => {
    const { ux, uz, rx, rz } = frame(x);
    const runs = x.tileRuns.map(([a, b, h]) => `if (s > ${f(a)} && s < ${f(b)} && y < ${f(h)}) {
        vec2 localTile = abs(fract(vec2(s, y - 0.11) * ${f(10 / (x.tileScale ?? 1))}) - 0.5);
        g = max(g, smoothstep(0.421, 0.473, max(localTile.x, localTile.y)));
      }`).join("\n");
    return `{
      vec2 q = p.xz - vec2(${f(x.centre[0])}, ${f(x.centre[1])});
      float s = dot(q, vec2(${f(rx)}, ${f(rz)})), d = dot(q, vec2(${f(ux)}, ${f(uz)}));
      float y = p.y - ${x.lane ? "clamp(7.2 - (p.z + 14.0) * 0.05, 6.0, 7.2)" : "7.2"};
      if (abs(d - ${f(x.tileDepth ?? 0)}) < 0.062 && y > 0.11) { ${runs} }
    }`;
  }).join("\n");
  return `float breezeDadoGrout(vec3 p) {
  float g = 0.0;
  ${blocks}
  ${street}
  return g;
}`;
}

/** Program-cache key part (changes when the definitions change). */
export const facadeKey = `fac${facades.length}-${facades.map(x => `${x.streaks.length}p${x.puddles.length}`).join("")}-street${streetFrontages.length}-finish8`;

/** Contact's frame is rotated in the locked export. */
export function contactPlaneCode() {
  const site = streetFrontages[0];
  const { ux, uz, rx, rz } = frame(site);
  return `vec2 breezeContactPlane(vec3 p) {
  vec2 q = p.xz - vec2(${f(site.centre[0])}, ${f(site.centre[1])});
  return vec2(dot(q, vec2(${f(rx)}, ${f(rz)})), dot(q, vec2(${f(ux)}, ${f(uz)})));
}`;
}

/** One fracture pattern in world metres for the lane, forecourt and plaza. */
export const asphaltCracksCode = `float breezeAsphaltCracks(vec2 world, float noise) {
  vec2 warp = vec2(sin(world.y * 9.3 + sin(world.x * 3.5)) * 0.10 + sin(world.x * 32.0) * 0.024,
    sin(world.x * 7.2 + sin(world.y * 4.3)) * 0.091 + sin(world.y * 27.1) * 0.023);
  vec2 q = world * 1.64 + warp;
  vec2 base = floor(q), point = fract(q);
  vec2 closest = vec2(2.0);
  for (int j = -1; j <= 1; ++j) {
    for (int i = -1; i <= 1; ++i) {
      vec2 cell = vec2(float(i), float(j));
      vec2 seed = base + cell;
      vec3 hash = fract(vec3(seed.x, seed.y, seed.x) * vec3(0.1031, 0.1030, 0.0973));
      hash += dot(hash, hash.yzx + 33.33);
      vec2 jitter = fract((hash.xx + hash.yz) * hash.zy);
      vec2 delta = cell + (0.15 + jitter * 0.70) - point;
      float distance2 = dot(delta, delta);
      if (distance2 < closest.x) closest = vec2(distance2, closest.x);
      else closest.y = min(closest.y, distance2);
    }
  }
  float edge = closest.y - closest.x;
  float crack = 1.0 - smoothstep(0.004, 0.018 + noise * 0.009, edge);
  return crack * smoothstep(0.36, 0.64, noise);
}`;
