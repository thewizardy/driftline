# Driftline

A peaceful, atmospheric 3D endless driving game built with **Three.js**, **React**, **TypeScript**, and **Tailwind CSS**.

Explore an infinite winding country road over rolling hills, multi-biome vistas, and lakeside timber-and-stone bridges — with calm handling, dynamic weather, adaptive Web Audio ambience, and zero punishing crash states.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate / Brake | `W` / `S` or `↑` / `↓` | `RT` / `LT` |
| Steer | `A` / `D` or `←` / `→` | Left Stick |
| Handbrake / Soft Drift | `Space` | `A` / `X` |
| Toggle Auto-Cruise | `C` | `Y` |
| Cycle Camera | `V` | `LB` / `RB` |
| Reset to Road | `R` | `B` |
| Hide / Show UI | `H` | — |
| Mute Audio | `M` | — |
| Photo Mode | `P` | — |
| Step Out (when stopped) | `E` | — |

Mobile and touch devices also include on-screen controls with pointer-cancel safety.

## Features

- **Procedural World & Biomes**: Endless Catmull-Rom road spline with smooth curvature progression across coastal cliffs, rolling farmland, pine forests, high plateaus, and misty valleys — plus lakeside bridges, windmills, barns, distant birds, stone walls, and animated wind-swayed foliage.
- **Driving Dynamics**: Simplified Pacejka/brush tire model with surface-dependent grip (dry asphalt, wet asphalt, gravel shoulder, grass, bridge timber), longitudinal/lateral load transfer, independent 4-wheel spring-damper suspension, adaptive pure-pursuit auto-cruise, soft roadside deflection, gentle ambient ghost traffic, and stop-and-step-out vista mode.
- **Atmosphere & Rendering**: Physical Rayleigh/Mie sky dome, autonomous day/night and evolving weather cycles, layered volumetric cloud shader, seasonal foliage palettes, normal-mapped asphalt and rock with calibrated wetness/puddle roughness, roughness-blurred planar road reflections, depth-based SSAO, HDR selective bloom, velocity motion blur, and ACES Filmic tone mapping.
- **3 Cars & Customization**: Classic Estate, Modern EV Tourer, and Vintage Roadster with distinct handling, engine audio, paint choices, and glowing nighttime interiors.
- **Adaptive Web Audio**: RPM- and load-reactive engine synthesis, surface-specific tire foley, spatial ambient birds/wind/rain, voice-limited suspension thuds, and optional lo-fi, classical, or ambient chord radio with menu ducking.
- **Quality Presets, Photo Mode & Accessibility**: Low / Medium / High / Ultra presets, dynamic scaling, reduced-motion mode, high-contrast and color-blind safe palettes, full keyboard navigation, screen-reader live regions, persistent continue position, photo mode with free camera & high-res capture, and offline PWA support.

## Development

Requirements: **Node.js >= 20**.

```bash
npm install
npm run dev        # Start dev server on port 3000
npm run typecheck  # Strict TypeScript check
npm run test       # Run physics & worldMath unit tests
npm run build      # Production build
npm run preview    # Preview built dist/
```

No external API keys are required — Driftline runs 100% client-side with procedural assets, Web Audio, and local storage persistence.

## Architecture

- `src/game/worldMath.ts` — Deterministic noise, Catmull-Rom road spline, multi-biome progression, lakeside bridges, vista detection, and surface queries.
- `src/game/physics.ts` — Fixed-timestep Pacejka/brush vehicle dynamics, 4-wheel independent suspension, load transfer, and adaptive cruise.
- `src/game/presets.ts` — Data-driven definitions for moods, weather, seasons, biomes, cars, paints, quality presets, and radio stations.
- `src/game/storage.ts` — Safe localStorage persistence with error reporting and continue-drive state.
- `src/game/engine.ts` — Core Three.js orchestrator, camera rigs, gamepad input, photo mode, context-loss recovery, and adaptive quality loop.
- `src/game/atmosphere.ts`, `chunkManager.ts`, `carBuilder.ts`, `particles.ts`, `tireTracks.ts`, `audio.ts`, `planarReflection.ts`, `postProcessing.ts` — Dedicated rendering and audio subsystems.
- `src/components/` — Modular, accessible UI (`TitleScreen`, `PlayingHud`, `SettingsPanel`, `TouchControls`, `PWAInstallButton`, `OfflineIndicator`, `ErrorBoundary`).
