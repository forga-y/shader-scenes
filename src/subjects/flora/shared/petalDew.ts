import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import { clamp, lerp, smoothstep } from '../../../utils/math';
import {
  evaluatePetalSurface,
  type PetalInstanceRecord,
} from '../../../sources/procedural/botanical';
import { createDewMaterial } from './dewMaterial';

interface DewAnchor {
  petal: PetalInstanceRecord;
  u: number;
  v: number;
  scale: number;
  sideSign: number;
}

/**
 * 一颗会滑落、滴坠的主露珠。
 *
 * 三个时刻把时间轴进度切成三段：
 * - `slideStart` 之前：静静停在花瓣上（与普通露珠无异）；
 * - `[slideStart, detach]`：沿花瓣中脉向下滑，略微晃动、越滑越快、体积渐大；
 * - `[detach, end]`：离开瓣缘做自由落体，被拉长成泪滴形，末端淡出。
 *
 * 全部状态由进度解析求值，因此循环回绕、拖拽 seek 都不需要保存状态。
 */
export interface DewDropRunnerSpec {
  slideStart: number;
  detach: number;
  end: number;
}

export interface PetalDewOptions {
  /** 承载露珠的花瓣记录；只有 `hasDew` 为真的花瓣才会被采样 */
  petalRecords: PetalInstanceRecord[];
  isSoftwareGl: boolean;
  /** 共享环境贴图：水珠需要独立于场景环境强度的反射，必须显式传入 */
  envMap?: THREE.Texture;
  /** 单颗水珠的基础半径（世界单位） */
  radius?: number;
  /** 每片花瓣的水珠数量区间，按内外层区分 */
  dropsPerPetal?: { outer: [number, number]; inner: [number, number] };
  /** 采样区间：u 决定周向偏向（受光面），v 决定纵向位置（瓣缘） */
  anchorU?: [number, number];
  anchorV?: [number, number];
  /** 主露珠 / 细密微珠的尺寸区间 */
  heroScale?: [number, number];
  microScale?: [number, number];
  /** 主露珠占比（0–1） */
  heroRatio?: number;
  seed?: number;
  /** 会滑落滴坠的主露珠窗口；每项占一颗实例，按进度驱动 */
  runners?: DewDropRunnerSpec[];
  /** 露珠脱离花瓣的瞬间回调（用于触发声音提示）；strength 与水珠大小相关 */
  onDrop?: (strength: number) => void;
}

export interface PetalDewSystem {
  mesh: THREE.InstancedMesh;
  /** 按密度（0–1）显隐静态水珠；密度变化后必须重算实例矩阵 */
  syncToPetals: (density: number) => void;
  /**
   * 推进滑落 / 滴坠露珠。
   * @param progress 时间轴归一化进度 0..1
   * @param delta 本帧进度增量（用于识别脱离瞬间；seek 大跳变时不触发回调）
   * @param duration 时间轴总时长（秒），把坠落窗口换算成真实重力时间
   */
  update: (progress: number, delta: number, duration: number) => void;
  dispose: () => void;
}

interface RunnerAnchor extends DewAnchor {
  vStart: number;
  vEnd: number;
  slideStart: number;
  detach: number;
  end: number;
  /** 滑落时的横向摆动相位 */
  wobblePhase: number;
  /** 脱离时向声音层报告的力度 */
  dropStrength: number;
}

const _localPos = new THREE.Vector3();
const _localNorm = new THREE.Vector3();
const _rootPos = new THREE.Vector3();
const _rootNorm = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _petalToRoot = new THREE.Matrix4();
const _normalMat = new THREE.Matrix3();
const _velocity = new THREE.Vector3();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

/** 重力加速度（花头局部单位 / 秒²） */
const GRAVITY = 6.2;
/** 露珠脱离瞬间沿法向的初速度，让它离开瓣面而不是贴着滑 */
const DETACH_PUSH = 0.22;

/**
 * 花瓣露珠系统（物种无关）。
 *
 * 任何声明了 `hasDew` 的花瓣轮都可以挂载本系统：
 * 通过 `evaluatePetalSurface` 解析求值花瓣曲面上的位置与法向，
 * 用**局部层级矩阵**（pivot.matrix × mesh.matrix）把水珠钉在花瓣上，
 * 因此花瓣开合、风摆、整体缩放时水珠会自动跟随，不会悬空漂移。
 *
 * 除静态露珠外，还支持若干颗**会动的主露珠**（runners）：
 * 沿花瓣中脉滑落 → 从瓣缘脱离 → 自由落体并淡出，
 * 全部由时间轴进度解析求值，循环 / seek 无缝且不保存状态。
 */
export function createPetalDewSystem(options: PetalDewOptions): PetalDewSystem {
  const {
    petalRecords,
    isSoftwareGl,
    envMap,
    radius = 0.034,
    dropsPerPetal = { outer: [4, 5], inner: [2, 3] },
    anchorU = [-0.7, 0.55],
    anchorV = [0.55, 0.94],
    heroScale = [1.25, 1.85],
    microScale = [0.72, 1.35],
    heroRatio = 0.2,
    seed = 88421,
    runners = [],
    onDrop,
  } = options;

  const rng = createSeededRandom(seed);
  // 水珠尺寸是明确的“星光高光点”，过小会淹没在贴图里
  const dewGeo = new THREE.SphereGeometry(radius, 18, 14);
  const dewMat = createDewMaterial(isSoftwareGl, envMap);

  const dewPetals = petalRecords.filter((p) => p.hasDew);
  const anchors: DewAnchor[] = [];

  for (const petal of dewPetals) {
    const [minDrops, maxDrops] =
      petal.layerRatio > 0.55 ? dropsPerPetal.outer : dropsPerPetal.inner;
    // 区间内均匀取整：不要用 round，会在两端产生偏差
    const dropsOnPetal = Math.floor(randRange(rng, minDrops, maxDrops + 1));
    for (let d = 0; d < dropsOnPetal; d++) {
      // 少量较大主露珠 + 大量细密微珠：大小层次比数量更重要
      const isHeroDrop = rng() < heroRatio;
      anchors.push({
        petal,
        // 让水珠更多分布在受光面（u 朝一个方向）和瓣缘（v 较高），
        // 这样主光源下会形成连续闪烁的高光点。
        u: randRange(rng, anchorU[0], anchorU[1]),
        v: randRange(rng, anchorV[0], anchorV[1]),
        scale: isHeroDrop
          ? randRange(rng, heroScale[0], heroScale[1])
          : randRange(rng, microScale[0], microScale[1]),
        sideSign: rng() > 0.32 ? -1 : 1,
      });
    }
  }

  // ---- 会滑落的主露珠：挑外层花瓣、落在瓣面中脉附近、从瓣面内壁滑向瓣缘 ----
  const outerDewPetals = dewPetals.filter((p) => p.layerRatio > 0.55);
  const runnerPool = outerDewPetals.length > 0 ? outerDewPetals : dewPetals;
  const runnerAnchors: RunnerAnchor[] = [];
  for (let k = 0; k < runners.length && runnerPool.length > 0; k++) {
    const spec = runners[k];
    const petal = runnerPool[(k * 2 + 1) % runnerPool.length];
    // 比普通主露珠再大一号，但仍小于花瓣宽度的十分之一：太大了会读成玻璃珠
    const scale = randRange(rng, heroScale[1] * 0.82, heroScale[1] * 1.08);
    runnerAnchors.push({
      petal,
      u: randRange(rng, -0.3, 0.3),
      v: 0.62,
      vStart: randRange(rng, 0.56, 0.66),
      vEnd: randRange(rng, 0.93, 0.97),
      scale,
      // 牡丹花瓣 mesh 绕 X 正倾（瓣尖朝外、内壁朝上），朝上的内壁是局部 -Z 一侧：
      // 与静态露珠一样取 sideSign = -1，露珠才坐在可见的上表面滑落
      sideSign: -1,
      slideStart: spec.slideStart,
      detach: spec.detach,
      end: spec.end,
      wobblePhase: randRange(rng, 0, Math.PI * 2),
      dropStrength: clamp(scale / heroScale[1], 0.6, 1.25),
    });
  }

  const staticCount = anchors.length;
  const totalCount = staticCount + runnerAnchors.length;
  const mesh = new THREE.InstancedMesh(dewGeo, dewMat, totalCount);
  mesh.name = 'PetalDewSystem';
  mesh.frustumCulled = false;
  // 初始全部收起：静态露珠由 syncToPetals 写入，运动露珠由 update 写入
  for (let i = 0; i < totalCount; i++) {
    mesh.setMatrixAt(i, _zeroMatrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  let lastDensity = 1;
  let lastProgress = -1;

  /** 把花瓣局部坐标 (u, v) 映射到花头局部空间的位置与法向 */
  const resolveOnPetal = (
    petal: PetalInstanceRecord,
    u: number,
    v: number,
    sideSign: number,
    offset: number,
    outPos: THREE.Vector3,
    outNorm: THREE.Vector3,
  ) => {
    evaluatePetalSurface(u, v, petal.profile, _localPos, _localNorm);
    _localNorm.multiplyScalar(sideSign);
    _localPos.addScaledVector(_localNorm, offset);

    // 仅组合 pivot 与 mesh 的局部矩阵，避免双重变换悬空
    petal.pivot.updateMatrix();
    petal.mesh.updateMatrix();
    _petalToRoot.multiplyMatrices(petal.pivot.matrix, petal.mesh.matrix);

    outPos.copy(_localPos).applyMatrix4(_petalToRoot);
    _normalMat.getNormalMatrix(_petalToRoot);
    outNorm.copy(_localNorm).applyMatrix3(_normalMat).normalize();
  };

  const hideInstance = (index: number) => {
    mesh.setMatrixAt(index, _zeroMatrix);
  };

  const syncToPetals = (density: number) => {
    lastDensity = density;
    for (let i = 0; i < staticCount; i++) {
      const anchor = anchors[i];
      if (i / Math.max(1, staticCount) > density) {
        hideInstance(i);
        continue;
      }

      resolveOnPetal(
        anchor.petal,
        anchor.u,
        anchor.v,
        anchor.sideSign,
        0.012 * anchor.scale,
        _rootPos,
        _rootNorm,
      );

      _quat.setFromUnitVectors(_up, _rootNorm);
      // 压扁比例 0.5：真实露珠受表面张力约束，接近扁半球而不是球
      _scale.set(anchor.scale, anchor.scale * 0.5, anchor.scale);
      _mat4.compose(_rootPos, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  const update = (progress: number, delta: number, duration: number) => {
    if (runnerAnchors.length === 0) return;

    const p = clamp(progress, 0, 1);
    const prev = lastProgress;
    lastProgress = p;

    // 脱离瞬间：只在连续播放的小步进里触发，seek 跳变不触发
    if (onDrop && prev >= 0 && delta > 0 && p > prev && p - prev < 0.02) {
      for (const runner of runnerAnchors) {
        if (prev < runner.detach && p >= runner.detach) {
          onDrop(runner.dropStrength);
        }
      }
    }

    const runnersVisible = lastDensity >= 0.3;

    for (let k = 0; k < runnerAnchors.length; k++) {
      const runner = runnerAnchors[k];
      const index = staticCount + k;

      if (!runnersVisible || p >= runner.end) {
        hideInstance(index);
        continue;
      }

      // ---- 静止 / 滑落：贴着花瓣表面，随花瓣开合与风摆自动跟随 ----
      if (p < runner.detach) {
        let v = runner.vStart;
        let slideT = 0;
        if (p > runner.slideStart) {
          slideT = clamp((p - runner.slideStart) / Math.max(1e-5, runner.detach - runner.slideStart), 0, 1);
          // 失稳下滑：先慢后快（t² 起步 + 末端加速），不是匀速平移
          const eased = slideT * slideT * (1.6 - 0.6 * slideT);
          v = lerp(runner.vStart, runner.vEnd, eased);
        }
        // 滑落时沿横向轻微摆动，避免像沿直线轨道移动
        const uSlide = runner.u + Math.sin(v * 16 + runner.wobblePhase) * 0.045 * slideT;
        const scale = runner.scale * (1 + 0.24 * slideT);

        resolveOnPetal(
          runner.petal,
          uSlide,
          v,
          runner.sideSign,
          0.012 * scale,
          _rootPos,
          _rootNorm,
        );

        _quat.setFromUnitVectors(_up, _rootNorm);
        // 下滑过程中被拉长一点，像拖着一小段水膜
        _scale.set(scale * (1 - 0.06 * slideT), scale * (0.5 - 0.06 * slideT), scale);
        _mat4.compose(_rootPos, _quat, _scale);
        mesh.setMatrixAt(index, _mat4);
        continue;
      }

      // ---- 脱离后的自由落体：泪滴形 + 末端淡出 ----
      const fallT = (p - runner.detach) * duration;
      const fallWindow = Math.max(1e-4, (runner.end - runner.detach) * duration);
      const k01 = clamp(fallT / fallWindow, 0, 1);

      resolveOnPetal(
        runner.petal,
        runner.u,
        runner.vEnd,
        runner.sideSign,
        0.012 * runner.scale * 1.24,
        _rootPos,
        _rootNorm,
      );

      _velocity.copy(_rootNorm).multiplyScalar(DETACH_PUSH);
      _velocity.y -= GRAVITY * fallT;
      _rootPos.addScaledVector(_rootNorm, DETACH_PUSH * fallT);
      _rootPos.y -= 0.5 * GRAVITY * fallT * fallT;

      const speed = _velocity.length();
      if (speed > 1e-4) {
        _quat.setFromUnitVectors(_up, _velocity.multiplyScalar(1 / speed));
      } else {
        _quat.setFromUnitVectors(_up, _rootNorm);
      }

      // 末段缩小淡出，避免在画面下方凭空消失
      const fade = 1 - smoothstep(0.72, 1, k01);
      const scale = runner.scale * 1.24 * fade;
      // 泪滴：沿运动方向拉长，横向收窄
      _scale.set(scale * 0.78, scale * 1.5, scale * 0.78);
      _mat4.compose(_rootPos, _quat, _scale);
      mesh.setMatrixAt(index, _mat4);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  return {
    mesh,
    syncToPetals,
    update,
    dispose: () => {
      dewGeo.dispose();
      dewMat.dispose();
    },
  };
}
