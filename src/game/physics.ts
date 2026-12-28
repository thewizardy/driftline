import {
  ROAD_HALF_WIDTH,
  driveSurfaceAt,
  openWorldHeightAt,
  openWorldSurfaceAt,
  roadCenterX,
  sampleRoadAt,
} from './worldMath';
import { GameMode, SurfaceType } from './types';

export interface CarInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
}

export interface VehicleTuning {
  maxSpeedMs: number;
  engineAccel: number;
  brakeDecel: number;
  gripScale: number;
  driftBoost: number;
  suspSpring: number;
  suspDamp: number;
}

export const DEFAULT_TUNING: VehicleTuning = {
  maxSpeedMs: 36.0,
  engineAccel: 11.8,
  brakeDecel: 19.5,
  gripScale: 1.0,
  driftBoost: 1.48,
  suspSpring: 36.0,
  suspDamp: 6.2,
};

export interface CarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Yaw angle in radians: 0 points along -Z, positive turns LEFT (+CCW around Y) */
  heading: number;
  angularVel: number;
  steerAngle: number;
  speed: number;
  wheelSpin: number;
  /** Vertical body suspension spring state */
  suspOffset: number;
  suspVel: number;
  /** Per-corner independent wheel compression (FL, FR, RL, RR) in meters */
  wheelCompress: [number, number, number, number];
  /** Per-corner grounded flag */
  wheelGrounded: [boolean, boolean, boolean, boolean];
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  groundPitch: number;
  groundRoll: number;
  /** Longitudinal & lateral load transfer ratios (-1..1) */
  longLoad: number;
  latLoad: number;
  /** Engine RPM proxy (0..1) and load (0..1) for audio synthesis */
  rpmRatio: number;
  engineLoad: number;
  grounded: boolean;
  onRoad: boolean;
  onBridge: boolean;
  onShoulder: boolean;
  inWater: boolean;
  surface: SurfaceType;
  drifting: boolean;
  braking: boolean;
  distance: number;
  slip: number;
  suspImpulse: number;
  resetBlend: number;
  resetTargetX: number;
  resetTargetZ: number;
  resetTargetHeading: number;
  cruiseSpeed: number;
}

const REVERSE_MAX = -9.0;
const CRUISE_DEFAULT = 21.5;
const GRAVITY = 20.5;
const MAX_OFFROAD_DIST = 72.0;

/** Caps simulation accumulator to prevent catch-up spirals after tab sleep. */
export const MAX_ACCUM_DT = 0.1;

/** Surface-dependent Pacejka-inspired friction peak & rolling drag multipliers. */
const SURFACE_PHYSICS: Record<SurfaceType, { grip: number; drag: number }> = {
  dry: { grip: 1.0, drag: 0.085 },
  wet: { grip: 0.72, drag: 0.095 },
  bridge: { grip: 0.88, drag: 0.105 },
  gravel: { grip: 0.62, drag: 0.2 },
  grass: { grip: 0.5, drag: 0.34 },
  water: { grip: 0.56, drag: 0.92 },
};

export function createInitialCarState(startS = 0, mode: GameMode = 'road', openX = 0, openZ = 0): CarState {
  if (mode === 'open') {
    const surf = openWorldSurfaceAt(openX, openZ);
    return {
      x: openX,
      y: surf.height,
      z: openZ,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: 0,
      angularVel: 0,
      steerAngle: 0,
      speed: 0,
      wheelSpin: 0,
      suspOffset: 0,
      suspVel: 0,
      wheelCompress: [0, 0, 0, 0],
      wheelGrounded: [true, true, true, true],
      pitch: 0,
      pitchVel: 0,
      roll: 0,
      rollVel: 0,
      groundPitch: 0,
      groundRoll: 0,
      longLoad: 0,
      latLoad: 0,
      rpmRatio: 0.12,
      engineLoad: 0,
      grounded: true,
      onRoad: false,
      onBridge: false,
      onShoulder: false,
      inWater: surf.inWater,
      surface: surf.inWater ? 'water' : 'grass',
      drifting: false,
      braking: false,
      distance: 0,
      slip: 0,
      suspImpulse: 0,
      resetBlend: 0,
      resetTargetX: openX,
      resetTargetZ: openZ,
      resetTargetHeading: 0,
      cruiseSpeed: CRUISE_DEFAULT,
    };
  }
  const road = sampleRoadAt(startS);
  const laneOffset = 1.65;
  const x = road.x + road.rx * laneOffset;
  const z = road.z + road.rz * laneOffset;
  const surf = driveSurfaceAt(x, z);

  return {
    x,
    y: surf.height,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: road.heading,
    angularVel: 0,
    steerAngle: 0,
    speed: 0,
    wheelSpin: 0,
    suspOffset: 0,
    suspVel: 0,
    wheelCompress: [0, 0, 0, 0],
    wheelGrounded: [true, true, true, true],
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    groundPitch: 0,
    groundRoll: 0,
    longLoad: 0,
    latLoad: 0,
    rpmRatio: 0.12,
    engineLoad: 0,
    grounded: true,
    onRoad: true,
    onBridge: surf.onBridge,
    onShoulder: false,
    inWater: surf.inWater,
    surface: surf.onBridge ? 'bridge' : 'dry',
    drifting: false,
    braking: false,
    distance: 0,
    slip: 0,
    suspImpulse: 0,
    resetBlend: 0,
    resetTargetX: x,
    resetTargetZ: z,
    resetTargetHeading: road.heading,
    cruiseSpeed: CRUISE_DEFAULT,
  };
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Smoothly settles car back onto the nearest road lane center (or dry ground in open world). */
export function triggerRoadReset(state: CarState, mode: GameMode = 'road'): void {
  if (mode === 'open') {
    // Search outward in a gentle spiral for dry level meadow nearby
    let tx = state.x;
    let tz = state.z;
    let found = !openWorldSurfaceAt(tx, tz).inWater;
    for (let ring = 1; ring <= 8 && !found; ring++) {
      const r = ring * 18;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const cx = state.x + Math.cos(a) * r;
        const cz = state.z + Math.sin(a) * r;
        if (!openWorldSurfaceAt(cx, cz).inWater) {
          tx = cx;
          tz = cz;
          found = true;
          break;
        }
      }
    }
    if (!found) {
      tx = 0;
      tz = 0;
    }
    state.resetTargetX = tx;
    state.resetTargetZ = tz;
    state.resetTargetHeading = state.heading;
    state.resetBlend = 1.0;
    state.angularVel = 0;
    return;
  }

  const s = Math.max(0, -state.z);
  const road = sampleRoadAt(s);
  const laneOffset = 1.65;
  state.resetTargetX = road.x + road.rx * laneOffset;
  state.resetTargetZ = road.z + road.rz * laneOffset;
  state.resetTargetHeading = road.heading;
  state.resetBlend = 1.0;
  state.angularVel = 0;
}

/**
 * Simplified Pacejka-style brush lateral tire curve.
 * Delivers firm linear bite at small slip angles and soft, progressive drift breakaway.
 */
function brushLateralGrip(slipRatio: number, peakMu: number): number {
  const B = 4.6;
  const C = 1.32;
  return peakMu * Math.sin(C * Math.atan(B * slipRatio));
}

/**
 * Fixed-timestep physics step with:
 * - Surface-aware Pacejka/brush tire grip (dry, wet, gravel, grass, bridge)
 * - Longitudinal/lateral load transfer
 * - Independent 4-wheel spring/damper compression
 * - Adaptive pure-pursuit auto-cruise with curvature feedforward
 * - Soft forgiving bridge rails & gentle off-road corridor steering
 */
export function stepCarPhysics(
  state: CarState,
  input: CarInput,
  dt: number,
  autoCruise: boolean,
  options?: {
    isWet?: boolean;
    pureZen?: boolean;
    tuning?: VehicleTuning;
    mode?: GameMode;
  },
): void {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  if (safeDt <= 0) return;

  const tuning = options?.tuning ?? DEFAULT_TUNING;
  const isWet = Boolean(options?.isWet);
  const pureZen = Boolean(options?.pureZen);
  const mode: GameMode = options?.mode ?? 'road';
  const isOpen = mode === 'open';
  const effectiveCruise = pureZen ? true : autoCruise;
  const allowHandbrake = !pureZen;

  const querySurface = (qx: number, qz: number, qy?: number) =>
    isOpen ? openWorldSurfaceAt(qx, qz) : driveSurfaceAt(qx, qz, qy);

  state.suspImpulse = 0;

  // Smooth Hermite-like recovery transition back to road center / dry meadow
  if (state.resetBlend > 0) {
    const k = 1 - Math.exp(-7.5 * safeDt);
    state.x += (state.resetTargetX - state.x) * k;
    state.z += (state.resetTargetZ - state.z) * k;
    const hDiff = wrapAngle(state.resetTargetHeading - state.heading);
    state.heading = wrapAngle(state.heading + hDiff * k);
    state.vx *= Math.exp(-4.5 * safeDt);
    state.vz *= Math.exp(-4.5 * safeDt);
    state.speed *= Math.exp(-3.8 * safeDt);
    state.angularVel *= Math.exp(-8.0 * safeDt);
    state.resetBlend = Math.max(0, state.resetBlend - safeDt * 1.65);

    const surf = querySurface(state.x, state.z);
    state.y = surf.height;
    state.vy = 0;
    state.grounded = true;
    state.onRoad = surf.onRoad;
    state.onBridge = surf.onBridge;
    state.onShoulder = surf.onShoulder;
    state.inWater = surf.inWater;
    state.drifting = false;
    state.slip = 0;
    state.wheelCompress = [0, 0, 0, 0];
    state.wheelGrounded = [true, true, true, true];
    return;
  }

  let fx = -Math.sin(state.heading);
  let fz = -Math.cos(state.heading);
  let rx = Math.cos(state.heading);
  let rz = -Math.sin(state.heading);

  let fwdSpeed = state.vx * fx + state.vz * fz;
  let latSpeed = state.vx * rx + state.vz * rz;

  const userSteering = !pureZen && (input.left || input.right);
  let steerTarget = 0;
  if (!pureZen) {
    if (input.left) steerTarget += 1;
    if (input.right) steerTarget -= 1;
  }

  let throttleAmt = !pureZen && input.throttle ? 1 : 0;
  let brakeAmt = !pureZen && input.brake ? 1 : 0;

  if (effectiveCruise) {
    if (isOpen) {
      // Gentle open-world roaming cruise: glides forward, nudging softly away from lakes & steep ridges
      if (!userSteering) {
        const probeDist = 24.0;
        const leftSurf = openWorldSurfaceAt(state.x + (fx * 0.85 - rx * 0.55) * probeDist, state.z + (fz * 0.85 - rz * 0.55) * probeDist);
        const rightSurf = openWorldSurfaceAt(state.x + (fx * 0.85 + rx * 0.55) * probeDist, state.z + (fz * 0.85 + rz * 0.55) * probeDist);
        const aheadSurf = openWorldSurfaceAt(state.x + fx * probeDist, state.z + fz * probeDist);
        const leftH = openWorldHeightAt(state.x + (fx * 0.85 - rx * 0.55) * probeDist, state.z + (fz * 0.85 - rz * 0.55) * probeDist);
        const rightH = openWorldHeightAt(state.x + (fx * 0.85 + rx * 0.55) * probeDist, state.z + (fz * 0.85 + rz * 0.55) * probeDist);
        const preferLeft = (rightSurf.inWater ? 1 : 0) - (leftSurf.inWater ? 1 : 0);
        if (aheadSurf.inWater) {
          steerTarget = preferLeft !== 0 ? preferLeft * 0.72 : leftH >= rightH ? 0.65 : -0.65;
        } else {
          steerTarget = Math.max(-0.45, Math.min(0.45, (leftH - rightH) * 0.035));
        }
      }
      const desiredSpeed = Math.max(10.0, Math.min(tuning.maxSpeedMs, state.cruiseSpeed * 0.85));
      if (!pureZen && input.throttle) throttleAmt = 1;
      else if (!pureZen && input.brake) brakeAmt = 1;
      else {
        const speedErr = desiredSpeed - fwdSpeed;
        if (speedErr > 0.3) throttleAmt = Math.min(1, speedErr * 0.3);
        else if (speedErr < -1.2) brakeAmt = Math.min(0.45, -speedErr * 0.16);
      }
    } else {
      // Speed-scaled pure-pursuit lookahead + curvature feedforward (zero oscillation on tight bends)
      const lookDist = 11.5 + Math.min(Math.abs(fwdSpeed) * 0.62, 18.0);
      const targetS = Math.max(0, -state.z + lookDist);
      const targetRoad = sampleRoadAt(targetS);
      const nearRoad = sampleRoadAt(Math.max(0, -state.z + 4.0));
      const laneOffset = 1.65;
      const tx = targetRoad.x + targetRoad.rx * laneOffset;
      const tz = targetRoad.z + targetRoad.rz * laneOffset;

      if (!userSteering) {
        const desiredHeading = Math.atan2(-(tx - state.x), -(tz - state.z));
        const err = wrapAngle(desiredHeading - state.heading);
        const feedforward = -nearRoad.curvature * 14.0;
        steerTarget = Math.max(-1, Math.min(1, err * 2.15 + feedforward));
      }

      const curveSlow = Math.min(Math.abs(targetRoad.curvature) * 190, 6.0);
      const desiredSpeed = Math.max(10.0, Math.min(tuning.maxSpeedMs, state.cruiseSpeed) - curveSlow);
      if (!pureZen && input.throttle) {
        throttleAmt = 1;
      } else if (!pureZen && input.brake) {
        brakeAmt = 1;
      } else {
        const speedErr = desiredSpeed - fwdSpeed;
        if (speedErr > 0.3) throttleAmt = Math.min(1, speedErr * 0.28);
        else if (speedErr < -1.2) brakeAmt = Math.min(0.45, -speedErr * 0.16);
      }
    }
  }

  // Smooth steering damping with counter-steer assist feel
  const maxSteerAngle = 0.44;
  const steerLerp = 1 - Math.exp(-(userSteering ? 6.8 : 5.4) * safeDt);
  state.steerAngle += (steerTarget * maxSteerAngle - state.steerAngle) * steerLerp;

  // Determine exact driving surface under vehicle
  const surfBefore = querySurface(state.x, state.z, state.y);
  state.onRoad = surfBefore.onRoad;
  state.onBridge = surfBefore.onBridge;
  state.onShoulder = surfBefore.onShoulder;
  state.inWater = surfBefore.inWater;
  state.surface = surfBefore.inWater
    ? 'water'
    : surfBefore.onBridge
      ? 'bridge'
      : surfBefore.onRoad
        ? isWet
          ? 'wet'
          : 'dry'
        : surfBefore.onShoulder
          ? 'gravel'
          : 'grass';

  const surfSpec = SURFACE_PHYSICS[state.surface];
  const aeroDrag = 0.0085 * fwdSpeed * Math.abs(fwdSpeed);

  let longAccel = -fwdSpeed * surfSpec.drag - aeroDrag;
  longAccel -= Math.sin(state.groundPitch) * 6.8;

  if (throttleAmt > 0) {
    const topFactor = Math.max(0.06, 1 - Math.max(0, fwdSpeed) / tuning.maxSpeedMs);
    longAccel += tuning.engineAccel * throttleAmt * (0.45 + 0.55 * topFactor);
  }

  state.braking = brakeAmt > 0 && fwdSpeed > 0.6;
  if (brakeAmt > 0) {
    if (fwdSpeed > 0.6) {
      longAccel -= tuning.brakeDecel * surfSpec.grip * brakeAmt;
    } else {
      longAccel -= tuning.engineAccel * 0.55 * brakeAmt;
    }
  }

  const drifting = allowHandbrake && input.handbrake && Math.abs(fwdSpeed) > 4.2;
  state.drifting = drifting;
  if (drifting) {
    longAccel -= Math.sign(fwdSpeed) * 3.4;
  }

  fwdSpeed += longAccel * safeDt;
  fwdSpeed = Math.max(REVERSE_MAX, Math.min(tuning.maxSpeedMs, fwdSpeed));

  // Simulated 5-speed RPM ratio for convincing engine synthesis
  const absSpd = Math.abs(fwdSpeed);
  const gearSpan = tuning.maxSpeedMs / 5;
  const gearFrac = (absSpd % gearSpan) / gearSpan;
  const targetRpm = absSpd < 0.5 ? 0.12 : Math.min(1, 0.28 + gearFrac * 0.55 + (absSpd / tuning.maxSpeedMs) * 0.24);
  state.rpmRatio += (targetRpm - state.rpmRatio) * (1 - Math.exp(-6.5 * safeDt));
  state.engineLoad = throttleAmt;

  // Steering yaw rate responds smoothly to surface grip & load transfer
  const speedRatio = Math.min(absSpd / 9.0, 1.0);
  const reverseSign = fwdSpeed >= -0.05 ? 1 : -1;
  const driftTurnBoost = drifting ? tuning.driftBoost : 1.0;
  const highSpeedCalm = 1 - Math.min(absSpd / 54, 0.36);
  const targetYawRate =
    state.steerAngle * 2.15 * speedRatio * reverseSign * driftTurnBoost * highSpeedCalm * (0.78 + 0.22 * surfSpec.grip);
  const yawDamp = 1 - Math.exp(-(drifting ? 4.6 : 7.8) * safeDt);
  state.angularVel += (targetYawRate - state.angularVel) * yawDamp;

  state.heading = wrapAngle(state.heading + state.angularVel * safeDt);

  // Project momentum onto new heading basis so drift slip flows naturally
  const newFx = -Math.sin(state.heading);
  const newFz = -Math.cos(state.heading);
  const newRx = Math.cos(state.heading);
  const newRz = -Math.sin(state.heading);

  const worldVx = fx * fwdSpeed + rx * latSpeed;
  const worldVz = fz * fwdSpeed + rz * latSpeed;
  fx = newFx;
  fz = newFz;
  rx = newRx;
  rz = newRz;
  fwdSpeed = worldVx * fx + worldVz * fz;
  latSpeed = worldVx * rx + worldVz * rz;

  // Pacejka/brush lateral tire force opposing sideways slip
  const peakMu = surfSpec.grip * tuning.gripScale * (drifting ? 0.22 : 1.0);
  const slipAngle = Math.atan2(Math.abs(latSpeed), Math.max(3.5, Math.abs(fwdSpeed)));
  const tireForce = brushLateralGrip(slipAngle, peakMu);
  const latDecel = tireForce * 18.5;
  if (Math.abs(latSpeed) > 0.001) {
    const sign = Math.sign(latSpeed);
    const mag = Math.max(0, Math.abs(latSpeed) - latDecel * safeDt);
    // Gentle residual damping for crisp settling at low speeds
    latSpeed = sign * mag * Math.exp(-(drifting ? 0.9 : 3.2) * safeDt);
  }
  state.slip = Math.abs(latSpeed);

  state.vx = fx * fwdSpeed + rx * latSpeed;
  state.vz = fz * fwdSpeed + rz * latSpeed;
  state.speed = fwdSpeed;

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * safeDt;
  state.z += state.vz * safeDt;

  if (!isOpen) {
    // Prevent reversing off the world start in road mode
    if (state.z > 18) {
      state.z = 18;
      if (state.vz > 0) state.vz = 0;
    }

    // Soft steering boundary corridor instead of jarring teleport
    const sNow = Math.max(0, -state.z);
    const roadCx = roadCenterX(sNow);
    const offDist = state.x - roadCx;
    if (Math.abs(offDist) > MAX_OFFROAD_DIST - 14) {
      const pushDir = -Math.sign(offDist);
      const pushRatio = Math.min(1, (Math.abs(offDist) - (MAX_OFFROAD_DIST - 14)) / 14);
      state.vx += pushDir * pushRatio * 14.0 * safeDt;
      if (Math.abs(offDist) > MAX_OFFROAD_DIST) {
        state.x = roadCx + Math.sign(offDist) * MAX_OFFROAD_DIST;
        if (state.vx * Math.sign(offDist) > 0) state.vx *= -0.15;
      }
    }
  }

  const surf = querySurface(state.x, state.z, state.y);

  // Forgiving bridge guardrail bounce (only when car is actually up at bridge deck height!)
  if (!isOpen && 'road' in surf) {
    const roadSurf = surf as ReturnType<typeof driveSurfaceAt>;
    if (
      roadSurf.road.isBridge &&
      !roadSurf.inWater &&
      Math.abs(state.y - roadSurf.road.y) < 2.2 &&
      Math.abs(roadSurf.lateralOffset) > ROAD_HALF_WIDTH + 0.15
    ) {
      const clampedLat = Math.sign(roadSurf.lateralOffset) * (ROAD_HALF_WIDTH + 0.15);
      state.x = roadSurf.road.x + roadSurf.road.rx * clampedLat;
      state.z = roadSurf.road.z + roadSurf.road.rz * clampedLat;
      const vn = state.vx * roadSurf.road.rx + state.vz * roadSurf.road.rz;
      state.vx -= roadSurf.road.rx * vn * 1.15;
      state.vz -= roadSurf.road.rz * vn * 1.15;
      state.suspImpulse = Math.max(state.suspImpulse, 0.25);
    }
  }

  state.distance += Math.hypot(state.x - prevX, state.z - prevZ);
  state.wheelSpin += (fwdSpeed / 0.36) * safeDt;

  // Vertical terrain contact + soft crest airtime (clamped so discontinuities can NEVER launch the car)
  const nextHeight = surf.height;
  const wasGrounded = state.grounded;
  if (state.grounded) {
    const heightDelta = nextHeight - state.y;
    const expectedFollowY = state.y + state.vy * safeDt;
    if (expectedFollowY > nextHeight + 0.28 && state.vy > 1.2 && !surf.inWater) {
      state.vy = Math.min(state.vy, 4.8);
      state.grounded = false;
    } else if (heightDelta > 0.65) {
      // Smoothly climb steep banks/steps instead of snapping & computing giant upward vy
      state.y += Math.min(heightDelta, 10.0 * safeDt);
      state.vy = 2.0;
    } else {
      const prevVy = state.vy;
      const clampedVy = Math.max(-10.0, Math.min(6.0, heightDelta / safeDt));
      state.vy = clampedVy;
      const dv = clampedVy - prevVy;
      if (Math.abs(dv) > 2.4) {
        state.suspVel -= Math.max(-6, Math.min(6, dv)) * 0.12;
        state.suspImpulse = Math.max(state.suspImpulse, Math.min(1, Math.abs(dv) * 0.08));
      }
      state.y = nextHeight;
    }
  }

  if (!state.grounded) {
    state.vy = Math.max(-32.0, Math.min(8.0, state.vy - GRAVITY * safeDt));
    state.y += state.vy * safeDt;
    if (state.y <= nextHeight) {
      const impact = Math.max(0, -state.vy);
      state.y = nextHeight;
      state.vy = 0;
      state.grounded = true;
      if (!wasGrounded) {
        state.suspVel -= Math.min(impact * 0.45, 2.4);
        state.suspImpulse = Math.max(state.suspImpulse, Math.min(1, impact * 0.2));
      }
    }
  }

  // Absolute altitude safety rail so no terrain seam can ever fling the car into the sky
  if (state.y > nextHeight + 9.5) {
    state.y = nextHeight + 9.5;
    if (state.vy > 0) state.vy = 0;
  }

  // Body vertical spring-damper suspension (also reacts to suspImpulse squash)
  const suspAccel = -tuning.suspSpring * state.suspOffset - tuning.suspDamp * state.suspVel;
  state.suspVel += suspAccel * safeDt;
  state.suspOffset += state.suspVel * safeDt;
  state.suspOffset = Math.max(-0.24, Math.min(0.24, state.suspOffset));

  // Independent 4-wheel terrain contact compression (FL, FR, RL, RR)
  const wheelCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.86, 1.32], // FL
    [0.86, 1.32], // FR
    [-0.86, -1.32], // RL
    [0.86, -1.32], // RR
  ];
  for (let i = 0; i < 4; i++) {
    const [wxOff, wfOff] = wheelCoords[i];
    const wx = state.x + rx * wxOff + fx * wfOff;
    const wz = state.z + rz * wxOff + fz * wfOff;
    const wh = querySurface(wx, wz, state.y).height;
    const rel = wh - state.y;
    const targetComp = Math.max(-0.18, Math.min(0.2, rel + state.suspOffset * 0.5));
    state.wheelCompress[i] += (targetComp - state.wheelCompress[i]) * (1 - Math.exp(-18 * safeDt));
    state.wheelGrounded[i] = state.grounded && rel > -0.25;
  }

  // Longitudinal & lateral load transfer driving pitch (squat/dive) & cornering roll
  state.longLoad = Math.max(-1, Math.min(1, longAccel / 14.0));
  state.latLoad = Math.max(-1, Math.min(1, (state.angularVel * fwdSpeed) / 16.0));

  const aheadSurf = querySurface(state.x + fx * 1.45, state.z + fz * 1.45, state.y);
  const backSurf = querySurface(state.x - fx * 1.45, state.z - fz * 1.45, state.y);
  const leftSurf = querySurface(state.x - rx * 0.85, state.z - rz * 0.85, state.y);
  const rightSurf = querySurface(state.x + rx * 0.85, state.z + rz * 0.85, state.y);

  state.groundPitch = Math.atan2(aheadSurf.height - backSurf.height, 2.9);
  state.groundRoll = Math.atan2(leftSurf.height - rightSurf.height, 1.7);

  const accelPitchTarget = state.groundPitch + state.longLoad * 0.048;
  const cornerRollTarget = state.groundRoll + state.latLoad * 0.085;

  const pitchAccel = -42.0 * (state.pitch - accelPitchTarget) - 7.5 * state.pitchVel;
  state.pitchVel += pitchAccel * safeDt;
  state.pitch += state.pitchVel * safeDt;

  const rollAccel = -38.0 * (state.roll - cornerRollTarget) - 7.2 * state.rollVel;
  state.rollVel += rollAccel * safeDt;
  state.roll += state.rollVel * safeDt;

  state.onRoad = surf.onRoad;
  state.onBridge = surf.onBridge;
  state.onShoulder = surf.onShoulder;
  state.inWater = surf.inWater;
}

/** Gentle soft deflection against nearby roadside trees/boulders (zero punishing crash). */
export function resolveSoftObstacles(
  state: CarState,
  obstacles: ReadonlyArray<{ x: number; z: number; radius: number }>,
): boolean {
  let hit = false;
  const carRad = 1.25;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const dx = state.x - o.x;
    const dz = state.z - o.z;
    const minD = carRad + o.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minD * minD && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const push = minD - dist;
      state.x += nx * push;
      state.z += nz * push;
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        state.vx -= nx * vn * 1.25;
        state.vz -= nz * vn * 1.25;
        state.vx *= 0.86;
        state.vz *= 0.86;
        state.suspImpulse = Math.max(state.suspImpulse, Math.min(0.8, -vn * 0.08));
        hit = true;
      }
    }
  }
  return hit;
}
