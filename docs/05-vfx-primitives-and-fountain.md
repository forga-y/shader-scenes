# 粒子特效底座升级与「闪耀粒子喷泉（08）」实现记录

本文档说明为满足 **Sparkling Particle Fountain（闪耀粒子喷泉）** 等实时粒子 VFX 需求，对项目骨架进行的五项底座升级及 `08 particle-fountain` 示例落地方案。

---

## 1. 骨架五项核心升级

1. **环境与布光情绪隔离（`EffectContext` + `StudioLighting.ts`）**
   - 新增 `setBackground(color)`、`setFog(color, density)` 与 `setLightingMood(mood)`（支持 `studio-warm` / `nocturnal-cool` / `neutral-gallery` / `abyssal-minimal`）。
   - 冷色调粒子特效或透明玻璃容器不再受默认牡丹暖粉三点光的杂散染色影响。
2. **多源资源与瓶身几何工具（`src/sources/`）**
   - `models/loadNormalizedGltf.ts`：封装 `GLTFLoader` + `DRACOLoader` 异步加载与自动包围盒归一化。
   - `svg/sampleSvgToCurves.ts`：封装 `SVGLoader` 将矢量线稿解析为居中 Y-Up 的 `CatmullRomCurve3` 曲线簇。
   - `procedural/createVesselGeometry.ts`：提供通用车削瓶身 `LatheGeometry` 轮廓构造器。
   - `rendering/materials/createGlassVesselMaterial.ts`：带 GLSL 菲涅尔边缘高光的透明琉璃/玉瓷物理材质工厂。
3. **公共 GLSL 噪声块（`src/rendering/shaders/glslNoise.ts`）**
   - 抽离三维 Simplex Noise（`snoise3D`）与无散度 Curl Noise（`curlNoise3D`），避免多套粒子着色器重复维护噪声算法。
4. **Sparkle 星芒 + 深度散景（Depth Bokeh）粒子原语（`src/rendering/particles/createSparkleParticleSystem.ts`）**
   - 解决后处理 `BokehPass` 对 `AdditiveBlending` 粒子失效的问题：直接在顶点与片元着色器中依据相机视距计算离焦度，聚焦颗粒呈现锐利内核与四芒星衍射闪烁，离焦前景/远景微粒平滑扩斑为光学散景圆斑，并结合 Curl Noise 实现丝滑湍流。
5. **体积丝带拖尾原语（`src/rendering/trails/createParticleRibbonTrails.ts`）**
   - 解决 WebGL 下 `LineBasicMaterial` 恒定 1px 宽的局限：采用单次合批 Indexed Triangle-Strip + 顶点着色器相机面向挤出（Billboarding），实现头部高亮饱满、尾部针尖羽化的真三维体积拖尾，且支持时间轴进度条任意双向回溯。

---

## 2. 08 号示例：`src/effects/particle-fountain/`

- **琉璃瓶体**：以 `createGlassVesselMaterial(..., 'crystal-glass')` 构造 `IOR 1.48` 折射透明瓶体（软件光栅下自动回退轻量半透明边界）。
- **多层粒子协同**：
  - 76 束体积丝带流光从瓶口垂直涌起后受重力与螺旋力场弯曲垂落；
  - 2,200 颗主喷泉火花 + 360 颗前后景大光斑 Bokeh 微粒在全 GPU 着色器中随 `TimelineController`（`瓶底聚能 → 喷泉涌升 → 星芒绽放 → 垂落回环`）循环演绎。
- **三套夜色主题**：`星穹蔚蓝`、`香槟金雨`、`紫晶幻昼`。
