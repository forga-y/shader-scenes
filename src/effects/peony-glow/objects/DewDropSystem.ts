import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  evaluatePetalSurface,
  type PetalInstanceRecord,
} from '../../../sources/procedural/botanical';
import { createDewMaterial } from '../materials/DewMaterial';

interface DewAnchor {
  petal: PetalInstanceRecord;
  u: number;
  v: number;
  scale: number;
  sideSign: number;
}

export interface DewDropSystem {
  mesh: THREE.InstancedMesh;
  syncToPetals: (density: number) => void;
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
 * 实例化露珠系统。
 *
 * 使用局部层级矩阵（pivot.matrix × mesh.matrix）把每颗水珠严格锚定在花瓣根节点局部坐标中，
 * 避免读取含 root 旋转偏移的 matrixWorld 而导致“水珠悬空漂移”。
 */
export function createDewDropSystem(
  petalRecords: PetalInstanceRecord[],
  isSoftwareGl: boolean,
): DewDropSystem {
  const rng = createSeededRandom(88421);
  // 水珠尺寸放大：暗夜花卉中露珠是明确的“星光高光点”，过小会淹没在贴图里
  const dewGeo = new THREE.SphereGeometry(0.034, 18, 14);
  const dewMat = createDewMaterial(isSoftwareGl);

  const dewPetals = petalRecords.filter((p) => p.hasDew);
  const anchors: DewAnchor[] = [];

  for (const petal of dewPetals) {
    // 提高水珠密度：外层舒展花瓣多布一些主露珠，内层少许细密微珠
    const dropsOnPetal = petal.layerRatio > 0.55 ? (rng() > 0.22 ? 5 : 4) : (rng() > 0.35 ? 3 : 2);
    for (let d = 0; d < dropsOnPetal; d++) {
      // 约 20% 较大主露珠 + 80% 细密晨雾微珠：大小层次比数量更重要
      const isHeroDrop = rng() > 0.8;
      anchors.push({
        petal,
        // 让水珠更多分布在受光面（u 朝一个方向）和瓣缘（v 较高），
        // 这样主光源下会形成连续闪烁的高光点。
        u: randRange(rng, -0.7, 0.55),
        v: randRange(rng, 0.55, 0.94),
        scale: isHeroDrop ? randRange(rng, 1.25, 1.85) : randRange(rng, 0.72, 1.35),
        sideSign: rng() > 0.32 ? -1 : 1,
      });
    }
  }

  const mesh = new THREE.InstancedMesh(dewGeo, dewMat, anchors.length);
  mesh.name = 'DewDropSystem';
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

  return { mesh, syncToPetals };
}
