# 「微光牡丹与晨露（Peony Glow）」技术实现文档

本文档详细记录核心作品：物体层 `src/subjects/flora/peony/` 与编排层 `src/effects/peony-glow/` 的数学建模、GLSL 着色器注入、实例化水珠锚定及后处理参数标定。

---

## 1. 参数化花瓣几何（`src/sources/procedural/botanical/petalProfile.ts`）

牡丹花瓣不依赖外部 `.glb` 模型，而是基于二维归一化参数域 $(u \in [-1, 1],\; v \in [0, 1])$ 在代码中实时构建索引化 `BufferGeometry`。

花瓣曲面由 `PetalProfile` 参数决定，**不再由 `'peony' | 'lotus'` 枚举分支决定**——这是同一套模型能复用到其它花种的前提：

- **轮廓包络（Obovate Silhouette）**：
  - `clawWidth` 控制基部花爪宽度；`bellyPosition` / `bellySharpness` 控制最宽处位置与上升曲线；
  - `apexTaper` + `shoulder` / `shoulderPower` 控制顶缘收束与肩部弧度；
  - `notchCount` / `notchDepth` 扣除顶缘缺刻，`marginWave` / `marginWaveFreq` / `asymmetry` 打破左右对称。
  - **轮廓在 $v=0$ 与 $v=1$ 处保留最小宽度**：轮廓归零会让网格塌成一点，`computeVertexNormals` 随即产生垃圾法线，花瓣会渲染成揉皱的纸。
- **三维弯曲与褶皱**：`cupDepth` / `cupBias`（杯状内凹）、`edgeCurl`（侧缘卷边）、`tipRecurve`（瓣尖外翻）、`ruffleAmp` / `ruffleFreq`（皱褶瓣缘）、`twist`（沿长轴扭转）。
- **封闭薄壳**：`petalThicknessAt(u, v, thickness)` 给出根部厚、侧缘薄、顶缘更薄的厚度分布；前表面、后表面与四周边条使用**独立顶点**合并，避免 `computeVertexNormals` 把正面法线与边条法线平均。
- **基部枢轴与解析法线求值器**：
  - 所有花瓣顶点均以基部爪点 $(0, 0, 0)$ 为旋转枢轴，便于动态调整「盛开度」。
  - 额外导出 `evaluatePetalSurface(u, v, params, outPos, outNormal)`，通过有限差分计算任意曲面点的真实 3D 位置与法向量，供水珠系统精确贴合使用。

`src/sources/procedural/createPetalGeometry.ts` 现在只是把旧的 `PetalShapeParams` 映射到 `PetalProfile` 的**兼容门面**（`crystal-lotus` 等仍在使用），已标记 `@deprecated`。

叶片使用同一套思路的 `leafProfile.ts`：轮廓（`ovateness` / `tipFalloff` / `lobe*` / `serration*`）+ 横截面（`midribCrease` 中脉 V 形折角、`bladeBulge` 半叶鼓起、`marginCurl` 叶缘下卷、`waveAmp` 叶缘波状）+ 纵向（`bladeArch` / `droop`）+ `twist`。只靠轮廓与下垂的叶片必然读成剪纸。

---

## 2. 黄金角叶序与复合装配（`src/sources/procedural/botanical/buildFlower.ts`）

为呈现真实植物层叠感，整株牡丹由通用装配器 `buildFlower(morphology, materialKit, …)` 组装。**牡丹是一个独立物体**：`subjects/flora/peony/morphology.ts` 是纯数据，`subjects/flora/peony/index.ts`（`createPeonySubject`） 只负责把牡丹的材质套件（`FlowerMaterialKit`）接上去。

1. **花茎、叶柄与花托（Stem, Petioles & Receptacle）**：使用 `CatmullRomCurve3` + `createTaperedTubeGeometry` 生成自然收分的主茎与叶柄；4 个叶节点分别通过可见叶柄连接五出复叶，侧生花苞以短花梗连接叶腋；顶部通过 `LatheGeometry` 车削花托杯，外围环绕 5 片花萼（花萼使用同一套 `PetalProfile` 曲面）。
   - 叶节点与侧苞的 `t` 在 `stem.foliageSpan` 声明的**可见高度区间**内解释，用二分法在茎曲线上按高度求解；因此把茎向画外延长（让茎的下端出画）不会带动叶片位置。
   - 茎材质沿高度做青绿 → 泛紫红的色素渐变，渐变区间同样取自可见区间而不是茎的几何底端。
2. **花心与黄金花蕊簇（Carpels & Stamen Crown）**：中心包含 5 个雌蕊心皮，周围使用两套 `InstancedMesh`（各 128 个实例）沿黄金角（`137.508°`）螺旋分布细长花丝与自发光花药；花药周围再以单次 `InstancedMesh` 点缀 256 颗程序化花粉颗粒。
3. **5 层同心花瓣轮（50 片花瓣）**：从内层紧抱花蕊的小瓣到外层舒展大瓣共分 5 轮（`7 / 9 / 11 / 12 / 11`）。**每片花瓣拥有独立几何与独立材质**，尺寸 / 长度 / 相位 / 缺刻 / 边缘波 / 褶皱 / 扭转各自扰动（Mulberry32 确定性随机）；轮与轮之间用黄金角错开，层内用等分角 + 抖动；`imbricateRoll` + `shingleOffset` 让相邻花瓣像瓦片一样互相压叠而不是共面穿插；花瓣使用封闭薄壳（厚度 0.008），`shadowSide = BackSide` 承担层间投影。
4. **中心点光源**：在花蕊正上方放置暖色 `PointLight`，配合呼吸脉动点亮半透明内瓣。
5. **程序化叶片材质**：`subjects/flora/peony/materials/leafMaterial.ts` 生成主脉 / 侧脉高度场、Sobel 法线与叶绿素色差（沿叶长渐变 + 低频斑驳 + 叶缘略浅）；叶片带轻微 Sheen、透光回退与轮廓光；每片复叶带可见叶轴，五枚小叶沿短轴分布并各自扰动尺度与姿态。
6. **形态定义与叶片风场**：花瓣轮、叶节点、叶柄、侧生花苞与主体取景范围集中定义在 `subjects/flora/peony/morphology.ts`；`setOpenness(value, stagger)` 让外轮先行、内轮跟随；叶片与叶柄使用共享风场 + 弹簧/阻尼层级，产生相位滞后与轻微扭转；主茎通过顶点着色器沿高度连续弯曲，JS 同步叶片挂点、花托与花头；花头独立为 `headGroup`，相对主茎做小幅惯性滞后。
7. **双层主体取景**：花冠近景使用 `getSubjectFrame()` 的紧凑边界；`plant` 预设通过 `CameraPreset.subjectFrame` 声明全株边界，竖屏时拉远相机而不是缩小植株。

---

## 3. 次表面散射与脉络 GLSL 注入（`subjects/flora/peony/materials/petalMaterial.ts`）

直接继承 `THREE.MeshPhysicalMaterial` 保留 PBR 丝绒高光（`sheen`）与 `RoomEnvironment` 环境反射，并通过 `onBeforeCompile` 注入自定义着色逻辑：

- **独立 Varying 传递**：显式声明 `vPetalUv` 与 `vPetalWorldPos`，避免无漫反射贴图时受 `USE_UV` 宏裁剪影响。
- **顶点层（`#include <begin_vertex>`）**：以 `pow(uv.y, 1.55)` 作为权重，仅让花瓣上端随时间柔和呼吸摆动，基部纹丝不动。
- **颜色层（`#include <color_fragment>`）**：基部深色 → 中部主色 → 瓣尖亮色三段过渡；主色占据花瓣大部分面积，亮色只出现在薄缘；再乘上随轮层变化的空腔遮蔽，让碗状花冠的“深”立得住。
- **自发光层（`#include <emissivemap_fragment>`）**：
  - 视图向量、法线与灯向**统一到世界空间**（`inverseTransformDirection(normal, viewMatrix)`），灯向来自引擎导出的真实灯位 `EffectContext.lighting`；
  - 组合 **Barré-Brisebois 薄壁透光**、**Fresnel 边缘轮廓透光**、**距花心距离指数衰减的核心散射（`innerBowl`）**、**沿厚度图流动的光浪** 与 **极细丝绒星点高光**；
  - 透射光**乘上色素**（`mix(pigment, uGlowColor, 0.08)`）而不是叠加纯色——否则深色花瓣会被整体染亮，整朵花读成一种亮粉色；
  - 最终乘以 `uGlowIntensity` 驱动 HDR 泛光。

---

## 4. 曲面锚定露珠与花粉粒子

- **水珠系统（`subjects/flora/shared/petalDew.ts`）**：筛选中/外层花瓣，使用 `MeshPhysicalMaterial`（`ior: 1.333`, `transmission: 0.96`, `clearcoat: 1.0`）单次实例化渲染 80+ 颗水珠；通过花瓣矩阵 `matrixWorld` 实时同步位置并沿法线略微压扁形成贴附半月板效果。
- **花粉散景粒子（`subjects/flora/shared/pollenMotes.ts`）**：使用自定义 `ShaderMaterial` + `AdditiveBlending` 绘制软边圆形散景微粒，在花朵四周缓慢螺旋上升并闪烁。
