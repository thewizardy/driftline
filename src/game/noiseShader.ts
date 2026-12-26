import * as THREE from 'three';

/**
 * Shared GLSL chunks for world-space layered procedural noise (big soft patches + fine grain,
 * zero tiling) and sun-tinted volumetric height fog (thicker near the ground, forward-scattered).
 */

export const GLSL_NOISE_LIB = /* glsl */ `
float driftHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float driftValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = driftHash21(i);
  float b = driftHash21(i + vec2(1.0, 0.0));
  float c = driftHash21(i + vec2(0.0, 1.0));
  float d = driftHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Multi-octave fBM with rotation per octave so zero axis-aligned tiling appears
float driftFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    sum += amp * driftValueNoise(p);
    p = rot * p * 2.04 + vec2(17.3, -9.1);
    amp *= 0.48;
  }
  return sum;
}
`;

export interface HeightFogUniforms {
  uSunDir: { value: { x: number; y: number; z: number } };
  uSunTint: { value: { r: number; g: number; b: number } };
  uFogHeightBase: { value: number };
  uFogHeightFalloff: { value: number };
  uFogHeightDensity: { value: number };
  uFogColorLinear: { value: { r: number; g: number; b: number } };
}

/**
 * Injects world-space layered noise breakup AND sun-tinted volumetric height fog
 * into any MeshStandardMaterial / MeshPhysicalMaterial via onBeforeCompile.
 */
export function applyNoiseAndHeightFog(
  material: THREE.MeshStandardMaterial,
  sharedUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uSunTint: { value: THREE.Color };
    uFogHeightBase: { value: number };
    uFogHeightFalloff: { value: number };
    uFogHeightDensity: { value: number };
    uFogColorLinear: { value: THREE.Color };
  },
  options: {
    macroScale: number;
    fineScale: number;
    colorBreakup: number;
    roughBreakup?: number;
    key: string;
  },
): void {
  material.customProgramCacheKey = () => `drift-noise-hfog-${options.key}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunTint = sharedUniforms.uSunTint;
    shader.uniforms.uFogHeightBase = sharedUniforms.uFogHeightBase;
    shader.uniforms.uFogHeightFalloff = sharedUniforms.uFogHeightFalloff;
    shader.uniforms.uFogHeightDensity = sharedUniforms.uFogHeightDensity;
    shader.uniforms.uFogColorLinear = sharedUniforms.uFogColorLinear;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDriftWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 driftWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          driftWp = instanceMatrix * driftWp;
        #endif
        vDriftWorldPos = ( modelMatrix * driftWp ).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${GLSL_NOISE_LIB}
        varying vec3 vDriftWorldPos;
        uniform vec3 uSunDir;
        uniform vec3 uSunTint;
        uniform float uFogHeightBase;
        uniform float uFogHeightFalloff;
        uniform float uFogHeightDensity;
        uniform vec3 uFogColorLinear;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float dMacro = driftFbm(vDriftWorldPos.xz * ${options.macroScale.toFixed(5)});
        float dFine = driftValueNoise(vDriftWorldPos.xz * ${options.fineScale.toFixed(4)} + vDriftWorldPos.y * 0.45);
        float dBreak = (dMacro - 0.5) * 1.4 + (dFine - 0.5) * 0.65;
        diffuseColor.rgb *= clamp(1.0 + dBreak * ${options.colorBreakup.toFixed(3)}, 0.72, 1.28);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        ${
          options.roughBreakup
            ? `float rNoise = driftValueNoise(vDriftWorldPos.xz * 0.14);
               roughnessFactor = clamp(roughnessFactor + (rNoise - 0.5) * ${options.roughBreakup.toFixed(3)}, 0.04, 1.0);`
            : ''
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
}
