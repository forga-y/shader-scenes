import type * as THREE from 'three';

/**
 * 花卉材质共享的灯向快照。
 *
 * 花瓣与叶片都按“主光 / 轮廓光”两盏灯做透光与边缘计算，
 * 因此这里统一成一份契约，避免每个材质各写一份同形状接口。
 *
 * 约定：所有方向与颜色都在**世界空间**，由 `EffectContext.lighting` 提供。
 * 材质内部必须把法线换算到世界空间再点乘，不能混用视图空间向量。
 */
export interface FlowerLightRig {
  keyDirection: THREE.Vector3;
  rimDirection: THREE.Vector3;
  keyColor: THREE.Color;
  rimColor: THREE.Color;
}
