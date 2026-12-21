export const STUDIO_METRICS = [
  { id: 'effects', label: '已注册作品', value: '' },
  { id: 'engine', label: '共享渲染内核', value: '1 套' },
  { id: 'detail', label: '详情与提示词', value: '注册表同源' },
  { id: 'loading', label: '场景加载策略', value: '动态 import 分包' },
] as const;

export const TECH_BLUEPRINTS = [
  {
    index: '01. 参数化植物几何',
    title: '黄金角叶序与匙状花瓣',
    detail:
      '使用双参数曲面构建内凹匙形与波浪褶边花瓣（Pivot 锚定花瓣基部），按 137.508° 黄金角排布 5 层花轮，并辅以花茎、花萼与 96 根弧形花蕊簇。',
  },
  {
    index: '02. 次表面与脉络着色',
    title: 'GLSL onBeforeCompile',
    detail:
      '保留 MeshPhysicalMaterial 的清漆与丝绒 Sheen 光照，向片段着色器注入基部到瓣尖的三段渐变、程序化放射状叶脉以及 Fresnel 边缘透光散射。',
  },
  {
    index: '03. 曲面锚定露珠',
    title: 'InstancedMesh 折射水珠',
    detail:
      '通过花瓣解析法线求值器计算弯曲花瓣上的真实位置与法向，单次 Draw Call 渲染 80+ 颗水珠（IOR 1.333），调整花朵盛开度时水珠自动贴合移动。',
  },
  {
    index: '04. HDR 发光管线',
    title: 'HalfFloat UnrealBloom',
    detail:
      '搭配 RoomEnvironment 环境贴图与花心暖色点光源，配合高阈值（0.72）HDR UnrealBloomPass 与 ACESFilmic 色调映射，让花蕊与瓣缘柔和溢出光晕而不泛白。',
  },
];

export const ARCHITECTURE_AUDIT_ITEMS = [
  {
    index: '01',
    issue: '渲染引擎与单一效果强耦合',
    detail:
      '原参考目录将 RendererManager、CameraController、BloomEffect 放在 peony-glow 内部。后续新增效果时必须重复拷贝样板代码，无法实现首页多效果无缝切换。',
    solution:
      '下沉为共享内核 src/engine/（EngineHost、RendererManager、CameraController、StudioLighting、PostProcessingPipeline），统一限幅 DPR≤1.65 与 reducedMotion 减动保护。',
  },
  {
    index: '02',
    issue: '缺少统一插件契约与通用异步清理栈',
    detail:
      '原入口 main.js 直接启动死循环，没有标准化的异步 init / update / dispose 契约；跨场景还可能出现非 Three.js 资源（事件监听、离屏画布等）无法统一释放的问题。',
    solution:
      '升级 SceneModule 为支持 Promise<void> 的异步契约，并在 DisposableRegistry 新增 LIFO 栈式 defer() 清理器，切换场景时确定性释放所有 GPU 与宿主资源。',
  },
  {
    index: '03',
    issue: '跨效果几何算法与粒子着色器重复建设',
    detail:
      '当扩展到图像点云雕刻、能量光束、多品种脉络花瓣与星尘背景时，若把公共算法散落在各自 effects/ 目录中会导致代码膨胀。',
    solution:
      '按三个维度分层：src/subjects/（物体：牡丹、露珠、花粉）、src/effects/（可复用视觉处理：夜景舞台、花期开合）、src/scenes/（作品：只做编排）。依赖单向向下，任何场景都能直接复用同一朵花与同一套氛围。',
  },
  {
    index: '04',
    issue: '全局可变 config.js 难以扩展与联动 UI',
    detail:
      '单一 config.js 既混杂静态常量又作为运行时可变状态，纯 JS 亦缺乏 Shader Uniform 校验，后期维护多个效果极易失控。',
    solution:
      '拆分为强类型 config.ts（默认值 + 配色预设 + 参数 Schema），由控制坞自动渲染，并通过 scenesRegistry.ts 作为唯一入口驱动全站实时场景。',
  },
];

export const EXPERIENCE_LAYERS = [
  {
    index: '01',
    layer: '发现',
    route: '#/',
    title: '首页：先看见作品',
    detail:
      '网格与列表两种浏览模式，只保留封面、标题、系列与年份。首页不承担技术解释，避免首屏被长文与指标淹没。',
  },
  {
    index: '02',
    layer: '理解',
    route: '#/effects/<id>',
    title: '详情：再理解作品',
    detail:
      '创作陈述、实现要点、配色与技术栈集中呈现；结构化生成提示词可一键复制，作为后续 Skill 的一致输入。',
  },
  {
    index: '03',
    layer: '体验',
    route: '#/effect/<id>',
    title: '视口：最后进入场景',
    detail:
      '实时三维场景、时间轴与参数控制保持全屏沉浸。返回按钮回到详情页，形成“发现 → 理解 → 体验”的闭环。',
  },
] as const;

export const PROJECT_TREE = `luminaria-studio/
├── index.html · package.json · vite.config.ts
├── docs/                              # 架构、扩展、UX 信息架构与专题设计文档
├── public/assets/images/              # 10 个效果的门户封面 (SVG)
└── src/
    ├── main.tsx & App.tsx             # 哈希路由：首页 / 详情 / 视口 / 工程说明
    ├── routing.ts                     # 路由解析与页面地址生成
    ├── types/scene.ts                 # SceneModule / 参数 Schema / 详情与提示词契约
    ├── registry/
    │   ├── scenesRegistry.ts          # 唯一场景注册中心（作品、详情与按需加载）
    │   └── sceneDetails.ts            # 创作陈述与结构化生成提示词
    ├── engine/                        # 共享 3D 渲染内核
    │   ├── EngineHost.ts              # 异步引导、背景/雾效隔离、ResizeObserver
    │   ├── TimelineController.ts      # 播放/暂停、倍速、Seek 与多幕编排
    │   ├── RendererManager.ts         # ACESFilmic、WebGL 上下文丢失恢复
    │   ├── CameraController.ts        # 主体自适应取景、预设过渡、循环运镜
    │   ├── StudioLighting.ts          # RoomEnvironment IBL + 多情绪三点布光
    │   ├── PostProcessingPipeline.ts  # HalfFloat EffectComposer + UnrealBloom
    │   ├── DisposableRegistry.ts      # GPU 资源回收 + LIFO defer() 清理栈
    │   └── detectSoftwareGl.ts        # 软件光栅探测与 fenceSync 帧率平滑
    ├── subjects/                      # 物体库：东西“是什么”（与效果/场景无关，可任意复用）
    │   └── flora/
    │       ├── shared/                # 跨物种部件：灯向契约、水珠材质、花瓣露珠、花粉光点
    │       └── peony/                 # 牡丹：morphology / palette / materials / createPeonySubject
    ├── effects/                       # 效果库：东西“怎么被看见”（可被任意场景复用的视觉处理）
    │   ├── types.ts                   # Effect / EffectContext / EffectFrameState 契约
    │   ├── atmosphere/nocturnalStage.ts # 夜景舞台：光池 + 空气光 + 景深尘埃 + 暗调调色
    │   └── motion/bloomCycle.ts       # 花期开合：绽放包络 + 光浪扫掠
    ├── sources/                       # 跨效果复用数据、模型与几何构造源
    │   ├── image/sampleImageToPoints.ts
    │   ├── models/loadNormalizedGltf.ts
    │   ├── svg/sampleSvgToCurves.ts
    │   └── procedural/{createPetalGeometry, createVascularPetalGeometry, createVesselGeometry}.ts
    ├── rendering/                     # 跨效果复用材质与视觉原语
    │   ├── materials/createGlassVesselMaterial.ts
    │   ├── shaders/glslNoise.ts
    │   ├── particles/{createParticleCloud, createSparkleParticleSystem, createStarField}.ts
    │   ├── trails/createParticleRibbonTrails.ts
    │   └── beams/createBeam.ts
    ├── components/
    │   ├── SiteHeader.tsx             # 全站路由导航（场景内操作不在此处）
    │   ├── HomePortal.tsx             # 首页：作品发现
    │   ├── SceneDetailPage.tsx       # 详情：创作设定与提示词
    │   ├── StudioPage.tsx             # 工程说明
    │   ├── home/                      # Hero 与网格/列表画廊
    │   ├── studio/                    # 信息架构、技术蓝图与扩展指南
    │   ├── ui/                        # 公共 UI：SelectMenu 下拉与统一滚动条
    │   ├── viewport/                  # 全屏视口顶栏、场景选择与状态遮罩
    │   ├── PlaybackDock.tsx           # 底部时间轴播放控制
    │   └── SettingsDrawer.tsx         # 右侧参数与镜头抽屉
    ├── hooks/useSceneHost.ts         # EngineHost 生命周期与加载状态封装
    ├── audio/                         # 程序化配乐：per-scene 谱面 + WebAudio 实时演奏引擎 + 事件音效
    ├── experiments/                   # 独立原型沙盒（不耦合生产注册表）
    ├── scenes/                        # 场景（作品）：物体 + 效果 + 时间轴 + 相机 + 布光 + 调色
    └── utils/                         # 数学、确定性 PRNG、提示词格式化与 ZIP 打包器`;
