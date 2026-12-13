import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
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

export interface PetalDewOptions {
  /** 承载露珠的花瓣记录；只有 `hasDew` 为真的花瓣才会被采样 */
  petalRecords: PetalInstanceRecord[];
  isSoftwareGl: boolean;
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
}

export interface PetalDewSystem {
  mesh: THREE.InstancedMesh;
  /** 按密度（0–1）显隐水珠；密度变化后必须重算实例矩阵 */
  syncToPetals: (density: number) => void;
  dispose: () => void;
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

/**
 * 花瓣露珠系统（物种无关）。
 *
 * 任何声明了 `hasDew` 的花瓣轮都可以挂载本系统：
 * 通过 `evaluatePetalSurface` 解析求值花瓣曲面上的位置与法向，
 * 用**局部层级矩阵**（pivot.matrix × mesh.matrix）把水珠钉在花瓣上，
 * 因此花瓣开合、风摆、整体缩放时水珠会自动跟随，不会悬空漂移。
 *
 * 参数化只影响“怎么分布”，不影响“怎么贴合”——
 * 后者完全由花瓣记录本身决定，所以换一种花不需要改这里。
 */
export function createPetalDewSystem(options: PetalDewOptions): PetalDewSystem {
  const {
    petalRecords,
    isSoftwareGl,
    radius = 0.034,
    dropsPerPetal = { outer: [4, 5], inner: [2, 3] },
    anchorU = [-0.7, 0.55],
    anchorV = [0.55, 0.94],
    heroScale = [1.25, 1.85],
    microScale = [0.72, 1.35],
    heroRatio = 0.2,
    seed = 88421,
  } = options;

  const rng = createSeededRandom(seed);
  // 水珠尺寸是明确的“星光高光点”，过小会淹没在贴图里
  const dewGeo = new THREE.SphereGeometry(radius, 18, 14);
  const dewMat = createDewMaterial(isSoftwareGl);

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

  const mesh = new THREE.InstancedMesh(dewGeo, dewMat, anchors.length);
  mesh.name = 'PetalDewSystem';
  mesh.frustumCulled = false;

  const syncToPetals = (density: number) => {
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      if (i / anchors.length > density) {
        _scale.set(0, 0, 0);
        _mat4.compose(_rootPos, _quat, _scale);
        mesh.setMatrixAt(i, _mat4);
        continue;
      }

      evaluatePetalSurface(anchor.u, anchor.v, anchor.petal.profile, _localPos, _localNorm);

      // 半月形液滴张力贴合：沿法向嵌入表面约 35%，较大水珠更突出以捕捉高光
      _localNorm.multiplyScalar(anchor.sideSign);
      _localPos.addScaledVector(_localNorm, 0.012 * anchor.scale);

      // 仅组合 pivot 与 mesh 的局部矩阵，避免双重变换悬空
      anchor.petal.pivot.updateMatrix();
      anchor.petal.mesh.updateMatrix();
      _petalToRoot.multiplyMatrices(anchor.petal.pivot.matrix, anchor.petal.mesh.matrix);

      _rootPos.copy(_localPos).applyMatrix4(_petalToRoot);
      _normalMat.getNormalMatrix(_petalToRoot);
      _rootNorm.copy(_localNorm).applyMatrix3(_normalMat).normalize();

      _quat.setFromUnitVectors(_up, _rootNorm);
      // 压扁比例 0.5：真实露珠受表面张力约束，接近扁半球而不是球
      _scale.set(anchor.scale, anchor.scale * 0.5, anchor.scale);
      _mat4.compose(_rootPos, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  return {
    mesh,
    syncToPetals,
    dispose: () => {
      dewGeo.dispose();
      dewMat.dispose();
    },
  };
}
