import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm2D, hash1, hash2, smoothstep } from './noise';
import {
  CHUNK_LENGTH,
  FIRST_LAKE_CENTER,
  LAKE_HALF_LEN,
  LAKE_PERIOD,
  OPEN_CHUNK_SIZE,
  OPEN_WORLD_WATER_LEVEL,
  ObstaclePoint,
  ROAD_HALF_WIDTH,
  TERRAIN_HALF_SPAN,
  driveSurfaceAt,
  getBiomeBlendAt,
  getLakeZoneAt,
  isSafeForOpenScenery,
  isSafeForScenery,
  openWorldBiomeBlendAt,
  openWorldHeightAt,
  roadCenterX,
  sampleRoadAt,
  terrainHeightAt,
} from './worldMath';
import { GameMode, MoodConfig, SeasonId, WeatherConfig } from './types';
import { BIOME_PRESETS, SEASON_PRESETS } from './presets';
import { GLSL_NOISE_LIB, applyNoiseAndHeightFog } from './noiseShader';
import { SharedFogUniforms } from './atmosphere';
import { RockTextures, RoadTextures } from './textures';

const CHUNKS_BEHIND = 3;
const MAX_CHUNKS_AHEAD = 16;
const POOL_SIZE = CHUNKS_BEHIND + MAX_CHUNKS_AHEAD + 1;

const SEG_S = 14;
const SEG_X = 36;
const ROAD_SEG_S = 18;

const MAX_PINES_PER_CHUNK = 28;
const MAX_CYPRESS_PER_CHUNK = 18;
const MAX_FLOWERS_PER_CHUNK = 24;
const MAX_ROCKS_PER_CHUNK = 10;
const MAX_POSTS_PER_CHUNK = 20;
const MAX_RAILS_PER_CHUNK = 20;
const MAX_WALLS_PER_CHUNK = 6;

const TOTAL_PINES = POOL_SIZE * MAX_PINES_PER_CHUNK;
const TOTAL_CYPRESS = POOL_SIZE * MAX_CYPRESS_PER_CHUNK;
const TOTAL_FLOWERS = POOL_SIZE * MAX_FLOWERS_PER_CHUNK;
const TOTAL_ROCKS = POOL_SIZE * MAX_ROCKS_PER_CHUNK;
const TOTAL_POSTS = POOL_SIZE * MAX_POSTS_PER_CHUNK;
const TOTAL_RAILS = POOL_SIZE * MAX_RAILS_PER_CHUNK;
const TOTAL_WALLS = POOL_SIZE * MAX_WALLS_PER_CHUNK;

const BIRD_COUNT = 10;
const LAKE_WATER_POOL = 4;

const OPEN_GRID_RADIUS = 3;
const OPEN_GRID_DIM = OPEN_GRID_RADIUS * 2 + 1; // 7x7 = 49 chunks (532m x 532m)
const OPEN_POOL_SIZE = OPEN_GRID_DIM * OPEN_GRID_DIM;
const OPEN_SEG = 10;
const OPEN_PINES_PER_CHUNK = 14;
const OPEN_CYPRESS_PER_CHUNK = 8;
const OPEN_FLOWERS_PER_CHUNK = 10;
const OPEN_ROCKS_PER_CHUNK = 6;
const OPEN_TOTAL_PINES = OPEN_POOL_SIZE * OPEN_PINES_PER_CHUNK;
const OPEN_TOTAL_CYPRESS = OPEN_POOL_SIZE * OPEN_CYPRESS_PER_CHUNK;
const OPEN_TOTAL_FLOWERS = OPEN_POOL_SIZE * OPEN_FLOWERS_PER_CHUNK;
const OPEN_TOTAL_ROCKS = OPEN_POOL_SIZE * OPEN_ROCKS_PER_CHUNK;

interface ChunkSlot {
  chunkIndex: number;
  terrainGeo: THREE.BufferGeometry;
  terrainMesh: THREE.Mesh;
  roadGeo: THREE.BufferGeometry;
  roadMesh: THREE.Mesh;
  bridgeDeckGeo: THREE.BufferGeometry;
  bridgeDeckMesh: THREE.Mesh;
  bridgeParapetGroup: THREE.Group;
  propGroup: THREE.Group;
  turbineBlades: THREE.Object3D[];
  pineRange: [number, number];
  cypressRange: [number, number];
  flowerRange: [number, number];
  rockRange: [number, number];
  postRange: [number, number];
  railRange: [number, number];
  wallRange: [number, number];
  obstacles: ObstaclePoint[];
}

interface OpenChunkSlot {
  cx: number;
  cz: number;
  key: string;
  terrainGeo: THREE.BufferGeometry;
  terrainMesh: THREE.Mesh;
  propGroup: THREE.Group;
  turbineBlades: THREE.Object3D[];
  pineRange: [number, number];
  cypressRange: [number, number];
  flowerRange: [number, number];
  rockRange: [number, number];
  obstacles: ObstaclePoint[];
}

interface BirdAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  angle: number;
  radius: number;
  heightOffset: number;
  speed: number;
  flapPhase: number;
}

function colorizeGeometry(geo: THREE.BufferGeometry, hex: number, bottomDarken = 0.78): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.computeVertexNormals();
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  const span = Math.max(0.01, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - bb.min.y) / span;
    const f = bottomDarken + (1 - bottomDarken) * t;
    colors[i * 3] = c.r * f;
    colors[i * 3 + 1] = c.g * f;
    colors[i * 3 + 2] = c.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildPineGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6);
  trunk.translate(0, 1.0, 0);
  parts.push(colorizeGeometry(trunk, 0x6b4f3a, 0.65));

  const tier1 = new THREE.ConeGeometry(2.3, 3.2, 7);
  tier1.translate(0, 3.1, 0);
  parts.push(colorizeGeometry(tier1, 0x3b5c42, 0.68));

  const tier2 = new THREE.ConeGeometry(1.75, 2.9, 7);
  tier2.rotateY(0.42);
  tier2.translate(0, 4.9, 0);
  parts.push(colorizeGeometry(tier2, 0x456b49, 0.72));

  const tier3 = new THREE.ConeGeometry(1.1, 2.3, 7);
  tier3.rotateY(0.85);
  tier3.translate(0, 6.45, 0);
  parts.push(colorizeGeometry(tier3, 0x527a52, 0.76));

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  trunk.dispose();
  tier1.dispose();
  tier2.dispose();
  tier3.dispose();
  return merged;
}

function buildCypressGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.14, 0.22, 1.8, 6);
  trunk.translate(0, 0.8, 0);
  parts.push(colorizeGeometry(trunk, 0x5f4634, 0.65));

  const base = new THREE.CylinderGeometry(0.95, 0.55, 2.8, 7);
  base.translate(0, 2.8, 0);
  parts.push(colorizeGeometry(base, 0x344d38, 0.7));

  const mid = new THREE.CylinderGeometry(0.82, 0.95, 3.4, 7);
  mid.rotateY(0.35);
  mid.translate(0, 5.7, 0);
  parts.push(colorizeGeometry(mid, 0x3d5c3e, 0.78));

  const tip = new THREE.ConeGeometry(0.82, 3.1, 7);
  tip.rotateY(0.7);
  tip.translate(0, 8.95, 0);
  parts.push(colorizeGeometry(tip, 0x4c6f48, 0.8));

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  trunk.dispose();
  base.dispose();
  mid.dispose();
  tip.dispose();
  return merged;
}

function buildFlowerClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets: Array<[number, number, number]> = [
    [0, 0.26, 0],
    [0.34, 0.2, 0.22],
    [-0.3, 0.22, -0.18],
  ];
  for (const [ox, oy, oz] of offsets) {
    const stem = new THREE.CylinderGeometry(0.03, 0.04, oy, 4);
    stem.translate(ox, oy * 0.5, oz);
    parts.push(colorizeGeometry(stem, 0x4e703a, 0.7));
    const bloom = new THREE.DodecahedronGeometry(0.22, 0);
    bloom.scale(1.1, 0.65, 1.1);
    bloom.translate(ox, oy + 0.08, oz);
    parts.push(colorizeGeometry(bloom, 0xf2d96d, 0.85));
    stem.dispose();
    bloom.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildRockGeometry(): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(1.0, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bump = 0.82 + 0.34 * hash1(Math.round((x * 13 + y * 29 + z * 47) * 10));
    pos.setXYZ(i, x * bump * 1.15, Math.max(-0.25, y * bump * 0.72), z * bump);
  }
  g.computeVertexNormals();
  return g;
}

function buildMountainRing(
  radius: number,
  heightBase: number,
  heightVar: number,
  seedOffset: number,
  color: number,
): THREE.Mesh {
  const segs = 96;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const nx = Math.cos(a) * 2.4 + seedOffset;
    const nz = Math.sin(a) * 2.4 - seedOffset * 0.7;
    const ridge = Math.pow(Math.max(0, 0.55 + 0.45 * fbm2D(nx, nz, 4)), 1.35);
    const peak = heightBase + ridge * heightVar;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    positions.push(x, -90, z);
    positions.push(x, peak, z);
  }
  for (let i = 0; i < segs; i++) {
    const b0 = i * 2;
    const t0 = i * 2 + 1;
    const b1 = (i + 1) * 2;
    const t1 = (i + 1) * 2 + 1;
    indices.push(b0, t0, b1);
    indices.push(t0, t1, b1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    fog: true,
    transparent: true,
    opacity: 0.92,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Pooled endless world generator featuring:
 * - Seamless heightfield terrain with multi-biome & seasonal color tinting
 * - Winding two-lane asphalt road with normal map, calibrated roughness mask & planar reflection
 * - Timber lakeside bridges with stone piers & continuous wooden guardrails
 * - Storybook roadside props (red barns, slow-turning wind turbines, low rustic stone walls)
 * - Wind-swayed pines, cypresses, wildflowers & boulders with exact obstacle collision lookup
 * - Soaring bird flock & peaceful non-colliding oncoming ghost car
 */
export class WorldChunkManager {
  private readonly roadWorldGroup = new THREE.Group();
  private readonly openWorldGroup = new THREE.Group();

  private readonly slots: ChunkSlot[] = [];
  private readonly lakeWaterMeshes: THREE.Mesh[] = [];
  private readonly openSlots: OpenChunkSlot[] = [];
  private readonly openWaterMesh: THREE.Mesh;

  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly roadMat: THREE.MeshStandardMaterial;
  private readonly bridgeDeckMat: THREE.MeshStandardMaterial;
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly barnWallMat: THREE.MeshStandardMaterial;
  private readonly barnRoofMat: THREE.MeshStandardMaterial;
  private readonly turbineMat: THREE.MeshStandardMaterial;

  private readonly pineMesh: THREE.InstancedMesh;
  private readonly cypressMesh: THREE.InstancedMesh;
  private readonly flowerMesh: THREE.InstancedMesh;
  private readonly rockMesh: THREE.InstancedMesh;
  private readonly postMesh: THREE.InstancedMesh;
  private readonly railMesh: THREE.InstancedMesh;
  private readonly wallMesh: THREE.InstancedMesh;

  private readonly openPineMesh: THREE.InstancedMesh;
  private readonly openCypressMesh: THREE.InstancedMesh;
  private readonly openFlowerMesh: THREE.InstancedMesh;
  private readonly openRockMesh: THREE.InstancedMesh;

  private readonly mountainNear: THREE.Mesh;
  private readonly mountainFar: THREE.Mesh;

  private readonly birds: BirdAgent[] = [];
  private readonly ghostCar: THREE.Group;
  private readonly ghostHeadlightMat: THREE.MeshBasicMaterial;
  private ghostS = 210;

  private mode: GameMode = 'road';
  private currentMood: MoodConfig;
  private currentSeason: SeasonId = 'summer';
  private chunksAhead = 14;
  private lastCenterChunk = -99999;
  private lastOpenCenterKey = '';
  private targetWetness = 0.08;
  private targetPuddleAmount = 0.14;
  private windStrength = 0.5;
  private readonly roadMeshes: THREE.Object3D[] = [];
  private readonly roadShaderUniforms: {
    uReflTex: { value: THREE.Texture | null };
    uReflMatrix: { value: THREE.Matrix4 };
    uHasRefl: { value: number };
    uWetness: { value: number };
    uPuddleAmount: { value: number };
  };
  private readonly windUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.5 },
  };

  private readonly _dummy = new THREE.Object3D();
  private readonly _color = new THREE.Color();
  private readonly _grass = new THREE.Color();
  private readonly _grassB = new THREE.Color();
  private readonly _meadow = new THREE.Color();
  private readonly _meadowB = new THREE.Color();
  private readonly _rock = new THREE.Color();
  private readonly _rockB = new THREE.Color();
  private readonly _shore = new THREE.Color(0xcab692);
  private readonly _shoulder = new THREE.Color(0x9b8d6f);
  private readonly _snow = new THREE.Color(0xdfe6ec);
  private readonly _hiddenMat = new THREE.Matrix4().makeTranslation(0, -1000, 0);

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    roadTextures: RoadTextures,
    rockTextures: RockTextures,
    bridgeWoodTex: THREE.CanvasTexture,
    terrainBumpTex: THREE.CanvasTexture,
    sharedFogUniforms: SharedFogUniforms,
    initialMood: MoodConfig,
    initialSeason: SeasonId = 'summer',
  ) {
    this.currentMood = initialMood;
    this.currentSeason = initialSeason;
    this.openWorldGroup.visible = false;
    scene.add(this.roadWorldGroup);
    scene.add(this.openWorldGroup);

    this.roadShaderUniforms = {
      uReflTex: { value: null },
      uReflMatrix: { value: new THREE.Matrix4() },
      uHasRefl: { value: 0.0 },
      uWetness: { value: this.targetWetness },
      uPuddleAmount: { value: this.targetPuddleAmount },
    };

    const emptyRefl = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    emptyRefl.needsUpdate = true;
    this.roadShaderUniforms.uReflTex.value = emptyRefl;
    this.disposables.push(emptyRefl);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      bumpMap: terrainBumpTex,
      bumpScale: 0.06,
      flatShading: true,
      envMapIntensity: 0.22,
    });
    applyNoiseAndHeightFog(this.terrainMat, sharedFogUniforms, {
      macroScale: 0.018,
      fineScale: 0.42,
      colorBreakup: 0.16,
      roughBreakup: 0.08,
      key: 'terrain',
    });
    this.disposables.push(this.terrainMat);

    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roadTextures.map,
      normalMap: roadTextures.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: roadTextures.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.roadMat.customProgramCacheKey = () => 'drift-road-puddle-planar-hfog-v2';
    this.roadMat.onBeforeCompile = (shader) => {
      shader.uniforms.uReflTex = this.roadShaderUniforms.uReflTex;
      shader.uniforms.uReflMatrix = this.roadShaderUniforms.uReflMatrix;
      shader.uniforms.uHasRefl = this.roadShaderUniforms.uHasRefl;
      shader.uniforms.uWetness = this.roadShaderUniforms.uWetness;
      shader.uniforms.uPuddleAmount = this.roadShaderUniforms.uPuddleAmount;
      shader.uniforms.uSunDir = sharedFogUniforms.uSunDir;
      shader.uniforms.uSunTint = sharedFogUniforms.uSunTint;
      shader.uniforms.uFogHeightBase = sharedFogUniforms.uFogHeightBase;
      shader.uniforms.uFogHeightFalloff = sharedFogUniforms.uFogHeightFalloff;
      shader.uniforms.uFogHeightDensity = sharedFogUniforms.uFogHeightDensity;
      shader.uniforms.uFogColorLinear = sharedFogUniforms.uFogColorLinear;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform mat4 uReflMatrix;
          varying vec3 vDriftWorldPos;
          varying vec4 vReflCoord;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 rWp = modelMatrix * vec4(transformed, 1.0);
          vDriftWorldPos = rWp.xyz;
          vReflCoord = uReflMatrix * rWp;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          ${GLSL_NOISE_LIB}
          uniform sampler2D uReflTex;
          uniform float uHasRefl;
          uniform float uWetness;
          uniform float uPuddleAmount;
          uniform vec3 uSunDir;
          uniform vec3 uSunTint;
          uniform float uFogHeightBase;
          uniform float uFogHeightFalloff;
          uniform float uFogHeightDensity;
          uniform vec3 uFogColorLinear;
          varying vec3 vDriftWorldPos;
          varying vec4 vReflCoord;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float rdMacro = driftFbm(vDriftWorldPos.xz * 0.045);
          float rdFine = driftValueNoise(vDriftWorldPos.xz * 1.15);
          diffuseColor.rgb *= clamp(1.0 + (rdMacro - 0.5) * 0.22 + (rdFine - 0.5) * 0.1, 0.78, 1.24);
          float pNoise = driftFbm(vDriftWorldPos.xz * 0.075 + vec2(3.1, -5.7));
          float pDetail = driftValueNoise(vDriftWorldPos.xz * 0.28);
          float puddleRaw = pNoise * 0.8 + pDetail * 0.2;
          float pThresh = mix(0.84, 0.44, uPuddleAmount);
          float driftPuddle = smoothstep(pThresh, pThresh + 0.11, puddleRaw) * clamp(uWetness * 1.25, 0.0, 1.0);
          diffuseColor.rgb *= mix(1.0, 0.62, uWetness * 0.75 + driftPuddle * 0.35);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetTarget = mix(roughnessFactor, 0.20, uWetness);
          roughnessFactor = mix(wetTarget, 0.02, driftPuddle);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          vec3 rdView = normalize(cameraPosition - vDriftWorldPos);
          float rdFresnel = pow(clamp(1.0 - max(0.0, rdView.y), 0.0, 1.0), 3.6);
          float reflMask = clamp((uWetness * 0.22 + driftPuddle * 0.62) * (0.24 + 0.76 * rdFresnel), 0.0, 0.74);
          if (reflMask > 0.01) {
            vec3 reflCol = vec3(0.0);
            if (uHasRefl > 0.5 && vReflCoord.w > 0.01) {
              vec2 rUv = clamp(vReflCoord.xy / vReflCoord.w, 0.004, 0.996);
              float blurRad = (0.0012 + roughnessFactor * 0.022) * (1.0 - driftPuddle * 0.85);
              reflCol += texture2D(uReflTex, rUv).rgb * 0.28;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(blurRad, 0.0), 0.004, 0.996)).rgb * 0.14;
              reflCol += texture2D(uReflTex, clamp(rUv - vec2(blurRad, 0.0), 0.004, 0.996)).rgb * 0.14;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(0.0, blurRad), 0.004, 0.996)).rgb * 0.14;
              reflCol += texture2D(uReflTex, clamp(rUv - vec2(0.0, blurRad), 0.004, 0.996)).rgb * 0.14;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(blurRad, blurRad) * 0.7, 0.004, 0.996)).rgb * 0.04;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(-blurRad, blurRad) * 0.7, 0.004, 0.996)).rgb * 0.04;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(blurRad, -blurRad) * 0.7, 0.004, 0.996)).rgb * 0.04;
              reflCol += texture2D(uReflTex, clamp(rUv + vec2(-blurRad, -blurRad) * 0.7, 0.004, 0.996)).rgb * 0.04;
            } else {
              float sunGlint = pow(max(0.0, dot(reflect(-rdView, vec3(0.0, 1.0, 0.0)), normalize(uSunDir))), 24.0);
              reflCol = mix(uFogColorLinear * 1.15, uSunTint * 1.45, clamp(sunGlint * 1.2 + 0.18, 0.0, 1.0));
            }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, reflCol, reflMask);
          }`,
        )
        .replace(
          '#include <fog_fragment>',
          `#include <fog_fragment>
          vec3 toFrag = vDriftWorldPos - cameraPosition;
          float fragDist = length(toFrag);
          vec3 fragDir = toFrag / max(fragDist, 0.001);
          float heightAbove = max(0.0, vDriftWorldPos.y - uFogHeightBase);
          float camAbove = max(0.0, cameraPosition.y - uFogHeightBase);
          float hFactor = 0.5 * (exp(-heightAbove * uFogHeightFalloff) + exp(-camAbove * uFogHeightFalloff));
          float hFogAmt = 1.0 - exp(-fragDist * uFogHeightDensity * hFactor);
          float sunScatter = pow(max(0.0, dot(fragDir, normalize(uSunDir))), 5.0);
          vec3 scatterFogCol = mix(uFogColorLinear, uSunTint, clamp(sunScatter * 0.72, 0.0, 0.75));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, scatterFogCol, clamp(hFogAmt, 0.0, 0.88));`,
        );
    };
    this.disposables.push(this.roadMat);

    this.bridgeDeckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bridgeWoodTex,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    applyNoiseAndHeightFog(this.bridgeDeckMat, sharedFogUniforms, {
      macroScale: 0.06,
      fineScale: 0.8,
      colorBreakup: 0.14,
      roughBreakup: 0.08,
      key: 'bridge-deck',
    });
    this.disposables.push(this.bridgeDeckMat);

    this.stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockTextures.map,
      normalMap: rockTextures.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.28,
    });
    applyNoiseAndHeightFog(this.stoneMat, sharedFogUniforms, {
      macroScale: 0.08,
      fineScale: 0.9,
      colorBreakup: 0.18,
      roughBreakup: 0.08,
      key: 'stone',
    });
    this.disposables.push(this.stoneMat);

    this.woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c5e42,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    applyNoiseAndHeightFog(this.woodMat, sharedFogUniforms, {
      macroScale: 0.12,
      fineScale: 1.4,
      colorBreakup: 0.16,
      key: 'wood',
    });
    this.disposables.push(this.woodMat);

    this.barnWallMat = new THREE.MeshStandardMaterial({
      color: 0x8f3a2e,
      roughness: 0.88,
      metalness: 0.02,
    });
    applyNoiseAndHeightFog(this.barnWallMat, sharedFogUniforms, {
      macroScale: 0.09,
      fineScale: 1.0,
      colorBreakup: 0.14,
      key: 'barn-wall',
    });
    this.disposables.push(this.barnWallMat);

    this.barnRoofMat = new THREE.MeshStandardMaterial({
      color: 0x4b4642,
      roughness: 0.84,
      metalness: 0.08,
    });
    this.disposables.push(this.barnRoofMat);

    this.turbineMat = new THREE.MeshStandardMaterial({
      color: 0xe6eae8,
      roughness: 0.42,
      metalness: 0.18,
    });
    this.disposables.push(this.turbineMat);

    this.waterMat = new THREE.MeshStandardMaterial({
      color: initialMood.waterColor,
      roughness: 0.14,
      metalness: 0.36,
      transparent: true,
      opacity: 0.9,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    applyNoiseAndHeightFog(this.waterMat, sharedFogUniforms, {
      macroScale: 0.028,
      fineScale: 0.35,
      colorBreakup: 0.08,
      key: 'water',
    });
    this.disposables.push(this.waterMat);

    // Instanced wind-swayed foliage
    const addWindSway = (mat: THREE.MeshStandardMaterial, amp: number, key: string) => {
      mat.customProgramCacheKey = () => `drift-sway-${key}`;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = this.windUniforms.uTime;
        shader.uniforms.uWindAmp = this.windUniforms.uWind;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uWindTime;
            uniform float uWindAmp;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float hMask = smoothstep(0.4, 6.5, position.y);
            float phase = uWindTime * 1.45 + instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.13;
            transformed.x += sin(phase) * hMask * uWindAmp * ${amp.toFixed(3)};
            transformed.z += cos(phase * 0.7) * hMask * uWindAmp * ${(amp * 0.5).toFixed(3)};`,
          );
      };
    };

    const pineGeo = buildPineGeometry();
    const pineMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.25,
    });
    addWindSway(pineMat, 0.24, 'pine');
    this.pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, TOTAL_PINES);
    this.pineMesh.castShadow = true;
    this.pineMesh.receiveShadow = true;
    this.pineMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.pineMesh);
    this.disposables.push(pineGeo, pineMat);

    const cypressGeo = buildCypressGeometry();
    const cypressMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.25,
    });
    addWindSway(cypressMat, 0.34, 'cypress');
    this.cypressMesh = new THREE.InstancedMesh(cypressGeo, cypressMat, TOTAL_CYPRESS);
    this.cypressMesh.castShadow = true;
    this.cypressMesh.receiveShadow = true;
    this.cypressMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.cypressMesh);
    this.disposables.push(cypressGeo, cypressMat);

    const flowerGeo = buildFlowerClusterGeometry();
    const flowerMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.25,
    });
    addWindSway(flowerMat, 0.14, 'flower');
    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, TOTAL_FLOWERS);
    this.flowerMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.flowerMesh);
    this.disposables.push(flowerGeo, flowerMat);

    const rockGeo = buildRockGeometry();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockTextures.map,
      normalMap: rockTextures.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.28,
    });
    applyNoiseAndHeightFog(rockMat, sharedFogUniforms, {
      macroScale: 0.09,
      fineScale: 1.1,
      colorBreakup: 0.2,
      roughBreakup: 0.1,
      key: 'rock',
    });
    this.rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, TOTAL_ROCKS);
    this.rockMesh.castShadow = true;
    this.rockMesh.receiveShadow = true;
    this.rockMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.rockMesh);
    this.disposables.push(rockGeo, rockMat);

    const postGeo = new THREE.BoxGeometry(0.16, 0.95, 0.16);
    postGeo.translate(0, 0.44, 0);
    this.postMesh = new THREE.InstancedMesh(postGeo, this.woodMat, TOTAL_POSTS);
    this.postMesh.castShadow = true;
    this.postMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.postMesh);
    this.disposables.push(postGeo);

    const railGeo = new THREE.BoxGeometry(0.11, 0.16, 1.0);
    railGeo.translate(0, 0.72, 0);
    this.railMesh = new THREE.InstancedMesh(railGeo, this.woodMat, TOTAL_RAILS);
    this.railMesh.castShadow = true;
    this.railMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.railMesh);
    this.disposables.push(railGeo);

    // Low rustic roadside stone walls
    const wallGeo = new THREE.BoxGeometry(0.55, 0.85, 6.2);
    wallGeo.translate(0, 0.35, 0);
    this.wallMesh = new THREE.InstancedMesh(wallGeo, this.stoneMat, TOTAL_WALLS);
    this.wallMesh.castShadow = true;
    this.wallMesh.receiveShadow = true;
    this.wallMesh.frustumCulled = false;
    this.roadWorldGroup.add(this.wallMesh);
    this.disposables.push(wallGeo);

    this.initHiddenInstances(this.pineMesh, TOTAL_PINES);
    this.initHiddenInstances(this.cypressMesh, TOTAL_CYPRESS);
    this.initHiddenInstances(this.flowerMesh, TOTAL_FLOWERS);
    this.initHiddenInstances(this.rockMesh, TOTAL_ROCKS);
    this.initHiddenInstances(this.postMesh, TOTAL_POSTS);
    this.initHiddenInstances(this.railMesh, TOTAL_RAILS);
    this.initHiddenInstances(this.wallMesh, TOTAL_WALLS);

    // Open-world instanced foliage reusing the same geometries & materials
    this.openPineMesh = new THREE.InstancedMesh(pineGeo, pineMat, OPEN_TOTAL_PINES);
    this.openPineMesh.castShadow = true;
    this.openPineMesh.receiveShadow = true;
    this.openPineMesh.frustumCulled = false;
    this.openWorldGroup.add(this.openPineMesh);

    this.openCypressMesh = new THREE.InstancedMesh(cypressGeo, cypressMat, OPEN_TOTAL_CYPRESS);
    this.openCypressMesh.castShadow = true;
    this.openCypressMesh.receiveShadow = true;
    this.openCypressMesh.frustumCulled = false;
    this.openWorldGroup.add(this.openCypressMesh);

    this.openFlowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, OPEN_TOTAL_FLOWERS);
    this.openFlowerMesh.frustumCulled = false;
    this.openWorldGroup.add(this.openFlowerMesh);

    this.openRockMesh = new THREE.InstancedMesh(rockGeo, rockMat, OPEN_TOTAL_ROCKS);
    this.openRockMesh.castShadow = true;
    this.openRockMesh.receiveShadow = true;
    this.openRockMesh.frustumCulled = false;
    this.openWorldGroup.add(this.openRockMesh);

    this.initHiddenInstances(this.openPineMesh, OPEN_TOTAL_PINES);
    this.initHiddenInstances(this.openCypressMesh, OPEN_TOTAL_CYPRESS);
    this.initHiddenInstances(this.openFlowerMesh, OPEN_TOTAL_FLOWERS);
    this.initHiddenInstances(this.openRockMesh, OPEN_TOTAL_ROCKS);

    // Single non-overlapping water plane per unique lake basin (zero z-fighting!)
    const lakeWaterGeo = new THREE.PlaneGeometry(340, LAKE_HALF_LEN * 2.9);
    lakeWaterGeo.rotateX(-Math.PI / 2);
    this.disposables.push(lakeWaterGeo);
    for (let i = 0; i < LAKE_WATER_POOL; i++) {
      const wm = new THREE.Mesh(lakeWaterGeo, this.waterMat);
      wm.visible = false;
      wm.receiveShadow = true;
      this.roadWorldGroup.add(wm);
      this.lakeWaterMeshes.push(wm);
    }

    // Single vast water plane for open-world mode (zero overlapping sheets!)
    const openWaterGeo = new THREE.PlaneGeometry(1400, 1400);
    openWaterGeo.rotateX(-Math.PI / 2);
    this.disposables.push(openWaterGeo);
    this.openWaterMesh = new THREE.Mesh(openWaterGeo, this.waterMat);
    this.openWaterMesh.position.y = OPEN_WORLD_WATER_LEVEL;
    this.openWaterMesh.receiveShadow = true;
    this.openWorldGroup.add(this.openWaterMesh);

    for (let i = 0; i < POOL_SIZE; i++) {
      const terrainGeo = this.createTerrainGeometry();
      const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
      terrainMesh.receiveShadow = true;
      terrainMesh.frustumCulled = false;
      this.roadWorldGroup.add(terrainMesh);

      const roadGeo = this.createRoadRibbonGeometry();
      const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
      roadMesh.receiveShadow = true;
      roadMesh.frustumCulled = false;
      this.roadWorldGroup.add(roadMesh);
      this.roadMeshes.push(roadMesh);

      const bridgeDeckGeo = this.createRoadRibbonGeometry();
      const bridgeDeckMesh = new THREE.Mesh(bridgeDeckGeo, this.bridgeDeckMat);
      bridgeDeckMesh.receiveShadow = true;
      bridgeDeckMesh.visible = false;
      bridgeDeckMesh.frustumCulled = false;
      this.roadWorldGroup.add(bridgeDeckMesh);
      this.roadMeshes.push(bridgeDeckMesh);

      const bridgeParapetGroup = new THREE.Group();
      bridgeParapetGroup.visible = false;
      this.roadWorldGroup.add(bridgeParapetGroup);

      const propGroup = new THREE.Group();
      this.roadWorldGroup.add(propGroup);

      this.disposables.push(terrainGeo, roadGeo, bridgeDeckGeo);

      this.slots.push({
        chunkIndex: -99999,
        terrainGeo,
        terrainMesh,
        roadGeo,
        roadMesh,
        bridgeDeckGeo,
        bridgeDeckMesh,
        bridgeParapetGroup,
        propGroup,
        turbineBlades: [],
        pineRange: [i * MAX_PINES_PER_CHUNK, (i + 1) * MAX_PINES_PER_CHUNK],
        cypressRange: [i * MAX_CYPRESS_PER_CHUNK, (i + 1) * MAX_CYPRESS_PER_CHUNK],
        flowerRange: [i * MAX_FLOWERS_PER_CHUNK, (i + 1) * MAX_FLOWERS_PER_CHUNK],
        rockRange: [i * MAX_ROCKS_PER_CHUNK, (i + 1) * MAX_ROCKS_PER_CHUNK],
        postRange: [i * MAX_POSTS_PER_CHUNK, (i + 1) * MAX_POSTS_PER_CHUNK],
        railRange: [i * MAX_RAILS_PER_CHUNK, (i + 1) * MAX_RAILS_PER_CHUNK],
        wallRange: [i * MAX_WALLS_PER_CHUNK, (i + 1) * MAX_WALLS_PER_CHUNK],
        obstacles: [],
      });
    }

    // Open-world pooled terrain tile grid
    for (let i = 0; i < OPEN_POOL_SIZE; i++) {
      const terrainGeo = this.createOpenTerrainGeometry();
      const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
      terrainMesh.receiveShadow = true;
      terrainMesh.frustumCulled = false;
      this.openWorldGroup.add(terrainMesh);

      const propGroup = new THREE.Group();
      this.openWorldGroup.add(propGroup);
      this.disposables.push(terrainGeo);

      this.openSlots.push({
        cx: -99999,
        cz: -99999,
        key: '',
        terrainGeo,
        terrainMesh,
        propGroup,
        turbineBlades: [],
        pineRange: [i * OPEN_PINES_PER_CHUNK, (i + 1) * OPEN_PINES_PER_CHUNK],
        cypressRange: [i * OPEN_CYPRESS_PER_CHUNK, (i + 1) * OPEN_CYPRESS_PER_CHUNK],
        flowerRange: [i * OPEN_FLOWERS_PER_CHUNK, (i + 1) * OPEN_FLOWERS_PER_CHUNK],
        rockRange: [i * OPEN_ROCKS_PER_CHUNK, (i + 1) * OPEN_ROCKS_PER_CHUNK],
        obstacles: [],
      });
    }

    // Animated soaring birds
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2f36, side: THREE.DoubleSide });
    const wingGeo = new THREE.BoxGeometry(0.95, 0.05, 0.34);
    wingGeo.translate(0.45, 0, 0);
    this.disposables.push(birdMat, wingGeo);
    for (let i = 0; i < BIRD_COUNT; i++) {
      const group = new THREE.Group();
      const lw = new THREE.Mesh(wingGeo, birdMat);
      const rw = new THREE.Mesh(wingGeo, birdMat);
      rw.scale.x = -1;
      group.add(lw, rw);
      scene.add(group);
      this.birds.push({
        group,
        leftWing: lw,
        rightWing: rw,
        angle: (i / BIRD_COUNT) * Math.PI * 2,
        radius: 36 + (i % 4) * 16,
        heightOffset: 24 + (i % 3) * 9,
        speed: 0.16 + (i % 5) * 0.03,
        flapPhase: i * 1.15,
      });
    }

    // Gentle oncoming ghost cruiser on opposite lane (sculpted with wheels, tinted glass & lamps)
    this.ghostCar = new THREE.Group();
    const gBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xd6dfe4,
      roughness: 0.28,
      metalness: 0.28,
      clearcoat: 0.9,
      envMapIntensity: 0.9,
    });
    const gGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b2d3b,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    const gTireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.92 });
    const gTailMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    const gBodyGeo = new THREE.BoxGeometry(1.74, 0.56, 3.92);
    const gBody = new THREE.Mesh(gBodyGeo, gBodyMat);
    gBody.position.y = 0.62;
    gBody.castShadow = true;
    this.ghostCar.add(gBody);
    const gCabGeo = new THREE.BoxGeometry(1.44, 0.46, 1.92);
    const gCab = new THREE.Mesh(gCabGeo, gGlassMat);
    gCab.position.set(0, 1.08, -0.08);
    this.ghostCar.add(gCab);
    const gRoofGeo = new THREE.BoxGeometry(1.38, 0.08, 1.46);
    const gRoof = new THREE.Mesh(gRoofGeo, gBodyMat);
    gRoof.position.set(0, 1.32, -0.08);
    this.ghostCar.add(gRoof);
    const gBumperGeo = new THREE.BoxGeometry(1.78, 0.12, 0.16);
    const gfBumper = new THREE.Mesh(gBumperGeo, gTireMat);
    gfBumper.position.set(0, 0.4, 1.96);
    const grBumper = new THREE.Mesh(gBumperGeo, gTireMat);
    grBumper.position.set(0, 0.4, -1.96);
    this.ghostCar.add(gfBumper, grBumper);
    const gWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
    gWheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-0.84, 1.24], [0.84, 1.24], [-0.84, -1.24], [0.84, -1.24]] as const) {
      const w = new THREE.Mesh(gWheelGeo, gTireMat);
      w.position.set(wx, 0.34, wz);
      this.ghostCar.add(w);
    }
    this.ghostHeadlightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfff0c2).multiplyScalar(1.45),
      transparent: true,
      opacity: 0.65,
    });
    const gLampGeo = new THREE.SphereGeometry(0.11, 8, 8);
    for (const side of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(gLampGeo, this.ghostHeadlightMat);
      lamp.position.set(side, 0.64, 1.96);
      this.ghostCar.add(lamp);
      const tail = new THREE.Mesh(gLampGeo, gTailMat);
      tail.position.set(side, 0.64, -1.96);
      this.ghostCar.add(tail);
    }
    this.roadWorldGroup.add(this.ghostCar);
    this.disposables.push(
      gBodyGeo,
      gBodyMat,
      gGlassMat,
      gTireMat,
      gTailMat,
      gCabGeo,
      gRoofGeo,
      gBumperGeo,
      gWheelGeo,
      this.ghostHeadlightMat,
      gLampGeo,
    );

    this.mountainNear = buildMountainRing(460, 26, 78, 1.3, initialMood.mountainNear);
    this.mountainFar = buildMountainRing(620, 48, 118, 5.7, initialMood.mountainFar);
    scene.add(this.mountainNear);
    scene.add(this.mountainFar);
    this.disposables.push(
      this.mountainNear.geometry,
      this.mountainNear.material as THREE.Material,
      this.mountainFar.geometry,
      this.mountainFar.material as THREE.Material,
    );

    this.update(0, 0, 0, 0, 0.016);
  }

  private initHiddenInstances(mesh: THREE.InstancedMesh, count: number): void {
    this._color.setHex(0xffffff);
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, this._hiddenMat);
      mesh.setColorAt(i, this._color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private createTerrainGeometry(): THREE.BufferGeometry {
    const verts = (SEG_S + 1) * (SEG_X + 1);
    const positions = new Float32Array(verts * 3);
    const colors = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const indices: number[] = [];
    for (let iz = 0; iz <= SEG_S; iz++) {
      for (let ix = 0; ix <= SEG_X; ix++) {
        const idx = iz * (SEG_X + 1) + ix;
        uvs[idx * 2] = ix / SEG_X;
        uvs[idx * 2 + 1] = iz / SEG_S;
      }
    }
    for (let iz = 0; iz < SEG_S; iz++) {
      for (let ix = 0; ix < SEG_X; ix++) {
        const a = iz * (SEG_X + 1) + ix;
        const b = a + 1;
        const c = a + (SEG_X + 1);
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createRoadRibbonGeometry(): THREE.BufferGeometry {
    const verts = (ROAD_SEG_S + 1) * 2;
    const positions = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const indices: number[] = [];
    for (let i = 0; i <= ROAD_SEG_S; i++) {
      const v = (i / ROAD_SEG_S) * 4.0;
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
    }
    for (let i = 0; i < ROAD_SEG_S; i++) {
      const l0 = i * 2;
      const r0 = l0 + 1;
      const l1 = l0 + 2;
      const r1 = l0 + 3;
      indices.push(l0, r0, l1);
      indices.push(r0, r1, l1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createOpenTerrainGeometry(): THREE.BufferGeometry {
    const verts = (OPEN_SEG + 1) * (OPEN_SEG + 1);
    const positions = new Float32Array(verts * 3);
    const colors = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const indices: number[] = [];
    for (let iz = 0; iz <= OPEN_SEG; iz++) {
      for (let ix = 0; ix <= OPEN_SEG; ix++) {
        const idx = iz * (OPEN_SEG + 1) + ix;
        uvs[idx * 2] = ix / OPEN_SEG;
        uvs[idx * 2 + 1] = iz / OPEN_SEG;
      }
    }
    for (let iz = 0; iz < OPEN_SEG; iz++) {
      for (let ix = 0; ix < OPEN_SEG; ix++) {
        const a = iz * (OPEN_SEG + 1) + ix;
        const b = a + 1;
        const c = a + (OPEN_SEG + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  setMode(mode: GameMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    const isOpen = mode === 'open';
    this.roadWorldGroup.visible = !isOpen;
    this.openWorldGroup.visible = isOpen;
    this.lastCenterChunk = -99999;
    this.lastOpenCenterKey = '';
  }

  setChunksAhead(count: number): void {
    this.chunksAhead = Math.max(7, Math.min(MAX_CHUNKS_AHEAD, count));
    this.lastCenterChunk = -99999;
  }

  getRoadMeshesForHide(): THREE.Object3D[] {
    return this.mode === 'open' ? [] : this.roadMeshes;
  }

  setPlanarReflection(texture: THREE.Texture | null, matrix: THREE.Matrix4 | null, active: boolean): void {
    if (texture) this.roadShaderUniforms.uReflTex.value = texture;
    if (matrix) this.roadShaderUniforms.uReflMatrix.value.copy(matrix);
    this.roadShaderUniforms.uHasRefl.value = active ? 1.0 : 0.0;
  }

  /** Returns active tree & boulder colliders close to (x, z) matching rendered instances 1-to-1. */
  getObstaclesNear(x: number, z: number, radius = 12): ObstaclePoint[] {
    const out: ObstaclePoint[] = [];
    const rSq = radius * radius;
    if (this.mode === 'open') {
      const ocx = Math.floor(x / OPEN_CHUNK_SIZE);
      const ocz = Math.floor(z / OPEN_CHUNK_SIZE);
      for (const slot of this.openSlots) {
        if (Math.abs(slot.cx - ocx) > 1 || Math.abs(slot.cz - ocz) > 1) continue;
        for (const o of slot.obstacles) {
          const dx = o.x - x;
          const dz = o.z - z;
          if (dx * dx + dz * dz <= rSq) {
            out.push(o);
          }
        }
      }
      return out;
    }

    const chunkIdx = Math.floor(Math.max(0, -z) / CHUNK_LENGTH);
    for (const slot of this.slots) {
      if (Math.abs(slot.chunkIndex - chunkIdx) > 1) continue;
      for (const o of slot.obstacles) {
        const dx = o.x - x;
        const dz = o.z - z;
        if (dx * dx + dz * dz <= rSq) {
          out.push(o);
        }
      }
    }
    return out;
  }

  applyMood(mood: MoodConfig, weather: WeatherConfig, season: SeasonId, instant = false): void {
    const seasonChanged = season !== this.currentSeason;
    this.currentMood = mood;
    this.currentSeason = season;
    this.windStrength = weather.windStrength;
    (this.mountainNear.material as THREE.MeshBasicMaterial).color.setHex(mood.mountainNear);
    (this.mountainFar.material as THREE.MeshBasicMaterial).color.setHex(mood.mountainFar);
    this.waterMat.color.setHex(mood.waterColor);
    this.ghostHeadlightMat.opacity = mood.isNight ? 0.92 : 0.35;
    this.roadMat.roughness = 1.0;
    this.roadMat.metalness = weather.roadMetalness;
    this.targetWetness = weather.wetness;
    this.targetPuddleAmount = weather.puddleAmount;
    if (instant) {
      this.roadShaderUniforms.uWetness.value = weather.wetness;
      this.roadShaderUniforms.uPuddleAmount.value = weather.puddleAmount;
    }
    this.bridgeDeckMat.roughness = Math.max(0.28, weather.roadRoughness - 0.05);

    if (seasonChanged) {
      // Force repopulate so foliage & flower tints match new season immediately
      this.lastCenterChunk = -99999;
      this.lastOpenCenterKey = '';
      for (const slot of this.slots) slot.chunkIndex = -99999;
      for (const slot of this.openSlots) slot.key = '';
    } else {
      for (const slot of this.slots) {
        if (slot.chunkIndex !== -99999) {
          this.recolorTerrainChunk(slot);
        }
      }
      for (const slot of this.openSlots) {
        if (slot.key !== '') {
          this.recolorOpenTerrainChunk(slot);
        }
      }
    }
  }

  private recolorTerrainChunk(slot: ChunkSlot): void {
    const pos = slot.terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = slot.terrainGeo.attributes.color as THREE.BufferAttribute;
    const norm = slot.terrainGeo.attributes.normal as THREE.BufferAttribute;
    const season = SEASON_PRESETS[this.currentSeason];

    const [mr0, mg0, mb0] = this.currentMood.grassTint;
    const [mm0, mm1, mm2] = this.currentMood.meadowTint;
    const [rr0, rg0, rb0] = this.currentMood.rockTint;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm ? norm.getY(i) : 1;
      const s = -z;
      const cx = roadCenterX(s);
      const absDx = Math.abs(x - cx);
      const lake = getLakeZoneAt(s);
      const biomeBlend = getBiomeBlendAt(s);
      const b1 = BIOME_PRESETS[biomeBlend.primary];
      const b2 = BIOME_PRESETS[biomeBlend.secondary];

      this._grass.setRGB(
        ((mr0 * 0.45 + b1.grassTint[0] * 0.55) / 255) * season.grassMul[0],
        ((mg0 * 0.45 + b1.grassTint[1] * 0.55) / 255) * season.grassMul[1],
        ((mb0 * 0.45 + b1.grassTint[2] * 0.55) / 255) * season.grassMul[2],
        THREE.SRGBColorSpace,
      );
      this._grassB.setRGB(
        ((mr0 * 0.45 + b2.grassTint[0] * 0.55) / 255) * season.grassMul[0],
        ((mg0 * 0.45 + b2.grassTint[1] * 0.55) / 255) * season.grassMul[1],
        ((mb0 * 0.45 + b2.grassTint[2] * 0.55) / 255) * season.grassMul[2],
        THREE.SRGBColorSpace,
      );
      this._grass.lerp(this._grassB, biomeBlend.t);

      this._meadow.setRGB(
        ((mm0 * 0.45 + b1.meadowTint[0] * 0.55) / 255) * season.meadowMul[0],
        ((mm1 * 0.45 + b1.meadowTint[1] * 0.55) / 255) * season.meadowMul[1],
        ((mm2 * 0.45 + b1.meadowTint[2] * 0.55) / 255) * season.meadowMul[2],
        THREE.SRGBColorSpace,
      );
      this._meadowB.setRGB(
        ((mm0 * 0.45 + b2.meadowTint[0] * 0.55) / 255) * season.meadowMul[0],
        ((mm1 * 0.45 + b2.meadowTint[1] * 0.55) / 255) * season.meadowMul[1],
        ((mm2 * 0.45 + b2.meadowTint[2] * 0.55) / 255) * season.meadowMul[2],
        THREE.SRGBColorSpace,
      );
      this._meadow.lerp(this._meadowB, biomeBlend.t);

      this._rock.setRGB(
        (rr0 * 0.5 + b1.rockTint[0] * 0.5) / 255,
        (rg0 * 0.5 + b1.rockTint[1] * 0.5) / 255,
        (rb0 * 0.5 + b1.rockTint[2] * 0.5) / 255,
        THREE.SRGBColorSpace,
      );
      this._rockB.setRGB(
        (rr0 * 0.5 + b2.rockTint[0] * 0.5) / 255,
        (rg0 * 0.5 + b2.rockTint[1] * 0.5) / 255,
        (rb0 * 0.5 + b2.rockTint[2] * 0.5) / 255,
        THREE.SRGBColorSpace,
      );
      this._rock.lerp(this._rockB, biomeBlend.t);

      const patch = 0.5 + 0.5 * fbm2D(x * 0.011 + 3.2, z * 0.011 - 1.7, 2);
      this._color.copy(this._grass).lerp(this._meadow, patch * 0.78);

      // Gentle snow blankets upper ridges during Winter
      if (season.snowAmount > 0.05) {
        const snowMask = smoothstep(10, 28, y) * season.snowAmount;
        this._color.lerp(this._snow, snowMask * 0.72);
      }

      const crestLift = smoothstep(14, 38, y) * 0.04;
      this._color.offsetHSL(0, 0, crestLift);

      const slopeRock = smoothstep(0.74, 0.45, ny);
      this._color.lerp(this._rock, slopeRock * 0.78);

      if (!lake.isBridge) {
        const sh = 1 - smoothstep(ROAD_HALF_WIDTH + 0.5, ROAD_HALF_WIDTH + 5.2, absDx);
        this._color.lerp(this._shoulder, sh * 0.68);
      }

      if (lake.lakeFactor > 0.12) {
        const shoreMask = 1 - smoothstep(lake.waterLevel - 0.5, lake.waterLevel + 2.4, y);
        this._color.lerp(this._shore, shoreMask * lake.lakeFactor * 0.8);
      }

      col.setXYZ(i, this._color.r, this._color.g, this._color.b);
    }
    col.needsUpdate = true;
  }

  private populateChunk(slot: ChunkSlot, chunkIdx: number): void {
    slot.chunkIndex = chunkIdx;
    slot.obstacles.length = 0;
    const sStart = chunkIdx * CHUNK_LENGTH;
    const sEnd = sStart + CHUNK_LENGTH;
    const season = SEASON_PRESETS[this.currentSeason];
    const biome = BIOME_PRESETS[getBiomeBlendAt((sStart + sEnd) * 0.5).primary];

    const tPos = slot.terrainGeo.attributes.position as THREE.BufferAttribute;
    let ptr = 0;
    for (let iz = 0; iz <= SEG_S; iz++) {
      const s = sStart + (iz / SEG_S) * CHUNK_LENGTH;
      const z = -s;
      const cx = roadCenterX(s);
      for (let ix = 0; ix <= SEG_X; ix++) {
        const u = (ix / SEG_X) * 2 - 1;
        const shaped = Math.sign(u) * Math.pow(Math.abs(u), 1.38);
        const x = cx + shaped * TERRAIN_HALF_SPAN;
        const y = terrainHeightAt(x, z);
        tPos.setXYZ(ptr++, x, y, z);
      }
    }
    tPos.needsUpdate = true;
    slot.terrainGeo.computeVertexNormals();
    this.recolorTerrainChunk(slot);

    const midLake = getLakeZoneAt((sStart + sEnd) * 0.5);
    const hasBridgeOverlap =
      getLakeZoneAt(sStart + 2).isBridge || getLakeZoneAt(sEnd - 2).isBridge || midLake.isBridge;

    const rPos = slot.roadGeo.attributes.position as THREE.BufferAttribute;
    const bPos = slot.bridgeDeckGeo.attributes.position as THREE.BufferAttribute;
    let rp = 0;
    for (let i = 0; i <= ROAD_SEG_S; i++) {
      const s = sStart + (i / ROAD_SEG_S) * CHUNK_LENGTH;
      const sample = sampleRoadAt(s);
      const halfW = ROAD_HALF_WIDTH + 0.55;
      const lx = sample.x - sample.rx * halfW;
      const lz = sample.z - sample.rz * halfW;
      const rx = sample.x + sample.rx * halfW;
      const rz = sample.z + sample.rz * halfW;
      const ly = sample.y + 0.04;
      rPos.setXYZ(rp, lx, ly, lz);
      rPos.setXYZ(rp + 1, rx, ly, rz);
      bPos.setXYZ(rp, lx, ly + 0.025, lz);
      bPos.setXYZ(rp + 1, rx, ly + 0.025, rz);
      rp += 2;
    }
    rPos.needsUpdate = true;
    slot.roadGeo.computeVertexNormals();
    slot.roadMesh.visible = !hasBridgeOverlap;
    bPos.needsUpdate = true;
    slot.bridgeDeckGeo.computeVertexNormals();
    slot.bridgeDeckMesh.visible = hasBridgeOverlap;

    // Water sheets are now managed once per unique lake basin inside update() to prevent z-fighting.

    this.rebuildBridgeProps(slot, sStart, hasBridgeOverlap);
    this.rebuildStorybookProps(slot, chunkIdx, sStart, hasBridgeOverlap);

    this.hideRange(this.pineMesh, slot.pineRange);
    this.hideRange(this.cypressMesh, slot.cypressRange);
    this.hideRange(this.flowerMesh, slot.flowerRange);
    this.hideRange(this.rockMesh, slot.rockRange);
    this.hideRange(this.postMesh, slot.postRange);
    this.hideRange(this.railMesh, slot.railRange);
    this.hideRange(this.wallMesh, slot.wallRange);

    let pineIdx = slot.pineRange[0];
    let cypressIdx = slot.cypressRange[0];
    let flowerIdx = slot.flowerRange[0];
    let rockIdx = slot.rockRange[0];

    const attempts = Math.round(52 + 26 * biome.treeDensity);
    for (let i = 0; i < attempts; i++) {
      const hA = hash2(chunkIdx * 31 + i, 17);
      const hB = hash2(chunkIdx * 31 + i, 53);
      const hC = hash2(chunkIdx * 31 + i, 97);
      const hD = hash2(chunkIdx * 31 + i, 149);

      const s = sStart + hA * CHUNK_LENGTH;
      const sample = sampleRoadAt(s);
      const side = hB < 0.5 ? -1 : 1;
      const dist = ROAD_HALF_WIDTH + 6.5 + Math.pow(hC, 1.35) * 118;
      const px = sample.x + sample.rx * side * dist;
      const pz = sample.z + sample.rz * side * dist;

      if (!isSafeForScenery(px, pz, ROAD_HALF_WIDTH + 5.8)) continue;
      const py = terrainHeightAt(px, pz);
      const groveMask = 0.5 + 0.5 * fbm2D(px * 0.018, pz * 0.018, 2);

      if (hD < 0.42 && pineIdx < slot.pineRange[1] && groveMask > 0.32) {
        const sc = 0.85 + hC * 0.65;
        this._dummy.position.set(px, py - 0.18, pz);
        this._dummy.rotation.set((hA - 0.5) * 0.06, hB * Math.PI * 2, (hC - 0.5) * 0.06);
        this._dummy.scale.set(sc * (0.92 + hD * 0.2), sc * (0.9 + hA * 0.28), sc * (0.92 + hB * 0.2));
        this._dummy.updateMatrix();
        this.pineMesh.setMatrixAt(pineIdx, this._dummy.matrix);
        this._color.setHex(season.foliageTint[i % season.foliageTint.length]);
        this.pineMesh.setColorAt(pineIdx, this._color);
        if (dist < 42) slot.obstacles.push({ x: px, z: pz, radius: 0.72 * sc });
        pineIdx++;
      } else if (hD >= 0.42 && hD < 0.65 && cypressIdx < slot.cypressRange[1] && dist < 85) {
        const sc = 0.82 + hA * 0.58;
        this._dummy.position.set(px, py - 0.15, pz);
        this._dummy.rotation.set(0, hB * Math.PI * 2, 0);
        this._dummy.scale.set(sc * (0.88 + hC * 0.22), sc * (0.92 + hD * 0.26), sc * (0.88 + hC * 0.22));
        this._dummy.updateMatrix();
        this.cypressMesh.setMatrixAt(cypressIdx, this._dummy.matrix);
        this._color.setHex(season.foliageTint[(i + 1) % season.foliageTint.length]);
        this.cypressMesh.setColorAt(cypressIdx, this._color);
        if (dist < 42) slot.obstacles.push({ x: px, z: pz, radius: 0.65 * sc });
        cypressIdx++;
      } else if (hD >= 0.65 && hD < 0.88 && flowerIdx < slot.flowerRange[1] && dist < 38) {
        const sc = 0.85 + hC * 0.7;
        this._dummy.position.set(px, py - 0.02, pz);
        this._dummy.rotation.set(0, hA * Math.PI * 2, 0);
        this._dummy.scale.set(sc, sc * (0.85 + hB * 0.35), sc);
        this._dummy.updateMatrix();
        this.flowerMesh.setMatrixAt(flowerIdx, this._dummy.matrix);
        this._color.setHex(season.flowerPalette[i % season.flowerPalette.length]);
        this.flowerMesh.setColorAt(flowerIdx, this._color);
        flowerIdx++;
      } else if (rockIdx < slot.rockRange[1]) {
        const sc = 0.55 + hC * 1.45;
        this._dummy.position.set(px, py - sc * 0.18, pz);
        this._dummy.rotation.set(hA * 0.3, hB * Math.PI * 2, hC * 0.3);
        this._dummy.scale.set(sc * 1.15, sc * (0.72 + hD * 0.38), sc);
        this._dummy.updateMatrix();
        this.rockMesh.setMatrixAt(rockIdx, this._dummy.matrix);
        if (dist < 42) slot.obstacles.push({ x: px, z: pz, radius: 0.95 * sc });
        rockIdx++;
      }
    }

    // Continuous wooden guardrails along curves & bridges
    let postIdx = slot.postRange[0];
    let railIdx = slot.railRange[0];
    const step = 4.8;
    const count = Math.floor(CHUNK_LENGTH / step);
    const offset = ROAD_HALF_WIDTH + 0.62;
    for (let i = 0; i < count; i++) {
      const s0 = sStart + i * step;
      const s1 = s0 + step;
      const sample0 = sampleRoadAt(s0);
      const sample1 = sampleRoadAt(s1);
      const isStrongCurve = Math.abs(sample0.curvature) > 0.0022 || Math.abs(sample1.curvature) > 0.0022;
      const needsLeft = sample0.isBridge || sample1.isBridge || (isStrongCurve && sample0.curvature > 0);
      const needsRight = sample0.isBridge || sample1.isBridge || (isStrongCurve && sample0.curvature < 0);

      for (const side of [-1, 1] as const) {
        if ((side === -1 && !needsLeft) || (side === 1 && !needsRight)) continue;
        if (postIdx >= slot.postRange[1] || railIdx >= slot.railRange[1]) break;
        const p0x = sample0.x + sample0.rx * side * offset;
        const p0z = sample0.z + sample0.rz * side * offset;
        const p0y = sample0.y - 0.04;
        const p1x = sample1.x + sample1.rx * side * offset;
        const p1z = sample1.z + sample1.rz * side * offset;
        const p1y = sample1.y - 0.04;

        this._dummy.position.set(p0x, p0y, p0z);
        this._dummy.rotation.set(0, sample0.heading, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.postMesh.setMatrixAt(postIdx++, this._dummy.matrix);

        const dx = p1x - p0x;
        const dy = p1y - p0y;
        const dz = p1z - p0z;
        const chordLen = Math.hypot(dx, dy, dz);
        const hLen = Math.hypot(dx, dz) || 1;
        this._dummy.position.set((p0x + p1x) * 0.5, (p0y + p1y) * 0.5 + 0.02, (p0z + p1z) * 0.5);
        this._dummy.rotation.order = 'YXZ';
        this._dummy.rotation.set(Math.atan2(dy, hLen), Math.atan2(-dx, -dz), 0);
        this._dummy.scale.set(1, 1, chordLen + 0.16);
        this._dummy.updateMatrix();
        this._dummy.rotation.order = 'XYZ';
        this.railMesh.setMatrixAt(railIdx++, this._dummy.matrix);
      }
    }

    // Occasional rustic stone walls in farmland / plateau stretches
    let wallIdx = slot.wallRange[0];
    if (!hasBridgeOverlap && (biome.id === 'farmland' || biome.id === 'plateau') && hash1(chunkIdx * 19 + 3) > 0.45) {
      const side = hash1(chunkIdx * 7) > 0.5 ? 1 : -1;
      for (let w = 0; w < 4 && wallIdx < slot.wallRange[1]; w++) {
        const s = sStart + 8 + w * 6.6;
        const smp = sampleRoadAt(s);
        const wx = smp.x + smp.rx * side * (ROAD_HALF_WIDTH + 4.4);
        const wz = smp.z + smp.rz * side * (ROAD_HALF_WIDTH + 4.4);
        const wy = terrainHeightAt(wx, wz);
        this._dummy.position.set(wx, wy, wz);
        this._dummy.rotation.set(0, smp.heading, 0);
        this._dummy.scale.set(1, 0.9 + hash1(chunkIdx + w) * 0.25, 1);
        this._dummy.updateMatrix();
        this.wallMesh.setMatrixAt(wallIdx++, this._dummy.matrix);
      }
    }
  }

  private rebuildStorybookProps(slot: ChunkSlot, chunkIdx: number, sStart: number, isBridge: boolean): void {
    while (slot.propGroup.children.length > 0) {
      const child = slot.propGroup.children.pop()!;
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
    }
    slot.turbineBlades.length = 0;
    if (isBridge || chunkIdx < 1) return;

    const roll = hash1(chunkIdx * 43 + 11);
    const side = hash1(chunkIdx * 23 + 7) > 0.5 ? 1 : -1;
    const mid = sampleRoadAt(sStart + CHUNK_LENGTH * 0.5);

    if (roll > 0.8) {
      // Slow-turning wind turbine set high on a breezy ridge
      const dist = 48 + hash1(chunkIdx * 5) * 40;
      const tx = mid.x + mid.rx * side * dist;
      const tz = mid.z + mid.rz * side * dist;
      if (!isSafeForScenery(tx, tz, 18)) return;
      const ty = terrainHeightAt(tx, tz);

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.68, 22, 8), this.turbineMat);
      tower.position.set(tx, ty + 10.5, tz);
      tower.castShadow = true;
      slot.propGroup.add(tower);

      const hub = new THREE.Group();
      hub.position.set(tx, ty + 21.4, tz + 0.5);
      const bladeGeo = new THREE.BoxGeometry(0.45, 7.6, 0.14);
      bladeGeo.translate(0, 3.8, 0);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(b === 0 ? bladeGeo : bladeGeo.clone(), this.turbineMat);
        blade.rotation.z = (b * Math.PI * 2) / 3;
        hub.add(blade);
      }
      hub.rotation.z = hash1(chunkIdx) * Math.PI;
      slot.propGroup.add(hub);
      slot.turbineBlades.push(hub);
    } else if (roll < 0.16) {
      // Peaceful red countryside barn nestled beside the hills
      const dist = 30 + hash1(chunkIdx * 13) * 26;
      const bx = mid.x + mid.rx * side * dist;
      const bz = mid.z + mid.rz * side * dist;
      if (!isSafeForScenery(bx, bz, 16)) return;
      const by = terrainHeightAt(bx, bz);

      const barn = new THREE.Group();
      barn.position.set(bx, by, bz);
      barn.rotation.y = mid.heading + (hash1(chunkIdx * 3) - 0.5) * 0.6;
      const base = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.6, 11.4), this.barnWallMat);
      base.position.y = 2.1;
      base.castShadow = true;
      base.receiveShadow = true;
      barn.add(base);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6.9, 3.2, 4), this.barnRoofMat);
      roof.position.y = 5.95;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.0, 1.0, 1.38);
      roof.castShadow = true;
      barn.add(roof);
      slot.propGroup.add(barn);
    }
  }

  private rebuildBridgeProps(slot: ChunkSlot, sStart: number, active: boolean): void {
    while (slot.bridgeParapetGroup.children.length > 0) {
      const child = slot.bridgeParapetGroup.children.pop()!;
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    slot.bridgeParapetGroup.visible = active;
    if (!active) return;

    for (let d = 6; d < CHUNK_LENGTH; d += 12) {
      const s = sStart + d;
      const sample = sampleRoadAt(s);
      if (!sample.isBridge) continue;
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 1.8, 0.72, 1.35),
        this.stoneMat,
      );
      beam.position.set(sample.x, sample.y - 0.34, sample.z);
      beam.rotation.y = sample.heading;
      beam.castShadow = true;
      beam.receiveShadow = true;
      slot.bridgeParapetGroup.add(beam);

      const pierHeight = Math.max(4, sample.y - (sample.waterLevel - 3.6));
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, pierHeight, 1.35), this.stoneMat);
        pier.position.set(
          sample.x + sample.rx * side * (ROAD_HALF_WIDTH - 0.15),
          sample.y - 0.4 - pierHeight * 0.5,
          sample.z + sample.rz * side * (ROAD_HALF_WIDTH - 0.15),
        );
        pier.rotation.y = sample.heading;
        slot.bridgeParapetGroup.add(pier);
      }
    }
  }

  private hideRange(mesh: THREE.InstancedMesh, range: [number, number]): void {
    for (let i = range[0]; i < range[1]; i++) {
      mesh.setMatrixAt(i, this._hiddenMat);
    }
  }

  private markInstancesDirty(): void {
    this.pineMesh.instanceMatrix.needsUpdate = true;
    if (this.pineMesh.instanceColor) this.pineMesh.instanceColor.needsUpdate = true;
    this.cypressMesh.instanceMatrix.needsUpdate = true;
    if (this.cypressMesh.instanceColor) this.cypressMesh.instanceColor.needsUpdate = true;
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) this.flowerMesh.instanceColor.needsUpdate = true;
    this.rockMesh.instanceMatrix.needsUpdate = true;
    this.postMesh.instanceMatrix.needsUpdate = true;
    this.railMesh.instanceMatrix.needsUpdate = true;
    this.wallMesh.instanceMatrix.needsUpdate = true;
  }

  private recolorOpenTerrainChunk(slot: OpenChunkSlot): void {
    const pos = slot.terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = slot.terrainGeo.attributes.color as THREE.BufferAttribute;
    const norm = slot.terrainGeo.attributes.normal as THREE.BufferAttribute;
    const season = SEASON_PRESETS[this.currentSeason];

    const [mr0, mg0, mb0] = this.currentMood.grassTint;
    const [mm0, mm1, mm2] = this.currentMood.meadowTint;
    const [rr0, rg0, rb0] = this.currentMood.rockTint;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm ? norm.getY(i) : 1;
      const biomeBlend = openWorldBiomeBlendAt(x, z);
      const b1 = BIOME_PRESETS[biomeBlend.primary];
      const b2 = BIOME_PRESETS[biomeBlend.secondary];

      this._grass.setRGB(
        ((mr0 * 0.45 + b1.grassTint[0] * 0.55) / 255) * season.grassMul[0],
        ((mg0 * 0.45 + b1.grassTint[1] * 0.55) / 255) * season.grassMul[1],
        ((mb0 * 0.45 + b1.grassTint[2] * 0.55) / 255) * season.grassMul[2],
        THREE.SRGBColorSpace,
      );
      this._grassB.setRGB(
        ((mr0 * 0.45 + b2.grassTint[0] * 0.55) / 255) * season.grassMul[0],
        ((mg0 * 0.45 + b2.grassTint[1] * 0.55) / 255) * season.grassMul[1],
        ((mb0 * 0.45 + b2.grassTint[2] * 0.55) / 255) * season.grassMul[2],
        THREE.SRGBColorSpace,
      );
      this._grass.lerp(this._grassB, biomeBlend.t);

      this._meadow.setRGB(
        ((mm0 * 0.45 + b1.meadowTint[0] * 0.55) / 255) * season.meadowMul[0],
        ((mm1 * 0.45 + b1.meadowTint[1] * 0.55) / 255) * season.meadowMul[1],
        ((mm2 * 0.45 + b1.meadowTint[2] * 0.55) / 255) * season.meadowMul[2],
        THREE.SRGBColorSpace,
      );
      this._meadowB.setRGB(
        ((mm0 * 0.45 + b2.meadowTint[0] * 0.55) / 255) * season.meadowMul[0],
        ((mm1 * 0.45 + b2.meadowTint[1] * 0.55) / 255) * season.meadowMul[1],
        ((mm2 * 0.45 + b2.meadowTint[2] * 0.55) / 255) * season.meadowMul[2],
        THREE.SRGBColorSpace,
      );
      this._meadow.lerp(this._meadowB, biomeBlend.t);

      this._rock.setRGB(
        (rr0 * 0.5 + b1.rockTint[0] * 0.5) / 255,
        (rg0 * 0.5 + b1.rockTint[1] * 0.5) / 255,
        (rb0 * 0.5 + b1.rockTint[2] * 0.5) / 255,
        THREE.SRGBColorSpace,
      );
      this._rockB.setRGB(
        (rr0 * 0.5 + b2.rockTint[0] * 0.5) / 255,
        (rg0 * 0.5 + b2.rockTint[1] * 0.5) / 255,
        (rb0 * 0.5 + b2.rockTint[2] * 0.5) / 255,
        THREE.SRGBColorSpace,
      );
      this._rock.lerp(this._rockB, biomeBlend.t);

      const patch = 0.5 + 0.5 * fbm2D(x * 0.011 + 3.2, z * 0.011 - 1.7, 2);
      this._color.copy(this._grass).lerp(this._meadow, patch * 0.78);

      if (season.snowAmount > 0.05) {
        const snowMask = smoothstep(14, 30, y) * season.snowAmount;
        this._color.lerp(this._snow, snowMask * 0.72);
      }

      const crestLift = smoothstep(14, 36, y) * 0.05;
      this._color.offsetHSL(0, 0, crestLift);

      const slopeRock = smoothstep(0.75, 0.45, ny);
      this._color.lerp(this._rock, slopeRock * 0.78);

      const shoreMask = 1 - smoothstep(OPEN_WORLD_WATER_LEVEL - 0.6, OPEN_WORLD_WATER_LEVEL + 2.6, y);
      this._color.lerp(this._shore, shoreMask * 0.85);

      col.setXYZ(i, this._color.r, this._color.g, this._color.b);
    }
    col.needsUpdate = true;
  }

  private populateOpenChunk(slot: OpenChunkSlot, cx: number, cz: number): void {
    slot.cx = cx;
    slot.cz = cz;
    slot.key = `${cx},${cz}`;
    slot.obstacles.length = 0;

    const xStart = cx * OPEN_CHUNK_SIZE;
    const zStart = cz * OPEN_CHUNK_SIZE;
    const season = SEASON_PRESETS[this.currentSeason];
    const biome = BIOME_PRESETS[openWorldBiomeBlendAt(xStart + OPEN_CHUNK_SIZE * 0.5, zStart + OPEN_CHUNK_SIZE * 0.5).primary];

    const tPos = slot.terrainGeo.attributes.position as THREE.BufferAttribute;
    let ptr = 0;
    for (let iz = 0; iz <= OPEN_SEG; iz++) {
      const z = zStart + (iz / OPEN_SEG) * OPEN_CHUNK_SIZE;
      for (let ix = 0; ix <= OPEN_SEG; ix++) {
        const x = xStart + (ix / OPEN_SEG) * OPEN_CHUNK_SIZE;
        const y = openWorldHeightAt(x, z);
        tPos.setXYZ(ptr++, x, y, z);
      }
    }
    tPos.needsUpdate = true;
    slot.terrainGeo.computeVertexNormals();
    this.recolorOpenTerrainChunk(slot);

    // Landmarks (red barns & ridge wind turbines)
    while (slot.propGroup.children.length > 0) {
      const child = slot.propGroup.children.pop()!;
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      });
    }
    slot.turbineBlades.length = 0;
    const seedBase = cx * 73856093 ^ cz * 19349663;
    const landmarkRoll = hash1(seedBase * 0.0001 + 13.7);
    const lx = xStart + hash2(cx * 17 + 3, cz * 29 + 5) * OPEN_CHUNK_SIZE;
    const lz = zStart + hash2(cx * 31 + 7, cz * 13 + 11) * OPEN_CHUNK_SIZE;
    if (isSafeForOpenScenery(lx, lz)) {
      const ly = openWorldHeightAt(lx, lz);
      if (landmarkRoll > 0.88 && ly > 16) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.68, 22, 8), this.turbineMat);
        tower.position.set(lx, ly + 10.5, lz);
        tower.castShadow = true;
        slot.propGroup.add(tower);

        const hub = new THREE.Group();
        hub.position.set(lx, ly + 21.4, lz + 0.5);
        const bladeGeo = new THREE.BoxGeometry(0.45, 7.6, 0.14);
        bladeGeo.translate(0, 3.8, 0);
        for (let b = 0; b < 3; b++) {
          const blade = new THREE.Mesh(b === 0 ? bladeGeo : bladeGeo.clone(), this.turbineMat);
          blade.rotation.z = (b * Math.PI * 2) / 3;
          hub.add(blade);
        }
        hub.rotation.z = landmarkRoll * Math.PI;
        slot.propGroup.add(hub);
        slot.turbineBlades.push(hub);
      } else if (landmarkRoll < 0.09) {
        const barn = new THREE.Group();
        barn.position.set(lx, ly, lz);
        barn.rotation.y = landmarkRoll * Math.PI * 20;
        const base = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.6, 11.4), this.barnWallMat);
        base.position.y = 2.1;
        base.castShadow = true;
        base.receiveShadow = true;
        barn.add(base);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(6.9, 3.2, 4), this.barnRoofMat);
        roof.position.y = 5.95;
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.0, 1.0, 1.38);
        roof.castShadow = true;
        barn.add(roof);
        slot.propGroup.add(barn);
      }
    }

    this.hideRange(this.openPineMesh, slot.pineRange);
    this.hideRange(this.openCypressMesh, slot.cypressRange);
    this.hideRange(this.openFlowerMesh, slot.flowerRange);
    this.hideRange(this.openRockMesh, slot.rockRange);

    let pineIdx = slot.pineRange[0];
    let cypressIdx = slot.cypressRange[0];
    let flowerIdx = slot.flowerRange[0];
    let rockIdx = slot.rockRange[0];

    const attempts = Math.round(24 + 14 * biome.treeDensity);
    for (let i = 0; i < attempts; i++) {
      const hA = hash2(cx * 37 + i * 3, cz * 53 + i);
      const hB = hash2(cx * 19 + i, cz * 41 + i * 5);
      const hC = hash2(cx * 61 + i, cz * 17 + i * 7);
      const hD = hash2(cx * 11 + i * 2, cz * 67 + i);
      const px = xStart + hA * OPEN_CHUNK_SIZE;
      const pz = zStart + hB * OPEN_CHUNK_SIZE;
      if (!isSafeForOpenScenery(px, pz)) continue;
      const py = openWorldHeightAt(px, pz);
      const grove = 0.5 + 0.5 * fbm2D(px * 0.017, pz * 0.017, 2);

      if (hD < 0.44 && pineIdx < slot.pineRange[1] && grove > 0.34) {
        const sc = 0.85 + hC * 0.7;
        this._dummy.position.set(px, py - 0.18, pz);
        this._dummy.rotation.set((hA - 0.5) * 0.06, hB * Math.PI * 2, (hC - 0.5) * 0.06);
        this._dummy.scale.set(sc, sc * (0.9 + hA * 0.25), sc);
        this._dummy.updateMatrix();
        this.openPineMesh.setMatrixAt(pineIdx, this._dummy.matrix);
        this._color.setHex(season.foliageTint[i % season.foliageTint.length]);
        this.openPineMesh.setColorAt(pineIdx, this._color);
        slot.obstacles.push({ x: px, z: pz, radius: 0.72 * sc });
        pineIdx++;
      } else if (hD >= 0.44 && hD < 0.66 && cypressIdx < slot.cypressRange[1]) {
        const sc = 0.82 + hA * 0.56;
        this._dummy.position.set(px, py - 0.15, pz);
        this._dummy.rotation.set(0, hB * Math.PI * 2, 0);
        this._dummy.scale.set(sc, sc * (0.92 + hD * 0.24), sc);
        this._dummy.updateMatrix();
        this.openCypressMesh.setMatrixAt(cypressIdx, this._dummy.matrix);
        this._color.setHex(season.foliageTint[(i + 1) % season.foliageTint.length]);
        this.openCypressMesh.setColorAt(cypressIdx, this._color);
        slot.obstacles.push({ x: px, z: pz, radius: 0.65 * sc });
        cypressIdx++;
      } else if (hD >= 0.66 && hD < 0.86 && flowerIdx < slot.flowerRange[1]) {
        const sc = 0.85 + hC * 0.7;
        this._dummy.position.set(px, py - 0.02, pz);
        this._dummy.rotation.set(0, hA * Math.PI * 2, 0);
        this._dummy.scale.set(sc, sc * (0.85 + hB * 0.35), sc);
        this._dummy.updateMatrix();
        this.openFlowerMesh.setMatrixAt(flowerIdx, this._dummy.matrix);
        this._color.setHex(season.flowerPalette[i % season.flowerPalette.length]);
        this.openFlowerMesh.setColorAt(flowerIdx, this._color);
        flowerIdx++;
      } else if (rockIdx < slot.rockRange[1]) {
        const sc = 0.6 + hC * 1.5;
        this._dummy.position.set(px, py - sc * 0.18, pz);
        this._dummy.rotation.set(hA * 0.3, hB * Math.PI * 2, hC * 0.3);
        this._dummy.scale.set(sc * 1.15, sc * (0.72 + hD * 0.38), sc);
        this._dummy.updateMatrix();
        this.openRockMesh.setMatrixAt(rockIdx, this._dummy.matrix);
        slot.obstacles.push({ x: px, z: pz, radius: 0.95 * sc });
        rockIdx++;
      }
    }
  }

  private updateLakeWaterSheets(playerS: number): void {
    const minS = playerS - CHUNKS_BEHIND * CHUNK_LENGTH - LAKE_HALF_LEN;
    const maxS = playerS + this.chunksAhead * CHUNK_LENGTH + LAKE_HALF_LEN;
    const firstIdx = Math.max(0, Math.floor((minS - FIRST_LAKE_CENTER) / LAKE_PERIOD));
    let used = 0;
    for (let idx = firstIdx; idx < firstIdx + LAKE_WATER_POOL + 2 && used < this.lakeWaterMeshes.length; idx++) {
      const centerS = FIRST_LAKE_CENTER + idx * LAKE_PERIOD;
      if (centerS + LAKE_HALF_LEN < minS) continue;
      if (centerS - LAKE_HALF_LEN > maxS) break;
      const lake = getLakeZoneAt(centerS);
      const wm = this.lakeWaterMeshes[used++];
      wm.visible = true;
      wm.position.set(roadCenterX(centerS), lake.waterLevel, -centerS);
    }
    for (let i = used; i < this.lakeWaterMeshes.length; i++) {
      this.lakeWaterMeshes[i].visible = false;
    }
  }

  update(carX: number, carY: number, carZ: number, elapsedTime: number, dt = 0.016): void {
    this.windUniforms.uTime.value = elapsedTime;
    this.windUniforms.uWind.value = this.windStrength;

    this.mountainNear.position.set(carX, Math.min(carY * 0.35, 18), carZ);
    this.mountainFar.position.set(carX, Math.min(carY * 0.25, 22), carZ);
    this.waterMat.roughness = 0.14 + Math.sin(elapsedTime * 1.35) * 0.028;

    const wetLerp = 1 - Math.exp(-3.5 * dt);
    this.roadShaderUniforms.uWetness.value += (this.targetWetness - this.roadShaderUniforms.uWetness.value) * wetLerp;
    this.roadShaderUniforms.uPuddleAmount.value +=
      (this.targetPuddleAmount - this.roadShaderUniforms.uPuddleAmount.value) * wetLerp;

    // Spin active wind turbines gently
    const spin = dt * (0.45 + this.windStrength * 0.85);
    const activeTurbineList = this.mode === 'open' ? this.openSlots : this.slots;
    for (const slot of activeTurbineList) {
      for (const hub of slot.turbineBlades) {
        hub.rotation.z -= spin;
      }
    }

    // Animate soaring distant birds gracefully
    for (const b of this.birds) {
      b.angle += b.speed * dt;
      const bx = carX + Math.cos(b.angle) * b.radius;
      const bz = carZ - (this.mode === 'open' ? 20 : 65) + Math.sin(b.angle) * b.radius;
      const by = carY + b.heightOffset + Math.sin(elapsedTime * 0.9 + b.flapPhase) * 2.4;
      b.group.position.set(bx, by, bz);
      b.group.rotation.y = -b.angle + Math.PI;
      const flap = Math.sin(elapsedTime * 5.2 + b.flapPhase) * 0.42;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    if (this.mode === 'open') {
      // Snap single vast water plane around player on a 16m grid (zero overlap, zero z-fighting)
      this.openWaterMesh.position.set(
        Math.round(carX / 16) * 16,
        OPEN_WORLD_WATER_LEVEL,
        Math.round(carZ / 16) * 16,
      );

      const centerCx = Math.floor(carX / OPEN_CHUNK_SIZE);
      const centerCz = Math.floor(carZ / OPEN_CHUNK_SIZE);
      const centerKey = `${centerCx},${centerCz}`;
      if (centerKey === this.lastOpenCenterKey) return;
      this.lastOpenCenterKey = centerKey;

      const wanted = new Set<string>();
      for (let dz = -OPEN_GRID_RADIUS; dz <= OPEN_GRID_RADIUS; dz++) {
        for (let dx = -OPEN_GRID_RADIUS; dx <= OPEN_GRID_RADIUS; dx++) {
          wanted.add(`${centerCx + dx},${centerCz + dz}`);
        }
      }

      const loaded = new Set<string>();
      const freeSlots: OpenChunkSlot[] = [];
      for (const slot of this.openSlots) {
        if (wanted.has(slot.key)) {
          loaded.add(slot.key);
        } else {
          freeSlots.push(slot);
        }
      }

      let populated = false;
      let freeIdx = 0;
      for (let dz = -OPEN_GRID_RADIUS; dz <= OPEN_GRID_RADIUS; dz++) {
        for (let dx = -OPEN_GRID_RADIUS; dx <= OPEN_GRID_RADIUS; dx++) {
          const cx = centerCx + dx;
          const cz = centerCz + dz;
          const key = `${cx},${cz}`;
          if (loaded.has(key) || freeIdx >= freeSlots.length) continue;
          this.populateOpenChunk(freeSlots[freeIdx++], cx, cz);
          populated = true;
        }
      }
      if (populated) {
        this.openPineMesh.instanceMatrix.needsUpdate = true;
        if (this.openPineMesh.instanceColor) this.openPineMesh.instanceColor.needsUpdate = true;
        this.openCypressMesh.instanceMatrix.needsUpdate = true;
        if (this.openCypressMesh.instanceColor) this.openCypressMesh.instanceColor.needsUpdate = true;
        this.openFlowerMesh.instanceMatrix.needsUpdate = true;
        if (this.openFlowerMesh.instanceColor) this.openFlowerMesh.instanceColor.needsUpdate = true;
        this.openRockMesh.instanceMatrix.needsUpdate = true;
      }
      return;
    }

    // Gentle oncoming ghost cruiser on opposite lane (recycles smoothly ahead)
    this.ghostS -= dt * 13.5;
    const playerS = Math.max(0, -carZ);
    if (this.ghostS < playerS - 45 || this.ghostS > playerS + 340) {
      this.ghostS = playerS + 230 + hash1(Math.floor(elapsedTime)) * 60;
    }
    const gRoad = sampleRoadAt(Math.max(0, this.ghostS));
    const gx = gRoad.x - gRoad.rx * 1.95;
    const gz = gRoad.z - gRoad.rz * 1.95;
    const gy = driveSurfaceAt(gx, gz).height;
    this.ghostCar.position.set(gx, gy, gz);
    this.ghostCar.rotation.y = gRoad.heading;

    this.updateLakeWaterSheets(playerS);

    const centerChunk = Math.floor(playerS / CHUNK_LENGTH);
    if (centerChunk === this.lastCenterChunk) return;
    this.lastCenterChunk = centerChunk;

    const minChunk = centerChunk - CHUNKS_BEHIND;
    const maxChunk = centerChunk + this.chunksAhead;

    const loaded = new Set<number>();
    const freeSlots: ChunkSlot[] = [];
    for (const slot of this.slots) {
      if (slot.chunkIndex >= minChunk && slot.chunkIndex <= maxChunk) {
        loaded.add(slot.chunkIndex);
      } else {
        freeSlots.push(slot);
      }
    }

    let populatedAny = false;
    let freeCursor = 0;
    for (let idx = minChunk; idx <= maxChunk; idx++) {
      if (loaded.has(idx)) continue;
      if (freeCursor >= freeSlots.length) break;
      this.populateChunk(freeSlots[freeCursor++], idx);
      populatedAny = true;
    }
    if (populatedAny) {
      this.markInstancesDirty();
    }
  }

  dispose(): void {
    for (const slot of this.slots) {
      while (slot.bridgeParapetGroup.children.length > 0) {
        const child = slot.bridgeParapetGroup.children.pop()!;
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      }
      while (slot.propGroup.children.length > 0) {
        const child = slot.propGroup.children.pop()!;
        child.traverse((node) => {
          if (node instanceof THREE.Mesh) node.geometry.dispose();
        });
      }
    }
    for (const slot of this.openSlots) {
      while (slot.propGroup.children.length > 0) {
        const child = slot.propGroup.children.pop()!;
        child.traverse((node) => {
          if (node instanceof THREE.Mesh) node.geometry.dispose();
        });
      }
    }
    for (const d of this.disposables) d.dispose();
  }
}
