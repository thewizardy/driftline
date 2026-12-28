import {
  Camera,
  Download,
  EyeOff,
  Footprints,
  Navigation,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CAMERA_LABELS, HudSnapshot } from '../game/types';
import { BIOME_PRESETS } from '../game/presets';

const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
function getCardinal(deg: number): string {
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return COMPASS_LABELS[idx];
}

interface PlayingHudProps {
  hud: HudSnapshot;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onToggleCruise: () => void;
  onCycleCamera: () => void;
  onReset: () => void;
  onTogglePhoto: () => void;
  onToggleStepOut: () => void;
  onToggleMute: () => void;
  onToggleHudHidden: () => void;
  onUnlockAudio: () => void;
  onCaptureScreenshot: () => void;
  onPhotoTimeScrub: (val: number) => void;
}

export function PlayingHud({
  hud,
  settingsOpen,
  onToggleSettings,
  onToggleCruise,
  onCycleCamera,
  onReset,
  onTogglePhoto,
  onToggleStepOut,
  onToggleMute,
  onToggleHudHidden,
  onUnlockAudio,
  onCaptureScreenshot,
  onPhotoTimeScrub,
}: PlayingHudProps) {
  const surfaceBg = hud.highContrast
    ? 'bg-black/95 border-white/60 text-white'
    : 'bg-[#10161d]/78 border-white/15 text-[#f4efe4]';

  // Photo mode minimal bar
  if (hud.phase === 'photo') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5">
        <div className="flex items-center justify-between">
          <div className={`pointer-events-auto rounded-full border px-3.5 py-1.5 text-xs ${surfaceBg}`}>
            Photo Mode · Drag to orbit, scroll to zoom
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onCaptureScreenshot}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#e8a45c] px-4 py-1.5 text-xs font-semibold text-[#1a130b] transition hover:bg-[#f2b570] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Save PNG
            </button>
            <button
              type="button"
              onClick={onTogglePhoto}
              aria-label="Exit photo mode"
              className={`rounded-full border p-2 transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-sm items-center gap-3 rounded-full border border-white/15 bg-[#10161d]/82 px-4 py-2 text-xs text-white/85 pointer-events-auto">
          <span className="shrink-0 text-[11px] uppercase tracking-wider text-white/65">Sun</span>
          <input
            type="range"
            min={0.08}
            max={0.96}
            step={0.01}
            value={hud.timeProgress}
            aria-label="Scrub sun time"
            onChange={(e) => onPhotoTimeScrub(Number(e.target.value))}
            className="drift-slider w-full"
          />
        </div>
      </div>
    );
  }

  // Step-out serene roadside view
  if (hud.phase === 'exited') {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-8 z-20 flex flex-col items-center gap-3 px-4">
        <p className="text-sm font-medium text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.6)]">
          Taking in {BIOME_PRESETS[hud.biome].label}
        </p>
        <button
          type="button"
          onClick={onToggleStepOut}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-[#e8a45c] px-6 py-2.5 text-xs font-semibold text-[#1a130b] transition hover:bg-[#f2b570] cursor-pointer"
        >
          Back in the car (E)
        </button>
      </div>
    );
  }

  if (hud.hudHidden) {
    return (
      <button
        type="button"
        onClick={onToggleHudHidden}
        aria-label="Show interface"
        className="fixed right-4 bottom-4 z-20 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[11px] text-white/75 transition hover:text-white cursor-pointer"
      >
        Show UI (H)
      </button>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className={`rounded-full border px-3 py-1 text-[11px] font-medium ${surfaceBg}`}>
              {BIOME_PRESETS[hud.biome].label}
            </span>
            {hud.gameMode === 'open' && (
              <span className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium tabular-nums ${surfaceBg}`}>
                {getCardinal(hud.headingDeg)} {Math.round(hud.headingDeg) % 360}°
              </span>
            )}
            {hud.pureZen && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#e8a45c]/40 bg-[#e8a45c]/20 px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#f8e1c4]">
                <Sparkles className="h-3 w-3" />
                Zen
              </span>
            )}
          </div>
          {(hud.isVista || hud.isLastLight) && (
            <p
              aria-live="polite"
              className="pl-1 text-[11px] italic text-[#f6e3bf]/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]"
            >
              {hud.isVista ? 'Scenic ridge overlook · Keep driving?' : 'Last light over the hills'}
            </p>
          )}
        </div>

        {/* Minimal corner toolbar */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {!hud.audioUnlocked && !hud.muted && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className={`rounded-full border px-3 py-1.5 text-[11px] transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
            >
              Enable sound
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className={`rounded-full border p-2 transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onTogglePhoto}
            aria-label="Open photo mode"
            title="Photo Mode (P)"
            className={`rounded-full border p-2 transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleHudHidden}
            aria-label="Hide UI"
            title="Hide UI (H)"
            className={`rounded-full border p-2 transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
          >
            <EyeOff className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleSettings}
            aria-expanded={settingsOpen}
            aria-label="Open settings"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition hover:bg-white/15 cursor-pointer ${
              settingsOpen ? 'border-[#e8a45c] bg-[#e8a45c]/25 text-white' : surfaceBg
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="flex items-end justify-between gap-4">
        {hud.showSpeedometer ? (
          <div className={`rounded-2xl border px-4 py-2.5 ${surfaceBg}`} aria-live="off">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-medium tabular-nums leading-none">
                {hud.speedKmh}
              </span>
              <span className="text-[11px] uppercase tracking-wider text-white/65">km/h</span>
            </div>
            <div className="mt-1 flex items-center gap-3 text-[11px] text-white/70 tabular-nums">
              <span>{hud.distanceKm.toFixed(1)} km</span>
              <span className="capitalize">{hud.surface}</span>
              {hud.autoCruise && <span className="text-[#f0be7f]">Cruise</span>}
            </div>
          </div>
        ) : (
          <div />
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {hud.showHints && (
            <button
              type="button"
              onClick={onToggleCruise}
              aria-pressed={hud.autoCruise}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                hud.autoCruise
                  ? 'border-[#e8a45c]/70 bg-[#e8a45c]/25 text-[#fff2de]'
                  : `${surfaceBg} hover:bg-white/15`
              }`}
            >
              <Navigation className="h-3 w-3" />
              {hud.autoCruise ? 'Cruise On' : 'Cruise (C)'}
            </button>
          )}
          <button
            type="button"
            onClick={onCycleCamera}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
          >
            {CAMERA_LABELS[hud.cameraMode]} (V)
          </button>
          {(hud.stopped || hud.autoCruise) && (
            <button
              type="button"
              onClick={onToggleStepOut}
              title="Step out (E)"
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-medium transition hover:bg-white/15 cursor-pointer ${surfaceBg}`}
            >
              <Footprints className="h-3 w-3" />
              Step out
            </button>
          )}
          {((hud.gameMode === 'road' && !hud.onRoad) || (hud.gameMode === 'open' && hud.inWater)) && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-full border border-[#e8a45c]/60 bg-[#e8a45c]/25 px-3 py-1.5 text-[11px] font-medium text-[#fff2de] transition hover:bg-[#e8a45c]/35 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              {hud.gameMode === 'open' ? 'Dry Ground (R)' : 'Road (R)'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
