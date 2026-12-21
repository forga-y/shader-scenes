/**
 * 植物物体库。
 *
 * 分工：
 * - `peony/` 等物种目录 = **具体物体**（形态数据 + 材质身份 + 创建入口）；
 * - `tree/` = 从真实图片采集轮廓生成的物体（换图片即换物体，算法不变）；
 * - `shared/` = **跨物种可复用的植物部件**（露珠、花粉、灯向契约、水珠材质）。
 *
 * 这一层不依赖 `src/effects/`。效果可以 import 物体，物体不允许反向 import 效果。
 */
export * from './shared';
export * from './peony';
export * from './lotus';
export * from './plum';
export * from './tree';
export * from './charredTree';
export * from './maple';
export * from './meadow';
export * from './coastMeadow';
