/**
 * 道具 / 装饰物体库（Subjects）。
 *
 * 所有可复用装饰都在这里定义「是什么」（几何 + 材质身份 + 自带发光 + 摆动动画），
 * 不依赖任何 scene / effects；场景只负责摆放、数量、配色与时间轴亮度。
 * 当前包含：
 *   - lantern/        中式宫灯（挂点垂挂，纸罩自发光 + 流苏）
 *   - wishingPlaque/  许愿牌（木牌 + 红绳 + 红穗 + 程序化发光字迹）
 *   - driftBottle/    漂流瓶（玻璃瓶 + 软木塞 + 瓶内信笺微光，随水起伏）
 *   - starBottle/     星屑琉璃瓶（有壁厚玻璃 + 瓶内光海 + 光核 + 悬浮星屑；液面高度是读数）
 */
export {
  createLanternSubject,
  DEFAULT_LANTERN_PALETTE,
  type LanternPalette,
  type LanternSubject,
  type LanternSubjectOptions,
} from './lantern';
export {
  createWishingPlaqueSubject,
  DEFAULT_WISHING_PLAQUE_PALETTE,
  type WishingPlaquePalette,
  type WishingPlaqueSubject,
  type WishingPlaqueSubjectOptions,
} from './wishingPlaque';
export {
  createDriftBottleSubject,
  DEFAULT_DRIFT_BOTTLE_PALETTE,
  type DriftBottlePalette,
  type DriftBottleSubject,
  type DriftBottleSubjectOptions,
} from './driftBottle';
export {
  createStarBottleSubject,
  starBottleInnerRadiusAt,
  DEFAULT_STAR_BOTTLE_PALETTE,
  STAR_BOTTLE_HEIGHT,
  STAR_BOTTLE_MOUTH_Y,
  STAR_BOTTLE_MOUTH_RADIUS,
  STAR_BOTTLE_INNER_BOTTOM,
  STAR_BOTTLE_INNER_TOP,
  type StarBottlePalette,
  type StarBottleState,
  type StarBottleSubject,
  type StarBottleSubjectOptions,
  type StarBottleLighting,
} from './starBottle';
export {
  createStarBottlePlinth,
  type StarBottlePlinth,
  type StarBottlePlinthState,
} from './starBottle/plinth';
