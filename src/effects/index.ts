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
 * - `atmosphere/contactRipples`  接触水纹：漂浮物的吃水线亮边 + 向外扩散的涟漪
 * - `atmosphere/lightShafts`     方向光束：斜向月光带 + 月晕（给出"光从哪来"）
 * - `atmosphere/nightHorizon`    夜的纵深：天幕地平辉光 + 远岸剪影 + 远水月光路 + 月亮
 * - `atmosphere/mistBank`        低空薄雾：贴地/贴水的漂移雾带
 * - `atmosphere/softGlow`        柔光晕：始终面向相机的加法柔光面片
 * - `atmosphere/layeredStars`    分层星空：远层静止 / 中层微闪 / 近层景深虚化
 * - `atmosphere/ambientHaze`     体积氛围雾：外围一圈大而极淡的软斑
 * - `particles/fallingMotes`     飘落光粒：进度解析求值的下落拖尾光点
 * - `particles/pointerMotes`     指针光粒：悬浮主体时在世界空间落下的短寿命光粒
 * - `atmosphere/pointerRipples`  指针涟漪：鼠标轻拂水面时激起的世界坐标波纹
 * - `particles/fireflies`        浮游萤火：缓慢漂移/呼吸闪烁的暖光点（可镜像）
 * - `atmosphere/inkWater`        墨色水面：墨纹法线 + 解析涟漪 + 花托遮罩/弯月面 + 双层焦散 + 水下倒影残线
 * - `atmosphere/inkSky`          沉雾天幕：墨蓝渐变 + 云隙裂隙（天光来源）
 * - `atmosphere/waterMist`       贴水低雾：0–0.4m 指数衰减 + 涟漪推挤 + 白气环
 * - `light/tyndallShafts`        丁达尔薄纱光束：沿光束轴线的体积薄纱 + 云隙遮罩条纹
 * - `particles/beamDust`         光束尘埃：顺风慢漂、入光微亮的低密度浮尘
 * - `atmosphere/mirrorPool`      墨色镜池：半透墨色水面 + 共用涟漪数组（落花/雨纹/互动）+ 雨纹
 * - `particles/rainStreaks`      夜雨雨丝：进度解析的细斜冷灰雨线，按雨量阈值显隐
 * - `atmosphere/overcastNightSky` 阴夜天幕：圆筒渐变 + 云后月晕 + 云絮 + 极淡远星
 * - `particles/lightPlume`        光羽：同一批粒子的涌泉 / 星海 / 漏斗三形态（进度解析求值）
 * - `atmosphere/gradientDome`     渐变天幕：内向球壳三段渐变 + 地平线一线辉光
 * - `particles/starMap`           星图：同一批星点的翅上霜晶 / 夜空星图 / 回脉暖线三形态
 * - `particles/fireAshBloom`      烟花 / 银灰 / 银花：同一批粒子的升空炸开 / 落灰 / 沿裂纹开花三形态
 *
 * 新增效果的判断标准：**它能不能被第二个场景用不同参数复用？**
 * 不能，就说明它是场景的一部分，不要放进来。
 */
export * from './types';
export * from './atmosphere/nocturnalStage';
export * from './atmosphere/waterSurface';
export * from './atmosphere/waterMirror';
export * from './atmosphere/contactRipples';
export * from './atmosphere/pointerRipples';
export * from './atmosphere/lightShafts';
export * from './atmosphere/nightHorizon';
export * from './atmosphere/mistBank';
export * from './atmosphere/softGlow';
export * from './atmosphere/layeredStars';
export * from './atmosphere/ambientHaze';
export * from './particles/fallingMotes';
export * from './particles/pointerMotes';
export * from './particles/fireflies';
export * from './atmosphere/inkWater';
export * from './atmosphere/inkSky';
export * from './atmosphere/waterMist';
export * from './light/tyndallShafts';
export * from './particles/beamDust';
export * from './atmosphere/mirrorPool';
export * from './atmosphere/planarMirror';
export * from './particles/rainStreaks';
export * from './atmosphere/overcastNightSky';
export * from './particles/lightPlume';
export * from './particles/starMap';
export * from './particles/fireAshBloom';
export * from './atmosphere/gradientDome';
export * from './atmosphere/autumnSky';
export * from './atmosphere/sunShafts';
export * from './atmosphere/wakeField';
export * from './atmosphere/stormSky';
export * from './atmosphere/riftBeam';
export * from './atmosphere/coastSea';
export * from './atmosphere/coastMist';
export * from './particles/mapleFall';
export * from './motion/bloomCycle';
export * from './light/beamSculpture';
export * from './atmosphere/frostSky';
export * from './atmosphere/frostMist';
export * from './atmosphere/frostDust';
export * from './particles/cellDust';
export * from './light/seamLight';
export * from './light/fireFlame';
export * from './light/warmStream';
export * from './particles/frostFall';
