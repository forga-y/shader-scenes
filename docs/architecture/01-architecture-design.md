# 系统架构设计说明

本文档记录 **Luminaria Studio** 的整体工程架构、核心模块职责，以及对参考单页目录结构的专业评审与重构方案。

---

## 1. 架构设计目标

本项目定位为**可扩展的 3D / GLSL 生成艺术作品集**，需同时满足三项核心需求：
1. **发现（首页）**：用户通过网格或列表快速浏览多个作品，按系列筛选，并以最低信息密度进入作品详情。
2. **理解（详情页）**：在进入实时场景前，完整呈现创作陈述、实现要点、技术栈、配色与可复制的结构化生成提示词。
3. **体验（实时视口）**：全屏 3D 交互、时间轴与参数控制；返回按钮回到作品详情，形成“发现 → 理解 → 体验”的闭环。

工程层要求**高内聚、低耦合的插件式架构**：后续新增任意 Three.js 或自定义着色器作品时，只需聚焦作品自身的几何、材质与动画逻辑，无需重复编写渲染器、相机控制、灯光环境、后处理及资源销毁代码。

### 1.1 页面与路由

| 路由 | 页面组件 | 职责 |
| :--- | :--- | :--- |
| `#/` | `HomePortal` | 品牌主张、精选入口、网格 / 列表作品索引；视图偏好写入 `localStorage`。 |
| `#/effects/<id>` | `SceneDetailPage` | 创作陈述、实现要点、技术栈、配色、生成提示词复制、相邻与相关作品。 |
| `#/effect/<id>` | `EffectViewport` | 全屏实时场景；按需加载 Three.js 与对应效果分包。 |
| `#/studio` | `StudioPage` | 三层信息架构、架构评审、微光牡丹案例与扩展指南。 |

路由解析集中在 `src/routing.ts`，不引入额外路由依赖；哈希地址可静态部署、直接刷新与分享。未知作品或地址统一落到 `NotFoundPage`。

---

## 2. 原参考目录结构评审与演进

| 原参考目录问题 | 潜在工程风险 | 本项目重构方案 |
| :--- | :--- | :--- |
| `RendererManager`、`CameraController`、`BloomEffect` 耦合在 `peony-glow/` 内 | 后续每新增一个效果都要复制大量样板代码，无法在首页路由间平滑切换 | 下沉至共享内核 **`src/engine/`**，统一 DPR≤1.65 限幅与 `reducedMotion` 无障碍保护 |
| 入口 `main.js` 直接运行死循环，无统一异步生命周期接口 | 切换效果时旧场景显存与非 Three.js 资源无法彻底释放，易泄露内存 | 定义异步 **`SceneModule`** 契约，配套 **`DisposableRegistry`**（含 LIFO `defer()` 清理栈） |
| 跨场景重复编写点云采样、光束与脉络几何逻辑 | 随着效果从单株花朵拓展到图像雕刻与粒子森林，业务层出现大量重复代码 | 抽离 **`src/sources/`**（构造源）与 **`src/rendering/`**（粒子/光束原语），并隔离 **`src/experiments/`** 沙盒 |
| 全局可变 `config.js` 混杂常量与状态；游离 JS 缺乏类型校验 | Shader Uniform 类型错配与多效果配置污染不易在编译期暴露 | 全面采用 **TypeScript** 严格约束，拆分强类型 **`config.ts`**，由 **`scenesRegistry.ts`** 驱动 10 大场景 |

---

## 3. 核心目录职责总览

```text
src/
├── routing.ts                      # 哈希路由解析与页面地址生成
├── types/scene.ts                 # 异步 SceneModule 契约、详情与提示词类型
├── registry/
│   ├── scenesRegistry.ts          # 唯一效果注册中心（首页 / 详情 / 视口数据源）
│   └── sceneDetails.ts            # 创作陈述与结构化生成提示词
├── engine/                         # 共享 3D 渲染内核（所有效果通用）
│   ├── EngineHost.ts               # 引擎总控：异步 init 引导、delta<=0.05 钳制、ResizeObserver
│   ├── TimelineController.ts       # 统一时间轴控制器：播放/暂停、重播、倍速、进度拖拽与多幕分镜
│   ├── RendererManager.ts          # WebGLRenderer、DPR<=1.65 限幅、ACESFilmic、上下文丢失恢复
│   ├── CameraController.ts         # 主体自适应取景、平滑阻尼预设切换、循环运镜叠加（基准球坐标 + 偏移）与手动接管
│   ├── cameraMove.ts               # 运镜纯采样器：周期三次 Hermite 关键帧 + 整数周期呼吸（不依赖 three.js）
│   ├── StudioLighting.ts           # RoomEnvironment IBL 环境反射 + 多情绪三点布光隔离
│   ├── PostProcessingPipeline.ts   # HalfFloat EffectComposer + UnrealBloomPass + OutputPass
│   ├── DisposableRegistry.ts       # GPU 资源追踪 + LIFO 栈式 defer() 通用清理器
│   └── detectSoftwareGl.ts         # 软件光栅探测（SwiftShader/llvmpipe）与 fenceSync 节流
├── subjects/                       # 物体库：东西“是什么”（形态 + 材质身份 + 创建入口）
│   └── flora/
│       ├── shared/                 # 跨物种部件：灯向契约、水珠材质、花瓣露珠、花粉光点
│       └── peony/                  # 牡丹：morphology / palette / materials / createPeonySubject
├── effects/                        # 效果库：东西“怎么被看见”（可被任意场景复用的视觉处理）
│   ├── types.ts                    # Effect / SceneContext / EffectFrameState 契约
│   ├── atmosphere/nocturnalStage.ts # 夜景舞台：光池 + 空气光 + 景深尘埃 + 暗调调色
│   └── motion/bloomCycle.ts        # 花期开合：绽放包络 + 光浪扫掠
├── sources/                        # 跨效果可复用数据、模型与几何构造源
│   ├── image/sampleImageToPoints.ts
│   ├── models/loadNormalizedGltf.ts
│   ├── svg/sampleSvgToCurves.ts
│   └── procedural/{botanical/, createPetalGeometry.ts, createVascularPetalGeometry.ts, createVesselGeometry.ts}
├── rendering/                      # 跨效果可复用渲染原语与自定义着色器
│   ├── materials/createGlassVesselMaterial.ts
│   ├── shaders/glslNoise.ts
│   ├── particles/{createParticleCloud.ts, createSparkleParticleSystem.ts, createStarField.ts}
│   ├── trails/createParticleRibbonTrails.ts
│   └── beams/createBeam.ts
├── experiments/                    # 独立原型实验沙盒（不耦合生产注册表，可随时淘汰）
├── scenes/                         # 场景（作品）：物体 + 效果 + 时间轴 + 相机 + 布光 + 调色
│   │                               # 当前含 10 件作品，只做编排，不构造几何
│   ├── peony-glow/                 # 01 微光牡丹与晨露
│   ├── silk-wave/                  # 02 虹彩流体绸带
│   ├── crystal-lotus/              # 03 琉璃光核莲华
│   ├── tiger-awakening/            # 04 光之觉醒 · 全息虎首（图像粒子雕刻）
│   ├── vesper-bloom/               # 05 暮光绽放 · 维管光花
│   ├── memory-tree/                # 06 记忆之树 · 根脉光流
│   ├── plum-rain/                  # 07 夜梅微雨 · 落花星雨（交互涟漪）
│   ├── particle-fountain/          # 08 闪耀粒子喷泉 · 星屑琉璃瓶（Ribbon + Bokeh）
│   ├── nocturnal-wings/            # 09 蝶影 · 机械蝴蝶群风暴
│   └── garden-of-light/            # 10 万物生蝶 · 超现实微观梦境
├── components/                     # 页面层与可折叠控制坞
│   ├── SiteHeader.tsx              # 全站路由导航与源码导出
│   ├── HomePortal.tsx              # 首页：作品发现
│   ├── SceneDetailPage.tsx        # 详情：创作设定与提示词
│   ├── StudioPage.tsx              # 工程说明
│   ├── home/                       # Hero、网格 / 列表画廊
│   ├── studio/                     # 信息架构、案例、架构评审与扩展指南
│   ├── ui/                         # 公共 UI：SelectMenu 下拉与统一滚动条
│   └── viewport/                   # 全屏视口顶栏、场景选择与状态遮罩
├── hooks/                          # EngineHost 生命周期与视口快捷键封装
├── audio/                          # 程序化配乐：per-scene 谱面 + WebAudio 实时演奏引擎 + 事件音效
└── utils/                          # 数学常量、确定性 PRNG、提示词格式化、ZIP 打包器
```

---

## 4. 关键运行时保障机制

1. **隔离的 WebGL 挂载容器与异步引导**：`useEffectHost.ts` 为 `EffectViewport` 创建独立 `<div ref={canvasMountRef} />` 挂载点，将 WebGL 画布与 React HUD 控制层完全隔离，并通过 `EngineHost` 的 `onReady` / `onError` 回调确保异步图片采样点云构建完成后再揭开加载遮罩。
2. **显存与通用资源确定性回收**：切换作品或离开实时视口时，`EngineHost.dispose()` 会依次调用 `effect.dispose()` 与 `DisposableRegistry.disposeAll()`，先按逆序执行 `defer()` 清理回调，再遍历释放全部几何体、材质与纹理。
3. **高分屏功耗限幅与无障碍减动**：硬件环境下 `devicePixelRatio` 统一限幅至 `1.65`（兼顾 Retina 锐度与 `UnrealBloom` 像素填充率），同时检测 `prefers-reduced-motion` 自动收敛动画振幅与相机漂移。
4. **时间轴驱动的多幕动效架构**：通过 `TimelineController` 将动效时间与真实物理时钟解耦，支持空格键播放/暂停、倍速（0.5x~2x）、单次/循环切换及 60fps 零重渲染进度拖拽；暂停状态下仍保留 `OrbitControls` 镜头交互与参数实时预览。
5. **软件光栅无阻塞降级**：`detectSoftwareGl.ts` 通过 WebGL2 `UNMASKED_RENDERER_WEBGL` 识别无 GPU 硬件加速环境（如 SwiftShader），自动关闭多通道 `UnrealBloomPass` 与高开销 `transmission`，并使用 `gl.fenceSync` 等待绘制完成后再调度下一帧。
6. **静态封面图用途说明**：`public/assets/images/` 下的 10 张 SVG 封面**仅用于首页画廊、详情页主图与 WebGL 加载/恢复时的占位图**，3D 场景中的物体完全由数学公式、Canvas 像素采样与 GLSL 实时绘制。
7. **主体自适应取景**：效果可实现可选的 `getSubjectFrame()`，声明主体中心与横纵半宽。`CameraController` 在初始预设、切换预设和未手动交互的 Resize 时，按画布宽高比重新计算相机距离；预设可标记 `framing: 'contain' | 'none'`。该机制只移动相机，不缩放世界中的物体，避免改变光照、景深与交互尺度。

---

## 5. 详情数据与生成提示词契约

注册条目中的 `detail` 为必填字段，让页面层不硬编码作品信息，也保证新增作品时不得不补全理解层内容：

```ts
interface EffectDetail {
  statement: string[];
  prompt: {
    version: string;
    summary: string;
    sections: EffectPromptSection[];
    constraints: string[];
  };
}

interface SceneRegistryEntry {
  // ...作品元数据、配色、参数与动态加载器
  detail: EffectDetail;
}
```

约定：

1. `statement` 说明母题、视觉重心与整体气质，不在首页卡片重复。
2. `prompt.sections` 固定覆盖创作意图、视觉构图、材质与光照、动态与交互四类信息。
3. `constraints` 只写硬性约束，包括程序化生成边界、性能预算、降级路径与资源释放要求。
4. 详情页将提示词序列化为 Markdown 后复制，后续 Skill / 生成式流程必须以此为准，避免视觉与工程约束脱节。
5. `scenesRegistry.ts` 仍是页面数据的唯一入口；`sceneDetails.ts` 只提供按 id 索引的详情内容模块。

---

## 6. 主体取景与形态定义

### 6.1 `SubjectFrame`

```ts
interface SubjectFrame {
  target: [number, number, number];
  halfWidth: number;
  halfHeight?: number;
  padding?: number;
}

interface SceneModule {
  getSubjectFrame?(): SubjectFrame;
}
```

- `halfWidth` / `halfHeight` 是主体在取景平面上的半宽与半高，不是物体缩放值；
- 相机以 `halfWidth / tan(hFov/2)` 与 `halfHeight / tan(vFov/2)` 中更保守的距离取景；
- 镜头预设可选 `framing`：`contain` 完整容纳主体，`none` 保留刻意的微距或局部裁切；
- 用户手动拖拽或缩放后，Resize 不再强制夺回镜头；用户重新选择预设时恢复自动取景。

### 6.2 牡丹形态定义

牡丹是一个**物体**，住在 `src/subjects/flora/peony/`，不在场景目录里。
场景 `src/scenes/peony-glow/` 只负责把它与“夜景舞台”“花期开合”两个效果组合起来。
`morphology.ts` 把五层花瓣轮、花蕊数量、叶节点、叶柄、侧生花苞、开合延迟与双层取景范围抽离为纯数据；
形态的**解释**全部在跨效果共享的 `src/sources/procedural/botanical/buildFlower.ts` 里：

- `buildFlower` 读取 `FlowerMorphology`，`createPeonySubject` 只负责把牡丹的材质套件（`FlowerMaterialKit`）接上去，不在装配循环中写死层数、叶节点与花瓣尺寸；
- 新增一种花（玫瑰、莲、梅、山茶）只需要再写一份 `FlowerMorphology` + 一套材质套件，不应该再复制一份 Builder；
- 叶片与花瓣的曲面由物种无关的参数模型生成（`petalProfile.ts` / `leafProfile.ts`），不再使用 `'peony' | 'lotus'` 枚举分支；
- 每层花瓣拥有 `openDelay`，`setOpenness(value, stagger)` 按外轮先行、内轮跟随的方式错峰开合；
- 叶片通过可见叶柄连接主茎，侧生花苞通过短花梗连接叶腋；叶序锚定在 `stem.foliageSpan` 声明的可见高度区间，茎向画外延长不会带动叶片；
- `materials/leafMaterial.ts` 程序化生成主脉/侧脉法线与叶绿素色差，花瓣与叶片共用 `heightFieldTextures.ts` 的高度场管线；
- 茎叶共享低频风场，叶片和叶柄以弹簧/阻尼层级产生滞后与轻微扭转；
- `setScale()` 只做根节点缩放，几何、材质与露珠系统不重建；
- `getSubjectFrame()` 返回花冠近景边界，`plant` 预设通过 `CameraPreset.subjectFrame` 使用全株边界，竖屏时仍能完整取景。
