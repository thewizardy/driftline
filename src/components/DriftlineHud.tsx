import { useMemo } from 'react';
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
} from '../game/types';
import { CarInput } from '../game/physics';
import { TitleScreen } from './TitleScreen';
import { PlayingHud } from './PlayingHud';
import { SettingsPanel } from './SettingsPanel';
import { TouchControls } from './TouchControls';
import { OfflineIndicator } from './OfflineIndicator';

interface DriftlineHudProps {
  hud: HudSnapshot;
  settingsOpen: boolean;
  onSetSettingsOpen: (open: boolean) => void;
  onStart: () => void;
  onContinue: () => void;
  onGameMode: (mode: GameMode) => void;
  onTimeOfDay: (t: TimeOfDay) => void;
  onAutoCycleTime: (enabled: boolean) => void;
  onWeather: (w: WeatherMode) => void;
  onAutoCycleWeather: (enabled: boolean) => void;
  onSeason: (s: SeasonId) => void;
  onCamera: (c: CameraMode) => void;
  onCycleCamera: () => void;
  onCarModel: (m: CarModelId) => void;
  onPaint: (p: PaintId) => void;
  onQuality: (q: QualityPresetId) => void;
  onMaxSpeed: (kmh: number) => void;
  onCruiseSpeed: (kmh: number) => void;
  onToggleCruise: () => void;
  onPureZen: () => void;
  onReset: () => void;
  onTogglePhoto: () => void;
  onToggleStepOut: () => void;
  onCaptureScreenshot: () => void;
  onPhotoTimeScrub: (val: number) => void;
  onRadioStation: (r: RadioStationId) => void;
  onToggleMute: () => void;
  onVolume: (v: number) => void;
  onToggleHudHidden: () => void;
  onUnlockAudio: () => void;
  onVisualOption: (
    key: 'letterbox' | 'vignette' | 'filmGrain' | 'reducedMotion' | 'highContrast' | 'showSpeedometer' | 'showHints',
    val: boolean,
  ) => void;
  onColorblindMode: (mode: ColorblindMode) => void;
  onTouchControl: (control: keyof CarInput, active: boolean) => void;
}

export function DriftlineHud(props: DriftlineHudProps) {
  const { hud, settingsOpen, onSetSettingsOpen } = props;

  // Deterministic memoized rain droplet streaks when Weather === 'rain'
  const rainDrops = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        left: `${((i * 37 + 11) % 96) + 2}%`,
        top: `${((i * 53 + 7) % 88) + 4}%`,
        height: `${28 + (i % 4) * 14}px`,
        opacity: 0.14 + (i % 3) * 0.05,
      })),
    [],
  );

  return (
    <>
      <OfflineIndicator />

      {/* Subtle glass rain streaks overlay */}
      {hud.weather === 'rain' && hud.phase !== 'title' && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {rainDrops.map((d, i) => (
            <span
              key={i}
              style={{
                left: d.left,
                top: d.top,
                height: d.height,
                opacity: d.opacity,
              }}
              className="absolute w-[1.5px] rotate-[10deg] rounded-full bg-gradient-to-b from-transparent via-white/75 to-white/10"
            />
          ))}
        </div>
      )}

      {/* Optional widescreen cinema letterbox bars */}
      {hud.letterbox && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
          <div className="h-[7vh] w-full bg-black" />
          <div className="h-[7vh] w-full bg-black" />
        </div>
      )}

      {/* WebGL context-loss recovery prompt */}
      {hud.webglLost && (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#10151b]/92 px-6 text-center text-white"
        >
          <p className="font-display text-3xl">Graphics context paused</p>
          <p className="mt-2 max-w-sm text-xs text-white/75">
            Your browser reset the 3D canvas. It usually recovers automatically, or you can reload below.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-full bg-[#e8a45c] px-5 py-2 text-xs font-semibold text-[#1a130b] cursor-pointer"
          >
            Reload page
          </button>
        </div>
      )}

      {hud.phase === 'title' ? (
        <TitleScreen hud={hud} onStart={props.onStart} onContinue={props.onContinue} onGameMode={props.onGameMode} />
      ) : (
        <>
          <PlayingHud
            hud={hud}
            settingsOpen={settingsOpen}
            onToggleSettings={() => onSetSettingsOpen(!settingsOpen)}
            onToggleCruise={props.onToggleCruise}
            onCycleCamera={props.onCycleCamera}
            onReset={props.onReset}
            onTogglePhoto={props.onTogglePhoto}
            onToggleStepOut={props.onToggleStepOut}
            onToggleMute={props.onToggleMute}
            onToggleHudHidden={props.onToggleHudHidden}
            onUnlockAudio={props.onUnlockAudio}
            onCaptureScreenshot={props.onCaptureScreenshot}
            onPhotoTimeScrub={props.onPhotoTimeScrub}
          />
          {hud.phase === 'playing' && !hud.hudHidden && !hud.pureZen && (
            <TouchControls onTouchControl={props.onTouchControl} />
          )}
        </>
      )}

      <SettingsPanel
        hud={hud}
        open={settingsOpen && hud.phase !== 'title'}
        onClose={() => onSetSettingsOpen(false)}
        onGameMode={props.onGameMode}
        onTimeOfDay={props.onTimeOfDay}
        onAutoCycleTime={props.onAutoCycleTime}
        onWeather={props.onWeather}
        onAutoCycleWeather={props.onAutoCycleWeather}
        onSeason={props.onSeason}
        onCamera={props.onCamera}
        onCarModel={props.onCarModel}
        onPaint={props.onPaint}
        onQuality={props.onQuality}
        onMaxSpeed={props.onMaxSpeed}
        onCruiseSpeed={props.onCruiseSpeed}
        onPureZen={props.onPureZen}
        onRadioStation={props.onRadioStation}
        onToggleMute={props.onToggleMute}
        onVolume={props.onVolume}
        onVisualOption={props.onVisualOption}
        onColorblindMode={props.onColorblindMode}
      />
    </>
  );
}
