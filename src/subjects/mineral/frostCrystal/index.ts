import * as THREE from 'three';
import {
  createFrostCrystalGeometry,
  createFrostPlateGeometry,
  type CrystalSpec,
} from './geometry';
export type { CrystalHabit, CrystalMaterialKind, CrystalSpec } from './geometry';
export type { FrostCrystalPalette } from './shaders';
import {
  CRYSTAL_FRAGMENT,
  CRYSTAL_VERTEX,
  DEFAULT_FROST_CRYSTAL_PALETTE,
  type FrostCrystalPalette,
  type FrostCrystalUniforms,
} from './shaders';

/**
 * 冰晶主体（物理主体）：多株六角枝晶共用一份实例化几何与着色器。
 *
 * 形态与出生时刻在 `geometry.ts` 里由固定种子一次生成；本工厂只负责材质、
 * 调色与逐帧写入进度 / 破晓 / 霜量。场景拿到的是「一整个晶体群落」。
 */

export interface FrostCrystalSubjectOptions {
  specs: CrystalSpec[];
  palette?: Partial<FrostCrystalPalette>;
  fogDensity?: number;
  /** 冷侧逆光方向（表面 → 光源，世界空间） */
  keyDirection?: [number, number, number];
  /** 破晓暖光方向（表面 → 光源，世界空间） */
  warmDirection?: [number, number, number];
  renderOrder?: number;
}

export interface FrostCrystalFrame {
  /** 全片归一化进度 0..1 */
  progress: number;
  /** 破晓强度 0..1 */
  dawn: number;
  /** 霜量倍率（默认 1） */
  frost?: number;
}

export interface FrostCrystalSubject {
  readonly object: THREE.Group;
  readonly count: number;
  update(frame: FrostCrystalFrame): void;
  setPalette(palette: Partial<FrostCrystalPalette>): void;
  setFogDensity(density: number): void;
  setLightDirections(key: THREE.Vector3, warm: THREE.Vector3): void;
  dispose(): void;
}

export function createFrostCrystalSubject(options: FrostCrystalSubjectOptions): FrostCrystalSubject {
  const palette: FrostCrystalPalette = { ...DEFAULT_FROST_CRYSTAL_PALETTE, ...options.palette };
  const { geometry, count } = createFrostCrystalGeometry(options.specs);
  const plates = createFrostPlateGeometry(options.specs);

  const uniforms: FrostCrystalUniforms = {
    uProgress: { value: 0 },
    uDawn: { value: 0 },
    uFrostAmt: { value: 1 },
    uFogDensity: { value: options.fogDensity ?? 0.012 },
    uKeyDir: { value: new THREE.Vector3(...(options.keyDirection ?? [-0.55, 0.48, -0.42])).normalize() },
    uWarmDir: { value: new THREE.Vector3(...(options.warmDirection ?? [0.35, 0.06, -0.93])).normalize() },
    uIce: { value: new THREE.Color(palette.ice) },
    uSilver: { value: new THREE.Color(palette.silver) },
    uFrost: { value: new THREE.Color(palette.frost) },
    uDeep: { value: new THREE.Color(palette.deep) },
    uMist: { value: new THREE.Color(palette.mist) },
    uWarm: { value: new THREE.Color(palette.warm) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CRYSTAL_VERTEX,
    fragmentShader: CRYSTAL_FRAGMENT,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
    fog: false,
  });

  const baseOrder = options.renderOrder ?? 1;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'frost-crystal-field';
  mesh.frustumCulled = false;
  mesh.renderOrder = baseOrder;

  // 晶核是阶状多面体，单独一份实例几何，与枝晶共用材质与进度
  const plateMesh = new THREE.Mesh(plates.geometry, material);
  plateMesh.name = 'frost-crystal-nuclei';
  plateMesh.frustumCulled = false;
  plateMesh.renderOrder = baseOrder - 0.5;

  const group = new THREE.Group();
  group.name = 'frost-crystal-subject';
  if (plates.count > 0) group.add(plateMesh);
  group.add(mesh);

  return {
    object: group,
    count: count + plates.count,
    update(frame) {
      uniforms.uProgress.value = frame.progress;
      uniforms.uDawn.value = frame.dawn;
      uniforms.uFrostAmt.value = frame.frost ?? 1;
    },
    setPalette(next) {
      Object.assign(palette, next);
      uniforms.uIce.value.set(palette.ice);
      uniforms.uSilver.value.set(palette.silver);
      uniforms.uFrost.value.set(palette.frost);
      uniforms.uDeep.value.set(palette.deep);
      uniforms.uMist.value.set(palette.mist);
      uniforms.uWarm.value.set(palette.warm);
    },
    setFogDensity(density) {
      uniforms.uFogDensity.value = density;
    },
    setLightDirections(key, warm) {
      uniforms.uKeyDir.value.copy(key).normalize();
      uniforms.uWarmDir.value.copy(warm).normalize();
    },
    dispose() {
      geometry.dispose();
      plates.geometry.dispose();
      material.dispose();
    },
  };
}
