import * as THREE from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";

/**
 * Camera finishing pass (docs/runtime/REALISM-RESCUE-PLAN.md). The scene renders linear (no tone mapping) into a
 * half-float target, then one full-screen triangle tone-maps it once with the renderer's own operator (AgX) and adds
 * what a night camera adds: a soft halation around highlights (light bleeding into the air), a 1.5 px chroma offset
 * toward the frame edges, fine low-light grain and a light vignette (GTA look: the vignette is a DOM layer, .gully-vignette). One extra draw call. `gtaFx` adds lit depth haze,
 * skyglow, mip-chain bloom and distance blur on desktop. Phones keep the screen-space veil and fewer halation taps.
 *
 * The scene's programs must be compiled for the target (their tone-mapping define differs from the screen's):
 * `ReadinessGate` binds `target` around compileAsync.
 */
export class FinishingPass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2();
  private time = 0;
  private ao?: GTAOPass;

  constructor(gl: THREE.WebGLRenderer, phone: boolean, gtaFx = true) {
    gl.getDrawingBufferSize(this.size);
    this.target = new THREE.WebGLRenderTarget(this.size.x, this.size.y, {
      // 2x MSAA everywhere (desktop was 4x: ~0.5 ms at 1080p for a small edge gain).
      type: THREE.HalfFloatType, samples: 2, depthBuffer: true, colorSpace: THREE.LinearSRGBColorSpace,
    });
    if (!phone) this.target.depthTexture = new THREE.DepthTexture(this.size.x, this.size.y, THREE.UnsignedIntType);
    // Phones get the mip chain too for the GTA look (smooth bloom; the low-tier target is small: ~0.3 Mpx).
    const mips = !phone || gtaFx;
    this.target.texture.generateMipmaps = mips;
    this.target.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    this.material = new THREE.ShaderMaterial({
      name: "Breeze finishing pass",
      uniforms: { aoFrame: { value: null }, depthFrame: { value: this.target.depthTexture }, projectionInverse: { value: new THREE.Matrix4() }, worldFromView: { value: new THREE.Matrix4() }, frame: { value: this.target.texture }, texel: { value: new THREE.Vector2(1 / this.size.x, 1 / this.size.y) }, time: { value: 0 }, atmosphereAmount: { value: 1 } },
      // Phones: lighter grain (a small screen shows it as static on the floor).
      defines: { GTAFX: gtaFx ? 1 : 0, METER: phone ? 0 : 1, TAPS: phone ? 4 : 6, GRAIN: phone ? "0.022" : "0.036" },
      vertexShader: `varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D frame;
uniform sampler2D aoFrame, depthFrame;
uniform mat4 projectionInverse, worldFromView;
uniform vec2 texel;
uniform float time;
// 1 at walking height, 0 over the aerial map (its 50 m view would vanish into the street-level haze and blur).
uniform float atmosphereAmount;
varying vec2 vUv;
#if GTAFX == 1 && METER == 0
// Linear colour of the screen-space night veil on phones.
const vec3 hazeColour = vec3(0.050, 0.034, 0.030);
#endif
#if GTAFX == 1
float hazeVisibility(float sourceY, vec3 sourceColour) {
  float sourcePeak = max(sourceColour.r, max(sourceColour.g, sourceColour.b));
  return 1.0 - (2.0 / 3.0) * smoothstep(0.06, 0.18, max(sourceY, 0.50 * sourcePeak));
}

float bloomVisibility(float sourceY, vec3 sourceColour) {
  float sourcePeak = max(sourceColour.r, max(sourceColour.g, sourceColour.b));
  float sourceProtection = smoothstep(0.06, 0.40, max(sourceY, 0.50 * sourcePeak));
  return 1.0 - 0.90 * sourceProtection;
}

// Compress only the excess above the shoulder, with unit slope at the join.
float bloomShoulder(float y) {
  float excess = max(y - 0.45, 0.0);
  return min(y, 0.45) + excess / (1.0 + excess / 1.25);
}
#endif
#if GTAFX == 1
vec3 bloomFrame(vec2 uv, int level, int lastLod) {
  int lod = min(level, lastLod);
  vec2 size = vec2(textureSize(frame, lod));
  vec2 pixel = uv * size - 0.5;
  vec2 base = floor(pixel);
  vec2 f = pixel - base;
  vec2 u = 1.0 - f;
  vec2 w0 = u * u * u / 6.0;
  vec2 w1 = (f * f * (3.0 * f - 6.0) + 4.0) / 6.0;
  vec2 w2 = (u * u * (3.0 * u - 6.0) + 4.0) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  // Pair adjacent B-spline weights on each axis to reconstruct the cubic with four bilinear reads.
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (base - 0.5 + w1 / g0) / size;
  vec2 h1 = (base + 1.5 + w3 / g1) / size;
  vec3 c00 = textureLod(frame, h0, float(lod)).rgb;
  vec3 c10 = textureLod(frame, vec2(h1.x, h0.y), float(lod)).rgb;
  vec3 c01 = textureLod(frame, vec2(h0.x, h1.y), float(lod)).rgb;
  vec3 c11 = textureLod(frame, h1, float(lod)).rgb;
  return mix(mix(c00, c10, g1.x), mix(c01, c11, g1.x), g1.y);
}

vec3 bloomBand(vec3 filtered, vec3 surround, vec3 weights, float knee) {
  // Subtract the wider neighbourhood in linear RGB to retain the colour of the excess light.
  vec3 detail = filtered - surround;
  float contrast = dot(detail, weights);
  return max(detail, 0.0) * smoothstep(0.0, knee, contrast);
}
#endif
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
#if GTAFX == 1 && METER == 0
vec3 phoneBloom(vec2 uv, vec3 weights) {
  // The desktop band-pass bloom two mip levels down (a 390 px wide target): cubic LOD 1-4 against a LOD 6 surround,
  // 17 reads. A jittered sparse filter here showed as speckle round the lane tubes.
  ivec2 frameSize = textureSize(frame, 0);
  int lastLod = int(floor(log2(float(max(frameSize.x, frameSize.y)))));
  vec3 level1 = bloomFrame(uv, 1, lastLod);
  vec3 level2 = bloomFrame(uv, 2, lastLod);
  vec3 level3 = bloomFrame(uv, 3, lastLod);
  vec3 level4 = bloomFrame(uv, 4, lastLod);
  vec3 surround = textureLod(frame, uv, 6.0).rgb;
  // Half the desktop gain: the phone's coarse levels hold more of each lamp, and past the shoulder the halo goes flat.
  vec3 glow = 0.24 * bloomBand(level1, level2, weights, 0.080) + 0.18 * bloomBand(level2, level3, weights, 0.032)
    + 0.12 * bloomBand(level3, level4, weights, 0.012) + 0.08 * bloomBand(level4, surround, weights, 0.004);
  float y = dot(glow, weights);
  return glow * (bloomShoulder(y) / max(y, 0.00001)) * vec3(1.04, 1.0, 0.92);
}
#endif
void main() {
  vec2 fromCentre = vUv - 0.5;
  float edge = dot(fromCentre, fromCentre);
  // 1.5 px of lateral chroma toward the edges (an old lens), none at the centre.
  vec2 shift = fromCentre * edge * 4.0 * 1.5 * texel;
  vec3 colour = vec3(texture2D(frame, vUv + shift).r, texture2D(frame, vUv).g, texture2D(frame, vUv - shift).b);
  #if METER == 1
  vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  #endif
  #if GTAFX == 1 && METER == 1
  // Extract local contrast after filtering. The softer knees at coarse levels retain diluted lamp energy.
  ivec2 frameSize = textureSize(frame, 0);
  int lastLod = int(floor(log2(float(max(frameSize.x, frameSize.y)))));
  vec3 level3 = bloomFrame(vUv, 3, lastLod);
  vec3 level4 = bloomFrame(vUv, 4, lastLod);
  vec3 level5 = bloomFrame(vUv, 5, lastLod);
  vec3 level6 = bloomFrame(vUv, 6, lastLod);
  vec3 level7 = bloomFrame(vUv, 7, lastLod);
  vec3 level8 = bloomFrame(vUv, 8, lastLod);
  vec3 surround = bloomFrame(vUv, 9, lastLod);
  vec3 bloom3 = bloomBand(level3, level4, weights, 0.080);
  vec3 bloom4 = bloomBand(level4, level5, weights, 0.032);
  vec3 bloom5 = bloomBand(level5, level6, weights, 0.012);
  vec3 bloom6 = bloomBand(level6, level7, weights, 0.0040);
  vec3 bloom7 = bloomBand(level7, level8, weights, 0.0016);
  vec3 bloom8 = bloomBand(level8, surround, weights, 0.00065);
  vec3 coreBloom = (0.45 * bloom3 + 0.36 * bloom4) * vec3(1.04, 1.0, 0.92);
  vec3 wideBloom = 0.28 * bloom6 + 0.24 * bloom7 + 0.18 * bloom8;
  #elif GTAFX == 0
  // Halation: highlights above 0.72 (lamp lenses, lit windows, the LED screen) bleed warm into the air around them.
  vec3 glow = vec3(0.0);
  // Stagger the rings so a single bright dot spreads as a soft disc rather than a star.
  for (int i = 0; i < TAPS; i++) {
    float a = float(i) * 6.2831853 / float(TAPS);
    vec2 d = vec2(cos(a), sin(a)) * texel, e = vec2(cos(a + 3.14159 / float(TAPS)), sin(a + 3.14159 / float(TAPS))) * texel;
    vec3 ringGlow = max(texture2D(frame, vUv + d * 4.0).rgb - 0.72, 0.0)
      + 0.7 * max(texture2D(frame, vUv + e * 9.0).rgb - 0.72, 0.0);
    vec2 outerUv = vUv + d * 16.0;
    vec3 outerTap = texture2D(frame, outerUv).rgb;
    glow += ringGlow + 0.45 * max(outerTap - 0.72, 0.0);
  }
  colour += glow / float(TAPS) * vec3(0.12, 0.09, 0.07);
  #endif
  #if METER == 1
  float depth = texture2D(depthFrame, vUv).r;
  vec4 endpoint = projectionInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 ray = (worldFromView * vec4(endpoint.xyz / max(endpoint.w, 0.000001), 0.0)).xyz;
  float distanceToSurface = length(ray);
  #if GTAFX == 1
  bool background = depth >= 1.0;
  float atmosphere = atmosphereAmount * (background ? 1.0 : 1.0 - exp(-distanceToSurface / 27.6));
  if (background && ray.z > 0.0) {
    // The lane's open south end (z 30, |x| < 4.2, up to the rooflines) stays the black void it was: the end of the
    // world, not lit air. Feathered 0.6 m so the cut does not show.
    vec3 eyeW = worldFromView[3].xyz;
    float reach = (30.0 - eyeW.z) / ray.z * distanceToSurface;
    vec3 mouth = eyeW + ray / distanceToSurface * max(reach, 0.0);
    float inside = (1.0 - smoothstep(3.6, 4.2, abs(mouth.x))) * (1.0 - smoothstep(16.0, 17.0, mouth.y)) * step(eyeW.z, 30.0);
    atmosphere *= 1.0 - inside;
  }
  float sourceY = dot(colour, weights);
  // A wide footprint protects the LED image and poster-lit walls while allowing spill over lit edges.
  float spillVisibility = 1.0 - 0.84 * smoothstep(0.38, 0.78, dot(level7, weights));
  float receiverHaze = background ? 1.0 : hazeVisibility(sourceY, colour);
  float visibleAtmosphere = atmosphere * receiverHaze;
  if (!background) {
    // Keep the single edge tap. The four-tap depth blur grows from zero slope and reaches 23% mix at 38 m.
    float edgeLod = 0.32 * atmosphereAmount * smoothstep(0.18, 0.5, edge);
    if (edgeLod > 0.0) colour = mix(colour, textureLod(frame, vUv, edgeLod).rgb, edgeLod * 2.0);
    float blurDistance = max(distanceToSurface - 30.0, 0.0) / 15.5;
    float farMix = atmosphereAmount * (1.0 - exp(-blurDistance * blurDistance));
    if (farMix > 0.0) {
      float blurLod = 2.5 * farMix;
      vec2 radius = 1.5 * exp2(blurLod) * texel;
      vec2 d = vec2(0.92388, 0.38268) * radius, e = vec2(-0.38268, 0.92388) * radius;
      vec3 blur = textureLod(frame, vUv + d, blurLod).rgb + textureLod(frame, vUv - d, blurLod).rgb
        + textureLod(frame, vUv + e, blurLod).rgb + textureLod(frame, vUv - e, blurLod).rgb;
      colour = mix(colour, blur * 0.25, farMix);
    }
  }
  #endif
  // Meter the HDR frame before AgX. Limit adaptation so walking past a lamp retains the night exposure.
  colour *= mix(0.82, 1.0, texture2D(aoFrame, vUv).r);
  vec3 direction = ray / max(distanceToSurface, 0.001);
  #if GTAFX == 0
  vec3 eye = worldFromView[3].xyz;
  // Integrate a bounded Gaussian scattering volume around the Events practical along the visible ray.
  vec3 toLamp = vec3(-14.43, 9.80, -31.1) - eye;
  float alongRay = dot(toLamp, direction);
  float closest = clamp(alongRay, 0.0, distanceToSurface);
  vec3 radial = eye + direction * closest - (eye + toLamp);
  float segment = max(0.0, min(distanceToSurface, alongRay + 2.0) - max(0.0, alongRay - 2.0));
  float scatter = exp(-dot(radial, radial) * 1.85) * segment * 0.006;
  colour = colour * exp(-scatter) + vec3(0.38, 0.23, 0.11) * scatter;
  #endif
  float globalY = dot(textureLod(frame, vec2(0.5), 16.0).rgb, weights);
  vec3 localFrame = textureLod(frame, vUv, 5.0).rgb;
  float localY = dot(localFrame, weights);
  float sceneEV = clamp(log2(0.075 / max(globalY, 0.001)), -0.32, 0.32);
  float localEV = clamp(log2((globalY + 0.015) / (localY + 0.015)), -0.8, 0.8);
  float exposure = exp2(sceneEV + localEV * 0.16);
  colour *= exposure;
  #if GTAFX == 1
  // Use the same wide halo to drive the lit-air palette and colour the in-scatter.
  float litAirY = dot(wideBloom, weights);
  float litAir = litAirY / (0.16 + litAirY);
  float horizon = 1.0 - 0.30 * smoothstep(0.04, 0.55, abs(direction.y));
  float skyHeight = max(direction.y, -1.65 * direction.y);
  float skyGlow = exp(-7.0 * skyHeight * skyHeight);
  // The same angular palette shades surfaces and clear sky. The horizon is its brightest point.
  vec3 baseVeil = mix(vec3(0.042, 0.03108, 0.02772), vec3(0.094, 0.07520, 0.05452), litAir);
  baseVeil *= mix(vec3(0.64, 0.55, 0.76), vec3(1.0), skyGlow);
  vec3 tintedVeil = mix(vec3(0.050, 0.034, 0.030), vec3(0.105, 0.078, 0.050), max(litAir, 0.20 * skyGlow));
  tintedVeil *= mix(vec3(0.57, 0.50, 0.80), vec3(1.0), skyGlow);
  vec3 tintLuminance = vec3(dot(tintedVeil, weights));
  tintedVeil = tintLuminance + 1.20 * (tintedVeil - tintLuminance);
  // Fade the added tint over bright or saturated source pixels using the haze protection mask.
  float tintVisibility = clamp(1.5 * receiverHaze - 0.5, 0.0, 1.0);
  vec3 veilColour = mix(baseVeil, tintedVeil, tintVisibility);
  float haze = 0.68 * horizon * visibleAtmosphere;
  colour = mix(background ? vec3(0.0) : colour, veilColour, haze);

  // Give the wide, source-coloured halo more weight along hazy sightlines.
  vec3 bloom = exposure * (coreBloom + 0.32 * bloom5 + (0.70 + 0.30 * visibleAtmosphere) * wideBloom);
  float bloomY = dot(bloom, weights);
  bloom *= 1.0 - max(bloomY - bloomShoulder(bloomY), 0.0) / max(bloomY, 0.00001);
  colour += bloom * spillVisibility;
  #endif
  #elif GTAFX == 1
  // Phones (no depth): a soft screen-space veil around the horizon band of the frame.
  vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float lowerFade = 1.0 / (1.0 + exp(-18.0 * (vUv.y - 0.41)));
  float upperFade = 1.0 / (1.0 + exp(-15.0 * (vUv.y - 0.85)));
  float horizon = lowerFade * (1.0 - 0.65 * upperFade);
  float sourceY = dot(colour, weights);
  float spillVisibility = bloomVisibility(sourceY, colour);
  float haze = 0.256 * atmosphereAmount * horizon * hazeVisibility(sourceY, colour);
  colour = mix(colour, hazeColour, haze);
  colour += phoneBloom(vUv, weights) * spillVisibility;
  #endif
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // In display space, shadow grain (+-1.8% desktop) also dithers the sky gradient.
  float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float grain = (hash(vUv * vec2(1733.0, 977.0) + fract(time * 13.7)) - 0.5) * GRAIN * (1.0 - smoothstep(0.1, 0.6, l));
  #if GTAFX == 1
  // Use one RGB gain for the display-luminance curve and limit boosts to the available channel headroom.
  float midtoneMask = smoothstep(0.06, 0.22, l) * (1.0 - smoothstep(0.64, 0.85, l));
  float midtoneGain = 0.07 * (l - 0.40) * midtoneMask / max(l, 0.06);
  float peak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
  gl_FragColor.rgb *= 1.0 + min(midtoneGain, max(0.0, 1.0 - peak) / max(peak, 0.06));
  vec3 shadowTint = vec3(0.003, -0.002, 0.004) * (1.0 - smoothstep(0.0, 0.30, l));
  // The vignette is a DOM layer over the canvas (.gully-vignette): here the haze and black lift cancelled it.
  // The warm sRGB floor rolls off by 0.20 luminance.
  vec3 blackLift = vec3(0.029, 0.026, 0.023) * (1.0 - smoothstep(0.0, 0.20, l));
  gl_FragColor.rgb = max(gl_FragColor.rgb + grain + blackLift + shadowTint, 0.0);
  #else
  float vignette = 0.14;
  gl_FragColor.rgb = max(gl_FragColor.rgb + grain, 0.0) * (1.0 - vignette * smoothstep(0.08, 0.5, edge));
  #endif
}`,
      depthTest: false, depthWrite: false,
    });
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(triangle, this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Renders the scene through the pass. Draw-call counters cover both renders (scene + 1). */
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, delta: number) {
    gl.getDrawingBufferSize(this.size);
    if (this.size.x !== this.target.width || this.size.y !== this.target.height) {
      this.target.setSize(this.size.x, this.size.y);
      this.material.uniforms.texel.value.set(1 / this.size.x, 1 / this.size.y);
    }
    this.time += delta;
    this.material.uniforms.time.value = this.time;
    // Street level (eye ~9 m) keeps the full haze; it clears as the camera rises to the aerial map (~50 m up).
    camera.updateMatrixWorld();
    const eyeY = camera.matrixWorld.elements[13];
    this.material.uniforms.atmosphereAmount.value = 1 - THREE.MathUtils.smoothstep(eyeY, 16, 30);
    const autoReset = gl.info.autoReset;
    gl.info.reset(); gl.info.autoReset = false;
    try {
      gl.setRenderTarget(this.target);
      gl.render(scene, camera);
      if (this.target.depthTexture) {
        // A third of the frame (was half): the AO only darkens creases by up to 18%, and at half size it cost ~1.8 ms of a
        // GTX 1650's 1080p frame (perf pass, 3 Dec 2026).
        const width = Math.max(1, Math.round(this.size.x / 3)), height = Math.max(1, Math.round(this.size.y / 3));
        if (!this.ao) {
          this.ao = new GTAOPass(scene, camera, width, height);
          this.ao.setGBuffer(this.target.depthTexture);
          this.ao.output = GTAOPass.OUTPUT.Off;
          this.ao.updateGtaoMaterial({ radius: 0.32, thickness: 0.14, samples: 6 });
          this.material.uniforms.aoFrame.value = this.ao.gtaoMap;
        }
        if (this.ao.width !== width || this.ao.height !== height) this.ao.setSize(width, height);
        this.ao.camera = camera;
        this.ao.render(gl, this.target, this.target, delta, false);
        this.material.uniforms.worldFromView.value.copy(camera.matrixWorld);
        this.material.uniforms.projectionInverse.value.copy(camera.projectionMatrixInverse);
      }
      gl.setRenderTarget(null);
      gl.render(this.scene, this.camera);
    } finally { gl.info.autoReset = autoReset; }
  }

  /** Compiles the pass's own program alongside the scene's (no first-frame compile). */
  compile(gl: THREE.WebGLRenderer) { gl.compile(this.scene, this.camera); }

  dispose() {
    this.ao?.dispose(); this.ao?.gtaoMaterial.dispose(); this.ao?.blendMaterial.dispose();
    this.target.dispose(); this.material.dispose(); this.quad.geometry.dispose();
  }
}
