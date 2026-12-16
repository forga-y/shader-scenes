import * as THREE from 'three';
import { clamp, smoothstep } from '../../../utils/math';
import {
  evaluatePetalSurface,
  type PetalInstanceRecord,
} from '../../../sources/procedural/botanical';

export interface DriftingPetalOptions {
  /** 花朵的花瓣记录：取一片外层花瓣的几何与材质作为离枝花瓣 */
  petalRecords: PetalInstanceRecord[];
  /** 挂载节点（花株根，root 空间）：脱离后的花瓣不再跟随花头摆动 */
  parent: THREE.Object3D;
  isSoftwareGl: boolean;
  /** 时间轴窗口：[脱离时刻, 落到画面外] （归一化进度） */
  window: [number, number];
  /** 挑选第几片外层花瓣（按记录顺序） */
  pickIndex?: number;
  /** 脱离瞬间回调（触发声音提示） */
  onDetach?: () => void;
}

export interface DriftingPetal {
  mesh: THREE.Mesh;
  update: (progress: number, delta: number) => void;
  dispose: () => void;
}

const _pos = new THREE.Vector3();
const _norm = new THREE.Vector3();
const _petalToRoot = new THREE.Matrix4();
const _tumble = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _zero = new THREE.Vector3(0, 0, 0);

/**
 * 离枝花瓣（物种无关）。
 *
 * 从花朵外层花瓣里取一片的几何与材质（共享，不复制显存），
 * 在指定进度窗口内做「脱离 → 飘摆下落 → 淡出」的解析运动：
 * 水平方向匀速漂移叠加钟摆式横摆，垂直方向按 t² 加速下落，
 * 姿态在花瓣初始朝向基础上叠加三轴翻滚与小幅度扑动。
 *
 * 与露珠系统一样，全部状态由时间轴进度求值，循环与 seek 都无缝。
 */
export function createDriftingPetal(options: DriftingPetalOptions): DriftingPetal {
  const { petalRecords, parent, isSoftwareGl, window: windowRange, pickIndex = 1, onDetach } = options;
  const [detachAt, endAt] = windowRange;

  const outerPetals = petalRecords.filter((record) => record.layerRatio > 0.55);
  const pool = outerPetals.length > 0 ? outerPetals : petalRecords;
  const source = pool[Math.min(pickIndex, pool.length - 1)];

  const mesh = new THREE.Mesh(source.mesh.geometry, source.mesh.material);
  mesh.name = 'DriftingPetal';
  mesh.castShadow = !isSoftwareGl;
  mesh.receiveShadow = !isSoftwareGl;
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);

  // 起始位姿：花瓣外缘处一点（花爪到瓣尖的 88% 位置）在花株根空间的位姿
  evaluatePetalSurface(0.12, 0.88, source.profile, _pos, _norm);
  source.pivot.updateMatrix();
  source.mesh.updateMatrix();
  _petalToRoot.multiplyMatrices(source.pivot.matrix, source.mesh.matrix);
  const startPos = _pos.clone().applyMatrix4(_petalToRoot);
  const startQuat = new THREE.Quaternion();
  const startScale = new THREE.Vector3();
  _petalToRoot.decompose(_zero, startQuat, startScale);
  // 分解结果里的平移是枢轴原点，位姿平移用表面点覆盖
  const baseScale = startScale.x || 1;

  let lastProgress = -1;

  const update = (progress: number, delta: number) => {
    const p = clamp(progress, 0, 1);
    const prev = lastProgress;
    lastProgress = p;

    if (onDetach && prev >= 0 && delta > 0 && p > prev && p - prev < 0.02) {
      if (prev < detachAt && p >= detachAt) onDetach();
    }

    if (p < detachAt || p >= endAt) {
      if (mesh.visible) mesh.visible = false;
      return;
    }

    const t = clamp((p - detachAt) / Math.max(1e-5, endAt - detachAt), 0, 1);
    mesh.visible = true;

    // 位移：向右前方漂移 + 横向钟摆 + 加速下落；整体收在画面内，不扑向镜头
    const sway = Math.sin(t * 9.4 + 0.7);
    mesh.position.set(
      startPos.x + 0.5 * t + 0.2 * sway * t,
      startPos.y - 0.1 * t - 2.5 * t * t,
      startPos.z + 0.06 * t + 0.14 * Math.cos(t * 7.1) * t,
    );

    // 姿态：初始朝向 + 三轴翻滚 + 高频扑动
    _euler.set(t * 4.1 + Math.sin(t * 13.0) * 0.22, t * 1.5, t * 2.4 + Math.cos(t * 10.5) * 0.18);
    _tumble.setFromEuler(_euler);
    mesh.quaternion.copy(startQuat).multiply(_tumble);

    // 尺度：起落两端淡入淡出，避免凭空出现 / 消失；
    // 0.68 的起始系数让它读成一片被风带走的散瓣，而不是盖住画面的幕布
    const fade = smoothstep(0, 0.07, t) * (1 - smoothstep(0.82, 1, t));
    const s = baseScale * 0.68 * (1 - 0.16 * t) * fade;
    _scale.set(s, s, s);
    mesh.scale.copy(_scale);
  };

  return {
    mesh,
    update,
    dispose: () => {
      parent.remove(mesh);
    },
  };
}
