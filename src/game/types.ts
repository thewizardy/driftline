export type TimeOfDay = 'dawn' | 'golden' | 'noon' | 'dusk';
export type WeatherMode = 'clear' | 'mist' | 'rain';
export type CameraMode = 'chase' | 'hood' | 'cabin' | 'side' | 'drone' | 'tripod' | 'orbit';
export type GamePhase = 'title' | 'playing' | 'exited' | 'photo';
export type CarModelId = 'estate' | 'ev' | 'roadster';
export type PaintId = 'terracotta' | 'sage' | 'fjord' | 'ochre' | 'plum' | 'ivory';
export type SeasonId = 'summer' | 'autumn' | 'winter' | 'spring';
export type BiomeId = 'farmland' | 'forest' | 'coast' | 'plateau' | 'valley';
export type QualityPresetId = 'low' | 'medium' | 'high' | 'ultra';
export type RadioStationId = 'off' | 'ambient' | 'lofi' | 'classical';
export type ColorblindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
export type GameMode = 'road' | 'open';
export type SurfaceType = 'dry' | 'wet' | 'gravel' | 'grass' | 'bridge' | 'water';

export interface MoodConfig {
  id: TimeOfDay;
  label: string;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  fogHeightBase: number;
  fogHeightFalloff: number;
  sunColor: number;
  sunIntensity: number;
  sunElevation: number;
  sunAzimuth: number;
  sunDiscColor: number;
  sunDiscGlow: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fillColor: number;
  fillIntensity: number;
  exposure: number;
  cloudColor: number;
  cloudShadow: number;
  mountainNear: number;
  mountainFar: number;
  waterColor: number;
  waterHighlight: number;
  starOpacity: number;
  headlightIntensity: number;
  rayStrength: number;
  grassTint: [number, number, number];
  meadowTint: [number, number, number];
  rockTint: [number, number, number];
  isNight: boolean;
}

const DEG14 = (14 * Math.PI) / 180;

export const MOOD_PRESETS: Record<TimeOfDay, MoodConfig> = {
  dawn: {
    id: 'dawn',
    label: 'Dawn',
    skyTop: 0x3b5384,
    skyMid: 0x9b89ad,
    skyHorizon: 0xf2bfa0,
    fogColor: 0xe6baa2,
    fogDensity: 0.0022,
    fogHeightBase: 6.0,
    fogHeightFalloff: 0.045,
    sunColor: 0xffc796,
    sunIntensity: 2.1,
    sunElevation: (11 * Math.PI) / 180,
    sunAzimuth: 0.36,
    sunDiscColor: 0xffe8cc,
    sunDiscGlow: 0xffb380,
    hemiSky: 0x9aaad4,
    hemiGround: 0x485038,
    hemiIntensity: 0.85,
    fillColor: 0xc2c8e8,
    fillIntensity: 0.32,
    exposure: 0.96,
    cloudColor: 0xfde0d4,
    cloudShadow: 0x9489a6,
    mountainNear: 0x5c607a,
    mountainFar: 0x86819c,
    waterColor: 0x4c6b8c,
    waterHighlight: 0xf7cbb0,
    starOpacity: 0.22,
    headlightIntensity: 0.72,
    rayStrength: 0.36,
    grassTint: [0x4c, 0x69, 0x3d],
    meadowTint: [0x6e, 0x76, 0x40],
    rockTint: [0x6e, 0x69, 0x66],
    isNight: false,
  },
  golden: {
    id: 'golden',
    label: 'Golden Hour',
    skyTop: 0x26548a,
    skyMid: 0x7c9cb8,
    skyHorizon: 0xf0c48a,
    fogColor: 0xd9b88c,
    fogDensity: 0.0014,
    fogHeightBase: 5.0,
    fogHeightFalloff: 0.055,
    sunColor: 0xffcc7e,
    sunIntensity: 2.7,
    sunElevation: DEG14,
    sunAzimuth: 0.32,
    sunDiscColor: 0xfff7dc,
    sunDiscGlow: 0xffbe62,
    hemiSky: 0x8bb0db,
    hemiGround: 0x434128,
    hemiIntensity: 0.65,
    fillColor: 0x9cb8d6,
    fillIntensity: 0.24,
    exposure: 0.9,
    cloudColor: 0xfff0d4,
    cloudShadow: 0xa89284,
    mountainNear: 0x4e6061,
    mountainFar: 0x7c8682,
    waterColor: 0x2f637a,
    waterHighlight: 0xffdaa3,
    starOpacity: 0.0,
    headlightIntensity: 0.16,
    rayStrength: 0.45,
    grassTint: [0x42, 0x64, 0x2e],
    meadowTint: [0x76, 0x78, 0x34],
    rockTint: [0x6e, 0x66, 0x58],
    isNight: false,
  },
  noon: {
    id: 'noon',
    label: 'High Noon',
    skyTop: 0x2568ab,
    skyMid: 0x6ea8dc,
    skyHorizon: 0xcbe2f0,
    fogColor: 0xc0d9e8,
    fogDensity: 0.0012,
    fogHeightBase: 4.0,
    fogHeightFalloff: 0.06,
    sunColor: 0xfff8eb,
    sunIntensity: 2.45,
    sunElevation: (48 * Math.PI) / 180,
    sunAzimuth: 0.3,
    sunDiscColor: 0xffffff,
    sunDiscGlow: 0xfff3cf,
    hemiSky: 0xb8daf5,
    hemiGround: 0x4c6138,
    hemiIntensity: 0.86,
    fillColor: 0xd5e7f5,
    fillIntensity: 0.3,
    exposure: 0.92,
    cloudColor: 0xffffff,
    cloudShadow: 0xb4cadb,
    mountainNear: 0x557388,
    mountainFar: 0x87a6ba,
    waterColor: 0x2d7491,
    waterHighlight: 0xd6eef7,
    starOpacity: 0.0,
    headlightIntensity: 0.0,
    rayStrength: 0.14,
    grassTint: [0x47, 0x73, 0x35],
    meadowTint: [0x74, 0x87, 0x3c],
    rockTint: [0x7a, 0x7a, 0x73],
    isNight: false,
  },
  dusk: {
    id: 'dusk',
    label: 'Starry Dusk',
    skyTop: 0x0b152a,
    skyMid: 0x1e2e52,
    skyHorizon: 0x494b6e,
    fogColor: 0x28314d,
    fogDensity: 0.0024,
    fogHeightBase: 7.0,
    fogHeightFalloff: 0.044,
    sunColor: 0x99b6ea,
    sunIntensity: 0.96,
    sunElevation: (19 * Math.PI) / 180,
    sunAzimuth: 0.36,
    sunDiscColor: 0xeaf1ff,
    sunDiscGlow: 0x8aaae6,
    hemiSky: 0x455c8f,
    hemiGround: 0x1c2426,
    hemiIntensity: 0.62,
    fillColor: 0x526491,
    fillIntensity: 0.28,
    exposure: 1.0,
    cloudColor: 0x4a5378,
    cloudShadow: 0x212740,
    mountainNear: 0x20273d,
    mountainFar: 0x313b59,
    waterColor: 0x182a45,
    waterHighlight: 0x8ea9db,
    starOpacity: 1.0,
    headlightIntensity: 3.1,
    rayStrength: 0.22,
    grassTint: [0x2a, 0x3d, 0x2c],
    meadowTint: [0x38, 0x44, 0x2c],
    rockTint: [0x40, 0x44, 0x4d],
    isNight: true,
  },
};

export interface WeatherConfig {
  id: WeatherMode;
  label: string;
  fogMultiplier: number;
  sunDim: number;
  cloudDensity: number;
  cloudDarken: number;
  rainOpacity: number;
  roadRoughness: number;
  roadMetalness: number;
  wetness: number;
  puddleAmount: number;
  windStrength: number;
}

export const WEATHER_PRESETS: Record<WeatherMode, WeatherConfig> = {
  clear: {
    id: 'clear',
    label: 'Clear Breeze',
    fogMultiplier: 1.0,
    sunDim: 1.0,
    cloudDensity: 0.72,
    cloudDarken: 0.0,
    rainOpacity: 0.0,
    roadRoughness: 0.85,
    roadMetalness: 0.04,
    wetness: 0.06,
    puddleAmount: 0.12,
    windStrength: 0.5,
  },
  mist: {
    id: 'mist',
    label: 'Light Mist',
    fogMultiplier: 1.85,
    sunDim: 0.82,
    cloudDensity: 0.96,
    cloudDarken: 0.14,
    rainOpacity: 0.0,
    roadRoughness: 0.44,
    roadMetalness: 0.12,
    wetness: 0.55,
    puddleAmount: 0.48,
    windStrength: 0.35,
  },
  rain: {
    id: 'rain',
    label: 'Gentle Rain',
    fogMultiplier: 1.6,
    sunDim: 0.62,
    cloudDensity: 1.0,
    cloudDarken: 0.36,
    rainOpacity: 0.64,
    roadRoughness: 0.2,
    roadMetalness: 0.28,
    wetness: 1.0,
    puddleAmount: 0.94,
    windStrength: 0.95,
  },
};

export const CAMERA_ORDER: ReadonlyArray<CameraMode> = [
  'chase',
  'hood',
  'cabin',
  'side',
  'drone',
  'tripod',
  'orbit',
];

export const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  hood: 'Hood',
  cabin: 'Cabin',
  side: 'Side',
  drone: 'Drone',
  tripod: 'Postcard',
  orbit: 'Orbit',
};

export interface HudSnapshot {
  phase: GamePhase;
  gameMode: GameMode;
  headingDeg: number;
  speedKmh: number;
  distanceKm: number;
  rpmRatio: number;
  surface: SurfaceType;
  biome: BiomeId;
  isVista: boolean;
  isLastLight: boolean;
  autoCruise: boolean;
  pureZen: boolean;
  onRoad: boolean;
  onBridge: boolean;
  inWater: boolean;
  drifting: boolean;
  stopped: boolean;
  timeOfDay: TimeOfDay;
  autoCycleTime: boolean;
  timeProgress: number; // 0..1 autonomous day/night clock
  weather: WeatherMode;
  autoCycleWeather: boolean;
  season: SeasonId;
  cameraMode: CameraMode;
  carModel: CarModelId;
  paintId: PaintId;
  quality: QualityPresetId;
  maxSpeedKmh: number;
  cruiseTargetKmh: number;
  radioStation: RadioStationId;
  muted: boolean;
  audioUnlocked: boolean;
  volume: number;
  hudHidden: boolean;
  letterbox: boolean;
  vignette: boolean;
  filmGrain: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  colorblindMode: ColorblindMode;
  showSpeedometer: boolean;
  showHints: boolean;
  hasSavedSession: boolean;
  savedDistanceKm: number;
  webglLost: boolean;
  storageWarning: string | null;
  activeFps: number;
}
