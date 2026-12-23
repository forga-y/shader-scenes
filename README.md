# Shader Scenes

**着色器场景** — 实时程序化着色器场景。

Real-time procedural shader scenes: procedural geometry, particle systems, volumetric light and seamless ambient loops.

实时 3D / GLSL 生成艺术作品集：共享渲染内核 + 即插即用效果插件 + “发现 → 理解 → 体验”三层页面结构。

## 1. 启动与校验

```bash
npm install
npm run dev        # http://localhost:3009
npm run typecheck  # 严格 TypeScript 类型检查
npm run build      # 生产构建（类型检查 + Vite 打包）
npm run preview    # 预览生产构建
```

## 2. 页面与路由

| 路由 | 页面 | 职责 |
| :--- | :--- | :--- |
| `#/` | 首页 | 只负责发现：品牌主张、精选入口、网格 / 列表双视图作品索引。 |
| `#/effects/<id>` | 作品详情 | 负责理解：创作陈述、实现要点、技术栈、配色与可复制的生成提示词。 |
| `#/effect/<id>` | 实时视口 | 负责体验：全屏 3D 场景、时间轴、参数与镜头控制；返回按钮回到作品详情。 |
| `#/studio` | 工程说明 | 架构评审、微光牡丹案例、三层信息架构与新增作品扩展指南。 |

首页网格 / 列表模式写入 `localStorage`，刷新后保持上次选择。页面切换使用哈希路由，静态部署可直接刷新与分享。

## 3. 架构概览

- `src/routing.ts`：轻量哈希路由解析与页面地址生成。
- `src/engine/`：共享 3D 渲染内核（`EngineHost`、Renderer、相机、灯光、时间轴、后处理、确定性资源回收、软件光栅降级）。`CameraController` 支持根据效果声明的 `SubjectFrame` 按画布比例自适应取景。
- `src/sources/`：跨效果复用的数据与几何构造源（图像点云、GLB 归一化、SVG 曲线、参数化花瓣/瓶身几何）。
- `src/rendering/`：跨效果复用的材质与视觉原语（玻璃/玉瓷菲涅尔材质、GLSL 噪声、粒子、丝带拖尾、光束）。
- `src/effects/<effect-id>/`：10 个独立效果插件，统一实现 `EffectModule`（`init / update / setParam / dispose`）。
- `src/audio/`：程序化环境声引擎（持续音垫、风噪、稀疏钟声、卷积混响），仅在用户开启后创建 AudioContext。
- `src/registry/effectsRegistry.ts`：唯一注册中心，驱动首页画廊、详情页、场景切换与按需加载。
- `src/registry/effectDetails.ts`：作品的创作陈述与结构化生成提示词，由注册表统一挂载。
- `src/components/`：`SiteHeader`、首页（`home/`）、详情页、工程说明（`studio/`）、公共 UI（`ui/`）、全屏视口（`viewport/`）与播放/参数控制组件。
- `src/utils/`：数学、确定性 PRNG、提示词格式化与按需加载的源码 ZIP 打包器。

## 4. 作品详情与提示词契约

每个注册条目必须携带 `detail: EffectDetail`：

```ts
interface EffectDetail {
  statement: string[];          // 创作陈述：母题、视觉重心、气质
  prompt: {
    version: string;            // 提示词版本
    summary: string;            // 一句话生成目标
    sections: { label: string; content: string }[]; // 创作意图 / 构图 / 材质光照 / 动态交互
    constraints: string[];      // 硬性工程与视觉约束
  };
}
```

详情页会直接渲染这些字段，并把提示词格式化为 Markdown 供一键复制。提示词与效果实现同源维护，后续 Skill / 生成式流程应与实时场景保持同一套构图、材质与性能约束。

## 5. 效果清单

| # | 目录 | 主题 |
| :-- | :--- | :--- |
| 01 | `peony-glow` | 微光牡丹与晨露 |
| 02 | `silk-wave` | 虹彩流体绸带 |
| 03 | `crystal-lotus` | 琉璃光核莲华 |
| 04 | `tiger-awakening` | 光之觉醒 · 全息虎首 |
| 05 | `vesper-bloom` | 暮光绽放 · 维管光花 |
| 06 | `memory-tree` | 记忆之树 · 根脉光流 |
| 07 | `plum-rain` | 夜梅微雨 · 落花星雨 |
| 08 | `particle-fountain` | 闪耀粒子喷泉 · 星屑琉璃瓶 |
| 09 | `nocturnal-wings` | 蝶影 · 机械蝴蝶风暴 |
| 10 | `garden-of-light` | 万物生蝶 · 超现实微观梦境 |

## 6. 工程约定

- 3D 视口通过 `React.lazy` 按需加载，首页与详情页首屏不下载 Three.js 渲染内核。
- 效果的默认参数与配色以 `effectsRegistry.ts` 为单一事实来源，由 `EngineHost` 在初始化后统一应用。
- 需要响应式取景的效果实现 `getSubjectFrame()` 声明主体中心与横纵半宽；画布比例变化时调整相机距离，不按视口缩放物体。
- 牡丹的形态由 `PeonyMorphology` 数据定义驱动，支持花体尺度、盛开度与分层错峰开合；植株包含主茎、可见叶柄、五出复叶、侧生花苞与花冠。
- 牡丹提供花冠近景与植株全景两套取景边界，全景预设通过 `CameraPreset.subjectFrame` 覆盖。
- 视口提供程序化环境声：默认静音，全站顶栏或视口“环境声”按钮开启，视口内支持 `M`；跨页面持续，应用卸载时销毁；参数抽屉提供音量滑杆，开关与音量写入 `localStorage`。
- 新增效果需新建 `src/effects/<id>/`，在注册表补全元数据，并在 `effectDetails.ts` 同步维护详情与提示词。
- 首页只展示发现所需信息；技术说明、创作陈述与提示词不得回流到卡片。
- 首页封面统一存放于 `public/assets/images/`（SVG），加载失败时自动降级为文字卡片。
- 源码 ZIP 通过 Vite `?raw` 在构建期内联，仅在点击导出时动态加载。
- 详细设计见 [`docs/architecture/01-architecture-design.md`](docs/architecture/01-architecture-design.md)、[`docs/architecture/03-extensibility-guide.md`](docs/architecture/03-extensibility-guide.md)、[`docs/platform/06-ux-information-architecture.md`](docs/platform/06-ux-information-architecture.md)、[`docs/scenes/peony-glow/07-peony-plant-realism.md`](docs/scenes/peony-glow/07-peony-plant-realism.md)、[`docs/platform/08-ambient-audio.md`](docs/platform/08-ambient-audio.md) 与 [`docs/guides/09-procedural-flower-quality-standard.md`](docs/guides/09-procedural-flower-quality-standard.md)。
