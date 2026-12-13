import type { FlowerColorSet } from '../../../sources/procedural/botanical';

/**
 * 牡丹物体的配色契约。
 *
 * 字段名与 `FlowerColorSet` 完全一致，因为装配器只认识那六个色素槽位；
 * 物体不应该知道某个效果额外需要的 UI 字段（色卡、粒子颜色等），
 * 那些属于效果层的 `PeonyPaletteSpec`，用 `extends` 叠加即可。
 *
 * 这是“物体库不反向依赖效果”的关键：配色契约由物体定义，
 * 效果在它之上追加展示信息，而不是让物体去读效果的配置模块。
 */
export interface PeonyPalette extends FlowerColorSet {
  id: string;
  name: string;
}

/**
 * 物体自带的默认配色。
 *
 * 一个可复用物体必须能在“没有任何效果配置”的情况下独立成立，
 * 否则它就不是库，只是一个被拆出来的内部模块。
 */
export const DEFAULT_PEONY_PALETTE: PeonyPalette = {
  id: 'crimson-velvet',
  name: '绯红夜牡丹',
  base: '#1c0309',
  mid: '#6e0e2a',
  tip: '#de2f62',
  glow: '#fb7185',
  core: '#ff9d6e',
  stamen: '#ffc845',
};
