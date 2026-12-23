import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { buildCrystalHabit, habitIndex, type CrystalHabit } from './habits';

export type { CrystalHabit } from './habits';

/**
 * 霜脉枝晶几何编译（确定性）。
 *
 * 形态语法在 `habits.ts`：板 / 针 / 星状枝晶 / 蕨叶 / 粒状雾凇各有自己的分枝规则，
 * 侧枝出生由母枝尖端到达时间推导。本文件只把枝段编译成扁六角棱柱实例几何。
 *
 * 生长不是逐帧模拟：每段枝在生成时就被分配「晶体出生进度、晶体生长时长、
 * 枝内出生时刻、枝内生长时长」，播放 / 回滚 / 任意跳转只改一个全局进度
 * uniform，因此同进度必得同帧。种子固定，结构永不重跑。
 */

export type CrystalMaterialKind = 0 | 1 | 2 | 3;

export interface CrystalSpec {
  seed: number;
  /** 晶体中心（世界坐标） */
  center: [number, number, number];
  /** 晶面朝向（欧拉角，度，XYZ 顺序）：让不同晶体有不同朝向与受光 */
  rotation: [number, number, number];
  /** 枝晶半径（世界单位） */
  radius: number;
  /** 主枝根部半径（世界单位） */
  thickness: number;
  /** 厚度 / 宽度比：沿晶面法线压扁棱柱 */
  flatness: number;
  /** 材质：0 透明冰 / 1 霜化冰 / 2 霜晶结构 */
  material: CrystalMaterialKind;
  /** 晶型：板 / 针 / 星状枝晶 / 蕨叶 / 粒状雾凇，默认星状枝晶 */
  habit?: CrystalHabit;
  /** 全片进度中的出生时刻与生长时长（0..1 进度单位） */
  birth: number;
  growDuration: number;
  /** 主枝数量，默认 6 */
  arms?: number;
  /** 侧枝密度倍率，默认 1 */
  detail?: number;
  /** 枝面整体霜量 0..1 */
  frost?: number;
  /** 额外的空气透视（远景剪影用 0..1） */
  haze?: number;
  /** 是否只生成主枝与一级侧枝（远晶剪影省面数） */
  coarse?: boolean;
  /** 只画一块六角晶片（晶核）：一片沿晶面法线生长的六角棱柱，无枝 */
  plate?: boolean;
}

/** 单位扁六角棱柱：轴向 +Z，长度 1，截面外接圆半径 1（顶点属性 position / normal） */
function createPrismGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const tri = (a: number[], b: number[], c: number[], n: number[]): void => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    normals.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  };
  // 顶点偏移 30°：让一条棱脊（而不是一张平面）朝向晶面法线，枝面呈屋脊状受光
  const ringOffset = Math.PI / 6;
  const ring = (z: number): number[][] =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * TAU + ringOffset;
      return [Math.cos(a), Math.sin(a), z];
    });
  const bottom = ring(0);
  const top = ring(1);
  for (let i = 0; i < 6; i += 1) {
    const j = (i + 1) % 6;
    const am = ((i + 0.5) / 6) * TAU + ringOffset;
    const n = [Math.cos(am), Math.sin(am), 0];
    tri(bottom[i], bottom[j], top[j], n);
    tri(bottom[i], top[j], top[i], n);
  }
  for (let i = 1; i < 5; i += 1) {
    tri(bottom[0], bottom[i + 1], bottom[i], [0, 0, -1]);
    tri(top[0], top[i], top[i + 1], [0, 0, 1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/** 单位阶状六角晶核：沿 +Z 从底环经两级斜棱收到顶尖，面法线逐面不同（真实晶核的多面体） */
function createFacetPlateGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const ring = (z: number, radius: number): number[][] =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * TAU + Math.PI / 6;
      return [Math.cos(a) * radius, Math.sin(a) * radius, z];
    });
  const r0 = ring(0, 1);
  const r1 = ring(0.3, 1);
  const r2 = ring(0.58, 0.62);
  const r3 = ring(0.86, 0.26);
  const apex = [0, 0, 1];
  const tri = (a: number[], b: number[], c: number[]): void => {
    positions.push(...a, ...b, ...c);
  };
  for (let i = 0; i < 6; i += 1) {
    const j = (i + 1) % 6;
    // 侧壁 → 两级斜棱 → 顶尖：每个面都是独立平面，受光各不相同
    tri(r0[i], r0[j], r1[j]); tri(r0[i], r1[j], r1[i]);
    tri(r1[i], r1[j], r2[j]); tri(r1[i], r2[j], r2[i]);
    tri(r2[i], r2[j], r3[j]); tri(r2[i], r3[j], r3[i]);
    tri(r3[i], r3[j], apex);
  }
  for (let i = 1; i < 5; i += 1) tri(r0[0], r0[i + 1], r0[i]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export interface FrostCrystalGeometry {
  geometry: THREE.InstancedBufferGeometry;
  count: number;
}

/**
 * 把多株晶体规格编译成一份实例化几何。
 * 每段枝 = 一个实例：原点 / 轴向 / 面内横向 + 长度半径 / 出生与生长 / 材质与雾量。
 * `plate` 晶核单独由 `createFrostPlateGeometry()` 生成（阶状多面体，不在此处）。
 */
export function createFrostCrystalGeometry(specs: CrystalSpec[]): FrostCrystalGeometry {
  const base = createPrismGeometry();
  const origins: number[] = [];
  const axes: number[] = [];
  const sides: number[] = [];
  const dims: number[] = [];
  const growth: number[] = [];
  const extra: number[] = [];
  const habits: number[] = [];

  const euler = new THREE.Euler();
  const matrix = new THREE.Matrix4();
  const vec = new THREE.Vector3();

  for (const spec of specs) {
    euler.set(
      THREE.MathUtils.degToRad(spec.rotation[0]),
      THREE.MathUtils.degToRad(spec.rotation[1]),
      THREE.MathUtils.degToRad(spec.rotation[2]),
      'XYZ',
    );
    matrix.makeRotationFromEuler(euler);
    const center = new THREE.Vector3(spec.center[0], spec.center[1], spec.center[2]);
    const flatness = spec.flatness;
    const frost = spec.frost ?? 0.4;
    const haze = spec.haze ?? 0;

    if (spec.plate) continue;

    const branches = buildCrystalHabit(spec);
    const habit = habitIndex(spec.habit);

    for (const branch of branches) {
      // 枝基点在晶面内的局部坐标 → 世界坐标
      vec.set(branch.x0, branch.y0, 0).applyMatrix4(matrix).add(center);
      origins.push(vec.x, vec.y, vec.z);
      // 轴向与面内横向
      vec.set(Math.cos(branch.dir), Math.sin(branch.dir), 0).applyMatrix4(matrix).normalize();
      axes.push(vec.x, vec.y, vec.z);
      vec.set(-Math.sin(branch.dir), Math.cos(branch.dir), 0).applyMatrix4(matrix).normalize();
      sides.push(vec.x, vec.y, vec.z);
      dims.push(branch.length, branch.radius, spec.birth, spec.growDuration);
      growth.push(branch.birth, branch.grow, branch.depth, branch.tone);
      extra.push(spec.material, flatness, frost, haze);
      habits.push(habit);
    }
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  geometry.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origins), 3));
  geometry.setAttribute('aAxis', new THREE.InstancedBufferAttribute(new Float32Array(axes), 3));
  geometry.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(sides), 3));
  geometry.setAttribute('aDims', new THREE.InstancedBufferAttribute(new Float32Array(dims), 4));
  geometry.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(growth), 4));
  geometry.setAttribute('aExtra', new THREE.InstancedBufferAttribute(new Float32Array(extra), 4));
  geometry.setAttribute('aHabit', new THREE.InstancedBufferAttribute(new Float32Array(habits), 1));
  geometry.instanceCount = dims.length / 4;
  base.dispose();

  return { geometry, count: geometry.instanceCount };
}

/** 把 `plate: true` 的晶核规格编译成阶状多面体实例几何（与枝晶共用同一份着色器） */
export function createFrostPlateGeometry(specs: CrystalSpec[]): FrostCrystalGeometry {
  const base = createFacetPlateGeometry();
  const origins: number[] = [];
  const axes: number[] = [];
  const sides: number[] = [];
  const dims: number[] = [];
  const growth: number[] = [];
  const extra: number[] = [];
  const habits: number[] = [];
  const euler = new THREE.Euler();
  const matrix = new THREE.Matrix4();
  const vec = new THREE.Vector3();

  for (const spec of specs) {
    if (!spec.plate) continue;
    euler.set(
      THREE.MathUtils.degToRad(spec.rotation[0]),
      THREE.MathUtils.degToRad(spec.rotation[1]),
      THREE.MathUtils.degToRad(spec.rotation[2]),
      'XYZ',
    );
    matrix.makeRotationFromEuler(euler);
    const center = new THREE.Vector3(...spec.center);
    origins.push(center.x, center.y, center.z);
    vec.set(0, 0, 1).applyMatrix4(matrix).normalize();
    axes.push(vec.x, vec.y, vec.z);
    vec.set(1, 0, 0).applyMatrix4(matrix).normalize();
    sides.push(vec.x, vec.y, vec.z);
    dims.push(spec.thickness, spec.radius, spec.birth, spec.growDuration);
    growth.push(0, 1, -1, 0.5);
    extra.push(spec.material, 1, spec.frost ?? 0.25, spec.haze ?? 0);
    habits.push(0);
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  geometry.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origins), 3));
  geometry.setAttribute('aAxis', new THREE.InstancedBufferAttribute(new Float32Array(axes), 3));
  geometry.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(sides), 3));
  geometry.setAttribute('aDims', new THREE.InstancedBufferAttribute(new Float32Array(dims), 4));
  geometry.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(growth), 4));
  geometry.setAttribute('aExtra', new THREE.InstancedBufferAttribute(new Float32Array(extra), 4));
  geometry.setAttribute('aHabit', new THREE.InstancedBufferAttribute(new Float32Array(habits), 1));
  geometry.instanceCount = dims.length / 4;
  base.dispose();
  return { geometry, count: geometry.instanceCount };
}
