# 「夜梅微雨 · 落花星雨（Plum Rain）」评审吸收与三维重构文档

本文档记录对两份 2D Canvas 参考实现（`gemini_0971cff2.html`《夜梅微雨 - 动态艺术效果》与 `qwen_849057df.html`《东方静谧 - 落花星雨》）的技术审查结论，以及如何在 `src/effects/plum-rain/` 中沉淀为可扩展的 Three.js / GLSL 三维场景。

---

## 1. 两份参考作品审查结论

### 可吸收的设计与技术长处
1. **东方暗夜白描色彩关系**：藏青径向夜色底晕、玉瓷高颈瓶体与极细白描边缘线、柔白/淡粉梅瓣与暖金花蕊，天然形成克制高级的视觉对比。
2. **四阶段连贯生命周期**：`枝头初蕾 → 离枝微雨（带发光尾迹） → 触水消隐 → 椭圆涟漪扩散`，让静态画面产生呼吸与时间流逝感。
3. **水面交互惊澜**：点击或光标滑过底部水域即可主动激起涟漪，增强观众与夜境的沉浸互动。
4. **物理级轻量化泛光**：使用高光叠加（Additive）替代全屏昂贵的模糊滤镜，避免性能雪崩。

### 规避的工程与视觉缺陷
1. **花朵位置塌缩 Bug**：`qwen_849057df.html` 在 `Flower.update()` 中硬编码 `branches[0]` 获取枝条点位，导致大量梅花重叠在单条线段上；我们在 `PlumVaseAndBranches.ts` 中为 108 朵梅花绑定精确的 `(branchCurve, t)` 三维局部法向锚点。
2. **每帧随机重绘抖动**：`gemini_0971cff2.html` 每帧动态生成 `Math.random()` 枝桠造成画面高频闪烁；我们采用确定性种子（`createSeededRandom`）结合 `CatmullRomCurve3` 与 `mergeGeometries` 静态合批构建枝干。
3. **状态机无法接入时间轴**：传统累加积分粒子的状态不可逆转；`PlumRainSystem.ts` 将落花位置与触水瞬间彻底写成 `elapsed` 与整数循环周期的确定性函数，支持进度条任意拖放与 12 秒无缝循环。

---

## 2. 三维模块化架构（`src/effects/plum-rain/`）

| 模块文件 | 核心职责 |
| :--- | :--- |
| `config.ts` | 定义三套东方夜色主题（藏青夜梅 / 青瓷霜雪 / 朱砂墨韵）、4 项参数滑块与 3 组镜头视角 |
| `objects/PlumVaseAndBranches.ts` | `LatheGeometry` 车削玉瓷花瓶（GLSL 菲涅尔白描光边）+ 6 支合批弯曲梅枝 + 108 朵 `InstancedMesh` 五瓣梅花 |
| `objects/PlumRainSystem.ts` | 96 束确定性三维落花粒子与 `LineSegments` 尾迹，在触水刹那产出最多 12 个涟漪脉冲 `{ x, z, age, strength }` |
| `objects/WaterRippleSurface.ts` | 18 槽位 GLSL 镜面水池（0..11 自动触水涟漪，12..17 供 `THREE.Raycaster` 鼠标点击/轻拂实时互动） |
| `index.ts` | 实现异步 `EffectModule` 契约，挂载指针监听并通过 `context.disposables.defer()` 确定性卸载 |
