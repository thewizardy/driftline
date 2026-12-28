import { useCallback, useEffect, useRef, useState } from 'react';
import { DriftlineEngine } from './game/engine';
import {
  CameraMode,
  CarModelId,
  ColorblindMode,
  GameMode,
  HudSnapshot,
  PaintId,
  QualityPresetId,
  RadioStationId,
  SeasonId,
  TimeOfDay,
  WeatherMode,
} from './game/types';
import { SavedPrefs, loadPrefs, savePrefs } from './game/storage';
import { CarInput } from './game/physics';
import { DriftlineHud } from './components/DriftlineHud';

const COLORBLIND_MATRICES: Record<Exclude<ColorblindMode, 'none'>, string> = {
  protanopia: '0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0',
  deuteranopia: '0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0',
  tritanopia: '0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0',
};

function makeInitialHud(prefs: SavedPrefs, warning: string | null): HudSnapshot {
  return {
    phase: 'title',
    gameMode: prefs.gameMode,
    headingDeg: 0,
    speedKmh: 0,
    distanceKm: 0,
    rpmRatio: 0.12,
    surface: 'dry',
    biome: 'farmland',
    isVista: false,
    isLastLight: prefs.timeOfDay === 'golden',
    autoCruise: false,
    pureZen: false,
    onRoad: prefs.gameMode === 'road',
    onBridge: false,
    inWater: false,
    drifting: false,
    stopped: true,
    timeOfDay: prefs.timeOfDay,
    autoCycleTime: prefs.autoCycleTime,
    timeProgress: 0.72,
    weather: prefs.weather,
    autoCycleWeather: prefs.autoCycleWeather,
    season: prefs.season,
    cameraMode: prefs.cameraMode,
    carModel: prefs.carModel,
    paintId: prefs.paintId,
    quality: prefs.quality,
    maxSpeedKmh: prefs.maxSpeedKmh,
    cruiseTargetKmh: prefs.cruiseTargetKmh,
    radioStation: prefs.radioStation,
    muted: prefs.muted,
    audioUnlocked: false,
    volume: prefs.volume,
    hudHidden: false,
    letterbox: prefs.letterbox,
    vignette: prefs.vignette,
    filmGrain: prefs.filmGrain,
    reducedMotion: prefs.reducedMotion,
    highContrast: prefs.highContrast,
    colorblindMode: prefs.colorblindMode,
    showSpeedometer: prefs.showSpeedometer,
    showHints: prefs.showHints,
    hasSavedSession: false,
    savedDistanceKm: 0,
    webglLost: false,
    storageWarning: warning,
    activeFps: 60,
  };
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DriftlineEngine | null>(null);
  const prefsRef = useRef<SavedPrefs | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const res = loadPrefs();
    prefsRef.current = res.data;
    return makeInitialHud(res.data, res.warning);
  });
  const [settingsOpen, setSettingsOpen] = useState(false);

  const persistPrefs = useCallback((patch: Partial<SavedPrefs>) => {
    if (!prefsRef.current) return;
    const next: SavedPrefs = { ...prefsRef.current, ...patch };
    prefsRef.current = next;
    const warn = savePrefs(next);
    if (warn) {
      setHud((prev) => ({ ...prev, storageWarning: warn }));
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !prefsRef.current) return;

    const loaded = loadPrefs();
    prefsRef.current = loaded.data;
    const engine = new DriftlineEngine(el, loaded.data, {
      storageWarning: loaded.warning,
      onHudUpdate: (snap) => setHud(snap),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSetSettingsOpen = useCallback((open: boolean) => {
    setSettingsOpen(open);
    engineRef.current?.setSettingsOpen(open);
  }, []);

  const handleGameMode = useCallback(
    (mode: GameMode) => {
      engineRef.current?.setGameMode(mode);
      persistPrefs({ gameMode: mode });
    },
    [persistPrefs],
  );

  const handleTimeOfDay = useCallback(
    (t: TimeOfDay) => {
      engineRef.current?.setTimeOfDay(t);
      persistPrefs({ timeOfDay: t, autoCycleTime: false });
    },
    [persistPrefs],
  );

  const handleAutoCycleTime = useCallback(
    (enabled: boolean) => {
      engineRef.current?.setAutoCycleTime(enabled);
      persistPrefs({ autoCycleTime: enabled });
    },
    [persistPrefs],
  );

  const handleWeather = useCallback(
    (w: WeatherMode) => {
      engineRef.current?.setWeather(w);
      persistPrefs({ weather: w, autoCycleWeather: false });
    },
    [persistPrefs],
  );

  const handleAutoCycleWeather = useCallback(
    (enabled: boolean) => {
      engineRef.current?.setAutoCycleWeather(enabled);
      persistPrefs({ autoCycleWeather: enabled });
    },
    [persistPrefs],
  );

  const handleSeason = useCallback(
    (s: SeasonId) => {
      engineRef.current?.setSeason(s);
      persistPrefs({ season: s });
    },
    [persistPrefs],
  );

  const handleCamera = useCallback(
    (c: CameraMode) => {
      engineRef.current?.setCameraMode(c);
      persistPrefs({ cameraMode: c });
    },
    [persistPrefs],
  );

  const handleCarModel = useCallback(
    (m: CarModelId) => {
      engineRef.current?.setCarModel(m);
      persistPrefs({ carModel: m });
    },
    [persistPrefs],
  );

  const handlePaint = useCallback(
    (p: PaintId) => {
      engineRef.current?.setPaint(p);
      persistPrefs({ paintId: p });
    },
    [persistPrefs],
  );

  const handleQuality = useCallback(
    (q: QualityPresetId) => {
      engineRef.current?.setQuality(q);
      persistPrefs({ quality: q });
    },
    [persistPrefs],
  );

  const handleMaxSpeed = useCallback(
    (kmh: number) => {
      engineRef.current?.setMaxSpeedKmh(kmh);
      persistPrefs({ maxSpeedKmh: kmh });
    },
    [persistPrefs],
  );

  const handleCruiseSpeed = useCallback(
    (kmh: number) => {
      engineRef.current?.setCruiseTargetKmh(kmh);
      persistPrefs({ cruiseTargetKmh: kmh });
    },
    [persistPrefs],
  );

  const handleRadioStation = useCallback(
    (r: RadioStationId) => {
      engineRef.current?.setRadioStation(r);
      persistPrefs({ radioStation: r });
    },
    [persistPrefs],
  );

  const handleToggleMute = useCallback(() => {
    const next = !hud.muted;
    engineRef.current?.setMuted(next);
    persistPrefs({ muted: next });
  }, [hud.muted, persistPrefs]);

  const handleVolume = useCallback(
    (v: number) => {
      engineRef.current?.setVolume(v);
      persistPrefs({ volume: v, muted: v === 0 ? true : false });
    },
    [persistPrefs],
  );

  const handleVisualOption = useCallback(
    (
      key: 'letterbox' | 'vignette' | 'filmGrain' | 'reducedMotion' | 'highContrast' | 'showSpeedometer' | 'showHints',
      val: boolean,
    ) => {
      engineRef.current?.setVisualOption(key, val);
      persistPrefs({ [key]: val });
    },
    [persistPrefs],
  );

  const handleColorblindMode = useCallback(
    (mode: ColorblindMode) => {
      engineRef.current?.setColorblindMode(mode);
      persistPrefs({ colorblindMode: mode });
    },
    [persistPrefs],
  );

  const handleTouchControl = useCallback((control: keyof CarInput, active: boolean) => {
    engineRef.current?.setTouchControl(control, active);
  }, []);

  const cbFilterStyle =
    hud.colorblindMode !== 'none' ? { filter: `url(#cb-${hud.colorblindMode})` } : undefined;

  return (
    <main
      className={`relative h-screen w-screen overflow-hidden bg-[#14171c] ${
        hud.highContrast ? 'high-contrast-hud' : ''
      }`}
    >
      {/* Accessibility color-blind correction SVG filters */}
      <svg aria-hidden="true" className="absolute h-0 w-0">
        <defs>
          {(Object.keys(COLORBLIND_MATRICES) as Array<Exclude<ColorblindMode, 'none'>>).map((mode) => (
            <filter id={`cb-${mode}`} key={mode}>
              <feColorMatrix type="matrix" values={COLORBLIND_MATRICES[mode]} />
            </filter>
          ))}
        </defs>
      </svg>

      <div
        ref={containerRef}
        style={cbFilterStyle}
        className="h-full w-full"
        aria-label="3D endless driving world"
      />

      <DriftlineHud
        hud={hud}
        settingsOpen={settingsOpen}
        onSetSettingsOpen={handleSetSettingsOpen}
        onStart={() => engineRef.current?.startDrive()}
        onContinue={() => engineRef.current?.continueSavedDrive()}
        onGameMode={handleGameMode}
        onTimeOfDay={handleTimeOfDay}
        onAutoCycleTime={handleAutoCycleTime}
        onWeather={handleWeather}
        onAutoCycleWeather={handleAutoCycleWeather}
        onSeason={handleSeason}
        onCamera={handleCamera}
        onCycleCamera={() => engineRef.current?.cycleCamera()}
        onCarModel={handleCarModel}
        onPaint={handlePaint}
        onQuality={handleQuality}
        onMaxSpeed={handleMaxSpeed}
        onCruiseSpeed={handleCruiseSpeed}
        onToggleCruise={() => engineRef.current?.toggleAutoCruise()}
        onPureZen={() => engineRef.current?.togglePureZen()}
        onReset={() => engineRef.current?.resetToRoad()}
        onTogglePhoto={() => engineRef.current?.togglePhotoMode()}
        onToggleStepOut={() => engineRef.current?.toggleStepOut()}
        onCaptureScreenshot={() => engineRef.current?.captureScreenshot()}
        onPhotoTimeScrub={(val) => engineRef.current?.setPhotoTimeProgress(val)}
        onRadioStation={handleRadioStation}
        onToggleMute={handleToggleMute}
        onVolume={handleVolume}
        onToggleHudHidden={() => engineRef.current?.toggleHudHidden()}
        onUnlockAudio={() => engineRef.current?.unlockAudio()}
        onVisualOption={handleVisualOption}
        onColorblindMode={handleColorblindMode}
        onTouchControl={handleTouchControl}
      />
    </main>
  );
}
