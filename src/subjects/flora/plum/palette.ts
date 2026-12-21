/**
 * 梅花主体配色（物体层）。
 *
 * 这里只定义「物体自己的颜色」：瓶釉、岸石、枝、花瓣、花蕊、星。
 * 天幕 / 水面 / 雨丝属于场景，不在这里。
 */
export interface PlumFlowerPalette {
  /** 梅瓶釉色 */
  vase: string;
  /** 梅瓶口沿与冷青描边 */
  vaseRim: string;
  /** 岸石 */
  stone: string;
  /** 岸石受光缘 */
  stoneRim: string;
  /** 梅枝墨褐 */
  branch: string;
  /** 梅枝逆光描边 */
  branchRim: string;
  /** 花瓣瓣身（乳白） */
  petalBody: string;
  /** 花瓣瓣缘与瓣尖淡绯 */
  petalBlush: string;
  /** 花瓣瓣爪冷青 */
  petalClaw: string;
  /** 暖色花瓣（偏粉的个体） */
  petalWarm: string;
  /** 蕊丝 */
  stamen: string;
  /** 花药 */
  anther: string;
  /** 花萼 */
  calyx: string;
  /** 星的光晕 */
  star: string;
  /** 星的光核 */
  starCore: string;
  /** 星枝辉光 */
  starBranch: string;
}

export const DEFAULT_PLUM_PALETTE: PlumFlowerPalette = {
  vase: '#cfd8d2',
  vaseRim: '#e8f1f4',
  stone: '#141a20',
  stoneRim: '#46586a',
  branch: '#17141a',
  branchRim: '#a9bccb',
  petalBody: '#f2e8e4',
  petalBlush: '#e8a9b8',
  petalClaw: '#9fb6bd',
  petalWarm: '#f4c6c4',
  stamen: '#d9b877',
  anther: '#f7d98f',
  calyx: '#5b3a3f',
  star: '#ffd9a8',
  starCore: '#fff4e0',
  starBranch: '#e8dcc8',
};
