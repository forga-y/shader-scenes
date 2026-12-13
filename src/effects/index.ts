/**
 * 效果库（Effect Library）。
 *
 * 这一层是**可复用的视觉处理**，不是作品。
 * 作品在 `src/scenes/`，物体在 `src/subjects/`。
 *
 * ```
 * subjects/   东西是什么
 * effects/    怎么被看见      ← 本层
 * scenes/     这一件作品
 * ```
 *
 * 现有条目：
 * - `atmosphere/nocturnalStage`  夜景舞台：光池 + 空气光 + 景深尘埃 + 暗调调色
 * - `motion/bloomCycle`          花期开合：绽放包络 + 光浪扫掠
 *
 * 新增效果的判断标准：**它能不能被第二个场景用不同参数复用？**
 * 不能，就说明它是场景的一部分，不要放进来。
 */
export * from './types';
export * from './atmosphere/nocturnalStage';
export * from './motion/bloomCycle';
