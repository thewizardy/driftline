/**
 * Deterministic 2D gradient noise with quintic smoothing and multi-octave fBM.
 * Shared across road elevation, terrain heightfields, scenery scatter, and tests.
 */

const PERM_SEED = 13379;

function buildPermutation(seed: number): Uint8Array {
  const p = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;

  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }

  for (let i = 0; i < 512; i++) {
    p[i] = base[i & 255];
  }
  return p;
}

const PERM = buildPermutation(PERM_SEED);

const GRADS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.70710678, 0.70710678],
  [-0.70710678, 0.70710678],
  [0.70710678, -0.70710678],
  [-0.70710678, -0.70710678],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function gradDot(hash: number, x: number, y: number): number {
  const g = GRADS[hash & 7];
  return g[0] * x + g[1] * y;
}

/** Smooth 2D Perlin noise roughly in [-1, 1]. */
export function noise2D(x: number, y: number): number {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);

  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[xi] + yi];
  const ab = PERM[PERM[xi] + yi + 1];
  const ba = PERM[PERM[xi + 1] + yi];
  const bb = PERM[PERM[xi + 1] + yi + 1];

  const x1 = lerp(gradDot(aa, xf, yf), gradDot(ba, xf - 1, yf), u);
  const x2 = lerp(gradDot(ab, xf, yf - 1), gradDot(bb, xf - 1, yf - 1), u);
  return lerp(x1, x2, v);
}

/** Deterministic hash in [0, 1) from integer grid coordinates. */
export function hash2(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Deterministic hash in [0, 1) from single integer. */
export function hash1(i: number): number {
  let h = Math.imul(i | 0, 747796405) + 2891336453;
  h = Math.imul(((h >>> ((h >>> 28) + 4)) ^ h), 277803737);
  return ((h ^ (h >>> 22)) >>> 0) / 4294967296;
}

/** Multi-octave fractional Brownian motion in roughly [-1, 1]. */
export function fbm2D(
  x: number,
  y: number,
  octaves = 4,
  lacunarity = 2.02,
  gain = 0.48,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, y * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Smooth hermite clamp transition in [0, 1]. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
