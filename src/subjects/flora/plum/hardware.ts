import * as THREE from 'three';
import { buildVesselLatheGeometry } from '../../../sources/procedural/createVesselGeometry';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { PlumBranchSegment } from './morphology';
import { PLUM_VASE_PROFILE } from './vessel';

/**
 * 瓶梅的「硬件」几何：梅枝管、梅瓶、岸石。
 *
 * 梅枝管沿折线骨架做平行输运标架，半径逐点收分；属性 `uv = (弧长, 周向角)`，
 * 树纹与节环都在着色器里按这两个坐标生成——不是贴图，也不是随机抖动。
 */

const RADIAL_SEGMENTS = 8;

export function buildPlumBranchGeometry(branches: PlumBranchSegment[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  for (const seg of branches) {
    const pts = seg.points;
    if (pts.length < 2) continue;
    const baseVertex = positions.length / 3;
    let arc = 0;
    const rings = pts.length;

    for (let i = 0; i < rings; i += 1) {
      const p = pts[i];
      if (i === 0) {
        tangent.subVectors(pts[1], pts[0]).normalize();
        normal.set(0, 1, 0).cross(tangent);
        if (normal.lengthSq() < 1e-4) normal.set(1, 0, 0);
        normal.normalize();
      } else {
        prevTangent.copy(tangent);
        const next = i < rings - 1 ? pts[i + 1] : pts[i];
        const prev = pts[i - 1];
        tangent.subVectors(next, prev).normalize();
        arc += p.distanceTo(prev);
        // 平行输运：把上一环的法线绕 (prevTangent → tangent) 的轴转过来
        quat.setFromUnitVectors(prevTangent, tangent);
        normal.applyQuaternion(quat);
        normal.addScaledVector(tangent, -normal.dot(tangent));
        if (normal.lengthSq() < 1e-6) {
          normal.set(1, 0, 0).cross(tangent);
        }
        normal.normalize();
      }
      binormal.crossVectors(tangent, normal).normalize();
      const radius = seg.radii[i];

      for (let j = 0; j <= RADIAL_SEGMENTS; j += 1) {
        const angle = (j / RADIAL_SEGMENTS) * Math.PI * 2;
        offset
          .copy(normal)
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(binormal, Math.sin(angle))
          .normalize();
        positions.push(p.x + offset.x * radius, p.y + offset.y * radius, p.z + offset.z * radius);
        normals.push(offset.x, offset.y, offset.z);
        uvs.push(arc, j / RADIAL_SEGMENTS);
      }
    }

    // 末梢收尖：补一个尖点
    const tipIndex = positions.length / 3;
    const last = pts[rings - 1];
    const tipTangent = new THREE.Vector3().subVectors(last, pts[rings - 2]).normalize();
    positions.push(
      last.x + tipTangent.x * 0.022,
      last.y + tipTangent.y * 0.022,
      last.z + tipTangent.z * 0.022,
    );
    normals.push(tipTangent.x, tipTangent.y, tipTangent.z);
    uvs.push(arc + 0.022, 0.5);

    for (let i = 1; i < rings; i += 1) {
      for (let j = 1; j <= RADIAL_SEGMENTS; j += 1) {
        const a = baseVertex + (RADIAL_SEGMENTS + 1) * (i - 1) + (j - 1);
        const b = baseVertex + (RADIAL_SEGMENTS + 1) * i + (j - 1);
        const c = baseVertex + (RADIAL_SEGMENTS + 1) * i + j;
        const d = baseVertex + (RADIAL_SEGMENTS + 1) * (i - 1) + j;
        indices.push(a, b, d, b, c, d);
      }
    }
    const lastRing = baseVertex + (RADIAL_SEGMENTS + 1) * (rings - 1);
    for (let j = 0; j < RADIAL_SEGMENTS; j += 1) {
      indices.push(lastRing + j, tipIndex, lastRing + j + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 梅瓶车削几何（剖面见 `vessel.ts` 的 `PLUM_VASE_PROFILE`） */
export function buildPlumVaseGeometry(): THREE.BufferGeometry {
  return buildVesselLatheGeometry(PLUM_VASE_PROFILE, 56);
}

/** 岸石：一块低矮不规则的青黑湿石，半没入水面（顶面约 y=0.12） */
export function buildPlumStoneGeometry(seed = 20260709): THREE.BufferGeometry {
  const rng = createSeededRandom(seed);
  const geometry = new THREE.CylinderGeometry(0.44, 0.52, 0.2, 30, 3, false);
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  // 低矮不规则：按方位角给半径扰动，顶面略向一侧倾
  const lobes = [randRange(rng, 0, 6.28), randRange(rng, 0, 6.28), randRange(rng, 0, 6.28)];
  for (let i = 0; i < pos.count; i += 1) {
    p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const ang = Math.atan2(p.z, p.x);
    const radial = Math.hypot(p.x, p.z);
    const wobble =
      1 +
      0.07 * Math.sin(ang * 2 + lobes[0]) +
      0.05 * Math.sin(ang * 3 + lobes[1]) +
      0.03 * Math.sin(ang * 5 + lobes[2]);
    const topness = p.y > 0.02 ? 1 : 0.75;
    p.x *= wobble * topness;
    p.z *= wobble * topness * 0.86;
    if (p.y > 0.02) {
      p.y += 0.012 * Math.sin(p.x * 4.2 + lobes[0]) + 0.01 * Math.cos(p.z * 5.0 + lobes[1]);
      p.y -= p.x * 0.03; // 顶面微倾
    }
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  // 平面投影 uv：供石纹噪声使用
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    uv[i * 2] = pos.getX(i) * 1.4 + 0.5;
    uv[i * 2 + 1] = pos.getZ(i) * 1.4 + 0.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
