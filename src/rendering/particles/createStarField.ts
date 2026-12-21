import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';

export interface StarFieldOptions {
  /**
   * 壳层内半径占比（0..1）：星点分布在 `[radius·innerRatio, radius]` 的球壳上。
   * 默认 0.35（充满一个球体）。夜景主体需要"远天"时传 0.8 以上，
   * 免得星点落在主体与相机之间、读成飘在镜头前的光斑。
   */
  innerRatio?: number;
  /**
   * 最低仰角（度）：低于该仰角的星点不生成。默认不限制。
   * 有地平线 / 水面的夜景传 4–8，水面以下不再有星。
   */
  minElevation?: number;
  /** 点径（世界单位，sizeAttenuation 生效）。远壳层需要按距离放大才读得出来。 */
  size?: number;
}

/**
 * 球面深空背景星场原语：用于暗夜场景中建立空间纵深参照。
 */
export function createStarField(
  count = 950,
  radius = 18,
  seed = 91,
  options: StarFieldOptions = {},
): THREE.Points {
  const random = createSeededRandom(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color(0x8bdedb),
    new THREE.Color(0xa5a4ff),
    new THREE.Color(0xf1c98b),
  ];
  const innerRatio = Math.min(1, Math.max(0, options.innerRatio ?? 0.35));
  const minElevation = options.minElevation ?? -90;
  const maxPhi = Math.PI / 2 - (minElevation * Math.PI) / 180;

  for (let i = 0; i < count; i += 1) {
    const r = radius * (innerRatio + random() * (1 - innerRatio));
    const theta = random() * Math.PI * 2;
    // 均匀球面采样 + 仰角下限（拒绝采样，固定次数后夹紧，保证确定性）
    let phi = Math.acos(2 * random() - 1);
    for (let attempt = 0; attempt < 6 && phi > maxPhi; attempt += 1) {
      phi = Math.acos(2 * random() - 1);
    }
    if (phi > maxPhi) phi = maxPhi;

    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const color = palette[Math.floor(random() * palette.length)];
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  const material = new THREE.PointsMaterial({
    size: options.size ?? 0.032,
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const stars = new THREE.Points(geometry, material);
  stars.name = 'ambient-star-field';
  return stars;
}
