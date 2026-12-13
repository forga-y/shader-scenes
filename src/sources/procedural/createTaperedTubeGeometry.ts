import * as THREE from 'three';

/**
 * 生成沿曲线半径渐变的管状几何：
 * 用于花茎/叶柄等需要自然收分的植物结构，避免整根等粗圆柱。
 */
export function createTaperedTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  radiusStart: number,
  radiusEnd: number,
  radialSegments: number,
  closed = false,
): THREE.BufferGeometry {
  const segments = Math.max(1, Math.floor(tubularSegments));
  const radial = Math.max(3, Math.floor(radialSegments));
  const frames = curve.computeFrenetFrames(segments, closed);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const offset = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = closed ? i / segments : i / segments;
    const radius = THREE.MathUtils.lerp(radiusStart, radiusEnd, t);
    curve.getPointAt(t, point);
    normal.copy(frames.normals[i]);
    binormal.copy(frames.binormals[i]);

    for (let j = 0; j <= radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const sin = Math.sin(angle);
      const cos = -Math.cos(angle);

      offset.copy(normal).multiplyScalar(cos);
      offset.addScaledVector(binormal, sin);
      offset.normalize();

      positions.push(
        point.x + radius * offset.x,
        point.y + radius * offset.y,
        point.z + radius * offset.z,
      );
      normals.push(offset.x, offset.y, offset.z);
      uvs.push(t, j / radial);
    }
  }

  for (let i = 1; i <= segments; i++) {
    for (let j = 1; j <= radial; j++) {
      const a = (radial + 1) * (i - 1) + (j - 1);
      const b = (radial + 1) * i + (j - 1);
      const c = (radial + 1) * i + j;
      const d = (radial + 1) * (i - 1) + j;

      indices.push(a, b, d);
      indices.push(b, c, d);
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
