import {
  BiomeId,
  CarModelId,
  PaintId,
  QualityPresetId,
  RadioStationId,
  SeasonId,
} from './types';

export interface CarModelSpec {
  id: CarModelId;
  label: string;
  tagline: string;
  engineAccel: number;
  brakeDecel: number;
  gripScale: number;
  driftBoost: number;
  suspSpring: number;
  suspDamp: number;
  engineVoice: 'boxer' | 'ev' | 'roadster';
  hasRoofRack: boolean;
  hasOpenTop: boolean;
}

export const CAR_SPECS: Record<CarModelId, CarModelSpec> = {
  estate: {
    id: 'estate',
    label: 'Classic Estate',
    tagline: 'Warm, plush touring wagon',
    engineAccel: 11.8,
    brakeDecel: 19.5,
    gripScale: 1.0,
    driftBoost: 1.48,
    suspSpring: 36.0,
    suspDamp: 6.2,
    engineVoice: 'boxer',
    hasRoofRack: true,
    hasOpenTop: false,
  },
  ev: {
    id: 'ev',
    label: 'EV Tourer',
    tagline: 'Silent, instant torque glide',
    engineAccel: 15.2,
    brakeDecel: 22.0,
    gripScale: 1.12,
    driftBoost: 1.32,
    suspSpring: 42.0,
    suspDamp: 7.4,
    engineVoice: 'ev',
    hasRoofRack: false,
    hasOpenTop: false,
  },
  roadster: {
    id: 'roadster',
    label: 'Vintage Roadster',
    tagline: 'Light open-top corner carver',
    engineAccel: 13.8,
    brakeDecel: 20.5,
    gripScale: 1.06,
    driftBoost: 1.62,
    suspSpring: 40.0,
    suspDamp: 6.8,
    engineVoice: 'roadster',
    hasRoofRack: false,
    hasOpenTop: true,
  },
};

export interface PaintSpec {
  id: PaintId;
  label: string;
  hex: number;
  roofHex: number;
  swatch: string;
}

export const PAINT_PRESETS: Record<PaintId, PaintSpec> = {
  terracotta: { id: 'terracotta', label: 'Terracotta', hex: 0xc2542f, roofHex: 0xefe7d6, swatch: '#c2542f' },
  sage: { id: 'sage', label: 'Alpine Sage', hex: 0x4f7259, roofHex: 0xf0ead8, swatch: '#4f7259' },
  fjord: { id: 'fjord', label: 'Fjord Blue', hex: 0x355c7d, roofHex: 0xedf0f4, swatch: '#355c7d' },
  ochre: { id: 'ochre', label: 'Sun Ochre', hex: 0xc88d32, roofHex: 0xf4eee0, swatch: '#c88d32' },
  plum: { id: 'plum', label: 'Dusk Plum', hex: 0x6b3e57, roofHex: 0xede5df, swatch: '#6b3e57' },
  ivory: { id: 'ivory', label: 'Chalk Ivory', hex: 0xe6dfd0, roofHex: 0x2b3036, swatch: '#e6dfd0' },
};

export interface SeasonPalette {
  id: SeasonId;
  label: string;
  grassMul: [number, number, number];
  meadowMul: [number, number, number];
  foliageTint: number[];
  flowerPalette: number[];
  snowAmount: number;
}

export const SEASON_PRESETS: Record<SeasonId, SeasonPalette> = {
  summer: {
    id: 'summer',
    label: 'Summer',
    grassMul: [1.0, 1.0, 1.0],
    meadowMul: [1.0, 1.0, 1.0],
    foliageTint: [0xffffff, 0xecf5e6, 0xe4edda, 0xf2ebd9],
    flowerPalette: [0xf5dc76, 0xee9278, 0xb8a4e8, 0xf7f2e4],
    snowAmount: 0.0,
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    grassMul: [1.14, 0.88, 0.62],
    meadowMul: [1.24, 0.78, 0.45],
    foliageTint: [0xf2a154, 0xd96b38, 0xe8c05b, 0xb05434],
    flowerPalette: [0xd98043, 0xe8bc5b, 0xb3523a, 0xefe3cf],
    snowAmount: 0.0,
  },
  winter: {
    id: 'winter',
    label: 'Winter',
    grassMul: [1.45, 1.5, 1.58],
    meadowMul: [1.52, 1.56, 1.62],
    foliageTint: [0xdbe8ef, 0xc3d4dc, 0xeef5f8, 0x9cb1ba],
    flowerPalette: [0xdce6ed, 0xc9d7e0, 0xb4c7d4, 0xf4f7fa],
    snowAmount: 0.78,
  },
  spring: {
    id: 'spring',
    label: 'Spring',
    grassMul: [0.94, 1.15, 0.88],
    meadowMul: [0.98, 1.18, 0.84],
    foliageTint: [0xf7d1dc, 0xe6f5dc, 0xdff0c9, 0xfae1e6],
    flowerPalette: [0xf7b7ca, 0xf7ea88, 0xc8b4f0, 0xffffff],
    snowAmount: 0.0,
  },
};

export interface BiomePalette {
  id: BiomeId;
  label: string;
  grassTint: [number, number, number];
  meadowTint: [number, number, number];
  rockTint: [number, number, number];
  treeDensity: number;
  windBias: number;
}

export const BIOME_PRESETS: Record<BiomeId, BiomePalette> = {
  farmland: {
    id: 'farmland',
    label: 'Rolling Farmland',
    grassTint: [0x4c, 0x6c, 0x32],
    meadowTint: [0x82, 0x80, 0x38],
    rockTint: [0x76, 0x6d, 0x5d],
    treeDensity: 0.72,
    windBias: 1.0,
  },
  forest: {
    id: 'forest',
    label: 'Pine Highlands',
    grassTint: [0x34, 0x54, 0x32],
    meadowTint: [0x4d, 0x64, 0x36],
    rockTint: [0x60, 0x61, 0x5b],
    treeDensity: 1.0,
    windBias: 0.8,
  },
  coast: {
    id: 'coast',
    label: 'Coastal Cliffs',
    grassTint: [0x50, 0x6d, 0x42],
    meadowTint: [0x8a, 0x8a, 0x54],
    rockTint: [0x8a, 0x82, 0x72],
    treeDensity: 0.45,
    windBias: 1.45,
  },
  plateau: {
    id: 'plateau',
    label: 'High Plateau',
    grassTint: [0x5d, 0x63, 0x42],
    meadowTint: [0x87, 0x75, 0x4a],
    rockTint: [0x7d, 0x70, 0x61],
    treeDensity: 0.55,
    windBias: 1.25,
  },
  valley: {
    id: 'valley',
    label: 'Misty Valley',
    grassTint: [0x38, 0x5a, 0x3c],
    meadowTint: [0x56, 0x6c, 0x42],
    rockTint: [0x5d, 0x62, 0x62],
    treeDensity: 0.85,
    windBias: 0.65,
  },
};

export interface QualityConfig {
  id: QualityPresetId;
  label: string;
  pixelRatioCap: number;
  shadowMapSize: number;
  enableShadows: boolean;
  enablePostProcessing: boolean;
  enableSSAO: boolean;
  enablePlanarReflection: boolean;
  reflectionScale: number;
  enableGodRays: boolean;
  enableMotionBlur: boolean;
  enableParticles: boolean;
  chunksAhead: number;
}

export const QUALITY_PRESETS: Record<QualityPresetId, QualityConfig> = {
  low: {
    id: 'low',
    label: 'Low',
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    enableShadows: false,
    enablePostProcessing: false,
    enableSSAO: false,
    enablePlanarReflection: false,
    reflectionScale: 0.25,
    enableGodRays: false,
    enableMotionBlur: false,
    enableParticles: false,
    chunksAhead: 9,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    pixelRatioCap: 1.25,
    shadowMapSize: 1024,
    enableShadows: true,
    enablePostProcessing: true,
    enableSSAO: false,
    enablePlanarReflection: false,
    reflectionScale: 0.35,
    enableGodRays: true,
    enableMotionBlur: false,
    enableParticles: true,
    chunksAhead: 12,
  },
  high: {
    id: 'high',
    label: 'High',
    pixelRatioCap: 1.75,
    shadowMapSize: 2048,
    enableShadows: true,
    enablePostProcessing: true,
    enableSSAO: true,
    enablePlanarReflection: true,
    reflectionScale: 0.5,
    enableGodRays: true,
    enableMotionBlur: true,
    enableParticles: true,
    chunksAhead: 14,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
    enableShadows: true,
    enablePostProcessing: true,
    enableSSAO: true,
    enablePlanarReflection: true,
    reflectionScale: 0.65,
    enableGodRays: true,
    enableMotionBlur: true,
    enableParticles: true,
    chunksAhead: 16,
  },
};

export const RADIO_LABELS: Record<RadioStationId, string> = {
  off: 'Off',
  ambient: 'Ambient',
  lofi: 'Lo-Fi',
  classical: 'Classical',
};

export const QUALITY_ORDER: ReadonlyArray<QualityPresetId> = ['low', 'medium', 'high', 'ultra'];
export const SEASON_ORDER: ReadonlyArray<SeasonId> = ['spring', 'summer', 'autumn', 'winter'];
export const CAR_ORDER: ReadonlyArray<CarModelId> = ['estate', 'ev', 'roadster'];
export const PAINT_ORDER: ReadonlyArray<PaintId> = ['terracotta', 'sage', 'fjord', 'ochre', 'plum', 'ivory'];
export const RADIO_ORDER: ReadonlyArray<RadioStationId> = ['off', 'ambient', 'lofi', 'classical'];
