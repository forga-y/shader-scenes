# Scroll 驱动叙事（Opt-in）

滚动叙事让滚轮 / 触摸拖动 / 键盘与自动播放共同驱动**同一条时间轴**。它是平台层 opt-in 能力：只有设计目标确实需要「由观众推进时间」的作品才启用；静态、自动播放或普通循环作品不需要。

核心契约：**输入只改统一进度 `progress`，所有画面通道都是 `progress` 的纯函数**。同进度必得同帧，反向、暂停、回退与任意定位都不会破坏画面。

## 平台接入清单（场景侧只做 opt-in）

| 位置 | 需要做的事 |
| :--- | :--- |
| 注册表条目 `SceneRegistryEntry` | `interaction: 'scroll'`；可选 `scrollTitle`（指示器作品标识，如 `FROSTBORN`）；可选 `scrollConfig` 覆盖节奏（见下） |
| `EngineHost` / `useSceneHost` | `useSceneHost` 已对 `interaction === 'scroll'` 传入 `autoplay: false`，场景开场暂停在进度 0 并渲染 0 时刻 |
| `SceneViewport` | 滚动叙事场景隐藏 `PlaybackDock`，挂载 `ScrollNarrative`，画布容器 `touch-action: none` |
| 相机 | 场景需要单程运镜时设 `CameraMove.loop: false`（进度钳制 `[0,1]`、两端零切线、`p=1` 停在末键）；需要微距/全景自定义缩放范围的 `framing: 'none'` 预设声明 `minDistance` / `maxDistance` |
| 场景实现 | 所有主体 / 材质 / 光 / 雾 / 粒子 / 相机从进度解析求值；几何一次生成，随机固定种子；不要用墙钟时间驱动画面 |

`ScrollNarrative.tsx` 是唯一的通用控制器：不要在场景内再挂一套 `wheel` / `touch` 监听。它会：

1. 挂载时 `EngineHost.setCameraInteractive(false)` 关闭 `OrbitControls`（滚轮与拖拽不再抢导演机位），清理时恢复 `true`；并把进度定位到 0；
2. 采集输入：`wheel`（忽略 `ctrlKey` 触摸板捏合与横向滚动）、单指触摸拖动、方向键 `←/→/↑/↓` ±2s、`PageUp/PageDown` ±6s、`Home/End` 到 0/1；
3. 把输入累加到目标进度（单次事件上限 `maxStep`，钳制 `[0,1]`），每帧按指数平滑写入 `EngineHost.seekTimelineProgress()`，停手后约 0.4s 定格；
4. 自动播放（空格 / 播放按钮 / `host.togglePlay()`）与滚轮共用同一条时间轴；播放中任意滚动 / 按键先暂停自动播放，再从当前位置接管；
5. 只用 DOM 直写刷新极简指示器（`scrollTitle · mm:ss / mm:ss`、底部 1px 进度线、播放/暂停按钮），避免每帧 React 重渲染。

## 节奏默认值与 `scrollConfig`

缺省按作品时长自适应（视觉阅读速度恒定）：

- 滚轮：`40px = 1s`，即 `pixelsPerFilm = duration × 40`（标准滚轮一格约 100px ≈ 2.5s；180s → 7200px，100px 始终约 2.5s）；
- 触摸：全片像素 = 滚轮的 `5/6`（180s → 6000px，滑过一屏约 24s）；
- 单次事件最多推进全片 5%（`maxStep = 0.05`）；平滑收敛速率 `smoothRate = 7/s`。

只有确实需要更快 / 更慢的阅读节奏时才在注册表里覆盖：

```ts
{
  interaction: 'scroll',
  scrollTitle: 'FROSTBORN',
  // 可选；省略时按上面的默认值自动跟随时长
  scrollConfig: {
    pixelsPerFilm: 7200,
    touchPixelsPerFilm: 6000,
    maxStep: 0.05,
    smoothRate: 7,
  },
}
```

修改作品时长时：默认节奏会自动跟随时长（每秒滚动距离不变），但**显式 `pixelsPerFilm` 不会自动重算**，必须同步复核；键盘步长是绝对秒数（2s / 6s），长片可接受，短片需确认 2s 不会跨过关键节拍。

## 设计规则

- **滚动只映射进度，不做「一格切一幕」**：幕边界由时间轴与 `phases` 自己决定；向上能回退、停手定格、猛滚有上限。
- **节奏是导演决策**：先决定全片滚动长度 / 每幕停留时间，再决定是否用 `scrollConfig` 偏离默认值；不要为了「能滚」而加滚动。
- **单程 vs 循环**：单程叙事用 `CameraMove.loop: false`，并让画面在 `p=1` 保持终态定格；循环作品需保证首尾一致。
- **声音 cue**：只在 `playing && step` 跨过锚点时触发一次；手动滚动 / seek 过程中不要误触发或漏触发。
- **降级**：`prefers-reduced-motion` 关闭自动播放并停在 0，但保留滚轮 / 键盘手动推进；触控设备保证 `touch-action: none` 不引发页面滚动。
- **指示器极简**：薄进度线 + 小号时间 + 播放/暂停按钮；不要把完整播放条塞回滚动叙事场景。

## 常见坑（避免重复试错）

- **OrbitControls 抢滚轮**：未 `setCameraInteractive(false)` 时滚轮同时缩放相机；卸载时忘记恢复 `true`。
- **滚轮单次事件过大**：没有 `maxStep` 时一记猛滚直接跳过整幕；截图 / 验收脚本分批滚动时每块也应低于上限。
- **改了时长没改滚轮映射**：把 30s 的 `pixelsPerFilm` 留给 180s 会让全片急十倍；改时长必须复核缺省或显式节奏。
- **相机微距被默认最小距离挡住**：`framing: 'none'` 的微距预设需显式声明更小的 `minDistance`。
- **画面依赖墙钟或状态**：`fract(time * speed)` / 只在正向播放更新的状态会在回退、暂停、seek 时漂移。
- **封面 / 截图脚本仍找播放条**：`scripts/capture-covers.mjs` 对滚动叙事用 `SCROLL_IDS` 走 Home + 滚轮，新增滚动场景时记得登记（`PlaybackDock` 不存在）。
- **`touch-action` 缺失**：移动端触摸拖动变成页面滚动；或 `wheel` 监听挂在 `window` 上导致设置面板无法滚动——监听应只绑画布容器。
- **文案 / 注释漂移**：控制器注释、场景文档里的节奏数字必须与代码一致。

## 最小验收

- 初始：`title · 00:00 / 总时长`，画面为 `p=0`；滚轮向下推进、向上回退、停手后约 0.4s 定格；单次大滚轮不跳幕；
- 键盘：方向键 ±2s、PageUp/Down ±6s、Home/End 精确到 0/1；
- 自动播放：空格 / 按钮启动后时间前进，期间滚动立即暂停并从当前进度接管；再按暂停后保持不动；
- 单程：到结尾保持终态、不回绕；循环作品：首尾同帧；
- 交互/响应式：触摸拖动有效、竖屏同一进度同帧、`prefers-reduced-motion` 停在 0 且可手动推进；
- 同进度取帧对比修改前后无回归；控制台无本场景报错。

平台代码：`src/components/viewport/ScrollNarrative.tsx`、`src/components/SceneViewport.tsx`、`src/engine/EngineHost.ts`、`src/engine/CameraController.ts`、`src/engine/cameraMove.ts`、`src/types/scene.ts`。
参考作品：`src/scenes/frostborn/`（180s 七幕单程滚动叙事；踩坑记录见 `docs/scenes/frostborn/43-frostborn.md` §3 / §9）。
