import { CarInput } from '../game/physics';

interface TouchControlsProps {
  onTouchControl: (control: keyof CarInput, active: boolean) => void;
}

export function TouchControls({ onTouchControl }: TouchControlsProps) {
  const bind = (control: keyof CarInput) => ({
    onPointerDown: () => onTouchControl(control, true),
    onPointerUp: () => onTouchControl(control, false),
    onPointerLeave: () => onTouchControl(control, false),
    onPointerCancel: () => onTouchControl(control, false),
  });

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-16 z-20 flex items-end justify-between md:hidden">
      <div className="pointer-events-auto flex gap-2.5">
        <button
          type="button"
          aria-label="Steer left"
          {...bind('left')}
          className="h-12 w-12 select-none rounded-full border border-white/25 bg-black/45 text-lg font-medium text-white active:bg-white/25"
        >
          ←
        </button>
        <button
          type="button"
          aria-label="Steer right"
          {...bind('right')}
          className="h-12 w-12 select-none rounded-full border border-white/25 bg-black/45 text-lg font-medium text-white active:bg-white/25"
        >
          →
        </button>
      </div>
      <div className="pointer-events-auto flex gap-2.5">
        <button
          type="button"
          aria-label="Handbrake"
          {...bind('handbrake')}
          className="h-11 rounded-full border border-white/25 bg-black/45 px-3 text-xs uppercase tracking-wider text-white/90 active:bg-white/25"
        >
          Drift
        </button>
        <button
          type="button"
          aria-label="Brake"
          {...bind('brake')}
          className="h-12 w-12 select-none rounded-full border border-white/25 bg-black/45 text-xs font-medium text-white active:bg-white/25"
        >
          BRK
        </button>
        <button
          type="button"
          aria-label="Accelerate"
          {...bind('throttle')}
          className="h-12 w-12 select-none rounded-full border border-[#e8a45c]/60 bg-[#e8a45c]/30 text-xs font-semibold text-[#fff3e0] active:bg-[#e8a45c]/55"
        >
          GAS
        </button>
      </div>
    </div>
  );
}
