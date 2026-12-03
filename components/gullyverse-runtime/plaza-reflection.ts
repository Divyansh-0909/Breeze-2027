import { BufferGeometry, Matrix4, PerspectiveCamera, ShaderMaterial, Vector3 } from "three";
import type { Camera, Scene, Texture, WebGLRenderer, WebGLProgramParametersWithUniforms } from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

const groundY = 7.203;
const declare = `
uniform sampler2D breezePlazaReflection;
uniform mat4 breezeReflectionMatrix;
uniform float breezeReflectionReady;
float breezeReflectedPlaza(inout vec3 specular, vec3 p, float coverage, float grain) {
  float edge = smoothstep(-44.0, -41.0, p.z) * (1.0 - smoothstep(-14.5, -12.8, p.z));
  float amount = breezeReflectionReady * smoothstep(0.0, 0.06, edge * coverage) *
    edge * coverage * (1.0 - smoothstep(0.028, 0.15, abs(p.y - 7.203)));
  if (amount < 0.001) return 0.0;
  vec4 projected = breezeReflectionMatrix * vec4(p.x, 7.203, p.z, 1.0);
  if (projected.w <= 0.0) return 0.0;
  vec2 uv = projected.xy / projected.w;
  vec2 border = min(uv, 1.0 - uv);
  amount *= smoothstep(0.004, 0.064, min(border.x, border.y));
  if (amount < 0.001) return 0.0;
  float shallows = 1.0 - smoothstep(0.19, 0.85, coverage);
  float ruffle = sin(dot(p.xz, vec2(-3.23, 4.79))) * sin(dot(p.xz, vec2(8.67, 1.47)));
  vec2 distortion = vec2(grain * 0.70 - 0.35, ruffle * 0.29) * mix(0.0018, 0.0040, shallows);
  vec3 mirror = texture2D(breezePlazaReflection, uv + distortion).rgb;
  mirror = mix(mirror, texture2D(breezePlazaReflection, uv - distortion * 0.70).rgb, shallows * 0.48);
  float facing = clamp(normalize(cameraPosition - p).y, 0.0, 1.0);
  float fresnel = 0.035 + 0.965 * pow(1.0 - facing, 5.0);
  specular *= 1.0 - amount * 0.64;
  // R41 (all reviews: puddles read as matte dark shapes): a stronger mirror so the lit signs show in the water.
  specular += mirror * (0.26 + 1.08 * fresnel) * amount * 1.02;
  return amount;
}`;

/** An off-screen plane renders the plaza for its puddles without adding a visible mesh. */
export class PlazaReflection {
  private readonly mirror = new Reflector(new BufferGeometry(), {
    textureWidth: 640, textureHeight: 400, multisample: 0,
  });
  private readonly sampler: { value: Texture | null } = { value: null };
  private readonly matrix = { value: new Matrix4() };
  private readonly ready = { value: 0 };
  private readonly worldToPlane = new Matrix4();
  private readonly lastEye = new Vector3();
  private readonly lastProjection = new Matrix4();
  private readonly forward = new Vector3();
  private readonly lastForward = new Vector3();
  private lastUpdate = -Infinity;

  constructor() {
    this.mirror.position.y = groundY;
    this.mirror.rotation.x = -Math.PI / 2;
    this.mirror.updateMatrixWorld(true);
    this.worldToPlane.copy(this.mirror.matrixWorld).invert();
  }

  patch(shader: Pick<WebGLProgramParametersWithUniforms, "fragmentShader" | "uniforms">, coverage: string, grain: string) {
    shader.uniforms.breezePlazaReflection = this.sampler;
    shader.uniforms.breezeReflectionMatrix = this.matrix;
    shader.uniforms.breezeReflectionReady = this.ready;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + declare);
    // Blend after the contact lighting and other lighting terms on this material.
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 plazaSpecular = reflectedLight.indirectSpecular;
      float plazaWater = breezeReflectedPlaza(plazaSpecular, vBreezeWorld, ${coverage}, ${grain});
      outgoingLight += plazaSpecular - reflectedLight.indirectSpecular - totalDiffuse * (plazaWater * 0.29);
      #include <opaque_fragment>`);
  }

  update(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    if (!(camera instanceof PerspectiveCamera) || camera.position.z > -12.4 ||
        camera.position.z < -44 || camera.position.y < groundY + 0.22) {
      this.ready.value = 0;
      return;
    }
    const now = performance.now();
    const elapsed = now - this.lastUpdate;
    if (elapsed < 180) return;
    camera.getWorldDirection(this.forward);
    if (this.ready.value && elapsed < 1300 && this.lastEye.distanceToSquared(camera.position) < 0.017 &&
        this.lastForward.dot(this.forward) > 0.998 && this.lastProjection.equals(camera.projectionMatrix)) return;

    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate;
    // Unbind the target during the mirror pass to avoid a framebuffer feedback loop.
    this.ready.value = 0;
    this.sampler.value = null;
    try {
      this.mirror.onBeforeRender(renderer, scene, camera, this.mirror.geometry, this.mirror.material as ShaderMaterial, null);
    } finally {
      renderer.xr.enabled = xr;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(target, face, level);
    }
    const material = this.mirror.material as ShaderMaterial;
    this.matrix.value.multiplyMatrices(material.uniforms.textureMatrix.value, this.worldToPlane);
    this.lastEye.copy(camera.position);
    this.lastForward.copy(this.forward);
    this.lastProjection.copy(camera.projectionMatrix);
    this.lastUpdate = now;
    this.sampler.value = this.mirror.getRenderTarget().texture;
    this.ready.value = 1;
  }

  dispose() {
    this.mirror.geometry.dispose();
    this.mirror.dispose();
  }
}
