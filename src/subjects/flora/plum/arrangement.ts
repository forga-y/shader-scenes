import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU } from '../../../utils/math';
import type { FlowerLightRig } from '../shared/lightRig';
import { createPlumBlossomGeometry } from './blossom';
import {
  buildPlumBranchGeometry,
  buildPlumStoneGeometry,
  buildPlumVaseGeometry,
} from './hardware';
import {
  applyPlumColors,
  createPlumBlossomMaterial,
  createPlumBranchMaterial,
  createPlumColorUniforms,
  createPlumSharedUniforms,
  createPlumStoneMaterial,
  createStarBranchGlowMaterial,
  createPlumVaseMaterial,
  type PlumColorUniforms,
  type PlumSharedUniforms,
} from './materials';
import {
  PLUM_LANDING_Y,
  buildPlumSkeleton,
  plumLandingPoint,
  type PlumAnchor,
  type PlumSkeleton,
} from './morphology';
import { DEFAULT_PLUM_PALETTE, type PlumFlowerPalette } from './palette';
import { PLUM_STONE_POSITION, PLUM_VASE_POSITION } from './vessel';

/**
 * 一瓶梅：梅瓶 + 岸石 + 梅枝 + 108 朵梅花（真实物体 + 水面镜像倒影）。
 *
 * 每朵花有自己的生命周期（全部由归一化进度解析求值，不存状态）：
 *   attached  [0, releaseAt)                 在枝上（含苞/半开）
 *   falling   [releaseAt, landAt)            整朵离枝、翻卷、加速落向自己正下方的水面落点
 *   floating  [landAt, returnStart)          平躺浮在水面、随涟漪轻漂——花不消失、不沉没；
 *                                            `plum/stars` 在它的倒影位亮起同一朵花的「光」
 *   rising    [returnStart, returnEnd)       从自己漂浮的水面位置盘旋升回枝位，途中重新合拢再打开
 *   attached  [returnEnd, 1]                 回到枝上，与开场状态逐项相等
 *
 * 花本体始终 108 朵（枝上 / 下落 / 水面漂浮 / 归枝），星是花在水里的光，
 * 与已落水的花一一对应，两者同生同灭；不是「花消失后变成星」。
 */

export interface PlumBlossomTiming {
  /** 离枝进度（0..1） */
  releaseAt: number;
  /** fallSpeed=1 时的下落时长（进度） */
  baseFallDur: number;
  /** 离水升空进度 */
  returnStart: number;
  /** 升空归枝时长（进度） */
  riseDur: number;
}

export interface PlumArrangementOptions {
  palette?: PlumFlowerPalette;
  lighting: FlowerLightRig;
  /** 共享的涟漪数组 uniform（与水面效果共用同一份引用） */
  ripples: THREE.IUniform<THREE.Vector4[]>;
  seed?: number;
}

export interface PlumArrangementEnv {
  wet: number;
  starBranch: number;
}

export interface PlumArrangement {
  root: THREE.Group;
  /** 镜像倒影组（scale.y = -1），由场景挂到水面之下 */
  mirrorRoot: THREE.Group;
  anchors: PlumAnchor[];
  skeleton: PlumSkeleton;
  shared: PlumSharedUniforms;
  colors: PlumColorUniforms;
  /** 逐帧更新 108 朵花的位姿（花位与星位无关：花落在自己脚下，星亮在倒影里） */
  update: (
    progress: number,
    timings: PlumBlossomTiming[],
    fallSpeed: number,
    env: PlumArrangementEnv,
  ) => void;
  applyPalette: (palette: PlumFlowerPalette) => void;
  dispose: () => void;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _flatNormal = new THREE.Vector3(0, 1, 0);
const _land = new THREE.Vector3();
const _yaw = new THREE.Quaternion();

export function createPlumArrangement(options: PlumArrangementOptions): PlumArrangement {
  const palette = options.palette ?? DEFAULT_PLUM_PALETTE;
  const seed = options.seed ?? 20260707;
  const skeleton = buildPlumSkeleton(seed);
  const anchors = skeleton.anchors;

  const shared = createPlumSharedUniforms(options.lighting, options.ripples);
  const colors = createPlumColorUniforms(palette);

  const root = new THREE.Group();
  root.name = 'plum-arrangement';

  // ---- 几何 ----
  const branchGeometry = buildPlumBranchGeometry(skeleton.branches);
  const vaseGeometry = buildPlumVaseGeometry();
  const stoneGeometry = buildPlumStoneGeometry();
  const blossomGeometry = createPlumBlossomGeometry();

  // ---- 真实材质 ----
  const branchMat = createPlumBranchMaterial(shared, colors, false);
  const blossomMat = createPlumBlossomMaterial(shared, colors, false);
  const vaseMat = createPlumVaseMaterial(shared, colors, false);
  const stoneMat = createPlumStoneMaterial(shared, colors, false);

  // ---- 镜像材质 ----
  const branchMirrorMat = createPlumBranchMaterial(shared, colors, true);
  const blossomMirrorMat = createPlumBlossomMaterial(shared, colors, true);
  const vaseMirrorMat = createPlumVaseMaterial(shared, colors, true);
  const stoneMirrorMat = createPlumStoneMaterial(shared, colors, true);
  const starBranchMat = createStarBranchGlowMaterial(shared, colors);

  const branchMesh = new THREE.Mesh(branchGeometry, branchMat);
  branchMesh.name = 'plum-branch';
  branchMesh.frustumCulled = false;
  root.add(branchMesh);

  const vaseMesh = new THREE.Mesh(vaseGeometry, vaseMat);
  vaseMesh.name = 'plum-vase';
  vaseMesh.position.copy(PLUM_VASE_POSITION);
  root.add(vaseMesh);

  const stoneMesh = new THREE.Mesh(stoneGeometry, stoneMat);
  stoneMesh.name = 'plum-stone';
  stoneMesh.position.copy(PLUM_STONE_POSITION);
  root.add(stoneMesh);

  // ---- 108 朵梅花：InstancedMesh ----
  const count = anchors.length;
  const blossoms = new THREE.InstancedMesh(blossomGeometry, blossomMat, count);
  blossoms.name = 'plum-blossoms';
  blossoms.frustumCulled = false;
  blossoms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const openAttr = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  openAttr.setUsage(THREE.DynamicDrawUsage);
  blossomGeometry.setAttribute('aOpen', openAttr);
  const warmAttr = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const phaseAttr = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  for (let i = 0; i < count; i += 1) {
    warmAttr.array[i] = anchors[i].warm;
    phaseAttr.array[i] = anchors[i].phase;
  }
  blossomGeometry.setAttribute('aWarm', warmAttr);
  blossomGeometry.setAttribute('aPhase', phaseAttr);
  root.add(blossoms);

  // ---- 镜像组：共享几何与实例矩阵（instanceMatrix 是同一个 BufferAttribute 引用） ----
  const mirrorRoot = new THREE.Group();
  mirrorRoot.name = 'plum-mirror';
  mirrorRoot.scale.set(1, -1, 1);

  const branchMirror = new THREE.Mesh(branchGeometry, branchMirrorMat);
  branchMirror.frustumCulled = false;
  mirrorRoot.add(branchMirror);

  const vaseMirror = new THREE.Mesh(vaseGeometry, vaseMirrorMat);
  vaseMirror.position.copy(PLUM_VASE_POSITION);
  mirrorRoot.add(vaseMirror);

  const stoneMirror = new THREE.Mesh(stoneGeometry, stoneMirrorMat);
  stoneMirror.position.copy(PLUM_STONE_POSITION);
  mirrorRoot.add(stoneMirror);

  const blossomMirror = new THREE.InstancedMesh(blossomGeometry, blossomMirrorMat, count);
  blossomMirror.frustumCulled = false;
  blossomMirror.instanceMatrix = blossoms.instanceMatrix;
  mirrorRoot.add(blossomMirror);

  // 星枝辉光：倒影里的枝骨架，加法发光（星枝成形时点亮）
  const starBranchMesh = new THREE.Mesh(branchGeometry, starBranchMat);
  starBranchMesh.frustumCulled = false;
  starBranchMesh.renderOrder = 3;
  mirrorRoot.add(starBranchMesh);

  // 每朵花的初始朝向（花轴 +Z → anchor.normal，再绕花轴自转一个相位）
  const baseQuats: THREE.Quaternion[] = anchors.map((a) => {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), a.normal);
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a.phase);
    return q.multiply(spin);
  });

  const update = (
    progress: number,
    timings: PlumBlossomTiming[],
    fallSpeed: number,
    env: PlumArrangementEnv,
  ): void => {
    const p = clamp(progress, 0, 1);
    const speed = Math.max(0.25, fallSpeed);
    shared.uProgress.value = p;
    shared.uWet.value = env.wet;
    shared.uStarBranch.value = env.starBranch;

    for (let i = 0; i < count; i += 1) {
      const a = anchors[i];
      const t = timings[i];
      const q0 = baseQuats[i];
      let open = a.openness;
      let scale = a.size;

      const landAt = t.releaseAt + t.baseFallDur / speed;
      const returnEnd = t.returnStart + t.riseDur;

      if (p < t.releaseAt) {
        // ---- 在枝上：极轻的呼吸摆动 + 离枝前被雨压得一颤 ----
        const sway = Math.sin(p * TAU * 4 + a.phase) * 0.006;
        const bob = Math.sin(p * TAU * 3 + a.phase * 1.3) * 0.004;
        _pos.set(a.position.x + sway, a.position.y + bob, a.position.z + sway * 0.6);
        _quat.copy(q0);
        const pre = smoothstep(t.releaseAt - 0.012, t.releaseAt, p);
        if (pre > 0) {
          _euler.set(0, 0, Math.sin(p * TAU * 30 + a.phase) * 0.16 * pre);
          _quatB.setFromEuler(_euler);
          _quat.multiply(_quatB);
          open = Math.max(0.2, a.openness - pre * 0.14);
        }
        scale = a.size * (1 + 0.015 * Math.sin(p * TAU * 6 + a.phase));
      } else if (p < landAt) {
        // ---- 离枝下落：加速下坠 + 横向摆荡 + 三轴翻卷 + 触水前放平 ----
        const u = clamp((p - t.releaseAt) / Math.max(1e-5, t.baseFallDur / speed), 0, 1);
        plumLandingPoint(a, _land);
        const drift = smoothstep(0, 1, u);
        const bell = Math.sin(Math.PI * u);
        const drop = Math.pow(u, 1.5);
        _pos.set(
          lerp(a.position.x, _land.x, drift) + Math.sin(u * 9.0 + a.phase) * 0.07 * bell,
          lerp(a.position.y, _land.y, drop),
          lerp(a.position.z, _land.z, drift) + Math.cos(u * 7.0 + a.phase) * 0.05 * bell,
        );

        // 翻卷：两个轴不同频率 + 绕花轴自转
        _euler.set(
          u * (3.8 + a.phase * 0.5) + a.phase * 0.3,
          u * (2.2 + a.warm * 1.6),
          a.phase + u * (2.6 + a.warm),
        );
        _quat.setFromEuler(_euler).multiply(q0);

        // 触水前放平（花面朝上）
        const settle = smoothstep(0.8, 1.0, u);
        if (settle > 0) {
          _quatB.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _flatNormal);
          const yaw = new THREE.Quaternion().setFromAxisAngle(_flatNormal, a.phase);
          _quatB.premultiply(yaw);
          _quat.slerp(_quatB, settle);
        }
        // 触水前略收拢，与水面漂浮的第一帧连续（不跳一下）
        scale = a.size * (1 - 0.04 * u - 0.1 * smoothstep(0.8, 1, u));
        open = lerp(a.openness, 0.38, smoothstep(0.2, 0.9, u));
      } else if (p < t.returnStart) {
        // ---- 浮在水面：花不消失、不沉没；随水流慢慢漂散，只有极轻的起伏与自转 ----
        const r = clamp((p - landAt) / Math.max(1e-5, t.returnStart - landAt), 0, 1);
        const flow = (p - landAt) * (0.9 + 0.5 * a.warm);
        const flowX = -flow * (0.8 + 0.2 * Math.sin(a.phase * 3.1));
        const flowZ = flow * (0.18 + 0.12 * Math.cos(a.phase * 2.7));
        plumLandingPoint(a, _land);
        _pos.set(
          _land.x + flowX + Math.sin(p * TAU * 12 + a.phase) * 0.014 * r,
          _land.y + 0.004 + Math.sin(p * TAU * 24 + a.phase) * 0.004,
          _land.z + flowZ + Math.cos(p * TAU * 10 + a.phase) * 0.01 * r,
        );
        _quatB.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _flatNormal);
        _yaw.setFromAxisAngle(_flatNormal, a.phase + r * 0.6);
        _quatB.premultiply(_yaw);
        _quat.copy(_quatB);
        scale = a.size * 0.86;
        open = 0.38;
      } else if (p < returnEnd) {
        // ---- 归枝：从自己漂浮的水面位置盘旋升回枝位，途中合拢再打开 ----
        const u = clamp((p - t.returnStart) / Math.max(1e-5, t.riseDur), 0, 1);
        plumLandingPoint(a, _land);
        // 起点与漂浮末帧完全重合（位置 / 姿态 / 尺寸 / 开度），不在水面跳一下
        const age = t.returnStart - landAt;
        const flow = age * (0.9 + 0.5 * a.warm);
        const flowX = -flow * (0.8 + 0.2 * Math.sin(a.phase * 3.1));
        const flowZ = flow * (0.18 + 0.12 * Math.cos(a.phase * 2.7));
        const driftX = flowX + Math.sin(p * TAU * 12 + a.phase) * 0.014;
        const driftZ = flowZ + Math.cos(p * TAU * 10 + a.phase) * 0.01;
        const driftY = PLUM_LANDING_Y + 0.004 + Math.sin(p * TAU * 24 + a.phase) * 0.004;
        const e = smoothstep(0, 1, u);
        const bell = Math.sin(Math.PI * u);
        _pos.set(
          lerp(_land.x + driftX, a.position.x, e) + Math.sin(u * 8.0 + a.phase) * 0.16 * bell,
          lerp(driftY, a.position.y, e) + 0.14 * bell,
          lerp(_land.z + driftZ, a.position.z, e) + Math.cos(u * 6.5 + a.phase) * 0.1 * bell,
        );

        // 姿态：起始 = 水面平躺，前 35% 转入翻卷，后半段回正到枝位朝向
        _quatB.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _flatNormal);
        _yaw.setFromAxisAngle(_flatNormal, a.phase + 0.6);
        _quatB.premultiply(_yaw);
        _euler.set(
          u * (2.4 + a.phase * 0.3) + a.phase * 0.2,
          u * (1.8 + a.warm),
          a.phase + u * (2.0 + a.warm * 0.8),
        );
        _quat.setFromEuler(_euler).multiply(q0);
        _quat.slerp(_quatB, 1 - smoothstep(0, 0.35, u));
        _quat.slerp(q0, smoothstep(0.5, 1.0, u));

        scale = a.size * lerp(0.86, 1, smoothstep(0, 0.45, u));
        // 先合拢成苞，再在落位时打开到开场含苞度
        const close = smoothstep(0, 0.32, u);
        const bloom = smoothstep(0.42, 0.96, u);
        open = lerp(lerp(0.38, 0.24, close), a.openness, bloom);
      } else {
        // ---- 回到枝上：与开场完全一致 ----
        const sway = Math.sin(p * TAU * 4 + a.phase) * 0.006;
        const bob = Math.sin(p * TAU * 3 + a.phase * 1.3) * 0.004;
        _pos.set(a.position.x + sway, a.position.y + bob, a.position.z + sway * 0.6);
        _quat.copy(q0);
        scale = a.size * (1 + 0.015 * Math.sin(p * TAU * 6 + a.phase));
      }

      _dummy.position.copy(_pos);
      _dummy.quaternion.copy(_quat);
      _scale.setScalar(scale);
      _dummy.scale.copy(_scale);
      _dummy.updateMatrix();
      blossoms.setMatrixAt(i, _dummy.matrix);
      openAttr.array[i] = open;
    }

    blossoms.instanceMatrix.needsUpdate = true;
    openAttr.needsUpdate = true;
  };

  const applyPalette = (next: PlumFlowerPalette): void => {
    applyPlumColors(colors, next);
  };

  const dispose = (): void => {
    branchGeometry.dispose();
    vaseGeometry.dispose();
    stoneGeometry.dispose();
    blossomGeometry.dispose();
    branchMat.dispose();
    blossomMat.dispose();
    vaseMat.dispose();
    stoneMat.dispose();
    branchMirrorMat.dispose();
    blossomMirrorMat.dispose();
    vaseMirrorMat.dispose();
    stoneMirrorMat.dispose();
    starBranchMat.dispose();
  };

  return {
    root,
    mirrorRoot,
    anchors,
    skeleton,
    shared,
    colors,
    update,
    applyPalette,
    dispose,
  };
}
