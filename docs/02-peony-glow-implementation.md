# 「微光牡丹与晨露（Peony Glow）」技术实现文档

本文档详细记录核心效果 `src/effects/peony-glow/` 的数学建模、GLSL 着色器注入、实例化水珠锚定及后处理参数标定。

---

## 1. 参数化花瓣几何（`src/sources/procedural/createPetalGeometry.ts`）

牡丹花瓣不依赖外部 `.glb` 模型，而是基于二维归一化参数域 $(u \in [-1, 1],\; v \in [0, 1])$ 在代码中实时构建索引化 `BufferGeometry`：

- **轮廓包络（Obovate Silhouette）**：
  - 基部（$v \to 0$）收窄为花爪（`clawWidth`），中部至上部展开为圆润倒卵形（$\sin(v^{0.7}\pi)^{0.78}$）。
  - 顶部中央通过高次高斯衰减扣除轻微花瓣裂口（`topNotch`），避免几何过于生硬。
- **三维弯曲与褶皱**：
  - **纵向内凹与横向卷边**：使花瓣凹面统一朝向 `-Z`（花心方向），外层护瓣则在末端（$v^{2.6}$）自然向 `+Z` 外翻。
  - **双频波浪褶边**：沿上缘叠加正余弦波（`ruffleFreq` / `ruffleAmp`）模拟牡丹特有的皱褶瓣缘，并叠加放射状叶脉微凹槽。
- **基部枢轴与解析法线求值器**：
  - 所有花瓣顶点均以基部爪点 $(0, 0, 0)$ 为旋转枢轴，便于动态调整「盛开度」。
  - 额外导出 `evaluatePetalSurface(u, v, params, outPos, outNormal)`，通过有限差分计算任意曲面点的真实 3D 位置与法向量，供水珠系统精确贴合使用。

---

## 2. 黄金角叶序与复合装配（`objects/PeonyBuilder.ts`）

为呈现真实植物层叠感，整株牡丹由多部分组合装配至 `PeonyPlant`：

1. **花茎、叶柄与花托（Stem, Petioles & Receptacle）**：使用 `CatmullRomCurve3` + `createTaperedTubeGeometry` 生成自然收分的主茎与叶柄；3 个叶节点分别通过可见叶柄连接五出复叶，侧生花苞以短花梗连接叶腋；顶部通过 `LatheGeometry` 车削花托杯，外围环绕 5 片下垂花萼。
2. **花心与黄金花蕊簇（Carpels & Stamen Crown）**：中心包含 5 个雌蕊心皮，周围使用两套 `InstancedMesh`（各 128 个实例）沿黄金角（`137.508°`）螺旋分布细长花丝与高亮自发光花药；花药周围再以单次 `InstancedMesh` 点缀 256 颗程序化花粉颗粒。
3. **5 层同心花瓣轮（50 片花瓣）**：从内层紧抱花蕊的小瓣到外层舒展大瓣共分 5 轮（`7 / 9 / 11 / 12 / 11`），每轮配置 3 组微调几何变体与 3 组材质 tint / 粗糙度差异，并结合确定性随机（Mulberry32 PRNG）微调缩放与倾角；花瓣使用封闭薄壳（厚度 0.008），自阴影以着色器空腔遮蔽替代。
4. **中心点光源**：在花蕊正上方放置暖色 `PointLight`，配合呼吸脉动点亮半透明内瓣。
5. **程序化叶片材质**：`materials/LeafMaterial.ts` 生成主脉 / 侧脉高度场、Sobel 法线与低饱和叶绿素色差；叶片带轻微 Sheen、透光回退与轮廓光；每片复叶增加可见叶轴，使五枚小叶沿短轴分布。
6. **形态定义与叶片风场**：花瓣轮、叶节点、叶柄、侧生花苞与主体取景范围集中定义在 `objects/PeonyMorphology.ts`；`setOpenness(value, stagger)` 让外轮先行、内轮跟随；叶片与叶柄使用共享风场 + 弹簧/阻尼层级，产生相位滞后与轻微扭转；主茎通过顶点着色器沿高度连续弯曲，JS 同步叶片挂点、花托与花头；花头独立为 `headGroup`，相对主茎做小幅惯性滞后。
7. **双层主体取景**：花冠近景使用 `getSubjectFrame()` 的紧凑边界；`plant` 预设通过 `CameraPreset.subjectFrame` 声明全株边界，竖屏时拉远相机而不是缩小植株。

---

## 3. 次表面散射与脉络 GLSL 注入（`materials/PetalMaterial.ts`）

直接继承 `THREE.MeshPhysicalMaterial` 保留 PBR 丝绒高光（`sheen`）与 `RoomEnvironment` 环境反射，并通过 `onBeforeCompile` 注入自定义着色逻辑：

- **独立 Varying 传递**：显式声明 `vPetalUv` 与 `vPetalWorldPos`，避免无漫反射贴图时受 `USE_UV` 宏裁剪影响。
- **顶点层（`#include <begin_vertex>`）**：以 `pow(uv.y, 1.55)` 作为权重，仅让花瓣上端随时间柔和呼吸摆动，基部纹丝不动。
- **颜色层（`#include <color_fragment>`）**：实现基部深色 → 中部主色 → 瓣尖浅粉的三段过渡，并利用极角三角函数叠加细密放射状叶脉纹路。
- **自发光层（`#include <emissivemap_fragment>`）**：组合 **Fresnel 边缘轮廓透光**、**瓣缘高光掩码**、**叶脉发光** 以及 **距花心距离指数衰减的核心透射（`coreScattering`）**，最终乘以 `uGlowIntensity` 驱动 HDR 泛光。

---

## 4. 曲面锚定露珠与花粉粒子

- **水珠系统（`objects/DewDropSystem.ts`）**：筛选中/外层花瓣，使用 `MeshPhysicalMaterial`（`ior: 1.333`, `transmission: 0.96`, `clearcoat: 1.0`）单次实例化渲染 80+ 颗水珠；通过花瓣矩阵 `matrixWorld` 实时同步位置并沿法线略微压扁形成贴附半月板效果。
- **花粉散景粒子（`objects/PollenParticleSystem.ts`）**：使用自定义 `ShaderMaterial` + `AdditiveBlending` 绘制软边圆形散景微粒，在花朵四周缓慢螺旋上升并闪烁。
