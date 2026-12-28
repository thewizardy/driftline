import { Compass, Play, RotateCw, Route } from 'lucide-react';
import { GameMode, HudSnapshot } from '../game/types';

interface TitleScreenProps {
  hud: HudSnapshot;
  onStart: () => void;
  onContinue: () => void;
  onGameMode: (mode: GameMode) => void;
}

export function TitleScreen({ hud, onStart, onContinue, onGameMode }: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-12 text-center">
      <div className="mt-4 rounded-3xl px-8 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.42em] text-[#fff6e3] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
          {hud.gameMode === 'open' ? 'Free-roam landscape' : 'Endless scenic drive'}
        </p>
        <h1 className="font-display mt-2 text-6xl font-semibold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.62)] sm:text-7xl">
          Driftline
        </h1>
      </div>

      <div className="pointer-events-auto mb-6 flex flex-col items-center gap-3">
        <div
          role="radiogroup"
          aria-label="Drive mode"
          className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#10161d]/72 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
        >
          <button
            type="button"
            role="radio"
            aria-checked={hud.gameMode === 'road'}
            onClick={() => onGameMode('road')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
              hud.gameMode === 'road'
                ? 'bg-[#f4efe4] text-[#14171c]'
                : 'text-white/80 hover:text-white'
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            Endless Road
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={hud.gameMode === 'open'}
            onClick={() => onGameMode('open')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
              hud.gameMode === 'open'
                ? 'bg-[#f4efe4] text-[#14171c]'
                : 'text-white/80 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Open World
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 rounded-full bg-[#e8a45c] px-8 py-3 text-sm font-semibold text-[#1a130b] shadow-[0_12px_36px_rgba(0,0,0,0.35)] transition hover:bg-[#f2b570] cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            Start Drive
          </button>
          {hud.hasSavedSession && (
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[#11161c]/75 px-6 py-3 text-sm font-medium text-white transition hover:bg-[#19202a]/90 cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
              Continue ({hud.savedDistanceKm.toFixed(1)} km)
            </button>
          )}
        </div>
        <p className="rounded-full bg-black/30 px-4 py-1 text-[11px] font-medium tracking-wider text-white/95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
          WASD drive · Space drift · C cruise · P photo · E step out · H hide UI
        </p>
      </div>
    </div>
  );
}
