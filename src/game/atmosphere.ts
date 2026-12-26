import * as THREE from 'three';
import { MoodConfig, WeatherConfig } from './types';

const CLOUD_COUNT = 26;
const RAIN_COUNT = 520;
const MOTE_COUNT = 85;
const SHAFT_COUNT = 7;

export interface SharedFogUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSunTint: { value: THREE.Color };
  uFogHeightBase: { value: number };
  uFogHeightFalloff: { value: number };
  uFogHeightDensity: { value: number };
  uFogColorLinear: { value: THREE.Color };
}

/**
 * Manages the painterly sky dome with layered procedural cloud canopy,
 * HDR sun/moon glow disc, twinkling fog-aware starfield, drifting volumetric-style clouds,
 * sun-tinted volumetric height fog, directional sun with configurable soft PCF shadows,
 * sun-oriented god-ray shafts, gentle rain streaks, and sunlit floating pollen motes.
 */
export class AtmosphereSystem {
  readonly skyMesh: THREE.Mesh;
  readonly skyMat: THREE.ShaderMaterial;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly fog: THREE.FogExp2;
  readonly sharedFogUniforms: SharedFogUniforms;
  readonly sunDirection = new THREE.Vector3(0.32, 0.24, -0.92).normalize();

  private readonly sunDisc: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly cloudGroup: THREE.Group;
  private readonly clouds: Array<{ sprite: THREE.Sprite; ox: number; oy: number; oz: number; speed: number }> = [];
  private readonly shaftsGroup: THREE.Group;
  private readonly shaftMat: THREE.MeshBasicMaterial;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainSpeeds: Float32Array;
  private readonly motes: THREE.Points;
  private readonly motePositions: Float32Array;

  private readonly _targetColor = new THREE.Color();
  private readonly _tmpColor = new THREE.Color();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private activeMood: MoodConfig;
  private activeWeather: WeatherConfig;
  private currentRainOpacity = 0;
  private overrideElev: number | null = null;
  private overrideAz: number | null = null;

  constructor(
    scene: THREE.Scene,
    cloudTex: THREE.CanvasTexture,
    softDotTex: THREE.CanvasTexture,
    initialMood: MoodConfig,
    initialWeather: WeatherConfig,
    directEncode: boolean,
  ) {
    this.activeMood = initialMood;
    this.activeWeather = initialWeather;

    this.sharedFogUniforms = {
      uSunDir: { value: this.sunDirection.clone() },
      uSunTint: { value: new THREE.Color(initialMood.sunDiscGlow) },
      uFogHeightBase: { value: initialMood.fogHeightBase },
      uFogHeightFalloff: { value: initialMood.fogHeightFalloff },
      uFogHeightDensity: { value: 0.0028 },
      uFogColorLinear: { value: new THREE.Color(initialMood.fogColor) },
    };

    // 1. Custom vertical gradient sky dome shader with subtle fBM cloud layer & dynamic directEncode uniform
    const skyGeo = new THREE.SphereGeometry(720, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
      uniforms: {
        uTop: { value: new THREE.Color(initialMood.skyTop) },
        uMid: { value: new THREE.Color(initialMood.skyMid) },
        uHorizon: { value: new THREE.Color(initialMood.skyHorizon) },
        uSunDir: { value: this.sunDirection.clone() },
        uSunGlow: { value: new THREE.Color(initialMood.sunDiscGlow) },
        uCloudColor: { value: new THREE.Color(initialMood.cloudColor) },
        uCloudDensity: { value: initialWeather.cloudDensity },
        uSunStrength: { value: 1.0 },
        uTime: { value: 0.0 },
        uDirectEncode: { value: directEncode ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunGlow;
        uniform vec3 uCloudColor;
        uniform float uCloudDensity;
        uniform float uSunStrength;
        uniform float uTime;
        uniform float uDirectEncode;
        varying vec3 vWorldDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * skyNoise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.12, 1.0);
          float t1 = smoothstep(-0.04, 0.24, h);
          float t2 = smoothstep(0.18, 0.85, h);
          vec3 col = mix(uHorizon, uMid, t1);
          col = mix(col, uTop, t2);

          // Procedural high-altitude drifting cloud wisps blended into upper sky dome
          if (dir.y > 0.03) {
            vec2 cUv = (dir.xz / (dir.y + 0.28)) * 0.92 + vec2(uTime * 0.008, uTime * 0.003);
            float cNoise = skyFbm(cUv);
            float cThresh = mix(0.68, 0.44, uCloudDensity);
            float cMask = smoothstep(cThresh, cThresh + 0.28, cNoise) * smoothstep(0.03, 0.24, dir.y);
            col = mix(col, uCloudColor, cMask * 0.34 * uCloudDensity);
          }

          // Low horizon sun-scattering warm veil (Mie scatter)
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float horizonBand = exp(-max(0.0, dir.y + 0.02) * 5.2);
          float halo = pow(sunDot, 7.0) * 0.42 * horizonBand + pow(sunDot, 64.0) * 0.85 + pow(sunDot, 320.0) * 2.2;
          col += uSunGlow * halo * uSunStrength;

          // Keep output linear HDR when composer handles OutputPass ACES, or ACES-encode directly otherwise
          if (uDirectEncode > 0.5) {
            // Quick ACES filmic approximation for direct render fallback (low quality / software GL)
            vec3 x = max(col, vec3(0.0));
            col = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
            col = pow(col, vec3(1.0 / 2.2));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    scene.add(this.skyMesh);
    this.disposables.push(skyGeo, this.skyMat);

    // 2. HDR glowing sun / moon disc
    const discGeo = new THREE.CircleGeometry(24, 28);
    const discMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialMood.sunDiscColor).multiplyScalar(1.85),
      fog: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.94,
    });
    this.sunDisc = new THREE.Mesh(discGeo, discMat);
    scene.add(this.sunDisc);
    this.disposables.push(discGeo, discMat);

    // 3. Soft feathered diagonal volumetric light-ray shafts angled from the live sun azimuth
    const shaftCanvas = document.createElement('canvas');
    shaftCanvas.width = 128;
    shaftCanvas.height = 256;
    const sCtx = shaftCanvas.getContext('2d')!;
    const vGrad = sCtx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0.0, 'rgba(255,244,214,0.0)');
    vGrad.addColorStop(0.2, 'rgba(255,244,214,0.85)');
    vGrad.addColorStop(0.55, 'rgba(255,232,188,0.42)');
    vGrad.addColorStop(1.0, 'rgba(255,224,168,0.0)');
    sCtx.fillStyle = vGrad;
    sCtx.fillRect(0, 0, 128, 256);
    sCtx.globalCompositeOperation = 'destination-in';
    const hGrad = sCtx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    hGrad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    hGrad.addColorStop(0.5, 'rgba(255,255,255,1.0)');
    hGrad.addColorStop(0.65, 'rgba(255,255,255,0.85)');
    hGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    sCtx.fillStyle = hGrad;
    sCtx.fillRect(0, 0, 128, 256);
    const shaftTex = new THREE.CanvasTexture(shaftCanvas);
    shaftTex.colorSpace = THREE.SRGBColorSpace;

    this.shaftsGroup = new THREE.Group();
    const shaftGeo = new THREE.PlaneGeometry(58, 210);
    this.shaftMat = new THREE.MeshBasicMaterial({
      color: initialMood.sunDiscGlow,
      map: shaftTex,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    for (let i = 0; i < SHAFT_COUNT; i++) {
      const m = new THREE.Mesh(shaftGeo, this.shaftMat);
      m.position.set((i - 3) * 48, 56, -220 - (i % 3) * 46);
      m.rotation.z = -0.34;
      m.rotation.x = 0.12;
      this.shaftsGroup.add(m);
    }
    scene.add(this.shaftsGroup);
    this.disposables.push(shaftGeo, this.shaftMat, shaftTex);

    // 4. Horizon-matched exponential fog
    this.fog = new THREE.FogExp2(initialMood.fogColor, initialMood.fogDensity * initialWeather.fogMultiplier);
    scene.fog = this.fog;
    scene.background = new THREE.Color(initialMood.fogColor);

    // 5. Warm directional sun with soft PCF shadows
    this.sunLight = new THREE.DirectionalLight(initialMood.sunColor, initialMood.sunIntensity);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.radius = 4.0;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.032;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(
      initialMood.hemiSky,
      initialMood.hemiGround,
      initialMood.hemiIntensity,
    );
    scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(initialMood.fillColor, initialMood.fillIntensity);
    this.fillLight.position.set(-45, 28, 55);
    scene.add(this.fillLight);

    // 6. Twinkling starfield
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.14 + Math.random() * 0.85);
      const r = 640;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xeef4ff,
      map: softDotTex,
      size: 4.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: initialMood.starOpacity,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    scene.add(this.stars);
    this.disposables.push(starGeo, starMat);

    // 7. Drifting volumetric-style cloud sprites
    this.cloudGroup = new THREE.Group();
    scene.add(this.cloudGroup);
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTex,
        color: initialMood.cloudColor,
        transparent: true,
        opacity: 0.45,
        fog: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const ox = (Math.random() - 0.5) * 760;
      const oz = (Math.random() - 0.5) * 760;
      const oy = 74 + Math.random() * 68;
      const scale = 68 + Math.random() * 98;
      sprite.scale.set(scale * 1.95, scale * 0.76, 1);
      sprite.position.set(ox, oy, oz);
      this.cloudGroup.add(sprite);
      this.clouds.push({
        sprite,
        ox,
        oy,
        oz,
        speed: 2.2 + Math.random() * 4.2,
      });
      this.disposables.push(mat);
    }

    // 8. Gentle rain particle streaks
    this.rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
    this.rainSpeeds = new Float32Array(RAIN_COUNT);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 62;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 62;
      this.rainSpeeds[i] = 26 + Math.random() * 14;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.16;
      this.rainPositions[i * 6 + 4] = ry - 1.35;
      this.rainPositions[i * 6 + 5] = rz + 0.14;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd0e2f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);
    this.disposables.push(rainGeo, rainMat);

    // 9. Sunlit floating pollen/breeze motes
    this.motePositions = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 44;
      this.motePositions[i * 3 + 1] = 0.6 + Math.random() * 9.0;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xfff3c8,
      map: softDotTex,
      size: 0.28,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.motes.frustumCulled = false;
    scene.add(this.motes);
    this.disposables.push(moteGeo, moteMat);

    this.applyMood(initialMood, initialWeather, true);
  }

  setDirectEncode(directEncode: boolean): void {
    this.skyMat.uniforms.uDirectEncode.value = directEncode ? 1.0 : 0.0;
  }

  setShadowQuality(enabled: boolean, mapSize: number): void {
    this.sunLight.castShadow = enabled;
    if (enabled && this.sunLight.shadow.mapSize.width !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  /** Optional continuous sun arc override (used by autonomous day/night cycle & photo time scrubber). */
  setSunAngleOverride(elevation: number | null, azimuth: number | null): void {
    this.overrideElev = elevation;
    this.overrideAz = azimuth;
  }

  applyMood(mood: MoodConfig, weather: WeatherConfig, instant = false): void {
    this.activeMood = mood;
    this.activeWeather = weather;
    if (!instant) return;

    this.skyMat.uniforms.uTop.value.setHex(mood.skyTop);
    this.skyMat.uniforms.uMid.value.setHex(mood.skyMid);
    this.skyMat.uniforms.uHorizon.value.setHex(mood.skyHorizon);
    this.skyMat.uniforms.uSunGlow.value.setHex(mood.sunDiscGlow);
    this.skyMat.uniforms.uCloudColor.value.setHex(mood.cloudColor);
    this.skyMat.uniforms.uCloudDensity.value = weather.cloudDensity;
    this.fog.color.setHex(mood.fogColor);
    this.fog.density = mood.fogDensity * weather.fogMultiplier;
    this.sharedFogUniforms.uFogColorLinear.value.copy(this.fog.color);
    this.sharedFogUniforms.uSunTint.value.setHex(mood.sunDiscGlow);
    this.sharedFogUniforms.uFogHeightBase.value = mood.fogHeightBase;
    this.sharedFogUniforms.uFogHeightFalloff.value = mood.fogHeightFalloff;
    this.sharedFogUniforms.uFogHeightDensity.value = 0.0028 * weather.fogMultiplier;
    this.sunLight.color.setHex(mood.sunColor);
    this.sunLight.intensity = mood.sunIntensity * weather.sunDim;
    this.hemiLight.color.setHex(mood.hemiSky);
    this.hemiLight.groundColor.setHex(mood.hemiGround);
    this.hemiLight.intensity = mood.hemiIntensity;
    this.fillLight.color.setHex(mood.fillColor);
    this.fillLight.intensity = mood.fillIntensity;
    (this.stars.material as THREE.PointsMaterial).opacity =
      mood.starOpacity * (weather.id === 'clear' ? 1 : 0.35);
    this.currentRainOpacity = weather.rainOpacity;
    (this.rainLines.material as THREE.LineBasicMaterial).opacity = this.currentRainOpacity;
    (this.sunDisc.material as THREE.MeshBasicMaterial).color
      .setHex(mood.sunDiscColor)
      .multiplyScalar(mood.isNight ? 1.35 : 1.9);
  }

  getSunWorldPosition(carX: number, carY: number, carZ: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      carX + this.sunDirection.x * 590,
      carY + this.sunDirection.y * 590,
      carZ + this.sunDirection.z * 590,
    );
  }

  update(
    dt: number,
    elapsed: number,
    carX: number,
    carY: number,
    carZ: number,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    enableGodRays: boolean,
  ): void {
    const mood = this.activeMood;
    const weather = this.activeWeather;
    // Separate rates: sky settles briskly, fog transitions smoothly, light shifts gently
    const kSky = 1 - Math.exp(-3.4 * dt);
    const kFog = 1 - Math.exp(-2.1 * dt);
    const kLight = 1 - Math.exp(-2.6 * dt);

    this.skyMat.uniforms.uTime.value = elapsed;
    this.skyMat.uniforms.uTop.value.lerp(this._targetColor.setHex(mood.skyTop), kSky);
    this.skyMat.uniforms.uMid.value.lerp(this._targetColor.setHex(mood.skyMid), kSky);
    this.skyMat.uniforms.uHorizon.value.lerp(this._targetColor.setHex(mood.skyHorizon), kSky);
    this.skyMat.uniforms.uSunGlow.value.lerp(this._targetColor.setHex(mood.sunDiscGlow), kSky);
    this.skyMat.uniforms.uCloudColor.value.lerp(this._targetColor.setHex(mood.cloudColor), kSky);
    this.skyMat.uniforms.uCloudDensity.value +=
      (weather.cloudDensity - this.skyMat.uniforms.uCloudDensity.value) * kSky;

    const sunStrengthTarget = weather.id === 'rain' ? 0.3 : weather.id === 'mist' ? 0.62 : 1.0;
    this.skyMat.uniforms.uSunStrength.value += (sunStrengthTarget - this.skyMat.uniforms.uSunStrength.value) * kSky;

    // Horizon fog & background continuity
    this._targetColor.setHex(mood.fogColor);
    if (weather.id === 'rain') {
      this._targetColor.multiplyScalar(0.76);
    }
    this.fog.color.lerp(this._targetColor, kFog);
    this.fog.density += (mood.fogDensity * weather.fogMultiplier - this.fog.density) * kFog;
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(this.fog.color);
    }

    this.sharedFogUniforms.uFogColorLinear.value.copy(this.fog.color);
    this.sharedFogUniforms.uSunTint.value.lerp(this._tmpColor.setHex(mood.sunDiscGlow), kFog);
    this.sharedFogUniforms.uFogHeightBase.value +=
      (mood.fogHeightBase - this.sharedFogUniforms.uFogHeightBase.value) * kFog;
    this.sharedFogUniforms.uFogHeightFalloff.value +=
      (mood.fogHeightFalloff - this.sharedFogUniforms.uFogHeightFalloff.value) * kFog;
    this.sharedFogUniforms.uFogHeightDensity.value +=
      (0.0018 * weather.fogMultiplier - this.sharedFogUniforms.uFogHeightDensity.value) * kFog;

    renderer.toneMappingExposure += (mood.exposure - renderer.toneMappingExposure) * kLight;

    const elev = this.overrideElev ?? mood.sunElevation;
    const az = this.overrideAz ?? mood.sunAzimuth;
    const sx = Math.sin(az) * Math.cos(elev);
    const sy = Math.sin(elev);
    const sz = -Math.cos(az) * Math.cos(elev);
    this.sunDirection.set(sx, sy, sz).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(this.sunDirection);
    this.sharedFogUniforms.uSunDir.value.copy(this.sunDirection);

    this.skyMesh.position.set(carX, carY, carZ);
    this.stars.position.set(carX, carY, carZ);
    this.sunDisc.position.set(carX + sx * 590, carY + sy * 590, carZ + sz * 590);
    this.sunDisc.lookAt(carX, carY, carZ);
    const discMat = this.sunDisc.material as THREE.MeshBasicMaterial;
    const discTargetIntensity = mood.isNight ? 1.35 : weather.id === 'rain' ? 0.9 : 1.95;
    discMat.color.lerp(this._tmpColor.setHex(mood.sunDiscColor).multiplyScalar(discTargetIntensity), kLight);
    discMat.opacity = weather.id === 'rain' ? 0.2 : weather.id === 'mist' ? 0.55 : 0.94;

    // Orient volumetric god-ray shafts directly along the active sun azimuth
    this.shaftsGroup.position.set(carX + sx * 95, carY, carZ + sz * 45);
    this.shaftsGroup.rotation.y = -az * 0.65;
    this.shaftMat.color.lerp(this._tmpColor.setHex(mood.sunDiscGlow), kLight);
    const targetShaftOp = enableGodRays ? (weather.id === 'rain' ? 0.04 : 0.24) * mood.rayStrength : 0;
    this.shaftMat.opacity += (targetShaftOp - this.shaftMat.opacity) * kLight;
    this.shaftsGroup.visible = this.shaftMat.opacity > 0.008;

    this.sunLight.position.set(carX + sx * 120, carY + sy * 120 + 8, carZ + sz * 120);
    this.sunLight.target.position.set(carX, carY, carZ - 14);
    this.sunLight.color.lerp(this._targetColor.setHex(mood.sunColor), kLight);
    this.sunLight.intensity += (mood.sunIntensity * weather.sunDim - this.sunLight.intensity) * kLight;

    this.hemiLight.color.lerp(this._targetColor.setHex(mood.hemiSky), kLight);
    this.hemiLight.groundColor.lerp(this._targetColor.setHex(mood.hemiGround), kLight);
    this.hemiLight.intensity += (mood.hemiIntensity - this.hemiLight.intensity) * kLight;
    this.fillLight.color.lerp(this._targetColor.setHex(mood.fillColor), kLight);
    this.fillLight.intensity += (mood.fillIntensity - this.fillLight.intensity) * kLight;

    // Fog-aware starfield fade
    const fogStarAtten = Math.max(0.08, 1.0 - this.fog.density * 145);
    const starMat = this.stars.material as THREE.PointsMaterial;
    const starTarget =
      mood.starOpacity * fogStarAtten * (weather.id === 'clear' ? 1 : weather.id === 'mist' ? 0.35 : 0.1);
    starMat.opacity += (starTarget - starMat.opacity) * kFog;

    // Drifting volumetric cloud sprites
    this.cloudGroup.position.set(carX, carY * 0.25, carZ);
    this._targetColor.setHex(mood.cloudColor);
    if (weather.cloudDarken > 0) {
      this._targetColor.lerp(this._tmpColor.setHex(mood.cloudShadow), weather.cloudDarken);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.ox += c.speed * weather.windStrength * dt;
      if (c.ox > 380) c.ox -= 760;
      c.sprite.position.set(c.ox, c.oy, c.oz);
      const sm = c.sprite.material as THREE.SpriteMaterial;
      sm.color.lerp(this._targetColor, kSky);
      const targetOp = weather.cloudDensity * (mood.isNight ? 0.28 : 0.46);
      sm.opacity += (targetOp - sm.opacity) * kSky;
    }

    // Gentle rain particle streaks
    this.currentRainOpacity += (weather.rainOpacity - this.currentRainOpacity) * kFog;
    const rainMat = this.rainLines.material as THREE.LineBasicMaterial;
    rainMat.opacity = this.currentRainOpacity;
    this.rainLines.visible = this.currentRainOpacity > 0.02;
    if (this.rainLines.visible) {
      this.rainLines.position.set(carX, carY, carZ);
      const rp = this.rainPositions;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let ry = rp[i * 6 + 1] - this.rainSpeeds[i] * dt;
        let rx = rp[i * 6] - 2.4 * dt;
        if (ry < -2) {
          ry += 34;
          rx = (Math.random() - 0.5) * 62;
        }
        rp[i * 6] = rx;
        rp[i * 6 + 1] = ry;
        rp[i * 6 + 3] = rx - 0.18;
        rp[i * 6 + 4] = ry - 1.5;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Floating warm breeze motes
    const moteMat = this.motes.material as THREE.PointsMaterial;
    const moteTarget = weather.id === 'rain' ? 0 : mood.isNight ? 0.18 : 0.34;
    moteMat.opacity += (moteTarget - moteMat.opacity) * kFog;
    this.motes.visible = moteMat.opacity > 0.02;
    if (this.motes.visible) {
      this.motes.position.set(carX, carY, carZ);
      const mp = this.motePositions;
      for (let i = 0; i < MOTE_COUNT; i++) {
        mp[i * 3] += Math.sin(elapsed * 0.6 + i) * 0.35 * dt;
        mp[i * 3 + 1] += Math.cos(elapsed * 0.45 + i * 1.7) * 0.18 * dt;
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
