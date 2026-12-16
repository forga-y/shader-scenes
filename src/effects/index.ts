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
 * 两种形态：
 * - `Effect`（舞台类）：自己 attach 到 scene、自己管后处理。
 * - `EffectLayer`（图层类）：只产出 `THREE.Object3D` + update / 配色 / 清理，
 *   挂到哪一层由场景决定；同一图层可被多个场景以不同参数复用。
 *
 * 现有条目：
 * - `atmosphere/nocturnalStage`  夜景舞台：光池 + 空气光 + 景深尘埃 + 暗调调色（Effect）
 * - `motion/bloomCycle`          花期开合：绽放包络 + 光浪扫掠（Effect）
 * - `light/beamSculpture`        光束雕刻：把表面数据照成发光雕塑（Effect）
 * - `atmosphere/waterSurface`    水面：水平面片 + 池光 + 低频水纹 + 周期涟漪环
 * - `atmosphere/waterMirror`     镜像倒影：克隆发光体、压缩纵深、共享 uniform、渐隐
 * - `atmosphere/lightShafts`     方向光束：斜向月光带 + 月晕（给出"光从哪来"）
 * - `atmosphere/mistBank`        低空薄雾：贴地/贴水的漂移雾带
 * - `atmosphere/softGlow`        柔光晕：始终面向相机的加法柔光面片
 * - `atmosphere/ambientHaze`     体积氛围雾：外围一圈大而极淡的软斑
 * - `particles/fallingMotes`     飘落光粒：进度解析求值的下落拖尾光点
 * - `particles/fireflies`        浮游萤火：缓慢漂移/呼吸闪烁的暖光点（可镜像）
 *
 * 新增效果的判断标准：**它能不能被第二个场景用不同参数复用？**
 * 不能，就说明它是场景的一部分，不要放进来。
 */
export * from './types';
export * from './atmosphere/nocturnalStage';
export * from './atmosphere/waterSurface';
export * from './atmosphere/waterMirror';
export * from './atmosphere/lightShafts';
export * from './atmosphere/mistBank';
export * from './atmosphere/softGlow';
export * from './atmosphere/ambientHaze';
export * from './particles/fallingMotes';
export * from './particles/fireflies';
export * from './motion/bloomCycle';
export * from './light/beamSculpture';
