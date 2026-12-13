import * as THREE from 'three';

/**
 * 旋转车削生成通用容器/花瓶 LatheGeometry。
 * profile 格式为 [radius, y] 点列（从底部中心到瓶口内壁闭合轮廓）。
 */
export function buildVesselLatheGeometry(
  profile: ReadonlyArray<readonly [number, number]>,
  radialSegments = 52,
): THREE.LatheGeometry {
  const vectors = profile.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(vectors, radialSegments);
}
