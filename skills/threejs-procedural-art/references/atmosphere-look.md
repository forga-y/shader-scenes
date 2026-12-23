# 现实基准与氛围层（Atmosphere Look）

氛围不是「把画面调亮」或「套一个滤镜」。专业做法是：**先把同一主体拍成可信的写实底片，再在同一主体、构图、机位、时间轴不变的前提下设计氛围层**——像同一张照片用不同胶片/调色冲出成片。

完整方法论、`wind-maple` / `cloud-rift` 参数表与实测指标见 `docs/guides/42-atmosphere-look.md`。本文件只沉淀接入与验收规则。

## 分层契约

| 层 | 包含 | 切换 `look` 时能否改动 |
| :--- | :--- | :--- |
| **视觉方向层** | 题材、主体几何与数量、材质身份、构图、机位 / 运镜、时间轴因果、风 / 粒子 / 雾的运动相位、声音 cue | **绝不** |
| **氛围层** | 影调分布、主色相 / 冷暖关系、光比与主光倍率、介质（雾 / 尘 / 光柱 / 浮尘）、泛光 / 曝光、后期 grade、色板分槽变换 | 一次性切换 |

两条原则：

1. **每个作品都要有可信的写实基准**：关闭任何氛围调色时，主体形态、材质响应、光源方向、自然色彩与明暗关系本身成立——不靠滤镜掩盖坏底子。
2. **默认成片应有明确的氛围方向**：影调分布（暗部比例）、主色相、光比、介质、克制的后期；它是设计出来的成片，不是渲染器直出。但「氛围」不等于全员暗底 + 霓虹：安静、明亮、写实也可以是某个作品的氛围方向。

## `look` 开关：opt-in，不是每个场景都做

只有作品概念确实需要「同一场景的写实记录 vs 风格化成片」两种读法时，才加可切换 `look`；否则直接设计单一氛围方向（例如 `frostborn` 没有 `look` 开关，氛围烘进唯一成片方向）。不要为了「两种都考虑」给所有场景默认加双档——它会翻倍验收成本并诱导模板化。

启用时沿用仓库约定：

- `src/scenes/<id>/look.ts`：

  ```ts
  Look {
    id: 'natural' | 'cinematic'
    label: string
    grade      { vignette, grain, contrast, lift, saturation, chromatic, shadowTint, highlightTint }
    bloom      { threshold, radius, strengthScale }
    exposure
    cool       { sat, gain, shift: [r,g,b] }   // 冷色槽：天 / 雾 / 土 / 草 / 远林
    warm       { sat, gain, shift: [r,g,b] }   // 暖色槽：叶 / 暖光 / 光柱 / 浮尘
    // 灯光与介质倍率（语义一眼可读，各场景自定）
  }
  ```

- `natural` 必须是**逐项恒等**基线（`sat=1 / gain=1 / shift=[1,1,1]`，倍率全 `1`），与接入前同帧逐像素一致（真实时钟呼吸除外）。
- `cinematic` 是默认成片档（参数面板 `{ type: 'toggle', key: 'look', label: '氛围调色', defaultValue: true }`；标签与参数名沿用仓库约定，实际调色方向按作品概念定，不默认暗蓝）。
- `applyLook()` 是唯一入口：`init()` 末尾、`setParam('look', bool)`、`applyPalette(id)` 都走它；`update()` 里随时间包络变化的量（主光、雾、光柱、浮尘、暗角等）乘对应倍率，保持解析求值与循环/单程一致。
- 色板变换在显示域做（`src/rendering/post/displayTint.ts` / 场景 `look.ts`），只改写展示色槽。
- **有效杠杆取决于渲染轨道**（接新场景前先确认，否则做无效功）：
  - 场主体 / PBR 主导（如 `cloud-rift`）：色板全部实时、灯光生效 → 色板 + hemi/fill/spot + 雾 + 光柱 + 后期；
  - 物理主体 + 显示域直出 / ShaderMaterial（如 `wind-maple`）：Shader 材质不吃场景灯；颜色可能是构建期烘焙顶点色，需专门的显示域乘色槽（如 `MeadowPalette.grassTint`）；PBR 暗部要单独保底（如 `barkGain`），避免压成纯黑剪影。

## 常见坑

- 用氛围调色掩盖形态/材质/构图问题 → 先修视觉方向层（`visual-quality-standard` / `visual-critique` 规则）。
- `natural` 只是「接近基线」→ 必须逐值恒等；`update()` 里随帧变化的项也要乘 `1`，不能写成近似值。
- 把 `look` 做成全局默认或影响未接入场景 → 场景级 opt-in，切了像换胶片，不切则原样。
- 能量封顶的层（如光柱 `setEnergy` 已钳 `[0,1]`）乘能量无效 → 加不透明度倍率（`setOpacityScale`）。
- 软件 GL 跳过后期管线（`grade` / `bloom` 不生效）→ 只有色板与灯光/介质倍率生效，必须单独冒烟。
- 低亮度暖色加法叠蓝灰底经 ACES 会偏绿 → 暖色加法用暖白混色，不要直接压暗饱和暖色。

## 验收清单

1. **基线**：接入前同机位抓 6 个进度帧（如 0.02 / 0.25 / 0.4375 / 0.5625 / 0.75 / 0.95）存档。
2. **natural 恒等**：接入后 `look=off` 同机位同进度抓帧，`img-diff` 与基线对比，差异仅来自真实时钟。
3. **cinematic 量化**：`look=on` 抓帧统计 `meanLuma / darkPct / meanSat / 主色相集中度 / edge`（`img-stats`），对照作品目标区间，不靠肉眼记忆。
4. **开关与配色联动**：同页切换 `look` 两次、四套配色各一次，无报错且回到原状态一致。
5. **循环/单程**：Home / End 或 p=0/1 两种 look 各测一次；闭环作品逐项相等，单程作品终帧定格。
6. **竖屏 + 软件 GL**：同一进度竖屏无裁切；软 GL 无报错、切换正常。
7. **工程**：`npm run typecheck`、`npm run build` 通过；若涉及颜色/数量/材质/运动变更，同步 `sceneDetails.ts` prompt 版本与母本。

参考实现：`src/scenes/cloud-rift/look.ts`、`src/scenes/wind-maple/look.ts`；详细规范：`docs/guides/42-atmosphere-look.md`。
