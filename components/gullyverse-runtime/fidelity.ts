import * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { switchedOff } from "./shop-lights";
import { deviceBudget, type Budget } from "./device-tier";
import { classifySurface, gradeCode, gradeDeclare, SurfaceLibrary, type SurfaceClass } from "./gully-materials";
import { LightPools } from "./light-pools";
import { signWearCode, signWearDeclare, signWearRoughness } from "./sign-wear";
import { booth, contactCards, holeCode, windowHole } from "./contact-booth";
import { roadReflectionCode } from "./facades";
import { PlazaReflection } from "./plaza-reflection";

const accommodationLimewash = /\/ L1 \/ faded blue-green pl$/;

/**
 * Restores Rev15Z surfaces the baked exports lost, using data extracted from the locked Blender master
 * (see docs/runtime/M2M-BLENDER-FIDELITY.md):
 *
 * - Road base colour: the export baked aggregate × RoadTint into a coarse shared atlas (~10 cm texels),
 *   which turned the fine asphalt grain into blotches. The source multiplies the tiling detail texture
 *   (RoadDetailUV) by the RoadTint vertex colours; both survive in the GLBs, so the runtime rebinds them.
 * - Object-linked world-projected artwork (three shutter murals and five supporting graffiti pieces):
 *   the exporter only read mesh-level materials, so these per-object materials were dropped. Each
 *   projection is evaluated here with the exact Blender node constants, only on its own surface.
 * - Reflection probes: Cycles panoramas rendered from the master at street level provide the specular
 *   environment the baked diffuse lightmaps cannot (wet road, galvanised metal, glass). The background
 *   stays near-black so unbuilt space fades to darkness.
 *   Lightmapped surfaces keep their baked diffuse light and take only specular from the probe.
 * - Lamp highlights: Blender light objects are invisible to camera rays, so the probes lack them. A fixed
 *   set of source lights per part of the gully drives a pool of spot lights that add specular only on
 *   lightmapped surfaces (the baked lightmap already holds their diffuse light, so it is not counted twice).
 */

type Op = [string, number, boolean];
type Chain = { axis: "X" | "Y" | "Z" | "Value" | "Alpha"; ops: Op[] };
export type ArtSpec = {
  id: string; texture: string; kind: "shutter" | "wall"; target: string;
  lo: [number, number, number]; hi: [number, number, number];
  u: Chain; v: Chain; normal: Chain & { threshold: number }; rect: { u: Chain; v: Chain } | null;
  paint: [number, number, number] | null;
};
export type Probe = { id: string; position: [number, number, number]; file: string; mobileFile: string; intensity: number };
export type SourceLight = {
  name: string; type: string; position: [number, number, number]; direction: [number, number, number];
  color: [number, number, number]; intensity: number; angle: number; penumbra: number;
};
export type FidelityData = {
  version: string;
  road: { materials: Record<string, "aggregate" | "mud">; mud: [number, number, number] };
  textures: Record<string, { file: string; mobileFile: string }>;
  arts: ArtSpec[];
  probes: Probe[];
  lights: SourceLight[];
  sky: { color: [number, number, number] };
};

const root = "/models/gullyverse/locked-rev15z-fidelity/";
const axisIndex = { X: "x", Y: "y", Z: "z" } as const;

function glslChain(chain: Chain, vector: string) {
  if (!(chain.axis in axisIndex)) throw Error(`Unsupported projection axis ${chain.axis}`);
  let expr = `${vector}.${axisIndex[chain.axis as keyof typeof axisIndex]}`;
  for (const [op, c, first] of chain.ops) {
    const k = c.toFixed(6);
    const [a, b] = first ? [expr, k] : [k, expr];
    if (op === "SUBTRACT") expr = `(${a} - ${b})`;
    else if (op === "ADD") expr = `(${a} + ${b})`;
    else if (op === "MULTIPLY") expr = `(${a} * ${b})`;
    else throw Error(`Unsupported projection operation ${op}`);
  }
  return expr;
}

/**
 * Reflections and lamp highlights stay fixed while walking (user request, 26 November 2026). Choosing the
 * nearest probe and the nearest eight lamps as the camera moved swapped reflections and highlights whenever
 * the visitor passed a shop. Instead each part of the gully has one probe and one set of lamps, and the only
 * change is at the cypher gate, inside the wall (z = -15), with half a metre of hysteresis.
 */
type Zone = { id: "lane" | "plaza"; probe: string; lights: { desktop: string[]; mobile: string[] } };
const streetLamps = ["L01 local pool", "L03 local pool", "L04 local pool", "L06 local pool"];
const standingWater = /edge pool E\d+|recessed pothole water P\d+/i;
const committeeUpperWall = /B1 \/ (?:localized render repair|mineral concrete)/i;
const zones: Zone[] = [
  { id: "lane", probe: "market-north", lights: {
    desktop: [...streetLamps, "Warm open-shop spill 1.002", "Warm open-shop spill 2.002", "Warm open-shop spill 3.002",
      "C lane-end warm doorway spill"],
    mobile: streetLamps,
  } },
  { id: "plaza", probe: "plaza", lights: {
    desktop: ["Accommodation local wall illumination", "Contact house lamp 1", "Contact house lamp 2", "Signboard practical.002",
      "C lane-end warm doorway spill", "gentle LED case spill"],
    mobile: ["Accommodation local wall illumination", "Contact house lamp 1", "Contact house lamp 2", "Signboard practical.002"],
  } },
];
const gateZ = -15;

export class Fidelity {
  data!: FidelityData;
  private textures = new Map<string, THREE.Texture>();
  private probeEnvs: { probe: Probe; env: THREE.Texture }[] = [];
  private current = -1;
  private zone: Zone | null = null;
  private lightZone: Zone | null = null;
  private disposed = false;
  readonly ready: Promise<void>;
  readonly budget: Budget;
  /** Shared procedural surfaces (gully-materials.ts), generated while the chunks download. */
  surfaces: SurfaceLibrary | null = null;
  /** Diffuse light pools for fixtures added after the bake (light-pools.ts). */
  readonly pools: LightPools;
  readonly reflection: PlazaReflection | null;
  constructor(private renderer: THREE.WebGLRenderer, private mobile: boolean, transcoderPath: string) {
    this.budget = deviceBudget(renderer.getContext());
    this.pools = new LightPools(this.budget);
    this.reflection = !mobile && this.budget.tier === "high" && renderer.extensions.has("EXT_color_buffer_float")
      ? new PlazaReflection() : null;
    this.ready = this.load(transcoderPath);
    this.ready.catch(() => {}); // Loaders fall back to the exported surfaces.
  }

  private async load(transcoderPath: string) {
    const response = await fetch(root + "fidelity.json");
    if (!response.ok) throw Error(`Could not load surface data (${response.status}).`);
    this.data = await response.json();
    if (!this.disposed) this.surfaces = new SurfaceLibrary(this.budget);
    // Lamps that are switched off give no highlights (shop-lights.ts).
    this.data.lights = this.data.lights.filter(light => !switchedOff.test(light.name));
    const ktx = new KTX2Loader().setTranscoderPath(transcoderPath).setWorkerLimit(2).detectSupport(this.renderer);
    try {
      await Promise.all(Object.entries(this.data.textures).map(async ([id, t]) => {
        const texture = await ktx.loadAsync(root + (this.mobile ? t.mobileFile : t.file));
        texture.wrapS = texture.wrapT = id === "aggregate" ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        texture.colorSpace = THREE.SRGBColorSpace;
        this.textures.set(id, texture);
      }));
    } finally { ktx.dispose(); }
    // The two probes in use (lane, then plaza) stream in afterwards, so they never delay the world.
    void this.loadProbes().catch(() => {});
  }

  private async loadProbes() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const hdr = new RGBELoader();
    try {
      const used = zones.map(zone => this.data.probes.find(probe => probe.id === zone.probe)).filter((p): p is Probe => !!p);
      for (const probe of used) {
        if (this.disposed) return;
        // 512 x 256 panoramas everywhere (128-pixel PMREM cubes): with the matte roughness floor (0.75, metals
        // 0.5) reflections sample only the blurred levels, which this size fully covers. The 1024-wide files
        // (probe.file) cost 7 MB more per visit for a difference visible only in the sharpest puddles.
        // High-class devices take the 1024-wide panoramas: the wet puddles (roughness 0.12-0.18) sample sharp levels.
        const sky = await hdr.loadAsync(root + (this.budget.sharpProbes ? probe.file : probe.mobileFile));
        if (this.disposed) { sky.dispose(); return; }
        desaturateProbe(sky);
        sky.mapping = THREE.EquirectangularReflectionMapping;
        this.probeEnvs.push({ probe, env: pmrem.fromEquirectangular(sky).texture });
        sky.dispose();
        this.current = -1;
      }
    } finally { pmrem.dispose(); }
  }

  private small: { mesh: THREE.Mesh; centre: THREE.Vector3; mask: number; far: boolean }[] = [];
  private smallChildren = -1;
  private smallEye = new THREE.Vector3(1e9, 0, 0);

  /**
   * Phones only: tiny (radius < 0.4 m), non-emissive single meshes beyond 10 m are not drawn. The market lane keeps
   * dozens of separate packets, labels and fittings; on an Adreno 642L each costs a draw call and the market approach
   * was CPU-bound on draw submission (perf pass, 3 Dec 2026). Hidden through the render layer, not `visible`, so the
   * lane culling, crowd and zone dressing (which toggle `visible`) are unaffected. Rebuilt as chunks stream in.
   */
  private cullSmall(scene: THREE.Scene, camera: THREE.Camera) {
    if (this.budget.tier !== "low") return;
    if (scene.children.length !== this.smallChildren) {
      this.smallChildren = scene.children.length;
      for (const s of this.small) s.mesh.layers.mask = s.mask;
      this.small = [];
      const sphere = new THREE.Sphere();
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh || (mesh as unknown as THREE.BatchedMesh).isBatchedMesh ||
            (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || !mesh.geometry) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        if (materials.some(m => {
          const e = (m as THREE.MeshStandardMaterial).emissive;
          return (m as THREE.MeshStandardMaterial).emissiveMap || (e && e.r + e.g + e.b > 0.01);
        })) return;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
        if (sphere.radius >= 0.4) return;
        this.small.push({ mesh, centre: sphere.center.clone(), mask: mesh.layers.mask, far: false });
      });
      this.smallEye.set(1e9, 0, 0);
    }
    if (camera.position.distanceToSquared(this.smallEye) < 0.25) return;
    this.smallEye.copy(camera.position);
    for (const s of this.small) {
      const far = s.centre.distanceToSquared(camera.position) > 100;
      if (far === s.far) continue;
      s.far = far;
      s.mesh.layers.mask = far ? 0 : s.mask;
    }
  }

  private lightPool: THREE.SpotLight[] = [];

  /** Keeps a fixed number of spot lights (no shader recompiles) on the lamps of the camera's part of the gully. */
  private updateLights(scene: THREE.Scene, camera: THREE.Camera) {
    if (!this.data?.lights?.length) return;
    if (!this.lightPool.length) {
      const count = this.budget.localLights;
      for (let i = 0; i < count; i++) {
        const light = new THREE.SpotLight(0xffffff, 0, 0, Math.PI / 2, 0.5, 2);
        light.castShadow = false;
        scene.add(light, light.target);
        this.lightPool.push(light);
      }
    }
    const zone = this.zoneFor(camera);
    if (zone === this.lightZone) return;
    this.lightZone = zone;
    const names = (this.budget.tier === "low" ? zone.lights.mobile : zone.lights.desktop).slice(0, this.budget.localLights);
    const sources = names.map(name => this.data.lights.find(light => light.name.endsWith(name))).filter((l): l is SourceLight => !!l);
    this.lightPool.forEach((light, i) => {
      const source = sources[i];
      if (!source) { light.intensity = 0; return; }
      light.position.set(...source.position);
      light.target.position.set(source.position[0] + source.direction[0], source.position[1] + source.direction[1],
        source.position[2] + source.direction[2]);
      light.target.updateMatrixWorld();
      light.color.setRGB(...source.color);
      light.intensity = source.intensity;
      light.angle = Math.min(source.angle, Math.PI / 2);
      light.penumbra = source.penumbra;
    });
  }

  /** The part of the gully the camera is in (lane or plaza), switching only across the gate wall. */
  private zoneFor(camera: THREE.Camera) {
    const z = camera.position.z, [lane, plaza] = zones;
    if (!this.zone) this.zone = z > gateZ ? lane : plaza;
    else if (this.zone === lane && z < gateZ - 0.5) this.zone = plaza;
    else if (this.zone === plaza && z > gateZ + 0.5) this.zone = lane;
    return this.zone;
  }

  /** Uses the probe of the part of the gully the camera is in for reflections. Call each frame with the camera. */
  updateEnvironment(scene: THREE.Scene, camera: THREE.Camera) {
    this.cullSmall(scene, camera);
    this.updateLights(scene, camera);
    this.pools.update(camera);
    if (!this.probeEnvs.length) return;
    const zone = this.zoneFor(camera);
    // Until its own probe has streamed in, the zone uses the other one (lane first, so it is never long).
    const found = this.probeEnvs.findIndex(({ probe }) => probe.id === zone.probe);
    const best = found >= 0 ? found : 0;
    if (best === this.current) return;
    this.current = best;
    const { env, probe } = this.probeEnvs[best];
    scene.environment = env;
    scene.environmentIntensity = probe.intensity;
    // The background stays the near-black void (set by the scene): beyond the lane ends and around the
    // map's edges the world fades into darkness, which the night-sky colour washed out (user preference).
  }

  /** Review diagnostics: which materials took road colour or artwork (private preview only). */
  readonly report: { road: string[]; arts: Record<string, string[]> } = { road: [], arts: {} };

  /** Rebinds road colour and records which artworks touch each material. Call before compiling materials. */
  prepare(sceneRoot: THREE.Object3D) {
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/runtime-preview")) {
      (window as unknown as { __breezeFidelity?: Fidelity }).__breezeFidelity = this;
    }
    sceneRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    sceneRoot.traverse((o: any) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        // Matte by default: the export left many surfaces fairly smooth, which mirrored the probes as
        // faceted chrome on the cypher balconies and polished the road. Water keeps a soft glint.
        const water = /water/i.test(m.name);
        m.userData.breezeMinRoughness = water ? 0.35 : 0.75;
        if (!water && "clearcoat" in m && m.clearcoat > 0) { m.clearcoat = 0; m.needsUpdate = true; }
        const road = this.data.road.materials[m.name];
        if (road) {
          const tint = o.geometry.getAttribute("color_1");
          if (tint) o.geometry.setAttribute("color", tint);
          m.vertexColors = true;
          if (road === "aggregate") {
            m.map = this.textures.get("aggregate")!; m.map!.channel = 1;
            m.color.setRGB(1, 1, 1);
          } else {
            m.map = null; m.color.setRGB(...this.data.road.mud);
          }
          m.userData.breezeRoad = road;
          this.report.road.push(`${o.name} :: ${m.name}`);
          m.needsUpdate = true;
        }
        box.setFromObject(o);
        // Three.js (x, y, z) -> Blender (x, -z, y)
        const lo = [box.min.x, -box.max.z, box.min.y], hi = [box.max.x, -box.min.z, box.max.y];
        // GLTFLoader sanitises node names (spaces -> "_", "/" "." ":" removed); multi-material
        // nodes become a group of primitives, so the parent carries the name.
        const names = `${o.name}|${o.parent?.name ?? ""}`;
        for (const art of this.data.arts) {
          if (!names.includes(THREE.PropertyBinding.sanitizeNodeName(art.target))) continue;
          if ([0, 1, 2].some(i => hi[i] < art.lo[i] || lo[i] > art.hi[i])) continue;
          const ids: string[] = m.userData.breezeArts ?? (m.userData.breezeArts = []);
          if (!ids.includes(art.id)) ids.push(art.id);
          (this.report.arts[art.id] ??= []).push(`${o.name} :: ${m.name}`);
        }
      }
    });
  }

  /** Program cache key suffix for a prepared material. */
  key(m: THREE.Material) {
    const arts = (m.userData.breezeArts as string[] | undefined)?.join("+") ?? "";
    const surface = this.surfaceOf(m);
    const look = `${surface && this.surfaces ? this.surfaces.key(surface) : "none"}-${this.graded(m) ? "grade" : "raw"}-${m.userData.breezeCollapsed ? "flat" : ""}`;
    const source = String(m.userData.breezeSourceName ?? m.name);
    const repair = accommodationLimewash.test(m.name) ? "-parapet-repair" : committeeUpperWall.test(source)
      ? "-team-fascia" : /Wall practical diffuser\.005/i.test(source) ? "-team-diffuser" : "";
    const water = standingWater.test(source) ? "-standing-water" : "";
    return `fid-${this.data.version}-rough${m.userData.breezeMinRoughness ?? 0.75}-${arts}-${m.userData.breezeRoad ?? ""}-${look}-${this.pools.key()}-wear${m.userData.breezeSignWear ?? ""}${m.userData.breezeHole ? `-hole${(m.userData.breezeHole as unknown[]).length}` : ""}${m.userData.breezeCounter ? "-counter" : ""}${repair}${water}`;
  }

  /** Procedural surface class of a prepared material (decided at compile time, after every restyle). */
  surfaceOf(m: THREE.Material): SurfaceClass | null {
    if (m.userData.breezeArts?.length || m.userData.runtimeDecal || m.userData.runtimeSignInk || m.userData.breezeNoGrade) return null;
    if (m.userData.breezeRoad === "aggregate") return "road";
    return classifySurface(String(m.userData.breezeSourceName ?? m.name));
  }

  /** The palette grade applies to every lightmapped surface but the navigation board and sign lettering. */
  graded(m: THREE.Material) { return !m.userData.breezeNoGrade && !m.userData.runtimeSignInk; }

  /** World position and normal varyings for projections (idempotent). */
  private worldVaryings(shader: { vertexShader: string; fragmentShader: string }) {
    if (shader.vertexShader.includes("vBreezeWorld")) return;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBreezeWorld;\nvarying vec3 vBreezeNormal;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvBreezeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvBreezeNormal = normalize(mat3(modelMatrix) * objectNormal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBreezeWorld;\nvarying vec3 vBreezeNormal;");
  }

  /** People (see person-shading.ts): full runtime lighting, only the matte roughness floor, plus the light pools. */
  patchPerson(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }, m: THREE.Material) {
    const floor = Number(m.userData.breezeMinRoughness ?? 0.75).toFixed(2);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>",
      `roughnessFactor = max(roughnessFactor, mix(${floor}, min(${floor}, 0.5), step(0.5, metalnessFactor)));\n#include <normal_fragment_begin>`);
    this.pools.patch(shader, false);
  }

  /** The Rocketbox crowd (runtime-lit standard materials): the light pools only. */
  patchCrowd(shader: { fragmentShader: string; uniforms: Record<string, { value: unknown }> }) {
    this.pools.patch(shader, false);
    // A faint ambient floor (realism rescue): with the darker night, people outside every pool still separate.
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "irradiance += vec3(0.018 * PI);\n#include <lights_fragment_end>");
  }

  /**
   * Props, steel and decals added after the bake (courtyard-dressing.ts): runtime lighting plus the light pools and,
   * optionally, a procedural surface (e.g. rust on the truss), projected in world space like the baked surfaces.
   */
  patchProp(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }, surface: SurfaceClass | null, fill = 0) {
    if (surface && this.surfaces) {
      const code = this.surfaces.shader(surface);
      shader.uniforms.breezeSurface = { value: this.surfaces.texture(surface) };
      if (code.reflection) {
        shader.uniforms.breezeAsphaltScan = { value: this.surfaces.asphaltScan };
        shader.uniforms.breezeAsphaltScanReady = this.surfaces.asphaltScanReady;
        shader.uniforms.breezeAsphaltRepairs = { value: this.surfaces.asphaltRepairs };
        shader.uniforms.breezeAsphaltRepairsReady = this.surfaces.asphaltRepairsReady;
      }
      if (surface === "plaster") {
        shader.uniforms.breezeGroundSheet = { value: this.surfaces.texture("ground") };
        shader.uniforms.breezeDetail = { value: this.surfaces.detail };
        shader.uniforms.breezePlasterScan = { value: this.surfaces.plasterScan };
        shader.uniforms.breezePlasterScanReady = this.surfaces.plasterScanReady;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${code.declare}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${code.albedo}`)
        .replace("#include <normal_fragment_begin>", `${code.roughness}\n#include <normal_fragment_begin>`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${code.normal}`);
      this.worldVaryings(shader);
    }
    this.pools.patch(shader, false);
    // The same night floor the baked surfaces get (night-look.ts), so unbaked props never crush to black.
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>",
      `irradiance += PI * vec3(0.89, 0.94, 1.0) * ${(0.022 + fill).toFixed(3)};\n#include <lights_fragment_end>`);
  }

  /** Program cache key for patchProp / patchCrowd materials. */
  propKey(surface: SurfaceClass | null, fill = 0) { return `breeze-prop-${surface && this.surfaces ? this.surfaces.key(surface) : "none"}-${this.pools.key()}-fill${fill}`; }

  patch(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }, m: THREE.Material) {
    // Baked lightmaps already hold every source light's diffuse contribution; runtime lights add specular.
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>",
      "#include <lights_fragment_end>\nreflectedLight.directDiffuse = vec3(0.0);");
    // Light pools add their diffuse through the irradiance (before lights_fragment_end, so it survives the line above).
    this.pools.patch(shader, true);
    // Roughness floor (after any artwork adjustments): plaster, concrete and asphalt stay matte, metal
    // reads as brushed rather than mirrored, water keeps a soft glint.
    const floor = Number(m.userData.breezeMinRoughness ?? 0.75).toFixed(2);
    if (m.userData.breezeCollapsed) {
      // Collapsed flat-colour materials (flat-collapse.ts): base colour arrives as vertex colour, roughness and
      // metalness as the breezeRM attribute.
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 breezeRM;\nvarying vec2 vBreezeRM;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvBreezeRM = breezeRM;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vBreezeRM;")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nroughnessFactor = vBreezeRM.x;\nmetalnessFactor = vBreezeRM.y;");
    }
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>",
      `roughnessFactor = max(roughnessFactor, mix(${floor}, min(${floor}, 0.5), step(0.5, metalnessFactor)));\n#include <normal_fragment_begin>`);
    // Procedural surface (gully-materials.ts) and the palette grade; both after the vertex colour.
    const surface = this.surfaceOf(m);
    if (surface && this.surfaces) {
      const code = this.surfaces.shader(surface);
      shader.uniforms.breezeSurface = { value: this.surfaces.texture(surface) };
      if (code.reflection) {
        shader.uniforms.breezeAsphaltScan = { value: this.surfaces.asphaltScan };
        shader.uniforms.breezeAsphaltScanReady = this.surfaces.asphaltScanReady;
        shader.uniforms.breezeAsphaltRepairs = { value: this.surfaces.asphaltRepairs };
        shader.uniforms.breezeAsphaltRepairsReady = this.surfaces.asphaltRepairsReady;
      }
      if (surface === "plaster") {
        shader.uniforms.breezeGroundSheet = { value: this.surfaces.texture("ground") };
        shader.uniforms.breezeDetail = { value: this.surfaces.detail };
        shader.uniforms.breezePlasterScan = { value: this.surfaces.plasterScan };
        shader.uniforms.breezePlasterScanReady = this.surfaces.plasterScanReady;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${code.declare}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${code.albedo}`)
        .replace("#include <normal_fragment_begin>", `${code.roughness}\n#include <normal_fragment_begin>`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${code.normal}`);
      if (code.reflection) {
        this.reflection?.patch(shader,
          "smoothstep(0.45, 0.86, breezeStanding) * breezeFloor * step(0.52, vBreezeNormal.y)", "breezeSheet.g");
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <lights_fragment_end>", `${code.bounce}\n#include <lights_fragment_end>\n${code.reflection}`,
        );
      }
      // After the declarations: the varyings land directly below #include <common>, ahead of the code that reads them.
      this.worldVaryings(shader);
    }
    if (this.graded(m)) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${gradeDeclare}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${gradeCode(surface)}`);
    }
    if (accommodationLimewash.test(m.name)) {
      // Blend the brick stencil in the L1 albedo atlas into nearby limewash. The world-space bounds are the same
      // on desktop and mobile, and the existing runoff and lightmap still read over the repaired surface.
      this.worldVaryings(shader);
      const mapFragment = THREE.ShaderChunk.map_fragment.replace("diffuseColor *= sampledDiffuseColor;", `
        vec2 parapetDelta = vBreezeWorld.xz - vec2(-15.68, -20.98);
        float alongWall = dot(parapetDelta, vec2(0.3214, -0.947));
        float offWall = dot(parapetDelta, vec2(0.947, 0.3214));
        vec2 repairBounds = vec2(alongWall / 0.69, (vBreezeWorld.y - 10.85) / 0.42);
        float repair = (1.0 - smoothstep(0.81, 1.21, length(repairBounds))) * (1.0 - smoothstep(0.03, 0.12, abs(offWall)));
        if (repair > 0.0) {
          vec2 limewashUv = vMapUv - vec2(0.114, 0.0);
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D(map, limewashUv).rgb, repair);
        }
        // The old color bake has isolated dark stains along the balcony fascia. Lift the darkest pigment while
        // leaving the lightmap's shadows intact, so the coping runoff remains the dominant pattern.
        float parapetFace = smoothstep(-6.7, -5.95, alongWall) * (1.0 - smoothstep(0.78, 1.5, alongWall));
        parapetFace *= (1.0 - smoothstep(0.095, 0.24, abs(offWall))) *
          smoothstep(10.23, 10.49, vBreezeWorld.y) * (1.0 - smoothstep(11.36, 11.55, vBreezeWorld.y));
        float pigment = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        sampledDiffuseColor.rgb += vec3(0.058, 0.052, 0.042) * parapetFace * (1.0 - smoothstep(0.11, 0.39, pigment));
        diffuseColor *= sampledDiffuseColor;
      `);
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", mapFragment);
    }
    const source = String(m.userData.breezeSourceName ?? m.name);
    if (committeeUpperWall.test(source)) {
      // Rebalance the dark triangles baked into the measured east balcony face above the mural.
      this.worldVaryings(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
          float muralFascia = (1.0 - smoothstep(0.014, 0.072, abs(vBreezeWorld.x - 15.4785))) *
            smoothstep(-36.15, -35.20, vBreezeWorld.z) * (1.0 - smoothstep(-28.55, -27.96, vBreezeWorld.z)) *
            smoothstep(12.93, 13.14, vBreezeWorld.y) * (1.0 - smoothstep(13.99, 14.13, vBreezeWorld.y));
          float streak = sin(vBreezeWorld.z * 7.4) * 0.061 + sin(vBreezeWorld.z * 17.8 + vBreezeWorld.y * 1.7) * 0.027;
          vec3 repairedRender = vec3(0.112, 0.079, 0.057) * (0.89 + streak);
          diffuseColor.rgb = mix(diffuseColor.rgb, repairedRender, muralFascia * 0.93);
          float upperCourtyard = smoothstep(11.18, 12.25, vBreezeWorld.y) *
            smoothstep(14.25, 15.16, vBreezeWorld.x) * smoothstep(-40.0, -37.7, vBreezeWorld.z) *
            (1.0 - smoothstep(-25.2, -22.8, vBreezeWorld.z));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.55, 0.62, 0.72), upperCourtyard);`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse,
            diffuseColor.rgb * vec3(0.44, 0.36, 0.30), muralFascia * 0.94);`);
    }
    if (/Wall practical diffuser\.005/i.test(source)) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vec3(0.19, 0.16, 0.12);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vec3(0.037, 0.018, 0.009);");
    }
    // Openings cut in the shader (contact-booth.ts): the contact window through the facade, the accommodation doorway.
    // The contact window is cut out of the facade geometry (zone-dressing.ts) where it can be, so those materials carry
    // `breezeCounter` (the counter finish below) without a hole: a `discard` costs early depth rejection on the whole wall.
    const hole = m.userData.breezeHole as number[] | number[][] | undefined;
    const counter = m.userData.breezeCounter === true ||
      !!hole && (hole === windowHole || (Array.isArray(hole[0]) && (hole as number[][]).includes(windowHole)));
    if (hole || counter) {
      if (hole) shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${holeCode(hole)}`);
      this.worldVaryings(shader);
      if (this.surfaces && counter) {
        shader.uniforms.breezeCounterFinish = { value: this.surfaces.detail };
        shader.uniforms.breezeContactTimber = { value: this.surfaces.contactTimber };
        shader.uniforms.breezeContactTimberReady = this.surfaces.contactTimberReady;
        const [tx, tz, nx, nz, left, right, bottom, top] = windowHole.map(value => value.toFixed(4));
        const cardShadows = contactCards.map(([offset]) => `{
          float cardEdge = length(max(abs(vec2(contactU - ${(booth.mid + offset).toFixed(4)}, contactDepth + 21.590)) -
            vec2(0.047, 0.054), 0.0));
          contactCardShadow = max(contactCardShadow, 1.0 - smoothstep(0.000, 0.021, cardEdge));
        }`).join("\n");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform sampler2D breezeCounterFinish;\nuniform sampler2D breezeContactTimber;\nuniform float breezeContactTimberReady;")
          .replace("#include <color_fragment>", `#include <color_fragment>
            float contactU = dot(vBreezeWorld.xz, vec2(${tx}, -(${tz})));
            float contactDepth = dot(vBreezeWorld.xz, vec2(${nx}, -(${nz})));
            float contactY = vBreezeWorld.y;
            float contactWear = 0.0, contactRelief = 0.0, contactPaint = 0.0;
            if (contactDepth > -22.14 && contactDepth < -21.43 && contactY > 8.02 && contactY < 9.54 &&
                contactU > ${left} - 0.14 && contactU < ${right} + 0.14) {
              float fromSide = min(abs(contactU - ${left}), abs(contactU - ${right}));
              float fromSill = min(abs(contactY - ${bottom}), abs(contactY - ${top}));
              float edge = 1.0 - smoothstep(0.023, 0.16, min(fromSide, fromSill));
              vec4 finish = texture2D(breezeCounterFinish, vec2(contactU, contactY) * vec2(2.0, 3.4));
              float streak = smoothstep(0.58, 0.85, texture2D(breezeCounterFinish, vec2(contactU * 4.3, contactY * 0.64)).r);
              float chip = smoothstep(0.57, 0.82, finish.r + 0.16 * edge) * (0.48 + 0.51 * edge);
              contactPaint = smoothstep(0.0, 0.55, edge + fromSill * 0.16) * (1.0 - smoothstep(-21.67, -21.43, contactDepth));
              contactWear = chip * contactPaint;
              contactRelief = contactPaint * (0.40 * finish.b - 0.16 * chip);
              diffuseColor.rgb *= 0.84 + 0.26 * finish.r - streak * 0.36 * contactPaint;
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.126, 0.080, 0.049) * (0.65 + finish.g), contactWear * 0.72);
            }
            if (contactDepth > -21.94 && contactDepth < -21.43 && abs(contactY - 8.13) < 0.15 &&
                contactU > ${left} - 0.18 && contactU < ${right} + 0.18) {
              float acrossGrain = (contactDepth + 21.73) * 24.0 + (contactY - 8.13) * 26.0;
              vec4 wornEdge = texture2D(breezeCounterFinish, vec2(contactU * 0.66, acrossGrain));
              float grainWave = acrossGrain + 0.16 * sin(contactU * 3.3) + 0.072 * sin(contactU * 9.8);
              float thinGrain = sin(grainWave * 6.3 + wornEdge.b * 1.9);
              float pores = smoothstep(0.48, 0.81,
                texture2D(breezeCounterFinish, vec2(contactU * 2.5, grainWave * 0.72)).a + thinGrain * 0.20);
              float plankAcross = (contactDepth + 21.73) * (abs(vBreezeNormal.y) > 0.55 ? 1.55 : 0.21) +
                (contactY - 8.13) * (abs(vBreezeNormal.y) > 0.55 ? 0.21 : 2.85);
              float timberScan = texture2D(breezeContactTimber, vec2(contactU / 1.2, plankAcross)).r;
              float fibres = (timberScan - 0.29) * breezeContactTimberReady;
              float fibre = 0.71 + wornEdge.r * 0.57 + 0.065 * thinGrain - 0.18 * pores + fibres * 3.20;
              float trimMask = 1.0 - smoothstep(0.11, 0.15, abs(contactY - 8.13));
              float chippedEdge = smoothstep(0.57, 0.87, wornEdge.r + wornEdge.b * 0.16);
              vec3 wornWood = vec3(0.139, 0.083, 0.045) * fibre;
              wornWood *= mix(0.38, 1.0, smoothstep(7.99, 8.13, contactY));
              diffuseColor.rgb = mix(diffuseColor.rgb, wornWood, trimMask * (0.57 + 0.23 * chippedEdge));
              if (vBreezeNormal.y > 0.57 && contactDepth > -21.72 && contactDepth < -21.50) {
                float contactCardShadow = 0.0;
                ${cardShadows}
                diffuseColor.rgb *= 1.0 - contactCardShadow * 0.42;
              }
              contactRelief += trimMask * (wornEdge.b * 0.58 + 0.068 * thinGrain - pores * 0.18 + fibres * 1.38);
              contactPaint = max(contactPaint, trimMask * 0.48);
              contactWear = max(contactWear, chippedEdge * trimMask * 0.65);
            }
            float apron = smoothstep(7.98, 8.02, contactY) * (1.0 - smoothstep(8.08, 8.12, contactY));
            apron *= (1.0 - smoothstep(0.045, 0.12, abs(contactDepth + 21.49))) *
              smoothstep(${left} - 0.16, ${left}, contactU) * (1.0 - smoothstep(${right}, ${right} + 0.16, contactU));
            if (apron > 0.005) {
              vec4 scuffs = texture2D(breezeCounterFinish, vec2(contactU * 1.46, contactY * 22.0));
              float abrasion = smoothstep(0.54, 0.82, scuffs.r);
              diffuseColor.rgb *= mix(1.0, 0.66 + 0.23 * scuffs.r + 0.48 * abrasion, apron);
              contactRelief += apron * (0.54 * scuffs.b - 0.12 * abrasion);
              contactPaint = max(contactPaint, apron * 0.68);
              contactWear = max(contactWear, apron * abrasion);
            }
            float underLedge = (1.0 - smoothstep(0.015, 0.15, abs(contactY - 8.01))) *
              smoothstep(${left} - 0.18, ${left}, contactU) * (1.0 - smoothstep(${right}, ${right} + 0.18, contactU)) *
              smoothstep(-22.13, -22.03, contactDepth) * (1.0 - smoothstep(-21.62, -21.40, contactDepth));
            float upperBalcony = smoothstep(10.18, 10.64, contactY) * (1.0 - smoothstep(11.78, 12.32, contactY));
            upperBalcony *= smoothstep(-21.3, -18.3, contactU) * (1.0 - smoothstep(-12.4, -9.7, contactU));
            upperBalcony *= smoothstep(-23.2, -22.5, contactDepth) * (1.0 - smoothstep(-20.5, -19.6, contactDepth));
            float rearRail = (1.0 - smoothstep(0.016, 0.043, abs(contactY - 8.444))) *
              (1.0 - smoothstep(0.017, 0.035, abs(contactDepth + 21.94))) *
              smoothstep(${left} - 0.04, ${left} + 0.12, contactU) * (1.0 - smoothstep(${right} - 0.12, ${right} + 0.04, contactU));
            float jambShade = exp(-min(abs(contactU - ${left}), abs(contactU - ${right})) * 13.0) *
              smoothstep(8.11, 8.29, contactY) * (1.0 - smoothstep(9.28, 9.46, contactY)) *
              smoothstep(-22.14, -22.03, contactDepth) * (1.0 - smoothstep(-21.74, -21.54, contactDepth));
            vec4 leaks = texture2D(breezeCounterFinish, vec2(contactU * 3.2 + 0.41, contactY * 0.36));
            float tightLip = underLedge * (0.62 + 0.38 * leaks.r);
            float lowRail = 1.0 - smoothstep(7.69, 8.04, contactY);
            float deposit = lowRail * smoothstep(0.49, 0.72, leaks.r) * (0.27 + 0.73 * leaks.b);
            diffuseColor.rgb *= 1.0 - underLedge * deposit * 0.24;
            diffuseColor.rgb *= (1.0 - tightLip * 0.76) * (1.0 - 0.55 * upperBalcony) *
              (1.0 - 0.45 * rearRail) * (1.0 - 0.43 * jambShade);`)
          .replace("#include <normal_fragment_begin>", `roughnessFactor = mix(roughnessFactor,
            0.37 + 0.45 * contactWear, contactPaint * 0.82);\n#include <normal_fragment_begin>`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
            normal = normalize(normal - vec3(dFdx(contactRelief), dFdy(contactRelief), 0.0) * 0.76);`);
      }
    }
    if (standingWater.test(source)) {
      this.worldVaryings(shader);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${roadReflectionCode()}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          float waterRipple = 0.5 + 0.18 * sin(dot(vBreezeWorld.xz, vec2(7.23, -5.43))) *
            sin(dot(vBreezeWorld.xz, vec2(4.76, 8.25)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.028, 0.023, 0.019), 0.93);`)
        .replace("#include <normal_fragment_begin>", `
          roughnessFactor = 0.056 + waterRipple * 0.027;
          metalnessFactor = 0.16;
          #include <normal_fragment_begin>`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= 0.23;
          reflectedLight.indirectSpecular *= 1.53;
          reflectedLight.indirectSpecular += breezeStreetReflection(vBreezeWorld, 1.0, waterRipple)
            + 0.36 * breezeWaterWallBounce(vBreezeWorld, waterRipple);`);
    }
    if (standingWater.test(source)) this.reflection?.patch(shader, "1.0", "waterRipple");
    // Weathered sign paint (sign-wear.ts): the navigation board's panels and lettering.
    const wear = m.userData.breezeSignWear as "paint" | "ink" | undefined;
    if (wear) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${signWearDeclare}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${signWearCode(wear)}`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${signWearRoughness}`);
      this.worldVaryings(shader);
    }
    const arts = ((m.userData.breezeArts as string[] | undefined) ?? [])
      .map(id => this.data.arts.find(a => a.id === id)!).filter(Boolean);
    if (!arts.length) return;
    this.worldVaryings(shader);
    const samplers = [...new Set(arts.map(a => a.texture))];
    samplers.forEach(t => { shader.uniforms[`breezeArt_${t.replace(/-/g, "_")}`] = { value: this.textures.get(t) }; });
    const body = arts.map(a => {
      const s = `breezeArt_${a.texture.replace(/-/g, "_")}`;
      const inside = `step(vec3(${a.lo.map(v => v.toFixed(3)).join(",")}), bw) * step(bw, vec3(${a.hi.map(v => v.toFixed(3)).join(",")}))`;
      const rect = a.rect ? (() => {
        const ru = glslChain(a.rect.u, "bw"), rv = glslChain(a.rect.v, "bw");
        return `* step(0.0, ${ru}) * step(${ru}, 1.0) * step(0.0, ${rv}) * step(${rv}, 1.0)`;
      })() : "";
      const facing = `step(${a.normal.threshold.toFixed(6)} + 1e-6, ${glslChain(a.normal, "bn")})`;
      const lines = [
        `{ vec3 inBox = ${inside};`,
        `  vec2 uv = vec2(${glslChain(a.u, "bw")}, 1.0 - ${glslChain(a.v, "bw")});`,
        `  vec4 art = texture2D(${s}, uv);`,
        `  float m = art.a * inBox.x * inBox.y * inBox.z * ${facing} ${rect};`,
      ];
      if (a.kind === "shutter") {
        // Blender: enamel paint under the mural, metallic 0.32 where bare, roughness 0.7 -> 0.82 under paint.
        lines.push(`  float onShutter = inBox.x * inBox.y * inBox.z * ${facing};`,
          `  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(${a.paint!.map(v => v.toFixed(4)).join(",")}), art.rgb, art.a), onShutter);`,
          `  breezeShutter = max(breezeShutter, onShutter); breezePaint = max(breezePaint, m); }`);
      } else {
        lines.push(`  diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, m * 0.95); breezePaint = max(breezePaint, m); }`);
      }
      return lines.join("\n");
    }).join("\n");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${samplers.map(t => `uniform sampler2D breezeArt_${t.replace(/-/g, "_")};`).join("\n")}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
float breezeShutter = 0.0, breezePaint = 0.0;
{
  vec3 bw = vec3(vBreezeWorld.x, -vBreezeWorld.z, vBreezeWorld.y);
  vec3 bn = normalize(vec3(vBreezeNormal.x, -vBreezeNormal.z, vBreezeNormal.y));
${body}
}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, mix(0.7, 0.82, breezePaint), breezeShutter);
roughnessFactor = mix(roughnessFactor, 0.82, breezePaint * (1.0 - breezeShutter));`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.32 * (1.0 - breezePaint), breezeShutter);
metalnessFactor *= 1.0 - breezePaint * (1.0 - breezeShutter);`);
  }

  dispose() {
    this.disposed = true;
    this.lightPool.forEach(light => { light.removeFromParent(); light.target.removeFromParent(); light.dispose(); });
    this.textures.forEach(t => t.dispose());
    this.probeEnvs.forEach(p => p.env.dispose());
    this.surfaces?.dispose();
    this.reflection?.dispose();
  }
}

/**
 * The probes were rendered with the old saturated magenta screen glow; the wet puddles mirrored it as lavender.
 * Reflections keep 35% of their chroma (night palette: charcoal, sodium, one cool accent), and their highlights
 * are compressed. Works on the
 * loader's half-float (or float) RGB(A) data in place, before the PMREM is built.
 */
function desaturateProbe(texture: THREE.DataTexture) {
  const data = texture.image.data as unknown as Uint16Array | Float32Array | null;
  if (!data) return;
  const half = data instanceof Uint16Array;
  const read = (i: number) => half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i];
  const write = (i: number, v: number) => { data[i] = half ? THREE.DataUtils.toHalfFloat(v) : v; };
  const stride = texture.format === THREE.RGBAFormat ? 4 : 3;
  for (let i = 0; i + 2 < data.length; i += stride) {
    const r = read(i), g = read(i + 1), b = read(i + 2), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Highlights above 1.5 are compressed (x0.3), so wet ground does not mirror bright sky patches as white.
    const k = l > 1.5 ? (1.5 + (l - 1.5) * 0.3) / l : 1;
    write(i, (l + (r - l) * 0.35) * k); write(i + 1, (l + (g - l) * 0.35) * k); write(i + 2, (l + (b - l) * 0.35) * k);
  }
  texture.needsUpdate = true;
}

/** The lightmap supplies baked diffuse light; the probe adds only reflections. */
export const specularOnlyEnvironment = (chunk: string) =>
  chunk.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "");
