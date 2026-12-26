import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const ScreenSpaceAOShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uCameraNear: { value: 0.25 },
    uCameraFar: { value: 860.0 },
    uStrength: { value: 0.72 },
    uRadius: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uStrength;
    uniform float uRadius;
    varying vec2 vUv;

    float linearDepth(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      float viewZ = perspectiveDepthToViewZ(z, uCameraNear, uCameraFar);
      return -viewZ;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float rawD = texture2D(tDepth, vUv).x;
      if (rawD >= 0.9999) {
        gl_FragColor = base;
        return;
      }

      float centerD = linearDepth(vUv);
      float distFade = 1.0 - smoothstep(28.0, 125.0, centerD);
      if (distFade <= 0.01) {
        gl_FragColor = base;
        return;
      }

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      float sampleScale = clamp(uRadius * 14.0 / max(centerD, 1.5), 1.5, 11.0);
      float occ = 0.0;
      float total = 0.0;

      const int TAPS = 12;
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i) + 0.5;
        float ang = fi * 2.3999632;
        float r = sqrt(fi / float(TAPS)) * sampleScale;
        vec2 suv = clamp(vUv + vec2(cos(ang), sin(ang)) * texel * r, 0.001, 0.999);
        float sd = linearDepth(suv);
        float diff = centerD - sd;
        float rangeCheck = smoothstep(uRadius * 4.2, 0.0, abs(diff));
        float hit = smoothstep(0.035, 0.28, diff) * rangeCheck;
        occ += hit;
        total += 1.0;
      }

      float ao = 1.0 - clamp((occ / total) * uStrength * 2.15 * distFade, 0.0, 0.56);
      gl_FragColor = vec4(base.rgb * ao, base.a);
    }
  `,
};

class ScreenSpaceAOPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;

  constructor(camera: THREE.PerspectiveCamera, width: number, height: number) {
    super();
    this.needsSwap = true;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(ScreenSpaceAOShader.uniforms),
      vertexShader: ScreenSpaceAOShader.vertexShader,
      fragmentShader: ScreenSpaceAOShader.fragmentShader,
      depthWrite: false,
      depthTest: false,
    });
    this.material.uniforms.uCameraNear.value = camera.near;
    this.material.uniforms.uCameraFar.value = camera.far;
    this.material.uniforms.uResolution.value.set(width, height);
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setSize(width: number, height: number): void {
    this.material.uniforms.uResolution.value.set(width, height);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.fsQuad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.62, 0.72) },
    uSunColor: { value: new THREE.Color(0xffcc7e) },
    uStrength: { value: 0.34 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform vec3 uSunColor;
    uniform float uStrength;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.005) {
        gl_FragColor = base;
        return;
      }

      const int SAMPLES = 18;
      vec2 deltaUv = (vUv - uSunScreenPos) * (0.72 / float(SAMPLES));
      vec2 uv = vUv;
      float illum = 0.0;
      float decay = 1.0;

      for (int i = 0; i < SAMPLES; i++) {
        uv -= deltaUv;
        vec2 cUv = clamp(uv, 0.0, 1.0);
        vec3 s = texture2D(tDiffuse, cUv).rgb;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float skyMask = smoothstep(0.65, 1.25, lum);
        illum += skyMask * decay * 0.068;
        decay *= 0.93;
      }

      float dist = length(vUv - uSunScreenPos);
      float radial = smoothstep(1.2, 0.05, dist);
      vec3 rays = uSunColor * illum * uStrength * radial;
      gl_FragColor = vec4(base.rgb + rays, base.a);
    }
  `,
};

const VelocityMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedNorm: { value: 0.0 },
    uTurnOffset: { value: 0.0 },
    uCarCenter: { value: new THREE.Vector2(0.5, 0.34) },
    uCarRadii: { value: new THREE.Vector2(0.11, 0.14) },
    uCarSharpness: { value: 1.0 },
    uIsHoodCam: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSpeedNorm;
    uniform float uTurnOffset;
    uniform vec2 uCarCenter;
    uniform vec2 uCarRadii;
    uniform float uCarSharpness;
    uniform float uIsHoodCam;
    varying vec2 vUv;

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      if (uSpeedNorm < 0.04) {
        gl_FragColor = center;
        return;
      }

      vec2 relCar = (vUv - uCarCenter) / max(uCarRadii, vec2(0.02));
      float carDist = length(relCar);
      float maskSharp = (uIsHoodCam > 0.5) ? 0.0 : (1.0 - smoothstep(0.68, 1.38, carDist)) * uCarSharpness;

      vec2 vanish = vec2(0.5 + uTurnOffset * 0.12, 0.58);
      vec2 dir = vUv - vanish;
      float roadWeight = smoothstep(0.64, 0.05, vUv.y);
      float edgeWeight = smoothstep(0.08, 0.65, length(dir));
      float blurAmt = uSpeedNorm * (0.011 + roadWeight * 0.018) * (0.35 + edgeWeight * 0.65) * (1.0 - maskSharp);

      if (blurAmt < 0.0008) {
        gl_FragColor = center;
        return;
      }

      vec2 stepVec = normalize(dir + vec2(0.0001)) * blurAmt;
      vec3 acc = center.rgb * 0.28;
      acc += texture2D(tDiffuse, clamp(vUv - stepVec * 0.4, 0.0, 1.0)).rgb * 0.22;
      acc += texture2D(tDiffuse, clamp(vUv + stepVec * 0.4, 0.0, 1.0)).rgb * 0.22;
      acc += texture2D(tDiffuse, clamp(vUv - stepVec * 0.9, 0.0, 1.0)).rgb * 0.14;
      acc += texture2D(tDiffuse, clamp(vUv + stepVec * 0.9, 0.0, 1.0)).rgb * 0.14;

      gl_FragColor = vec4(acc, center.a);
    }
  `,
};

/** Subtle photographic vignette + optional analog film grain + gentle photo-mode tilt edge blur. */
const FilmFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.0 },
    uPhotoDof: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uPhotoDof;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;

      if (uPhotoDof > 0.01) {
        float edge = smoothstep(0.24, 0.72, abs(vUv.y - 0.5) * 1.4 + abs(vUv.x - 0.5) * 0.45);
        float r = edge * uPhotoDof * 0.005;
        if (r > 0.0005) {
          col = col * 0.4
            + texture2D(tDiffuse, clamp(vUv + vec2(r, 0.0), 0.0, 1.0)).rgb * 0.15
            + texture2D(tDiffuse, clamp(vUv - vec2(r, 0.0), 0.0, 1.0)).rgb * 0.15
            + texture2D(tDiffuse, clamp(vUv + vec2(0.0, r), 0.0, 1.0)).rgb * 0.15
            + texture2D(tDiffuse, clamp(vUv - vec2(0.0, r), 0.0, 1.0)).rgb * 0.15;
        }
      }

      if (uVignette > 0.001) {
        float d = length((vUv - 0.5) * vec2(1.22, 1.08));
        float vig = 1.0 - smoothstep(0.45, 1.15, d) * uVignette;
        col *= vig;
      }

      if (uGrain > 0.001) {
        float n = (hash(vUv * 512.0 + fract(uTime) * 37.0) - 0.5) * uGrain;
        col = max(vec3(0.0), col + n);
      }

      gl_FragColor = vec4(col, c.a);
    }
  `,
};

/**
 * Full HDR linear-space post-processing pipeline strictly ordered:
 * 1) Scene render pass (linear HDR HalfFloatType buffer + DepthTexture)
 * 2) Screen-Space Ambient Occlusion (SSAO)
 * 3) Volumetric God Rays
 * 4) Per-Object Velocity Motion Blur (road smears, car stays crisp)
 * 5) Selective Emissive Bloom (threshold 1.35 blooms ONLY bright HDR cores/flames!)
 * 6) Optional vignette / film grain / photo-mode tilt softening
 * 7) ACES Filmic Tone Mapping + sRGB OutputPass (applied strictly LAST!)
 */
export class DriftlinePostProcessing {
  readonly composer: EffectComposer;
  readonly renderTarget: THREE.WebGLRenderTarget;
  readonly ssaoPass: ScreenSpaceAOPass;
  readonly godRaysPass: ShaderPass;
  readonly motionBlurPass: ShaderPass;
  readonly bloomPass: UnrealBloomPass;
  readonly filmPass: ShaderPass;
  readonly outputPass: OutputPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    const createHdrRt = () => {
      const rt = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 0,
        depthBuffer: true,
      });
      const dt = new THREE.DepthTexture(width, height);
      dt.format = THREE.DepthFormat;
      dt.type = THREE.UnsignedIntType;
      rt.depthTexture = dt;
      return rt;
    };

    this.renderTarget = createHdrRt();
    this.composer = new EffectComposer(renderer, this.renderTarget);
    const otherDt = new THREE.DepthTexture(width, height);
    otherDt.format = THREE.DepthFormat;
    otherDt.type = THREE.UnsignedIntType;
    if (this.composer.renderTarget1 !== this.renderTarget) {
      this.composer.renderTarget1.depthTexture = otherDt;
    } else {
      this.composer.renderTarget2.depthTexture = otherDt;
    }

    this.composer.addPass(new RenderPass(scene, camera));

    this.ssaoPass = new ScreenSpaceAOPass(camera, width, height);
    this.composer.addPass(this.ssaoPass);

    this.godRaysPass = new ShaderPass(GodRaysShader);
    this.composer.addPass(this.godRaysPass);

    this.motionBlurPass = new ShaderPass(VelocityMotionBlurShader);
    this.composer.addPass(this.motionBlurPass);

    // Threshold 1.35 prevents overcast skies and horizon fog from blooming unwantedly
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      0.46,
      0.38,
      1.35,
    );
    this.composer.addPass(this.bloomPass);

    this.filmPass = new ShaderPass(FilmFinishShader);
    this.composer.addPass(this.filmPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  configure(opts: {
    enableSSAO: boolean;
    enableGodRays: boolean;
    enableMotionBlur: boolean;
    vignette: boolean;
    filmGrain: boolean;
    photoMode: boolean;
    elapsed: number;
  }): void {
    this.ssaoPass.enabled = opts.enableSSAO;
    this.godRaysPass.enabled = opts.enableGodRays;
    this.motionBlurPass.enabled = opts.enableMotionBlur && !opts.photoMode;
    this.filmPass.uniforms.uTime.value = opts.elapsed;
    this.filmPass.uniforms.uVignette.value = opts.vignette ? 0.24 : 0.0;
    this.filmPass.uniforms.uGrain.value = opts.filmGrain ? 0.028 : 0.0;
    this.filmPass.uniforms.uPhotoDof.value = opts.photoMode ? 0.85 : 0.0;
  }

  resize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.ssaoPass.setSize(width, height);
    this.bloomPass.resolution.set(Math.floor(width * 0.5), Math.floor(height * 0.5));
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.ssaoPass.dispose();
    this.bloomPass.dispose();
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
