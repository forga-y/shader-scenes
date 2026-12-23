/**
 * 物体库（Subject Library）。
 *
 * 一个场景里“看得见的东西”住在这里，效果（`src/effects/`）只负责编排它们。
 *
 * 分层约定：
 *
 * ```
 * effects/   ← 编排：时间轴、参数、相机、布光情绪、后处理、构图
 *    ↓ 只允许向下依赖
 * subjects/  ← 物体：花、蝶、瓶、枝……（形态数据 + 材质身份 + 创建入口）
 *    ↓
 * sources/procedural/  ← 几何构造源：参数化曲面与通用装配器
 * rendering/           ← 渲染原语：背景、光幕、粒子、后处理
 * ```
 *
 * 判据很简单：**如果一段代码描述的是“东西长什么样”，它属于 subjects；
 * 如果描述的是“这一刻怎么被看见”，它属于 effects。**
 *
 * 新增物种只需要在 `flora/` 下加一个目录，导出 `create<Species>Subject`；
 * 现有场景无需改动即可复用。
 */
export * from './flora';
export * from './fauna/frostButterfly';
export * from './fauna/frostButterfly/lamp';
export * from './fauna/chrysalis';
export * from './objects';
export * from './mineral/frostCrystal';
export * from './mineral/frostPane';
