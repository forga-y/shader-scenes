/**
 * 梅花主体（物理主体轨道）：梅瓶 + 岸石 + 梅枝 + 108 朵梅花 + 星。
 *
 * - `palette.ts`    物体自身配色（瓶釉 / 石 / 枝 / 花瓣 / 花蕊 / 星）
 * - `vessel.ts`     梅瓶 / 岸石的位置、器形剖面与「枝条避让瓶体」的几何事实
 * - `morphology.ts` 折线梅枝骨架与 108 个花位（疏密、朝向、含苞度、距瓶口距离）
 * - `blossom.ts`    五瓣梅花几何（花瓣 + 萼片 + 蕊丝 + 花药，含苞度在顶点着色器里开合）
 * - `hardware.ts`   梅枝渐细管、梅瓶车削、岸石
 * - `materials.ts`  共享光照 / 湿润 / 星枝 / 涟漪数组的材质库（本体与镜像同一段着色器）
 * - `arrangement.ts` 一瓶梅：真实组 + 镜像倒影组 + 108 朵花的逐朵生命周期
 * - `stars.ts`      落花在水里的名字：星（占据倒影位置、随相机重算、出生闪亮）
 */
export * from './palette';
export * from './vessel';
export * from './morphology';
export * from './blossom';
export * from './hardware';
export * from './materials';
export * from './arrangement';
export * from './stars';
