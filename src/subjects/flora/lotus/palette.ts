/**
 * 莲花主体配色（只描述花本身：花瓣、花托、雄蕊、暖芯）。
 *
 * 水面、天幕、光束、雾等环境色属于场景配色（`scenes/mud-and-skylight/config.ts`），
 * 这里不掺入——物体不知道夜色长什么样。
 */
export interface LotusFlowerPalette {
  /** 花爪淡青 */
  claw: string;
  /** 瓣身素白 */
  body: string;
  /** 瓣尖薄透色 */
  tip: string;
  /** 瓣尖/瓣缘的淡绯色（白莲品种常见的色素沉积，暗场里保留花的固有色） */
  blush: string;
  /** 水墨晕染沉积色 */
  ink: string;
  /** 冷青菲涅尔边缘色 */
  rim: string;
  /** 暖蜡透光色（着色器用） */
  core: string;
  /** 花心点光颜色（照亮花托/雄蕊/露珠） */
  coreLight: string;
  /** 莲蓬表皮 */
  pod: string;
  /** 种子孔 */
  seed: string;
  /** 花丝 */
  filament: string;
  /** 花药 */
  anther: string;
}

export const DEFAULT_LOTUS_PALETTE: LotusFlowerPalette = {
  claw: '#b6cdc4',
  body: '#edf2ec',
  tip: '#d8ecec',
  blush: '#e2aeb8',
  ink: '#6d8794',
  rim: '#a6d8e4',
  core: '#ffb05e',
  coreLight: '#ffb264',
  pod: '#b4c6ae',
  seed: '#26342e',
  filament: '#d6c8a4',
  anther: '#e3b05a',
};
