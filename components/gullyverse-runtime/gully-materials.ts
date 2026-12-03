import * as THREE from "three";
import type { Budget } from "./device-tier";
import { asphaltCracksCode, contactPlaneCode, facadeKey, roadReflectionCode, siltCode, streakCode, streetWeatherCode } from "./facades";

/**
 * Shared procedural surfaces for the night gully (docs/runtime/PHASE1-NIGHT-GULLY-PLAN.md).
 *
 * Three tileable RGBA textures are generated once per visit (1024 px on high-class devices, 512 otherwise) and
 * reused by every classified material through world-space projection, so the baked lightmap UVs never change:
 *
 *   plaster  peeling lime-wash: R albedo detail, G roughness, B height, A damp streaks      (tile 4.0 m)
 *   ground   wet charcoal:      R albedo grain,  G roughness, B height, A puddle field      (tile 3.5 m)
 *   rust     rusted iron:       R albedo detail, G roughness, B pitting, A rust bloom      (tile 1.5 m)
 *
 * They are DataTextures (not canvas textures) so the alpha channel is stored exactly, not premultiplied.
 * A second, larger-scale lookup breaks up the tiling: puddles on every tier (ground fragments only), plaster
 * patches on high and medium.
 */
export type SurfaceClass = "plaster" | "ground" | "road" | "rust" | "shutter";
type Sheet = "plaster" | "ground" | "rust";
const sheetOf: Record<SurfaceClass, Sheet> = { plaster: "plaster", ground: "ground", road: "ground", rust: "rust", shutter: "rust" };
const tile: Record<Sheet, number> = { plaster: 4.0, ground: 3.5, rust: 1.5 };

/** The pinned night palette (linear values are derived in the shaders). */
export const palette = {
  charcoal: "#2b2e31", rust: "#6e4127", chalk: "#d3ccbc", sodium: "#c4883e", tube: "#dbeaee",
} as const;

// Classification by exported material name (the name audit is in the Phase 1 report).
const shutter = /rolling shutter|shutter slat|roll-?down/i;
const rust = /galvan|zinc|steel|iron|gate le|hinge|pipe|conduit|rainwater|gutter lip|downpipe|metal|rail(ing)?\b|grille|bracket/i;
const ground = /asphalt|road|ramp|apron|slab|ground|paving|pavement|kerb|curb|silt channel|drain/i;
const plaster = /render|plaster|faded blue-green pl$|lime|mineral concrete|house shell|building|parapet|coping|boundary wall|compound wall|pier cap|wall finish|column|plinth/i;
const excluded = /glaz|glass|window detail|sash|timber|shutter green|graffiti|poster|placeholder|sign|fascia|panel|lettering|title|led|screen|lamp|diffuser|tube|character|audience|person|people|crowd|water/i;

/** Surface class for a material name, or null for surfaces left as exported. */
export function classifySurface(name: string): SurfaceClass | null {
  if (excluded.test(name)) return null;
  if (shutter.test(name)) return "shutter";
  if (ground.test(name)) return "ground";
  if (rust.test(name)) return "rust";
  if (plaster.test(name)) return "plaster";
  return null;
}

/** Seeded PRNG (mulberry32): the same surfaces on every visit. */
function random(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise with `px` x `py` lattice cells across the texture, smoothstep-interpolated. */
function valueNoise(size: number, px: number, py: number, rand: () => number) {
  const lattice = new Float32Array(px * py);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();
  const out = new Float32Array(size * size);
  const sx = px / size, sy = py / size;
  for (let y = 0; y < size; y++) {
    const fy = y * sy, iy = Math.floor(fy), ty = fy - iy, wy = ty * ty * (3 - 2 * ty);
    const row0 = (iy % py) * px, row1 = ((iy + 1) % py) * px;
    for (let x = 0; x < size; x++) {
      const fx = x * sx, ix = Math.floor(fx), tx = fx - ix, wx = tx * tx * (3 - 2 * tx);
      const x0 = ix % px, x1 = (ix + 1) % px;
      const a = lattice[row0 + x0] + (lattice[row0 + x1] - lattice[row0 + x0]) * wx;
      const b = lattice[row1 + x0] + (lattice[row1 + x1] - lattice[row1 + x0]) * wx;
      out[y * size + x] = a + (b - a) * wy;
    }
  }
  return out;
}

/** Fractal sum of tileable value noise, normalised to 0..1. */
function fbm(size: number, px: number, py: number, octaves: number, rand: () => number) {
  const out = new Float32Array(size * size);
  let amplitude = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = valueNoise(size, px << o, py << o, rand);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amplitude;
    total += amplitude; amplitude *= 0.5;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < out.length; i++) { out[i] /= total; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  const span = Math.max(1e-6, hi - lo);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / span;
  return out;
}

/** Hairline cracks: wandering, occasionally branching random walks (wrapping, so the sheet still tiles). */
function cracks(size: number, count: number, rand: () => number) {
  const out = new Float32Array(size * size);
  const walk = (x: number, y: number, angle: number, length: number, strength: number, depth: number) => {
    for (let s = 0; s < length; s++) {
      angle += (rand() - 0.5) * 0.5;
      x += Math.cos(angle); y += Math.sin(angle);
      const ix = ((Math.round(x) % size) + size) % size, iy = ((Math.round(y) % size) + size) % size;
      out[iy * size + ix] = Math.max(out[iy * size + ix], strength * (1 - s / length * 0.6));
      if (depth < 2 && rand() < 0.006) walk(x, y, angle + (rand() < 0.5 ? 0.9 : -0.9), length * 0.4, strength * 0.7, depth + 1);
    }
  };
  for (let c = 0; c < count; c++) {
    walk(rand() * size, rand() * size, rand() * Math.PI * 2, size * (0.08 + rand() * 0.22), 0.6 + rand() * 0.4, 0);
  }
  return out;
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

function plasterSheet(size: number) {
  const rand = random(0x9a1e);
  // Fine lime-wash grain, a soft tonal drift, small flakes of exposed render with lighter broken rims, thin
  // cracks, and vertical damp runs (A). No large blotches: the macro lookup in the shader adds the slow variation.
  const base = fbm(size, 8, 8, 5, rand), drift = fbm(size, 3, 3, 3, rand), peel = fbm(size, 8, 8, 5, rand);
  const streak = fbm(size, 32, 2, 3, rand), crack = cracks(size, Math.round(9 * size / 1024) + 4, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const flaked = smooth(0.66, 0.73, peel[i]), rim = Math.max(0, smooth(0.62, 0.68, peel[i]) - flaked) * 0.5;
    let albedo = 1 + 0.16 * (base[i] - 0.5) + 0.12 * (drift[i] - 0.5);
    // Peeled patches show darker render beneath; the lifted paint edge casts a thin shadow line and catches light.
    albedo = albedo * (1 - flaked) + (0.52 + 0.08 * base[i]) * flaked + 0.1 * rim - 0.16 * Math.max(0, smooth(0.64, 0.665, peel[i]) - smooth(0.665, 0.69, peel[i]));
    albedo *= 1 - 0.45 * crack[i];
    data[i * 4] = byte(albedo / 1.5);
    data[i * 4 + 1] = byte(0.35 + 0.35 * base[i] + 0.3 * flaked);
    data[i * 4 + 2] = byte(0.6 + 0.15 * base[i] - 0.4 * flaked + 0.18 * rim - 0.35 * crack[i]);
    data[i * 4 + 3] = byte(smooth(0.38, 0.8, streak[i]));
  }
  return data;
}

/**
 * Near-field plaster detail (material pass, 28 Nov; 0.6 m tile, ~1.2 mm/px on desktop): sand grain, pores, trowel
 * sweeps and hairline crazing, for walls seen from 0.5-2 m. R albedo detail, G roughness (trowelled spots are smoother),
 * B height, A cavity (dark in pores and cracks; averages ~0.83 so mix(0.7, 1.06, A) keeps mean brightness).
 */
function detailSheet(size: number) {
  const rand = random(0x2e71);
  const grain = fbm(size, Math.max(16, size / 4), Math.max(16, size / 4), 2, rand), sand = fbm(size, 48, 48, 3, rand);
  const trowel = fbm(size, 5, 18, 3, rand), craze = cracks(size, Math.round(14 * size / 512) + 6, rand);
  const pore = new Float32Array(size * size);
  const pores = Math.round(size * size / 520);
  for (let k = 0; k < pores; k++) { // small round pits, a few larger blowholes; wrapped so the sheet tiles
    const cx = rand() * size, cy = rand() * size, r = 0.45 + (rand() < 0.05 ? 1.8 : 0.7) * rand() * (size / 512);
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const v = 1 - Math.hypot(x - cx, y - cy) / (r + 0.5);
      if (v <= 0) continue;
      const i = ((y + size) % size) * size + ((x + size) % size);
      pore[i] = Math.max(pore[i], Math.min(0.8, v * 1.3));
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const g = 0.6 * grain[i] + 0.4 * sand[i], t = smooth(0.55, 0.8, trowel[i]), c = craze[i] * 0.8;
    data[i * 4] = byte((1 + 0.18 * (g - 0.5) + 0.05 * t - 0.3 * pore[i] - 0.28 * c) / 1.5);
    data[i * 4 + 1] = byte(0.68 + 0.26 * (g - 0.5) - 0.32 * t + 0.2 * pore[i]);
    data[i * 4 + 2] = byte(0.55 + 0.3 * (g - 0.5) + 0.1 * t - 0.5 * pore[i] - 0.4 * c);
    data[i * 4 + 3] = byte(Math.min(1, 0.88 + 0.1 * (g - 0.5) - 0.75 * pore[i] - 0.65 * c));
  }
  return data;
}

function groundSheet(size: number) {
  const rand = random(0x6a0d);
  const grain = fbm(size, 64, 64, 3, rand), stain = fbm(size, 3, 3, 4, rand), puddle = fbm(size, 2, 2, 5, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = byte((0.9 + 0.36 * (grain[i] - 0.5) - 0.2 * (stain[i] - 0.5)) / 1.5);
    data[i * 4 + 1] = byte(grain[i]);
    data[i * 4 + 2] = byte(0.55 * grain[i] + 0.45 * (1 - puddle[i]));
    data[i * 4 + 3] = byte(puddle[i]);
  }
  return data;
}

function rustSheet(size: number) {
  const rand = random(0x4057);
  const pit = fbm(size, 24, 24, 3, rand), bloom = fbm(size, 4, 4, 5, rand), streak = fbm(size, 24, 2, 3, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = byte((0.78 + 0.44 * pit[i]) / 1.5);
    data[i * 4 + 1] = byte(pit[i]);
    data[i * 4 + 2] = byte(pit[i]);
    data[i * 4 + 3] = byte(Math.min(1, bloom[i] * 0.85 + 0.3 * smooth(0.5, 0.9, streak[i]) - 0.05));
  }
  return data;
}

/** The three shared surface sheets for one visit. */
export class SurfaceLibrary {
  readonly textures: Record<Sheet, THREE.DataTexture>;
  /** The near-field plaster detail sheet (0.6 m tile). */
  readonly detail: THREE.DataTexture;
  readonly plasterScan: THREE.Texture;
  readonly plasterScanReady = { value: 0 };
  readonly asphaltScan: THREE.Texture;
  readonly asphaltScanReady = { value: 0 };
  readonly asphaltRepairs: THREE.Texture;
  readonly asphaltRepairsReady = { value: 0 };
  readonly contactTimber: THREE.Texture;
  readonly contactTimberReady = { value: 0 };
  readonly eventPaper: THREE.Texture;
  readonly eventPaperReady = { value: 0 };
  private disposed = false;
  readonly generationMs: number;
  constructor(private budget: Budget) {
    const started = performance.now();
    const size = budget.textureSize;
    const make = (data: Uint8Array) => {
      const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = budget.anisotropy;
      texture.colorSpace = THREE.NoColorSpace; // packed data, decoded in the shader
      texture.needsUpdate = true;
      return texture;
    };
    this.textures = { plaster: make(plasterSheet(size)), ground: make(groundSheet(size)), rust: make(rustSheet(size)) };
    const detailSize = size / 2; // 512 desktop (~1.2 mm/px over 0.6 m), 256 on phones
    const detail = new THREE.DataTexture(detailSheet(detailSize), detailSize, detailSize, THREE.RGBAFormat, THREE.UnsignedByteType);
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.magFilter = THREE.LinearFilter; detail.minFilter = THREE.LinearMipmapLinearFilter;
    detail.generateMipmaps = true; detail.anisotropy = budget.anisotropy; detail.colorSpace = THREE.NoColorSpace; detail.needsUpdate = true;
    this.detail = detail;
    const photoScan = (file: string, ready: { value: number }) => {
      const texture = new THREE.TextureLoader().load(
        "/models/gullyverse/locked-rev15z-fidelity/" + file,
        loaded => {
          if (this.disposed) { loaded.dispose(); return; }
          ready.value = 1;
        },
      );
      texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
      texture.anisotropy = budget.anisotropy;
      texture.colorSpace = THREE.NoColorSpace;
      return texture;
    };
    this.plasterScan = photoScan("plaster-layers.webp", this.plasterScanReady);
    this.asphaltScan = photoScan("asphalt-scan.webp", this.asphaltScanReady);
    this.asphaltRepairs = photoScan("asphalt-repair-layers.webp", this.asphaltRepairsReady);
    this.contactTimber = photoScan("contact-timber.webp", this.contactTimberReady);
    this.eventPaper = photoScan("event-paper.webp", this.eventPaperReady);
    this.generationMs = performance.now() - started;
  }
  texture(surface: SurfaceClass) { return this.textures[sheetOf[surface]]; }
  /** Program cache key part (the code differs by class and by whether bump and macro lookups are on). */
  key(surface: SurfaceClass) { return `${surface}-b${this.budget.bump}-m${this.budget.tier === "low" ? 0 : 1}-d3-${facadeKey}`; }

  /**
   * Shader code for one material: `declare` (fragment globals), `albedo` (after vertex colour), `roughness` (after the
   * matte roughness floor) and `normal` (after the normal maps). Requires the vBreezeWorld / vBreezeNormal varyings.
   *
   * Plaster materials also take the ground sheet (`breezeGroundSheet`): the export reuses one concrete material for a
   * building's base walls and the walkway slab in front of them, so faces pointing up are treated as wet ground
   * (grain, puddles, wet roughness) and the rest as plaster.
   */
  shader(surface: SurfaceClass) {
    const scale = (1 / tile[sheetOf[surface]]).toFixed(4);
    const groundScale = (1 / tile.ground).toFixed(4);
    const macro = this.budget.tier !== "low";
    const bump = this.budget.bump;
    const roadReflections = surface === "road" || surface === "ground" || surface === "plaster";
    const declare = `uniform sampler2D breezeSurface;
${surface === "plaster" ? "uniform sampler2D breezeGroundSheet;\nuniform sampler2D breezeDetail;\nuniform sampler2D breezePlasterScan;\nuniform float breezePlasterScanReady;" : ""}
float breezeHeight = 0.5, breezeWet = 0.0, breezeRust = 0.0, breezeFloor = 0.0, breezeKerb = 0.0, breezeMud = 0.0, breezeStanding = 0.0, breezeRoadFilm = 0.0, breezeRoadPatch = 0.0, breezeStreetFilm = 0.0, breezeRiser = 0.0;
vec4 breezeFine = vec4(0.667, 0.68, 0.55, 0.88);
${siltCode()}
${roadReflections ? "uniform sampler2D breezeAsphaltScan;\nuniform float breezeAsphaltScanReady;\nuniform sampler2D breezeAsphaltRepairs;\nuniform float breezeAsphaltRepairsReady;\n" +
  roadReflectionCode() + "\n" + streetWeatherCode() + (macro ? "\n" + asphaltCracksCode : "") : contactPlaneCode()}
${surface === "plaster" ? streakCode() : ""}
// Walking-surface height (measured 27 Nov 2026): the plaza is flat at 7.2 m; the lane rises from 6.0 m along the
// 1:20 ramp to the gate (top at z = -14).
float breezeGroundY(float z) { return clamp(7.2 - (z + 14.0) * 0.05, 6.0, 7.2); }
// Vertical faces within ~30 cm of the walking surface (step risers, kerb fronts, building bases).
float breezeKerbBand(vec3 world, vec3 normal) {
  return (1.0 - smoothstep(0.18, 0.42, world.y - breezeGroundY(world.z))) * (1.0 - step(0.7, abs(normal.y)));
}
vec4 breezeSheet = vec4(0.5);
vec2 breezeSurfaceUv() {
  vec3 an = abs(normalize(vBreezeNormal));
  vec2 uv = an.y > 0.7 ? vBreezeWorld.xz : (an.x > an.z ? vBreezeWorld.zy : vBreezeWorld.xy);
  return uv * ${scale};
}
// Wet ground on any sheet: grain (optional), puddle field from a large-scale lookup (breaks the tile repeat on
// every tier), wet darkening. The puddle lookup is one extra fetch on ground fragments only.
void breezeGround(sampler2D sheet, vec2 uv, bool grain, inout vec3 albedo) {
  breezeSheet = texture2D(sheet, uv); breezeHeight = breezeSheet.b;
  float field = texture2D(sheet, uv * 0.26 + vec2(0.17, 0.53)).a * 0.7 + breezeSheet.a * 0.3;
  // The lane (z > -15) runs wetter than the plaza.
  breezeWet = smoothstep(0.54, 0.74, field + (breezeSheet.g - 0.5) * 0.08 + mix(0.035, 0.055, smoothstep(-17.0, -12.0, vBreezeWorld.z)));
  if (grain) albedo *= breezeSheet.r * 1.5;
  // Road edge (facades.ts): a muddy silt band along facade bases, feathered into the road by the stain field. Damp,
  // matte, warm grey-brown, with grit; it takes the place of the mirror puddles there.
  // Standing water first: no mud grit or ridge survives inside a puddle (the rim would catch light).
  float puddle = breezeFacadePuddle(vBreezeWorld, field + 1.0 * (breezeSheet.b - 0.5));
  breezeRoadFilm = breezeFacadeRoadFilm(vBreezeWorld, field);
  float silt = breezeSilt(vBreezeWorld, field);
  ${roadReflections ? `
  vec3 street = breezeStreetWeather(vBreezeWorld, clamp(field + 0.65 * (breezeSheet.b - 0.5), 0.0, 1.0));
  silt = max(silt, street.x) * (1.0 - street.z * 0.54);
  puddle = max(puddle, street.y);
  breezeStreetFilm = street.z;
  breezeRoadFilm = max(breezeRoadFilm, street.z);
  ` : ""}
  breezeStanding = puddle;
  breezeMud = silt * (1.0 - puddle);
  if (breezeMud > 0.001) {
    float grit = texture2D(sheet, uv * 3.7 + vec2(0.21, 0.66)).r * 1.5;
    // Near the camera: fine aggregate and pebbles (a much smaller-scale lookup), so the strip stays sharp at 2-3 m.
    float gNear = 1.0 - smoothstep(2.0, 8.0, length(vViewPosition));
    float pebble = texture2D(sheet, uv * 17.3 + vec2(0.63, 0.29)).r * 1.5;
    grit = mix(grit, grit * (0.55 + 0.55 * pebble) + 0.25 * smoothstep(1.15, 1.35, pebble), gNear);
    albedo = mix(albedo, vec3(0.105, 0.082, 0.060) * (0.75 + 0.5 * grit) * (0.85 + 0.3 * breezeSheet.r), breezeMud * 0.88);
    breezeWet *= 1.0 - 0.8 * breezeMud;
    breezeHeight = mix(breezeHeight, grit * 0.66, breezeMud);
  }
  breezeWet = max(breezeWet, puddle); breezeHeight = mix(breezeHeight, 0.5, puddle);
  // Standing water darkens less than soaked asphalt: the puddle should read as a mirror, not a hole.
  albedo *= mix(1.0, mix(0.36, 0.52, breezeRoadFilm), breezeWet * (1.0 - 0.56 * puddle));
  albedo *= mix(1.0, 0.9 + 0.28 * breezeSheet.r, breezeRoadFilm);
  ${roadReflections ? `
  // Water reads darker in diffuse light. The lens reflection supplies the warm highlight.
  albedo *= mix(1.0, 0.62, street.y * smoothstep(0.12, 0.49, street.z + street.y * 0.35));
  breezeHeight += 0.075 * street.y * breezeSheet.b;
  float heightAboveRoad = vBreezeWorld.y - breezeGroundY(vBreezeWorld.z);
  if (abs(heightAboveRoad) < 0.31 && vBreezeNormal.y > 0.55) {
    vec4 repair = texture2D(sheet, vBreezeWorld.xz * 0.18);
    float roadLevel = 1.0 - smoothstep(0.04, 0.24, heightAboveRoad);
    float blend = (0.32 + roadLevel * 0.32) * (0.42 + 0.44 * smoothstep(0.19, 0.79, repair.r));
    ${macro ? `float strength = roadLevel * (1.0 - smoothstep(6.0, 13.0, length(vViewPosition)));
      float fracture = strength > 0.05 ? breezeAsphaltCracks(vBreezeWorld.xz, field) * strength : 0.0;` : "float fracture = 0.0;"}
    float stain = (0.56 + 0.43 * repair.g) * (1.0 - 0.42 * max(street.y, street.z * 0.82));
    vec4 stones = texture2D(sheet, vBreezeWorld.xz * 1.25 + vec2(0.16, 0.43));
    float aggregateRelief = smoothstep(0.24, 0.77, stones.r);
    vec3 aggregate = vec3(0.051, 0.047, 0.040) * repair.r * 1.72 * stain;
    aggregate *= mix(0.73, 1.25, aggregateRelief);
    albedo = mix(albedo, aggregate, blend);
    albedo *= mix(1.0, mix(0.67, 1.02, aggregateRelief), roadLevel * (1.0 - street.y * 0.60));
    albedo *= 1.0 - fracture * (0.35 - 0.22 * street.y);
    float aggregateScan = texture2D(breezeAsphaltScan, vBreezeWorld.xz / 2.8 + vec2(0.23, 0.61)).r;
    float dryCoverage = (1.0 - 0.82 * puddle) * (1.0 - 0.68 * breezeMud);
    float aggregatePhoto = (aggregateScan - 0.388) * breezeAsphaltScanReady * roadLevel * dryCoverage;
    vec2 roadUv = mat2(0.91, 0.41, -0.41, 0.91) * vBreezeWorld.xz / 8.1 + vec2(0.33, 0.57);
    float survey = texture2D(breezeAsphaltRepairs, roadUv).r;
    float plazaDamage = (1.0 - smoothstep(-14.0, -9.5, vBreezeWorld.z)) * 0.71 + 0.23;
    vec2 scarUv = (mat2(0.93, -0.37, 0.37, 0.93) * vBreezeWorld.xz) / 5.9 + vec2(0.31, 0.66);
    float fractures = texture2D(breezeAsphaltRepairs, scarUv).g;
    float oldPatch = clamp(fractures - 0.368, -0.23, 0.24) * plazaDamage * breezeAsphaltRepairsReady;
    float repairCoverage = roadLevel * breezeAsphaltRepairsReady * (1.0 - 0.84 * puddle) * (1.0 - 0.45 * breezeMud);
    float exposed = smoothstep(0.39, 0.49, survey) * repairCoverage;
    float tarmac = texture2D(breezeAsphaltRepairs, roadUv * 0.52 + vec2(0.43, 0.2)).r;
    float rolledInfill = smoothstep(0.39, 0.44, tarmac) * repairCoverage;
    float joint = (1.0 - smoothstep(0.271, 0.385, survey)) * repairCoverage;
    albedo *= clamp(1.0 + aggregatePhoto * 2.65, 0.54, 1.29);
    albedo *= clamp(1.0 + (survey - 0.386) * 4.4 * repairCoverage, 0.47, 1.49);
    albedo = mix(albedo, albedo * vec3(1.17, 1.09, 0.96) + vec3(0.019, 0.014, 0.010), exposed * 0.72);
    albedo *= max(0.38, 1.0 - rolledInfill * 0.15 + oldPatch * 3.05 * repairCoverage);
    breezeHeight += oldPatch * 0.31 * repairCoverage;
    breezeHeight += aggregatePhoto * 0.27 + (survey - 0.386) * repairCoverage * 0.34 - joint * 0.016;
    // Two utility trenches run back to the storm drains. Old infill and its crumbling joint take water differently.
    vec2 road = vBreezeWorld.xz;
    float west = 1.0 - smoothstep(-9.0, -5.5, road.x);
    float east = smoothstep(6.5, 10.4, road.x);
    float seamDistance = min(abs(road.y + 30.25 + 0.27 * (road.x + 12.0)) + (1.0 - west) * 9.0,
      abs(road.y + 23.0 + 2.24 * (road.x - 12.2)) * 0.41 + (1.0 - east) * 9.0);
    float edge = seamDistance + (survey - 0.386) * 0.69 + (stones.r - 0.64) * 0.10;
    float infill = (1.0 - smoothstep(0.21, 0.26, edge)) * repairCoverage;
    float margin = (1.0 - smoothstep(0.012, 0.049, abs(edge - 0.245))) * repairCoverage;
    albedo *= 1.0 - infill * 0.26 - margin * 0.47;
    // Cracks branch out from the filled cuts and fade in the smoother parts of the asphalt.
    float fractureSpread = 0.64 + survey * 0.92;
    float branch = abs(road.y + 33.43 + (road.x + 12.7) * 0.41 + 0.12 * sin(road.x * 4.73) + 0.03 * sin(road.x * 24.1));
    float fissure = (1.0 - smoothstep(0.013, 0.040, branch)) * west * smoothstep(-14.9, -13.9, road.x);
    float split = abs(road.x - 11.9 + (road.y + 32.6) * 0.32 + 0.19 * sin(road.y * 2.72) + 0.042 * cos(road.y * 10.73));
    fissure = max(fissure, (1.0 - smoothstep(0.009, 0.046, split)) * smoothstep(-38.1, -35.8, road.y) *
      (1.0 - smoothstep(-29.1, -27.2, road.y)) * east) * repairCoverage;
    albedo *= 1.0 - fissure * (0.13 + 0.23 * smoothstep(0.28, 0.46, fractures)) * fractureSpread;
    breezeHeight -= fissure * 0.033;
    breezeHeight -= 0.038 * margin;
    breezeRoadFilm = max(breezeRoadFilm, margin * 0.67);
    breezeRoadPatch = max(max(infill, joint), rolledInfill * 0.68);
    float hairlineWater = (1.0 - smoothstep(0.17, 0.27, fractures)) * repairCoverage * plazaDamage;
    float rainInCut = max(max(margin * 0.45, fissure * 0.41), hairlineWater * 0.59);
    breezeRoadFilm = max(breezeRoadFilm, rainInCut);
    breezeHeight += (stones.b - 0.5) * roadLevel * (1.0 - puddle) * 0.25 - fracture * 0.065;
    breezeWet = max(breezeWet, roadLevel * street.z * 0.70);
  }
  vec2 patches = breezeAccommodationRoadPatches(vBreezeWorld, breezeSheet.b);
  breezeRoadPatch = max(breezeRoadPatch, patches.x);
  albedo = mix(albedo, albedo * vec3(0.79, 0.79, 0.75) + vec3(0.024, 0.022, 0.019) * breezeSheet.g, patches.x);
  albedo *= 1.0 - 0.19 * patches.y;
  breezeHeight -= patches.y * 0.06;
  ` : ""}
}
// Same convention as three.js perturbNormalArb (bumpmap_pars_fragment): normalised screen derivatives, so
// the bump reads alike at any texture scale; strength is budget.bump.
vec3 breezePerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 dx = dFdx(surfPos), dy = dFdy(surfPos);
  float lx = length(dx), ly = length(dy);
  if (lx < 1e-8 || ly < 1e-8) return surfNorm; // degenerate quad: no bump (avoids NaN sparkles)
  vec3 sx = dx / lx, sy = dy / ly;
  vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  vec3 bumped = abs(det) * surfNorm - grad;
  float lb = length(bumped);
  return lb > 1e-8 ? bumped / lb : surfNorm;
}`;
    // Realism rescue: mirror-wet puddles (0.055 â€¦ 0.11; 0.10 floor on phones, whose probes are 512) against dry 0.88 â€¦ 0.94.
    const wetRoughness = this.budget.tier === "low" ? "mix(0.12, 0.22, breezeSheet.g)"
      : "mix(mix(0.17, 0.27, breezeSheet.g), mix(0.055, 0.11, breezeSheet.g), breezeStanding)";
    const dampRoughness = this.budget.tier === "low" ? "mix(0.32, 0.5, breezeSheet.g)" : "mix(0.23, 0.44, breezeSheet.g)";
    const dryRoughness = `mix(mix(0.88, 0.94, breezeSheet.g), ${dampRoughness}, breezeRoadFilm * mix(1.0, 0.68, breezeRoadPatch))`;
    const groundRoughness = `mix(mix(${dryRoughness}, ${wetRoughness}, breezeWet), mix(0.52, 0.78, breezeSheet.g), breezeMud)`;
    let albedo = "", roughness = "";
    if (surface === "plaster") {
      albedo = `{ breezeFloor = step(0.7, normalize(vBreezeNormal).y);
  if (breezeFloor > 0.5) breezeGround(breezeGroundSheet, vBreezeWorld.xz * ${groundScale}, true, diffuseColor.rgb);
  else {
    vec2 suv = breezeSurfaceUv(); breezeSheet = texture2D(breezeSurface, suv); breezeHeight = breezeSheet.b;
    float detail = breezeSheet.r * 1.5;
    ${macro ? `// A second, rotated lookup blended by the macro field breaks the 4 m repeat of the peel blotches.
    float big = texture2D(breezeSurface, suv * 0.23 + vec2(0.31, 0.17)).g;
    detail = mix(detail, texture2D(breezeSurface, mat2(0.8, -0.6, 0.6, 0.8) * suv * 0.73 + vec2(0.37, 0.11)).r * 1.5, smoothstep(0.3, 0.7, big));
    detail *= 0.86 + 0.24 * big; float damp = breezeSheet.a * smoothstep(0.35, 0.75, big);`
    : "float damp = breezeSheet.a * 0.6;"}
    detail *= mix(0.88, 1.0, breezeHeight);
    // Near-field detail (0.6 m sheet), faded out by 7 m so it never shimmers at range.
    float bNear = 1.0 - smoothstep(2.5, 7.0, length(vViewPosition));
    // Sampled outside any branch: breezeHeight feeds screen derivatives (bump), which need uniform control flow.
    breezeFine = mix(vec4(0.667, 0.68, 0.55, 0.88), texture2D(breezeDetail, mat2(0.96, -0.28, 0.28, 0.96) * suv * ${(tile.plaster / 0.6).toFixed(4)}), bNear);
    detail *= breezeFine.r * 1.5 * mix(0.74, 1.1, breezeFine.a) / (0.667 * 1.5 * mix(0.74, 1.1, 0.88)) * mix(1.0, 0.667 * 1.5 * mix(0.74, 1.1, 0.88), bNear);
    breezeHeight = mix(breezeHeight, breezeHeight * 0.55 + breezeFine.b * 0.45, bNear);
    float plasterScan = texture2D(breezePlasterScan, suv * ${(tile.plaster / 1.4).toFixed(4)} + vec2(0.31, 0.13)).r;
    float scanCoverage = breezePlasterScanReady * (1.0 - smoothstep(5.0, 14.0, length(vViewPosition)));
    float mineralGrain = (plasterScan - 0.648) * scanCoverage;
    vec2 wallUv = suv * ${(tile.plaster / 5.4).toFixed(4)} + vec2(0.28, 0.19);
    vec3 lime = texture2D(breezePlasterScan, wallUv).rgb;
    float spall = (1.0 - smoothstep(0.58, 0.748, lime.g)) * breezePlasterScanReady;
    detail *= mix(1.0, clamp(0.05 + lime.g * 1.26, 0.34, 1.24), breezePlasterScanReady);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.56, 0.51, 0.45), spall * 0.82);
    breezeHeight -= spall * 0.16;
    detail *= clamp(1.0 + 2.12 * mineralGrain, 0.61, 1.29);
    breezeHeight += mineralGrain * 0.69;
    // Gravity-led weathering: rain streaks under the facade's horizontal features (facades.ts), rising damp with a
    // pale salt tide-line, splash-back dirt at the foot of the wall.
    float hb = vBreezeWorld.y - breezeGroundY(vBreezeWorld.z);
    float streak = breezeFacadeStreak(vBreezeWorld, breezeSurface);
    float tide = 0.46 + 0.34 * texture2D(breezeSurface, suv * vec2(0.9, 0.35) + vec2(0.5, 0.2)).g;
    float rising = 1.0 - smoothstep(tide - 0.1, tide, hb);
    float salt = smoothstep(tide - 0.07, tide - 0.015, hb) * (1.0 - smoothstep(tide - 0.015, tide + 0.035, hb));
    float splash = 1.0 - smoothstep(0.02, 0.3, hb + 0.08 * (breezeSheet.r * 1.5 - 1.0));
    damp = max(damp, max(rising * 0.42, streak * 0.56));
    vec2 facadePoint = breezeAccommodationPlane(vBreezeWorld.xz);
    if (abs(facadePoint.y) < 0.29 && facadePoint.x > -3.0 && facadePoint.x < 4.9 &&
        vBreezeWorld.y > 10.22 && vBreezeWorld.y < 11.52) {
      float fromCoping = 11.52 - vBreezeWorld.y;
      float runoff = texture2D(breezeSurface, vec2(facadePoint.x * 1.43, vBreezeWorld.y * 0.06)).a;
      float trails = smoothstep(0.44, 0.83, runoff) * exp(-fromCoping / (0.24 + 0.68 * runoff));
      float outlet = exp(-abs(facadePoint.x + 0.57) * 11.0) * (1.0 - smoothstep(0.35, 1.28, fromCoping));
      damp = max(damp, 0.34 * trails + 0.22 * outlet);
    }
    // 1.14: the weathering terms and the relief term (baked-assets.ts) average a little below 1; this keeps the wall's mean value (acceptance: no darkening).
    float plasterTone = 1.14 * detail * (1.0 - 0.58 * damp) * (1.0 - 0.22 * splash);
    float eventsWall = (1.0 - smoothstep(0.16, 0.58, abs(vBreezeWorld.x + 15.85))) *
      (1.0 - smoothstep(3.54, 4.65, abs(vBreezeWorld.z + 30.98))) *
      (1.0 - smoothstep(10.28, 10.71, vBreezeWorld.y));
    float eventsSide = smoothstep(0.83, 3.6, abs(vBreezeWorld.z + 31.35));
    float fromCanopy = max(0.0, 10.21 - vBreezeWorld.y);
    float runoffRoot = texture2D(breezeSurface, vec2(suv.x * 5.6, 0.36)).a;
    float runoffGrain = texture2D(breezeDetail, suv * vec2(20.0, 1.7)).r;
    float ironRunoff = smoothstep(0.40, 0.75, runoffRoot * 0.76 + runoffGrain * 0.31) *
      exp(-fromCanopy / (0.46 + runoffRoot * 1.75));
    float wetPlaster = smoothstep(0.36, 0.73, runoffRoot * 0.62 + runoffGrain * 0.45) * (1.0 - smoothstep(0.24, 1.27, hb));
    plasterTone *= 1.0 - eventsWall * (0.18 + 0.29 * eventsSide + 0.17 * streak + 0.54 * ironRunoff + 0.24 * wetPlaster);
    breezeHeight += eventsWall * ((breezeFine.b - 0.5) * bNear * 0.68 - wetPlaster * 0.24);
    // Step risers, kerb fronts and building bases share the concrete material: they read as damp ground concrete.
    breezeKerb = breezeKerbBand(vBreezeWorld, normalize(vBreezeNormal));
    float kerbTone = 1.0;
    if (breezeKerb > 0.001) {
      vec4 kerbSheet = texture2D(breezeGroundSheet, suv * ${(tile.plaster / tile.ground).toFixed(4)});
      kerbTone = kerbSheet.r * 1.5 * 0.7;
      breezeHeight = mix(breezeHeight, kerbSheet.b, breezeKerb);
    }
    diffuseColor.rgb *= mix(plasterTone, kerbTone, breezeKerb);
    // R42 (every review: walls too clean): the runs under awnings, AC units and pipes carry rust from the metal above.
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.66, 0.53), streak * 0.62 * (1.0 - breezeKerb));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.96, 0.78, 0.63), ironRunoff * eventsWall * 0.58);
    float fromShutter = abs(vBreezeWorld.z + 30.98);
    float doorBay = smoothstep(2.89, 3.17, fromShutter) * (1.0 - smoothstep(3.93, 4.29, fromShutter));
    float darkRecess = doorBay * smoothstep(7.48, 7.78, vBreezeWorld.y) *
      (1.0 - smoothstep(9.26, 9.52, vBreezeWorld.y));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.66, 0.69), darkRecess * eventsWall * 0.82);
    // Efflorescence: a warm, dusty cream tide-line (not stark white).
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.33), salt * 0.3 * (1.0 - breezeKerb));
    // Contact occlusion at the wall-to-floor seam: the bottom 0.35 m darkens toward the floor.
    diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.0, 0.35, hb));
    breezeWet = damp * (1.0 - breezeKerb);
  } }`;
      roughness = `roughnessFactor = breezeFloor > 0.5 ? ${groundRoughness} : mix(clamp(mix(mix(0.85, 0.97, breezeSheet.g), mix(0.5, 0.95, breezeFine.g), 0.55) - 0.14 * breezeWet, 0.0, 1.0), 0.9, breezeKerb);`;
    } else if (surface === "ground" || surface === "road") {
      albedo = `{
  breezeFloor = 1.0;
  vec2 uv = vBreezeNormal.y > 0.52 && breezeAccommodationBounce(vBreezeWorld) > 0.0
    ? vBreezeWorld.xz * ${groundScale} : breezeSurfaceUv();
  breezeGround(breezeSurface, uv, ${surface === "ground"}, diffuseColor.rgb);
}`;
      roughness = `roughnessFactor = ${groundRoughness};`;
    } else {
      albedo = `{ vec2 suv = breezeSurfaceUv(); breezeSheet = texture2D(breezeSurface, suv); breezeHeight = breezeSheet.b;
  breezeRust = smoothstep(0.55, 0.84, breezeSheet.a);
  vec3 rustTone = vec3(0.157, 0.052, 0.020) * (0.7 + 0.6 * breezeSheet.r * 1.5);
  diffuseColor.rgb = mix(diffuseColor.rgb * breezeSheet.r * 1.5, rustTone, breezeRust * 0.78);
  if (vBreezeWorld.x > -15.67 && vBreezeWorld.x < -15.48 &&
      abs(vBreezeWorld.z + 30.98) < 1.18 && vBreezeWorld.y > 7.30 && vBreezeWorld.y < 9.53) {
    float runoff = texture2D(breezeSurface, vec2(vBreezeWorld.z * 1.72, vBreezeWorld.y * 0.20)).a;
    float oxidized = smoothstep(0.33, 0.71, runoff + 0.26 * breezeSheet.a);
    vec3 wetSteel = diffuseColor.rgb * vec3(0.32, 0.37, 0.41);
    diffuseColor.rgb = mix(wetSteel, mix(wetSteel, rustTone * 0.46, 0.64), oxidized * 0.66);
    breezeRust = max(breezeRust, oxidized * 0.83);
  }
  if (vBreezeWorld.x > -15.85 && vBreezeWorld.x < -15.44 &&
      abs(vBreezeWorld.z + 30.98) < 1.22 && vBreezeWorld.y > 9.45 && vBreezeWorld.y < 9.76) {
    vec4 runoff = texture2D(breezeSurface, vec2(vBreezeWorld.z * 7.6, vBreezeWorld.y * 0.56));
    float seam = 1.0 - smoothstep(0.014, 0.077, min(abs(vBreezeWorld.y - 9.48), abs(vBreezeWorld.y - 9.70)));
    float oxide = smoothstep(0.39, 0.76, runoff.a * 0.76 + breezeSheet.a * 0.34 + seam * 0.22);
    diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.38, 0.39, 0.38),
      rustTone * (0.18 + 0.28 * runoff.r), oxide) * (1.0 - 0.36 * seam);
    breezeRust = max(breezeRust, oxide * 0.85);
    breezeHeight += 0.19 * (runoff.b - seam);
  }
  vec2 booth = breezeContactPlane(vBreezeWorld);
  if (abs(booth.x) < 0.83 && abs(booth.y - 0.12) < 0.037 &&
      vBreezeWorld.y > 8.17 && vBreezeWorld.y < 8.38) {
    vec4 polish = texture2D(breezeSurface, vec2(booth.x * 9.5, vBreezeWorld.y * 11.6));
    float chips = smoothstep(0.46, 0.72, polish.a + (breezeSheet.b - 0.50) * 0.48);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.39 + 0.57 * polish.r),
      vec3(0.17, 0.069, 0.034) * (0.55 + 0.45 * polish.b), chips);
    breezeRust = mix(breezeRust * 0.34, 0.93, chips);
    breezeHeight += polish.b * 0.46;
  }
  if (abs(booth.x) < 2.47 && booth.y > -1.26 && booth.y < -1.12 &&
      vBreezeWorld.y > 7.95 && vBreezeWorld.y < 9.38) {
    vec2 uv = vec2(booth.x * 0.66, vBreezeWorld.y * 0.48);
    vec4 wall = texture2D(breezeSurface, uv);
    float wash = 0.44 + 0.98 * wall.r + 0.25 * wall.g;
    vec2 offset = vec2((booth.x - 0.53) / 0.69, (vBreezeWorld.y - 8.96) / 0.54);
    float centreLight = exp(-dot(offset, offset));
    float baseShadow = 0.18 + 0.82 * smoothstep(8.16, 8.68, vBreezeWorld.y);
    vec3 litClay = mix(vec3(0.028, 0.020, 0.016), vec3(0.195, 0.103, 0.047), centreLight);
    diffuseColor.rgb = litClay * wash * baseShadow;
    breezeRust = 0.0;
    breezeHeight = wall.b * 0.91;
  }
  if (abs(booth.x) < 2.65 && booth.y > 0.31 && booth.y < 0.68 &&
      abs(vBreezeWorld.y - 8.13) < 0.115) {
    vec4 timber = texture2D(breezeSurface, vec2(booth.x * 0.31, vBreezeWorld.y * 17.0));
    diffuseColor.rgb *= vec3(1.19, 0.85, 0.61) * (0.70 + timber.r * 0.52);
  }
  ${surface === "shutter" ? "breezeHeight = mix(breezeHeight, 0.5 + 0.5 * sin(vBreezeWorld.y * 83.776), 0.75);" : ""} }`;
      roughness = `roughnessFactor = mix(roughnessFactor, mix(0.78, 0.92, breezeSheet.g), breezeRust);
metalnessFactor = max(metalnessFactor * (1.0 - 0.85 * breezeRust), 0.35 * (1.0 - breezeRust));`;
    }
    if (roadReflections) albedo += `
  breezeRiser = breezeStreetRiser(vBreezeWorld, vBreezeNormal.y);
  if (breezeRiser > 0.0) {
    float seam = 1.0 - smoothstep(0.006, 0.02, abs(fract((vBreezeWorld.z + 0.15) / 0.68 + 0.5) - 0.5));
    vec3 edge = vec3(0.16, 0.142, 0.116) * (0.76 + 0.31 * breezeSheet.r * 1.5) * (1.0 - 0.45 * seam);
    diffuseColor.rgb = mix(diffuseColor.rgb, edge, breezeRiser * 0.89);
  }`;
    const detailNormal = bump > 0
      ? `normal = breezePerturb(-vViewPosition, normal, vec2(dFdx(breezeHeight), dFdy(breezeHeight)) * ${(bump * (surface === "shutter" ? 1.6 : 1)).toFixed(3)} * (1.0 - breezeWet), faceDirection);`
      : "";
    const normal = detailNormal + (roadReflections ? `
if (breezeFloor > 0.5 && vBreezeNormal.y > 0.52) {
  vec3 waterNormal = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
  float flatten = clamp(breezeStanding * 0.82 + breezeRoadFilm * 0.42, 0.0, 0.94);
  normal = normalize(mix(normal, waterNormal, flatten));
}` : "");
    const bounce = roadReflections
      ? `if (breezeFloor > 0.5 && vBreezeNormal.y > 0.52) {
          irradiance += PI * vec3(0.88, 0.78, 0.62) * (0.07 * breezeAccommodationBounce(vBreezeWorld) + 0.029 * breezeStreetFilm);
          irradiance += vec3(1.0, 0.63, 0.32) * PI * breezeFrontageBounce(vBreezeWorld);
        }
        irradiance += PI * vec3(0.91, 0.83, 0.71) * 0.115 * breezeRiser;`
      : "";
    const reflection = roadReflections
      ? `if (breezeFloor > 0.5 && vBreezeNormal.y > 0.52) {
        reflectedLight.indirectSpecular += breezeRoadReflection(vBreezeWorld, max(breezeStanding, breezeRoadFilm * 0.6), breezeSheet.g);
        reflectedLight.indirectSpecular += breezeStreetReflection(vBreezeWorld, max(breezeStanding, breezeStreetFilm * 0.53), breezeSheet.g);
      }`
      : "";
    return { declare, albedo, roughness, normal, bounce, reflection };
  }

  dispose() {
    this.disposed = true;
    Object.values(this.textures).forEach(texture => texture.dispose());
    this.detail.dispose();
    this.plasterScan.dispose();
    this.asphaltScan.dispose();
    this.asphaltRepairs.dispose();
    this.contactTimber.dispose();
    this.eventPaper.dispose();
  }
}

/**
 * The palette grade, applied to the albedo of lightmapped surfaces (not people, screens, LEDs or the
 * navigation board): saturation capped at 0.65 (keeps the pinned rust and sodium tones), magenta and cyan
 * attenuated by 70% and dimmed a little, on plaster terracotta attenuated by 85%, and on ground 60% of all chroma.
 */
export const gradeDeclare = `vec3 breezeRgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 breezeHsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}`;
/**
 * `surface`: plaster also loses terracotta (only where it is saturated enough to be terracotta), and its up-facing
 * faces are graded as ground; ground and road lose 60% of all chroma (wet charcoal, not brown).
 */
export function gradeCode(surface: SurfaceClass | null) {
  const plasterOnly = surface === "plaster", ground = surface === "ground" || surface === "road";
  return `{
  vec3 hsv = breezeRgb2hsv(sqrt(max(diffuseColor.rgb, vec3(0.0))));
  float magenta = smoothstep(0.76, 0.80, hsv.x) * (1.0 - smoothstep(0.975, 0.995, hsv.x));
  float cyan = smoothstep(0.42, 0.45, hsv.x) * (1.0 - smoothstep(0.58, 0.61, hsv.x));
  float attenuate = 0.7 * max(magenta, cyan);
  float floorFacing = ${plasterOnly ? "max(step(0.7, normalize(vBreezeNormal).y), breezeKerbBand(vBreezeWorld, normalize(vBreezeNormal)))" : "0.0"};
  float terra = ${plasterOnly ? "(1.0 - smoothstep(0.10, 0.14, hsv.x)) * step(hsv.x, 0.5) * smoothstep(0.08, 0.2, hsv.y) * (1.0 - floorFacing)" : "0.0"};
  attenuate = max(attenuate, 0.85 * terra);
  ${ground ? "attenuate = max(attenuate, 0.6);" : plasterOnly ? "attenuate = max(attenuate, 0.6 * floorFacing);" : ""}
  ${surface === "ground" ? "hsv.z *= 0.78;" : surface === "road" ? "hsv.z *= 0.85;" : plasterOnly ? "hsv.z *= mix(1.0, 0.6, floorFacing);" : ""}
  hsv.y = min(hsv.y * (1.0 - attenuate), 0.65);
  hsv.z *= (1.0 - 0.12 * magenta) * (1.0 - 0.15 * terra);
  vec3 graded = breezeHsv2rgb(hsv);
  diffuseColor.rgb = graded * graded;
}`;
}
