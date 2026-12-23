import * as THREE from 'three';
import { buildFrostFrond, type FrostBranch } from './habits';

/**
 * 羽状霜枝几何编译（确定性）。
 *
 * 形态语法在 `habits.ts`：单套羽状枝晶规则——蜿蜒主轴 + 羽状包络的一级羽枝 +
 * 三级微刺，侧枝出生由母枝尖端到达时间反解。本文件把每条枝编译成「一整条连续
 * 弯曲的贴面柳叶晶膜带」实例（带中央脊线、沿弧长渐细收尖），不再把一条枝拆成
 * 短段棱柱，因此微距下没有分段接缝或折纸三角。
 *
 * 生长不是逐帧模拟：每条枝在生成时就被分配「霜枝出生进度、生长时长、枝内出生
 * 时刻、枝内生长时长」，播放 / 回滚 / 任意跳转只改一个全局进度 uniform，因此
 * 同进度必得同帧。种子固定，结构永不重跑。
 */

export type CrystalMaterialKind = 0 | 1 | 2 | 3;

export interface CrystalSpec {
  seed: number;
  /** 霜枝成核中心（世界坐标） */
  center: [number, number, number];
  /** 晶面朝向（欧拉角，度，XYZ 顺序） */
  rotation: [number, number, number];
  /** 主轴总长度（世界单位） */
  radius: number;
  /** 主轴基部半宽（世界单位，远小于 length，呈细晶膜） */
  thickness: number;
  /** 厚度 / 宽度比：沿晶面法线压扁晶膜 */
  flatness: number;
  /** 材质：0 透明冰 / 1 霜化冰 / 2 霜晶结构 / 3 前景剪影 */
  material: CrystalMaterialKind;
  /** 全片进度中的出生时刻与生长时长（0..1 进度单位） */
  birth: number;
  growDuration: number;
  /** 从成核点扇出的主轴数量，默认 1 */
  arms?: number;
  /** 多主轴扇形张角（弧度），默认 0 */
  spread?: number;
  /** 主轴蜿蜒幅度，默认 0.16 */
  curve?: number;
  /** 羽枝密度倍率，默认 1 */
  detail?: number;
  /** 枝面整体霜量 0..1 */
  frost?: number;
  /** 额外的空气透视（远景剪影用 0..1） */
  haze?: number;
  /** 是否省去三级微刺（远晶剪影省面数） */
  coarse?: boolean;
  /** 仅作焦外剪影的软枝，与 material 3 配合 */
  soft?: boolean;
}

/**
 * 单位屋脊晶膜带：沿 +Z 从 0 到 1，共 18 环；每环 3 顶点——
 * 左薄刃 (-1,0)、中央脊线 (0,1)、右薄刃 (1,0)。上表面两片斜面法线
 * 分别朝左上 / 右上，逆光下中脊两侧受光不同，自然出现银白棱缘。
 * position.x 是面内横向比例，position.y 是法线厚度比例，position.z 是沿枝弧长。
 */
function createRibbonGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const rings = 18;
  const tri = (a: number[], b: number[], c: number[]): void => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  };
  const section = (z: number): number[][] => [
    [-1, 0, z],
    [0, 1, z],
    [1, 0, z],
  ];
  for (let i = 0; i < rings; i += 1) {
    const a = section(i / rings);
    const b = section((i + 1) / rings);
    // 左斜面：左刃 → 中脊；右斜面：中脊 → 右刃（绕序保证法线朝 +Y 脊面）
    tri(a[0], b[0], b[1]); tri(a[0], b[1], a[1]);
    tri(a[1], b[1], b[2]); tri(a[1], b[2], a[2]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

export interface FrostCrystalGeometry {
  geometry: THREE.InstancedBufferGeometry;
  count: number;
}

/**
 * 把多株霜枝规格编译成一份实例化几何。
 * 每条枝 = 一个实例：原点 / 轴向 / 面内横向 / 长度半径 / 出生与生长 / 材质雾量 / 蜿蜒。
 * `depth` 编码进 aGrow.z（0 主轴 / 1 一级羽枝 / 2 三级微刺），供着色器区分亮度与微结构。
 */
export function createFrostCrystalGeometry(specs: CrystalSpec[]): FrostCrystalGeometry {
  const base = createRibbonGeometry();
  const origins: number[] = [];
  const axes: number[] = [];
  const sides: number[] = [];
  const dims: number[] = [];
  const growth: number[] = [];
  const extra: number[] = [];
  const depthAttr: number[] = [];
  const bends: number[] = [];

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

    const branches: FrostBranch[] = buildFrostFrond(spec);
    for (const branch of branches) {
      vec.set(branch.x0, branch.y0, 0).applyMatrix4(matrix).add(center);
      origins.push(vec.x, vec.y, vec.z);
      vec.set(Math.cos(branch.dir), Math.sin(branch.dir), 0).applyMatrix4(matrix).normalize();
      axes.push(vec.x, vec.y, vec.z);
      vec.set(-Math.sin(branch.dir), Math.cos(branch.dir), 0).applyMatrix4(matrix).normalize();
      sides.push(vec.x, vec.y, vec.z);
      dims.push(branch.length, branch.radius, spec.birth, spec.growDuration);
      growth.push(branch.birth, branch.grow, branch.depth, branch.tone);
      extra.push(spec.material, flatness, frost, haze);
      depthAttr.push(branch.depth);
      // 蜿蜒幅度不随旋转改变（面内量），取幅度与频率、相位
      bends.push(branch.bend[0], branch.bend[1], branch.bend[2]);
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
  geometry.setAttribute('aDepth', new THREE.InstancedBufferAttribute(new Float32Array(depthAttr), 1));
  geometry.setAttribute('aBend', new THREE.InstancedBufferAttribute(new Float32Array(bends), 3));
  geometry.instanceCount = dims.length / 4;
  base.dispose();

  return { geometry, count: geometry.instanceCount };
}
