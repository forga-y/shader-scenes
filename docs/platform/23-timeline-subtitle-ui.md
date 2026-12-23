# 23 · 时间轴整理与画面字幕（v7.6，全局 UI）

> 反馈：底部时间轴把 8 幕名称排成一行挤在进度条上方，字小、密集，抢走对画面的注意力；中文字体也不对。

## 改动

### 1. 时间轴只留「轨道 + 刻度 + 时刻」
`src/components/PlaybackDock.tsx`
- 删掉进度条上方那一行全部分幕名称（记忆树 8 幕、牡丹 5 幕时挤成一条密集小字），
  以及小屏的当前幕名称标签——分幕名称交给画面字幕。
- 播放条改为真正的单行：`播放 / 重播 | 进度轨道（含分幕刻度）| 0.0s / 30s | 循环 · 倍速 · 字幕 · 聚焦`。
- 时刻读数放在轨道右侧固定宽度（84px，等宽数字），不再与幕名抢位置。

### 2. 分幕名称 → 左下角画面字幕
新增 `src/components/SceneSubtitle.tsx`
- 订阅时间轴快照的 `activePhaseId / activePhaseLabel / phases`，显示当前幕：
  `03 / 08 —— 根脉上行`（等宽序号 + 暖金细线 + 幕名）。
- 位置：`fixed left-5 sm:left-8`，`bottom: 104px`（播放条上方），聚焦模式下抬到
  `calc(5.5vh + 22px)`（电影黑边之上）；`pointer-events-none` 不挡任何交互，不压住画面主体。
- 换幕时以 `activePhaseId` 作 key 重挂载，重放淡入 + 上浮动画（560ms，`prefers-reduced-motion` 下关闭）。
- 通用：所有带时间轴的场景都生效（牡丹「盛放·盈露」等同样显示）。

### 3. 中文字体
`src/index.css`
- `@theme` 新增 `--font-cn`：`"Noto Serif SC", "Source Han Serif SC", "Source Han Serif CN", "Songti SC", "STSong", "STZhongsong", "SimSun", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", serif`。
- 之前拉丁字体（Cormorant Garamond / Plus Jakarta Sans）不含汉字，中文全靠系统默认回退，小字号下发糊；
  字幕改用 `font-cn`（17px、`tracking-[0.24em]`、暖白 `#f6efe2` + 双层暗色 text-shadow），在深色画面与亮色画面上都可读。

### 4. 字幕显隐开关
- 播放条右侧新增字幕按钮（`Subtitles` / `CaptionsOff` 图标，`aria-pressed`，亮起时暖金描边），
  tooltip：`隐藏字幕 (C)` / `显示字幕 (C)`。
- 快捷键 `C`（`useViewportHotkeys` 新增 `onToggleSubtitles`）。
- 偏好写入 `localStorage['shader-scenes:subtitles-visible']`，刷新与跨场景保留；默认显示。
- 纯净预览（H 隐藏 HUD）与聚焦模式仍显示字幕（属"影片"层），只有关掉开关才隐藏。

## 验证

- 记忆树 0.31：字幕 `03/08 根脉上行` 在左下角，播放条单行干净、无幕名堆叠。
- 点击字幕按钮 → 字幕消失、图标变 `CaptionsOff`；刷新后保持隐藏；按 `C` 恢复显示。
- 聚焦模式：字幕位于底部黑边之上，与居中提示不重叠；按 `H` 纯净预览时 dock 隐藏、字幕保留。
- 牡丹场景：`03/05 盛放·盈露` 正常显示，通用生效。
- `npm run typecheck` / `npm run build` 通过。

## 5. 默认单次播放（v7.6.1）

- `TimelineController.loop` 默认 `true → false`，`PlaybackDock` 初始 `loop` 状态同步为 `false`。
- 行为：时间轴走到 `duration` 即停在结尾（`isPlaying = false`），播放键变回「播放」，进度停在 100%；
  此时再按播放或重播会从 0 重新开始（`TimelineController.play()` 已有 `!loop && currentTime >= duration` 归零逻辑）。
- 循环仍是可选：点击播放条右侧循环按钮（或 `setLoop(true)`）切回循环播放，按钮高亮为玫瑰色。
- 验证：记忆树 30s 结尾停在 `30.0s / 30s`、按钮回到「播放」、再点播放从 `0.0s` 起播；切循环后按钮变「循环播放」。

## 6. 进度条视觉修正（v8.5.2）

反馈：进度条没有水平对齐、色调偏艳、滑块像粉色圆环。

- **对齐**：轨道容器 `h-4` 加 `items-center`，3px 轨道与 `top-1/2` 滑块共用同一垂直中心
  （此前轨道是 flex 项默认顶对齐，整条线比滑块高约 6.5px）；时间读数加 `leading-none`、`text-zinc-400`。
- **色调**：填充由 `rose-500 → amber-300` 改为 `rose-400 → rose-300 → amber-200`，
  低饱和暖珊瑚→蜜桃→浅金，贴合深色磨砂 HUD；轨道底色 `white/12`，hover 高度 3→4px（原 5px 跳动过大）。
- **渐变锚定**：填充改为整条轨道宽度的渐变层 + `clip-path: inset(0 (1-p) 0 0)` 裁切，
  每个时刻位置的颜色固定，不再随进度变长而压缩/拉伸渐变。
- **滑块**：10px 白色实心点 + 1px `rose-300/90` 描边 + 轻暖光晕，hover 1.1×、拖动 1.25×；
  幕分隔线 `-translate-x-1/2` 居中于幕起点。
- 音量滑杆 `.studio-slider` 同步为白芯 + 玫瑰描边 12px。
- 验证：1440×900 记忆之树 0.7s / 20.9s 截图轨道与滑块同心、渐变柔和、无溢出；typecheck / build 通过。
