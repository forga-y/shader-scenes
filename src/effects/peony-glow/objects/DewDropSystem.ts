import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import { evaluatePetalSurface } from '../../../sources/procedural/createPetalGeometry';
import { createDewMaterial } from '../materials/DewMaterial';
import type { PetalInstanceRecord } from './PeonyBuilder';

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
 * 实例化水晶露珠系统：
 * 使用局部层级矩阵（pivot.matrix * mesh.matrix）将每颗水珠严格锚定在花瓣根节点局部坐标中，
 * 彻底杜绝因读取含 root 旋转偏移的 matrixWorld 而导致的“水珠悬空漂移”问题。
 */
export function createDewDropSystem(
  petalRecords: PetalInstanceRecord[],
  isSoftwareGl: boolean,
): DewDropSystem {
  const rng = createSeededRandom(88421);
  // 水滴球体基础半径精致化，通过大小分布形成细碎晨露珠与少量晶莹主露珠的层次感
  const dewGeo = new THREE.SphereGeometry(0.025, 16, 14);
  const dewMat = createDewMaterial(isSoftwareGl);

  const dewPetals = petalRecords.filter((p) => p.hasDew);
  const anchors: DewAnchor[] = [];

  for (const petal of dewPetals) {
    const dropsOnPetal = rng() > 0.35 ? 3 : 2;
    for (let d = 0; d < dropsOnPetal; d++) {
      // 约 25% 较大主露珠 + 75% 细密晨雾微珠
      const isHeroDrop = rng() > 0.76;
      anchors.push({
        petal,
        u: randRange(rng, -0.66, 0.66),
        v: randRange(rng, 0.48, 0.88),
        scale: isHeroDrop ? randRange(rng, 1.08, 1.42) : randRange(rng, 0.48, 0.88),
        sideSign: rng() > 0.32 ? -1 : 1,
      });
    }
  }

  const mesh = new THREE.InstancedMesh(dewGeo, dewMat, anchors.length);
  mesh.name = 'PeonyDewDropSystem';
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

      evaluatePetalSurface(
        anchor.u,
        anchor.v,
        anchor.petal.shapeParams,
        _localPos,
        _localNorm,
      );

      // 半球形液滴张力贴合：沿法向轻微嵌入表面约 40%，确保从任何角度均牢牢附着于花瓣上
      _localNorm.multiplyScalar(anchor.sideSign);
      _localPos.addScaledVector(_localNorm, 0.01 * anchor.scale);

      // 仅组合 pivot 与 mesh 的局部矩阵（不包含 PeonyRoot 世界旋转位移，避免双重变换悬空）
      anchor.petal.pivot.updateMatrix();
      anchor.petal.mesh.updateMatrix();
      _petalToRoot.multiplyMatrices(anchor.petal.pivot.matrix, anchor.petal.mesh.matrix);

      _rootPos.copy(_localPos).applyMatrix4(_petalToRoot);
      _normalMat.getNormalMatrix(_petalToRoot);
      _rootNorm.copy(_localNorm).applyMatrix3(_normalMat).normalize();

      _quat.setFromUnitVectors(_up, _rootNorm);
      _scale.set(anchor.scale, anchor.scale * 0.62, anchor.scale);
      _mat4.compose(_rootPos, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  return { mesh, syncToPetals };
}
