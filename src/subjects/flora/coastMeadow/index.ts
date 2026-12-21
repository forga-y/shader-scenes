import * as THREE from 'three';
import { displayColor } from '../shared/display';
import { getBreezeTexture } from '../shared/windField';
import { COAST_SEA_LEVEL, coastHeight, buildCoastBlades, buildCoastBladeGeometry, buildCoastTerrainGeometry, shoreZ } from './geometry';
import { COAST_BLADE_FRAGMENT, COAST_BLADE_VERTEX, COAST_SOIL_HEAD, COAST_SOIL_PATTERN } from './shaders';

/**
 * 海岸草甸（物理主体 + 场层草浪）。
 *
 * 沙丘-海岸-浅海连续地形（顶点色随配色重绘 + 湿润地表细节）与约 11 万片
 * 四层三节草叶。风由远海向草甸传播：`frontZ` 是风到达的世界 z 前沿，
 * 波前按根位置延后相位；云隙暖光只通过 `lightTarget / lightEnergy` 进入，
 * 不存任何时间状态，p=0 与 p=1 逐项相等。
 */

export interface CoastMeadowPalette {
  grassRoot: string;
  grassTip: string;
  grassDry: string;
  soil: string;
  sand: string;
  wetSand: string;
  ambient: string;
  sun: string;
  fog: string;
}

export const DEFAULT_COAST_MEADOW_PALETTE: CoastMeadowPalette = {
  grassRoot: '#2f3c33',
  grassTip: '#6f7554',
  grassDry: '#8c825e',
  soil: '#343a30',
  sand: '#57534a',
  wetSand: '#4a4a43',
  ambient: '#cfd9e2',
  sun: '#f2c98a',
  fog: '#a9b6bd',
};

/** 地面尾迹场数据：由场景提供的 wakeField，subjects 不依赖 effects */
export interface CoastMeadowWakeInput {
  texture: THREE.Texture;
  origin: readonly [number, number];
  span: number;
}

export interface CoastMeadowState {
  /** 闭环风相位（p · 2π · 3） */
  phase: number;
  wind: number;
  /** 风到达前沿的世界 z：根 z 小于前沿的草才完全响应 */
  frontZ: number;
  /** 云隙暖光落点（世界 xz）与光池半径 / 强度 */
  lightTarget: readonly [number, number];
  lightRadius: number;
  lightEnergy: number;
  reducedMotion: boolean;
  wake?: CoastMeadowWakeInput;
}

export interface CoastMeadowSubject {
  object: THREE.Group;
  /** 海平面高度（世界 y） */
  readonly seaLevel: number;
  /** 世界坐标地面高度（海平面为 seaLevel，浅海低于海平面） */
  heightAt(x: number, z: number): number;
  /** 海岸线世界 z（该 x 处） */
  shoreAt(x: number): number;
  update(state: CoastMeadowState): void;
  applyPalette(palette: Partial<CoastMeadowPalette>): void;
  dispose(): void;
}

export interface CoastMeadowOptions {
  palette?: Partial<CoastMeadowPalette>;
  detail?: number;
  /** 共享环境贴图；显式赋给材质，否则 envMapIntensity 会被 scene.environmentIntensity 覆盖 */
  envMap?: THREE.Texture;
}

type RGB = [number, number, number];

function hexRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 按高度/离岸距离把地表画成草甸土、沙丘沙与近岸湿沙（显示域混色后解码到线性） */
function paintTerrain(positions: Float32Array, palette: CoastMeadowPalette, out: Float32Array): void {
  const soil = hexRgb(palette.soil);
  const sand = hexRgb(palette.sand);
  const wet = hexRgb(palette.wetSand);
  const moss = mixRgb(soil, hexRgb(palette.grassRoot), 0.55);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const shore = shoreZ(x);
    const d = z - shore;
    const above = y - COAST_SEA_LEVEL;
    const n1 = Math.sin(x * 0.35 + z * 0.31 + Math.sin(z * 0.23 + x * 0.11) * 1.7);
    const n2 = Math.sin(x * 1.13 - z * 1.07 + 2.3);
    // 海岸带与沙丘高处偏沙，草甸腹地偏土与暗苔
    // 沙滩带扩到离岸 6m：草线以下有一段可见的湿沙缓坡，不再是从草直接掉进黑崖
    const beach = 1 - smooth(0.05, 6.0, d);
    const dune = smooth(0.7, 1.7, above) * 0.45;
    const mossT = smooth(-0.2, 0.7, n1) * 0.5;
    const tone = 0.86 + 0.14 * n1 + 0.07 * n2;
    let col = mixRgb(soil, moss, mossT);
    col = mixRgb(col, sand, Math.min(1, beach * 0.92 + dune * 0.6));
    const wetT = Math.min(1, 1 - smooth(0.0, 0.5, above));
    col = mixRgb(col, wet, wetT * 0.7);
    const k = i;
    out[k] = Math.pow(Math.max(0, col[0] * tone), 2.2);
    out[k + 1] = Math.pow(Math.max(0, col[1] * tone), 2.2);
    out[k + 2] = Math.pow(Math.max(0, col[2] * tone), 2.2);
  }
}

export function createCoastMeadowSubject(options: CoastMeadowOptions = {}): CoastMeadowSubject {
  const palette: CoastMeadowPalette = { ...DEFAULT_COAST_MEADOW_PALETTE, ...options.palette };
  const detail = options.detail ?? 1;
  const object = new THREE.Group();
  object.name = 'coast-meadow';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // ---- 地形 ----
  const groundGeometry = buildCoastTerrainGeometry();
  const positionAttr = groundGeometry.getAttribute('position') as THREE.BufferAttribute;
  const colorAttr = new THREE.BufferAttribute(new Float32Array(positionAttr.count * 3), 3);
  groundGeometry.setAttribute('color', colorAttr);
  paintTerrain(positionAttr.array as Float32Array, palette, colorAttr.array as Float32Array);

  const soilMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.93,
    metalness: 0,
    envMap: options.envMap ?? null,
    envMapIntensity: 0.12,
  });
  soilMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCoastXZ;\nvarying float vCoastY;')
      .replace(
        '#include <begin_vertex>',
        // vCoastY 存「高于海平面的米数」，使 chWet 湿润压暗只作用在潮线附近而非整片低地
        '#include <begin_vertex>\n  vCoastXZ = position.xz;\n  vCoastY = position.y + 0.9;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COAST_SOIL_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COAST_SOIL_PATTERN}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  // 近岸湿沙不受环境光影响的自发光提亮：低光下仍能读出沙滩，避免黑崖
  float strandLight = 1.0 - smoothstep(0.0, 0.9, vCoastY);
  totalEmissiveRadiance += vec3(0.038, 0.037, 0.033) * strandLight;`,
      );
  };
  soilMaterial.customProgramCacheKey = () => 'coast-meadow-soil-v1';
  const ground = new THREE.Mesh(groundGeometry, soilMaterial);
  ground.name = 'coast-terrain';
  object.add(ground);
  geometries.push(groundGeometry);
  materials.push(soilMaterial);

  // ---- 草叶 ----
  const neutralWake = new THREE.DataTexture(new Uint8Array([128, 128]), 1, 1, THREE.RGFormat);
  neutralWake.unpackAlignment = 1;
  neutralWake.needsUpdate = true;
  const wakeUniforms = {
    uWakeMap: { value: neutralWake as THREE.Texture },
    uWakeOrigin: { value: new THREE.Vector2(0, 0) },
    uWakeSpan: { value: 1 },
  };
  const grassUniforms = {
    uWind: { value: 0 },
    uPhase: { value: 0 },
    uFrontZ: { value: 0 },
    uGrassRoot: { value: displayColor(palette.grassRoot) },
    uGrassTip: { value: displayColor(palette.grassTip) },
    uGrassDry: { value: displayColor(palette.grassDry) },
    uAmbient: { value: displayColor(palette.ambient) },
    uLightColor: { value: displayColor(palette.sun) },
    uLightTarget: { value: new THREE.Vector2(0, -36) },
    uLightRadius: { value: 8 },
    uLightEnergy: { value: 0 },
    uHazeColor: { value: displayColor(palette.fog) },
    uWindMap: { value: getBreezeTexture() },
    ...wakeUniforms,
  };
  const grassMaterial = new THREE.ShaderMaterial({
    uniforms: grassUniforms,
    vertexShader: COAST_BLADE_VERTEX,
    fragmentShader: COAST_BLADE_FRAGMENT,
    side: THREE.DoubleSide,
    fog: false,
  });
  const blades = buildCoastBlades(detail);
  const grassGeometry = buildCoastBladeGeometry(blades);
  const grass = new THREE.Mesh(grassGeometry, grassMaterial);
  grass.name = 'coast-grass';
  grass.frustumCulled = false;
  grass.renderOrder = 1;
  object.add(grass);
  geometries.push(grassGeometry);
  materials.push(grassMaterial);

  // 共享风场贴图已在上面绑定到 uWindMap

  return {
    object,
    seaLevel: COAST_SEA_LEVEL,
    heightAt: (x: number, z: number): number => coastHeight(x, z),
    shoreAt: (x: number): number => shoreZ(x),
    update(state: CoastMeadowState): void {
      const wind = state.reducedMotion ? state.wind * 0.55 : state.wind;
      grassUniforms.uWind.value = wind;
      grassUniforms.uPhase.value = state.phase;
      grassUniforms.uFrontZ.value = state.frontZ;
      grassUniforms.uLightTarget.value.set(state.lightTarget[0], state.lightTarget[1]);
      grassUniforms.uLightRadius.value = state.lightRadius;
      grassUniforms.uLightEnergy.value = state.lightEnergy;
      const wake = state.wake;
      wakeUniforms.uWakeMap.value = wake?.texture ?? neutralWake;
      if (wake) {
        wakeUniforms.uWakeOrigin.value.set(wake.origin[0], wake.origin[1]);
        wakeUniforms.uWakeSpan.value = wake.span;
      }
    },
    applyPalette(next: Partial<CoastMeadowPalette>): void {
      Object.assign(palette, next);
      displayColor(palette.grassRoot, grassUniforms.uGrassRoot.value);
      displayColor(palette.grassTip, grassUniforms.uGrassTip.value);
      displayColor(palette.grassDry, grassUniforms.uGrassDry.value);
      displayColor(palette.ambient, grassUniforms.uAmbient.value);
      displayColor(palette.sun, grassUniforms.uLightColor.value);
      displayColor(palette.fog, grassUniforms.uHazeColor.value);
      paintTerrain(positionAttr.array as Float32Array, palette, colorAttr.array as Float32Array);
      colorAttr.needsUpdate = true;
    },
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      neutralWake.dispose();
      object.clear();
    },
  };
}
