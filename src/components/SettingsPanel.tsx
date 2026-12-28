import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import {
  CAMERA_LABELS,
  CAMERA_ORDER,
  CameraMode,
  CarModelId,
  ColorblindMode,
  GameMode,
  HudSnapshot,
  MOOD_PRESETS,
  PaintId,
  QualityPresetId,
  RadioStationId,
  SeasonId,
  TimeOfDay,
  WEATHER_PRESETS,
  WeatherMode,
} from '../game/types';
import {
  CAR_ORDER,
  CAR_SPECS,
  PAINT_ORDER,
  PAINT_PRESETS,
  QUALITY_ORDER,
  QUALITY_PRESETS,
  RADIO_LABELS,
  RADIO_ORDER,
  SEASON_ORDER,
  SEASON_PRESETS,
} from '../game/presets';
import { PWAInstallButton } from './PWAInstallButton';

type TabId = 'atmosphere' | 'car' | 'visuals' | 'audio' | 'access';

const TIME_ORDER: ReadonlyArray<TimeOfDay> = ['dawn', 'golden', 'noon', 'dusk'];
const WEATHER_ORDER: ReadonlyArray<WeatherMode> = ['clear', 'mist', 'rain'];
const COLORBLIND_OPTIONS: ReadonlyArray<{ id: ColorblindMode; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'protanopia', label: 'Protan' },
  { id: 'deuteranopia', label: 'Deutan' },
  { id: 'tritanopia', label: 'Tritan' },
];

export interface SettingsPanelProps {
  hud: HudSnapshot;
  open: boolean;
  onClose: () => void;
  onGameMode: (mode: GameMode) => void;
  onTimeOfDay: (t: TimeOfDay) => void;
  onAutoCycleTime: (enabled: boolean) => void;
  onWeather: (w: WeatherMode) => void;
  onAutoCycleWeather: (enabled: boolean) => void;
  onSeason: (s: SeasonId) => void;
  onCamera: (c: CameraMode) => void;
  onCarModel: (m: CarModelId) => void;
  onPaint: (p: PaintId) => void;
  onQuality: (q: QualityPresetId) => void;
  onMaxSpeed: (kmh: number) => void;
  onCruiseSpeed: (kmh: number) => void;
  onPureZen: () => void;
  onRadioStation: (r: RadioStationId) => void;
  onToggleMute: () => void;
  onVolume: (v: number) => void;
  onVisualOption: (
    key: 'letterbox' | 'vignette' | 'filmGrain' | 'reducedMotion' | 'highContrast' | 'showSpeedometer' | 'showHints',
    val: boolean,
  ) => void;
  onColorblindMode: (mode: ColorblindMode) => void;
}

export function SettingsPanel({
  hud,
  open,
  onClose,
  onGameMode,
  onTimeOfDay,
  onAutoCycleTime,
  onWeather,
  onAutoCycleWeather,
  onSeason,
  onCamera,
  onCarModel,
  onPaint,
  onQuality,
  onMaxSpeed,
  onCruiseSpeed,
  onPureZen,
  onRadioStation,
  onToggleMute,
  onVolume,
  onVisualOption,
  onColorblindMode,
}: SettingsPanelProps) {
  const [tab, setTab] = useState<TabId>('atmosphere');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const chip = (active: boolean) =>
    `rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
      active
        ? 'border-[#e8a45c] bg-[#e8a45c]/25 text-[#fff4e2]'
        : 'border-white/12 bg-white/5 text-white/78 hover:bg-white/10 hover:text-white'
    }`;

  const tabs: ReadonlyArray<{ id: TabId; label: string }> = [
    { id: 'atmosphere', label: 'Sky' },
    { id: 'car', label: 'Car' },
    { id: 'visuals', label: 'Visuals' },
    { id: 'audio', label: 'Audio' },
    { id: 'access', label: 'Access' },
  ];

  const ToggleRow = ({
    label,
    checked,
    onChange,
  }: {
    label: string;
    checked: boolean;
    onChange: (next: boolean) => void;
  }) => (
    <label className="flex items-center justify-between gap-3 py-1 text-xs text-white/85 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#e8a45c] cursor-pointer"
      />
    </label>
  );

  return (
    <aside
      role="dialog"
      aria-label="Drive settings"
      className={`fixed top-16 right-4 z-30 flex max-h-[calc(100vh-8.25rem)] w-[290px] flex-col overflow-hidden rounded-2xl border shadow-[0_20px_60px_rgba(0,0,0,0.48)] sm:w-[312px] ${
        hud.highContrast
          ? 'border-white/70 bg-black text-white'
          : 'border-white/15 bg-[#10161d]/92 text-[#f4efe4]'
      }`}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-white/85">
          Drive Menu
        </span>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded-full p-1 text-white/70 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div role="tablist" aria-label="Settings categories" className="grid grid-cols-5 border-b border-white/10 px-1.5 py-1.5 gap-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md py-1.5 text-[11px] font-medium cursor-pointer ${
              tab === t.id
                ? 'bg-[#e8a45c]/25 text-[#fff4e2] ring-1 ring-[#e8a45c]/50'
                : 'text-white/60 hover:bg-white/5 hover:text-white/90'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-xs">
        {tab === 'atmosphere' && (
          <>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                World mode
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={() => onGameMode('road')} className={chip(hud.gameMode === 'road')}>
                  Endless Road
                </button>
                <button type="button" onClick={() => onGameMode('open')} className={chip(hud.gameMode === 'open')}>
                  Open World
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Time of day
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {TIME_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onTimeOfDay(id)} className={chip(hud.timeOfDay === id && !hud.autoCycleTime)}>
                    {MOOD_PRESETS[id].label}
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <ToggleRow
                  label="Auto day/night cycle"
                  checked={hud.autoCycleTime}
                  onChange={onAutoCycleTime}
                />
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Weather
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {WEATHER_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onWeather(id)} className={chip(hud.weather === id && !hud.autoCycleWeather)}>
                    {WEATHER_PRESETS[id].label.split(' ')[1] ?? WEATHER_PRESETS[id].label}
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <ToggleRow
                  label="Auto evolving weather"
                  checked={hud.autoCycleWeather}
                  onChange={onAutoCycleWeather}
                />
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Season
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {SEASON_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onSeason(id)} className={chip(hud.season === id)}>
                    {SEASON_PRESETS[id].label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 'car' && (
          <>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Vehicle
              </p>
              <div className="space-y-1.5">
                {CAR_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onCarModel(id)}
                    className={`flex w-full flex-col items-start text-left ${chip(hud.carModel === id)}`}
                  >
                    <span className="font-medium">{CAR_SPECS[id].label}</span>
                    <span className="text-[10px] opacity-70">{CAR_SPECS[id].tagline}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Paint finish
              </p>
              <div className="grid grid-cols-6 gap-2">
                {PAINT_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={PAINT_PRESETS[id].label}
                    aria-pressed={hud.paintId === id}
                    onClick={() => onPaint(id)}
                    style={{ backgroundColor: PAINT_PRESETS[id].swatch }}
                    className={`h-7 w-full rounded-full border-2 transition cursor-pointer ${
                      hud.paintId === id ? 'scale-110 border-white' : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Camera preset
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {CAMERA_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onCamera(id)} className={chip(hud.cameraMode === id)}>
                    {CAMERA_LABELS[id]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-white/75">
                  <span>Top speed limit</span>
                  <span className="font-mono tabular-nums">{hud.maxSpeedKmh} km/h</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={180}
                  step={5}
                  value={hud.maxSpeedKmh}
                  onChange={(e) => onMaxSpeed(Number(e.target.value))}
                  className="drift-slider w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-white/75">
                  <span>Auto-cruise pace</span>
                  <span className="font-mono tabular-nums">{hud.cruiseTargetKmh} km/h</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={130}
                  step={5}
                  value={hud.cruiseTargetKmh}
                  onChange={(e) => onCruiseSpeed(Number(e.target.value))}
                  className="drift-slider w-full"
                />
              </div>
              <ToggleRow label="Pure Zen (hands-free mode)" checked={hud.pureZen} onChange={() => onPureZen()} />
            </div>
          </>
        )}

        {tab === 'visuals' && (
          <>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Graphics quality
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {QUALITY_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onQuality(id)} className={chip(hud.quality === id)}>
                    {QUALITY_PRESETS[id].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Cinema finish
              </p>
              <ToggleRow label="Widescreen letterbox" checked={hud.letterbox} onChange={(v) => onVisualOption('letterbox', v)} />
              <ToggleRow label="Soft lens vignette" checked={hud.vignette} onChange={(v) => onVisualOption('vignette', v)} />
              <ToggleRow label="Subtle 35mm grain" checked={hud.filmGrain} onChange={(v) => onVisualOption('filmGrain', v)} />
              <ToggleRow label="Show speedometer" checked={hud.showSpeedometer} onChange={(v) => onVisualOption('showSpeedometer', v)} />
              <ToggleRow label="Show control chips" checked={hud.showHints} onChange={(v) => onVisualOption('showHints', v)} />
            </div>

            <div className="pt-2">
              <PWAInstallButton />
            </div>
          </>
        )}

        {tab === 'audio' && (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                  Master volume
                </span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex items-center gap-1 text-[11px] text-white/80 hover:text-white cursor-pointer"
                >
                  {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {hud.muted ? 'Muted' : `${Math.round(hud.volume * 100)}%`}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={hud.muted ? 0 : hud.volume}
                aria-label="Master volume"
                onChange={(e) => onVolume(Number(e.target.value))}
                className="drift-slider w-full"
              />
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Radio station
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {RADIO_ORDER.map((id) => (
                  <button key={id} type="button" onClick={() => onRadioStation(id)} className={chip(hud.radioStation === id)}>
                    {RADIO_LABELS[id]}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-white/60">
              Engine tone adapts to your vehicle choice. Audio softens gently while this menu is open.
            </p>
          </>
        )}

        {tab === 'access' && (
          <>
            <div className="space-y-1.5">
              <ToggleRow
                label="Reduced motion (skips blur)"
                checked={hud.reducedMotion}
                onChange={(v) => onVisualOption('reducedMotion', v)}
              />
              <ToggleRow
                label="High-contrast HUD"
                checked={hud.highContrast}
                onChange={(v) => onVisualOption('highContrast', v)}
              />
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">
                Color-blind filter
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {COLORBLIND_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onColorblindMode(opt.id)}
                    className={chip(hud.colorblindMode === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {hud.storageWarning && (
        <div className="border-t border-amber-400/25 bg-amber-950/50 px-4 py-2 text-[10px] text-amber-200">
          {hud.storageWarning}
        </div>
      )}
    </aside>
  );
}
