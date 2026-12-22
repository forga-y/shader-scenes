import * as THREE from 'three';
import { displayColor } from '../shared/display';
import { noise2 } from '../shared/terrain';
import { getBreezeTexture } from '../shared/windField';
import { COAST_SEA_LEVEL, coastDist, coastHeight, buildCoastBlades, buildCoastBladeGeometry, buildCoastTerrainGeometry, shoreZ } from './geometry';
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
  /** 常驻余辉（0..1）：独立于光池的暖调环境光，潮线侧更亮 */
  afterglow?: number;
  reducedMotion: boolean;
  /** 绘制缓冲高度（像素），用于把不足 1px 的叶宽展宽并配合 alphaToCoverage 抗闪；0/省略关闭 */
  viewportHeight?: number;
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

/** 按高度/离岸距离把地表画成草毯、沙丘沙与近岸湿沙（显示域混色后解码到线性） */
function paintTerrain(positions: Float32Array, palette: CoastMeadowPalette, out: Float32Array): void {
  const soil = hexRgb(palette.soil);
  const sand = hexRgb(palette.sand);
  const wet = hexRgb(palette.wetSand);
  const grassRoot = hexRgb(palette.grassRoot);
  const grassTip = hexRgb(palette.grassTip);
  const grassDry = hexRgb(palette.grassDry);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const d = coastDist(x, z);
    const above = y - COAST_SEA_LEVEL;
    // 草色斑块用值噪声分层（大块 ~18m / 草丛 ~5m / 枯草 ~10m）；
    // 不用正弦：正弦干涉会在地表留下规则菱形格纹，俯瞰时很显眼
    const patch = noise2(x * 0.055 + 1.7, z * 0.055 + 4.3);
    const clump = noise2(x * 0.18 + 7.1, z * 0.18 + 2.9);
    const dryPatch = noise2(x * 0.1 + 5.5, z * 0.1 + 8.2);
    // 海岸带与沙丘高处偏沙，草甸腹地偏草
    // 沙滩带扩到离岸 6m：草线以下有一段可见的湿沙缓坡，不再是从草直接掉进黑崖
    const beach = 1 - smooth(0.05, 6.0, d);
    // 沙丘顶留一层沙色：丘顶只有短草，俯瞰时丘脊才读得出起伏
    const dune = smooth(0.7, 1.7, above) * 0.3;
    const tone = 0.9 + 0.1 * patch + 0.06 * clump;
    // 草甸腹地画成"草毯"（根 → 叶尖 → 枯草的平均色 + 土色斑块），而不是暗土：
    // 草叶是竖直薄片，俯视时几乎侧对镜头，二十万片在平面上也只覆盖约 9% 面积；
    // 地表若仍是暗土，拉远 / 俯瞰时整座岛会读成一块没有草的光板。
    const grassBase = mixRgb(grassRoot, grassTip, 0.4 + 0.24 * patch + 0.12 * clump);
    let col = mixRgb(grassBase, grassDry, smooth(0.15, 0.9, dryPatch) * 0.22);
    col = mixRgb(col, soil, 0.1 + 0.14 * smooth(-0.1, 0.6, -patch - clump * 0.5));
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
  soilMaterial.customProgramCacheKey = () => 'coast-meadow-soil-v2';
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
    uPixelHeight: { value: 0 },
    uGrassRoot: { value: displayColor(palette.grassRoot) },
    uGrassTip: { value: displayColor(palette.grassTip) },
    uGrassDry: { value: displayColor(palette.grassDry) },
    uAmbient: { value: displayColor(palette.ambient) },
    uLightColor: { value: displayColor(palette.sun) },
    uLightTarget: { value: new THREE.Vector2(0, -36) },
    uLightRadius: { value: 8 },
    uLightEnergy: { value: 0 },
    uAfterglow: { value: 0 },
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
    // 亚像素叶宽按 vCoverage 写入 alpha，由 4×MSAA 的 alpha-to-coverage 还原覆盖率
    alphaToCoverage: true,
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
      grassUniforms.uAfterglow.value = state.afterglow ?? 0;
      grassUniforms.uPixelHeight.value = state.viewportHeight ?? 0;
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
