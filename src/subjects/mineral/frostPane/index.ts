import * as THREE from 'three';
import {
  PANE_FRAGMENT,
  PANE_VERTEX,
  type FrostPanePalette,
  type FrostPaneUniforms,
} from './shaders';

/**
 * 冻面主体：位于主体后方的巨大六角霜化冰板。
 * 它既是开场微距的「冷面」，也是枝晶生长的基底；凝华场从冷边 / 划痕种子推进。
 */

export interface FrostPaneSeed {
  /** 冻面平面坐标 x */
  x: number;
  /** 冻面平面坐标 y */
  y: number;
  /** 归一化出生进度 */
  birth: number;
  /** 生长半径（世界单位） */
  radius: number;
}

export const MAX_FROST_PANE_SEEDS = 12;

const DEFAULT_FROST_PANE_SEEDS: FrostPaneSeed[] = [
  { x: -0.55, y: 0.35, birth: 0.055, radius: 1.6 },
  { x: -5.4, y: 2.8, birth: 0.16, radius: 2.1 },
  { x: 5.2, y: 3.1, birth: 0.2, radius: 2.0 },
  { x: -5.6, y: -2.4, birth: 0.28, radius: 2.3 },
  { x: 5.6, y: -2.8, birth: 0.34, radius: 2.2 },
  { x: -3.2, y: 4.4, birth: 0.42, radius: 1.8 },
  { x: 3.6, y: 4.3, birth: 0.47, radius: 1.7 },
  { x: -1.6, y: -4.6, birth: 0.54, radius: 2.0 },
  { x: 1.9, y: -4.4, birth: 0.6, radius: 1.9 },
  { x: -4.2, y: 0.3, birth: 0.68, radius: 1.5 },
];

export interface FrostPaneOptions {
  palette: Partial<FrostPanePalette> & Pick<FrostPanePalette, 'ice' | 'silver' | 'frost' | 'deep' | 'mist' | 'warm'>;
  radius?: number;
  thickness?: number;
  position?: [number, number, number];
  fogDensity?: number;
  keyDirection?: [number, number, number];
  warmDirection?: [number, number, number];
  /** 冷光池中心（冻面平面坐标 xy），默认主体枝晶中心 */
  focus?: [number, number];
  /** 基底凝华种子；不传则用默认冷边 / 划痕分布 */
  seeds?: FrostPaneSeed[];
}

export interface FrostPaneFrame {
  progress: number;
  dawn: number;
  frost?: number;
}

export interface FrostPaneSubject {
  readonly object: THREE.Mesh;
  readonly frontZ: number;
  update(frame: FrostPaneFrame): void;
  setPalette(palette: Partial<FrostPanePalette>): void;
  setFogDensity(density: number): void;
  setLightDirections(key: THREE.Vector3, warm: THREE.Vector3): void;
  dispose(): void;
}

export function createFrostPaneSubject(options: FrostPaneOptions): FrostPaneSubject {
  const radius = options.radius ?? 6.5;
  const thickness = options.thickness ?? 0.5;
  const position = options.position ?? [0, 0, -1.4];

  const geometry = new THREE.CylinderGeometry(radius, radius, thickness, 6, 1, false);
  // 圆柱轴 +Y → 晶面法线 +Z，六角形平顶朝上
  geometry.rotateX(Math.PI / 2);

  const seeds = (options.seeds ?? DEFAULT_FROST_PANE_SEEDS).slice(0, MAX_FROST_PANE_SEEDS);
  const seedVectors: THREE.Vector4[] = Array.from(
    { length: MAX_FROST_PANE_SEEDS },
    () => new THREE.Vector4(0, 0, 1, 0),
  );
  seeds.forEach((seed, i) => seedVectors[i].set(seed.x, seed.y, seed.birth, seed.radius));

  const palette: FrostPanePalette = { ...options.palette };
  const uniforms: FrostPaneUniforms = {
    uProgress: { value: 0 },
    uDawn: { value: 0 },
    uFrostAmt: { value: 1 },
    uRadius: { value: radius },
    uFogDensity: { value: options.fogDensity ?? 0.012 },
    uHero: { value: new THREE.Vector2(...(options.focus ?? [-0.55, 0.35])) },
    uSeeds: { value: seedVectors },
    uSeedCount: { value: seeds.length },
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
    vertexShader: PANE_VERTEX,
    fragmentShader: PANE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'frost-pane';
  mesh.position.set(position[0], position[1], position[2]);
  mesh.renderOrder = 0;

  return {
    object: mesh,
    frontZ: position[2] + thickness / 2,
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
      material.dispose();
    },
  };
}
