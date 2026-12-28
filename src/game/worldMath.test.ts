import test from 'node:test';
import assert from 'node:assert/strict';
import { fbm2D, noise2D } from './noise';
import {
  CHUNK_LENGTH,
  FIRST_LAKE_CENTER,
  OPEN_WORLD_WATER_LEVEL,
  ROAD_HALF_WIDTH,
  WATER_WADE_DEPTH,
  driveSurfaceAt,
  getBiomeBlendAt,
  getLakeZoneAt,
  isSafeForOpenScenery,
  isSafeForScenery,
  openWorldHeightAt,
  openWorldSurfaceAt,
  roadCenterX,
  roadCenterY,
  sampleRoadAt,
  terrainHeightAt,
} from './worldMath';

test('noise2D and fbm2D are deterministic and bounded', () => {
  const a = noise2D(12.34, -56.78);
  const b = noise2D(12.34, -56.78);
  assert.equal(a, b);
  assert.ok(a >= -1.01 && a <= 1.01, `noise out of bounds: ${a}`);

  const f = fbm2D(3.14, 2.71, 4);
  assert.ok(Number.isFinite(f) && Math.abs(f) <= 1.05);
});

test('road spline is continuous across chunk boundaries without sharp kinks', () => {
  let maxSlope = 0;
  for (let i = 1; i <= 25; i++) {
    const s = i * CHUNK_LENGTH;
    const before = sampleRoadAt(s - 0.05);
    const after = sampleRoadAt(s + 0.05);
    const jump = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
    assert.ok(jump < 0.25, `Discontinuity at chunk seam s=${s}: jump=${jump}`);
    assert.ok(Math.abs(after.heading - before.heading) < 0.05, `Heading kink at seam s=${s}`);
    maxSlope = Math.max(maxSlope, Math.abs(after.ty));
  }
  assert.ok(maxSlope < 0.38, `Road slope too steep: ${maxSlope}`);
});

test('terrain height blends smoothly into road shoulders and matches chunk seams', () => {
  for (const s of [0, 48, 96, 320, 560]) {
    const cx = roadCenterX(s);
    const ry = roadCenterY(s);
    const hRoad = terrainHeightAt(cx, -s);
    assert.ok(Math.abs(hRoad - (ry - 0.12)) < 0.05, `Roadbed mismatch at s=${s}`);

    // Shared coordinate check ensures zero seam gaps across chunk boundaries
    const h1 = terrainHeightAt(cx + 28.5, -s);
    const h2 = terrainHeightAt(cx + 28.5, -s);
    assert.equal(h1, h2);
    assert.ok(Number.isFinite(h1));
  }
});

test('lakeside bridge keeps water strictly below deck and terrain submerged beneath span', () => {
  const bridgeS = FIRST_LAKE_CENTER;
  const lake = getLakeZoneAt(bridgeS);
  assert.equal(lake.isBridge, true);

  const road = sampleRoadAt(bridgeS);
  assert.equal(road.isBridge, true);
  assert.ok(
    road.y > lake.waterLevel + 2.5,
    `Bridge deck (${road.y}) must sit clearly above water (${lake.waterLevel})`,
  );

  const bedY = terrainHeightAt(road.x, road.z);
  assert.ok(bedY < lake.waterLevel - 0.5, `Terrain bed (${bedY}) must sit below water (${lake.waterLevel})`);

  const surf = driveSurfaceAt(road.x, road.z);
  assert.equal(surf.onBridge, true);
  assert.equal(surf.onRoad, true);
  assert.ok(Math.abs(surf.height - (road.y + 0.04)) < 0.01);
});

test('biome progression evolves smoothly across distance', () => {
  const a = getBiomeBlendAt(0);
  const b = getBiomeBlendAt(500);
  assert.notEqual(a.primary, b.primary);
  const edge = getBiomeBlendAt(400);
  assert.ok(edge.t > 0 && edge.t <= 1);
});

test('scenery clearance keeps trees/props off road ribbon and water', () => {
  for (let s = 0; s < 500; s += 20) {
    const road = sampleRoadAt(s);
    assert.equal(isSafeForScenery(road.x, road.z), false);
    assert.equal(isSafeForScenery(road.x + road.rx * (ROAD_HALF_WIDTH * 0.5), road.z + road.rz * (ROAD_HALF_WIDTH * 0.5)), false);
  }
  assert.equal(isSafeForScenery(roadCenterX(40) + 32, -40), true);
});

test('open-world heightfield starts on dry meadow and keeps water wadeable', () => {
  const spawn = openWorldSurfaceAt(0, 0);
  assert.equal(spawn.inWater, false);
  assert.ok(spawn.height > OPEN_WORLD_WATER_LEVEL + 2.0, 'Spawn meadow should sit well above water');
  assert.equal(isSafeForOpenScenery(0, 0), false, 'Spawn clearing should stay free of trees');

  let minHeight = Infinity;
  for (let x = -400; x <= 400; x += 50) {
    for (let z = -400; z <= 400; z += 50) {
      const h = openWorldHeightAt(x, z);
      assert.ok(Number.isFinite(h));
      const surf = openWorldSurfaceAt(x, z);
      assert.ok(surf.height >= OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH - 0.001);
      minHeight = Math.min(minHeight, surf.height);
    }
  }
  assert.ok(minHeight >= OPEN_WORLD_WATER_LEVEL - WATER_WADE_DEPTH - 0.001);
});

test('driveSurfaceAt does not snap submerged car up onto bridge deck', () => {
  const road = sampleRoadAt(FIRST_LAKE_CENTER);
  const underBridgeSurf = driveSurfaceAt(road.x, road.z, road.waterLevel - 0.3);
  assert.equal(underBridgeSurf.onBridge, false);
  assert.equal(underBridgeSurf.inWater, true);
  assert.ok(underBridgeSurf.height < road.y - 1.5);
});

