import {
  CameraMode,
  CarModelId,
  ColorblindMode,
  GameMode,
  PaintId,
  QualityPresetId,
  RadioStationId,
  SeasonId,
  TimeOfDay,
  WeatherMode,
} from './types';

const PREFS_KEY = 'driftline_prefs_v2';
const SESSION_KEY = 'driftline_session_v1';

export interface SavedPrefs {
  gameMode: GameMode;
  timeOfDay: TimeOfDay;
  autoCycleTime: boolean;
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
  volume: number;
  letterbox: boolean;
  vignette: boolean;
  filmGrain: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  colorblindMode: ColorblindMode;
  showSpeedometer: boolean;
  showHints: boolean;
}

export interface SavedSession {
  s: number;
  distanceKm: number;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  season: SeasonId;
  gameMode?: GameMode;
  x?: number;
  z?: number;
}

export const DEFAULT_PREFS: SavedPrefs = {
  gameMode: 'road',
  timeOfDay: 'golden',
  autoCycleTime: false,
  weather: 'clear',
  autoCycleWeather: false,
  season: 'summer',
  cameraMode: 'chase',
  carModel: 'estate',
  paintId: 'terracotta',
  quality: 'high',
  maxSpeedKmh: 130,
  cruiseTargetKmh: 78,
  radioStation: 'ambient',
  muted: false,
  volume: 0.65,
  letterbox: false,
  vignette: true,
  filmGrain: false,
  reducedMotion: false,
  highContrast: false,
  colorblindMode: 'none',
  showSpeedometer: true,
  showHints: true,
};

export interface StorageResult<T> {
  data: T;
  warning: string | null;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

export function loadPrefs(): StorageResult<SavedPrefs> {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) {
      const prefersReduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      return {
        data: { ...DEFAULT_PREFS, reducedMotion: prefersReduced },
        warning: null,
      };
    }
    const p = JSON.parse(raw) as Partial<SavedPrefs>;
    return {
      data: {
        gameMode: p.gameMode === 'open' ? 'open' : 'road',
        timeOfDay: p.timeOfDay ?? DEFAULT_PREFS.timeOfDay,
        autoCycleTime: Boolean(p.autoCycleTime),
        weather: p.weather ?? DEFAULT_PREFS.weather,
        autoCycleWeather: Boolean(p.autoCycleWeather),
        season: p.season ?? DEFAULT_PREFS.season,
        cameraMode: p.cameraMode ?? DEFAULT_PREFS.cameraMode,
        carModel: p.carModel ?? DEFAULT_PREFS.carModel,
        paintId: p.paintId ?? DEFAULT_PREFS.paintId,
        quality: p.quality ?? DEFAULT_PREFS.quality,
        maxSpeedKmh: clampNum(p.maxSpeedKmh, 60, 180, DEFAULT_PREFS.maxSpeedKmh),
        cruiseTargetKmh: clampNum(p.cruiseTargetKmh, 35, 130, DEFAULT_PREFS.cruiseTargetKmh),
        radioStation: p.radioStation ?? DEFAULT_PREFS.radioStation,
        muted: Boolean(p.muted),
        volume: clampNum(p.volume, 0, 1, DEFAULT_PREFS.volume),
        letterbox: Boolean(p.letterbox),
        vignette: p.vignette !== false,
        filmGrain: Boolean(p.filmGrain),
        reducedMotion: Boolean(p.reducedMotion),
        highContrast: Boolean(p.highContrast),
        colorblindMode: p.colorblindMode ?? DEFAULT_PREFS.colorblindMode,
        showSpeedometer: p.showSpeedometer !== false,
        showHints: p.showHints !== false,
      },
      warning: null,
    };
  } catch (err) {
    return {
      data: { ...DEFAULT_PREFS },
      warning: err instanceof Error ? `Preferences unavailable: ${err.message}` : 'Preferences storage blocked',
    };
  }
}

export function savePrefs(prefs: SavedPrefs): string | null {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return null;
  } catch (err) {
    return err instanceof Error ? `Could not save settings: ${err.message}` : 'Could not save settings';
  }
}

export function loadSavedSession(): SavedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SavedSession>;
    if (typeof p.s !== 'number' || !Number.isFinite(p.s)) return null;
    if (p.gameMode !== 'open' && p.s < 80) return null;
    return {
      s: p.s,
      distanceKm: typeof p.distanceKm === 'number' && Number.isFinite(p.distanceKm) ? p.distanceKm : p.s / 1000,
      timeOfDay: p.timeOfDay ?? 'golden',
      weather: p.weather ?? 'clear',
      season: p.season ?? 'summer',
      gameMode: p.gameMode === 'open' ? 'open' : 'road',
      x: typeof p.x === 'number' && Number.isFinite(p.x) ? p.x : undefined,
      z: typeof p.z === 'number' && Number.isFinite(p.z) ? p.z : undefined,
    };
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Non-fatal: continue session saving is best-effort
  }
}
