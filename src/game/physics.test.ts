import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialCarState,
  stepCarPhysics,
  triggerRoadReset,
} from './physics';
import { driveSurfaceAt } from './worldMath';

const NO_INPUT = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
};

test('car starts grounded on road facing forward and survives idle seconds', () => {
  const car = createInitialCarState(0);
  assert.equal(car.onRoad, true);
  assert.equal(car.grounded, true);
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(car, NO_INPUT, 1 / 60, false);
  }
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y) && Number.isFinite(car.z));
  assert.equal(car.onRoad, true);
});

test('throttle accelerates car smoothly and braking decelerates', () => {
  const car = createInitialCarState(0);
  for (let i = 0; i < 150; i++) {
    stepCarPhysics(car, { ...NO_INPUT, throttle: true }, 1 / 60, false);
  }
  assert.ok(car.speed > 14, `Expected speed > 14 m/s, got ${car.speed}`);
  const peakSpeed = car.speed;
  const distBeforeBrake = car.distance;

  for (let i = 0; i < 90; i++) {
    stepCarPhysics(car, { ...NO_INPUT, brake: true }, 1 / 60, false);
  }
  assert.ok(car.speed < peakSpeed * 0.45, `Expected brake slowdown from ${peakSpeed}, got ${car.speed}`);
  assert.ok(car.distance > distBeforeBrake);
});

test('handbrake drift produces lateral slip while turning', () => {
  const car = createInitialCarState(0);
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(car, { ...NO_INPUT, throttle: true }, 1 / 60, false);
  }
  let maxSlip = 0;
  const startHeading = car.heading;
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(car, { ...NO_INPUT, throttle: true, left: true, handbrake: true }, 1 / 60, false);
    maxSlip = Math.max(maxSlip, car.slip);
  }
  assert.ok(car.heading > startHeading + 0.15, 'Expected car to rotate left during drift');
  assert.ok(maxSlip > 1.2, `Expected noticeable drift slip, got ${maxSlip}`);
});

test('auto-cruise tracks winding road and crosses lakeside bridge smoothly', () => {
  const car = createInitialCarState(0);
  let crossedBridge = false;
  let maxOffroad = 0;

  // Drive ~25 seconds at 60Hz (~500+ meters including the first bridge at s=210m)
  for (let i = 0; i < 60 * 26; i++) {
    stepCarPhysics(car, NO_INPUT, 1 / 60, true);
    const surf = driveSurfaceAt(car.x, car.z);
    if (surf.onBridge) crossedBridge = true;
    maxOffroad = Math.max(maxOffroad, Math.abs(surf.lateralOffset));
    assert.ok(Number.isFinite(car.y) && Number.isFinite(car.pitch) && Number.isFinite(car.roll));
  }

  assert.equal(crossedBridge, true, 'Auto-cruise should smoothly drive across the lakeside bridge');
  assert.ok(car.distance > 350, `Expected significant cruise distance, got ${car.distance}`);
  assert.ok(maxOffroad < 4.6, `Auto-cruise wandered off lane: maxOffroad=${maxOffroad}`);
});

test('road reset smoothly brings off-road car back to road center', () => {
  const car = createInitialCarState(40);
  car.x += 22;
  car.heading += 1.2;
  assert.equal(driveSurfaceAt(car.x, car.z).onRoad, false);

  triggerRoadReset(car);
  for (let i = 0; i < 90; i++) {
    stepCarPhysics(car, NO_INPUT, 1 / 60, false);
  }
  const surf = driveSurfaceAt(car.x, car.z);
  assert.equal(surf.onRoad, true, 'Car should return to road after reset transition');
  assert.ok(Math.abs(surf.lateralOffset) < 2.2, `Expected near lane center, got ${surf.lateralOffset}`);
});
