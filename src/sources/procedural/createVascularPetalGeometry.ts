import * as THREE from 'three';

/**
 * 暮光脉络花瓣几何生成器：
 * 构建带纵向前拱弧度、中央主脉微凸与基部-瓣尖三段顶点色的参数化花瓣。
 */
export function createVascularPetalGeometry(
  length = 2.4,
  hueShift = 0,
): THREE.BufferGeometry {
  const uSegments = 34;
  const vSegments = 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const base = new THREE.Color(0x278f94);
  const middle = new THREE.Color(0x756bd4);
  const tip = new THREE.Color(0xc99acb);
  const highlight = new THREE.Color(0x9ce5dc);
  const alongColor = new THREE.Color();
  const vertexColor = new THREE.Color();

  for (let i = 0; i <= uSegments; i += 1) {
    const u = i / uSegments;
    const sine = Math.sin(Math.PI * u);
    const width = Math.pow(Math.max(0, sine), 0.78) * (0.13 + 0.34 * u);
    const centerZ = 0.05 + Math.sin(Math.PI * u) * 0.42 - u * 0.22;
    const along = length * u;

    alongColor
      .copy(base)
      .lerp(middle, Math.min(1, u * 1.65))
      .lerp(tip, Math.max(0, (u - 0.48) * 1.45));

    for (let j = 0; j <= vSegments; j += 1) {
      const v = (j / vSegments) * 2 - 1;
      const cu = Math.abs(v);

      positions.push(
        v * width,
        along,
        centerZ + cu * cu * 0.085 + Math.sin(u * 9 + hueShift) * 0.018 * cu,
      );

      vertexColor.copy(alongColor).lerp(highlight, (1 - cu) * 0.22);
      colors.push(vertexColor.r, vertexColor.g, vertexColor.b);
      uvs.push(j / vSegments, u);

      if (i < uSegments && j < vSegments) {
        const a = i * (vSegments + 1) + j;
        const b = a + vSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return geometry;
}
