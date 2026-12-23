/**
 * 《化蛹》主体色板。
 *
 * 只描述「这东西是什么颜色」，不含氛围档（`look`）与显示域调色——
 * 氛围层的压暗 / 提纯 / 通道偏移由场景 `look.ts` 通过 `tintDisplayColor()` 完成。
 * 暖只出现在：壳逆光与亮缝、光尘、旧斑、眼斑、新蛹回响；其余全是冷青墨绿。
 */
export interface ChrysalisPalette {
  /** 蛹壳本体 / 边光 / 暗侧 / 内壁 */
  shell: string;
  shellRim: string;
  shellDark: string;
  shellInner: string;
  /** 虫影与新幼虫 */
  grub: string;
  grubEdge: string;
  /** 4 处翅原基（淡青蜡片，不发光） */
  primordia: string;
  /** 旧斑：琥珀核 + 暖边 */
  speckCore: string;
  speckRim: string;
  /** 光尘：脉（冷银）/ 鳞（暖乳白）/ 身体 */
  dustVein: string;
  dustScale: string;
  dustBody: string;
  /** 亮缝 / 壳内暖光 */
  seam: string;
  interior: string;
  /** 成蝶：翅膜 / 翅膜暗面 / 深脉 */
  membrane: string;
  membraneShade: string;
  vein: string;
  /** 眼斑同心环：瞳核 / 虹膜 / 暗环 / 外缘 */
  eyespotPupil: string;
  eyespotIris: string;
  eyespotRing: string;
  eyespotCream: string;
  /** 蝶身、六足、触角 */
  body: string;
  /** 叶背 / 叶脉 / 叶缘 / 叶后透光暖白 / 丝 / 卵 */
  leafDeep: string;
  leafMid: string;
  leafVein: string;
  leafEdge: string;
  leafWarm: string;
  silk: string;
  egg: string;
  /** 背景与天幕 */
  background: string;
  dome: { top: string; mid: string; bottom: string; glow: string };
  fog: string;
  gradeShadow: string;
  gradeHighlight: string;
}

/** 默认配色：琥珀叶背 */
export const DEFAULT_CHRYSALIS_PALETTE: ChrysalisPalette = {
  shell: '#c97a2e',
  shellRim: '#ffcf8a',
  shellDark: '#4a2a14',
  shellInner: '#7a3d12',
  grub: '#1a120c',
  grubEdge: '#ffcf8a',
  primordia: '#8fd2dc',
  speckCore: '#8a4a1e',
  speckRim: '#ffcf8a',
  dustVein: '#d8ecf2',
  dustScale: '#fff1cf',
  dustBody: '#ffd27a',
  seam: '#fff1cf',
  interior: '#ffb04a',
  membrane: '#efe6d2',
  membraneShade: '#cbb99a',
  vein: '#6b5a44',
  eyespotPupil: '#ffb04a',
  eyespotIris: '#ffd27a',
  eyespotRing: '#3a2a1c',
  eyespotCream: '#fff3d8',
  body: '#3a2c1e',
  leafDeep: '#0e2224',
  leafMid: '#1a3a38',
  leafVein: '#3f7a6a',
  leafEdge: '#234a44',
  leafWarm: '#fff0d2',
  silk: '#e8dcc0',
  egg: '#d8cdb4',
  background: '#091510',
  dome: { top: '#07120e', mid: '#10241d', bottom: '#08130f', glow: '#3d6a54' },
  fog: '#11251f',
  gradeShadow: '#0d2420',
  gradeHighlight: '#ffe0b0',
};
