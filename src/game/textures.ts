import * as THREE from 'three';

export interface RoadTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface RockTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

// Fast deterministic value noise on [0, 1] with periodic tiling for seamless textures
function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2Periodic(ix, iy, freq, seed);
  const b = hash2Periodic(ix + 1, iy, freq, seed);
  const c = hash2Periodic(ix, iy + 1, freq, seed);
  const d = hash2Periodic(ix + 1, iy + 1, freq, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function periodicFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicNoise(u, v, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

/** Converts a grayscale height array [0..1] into a crisp tangent-space RGB normal map texture. */
function heightfieldToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number): number => {
    const cx = wrapS === THREE.RepeatWrapping ? ((x % size) + size) % size : Math.max(0, Math.min(size - 1, x));
    const cy = wrapT === THREE.RepeatWrapping ? ((y % size) + size) % size : Math.max(0, Math.min(size - 1, y));
    return heights[cy * size + cx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sobel gradient derivation for smooth micro-bevels and crack edges
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Generates weathered two-lane country asphalt textures:
 * 1) Albedo with layered seamless macro blotches + fine grain + painted lines
 * 2) Tangent-space normal map with cracks, fissures, and aggregate pits
 * 3) Calibrated roughness mask (dry ~0.85, worn wheel tracks slightly smoother, crevices matte)
 */
export function createRoadTextures(maxAnisotropy: number): RoadTextures {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const cData = img.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const rData = rImg.data;

  const heightBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Layered seamless noise (soft macro patches + fine asphalt grit, zero cobblestone blobs)
      const macro = periodicFbm(u, v, 3, 3, 101);
      const mid = periodicFbm(u, v, 12, 2, 211);
      const fine = periodicNoise(u, v, 96, 307);
      const micro = periodicNoise(u, v, 160, 419);

      // Subtle, crisp hairline weathering cracks (sparse, thin, never looping bubbles)
      const warp = periodicFbm(u, v, 5, 2, 409) * 0.08;
      const crackRaw = Math.abs(periodicFbm(u * 0.7 + warp, v * 1.15 - warp * 0.5, 6, 2, 503) - 0.5);
      const crackRegion = periodicFbm(u, v, 3, 2, 617);
      const crack =
        crackRegion > 0.52 && crackRaw < 0.0045 ? (1.0 - crackRaw / 0.0045) * 0.75 : 0.0;

      // Subtle worn wheel-track bands in both lanes
      const trackL = Math.exp(-Math.pow((u - 0.28) / 0.095, 2));
      const trackR = Math.exp(-Math.pow((u - 0.72) / 0.095, 2));
      const trackMask = Math.min(1, trackL + trackR);

      // Rich warm weathered asphalt albedo
      let lum = 60 + (macro - 0.5) * 16 + (mid - 0.5) * 7 + (fine - 0.5) * 11 + (micro - 0.5) * 7;
      lum -= trackMask * 7;
      lum -= crack * 18;

      // Soft dusty gravel edges blending toward road shoulders
      const edgeL = Math.max(0, 1 - u / 0.08);
      const edgeR = Math.max(0, 1 - (1 - u) / 0.08);
      const edgeDust = Math.min(1, (edgeL * edgeL + edgeR * edgeR) * 0.9);

      const r = lum * (1 - edgeDust) + (132 + (macro - 0.5) * 14) * edgeDust;
      const g = (lum + 1.5) * (1 - edgeDust) + (120 + (macro - 0.5) * 12) * edgeDust;
      const b = (lum + 3.5) * (1 - edgeDust) + (98 + (macro - 0.5) * 10) * edgeDust;

      const idx = (y * size + x) * 4;
      cData[idx] = Math.max(0, Math.min(255, Math.round(r)));
      cData[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      cData[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      cData[idx + 3] = 255;

      // Refined micro-aggregate heightfield + crisp hairline fissures
      heightBuf[y * size + x] = Math.max(
        0,
        Math.min(1, 0.55 + (mid - 0.5) * 0.08 + (fine - 0.5) * 0.16 + (micro - 0.5) * 0.1 - crack * 0.34),
      );

      // Calibrated roughness mask: dry asphalt ~0.85, worn wheel tracks ~0.72, cracks ~0.95
      let roughVal = 0.85 + (macro - 0.5) * 0.07 + (fine - 0.5) * 0.05 - trackMask * 0.13 + crack * 0.1;
      roughVal = Math.max(0.64, Math.min(0.98, roughVal));
      const rb = Math.round(roughVal * 255);
      rData[idx] = rb;
      rData[idx + 1] = rb;
      rData[idx + 2] = rb;
      rData[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Crisp faded ivory edge lines
  ctx.fillStyle = 'rgba(235, 227, 206, 0.88)';
  ctx.fillRect(size * 0.072, 0, 8, size);
  ctx.fillRect(size * 0.928 - 8, 0, 8, size);

  // Warm amber dashed center line
  ctx.fillStyle = 'rgba(232, 189, 108, 0.92)';
  ctx.fillRect(size * 0.5 - 5, size * 0.08, 10, size * 0.34);
  ctx.fillRect(size * 0.5 - 5, size * 0.58, 10, size * 0.34);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);

  const normalMap = heightfieldToNormalTexture(
    heightBuf,
    size,
    1.15,
    THREE.ClampToEdgeWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );

  return { map, normalMap, roughnessMap };
}

/** Procedural craggy rock albedo + normal map so boulders & bridge piers catch low sun cracks. */
export function createRockTextures(maxAnisotropy: number): RockTextures {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const hBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = periodicFbm(u, v, 4, 3, 701);
      const strata = 0.5 + 0.5 * Math.sin(v * Math.PI * 10 + macro * 5.0);
      const fine = periodicNoise(u, v, 32, 811);
      const fissure = Math.abs(periodicFbm(u * 1.0, v * 1.0, 6, 2, 919) - 0.5);
      const crack = fissure < 0.03 ? 1.0 - fissure / 0.03 : 0.0;

      const h = Math.max(0, Math.min(1, macro * 0.55 + strata * 0.25 + fine * 0.2 - crack * 0.42));
      hBuf[y * size + x] = h;

      const base = 112 + (macro - 0.5) * 48 + (strata - 0.5) * 18 + (fine - 0.5) * 16 - crack * 38;
      const idx = (y * size + x) * 4;
      d[idx] = Math.max(0, Math.min(255, Math.round(base * 1.04)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(base * 1.0)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(base * 0.93)));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const normalMap = heightfieldToNormalTexture(
    hBuf,
    size,
    4.8,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy,
  );

  return { map, normalMap };
}

/** Soft radial contact shadow disc texture used under the car. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(10, 14, 12, 0.85)');
  grad.addColorStop(0.55, 'rgba(10, 14, 12, 0.44)');
  grad.addColorStop(1, 'rgba(10, 14, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft painterly puff sprite texture for volumetric-style drifting clouds. */
export function createCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    [0.5, 0.56, 0.34, 0.9],
    [0.32, 0.58, 0.25, 0.78],
    [0.68, 0.58, 0.24, 0.78],
    [0.43, 0.44, 0.24, 0.8],
    [0.58, 0.46, 0.22, 0.75],
  ];
  for (const [px, py, r, a] of puffs) {
    const cx = px * size;
    const cy = py * size;
    const rad = r * size;
    const g = ctx.createRadialGradient(cx, cy - rad * 0.16, rad * 0.12, cx, cy, rad);
    g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.65, `rgba(244, 240, 238, ${a * 0.55})`);
    g.addColorStop(1, 'rgba(235, 230, 230, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Subtle painterly bump grain for rolling hills. */
export function createTerrainBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = periodicFbm(x / size, y / size, 6, 3, 613);
      const v = Math.round(90 + n * 78);
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

/** Soft bridge timber plank texture for lakeside bridges with layered wood grain noise. */
export function createBridgeWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(512, 256);
  const d = img.data;

  const planks = 16;
  const ph = 256 / planks;
  for (let y = 0; y < 256; y++) {
    const pIdx = Math.floor(y / ph);
    const localY = y % ph;
    const isGap = localY < 1.5;
    for (let x = 0; x < 512; x++) {
      const grain = periodicFbm(x / 512, (y + pIdx * 13) / 256, 8, 3, 443 + pIdx);
      const shade = isGap ? 48 : 98 + grain * 42;
      const idx = (y * 512 + x) * 4;
      d[idx] = Math.round(shade * 1.12);
      d[idx + 1] = Math.round(shade * 0.9);
      d[idx + 2] = Math.round(shade * 0.68);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  ctx.fillStyle = 'rgba(232, 224, 200, 0.36)';
  ctx.fillRect(34, 0, 7, 256);
  ctx.fillRect(512 - 41, 0, 7, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/** Soft circular radial glow sprite for floating pollen motes, stars, and flame bloom cores. */
export function createSoftDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 252, 240, 1)');
  grad.addColorStop(0.4, 'rgba(255, 248, 224, 0.55)');
  grad.addColorStop(1, 'rgba(255, 248, 224, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
