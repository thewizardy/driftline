import { fbm2D, hash1, hash2, smoothstep } from './noise';
import { BiomeId } from './types';

export const ROAD_HALF_WIDTH = 4.5; // 9m wide two-lane country road
export const SHOULDER_WIDTH = 2.6; // soft gravel/grass shoulder transition
export const ROAD_BLEND_END = 24.0; // distance from centerline where terrain resumes natural hills
export const CHUNK_LENGTH = 48.0; // meters along s per chunk
export const TERRAIN_HALF_SPAN = 195.0; // meters left/right of road center

export const CONTROL_STEP = 64.0;
export const LAKE_PERIOD = 640.0;
export const FIRST_LAKE_CENTER = 210.0;
export const LAKE_HALF_LEN = 58.0;
export const BRIDGE_HALF_LEN = 42.0;
export const WATER_WADE_DEPTH = 0.42;

export const OPEN_CHUNK_SIZE = 76.0;
export const OPEN_WORLD_WATER_LEVEL = 6.8;

const BIOME_ORDER: ReadonlyArray<BiomeId> = ['farmland', 'forest', 'coast', 'plateau', 'valley'];
const BIOME_SPAN = 420.0;

export interface RoadSample {
  s: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  heading: number;
  curvature: number;
  lakeFactor: number;
  isBridge: boolean;
  waterLevel: number;
  biome: BiomeId;
  isVista: boolean;
}

export interface LakeZoneInfo {
  lakeFactor: number;
  isBridge: boolean;
  bridgeFactor: number;
  waterLevel: number;
  centerS: number;
}

export interface BiomeBlend {
  primary: BiomeId;
  secondary: BiomeId;
  t: number;
}

export interface ObstaclePoint {
  x: number;
  z: number;
  radius: number;
}

/** Smoothly evolves biome progression over distance without hard cuts. */
export function getBiomeBlendAt(s: number): BiomeBlend {
  const safeS = Math.max(0, s);
  const pos = safeS / BIOME_SPAN;
  const idx = Math.floor(pos) % BIOME_ORDER.length;
  const nextIdx = (idx + 1) % BIOME_ORDER.length;
  const frac = pos - Math.floor(pos);
  // Smooth blend across the last 35% of each biome span
  const t = smoothstep(0.65, 1.0, frac);
  return {
    primary: BIOME_ORDER[idx],
    secondary: BIOME_ORDER[nextIdx],
    t,
  };
}

/** Returns true along rare dramatic elevated overlook stretches ("Vista Points"). */
export function isVistaPointAt(s: number): boolean {
  if (s < 320) return false;
  const roadY = roadCenterY(s);
  const aheadY = roadCenterY(s + 38);
  const behindY = roadCenterY(s - 38);
  const isRidge = roadY > aheadY + 1.2 && roadY > behindY + 1.0 && roadY > 24.0;
  const lake = getLakeZoneAt(s);
  return isRidge && !lake.isBridge;
}

/** Deterministic Catmull-Rom interpolation of 4 scalar values for t in [0, 1]. */
export function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/** Pure bridge proximity factor depending solely on arc coordinate s. */
function rawBridgeFactorAt(s: number): number {
  if (s < FIRST_LAKE_CENTER - LAKE_HALF_LEN - 40) return 0;
  const idx = Math.max(0, Math.round((s - FIRST_LAKE_CENTER) / LAKE_PERIOD));
  const centerS = FIRST_LAKE_CENTER + idx * LAKE_PERIOD;
  const dist = Math.abs(s - centerS);
  return 1 - smoothstep(BRIDGE_HALF_LEN - 8, BRIDGE_HALF_LEN + 4, dist);
}

/** Deterministic lateral road X coordinate at control node index k with gentle smooth intro. */
function controlRoadX(k: number): number {
  if (k <= 0) return 0;
  const s = k * CONTROL_STEP;
  // Progressive gentle S-curve easing instead of abrupt kink after straight start
  const intro = smoothstep(0, 260, s);
  const macro = Math.sin(s * 0.0028 + 0.25) * 90 + Math.cos(s * 0.0014 - 0.55) * 66;
  const bend = (hash1(k * 7 + 19) - 0.5) * 52;
  const curveDamp = 1 - rawBridgeFactorAt(s) * 0.5;
  return intro * (macro + bend * curveDamp);
}

/** Unblended rolling hills heightfield in world coordinates (x, z). */
export function rawHillHeight(x: number, z: number): number {
  const broad = fbm2D(x * 0.0028 + 11.4, z * 0.0028 - 4.7, 3, 2.0, 0.5);
  const rolling = fbm2D(x * 0.0072 - 3.1, z * 0.0072 + 8.3, 3, 2.05, 0.46);
  const detail = fbm2D(x * 0.022 + 5.7, z * 0.022 + 1.9, 2, 2.0, 0.4);
  return 10.0 + broad * 26.0 + rolling * 9.5 + detail * 1.4;
}

/** Determine whether road coordinate s lies inside a scenic lakeside bridge basin. */
export function getLakeZoneAt(s: number): LakeZoneInfo {
  if (s < FIRST_LAKE_CENTER - LAKE_HALF_LEN - 40) {
    return { lakeFactor: 0, isBridge: false, bridgeFactor: 0, waterLevel: -4, centerS: FIRST_LAKE_CENTER };
  }
  const idx = Math.max(0, Math.round((s - FIRST_LAKE_CENTER) / LAKE_PERIOD));
  const centerS = FIRST_LAKE_CENTER + idx * LAKE_PERIOD;
  const dist = Math.abs(s - centerS);
  const lakeFactor = 1 - smoothstep(LAKE_HALF_LEN - 26, LAKE_HALF_LEN + 24, dist);
  const bridgeFactor = 1 - smoothstep(BRIDGE_HALF_LEN - 8, BRIDGE_HALF_LEN + 4, dist);
  const isBridge = dist <= BRIDGE_HALF_LEN;

  const approxX = catmullRom(
    controlRoadX(Math.floor(centerS / CONTROL_STEP) - 1),
    controlRoadX(Math.floor(centerS / CONTROL_STEP)),
    controlRoadX(Math.floor(centerS / CONTROL_STEP) + 1),
    controlRoadX(Math.floor(centerS / CONTROL_STEP) + 2),
    centerS / CONTROL_STEP - Math.floor(centerS / CONTROL_STEP),
  );
  const baseElev = rawHillHeight(approxX, -centerS);
  const waterLevel = Math.min(baseElev - 2.6, 12.5);
  return { lakeFactor, isBridge, bridgeFactor, waterLevel, centerS };
}

/** Smooth Catmull-Rom lateral X coordinate of the road centerline at distance s. */
export function roadCenterX(s: number): number {
  const u = s / CONTROL_STEP;
  const i = Math.floor(u);
  const t = u - i;
  return catmullRom(
    controlRoadX(i - 1),
    controlRoadX(i),
    controlRoadX(i + 1),
    controlRoadX(i + 2),
    t,
  );
}

/** Road centerline elevation Y at distance s, naturally riding hills and arching over bridges. */
export function roadCenterY(s: number): number {
  const x0 = roadCenterX(s);
  const xB = roadCenterX(s - 22);
  const xF = roadCenterX(s + 22);
  const xB2 = roadCenterX(s - 46);
  const xF2 = roadCenterX(s + 46);

  const hillY =
    rawHillHeight(x0, -s) * 0.34 +
    rawHillHeight(xB, -(s - 22)) * 0.21 +
    rawHillHeight(xF, -(s + 22)) * 0.21 +
    rawHillHeight(xB2, -(s - 46)) * 0.12 +
    rawHillHeight(xF2, -(s + 46)) * 0.12;

  const lake = getLakeZoneAt(s);
  if (lake.lakeFactor <= 0.001) return hillY;

  const arch = Math.cos(((s - lake.centerS) / BRIDGE_HALF_LEN) * Math.PI * 0.5);
  const deckArch = Math.max(0, arch) * 1.15;
  const bridgeDeckY = lake.waterLevel + 3.4 + deckArch;
  const blend = smoothstep(0.05, 0.92, lake.lakeFactor);
  return hillY * (1 - blend) + bridgeDeckY * blend;
}

/** Full parametric road frame at arc coordinate s (progresses along -Z). */
export function sampleRoadAt(s: number): RoadSample {
  const eps = 1.5;
  const x = roadCenterX(s);
  const y = roadCenterY(s);
  const z = -s;

  const xm = roadCenterX(s - eps);
  const ym = roadCenterY(s - eps);
  const xp = roadCenterX(s + eps);
  const yp = roadCenterY(s + eps);

  const dtx = xp - xm;
  const dty = yp - ym;
  const dtz = -2 * eps;
  const len = Math.hypot(dtx, dty, dtz) || 1;
  const tx = dtx / len;
  const ty = dty / len;
  const tz = dtz / len;

  const hLen = Math.hypot(tx, tz) || 1;
  const rx = -tz / hLen;
  const rz = tx / hLen;

  const heading = Math.atan2(-tx, -tz);
  const curvature = (xp - 2 * x + xm) / (eps * eps);
  const lake = getLakeZoneAt(s);
  const biome = getBiomeBlendAt(s).primary;

  return {
    s,
    x,
    y,
    z,
    tx,
    ty,
    tz,
    rx,
    rz,
    heading,
    curvature,
    lakeFactor: lake.lakeFactor,
    isBridge: lake.isBridge,
    waterLevel: lake.waterLevel,
    biome,
    isVista: isVistaPointAt(s),
  };
}

/** Exact terrain height at any world (x, z), blending smoothly into road & lake basins. */
export function terrainHeightAt(x: number, z: number): number {
  const s = -z;
  const cx = roadCenterX(s);
  const roadY = roadCenterY(s);
  const absDx = Math.abs(x - cx);
  const natural = rawHillHeight(x, z);
  const lake = getLakeZoneAt(s);

  let h = natural;
  if (lake.lakeFactor > 0.001) {
    const lateralLake = 1 - smoothstep(42, 138, absDx);
    const basin = lake.lakeFactor * lateralLake;
    const lakeBedY = lake.waterLevel - 2.8 - Math.max(0, Math.sin(x * 0.06) * Math.cos(z * 0.06)) * 0.8;
    h = natural * (1 - basin) + lakeBedY * basin;
  }

  // Smooth bridge entrance/exit depression without sudden cliff pops
  if (lake.bridgeFactor > 0.001) {
    const underBridgeMask = 1 - smoothstep(ROAD_HALF_WIDTH + 3.5, ROAD_HALF_WIDTH + 22, absDx);
    const bedY = lake.waterLevel - 3.2;
    const depressed = h * (1 - underBridgeMask * lake.bridgeFactor) + bedY * (underBridgeMask * lake.bridgeFactor);
    if (lake.isBridge) return depressed;
    h = depressed;
  }

  const flatEnd = ROAD_HALF_WIDTH + SHOULDER_WIDTH;
  if (absDx <= flatEnd) {
    return roadY - 0.12;
  }
  if (absDx >= ROAD_BLEND_END) {
    const vistaLift = smoothstep(45, 165, absDx) * (6.0 + Math.max(0, fbm2D(x * 0.004, z * 0.004, 2)) * 18.0);
    return h + vistaLift;
  }

  const blend = smoothstep(flatEnd, ROAD_BLEND_END, absDx);
  return (roadY - 0.12) * (1 - blend) + h * blend;
}

/** Driving surface query with clamped finite-difference normals and safe water wading floor. */
export function driveSurfaceAt(x: number, z: number, currentY?: number): {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  onRoad: boolean;
  onBridge: boolean;
  onShoulder: boolean;
  inWater: boolean;
  waterLevel: number;
  lateralOffset: number;
  road: RoadSample;
} {
  const s = -z;
  const road = sampleRoadAt(s);
  const lateralOffset = (x - road.x) * road.rx + (z - road.z) * road.rz;
  const absLat = Math.abs(lateralOffset);
  const canStandOnBridge = currentY === undefined || currentY >= road.y - 1.85;
  const onBridge = road.isBridge && absLat <= ROAD_HALF_WIDTH + 1.0 && canStandOnBridge;
  const onRoad = absLat <= ROAD_HALF_WIDTH + 0.45 && (!road.isBridge || canStandOnBridge);
  const onShoulder = !onRoad && absLat <= ROAD_HALF_WIDTH + SHOULDER_WIDTH + 0.5 && !road.isBridge;

  let height: number;
  let inWater = false;
  if (onBridge || (onRoad && absLat <= ROAD_HALF_WIDTH)) {
    height = road.y + 0.04;
  } else {
    height = terrainHeightAt(x, z);
    // Keep cars gently wading on a shallow buoyant floor inside lake basins
    // instead of plunging straight to the submerged bed or cliff-jumping back up.
    if (road.lakeFactor > 0.12 && height < road.waterLevel - WATER_WADE_DEPTH) {
      height = road.waterLevel - WATER_WADE_DEPTH;
      inWater = true;
    } else if (road.lakeFactor > 0.12 && height < road.waterLevel + 0.05) {
      inWater = true;
    }
  }

  const e = 1.1;
  const hL = heightQueryFast(x - e, z, currentY);
  const hR = heightQueryFast(x + e, z, currentY);
  const hD = heightQueryFast(x, z + e, currentY);
  const hU = heightQueryFast(x, z - e, currentY);
  const nx = Math.max(-1.6, Math.min(1.6, hL - hR));
  const ny = 2 * e;
  const nz = Math.max(-1.6, Math.min(1.6, hU - hD));
  const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);

  return {
    height,
    normalX: nx * invLen,
    normalY: ny * invLen,
    normalZ: nz * invLen,
    onRoad,
    onBridge,
    onShoulder,
    inWater,
    waterLevel: road.waterLevel,
    lateralOffset,
    road,
  };
}

function heightQueryFast(x: number, z: number, currentY?: number): number {
  const s = -z;
  const cx = roadCenterX(s);
  const lake = getLakeZoneAt(s);
  const absDx = Math.abs(x - cx);
  const ry = roadCenterY(s);
  const canStandOnBridge = currentY === undefined || currentY >= ry - 1.85;
  if (absDx <= ROAD_HALF_WIDTH + 0.35 && ((lake.isBridge && canStandOnBridge) || (!lake.isBridge && absDx <= ROAD_HALF_WIDTH))) {
    return ry + 0.04;
  }
  const h = terrainHeightAt(x, z);
  if (lake.lakeFactor > 0.12 && h < lake.waterLevel - WATER_WADE_DEPTH) {
    return lake.waterLevel - WATER_WADE_DEPTH;
  }
  return h;
}

/** Deterministic slope- and road-aware clearance check so trees/props never spawn on steep cliffs or water. */
export function isSafeForScenery(x: number, z: number, minRoadClearance = ROAD_HALF_WIDTH + 5.2): boolean {
  const s = -z;
  const cx = roadCenterX(s);
  if (Math.abs(x - cx) < minRoadClearance) return false;
  const lake = getLakeZoneAt(s);
  const h = terrainHeightAt(x, z);
  if (lake.lakeFactor > 0.15 && h < lake.waterLevel + 0.85) return false;

  // Reject near-vertical cliff faces
  const e = 1.8;
  const hx = Math.abs(terrainHeightAt(x + e, z) - terrainHeightAt(x - e, z)) / (2 * e);
  const hz = Math.abs(terrainHeightAt(x, z + e) - terrainHeightAt(x, z - e)) / (2 * e);
  if (Math.hypot(hx, hz) > 0.72) return false;

  return true;
}

/** Deterministic nearby tree/boulder colliders in a chunk (matches chunk scatter logic for soft deflection). */
export function getNearbyChunkObstacles(chunkIdx: number): ObstaclePoint[] {
  const obs: ObstaclePoint[] = [];
  const sStart = chunkIdx * CHUNK_LENGTH;
  const attempts = 24;
  for (let i = 0; i < attempts; i++) {
    const hA = hash2(chunkIdx * 31 + i, 17);
    const hB = hash2(chunkIdx * 31 + i, 53);
    const hC = hash2(chunkIdx * 31 + i, 97);
    const hD = hash2(chunkIdx * 31 + i, 149);
    const s = sStart + hA * CHUNK_LENGTH;
    const sample = sampleRoadAt(s);
    const side = hB < 0.5 ? -1 : 1;
    const dist = ROAD_HALF_WIDTH + 6.5 + Math.pow(hC, 1.35) * 44;
    const px = sample.x + sample.rx * side * dist;
    const pz = sample.z + sample.rz * side * dist;
    if (!isSafeForScenery(px, pz, ROAD_HALF_WIDTH + 5.8)) continue;
    if (hD < 0.65 || hD >= 0.88) {
      obs.push({ x: px, z: pz, radius: hD < 0.65 ? 1.1 : 1.45 });
    }
  }
  return obs;
}

// --- Open-World 360° Procedural Landscape ---

/** Continuous multi-octave 2D heightfield for infinite free-roam exploration with coves, lakes & ridges. */
export function openWorldHeightAt(x: number, z: number): number {
  // Spawn meadow around origin (0, 0) stays gently elevated above water for a scenic start
  const startDist = Math.hypot(x, z);
  const startFlatten = 1 - smoothstep(18, 92, startDist);

  const continent = fbm2D(x * 0.0014 - 4.2, z * 0.0014 + 7.1, 3, 2.0, 0.5);
  const broad = fbm2D(x * 0.0031 + 12.6, z * 0.0031 - 9.4, 3, 2.05, 0.5);
  const rolling = fbm2D(x * 0.0085 - 2.3, z * 0.0085 + 5.1, 3, 2.0, 0.45);
  const detail = fbm2D(x * 0.022 + 8.1, z * 0.022 - 3.7, 2, 2.0, 0.38);

  // Carve serene lakes and coastal inlets where low-frequency basin noise dips below 0
  const basinNoise = fbm2D(x * 0.0022 + 21.5, z * 0.0022 - 14.3, 2, 2.0, 0.5);
  const lakeCarve = smoothstep(-0.08, -0.34, basinNoise) * 14.5;

  const natural = 13.5 + continent * 18.0 + broad * 15.5 + rolling * 6.5 + detail * 1.15 - lakeCarve;
  const startMeadow = 12.8 + rolling * 1.1;
  return natural * (1 - startFlatten) + startMeadow * startFlatten;
}

/** Smooth 2D biome blending across the open world using world-space coordinates. */
export function openWorldBiomeBlendAt(x: number, z: number): BiomeBlend {
  const n = 0.5 + 0.5 * fbm2D(x * 0.0011 + 33.7, z * 0.0011 - 19.2, 2, 2.0, 0.5);
  const pos = Math.max(0, Math.min(0.999, n)) * BIOME_ORDER.length;
  const idx = Math.floor(pos) % BIOME_ORDER.length;
  const nextIdx = (idx + 1) % BIOME_ORDER.length;
  const frac = pos - Math.floor(pos);
  const t = smoothstep(0.62, 1.0, frac);
  return {
    primary: BIOME_ORDER[idx],
    secondary: BIOME_ORDER[nextIdx],
    t,
  };
}

/** Open-world driving surface query with smooth wading floor in coves and lakes. */
export function openWorldSurfaceAt(x: number, z: number): {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  onRoad: boolean;
  onBridge: boolean;
  onShoulder: boolean;
  inWater: boolean;
  waterLevel: number;
  biome: BiomeId;
  isVista: boolean;
} {
  const rawH = openWorldHeightAt(x, z);
  const inWater = rawH < OPEN_WORLD_WATER_LEVEL + 0.06;
  const height = Math.max(OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH, rawH);

  const e = 1.25;
  const hL = Math.max(OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH, openWorldHeightAt(x - e, z));
  const hR = Math.max(OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH, openWorldHeightAt(x + e, z));
  const hD = Math.max(OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH, openWorldHeightAt(x, z + e));
  const hU = Math.max(OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH, openWorldHeightAt(x, z - e));
  const nx = Math.max(-1.6, Math.min(1.6, hL - hR));
  const ny = 2 * e;
  const nz = Math.max(-1.6, Math.min(1.6, hU - hD));
  const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);

  return {
    height,
    normalX: nx * invLen,
    normalY: ny * invLen,
    normalZ: nz * invLen,
    onRoad: false,
    onBridge: false,
    onShoulder: false,
    inWater,
    waterLevel: OPEN_WORLD_WATER_LEVEL,
    biome: openWorldBiomeBlendAt(x, z).primary,
    isVista: !inWater && rawH > 29.0,
  };
}

/** Deterministic slope, water, and spawn-clearing check for open-world trees/props. */
export function isSafeForOpenScenery(x: number, z: number): boolean {
  if (Math.hypot(x, z) < 16.0) return false;
  const h = openWorldHeightAt(x, z);
  if (h < OPEN_WORLD_WATER_LEVEL + 0.85) return false;
  const e = 2.0;
  const hx = Math.abs(openWorldHeightAt(x + e, z) - openWorldHeightAt(x - e, z)) / (2 * e);
  const hz = Math.abs(openWorldHeightAt(x, z + e) - openWorldHeightAt(x, z - e)) / (2 * e);
  if (Math.hypot(hx, hz) > 0.68) return false;
  return true;
}
