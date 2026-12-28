import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAMERA_ORDER,
  CameraMode,
  CarModelId,
  ColorblindMode,
  GameMode,
  GamePhase,
  HudSnapshot,
  MOOD_PRESETS,
  PaintId,
  QualityPresetId,
  RadioStationId,
  SeasonId,
  TimeOfDay,
  WEATHER_PRESETS,
  WeatherMode,
} from './types';
import {
  CAR_SPECS,
  PAINT_PRESETS,
  QUALITY_PRESETS,
} from './presets';
import {
  CarInput,
  CarState,
  MAX_ACCUM_DT,
  VehicleTuning,
  createInitialCarState,
  resolveSoftObstacles,
  stepCarPhysics,
  triggerRoadReset,
} from './physics';
import {
  createBridgeWoodTexture,
  createCloudTexture,
  createContactShadowTexture,
  createRoadTextures,
  createRockTextures,
  createSoftDotTexture,
  createTerrainBumpTexture,
} from './textures';
import { buildTouringCar, CarRig } from './carBuilder';
import { WorldChunkManager } from './chunkManager';
import { AtmosphereSystem } from './atmosphere';
import { TireTrackPool } from './tireTracks';
import { ParticlePool } from './particles';
import { AmbientAudioEngine } from './audio';
import { PlanarRoadReflection } from './planarReflection';
import { DriftlinePostProcessing } from './postProcessing';
import { SavedPrefs, loadSavedSession, saveSession } from './storage';
import { driveSurfaceAt, getBiomeBlendAt, openWorldSurfaceAt } from './worldMath';

const FIXED_DT = 1 / 60;
const WEATHER_CYCLE_ORDER: ReadonlyArray<WeatherMode> = ['clear', 'mist', 'rain'];

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onToggleSettings?: () => void;
  storageWarning?: string | null;
}

export class DriftlineEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private readonly shadowTex: THREE.CanvasTexture;
  private readonly softDotTex: THREE.CanvasTexture;

  private car: CarState;
  private carRig: CarRig;
  private readonly world: WorldChunkManager;
  private readonly atmosphere: AtmosphereSystem;
  private readonly tireTracks: TireTrackPool;
  private readonly particles: ParticlePool;
  private readonly audio: AmbientAudioEngine;
  private readonly planarReflection: PlanarRoadReflection | null;
  private readonly postProcessing: DriftlinePostProcessing | null;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private phase: GamePhase = 'title';
  private gameMode: GameMode;
  private timeOfDay: TimeOfDay;
  private autoCycleTime: boolean;
  private timeProgress = 0.65; // 0..1 continuous sun clock (0.65 = golden hour)
  private weather: WeatherMode;
  private autoCycleWeather: boolean;
  private weatherTimer = 0;
  private season: SeasonId;
  private cameraMode: CameraMode;
  private carModel: CarModelId;
  private paintId: PaintId;
  private quality: QualityPresetId;
  private maxSpeedKmh: number;
  private cruiseTargetKmh: number;
  private autoCruise = false;
  private pureZen = false;
  private hudHidden = false;
  private settingsOpen = false;
  private radioStation: RadioStationId;
  private muted: boolean;
  private volume: number;
  private letterbox: boolean;
  private vignette: boolean;
  private filmGrain: boolean;
  private reducedMotion: boolean;
  private highContrast: boolean;
  private colorblindMode: ColorblindMode;
  private showSpeedometer: boolean;
  private showHints: boolean;
  private storageWarning: string | null;
  private webglLost = false;
  private hasSavedSession = false;
  private savedDistanceKm = 0;
  private lastSessionSaveMs = 0;

  private readonly input: CarInput = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  };
  private readonly touchInput: CarInput = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  };
  private readonly keysPressed = new Set<string>();
  private gamepadPrevButtons: boolean[] = [];

  private orbitAngle = 0.55;
  private orbitPitch = 0.24;
  private orbitDistance = 11.5;
  private isDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private tripodAnchor = new THREE.Vector3();
  private tripodActiveS = -9999;

  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camInitialized = false;
  private trackTimer = 0;
  private particleTimer = 0;
  private wasVista = false;

  private accumulator = 0;
  private elapsed = 0;
  private lastFrameMs = 0;
  private hudEmitTimer = 0;
  private frameId = 0;
  private fpsSamples = 0;
  private fpsTimer = 0;
  private activeFps = 60;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver;

  private readonly _desiredCamPos = new THREE.Vector3();
  private readonly _desiredCamLook = new THREE.Vector3();
  private readonly _carQuat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _rearWheelPos = new THREE.Vector3();
  private readonly _sunWorldPos = new THREE.Vector3();
  private readonly _carCenterWorld = new THREE.Vector3();
  private readonly _exhaustLocal = new THREE.Vector3();

  constructor(container: HTMLElement, prefs: SavedPrefs, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.gameMode = prefs.gameMode;
    this.timeOfDay = prefs.timeOfDay;
    this.autoCycleTime = prefs.autoCycleTime;
    this.weather = prefs.weather;
    this.autoCycleWeather = prefs.autoCycleWeather;
    this.season = prefs.season;
    this.cameraMode = prefs.cameraMode;
    this.carModel = prefs.carModel;
    this.paintId = prefs.paintId;
    this.quality = prefs.quality;
    this.maxSpeedKmh = prefs.maxSpeedKmh;
    this.cruiseTargetKmh = prefs.cruiseTargetKmh;
    this.radioStation = prefs.radioStation;
    this.muted = prefs.muted;
    this.volume = prefs.volume;
    this.letterbox = prefs.letterbox;
    this.vignette = prefs.vignette;
    this.filmGrain = prefs.filmGrain;
    this.reducedMotion = prefs.reducedMotion;
    this.highContrast = prefs.highContrast;
    this.colorblindMode = prefs.colorblindMode;
    this.showSpeedometer = prefs.showSpeedometer;
    this.showHints = prefs.showHints;
    this.storageWarning = callbacks.storageWarning ?? null;

    const saved = loadSavedSession();
    if (saved) {
      this.hasSavedSession = true;
      this.savedDistanceKm = saved.distanceKm;
    }

    this.timeProgress = this.timeOfDayToProgress(this.timeOfDay);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);

    const qCfg = QUALITY_PRESETS[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.pixelRatioCap));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = MOOD_PRESETS[this.timeOfDay].exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && qCfg.enableShadows;
    this.renderer.shadowMap.type = this.isSoftwareGl ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 860);

    // Subtle procedural environment reflection for clearcoat paint & chrome
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = envTarget.texture;
    this.scene.environmentIntensity = 0.56;
    roomEnv.dispose();
    pmrem.dispose();
    this.disposables.push(envTarget);

    // Shared procedural PBR textures
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
    const roadTextures = createRoadTextures(maxAniso);
    const rockTextures = createRockTextures(maxAniso);
    const bridgeWoodTex = createBridgeWoodTexture(maxAniso);
    this.shadowTex = createContactShadowTexture();
    const cloudTex = createCloudTexture();
    const terrainBumpTex = createTerrainBumpTexture();
    this.softDotTex = createSoftDotTexture();
    this.disposables.push(
      roadTextures.map,
      roadTextures.normalMap,
      roadTextures.roughnessMap,
      rockTextures.map,
      rockTextures.normalMap,
      bridgeWoodTex,
      this.shadowTex,
      cloudTex,
      terrainBumpTex,
      this.softDotTex,
    );

    const mood = MOOD_PRESETS[this.timeOfDay];
    const weather = WEATHER_PRESETS[this.weather];
    const useComposer = !this.isSoftwareGl && qCfg.enablePostProcessing;

    this.atmosphere = new AtmosphereSystem(
      this.scene,
      cloudTex,
      this.softDotTex,
      mood,
      weather,
      !useComposer,
    );
    this.atmosphere.setShadowQuality(!this.isSoftwareGl && qCfg.enableShadows, qCfg.shadowMapSize);

    this.world = new WorldChunkManager(
      this.scene,
      roadTextures,
      rockTextures,
      bridgeWoodTex,
      terrainBumpTex,
      this.atmosphere.sharedFogUniforms,
      mood,
      this.season,
    );
    this.world.setChunksAhead(qCfg.chunksAhead);
    this.world.setMode(this.gameMode);

    this.car = createInitialCarState(0, this.gameMode);
    this.car.cruiseSpeed = this.cruiseTargetKmh / 3.6;

    const paint = PAINT_PRESETS[this.paintId];
    this.carRig = buildTouringCar(this.shadowTex, this.softDotTex, this.carModel, paint.hex, paint.roofHex);
    this.scene.add(this.carRig.root);

    this.tireTracks = new TireTrackPool(this.scene);
    this.particles = new ParticlePool(this.scene, this.softDotTex);

    this.audio = new AmbientAudioEngine();
    this.audio.setEngineVoice(CAR_SPECS[this.carModel].engineVoice);
    this.audio.setMuted(this.muted);
    this.audio.setVolume(this.volume);
    this.audio.setRadioStation(this.radioStation);

    this.planarReflection = !this.isSoftwareGl
      ? new PlanarRoadReflection(
          Math.max(128, Math.floor(width * qCfg.reflectionScale)),
          Math.max(128, Math.floor(height * qCfg.reflectionScale)),
        )
      : null;

    this.postProcessing = !this.isSoftwareGl
      ? new DriftlinePostProcessing(this.renderer, this.scene, this.camera, width, height)
      : null;

    this.syncCarTransform();
    this.updateCamera(1, true);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.emitHud();
    this.loop(this.lastFrameMs);
  }

  private timeOfDayToProgress(t: TimeOfDay): number {
    switch (t) {
      case 'dawn':
        return 0.22;
      case 'noon':
        return 0.5;
      case 'golden':
        return 0.72;
      case 'dusk':
        return 0.92;
    }
  }

  private getCurrentTuning(): VehicleTuning {
    const spec = CAR_SPECS[this.carModel];
    return {
      maxSpeedMs: this.maxSpeedKmh / 3.6,
      engineAccel: spec.engineAccel,
      brakeDecel: spec.brakeDecel,
      gripScale: spec.gripScale,
      driftBoost: spec.driftBoost,
      suspSpring: spec.suspSpring,
      suspDamp: spec.suspDamp,
    };
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    el.addEventListener('wheel', this.handleWheel, { passive: true });
    el.addEventListener('webglcontextlost', this.handleContextLost, false);
    el.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglLost = true;
    this.emitHud();
  };

  private handleContextRestored = (): void => {
    this.webglLost = false;
    this.emitHud();
  };

  private handleWindowBlur = (): void => {
    this.keysPressed.clear();
    this.syncKeyboardInput();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    // Ignore typing inside input elements
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }

    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)
    ) {
      e.preventDefault();
    }

    this.keysPressed.add(code);
    this.syncKeyboardInput();

    if (e.repeat) return;

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startDrive();
      }
      return;
    }

    switch (code) {
      case 'KeyC':
        if (this.phase === 'playing') this.toggleAutoCruise();
        break;
      case 'KeyR':
        if (this.phase === 'playing') this.resetToRoad();
        break;
      case 'KeyH':
        this.toggleHudHidden();
        break;
      case 'KeyV':
        this.cycleCamera();
        break;
      case 'KeyM':
        this.setMuted(!this.muted);
        break;
      case 'KeyP':
        this.togglePhotoMode();
        break;
      case 'KeyE':
        this.toggleStepOut();
        break;
      case 'KeyZ':
        if (this.phase === 'playing') this.togglePureZen();
        break;
      case 'Escape':
        if (this.phase === 'photo') {
          this.setPhase('playing');
        } else if (this.phase === 'exited') {
          this.setPhase('playing');
        }
        break;
      default:
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
    this.syncKeyboardInput();
  };

  private syncKeyboardInput(): void {
    const k = this.keysPressed;
    this.input.throttle = k.has('KeyW') || k.has('ArrowUp');
    this.input.brake = k.has('KeyS') || k.has('ArrowDown');
    this.input.left = k.has('KeyA') || k.has('ArrowLeft');
    this.input.right = k.has('KeyD') || k.has('ArrowRight');
    this.input.handbrake = k.has('Space');
  }

  private pollGamepad(): CarInput | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        pad = p;
        break;
      }
    }
    if (!pad) return null;

    const btn = (idx: number): boolean => Boolean(pad?.buttons[idx]?.pressed);
    const prev = (idx: number): boolean => Boolean(this.gamepadPrevButtons[idx]);

    // Edge-triggered actions
    if (btn(3) && !prev(3)) this.cycleCamera(); // Y
    if (btn(1) && !prev(1)) this.toggleAutoCruise(); // B
    if (btn(2) && !prev(2)) this.resetToRoad(); // X
    this.gamepadPrevButtons = pad.buttons.map((b) => b.pressed);

    const steer = pad.axes[0] ?? 0;
    const rt = pad.buttons[7]?.value ?? 0;
    const lt = pad.buttons[6]?.value ?? 0;

    return {
      throttle: rt > 0.25,
      brake: lt > 0.25,
      left: steer < -0.22,
      right: steer > 0.22,
      handbrake: btn(0),
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.cameraMode !== 'orbit' && this.phase !== 'photo') return;
    this.isDragging = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.orbitAngle -= dx * 0.007;
    this.orbitPitch = Math.max(0.06, Math.min(1.12, this.orbitPitch + dy * 0.005));
  };

  private handlePointerUp = (): void => {
    this.isDragging = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.cameraMode !== 'orbit' && this.phase !== 'photo') return;
    this.orbitDistance = Math.max(5.5, Math.min(28, this.orbitDistance + e.deltaY * 0.01));
  };

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const qCfg = QUALITY_PRESETS[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.pixelRatioCap));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.planarReflection?.setResolutionScale(qCfg.reflectionScale, width, height);
    this.postProcessing?.resize(width, height);
  }

  // --- Public UI Controls ---

  startDrive(): void {
    this.audio.unlock();
    this.phase = 'playing';
    this.car.cruiseSpeed = this.cruiseTargetKmh / 3.6;
    this.emitHud();
  }

  setGameMode(mode: GameMode): void {
    if (mode === this.gameMode) return;
    this.gameMode = mode;
    this.world.setMode(mode);
    this.car = createInitialCarState(0, mode);
    this.car.cruiseSpeed = this.cruiseTargetKmh / 3.6;
    this.tireTracks.clear();
    this.particles.clear();
    this.tripodActiveS = -9999;
    this.camInitialized = false;
    this.syncCarTransform();
    this.world.update(this.car.x, this.car.y, this.car.z, this.elapsed, 0.016);
    this.updateCamera(1, true);
    this.emitHud();
  }

  continueSavedDrive(): void {
    const saved = loadSavedSession();
    this.audio.unlock();
    if (saved) {
      const savedMode: GameMode = saved.gameMode ?? 'road';
      this.gameMode = savedMode;
      this.world.setMode(savedMode);
      this.car = createInitialCarState(saved.s, savedMode, saved.x ?? 0, saved.z ?? 0);
      this.car.distance = saved.distanceKm * 1000;
      this.car.cruiseSpeed = this.cruiseTargetKmh / 3.6;
      this.timeOfDay = saved.timeOfDay;
      this.weather = saved.weather;
      this.season = saved.season;
      this.applyAtmosphere(true);
      this.tireTracks.clear();
      this.particles.clear();
      this.camInitialized = false;
      this.syncCarTransform();
      this.world.update(this.car.x, this.car.y, this.car.z, this.elapsed, 0.016);
    }
    this.phase = 'playing';
    this.emitHud();
  }

  private setPhase(p: GamePhase): void {
    this.phase = p;
    if (p === 'playing') {
      this.atmosphere.setSunAngleOverride(this.autoCycleTime ? this.computeSunElev() : null, null);
    }
    this.emitHud();
  }

  togglePhotoMode(): void {
    if (this.phase === 'title') return;
    if (this.phase === 'photo') {
      this.phase = 'playing';
      this.atmosphere.setSunAngleOverride(this.autoCycleTime ? this.computeSunElev() : null, null);
    } else {
      this.phase = 'photo';
      this.orbitAngle = 0.7;
      this.orbitPitch = 0.18;
      this.orbitDistance = 9.2;
    }
    this.emitHud();
  }

  toggleStepOut(): void {
    if (this.phase === 'title' || this.phase === 'photo') return;
    if (this.phase === 'exited') {
      this.phase = 'playing';
    } else if (Math.abs(this.car.speed) < 3.5 || this.autoCruise) {
      this.autoCruise = false;
      this.car.speed = 0;
      this.car.vx = 0;
      this.car.vz = 0;
      this.phase = 'exited';
    }
    this.emitHud();
  }

  captureScreenshot(): void {
    const useComposer =
      !this.isSoftwareGl && QUALITY_PRESETS[this.quality].enablePostProcessing && this.postProcessing !== null;
    if (useComposer && this.postProcessing) {
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    try {
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `driftline-${Date.now()}.png`;
      a.click();
    } catch {
      // Ignore tainted canvas / blocked download silently
    }
  }

  setPhotoTimeProgress(progress: number): void {
    this.timeProgress = Math.max(0, Math.min(1, progress));
    this.applyProgressToMood();
    this.emitHud();
  }

  setSettingsOpen(open: boolean): void {
    this.settingsOpen = open;
    this.audio.setDucked(open);
  }

  setTimeOfDay(time: TimeOfDay): void {
    this.timeOfDay = time;
    this.autoCycleTime = false;
    this.timeProgress = this.timeOfDayToProgress(time);
    this.atmosphere.setSunAngleOverride(null, null);
    this.applyAtmosphere(false);
    this.emitHud();
  }

  setAutoCycleTime(enabled: boolean): void {
    this.autoCycleTime = enabled;
    if (!enabled) {
      this.atmosphere.setSunAngleOverride(null, null);
    }
    this.emitHud();
  }

  setWeather(weather: WeatherMode): void {
    this.weather = weather;
    this.autoCycleWeather = false;
    this.applyAtmosphere(false);
    this.emitHud();
  }

  setAutoCycleWeather(enabled: boolean): void {
    this.autoCycleWeather = enabled;
    this.weatherTimer = 0;
    this.emitHud();
  }

  setSeason(season: SeasonId): void {
    this.season = season;
    this.applyAtmosphere(false);
    this.emitHud();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (mode === 'tripod') {
      this.tripodActiveS = -9999;
    }
    this.emitHud();
  }

  cycleCamera(): void {
    const idx = CAMERA_ORDER.indexOf(this.cameraMode);
    this.setCameraMode(CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length]);
  }

  setCarModel(model: CarModelId): void {
    if (model === this.carModel) return;
    this.carModel = model;
    this.scene.remove(this.carRig.root);
    this.carRig.dispose();
    const paint = PAINT_PRESETS[this.paintId];
    this.carRig = buildTouringCar(this.shadowTex, this.softDotTex, model, paint.hex, paint.roofHex);
    this.scene.add(this.carRig.root);
    this.audio.setEngineVoice(CAR_SPECS[model].engineVoice);
    this.syncCarTransform();
    this.emitHud();
  }

  setPaint(paintId: PaintId): void {
    this.paintId = paintId;
    const p = PAINT_PRESETS[paintId];
    this.carRig.setPaint(p.hex, p.roofHex);
    this.emitHud();
  }

  setQuality(quality: QualityPresetId): void {
    this.quality = quality;
    const qCfg = QUALITY_PRESETS[quality];
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.pixelRatioCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && qCfg.enableShadows;
    this.atmosphere.setShadowQuality(!this.isSoftwareGl && qCfg.enableShadows, qCfg.shadowMapSize);
    this.atmosphere.setDirectEncode(this.isSoftwareGl || !qCfg.enablePostProcessing);
    this.world.setChunksAhead(qCfg.chunksAhead);
    this.planarReflection?.setResolutionScale(qCfg.reflectionScale, width, height);
    this.emitHud();
  }

  setMaxSpeedKmh(kmh: number): void {
    this.maxSpeedKmh = Math.max(60, Math.min(180, kmh));
    this.emitHud();
  }

  setCruiseTargetKmh(kmh: number): void {
    this.cruiseTargetKmh = Math.max(35, Math.min(130, kmh));
    this.car.cruiseSpeed = this.cruiseTargetKmh / 3.6;
    this.emitHud();
  }

  toggleAutoCruise(): void {
    this.audio.unlock();
    this.autoCruise = !this.autoCruise;
    this.emitHud();
  }

  togglePureZen(): void {
    this.audio.unlock();
    this.pureZen = !this.pureZen;
    if (this.pureZen) {
      this.autoCruise = true;
    }
    this.emitHud();
  }

  toggleHudHidden(): void {
    this.hudHidden = !this.hudHidden;
    this.emitHud();
  }

  resetToRoad(): void {
    this.audio.unlock();
    if (this.phase === 'exited') this.phase = 'playing';
    triggerRoadReset(this.car, this.gameMode);
    this.emitHud();
  }

  setRadioStation(station: RadioStationId): void {
    this.audio.unlock();
    this.radioStation = station;
    this.audio.setRadioStation(station);
    this.emitHud();
  }

  setMuted(muted: boolean): void {
    this.audio.unlock();
    this.muted = muted;
    this.audio.setMuted(muted);
    this.emitHud();
  }

  setVolume(vol: number): void {
    this.audio.unlock();
    this.volume = Math.max(0, Math.min(1, vol));
    this.audio.setVolume(this.volume);
    if (this.muted && this.volume > 0) {
      this.muted = false;
      this.audio.setMuted(false);
    }
    this.emitHud();
  }

  setVisualOption(key: 'letterbox' | 'vignette' | 'filmGrain' | 'reducedMotion' | 'highContrast' | 'showSpeedometer' | 'showHints', val: boolean): void {
    this[key] = val;
    this.emitHud();
  }

  setColorblindMode(mode: ColorblindMode): void {
    this.colorblindMode = mode;
    this.emitHud();
  }

  setTouchControl(control: keyof CarInput, active: boolean): void {
    if (active) this.audio.unlock();
    this.touchInput[control] = active;
  }

  unlockAudio(): void {
    this.audio.unlock();
    this.emitHud();
  }

  private applyAtmosphere(instant: boolean): void {
    const mood = MOOD_PRESETS[this.timeOfDay];
    const weather = WEATHER_PRESETS[this.weather];
    this.atmosphere.applyMood(mood, weather, instant);
    this.world.applyMood(mood, weather, this.season, instant);
  }

  private computeSunElev(): number {
    // Maps 0..1 day progress to graceful sun elevation arc
    const wave = Math.sin((this.timeProgress - 0.15) * Math.PI * 1.45);
    return Math.max(0.11, Math.min(0.95, 0.12 + Math.max(0, wave) * 0.8));
  }

  private applyProgressToMood(): void {
    const p = this.timeProgress;
    const nextTime: TimeOfDay = p < 0.3 ? 'dawn' : p < 0.62 ? 'noon' : p < 0.82 ? 'golden' : 'dusk';
    if (nextTime !== this.timeOfDay) {
      this.timeOfDay = nextTime;
      this.applyAtmosphere(false);
    }
    this.atmosphere.setSunAngleOverride(this.computeSunElev(), 0.25 + (p - 0.5) * 0.7);
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.frameId = requestAnimationFrame(this.loop);

    const rawDt = Math.min((nowMs - this.lastFrameMs) / 1000, MAX_ACCUM_DT);
    this.lastFrameMs = nowMs;

    // Rolling FPS counter
    this.fpsSamples++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.6) {
      this.activeFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    if (!this.webglLost) {
      this.elapsed += rawDt;
      this.update(rawDt);
      this.renderFrame();
    }

    this.hudEmitTimer += rawDt;
    if (this.hudEmitTimer >= 0.085) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  };

  private update(dt: number): void {
    // Autonomous day/night clock (~4 minutes full peaceful cycle)
    if (this.autoCycleTime && this.phase !== 'photo') {
      this.timeProgress = (this.timeProgress + dt / 240) % 1;
      this.applyProgressToMood();
    }

    // Autonomous weather evolution (~75 seconds per mood drift)
    if (this.autoCycleWeather && this.phase === 'playing') {
      this.weatherTimer += dt;
      if (this.weatherTimer >= 75) {
        this.weatherTimer = 0;
        const idx = WEATHER_CYCLE_ORDER.indexOf(this.weather);
        this.weather = WEATHER_CYCLE_ORDER[(idx + 1) % WEATHER_CYCLE_ORDER.length];
        this.applyAtmosphere(false);
      }
    }

    const gpInput = this.phase === 'playing' ? this.pollGamepad() : null;
    const isFrozen = this.phase === 'photo' || this.phase === 'exited';

    if (!isFrozen) {
      this.accumulator = Math.min(this.accumulator + dt, MAX_ACCUM_DT);
      const isTitleCruise = this.phase === 'title';
      const cruiseActive = isTitleCruise || this.autoCruise || this.pureZen;
      const isWet = WEATHER_PRESETS[this.weather].wetness > 0.35;
      const tuning = this.getCurrentTuning();

      const combined: CarInput = isTitleCruise
        ? { throttle: false, brake: false, left: false, right: false, handbrake: false }
        : {
            throttle: this.input.throttle || this.touchInput.throttle || Boolean(gpInput?.throttle),
            brake: this.input.brake || this.touchInput.brake || Boolean(gpInput?.brake),
            left: this.input.left || this.touchInput.left || Boolean(gpInput?.left),
            right: this.input.right || this.touchInput.right || Boolean(gpInput?.right),
            handbrake: this.input.handbrake || this.touchInput.handbrake || Boolean(gpInput?.handbrake),
          };

      while (this.accumulator >= FIXED_DT) {
        stepCarPhysics(this.car, combined, FIXED_DT, cruiseActive, {
          isWet,
          pureZen: this.pureZen,
          tuning,
          mode: this.gameMode,
        });
        const nearby = this.world.getObstaclesNear(this.car.x, this.car.z, 10);
        if (nearby.length > 0) {
          resolveSoftObstacles(this.car, nearby);
        }
        this.accumulator -= FIXED_DT;
      }

      this.spawnTireTracks(dt);
      this.spawnParticles(dt);
    }

    this.tireTracks.update(dt);
    this.particles.update(dt, this.camera, QUALITY_PRESETS[this.quality].enableParticles);
    this.syncCarTransform();

    this.world.update(this.car.x, this.car.y, this.car.z, this.elapsed, dt);
    this.atmosphere.update(
      dt,
      this.elapsed,
      this.car.x,
      this.car.y,
      this.car.z,
      this.scene,
      this.renderer,
      QUALITY_PRESETS[this.quality].enableGodRays,
    );

    this.updateCamera(dt, false);

    // Subtle vista arrival chord swell
    const vistaNow =
      this.gameMode === 'open'
        ? openWorldSurfaceAt(this.car.x, this.car.z).isVista
        : driveSurfaceAt(this.car.x, this.car.z, this.car.y).road.isVista;
    if (vistaNow && !this.wasVista && this.phase === 'playing') {
      this.audio.playVistaSwell();
    }
    this.wasVista = vistaNow;

    // Auto-save drive session quietly every 5 seconds while progressing
    const nowMs = performance.now();
    if (this.phase === 'playing' && this.car.distance > 80 && nowMs - this.lastSessionSaveMs > 5000) {
      this.lastSessionSaveMs = nowMs;
      const s = Math.max(0, -this.car.z);
      saveSession({
        s,
        distanceKm: this.car.distance / 1000,
        timeOfDay: this.timeOfDay,
        weather: this.weather,
        season: this.season,
        gameMode: this.gameMode,
        x: this.car.x,
        z: this.car.z,
      });
      this.hasSavedSession = true;
      this.savedDistanceKm = this.car.distance / 1000;
    }

    this.audio.update(
      dt,
      this.phase === 'exited' ? 0 : this.car.speed,
      this.car.rpmRatio,
      this.car.engineLoad,
      this.car.surface,
      this.weather === 'rain',
      this.car.suspImpulse,
      this.car.drifting,
    );
  }

  private renderFrame(): void {
    const qCfg = QUALITY_PRESETS[this.quality];
    const activeWeather = WEATHER_PRESETS[this.weather];
    const useComposer = !this.isSoftwareGl && qCfg.enablePostProcessing && this.postProcessing !== null;

    // Only render expensive planar mirror in road mode when road is damp/wet or near a lake
    const lake =
      this.gameMode === 'open' ? 0 : driveSurfaceAt(this.car.x, this.car.z, this.car.y).road.lakeFactor;
    const needPlanar =
      this.gameMode === 'road' && qCfg.enablePlanarReflection && (activeWeather.wetness > 0.12 || lake > 0.25);

    if (this.planarReflection) {
      const rendered = this.planarReflection.update(
        this.renderer,
        this.scene,
        this.camera,
        this.car.y + 0.04,
        this.world.getRoadMeshesForHide(),
        needPlanar,
      );
      this.world.setPlanarReflection(
        this.planarReflection.renderTarget.texture,
        this.planarReflection.textureMatrix,
        rendered,
      );
    } else {
      this.world.setPlanarReflection(null, null, false);
    }

    if (useComposer && this.postProcessing) {
      this.atmosphere.getSunWorldPosition(this.car.x, this.car.y, this.car.z, this._sunWorldPos);
      this._sunWorldPos.project(this.camera);
      const sunUvX = this._sunWorldPos.x * 0.5 + 0.5;
      const sunUvY = this._sunWorldPos.y * 0.5 + 0.5;
      const sunFacing = this._sunWorldPos.z < 1.0 ? 1.0 : 0.0;
      const activeMood = MOOD_PRESETS[this.timeOfDay];
      const rayGain =
        activeMood.rayStrength *
        sunFacing *
        (this.weather === 'rain' ? 0.15 : this.weather === 'mist' ? 0.55 : 0.9);
      this.postProcessing.godRaysPass.uniforms.uSunScreenPos.value.set(sunUvX, sunUvY);
      this.postProcessing.godRaysPass.uniforms.uSunColor.value.setHex(activeMood.sunDiscGlow);
      this.postProcessing.godRaysPass.uniforms.uStrength.value = rayGain * 0.42;

      this._carCenterWorld.set(this.car.x, this.car.y + 0.85, this.car.z);
      this._carCenterWorld.project(this.camera);
      const speedNorm =
        this.phase === 'title' || this.reducedMotion ? 0 : Math.min(Math.abs(this.car.speed) / 34, 1.0);
      this.postProcessing.motionBlurPass.uniforms.uSpeedNorm.value = speedNorm;
      this.postProcessing.motionBlurPass.uniforms.uTurnOffset.value = this.car.steerAngle * 0.9;
      this.postProcessing.motionBlurPass.uniforms.uCarCenter.value.set(
        this._carCenterWorld.x * 0.5 + 0.5,
        this._carCenterWorld.y * 0.5 + 0.5,
      );
      this.postProcessing.motionBlurPass.uniforms.uIsHoodCam.value =
        this.cameraMode === 'hood' || this.cameraMode === 'cabin' ? 1.0 : 0.0;
      this.postProcessing.motionBlurPass.uniforms.uCarSharpness.value =
        this.cameraMode === 'orbit' ? 0.85 : 1.0;

      this.postProcessing.configure({
        enableSSAO: qCfg.enableSSAO,
        enableGodRays: qCfg.enableGodRays,
        enableMotionBlur: qCfg.enableMotionBlur && !this.reducedMotion,
        vignette: this.vignette,
        filmGrain: this.filmGrain,
        photoMode: this.phase === 'photo',
        elapsed: this.elapsed,
      });
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private syncCarTransform(): void {
    const mood = MOOD_PRESETS[this.timeOfDay];
    this.carRig.root.position.set(this.car.x, this.car.y, this.car.z);
    this.carRig.root.rotation.set(0, this.car.heading, 0);

    this.carRig.bodyGroup.position.y = this.car.suspOffset;
    this.carRig.bodyGroup.rotation.order = 'YXZ';
    this.carRig.bodyGroup.rotation.set(this.car.pitch, 0, -this.car.roll);

    this.carRig.updateIndependentWheels(
      this.car.wheelCompress[0],
      this.car.wheelCompress[1],
      this.car.wheelCompress[2],
      this.car.wheelCompress[3],
    );

    for (const fw of this.carRig.frontWheels) {
      fw.rotation.y = this.car.steerAngle;
    }
    for (const wm of this.carRig.wheelMeshes) {
      wm.rotation.x = -this.car.wheelSpin;
    }

    const isInterior = this.phase !== 'photo' && this.phase !== 'exited' && (this.cameraMode === 'hood' || this.cameraMode === 'cabin');
    this.carRig.setInteriorView(isInterior);
    this.carRig.setInteriorGlow(mood.isNight ? 1.0 : this.timeOfDay === 'dawn' ? 0.45 : 0.08);

    const brakeActive = this.car.braking || this.car.drifting;
    const isDark = mood.isNight || this.timeOfDay === 'dawn' || this.weather === 'rain';
    this.carRig.taillightMat.emissiveIntensity = brakeActive ? 2.6 : isDark ? 1.3 : 0.55;
    this.carRig.brakeCoreMat.emissiveIntensity = brakeActive ? 3.8 : isDark ? 1.8 : 0.9;

    const hlGain = mood.headlightIntensity;
    this.carRig.headlightMat.emissiveIntensity = isDark ? 1.9 : 0.72;
    this.carRig.headlightCoreMat.color.setHex(0xfff4cf).multiplyScalar(isDark ? 2.8 : 1.35);
    for (const spot of this.carRig.headlightSpots) {
      spot.intensity = hlGain * 4.2;
    }
    for (const cone of this.carRig.headlightCones) {
      cone.visible = hlGain > 0.3;
      const mat = cone.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.08, hlGain * 0.032);
    }

    const throttleNorm = this.autoCruise || this.phase === 'title' ? 0.45 : this.input.throttle || this.touchInput.throttle ? 1.0 : 0.0;
    this.carRig.updateFlames(this.elapsed, throttleNorm, this.car.speed, this.car.drifting);
  }

  private spawnTireTracks(dt: number): void {
    const offRoad = !this.car.onRoad && Math.abs(this.car.speed) > 2.2;
    const slipping = (this.car.drifting || this.car.slip > 2.4) && Math.abs(this.car.speed) > 3.5;
    if (!offRoad && !slipping) return;

    this.trackTimer += dt;
    if (this.trackTimer < 0.048) return;
    this.trackTimer = 0;

    this._euler.set(0, this.car.heading, 0);
    this._carQuat.setFromEuler(this._euler);
    for (const sx of [-0.84, 0.84]) {
      this._rearWheelPos.set(sx, 0, 1.25).applyQuaternion(this._carQuat);
      const wx = this.car.x + this._rearWheelPos.x;
      const wz = this.car.z + this._rearWheelPos.z;
      const surf =
        this.gameMode === 'open' ? openWorldSurfaceAt(wx, wz) : driveSurfaceAt(wx, wz, this.car.y);
      if (surf.inWater) continue;
      this.tireTracks.stamp(
        wx,
        surf.height,
        wz,
        this.car.heading,
        surf.normalX,
        surf.normalY,
        surf.normalZ,
        surf.onRoad,
      );
    }
  }

  private spawnParticles(dt: number): void {
    if (!QUALITY_PRESETS[this.quality].enableParticles) return;
    this.particleTimer += dt;
    if (this.particleTimer < 0.055) return;
    this.particleTimer = 0;

    const absSpd = Math.abs(this.car.speed);
    this._euler.set(0, this.car.heading, 0);
    this._carQuat.setFromEuler(this._euler);

    // Exhaust wisp on combustion cars
    if (this.carModel !== 'ev' && absSpd > 2) {
      this._exhaustLocal.set(0.56, 0.3, 2.5).applyQuaternion(this._carQuat);
      this.particles.emit(
        this.car.x + this._exhaustLocal.x,
        this.car.y + this._exhaustLocal.y,
        this.car.z + this._exhaustLocal.z,
        (Math.random() - 0.5) * 0.6,
        0.5 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.6,
        0.18,
        0.72,
        0.65,
        0xeae4d8,
      );
    }

    // Drift tire smoke, water splash spray, rain mist spray, or gravel kick-up
    const inWater = this.car.surface === 'water';
    const emitWheels =
      (inWater && absSpd > 2.2) ||
      (this.car.drifting && absSpd > 5) ||
      (this.weather === 'rain' && absSpd > 8) ||
      ((this.car.surface === 'gravel' || this.car.surface === 'grass') && absSpd > 6);
    if (!emitWheels) return;

    const colorHex = inWater
      ? 0xdceef7
      : this.car.drifting
        ? 0xe8e8e6
        : this.weather === 'rain'
          ? 0xd2e2ed
          : 0xa69478;
    for (const sx of [-0.84, 0.84]) {
      this._rearWheelPos.set(sx, inWater ? 0.28 : 0.16, 1.32).applyQuaternion(this._carQuat);
      this.particles.emit(
        this.car.x + this._rearWheelPos.x,
        this.car.y + this._rearWheelPos.y,
        this.car.z + this._rearWheelPos.z,
        (Math.random() - 0.5) * (inWater ? 2.4 : 1.4),
        (inWater ? 1.4 : 0.4) + Math.random() * (inWater ? 1.6 : 0.8),
        (Math.random() - 0.5) * (inWater ? 2.4 : 1.4),
        inWater ? 0.34 : 0.24,
        inWater ? 1.2 : 0.95,
        0.55,
        colorHex,
      );
    }
  }

  private updateCamera(dt: number, instant: boolean): void {
    this._euler.set(0, this.car.heading, 0);
    this._carQuat.setFromEuler(this._euler);
    const speedRatio = Math.min(Math.abs(this.car.speed) / 30, 1);

    if (this.phase === 'title') {
      const sway = Math.sin(this.elapsed * 0.22) * 1.5;
      this._desiredCamPos.set(sway + 2.8, 3.05, 8.8).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(0, 1.55, -14).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 52;
    } else if (this.phase === 'exited') {
      // Serene standing perspective just off the driver's door looking down the valley
      this._desiredCamPos.set(-3.1, 1.72, 1.6).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(0, 1.3, -18).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 54;
    } else if (this.phase === 'photo' || this.cameraMode === 'orbit') {
      if (!this.isDragging && this.phase !== 'photo') {
        this.orbitAngle += dt * 0.08;
      }
      const d = this.orbitDistance;
      const cx = Math.sin(this.orbitAngle) * Math.cos(this.orbitPitch) * d;
      const cy = Math.max(1.2, Math.sin(this.orbitPitch) * d + 1.15);
      const cz = Math.cos(this.orbitAngle) * Math.cos(this.orbitPitch) * d;
      this._desiredCamPos.set(this.car.x + cx, this.car.y + cy, this.car.z + cz);
      this._desiredCamLook.set(this.car.x, this.car.y + 1.05, this.car.z);
      this.camera.fov = this.phase === 'photo' ? 46 : 52;
    } else if (this.cameraMode === 'hood') {
      this._desiredCamPos.set(0, 1.24 + this.car.suspOffset, -0.45).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(0, 1.12, -26).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 60 + speedRatio * 7;
    } else if (this.cameraMode === 'cabin') {
      this._desiredCamPos.set(-0.34, 1.26 + this.car.suspOffset, 0.05).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(-0.15 + this.car.steerAngle * 6, 1.12, -24).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 62 + speedRatio * 6;
    } else if (this.cameraMode === 'side') {
      this._desiredCamPos.set(6.2, 1.55, 0.8).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(0, 0.95, -2.5).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 48;
    } else if (this.cameraMode === 'drone') {
      const swayX = Math.sin(this.elapsed * 0.25) * 4.5;
      this._desiredCamPos.set(swayX, 15.5, 19.0).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this._desiredCamLook.set(0, 0.8, -14).applyQuaternion(this._carQuat).add(this.carRig.root.position);
      this.camera.fov = 50;
    } else if (this.cameraMode === 'tripod') {
      const distMarker = this.gameMode === 'open' ? this.car.distance : Math.max(0, -this.car.z);
      if (Math.abs(distMarker - this.tripodActiveS) > 58) {
        this.tripodActiveS = distMarker;
        if (this.gameMode === 'open') {
          const fx = -Math.sin(this.car.heading);
          const fz = -Math.cos(this.car.heading);
          const rx = Math.cos(this.car.heading);
          const rz = -Math.sin(this.car.heading);
          const ax = this.car.x + fx * 26 + rx * 12;
          const az = this.car.z + fz * 26 + rz * 12;
          const ay = openWorldSurfaceAt(ax, az).height;
          this.tripodAnchor.set(ax, ay + 3.6, az);
        } else {
          const ahead = driveSurfaceAt(this.car.x, this.car.z - 28).road;
          this.tripodAnchor.set(ahead.x + ahead.rx * 11.5, ahead.y + 3.2, ahead.z + ahead.rz * 11.5);
        }
      }
      this._desiredCamPos.copy(this.tripodAnchor);
      this._desiredCamLook.set(this.car.x, this.car.y + 0.95, this.car.z);
      this.camera.fov = 44;
    } else {
      // Classic damped chase cam
      const lagDist = 7.4 + speedRatio * 1.45;
      const swayX = -this.car.steerAngle * 1.35;
      this._desiredCamPos
        .set(swayX, 2.75 + speedRatio * 0.32, lagDist)
        .applyQuaternion(this._carQuat)
        .add(this.carRig.root.position);
      this._desiredCamLook
        .set(this.car.steerAngle * 1.1, 1.38, -11)
        .applyQuaternion(this._carQuat)
        .add(this.carRig.root.position);
      this.camera.fov = 54 + speedRatio * 9;
    }

    // Prevent camera from dipping below terrain on non-interior cams
    if (this.cameraMode !== 'hood' && this.cameraMode !== 'cabin') {
      const groundAtCam =
        this.gameMode === 'open'
          ? openWorldSurfaceAt(this._desiredCamPos.x, this._desiredCamPos.z).height
          : driveSurfaceAt(this._desiredCamPos.x, this._desiredCamPos.z).height;
      if (this._desiredCamPos.y < groundAtCam + 0.95) {
        this._desiredCamPos.y = groundAtCam + 0.95;
      }
    }

    this.camera.updateProjectionMatrix();

    if (instant || !this.camInitialized || this.cameraMode === 'hood' || this.cameraMode === 'cabin') {
      this.camPos.copy(this._desiredCamPos);
      this.camLook.copy(this._desiredCamLook);
      this.camInitialized = true;
    } else {
      const kPos = 1 - Math.exp(-(this.cameraMode === 'tripod' ? 12 : 6.2) * dt);
      const kLook = 1 - Math.exp(-8.5 * dt);
      this.camPos.lerp(this._desiredCamPos, kPos);
      this.camLook.lerp(this._desiredCamLook, kLook);
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private emitHud(): void {
    const isOpen = this.gameMode === 'open';
    const openSurf = isOpen ? openWorldSurfaceAt(this.car.x, this.car.z) : null;
    const roadSurf = isOpen ? null : driveSurfaceAt(this.car.x, this.car.z, this.car.y);
    const isLastLight = this.timeOfDay === 'golden' || (this.autoCycleTime && this.timeProgress > 0.72 && this.timeProgress < 0.85);
    const headingDeg = (((-this.car.heading * 180) / Math.PI) % 360 + 360) % 360;
    this.callbacks.onHudUpdate({
      phase: this.phase,
      gameMode: this.gameMode,
      headingDeg,
      speedKmh: Math.round(Math.abs(this.car.speed) * 3.6),
      distanceKm: this.car.distance / 1000,
      rpmRatio: this.car.rpmRatio,
      surface: this.car.surface,
      biome: isOpen && openSurf ? openSurf.biome : getBiomeBlendAt(Math.max(0, -this.car.z)).primary,
      isVista: isOpen && openSurf ? openSurf.isVista : Boolean(roadSurf?.road.isVista),
      isLastLight,
      autoCruise: this.autoCruise,
      pureZen: this.pureZen,
      onRoad: this.car.onRoad,
      onBridge: this.car.onBridge,
      inWater: this.car.inWater,
      drifting: this.car.drifting,
      stopped: Math.abs(this.car.speed) < 3.5,
      timeOfDay: this.timeOfDay,
      autoCycleTime: this.autoCycleTime,
      timeProgress: this.timeProgress,
      weather: this.weather,
      autoCycleWeather: this.autoCycleWeather,
      season: this.season,
      cameraMode: this.cameraMode,
      carModel: this.carModel,
      paintId: this.paintId,
      quality: this.quality,
      maxSpeedKmh: this.maxSpeedKmh,
      cruiseTargetKmh: this.cruiseTargetKmh,
      radioStation: this.radioStation,
      muted: this.muted,
      audioUnlocked: this.audio.isUnlocked(),
      volume: this.volume,
      hudHidden: this.hudHidden,
      letterbox: this.letterbox,
      vignette: this.vignette,
      filmGrain: this.filmGrain,
      reducedMotion: this.reducedMotion,
      highContrast: this.highContrast,
      colorblindMode: this.colorblindMode,
      showSpeedometer: this.showSpeedometer,
      showHints: this.showHints,
      hasSavedSession: this.hasSavedSession,
      savedDistanceKm: this.savedDistanceKm,
      webglLost: this.webglLost,
      storageWarning: this.storageWarning,
      activeFps: this.activeFps,
    });
  }

  getSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    el.removeEventListener('wheel', this.handleWheel);
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.carRig.dispose();
    this.world.dispose();
    this.atmosphere.dispose();
    this.tireTracks.dispose();
    this.particles.dispose();
    this.audio.dispose();
    this.planarReflection?.dispose();
    this.postProcessing?.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
