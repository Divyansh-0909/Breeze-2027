import { Box3, Mesh, MeshStandardMaterial, TextureLoader, Vector3, type Object3D, type Texture } from "three";
import source from "@/public/models/gullyverse/locked-rev15z-team/manifest.json";
import { lookAtPose } from "../immersive/world";
import { fitWallView } from "./cypher-wall-view";
import walkSpace from "./cypher-walk-space.json";
import type { SurfaceLibrary } from "./gully-materials";

const assetPath = "/models/gullyverse/locked-rev15z-team/";
export const teamSlides = source.slides;
const first = teamSlides[0];
const centre = first.centre as [number, number, number];
const muralHeightScale = 0.90;
export const teamMuralCentre = [centre[0], centre[1] + first.heightM * (1 - muralHeightScale) / 2, centre[2]] as const;
const maxWidth = Math.max(...teamSlides.map(slide => slide.widthM));
const distance = 5.726;
const viewingPosition = [centre[0] - distance, centre[1] + 0.23, centre[2]] as const;
export const teamFocus = lookAtPose(viewingPosition, [centre[0], viewingPosition[1], centre[2]]);

export function teamView(width: number, height: number, position: readonly number[]) {
  return fitWallView(width, height, position, teamMuralCentre, maxWidth, first.heightM * muralHeightScale);
}

export function teamIndex(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) return 0;
  const index = Number(value);
  return index < teamSlides.length ? index : 0;
}

export function nextTeam(index: number, direction: -1 | 1) {
  return (index + direction + teamSlides.length) % teamSlides.length;
}

export type TeamDisplay = { index: number; status: "ready" | "loading" | "error" };
export const defaultTeam: TeamDisplay = { index: 0, status: "ready" };

export function mountTeamCarousel(plaza: Object3D, surfaces?: SurfaceLibrary | null) {
  const matches: Mesh[] = [];
  plaza.traverse(object => {
    if (object instanceof Mesh && object.visible && object.userData.artKind === "mural-composition" &&
        object.userData.carouselSlide === 0) matches.push(object);
  });
  const [mesh] = matches;
  if (matches.length !== 1 || !(mesh.material instanceof MeshStandardMaterial) || !mesh.material.map ||
      source.sourceSHA256 !== walkSpace.sourceSHA256) return null;

  const original = mesh.material;
  const originalMap = original.map;
  const position = mesh.position.z;
  const scale = mesh.scale.z;
  mesh.updateWorldMatrix(true, false);
  const bounds = new Box3().setFromObject(mesh, true);
  const anchor = bounds.getCenter(new Vector3());
  // Both plaza export tiers use the same wall-aligned quad. The fallback export
  // keeps absolute coordinates in the vertices instead of centring its node.
  if (anchor.distanceTo(new Vector3(...centre)) > 0.002 || Math.abs(bounds.max.z - bounds.min.z - first.widthM) > 0.002 ||
      Math.abs(bounds.max.y - bounds.min.y - first.heightM) > 0.002 || Math.abs(bounds.max.x - bounds.min.x) > 0.002 ||
      mesh.quaternion.angleTo(mesh.quaternion.clone().identity()) > 0.0001 || scale === 0) return null;
  const pivot = mesh.worldToLocal(anchor);
  const originalY = mesh.position.y, originalHeight = mesh.scale.y;
  mesh.scale.y = originalHeight * muralHeightScale;
  mesh.position.y += teamMuralCentre[1] - centre[1] + pivot.y * (originalHeight - mesh.scale.y);
  // Full colour (user request): the mural is exempt from the night palette grade (fidelity.ts), as painted.
  if (!original.userData.breezeNoGrade) { original.userData.breezeNoGrade = true; original.needsUpdate = true; }
  const loader = new TextureLoader();
  function paintedMaterial() {
    const material = original.clone();
    material.customProgramCacheKey = () => original.customProgramCacheKey() + (surfaces ? "-mural-substrate" : "");
    material.onBeforeCompile = (shader, renderer) => {
      original.onBeforeCompile(shader, renderer);
      if (!surfaces) return;
      shader.uniforms.muralSubstrate = { value: surfaces.detail };
      shader.uniforms.muralPlasterScan = { value: surfaces.plasterScan };
      shader.uniforms.muralPlasterScanReady = surfaces.plasterScanReady;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vMuralWall;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvMuralWall = (modelMatrix * vec4(transformed, 1.0)).zy;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vMuralWall;\nuniform sampler2D muralSubstrate;\nuniform sampler2D muralPlasterScan;\nuniform float muralPlasterScanReady;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec4 muralGrain = texture2D(muralSubstrate, vMuralWall * 2.0);
          vec4 muralPores = texture2D(muralSubstrate, vMuralWall * 7.2 + vec2(0.51, 0.11));
          float muralNear = 1.0 - smoothstep(2.35, 5.5, length(vViewPosition));
          vec4 muralPlaster = texture2D(muralSubstrate, vMuralWall * vec2(0.47, 0.30) + vec2(0.2, 0.4));
          float rain = smoothstep(0.34, 0.80, muralPlaster.r) * (1.0 - smoothstep(9.9, 11.1, vMuralWall.y));
          float mineralScan = texture2D(muralPlasterScan, vMuralWall / 1.4 + vec2(0.31, 0.13)).r;
          float mineralRelief = (mineralScan - 0.648) * muralPlasterScanReady;
          float trowel = texture2D(muralSubstrate, vMuralWall * vec2(0.69, 1.13)).b - 0.54;
          vec2 crackOrigin = vMuralWall - vec2(-34.70, 8.67);
          float crackDrift = crackOrigin.x + 0.28 * crackOrigin.y +
            0.032 * sin(crackOrigin.y * 21.0) + 0.014 * cos(crackOrigin.y * 48.0);
          float wallCrack = (1.0 - smoothstep(0.0015, 0.010, abs(crackDrift))) *
            smoothstep(-0.49, -0.38, crackOrigin.y) * (1.0 - smoothstep(0.38, 0.78, crackOrigin.y));
          vec2 fineCrack = vMuralWall - vec2(-34.38, 8.04);
          float crackBend = fineCrack.x - fineCrack.y * 0.44 + sin(fineCrack.y * 12.1) * 0.027 + sin(fineCrack.y * 34.7) * 0.011;
          float hairline = (1.0 - smoothstep(0.0017, 0.008, abs(crackBend))) *
            smoothstep(-0.44, -0.34, fineCrack.y) * (1.0 - smoothstep(0.25, 0.58, fineCrack.y));
          float branchBend = fineCrack.x + fineCrack.y * 0.74 + 0.023 * sin(fineCrack.y * 32.6) - 0.16;
          float branch = (1.0 - smoothstep(0.001, 0.005, abs(branchBend))) *
            smoothstep(0.04, 0.13, fineCrack.y) * (1.0 - smoothstep(0.32, 0.37, fineCrack.y));
          float paintFracture = max(hairline, branch * 0.73);
          float muralTone = (muralGrain.r * 1.5 - 1.0) * 1.04 + (muralGrain.a - 0.86) * 0.46;
          float muralPigment = smoothstep(0.08, 0.20, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b)
            - min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b));
          vec2 brush = mat2(0.89, -0.46, 0.46, 0.89) * vMuralWall;
          vec4 paintFibre = texture2D(muralSubstrate, brush * vec2(14.5, 3.1) + vec2(0.61, 0.18));
          float pigmentBreak = muralPigment * smoothstep(0.19, 0.69, muralPlaster.r) *
            (1.0 - smoothstep(0.27, 0.53, muralPores.r)) * (0.35 + paintFibre.b * 0.65);
          float pinholes = (1.0 - smoothstep(0.33, 0.51, muralPores.a)) * muralPigment;
          vec2 fromLamp = (vMuralWall - vec2(-30.27, 10.55)) / vec2(1.68, 1.65);
          fromLamp.x += 0.20 * fromLamp.y;
          float lampWash = exp(-dot(fromLamp, fromLamp));
          float leftShade = 1.0 - smoothstep(-33.9, -31.55, vMuralWall.x);
          float exposedPlaster = (1.0 - smoothstep(0.40, 0.61, mineralScan)) * smoothstep(0.42, 0.76, muralPlaster.r) * muralPlasterScanReady;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.149, 0.102), exposedPlaster * (0.37 + 0.38 * muralPigment));
          vec3 wallLayers = texture2D(muralPlasterScan, vMuralWall / 5.4 + vec2(0.28, 0.19)).rgb;
          float dampPeeling = (1.0 - smoothstep(0.565, 0.726, wallLayers.g)) * muralPlasterScanReady;
          float flake = dampPeeling * (1.0 - smoothstep(0.44, 0.62, mineralScan)) * (1.0 - 0.85 * muralPigment);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.159, 0.105) * (0.42 + mineralScan), flake * 0.29);
          diffuseColor.rgb *= mix(1.0, 0.48 + wallLayers.g * 0.91, muralPlasterScanReady * 0.18);
          float dampSeam = (1.0 - smoothstep(7.60, 8.30, vMuralWall.y)) * (0.10 + 0.27 * muralPores.r);
          diffuseColor.rgb *= (0.88 - rain * 0.24 - dampSeam) *
            (1.0 + muralTone * muralNear) * clamp(1.0 + 2.24 * mineralRelief * (0.52 + 0.48 * muralNear), 0.64, 1.35);
          diffuseColor.rgb *= mix(vec3(0.53, 0.56, 0.62), vec3(1.22, 1.01, 0.74), lampWash);
          diffuseColor.rgb *= 1.0 - 0.24 * leftShade * smoothstep(8.55, 10.15, vMuralWall.y);
          float underEave = 1.0 - smoothstep(0.0, 0.74, (11.22 - vMuralWall.y));
          diffuseColor.rgb *= (1.0 + trowel * 0.55 - wallCrack * 0.44 - paintFracture * 0.57) * (1.0 - 0.31 * underEave);
          float abrasion = (pigmentBreak * 0.40 + pinholes * 0.16) * (0.38 + muralNear * 0.62);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.31, 0.257, 0.193) * (0.73 + mineralScan * 0.39), abrasion);
          diffuseColor.rgb *= 1.0 + (paintFibre.r - 0.56) * muralPigment * muralNear * 0.22;`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          float paintedRoughness = mix(0.79 + 0.15 * muralPores.g, 0.54 + 0.19 * muralPores.g + mineralRelief * 0.34, muralPigment);
          roughnessFactor = mix(roughnessFactor, paintedRoughness, 0.82 * muralNear);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float plasterRelief = muralGrain.b * 0.85 + muralPores.b * 0.54 - pinholes * 0.16 + mineralRelief * 0.91 + trowel * 0.36 - wallCrack * 0.21 - pigmentBreak * 0.37 - paintFracture * 0.34;
          vec2 muralBump = vec2(dFdx(plasterRelief), dFdy(plasterRelief));
          normal = normalize(normal - vec3(muralBump * (2.25 * muralNear), 0.0));`);
    };
    return material;
  }
  const painted = surfaces ? paintedMaterial() : original;
  const alternate = paintedMaterial();
  mesh.material = painted;
  let current = 0;
  let replacement: Texture | null = null;
  let disposed = false;

  function display(index: number, texture: Texture | null) {
    const width = teamSlides[index].widthM / first.widthM;
    mesh.scale.z = scale * width;
    mesh.position.z = position + pivot.z * scale * (1 - width);
    if (texture) {
      alternate.map = texture;
      mesh.material = alternate;
    } else {
      mesh.material = painted;
      alternate.map = null;
    }
    replacement?.dispose();
    replacement = texture;
    current = index;
  }

  return {
    get index() { return current; },
    async show(index: number, signal: AbortSignal) {
      if (disposed || current === index) return;
      const file = teamSlides[index].file;
      if (!file) {
        display(index, null);
        return;
      }
      const response = await fetch(assetPath + file, { signal });
      if (!response.ok) throw Error("Could not load the mural.");
      const blob = await response.blob();
      signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      try {
        const texture = await loader.loadAsync(url);
        if (disposed || signal.aborted) {
          texture.dispose();
          return;
        }
        texture.colorSpace = originalMap.colorSpace;
        texture.flipY = originalMap.flipY;
        texture.anisotropy = originalMap.anisotropy;
        display(index, texture);
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    dispose() {
      disposed = true;
      display(0, null);
      mesh.position.y = originalY;
      mesh.scale.y = originalHeight;
      mesh.material = original;
      if (surfaces) painted.dispose();
      alternate.dispose();
    },
  };
}
