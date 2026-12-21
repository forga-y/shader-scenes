# 氛围设计手记：peony-glow（冷夜牡丹）

> 目标：把“质感不错但氛围不足”的牡丹示例，推进到具备专业数字艺术作品的情绪完成度。
> 本文档承接 `docs/guides/09-procedural-flower-quality-standard.md`，专注“氛围感”这一单一维度。

---

## 一、参考图的氛围密码

参考图为一张夜间白牡丹微距：深色背景、强逆光、花瓣半透明、水珠闪烁、空气中有细小漂浮物。
拆解其氛围来源，可归纳为 7 条可迁移的视觉语法：

| 编号 | 参考图特征 | 情绪作用 |
| :--- | :--- | :--- |
| A | 单一强方向主光，从斜后方打来 | 塑造体积，让暗面沉入背景 |
| B | 暗部不是死黑，仍有微弱冷环境反光 | 保留层次，避免“CG 贴黑底” |
| C | 水珠是锐利的高光点，不是自发光体 | 增加真实触感与“珍贵易逝”的意象 |
| D | 冷蓝白 vs 暖金黄的色温分离 | 形成情绪张力：清冷中的暖意 |
| E | 空气中悬浮微粒 / 湿度 | 让光在三维空间中“有形” |
| F | 浅景深，背景柔和散焦 | 强化主体，制造私密感 |
| G | 统一的情感意图：脆弱、珍贵、神秘 | 所有技术选择服务于同一情绪 |

---

## 二、氛围目标与验收标准

对 `peony-glow` 的“氛围感”达标定义如下：

1. **背景不能是纯黑。** 必须存在可读的冷色光池（glow pool），让主体从暗调中分离。
2. **暗部要有空气感。** 阴影不压死，保留微弱的冷环境反光。
3. **光源方向明确。** 观众能感知到一束从斜后上方打来的主光，并有轮廓光勾边。
4. **冷暖分离成立。** 花瓣受光面暖、背光/阴影面冷；背景冷、花心暖。
5. **水珠是“读得见的细节”而非“灯泡”。** 靠高光和菲涅尔边缘被识别，不依赖自发光。
6. **空气中有漂浮微粒。** 数量克制，符合浅景深光学（远景大而虚、近景小而锐）。
7. **声音与画面同调。** 低频、稀疏、悬置感，不抢视觉主体。
8. **叶片/茎不破坏蓝调。** 绿色必须被夜色压成蓝绿/青绿，避免塑料感。

---

## 三、从参考图到现有基元的映射

项目已有一套氛围基元，本次调整的核心是**把参考图特征翻译到这些基元**，而不是新增重型特效。

| 参考图特征 | 现有基元 | 关键文件 |
| :--- | :--- | :--- |
| 背景光池 | `createStudioBackdrop` | `src/rendering/backdrop/createStudioBackdrop.ts` |
| 空气中的光 | `createLightVeil` | `src/rendering/atmosphere/createLightVeil.ts` |
| 悬浮微粒 | `createBokehDust` | `src/rendering/particles/createBokehDust.ts` |
| 冷暖布光 | `StudioLighting` + `LightingMood` | `src/engine/StudioLighting.ts` |
| 暗部层次 | 着色器 cavity occlusion + grade lift | `PetalMaterial.ts`、`createGradePass.ts` |
| 水珠高光 | `MeshPhysicalMaterial`（transmission / clearcoat） | `DewMaterial.ts` |
| 色温分离 | `setGrade`（shadowTint / highlightTint） | `peony-glow/index.ts` |
| 音频氛围 | `ProceduralMusic` + `MusicScore` 谱面（v26 起） | `src/audio/music/proceduralMusic.ts`、`scores.ts` |

---

## 四、本轮参数变更总表

> **路径变更说明（2026-12-13 后续重构）**：下表记录的是当时调整参数的位置。
> 这些文件后来已迁入物体库，对应关系为：
> `PeonyBuilder.ts → subjects/flora/peony/index.ts`、
> `DewDropSystem.ts → subjects/flora/shared/petalDew.ts`、
> `materials/*.ts → subjects/flora/peony/materials/*.ts`。
> 详见 [`docs/architecture/11-subject-effect-scene-architecture.md`](../../architecture/11-subject-effect-scene-architecture.md)。
> 参数值本身未变。

### 4.1 灯光与后处理

| 文件 | 参数 | 旧值 | 新值 | 原因 |
| :--- | :--- | :--- | :--- | :--- |
| `peony-glow/index.ts` | `lightingMood` | `nocturnal-cool` | `velvet-nocturnal` | 新增专门面向暗调暖花的布光 mood |
| `peony-glow/index.ts` | `backdrop.innerColor` | `#4a1630` | `#4a5a8a` | 背景从暗红紫改为蓝紫光池 |
| `peony-glow/index.ts` | `backdrop.intensity` | `0.42` | `1.65` | 光池必须足够亮才能从黑底中浮出 |
| `peony-glow/index.ts` | `backdrop.radius` | `0.7` | `0.72` | 扩大覆盖，避免边缘断崖 |
| `peony-glow/index.ts` | `backdrop.keyWash` | `0.34` | `0.78` | 增强主光方向空气洗亮 |
| `peony-glow/index.ts` | `veil.color` | `#c46a8e` | `#9db4ff` | 前景空气光从暖粉改为冷蓝 |
| `peony-glow/index.ts` | `veil.intensity` | `0.055` | `0.072` | 让空气中的光可被感知 |
| `peony-glow/index.ts` | `dust.count` | `320` | `520` | 增加悬浮微粒密度 |
| `peony-glow/index.ts` | `dust.radius` | `[0.5, 5.6]` | `[0.5, 6.2]` | 扩大景深范围 |
| `peony-glow/index.ts` | `dust.focus` | `4.7` | `4.9` | 微调对焦平面 |
| `peony-glow/index.ts` | `dust.aperture` | `1.7` | `2.6` | 增强虚化程度 |
| `peony-glow/index.ts` | `dust.intensity` | `0.9` | `1.35` | 微粒亮度与光池匹配 |
| `peony-glow/index.ts` | `exposure` | `0.88` | `1.02` | 整体提亮，避免过暗 |
| `peony-glow/index.ts` | `bloom.threshold` | `0.72` | `0.78` | 防止花心过曝 |
| `peony-glow/index.ts` | `fog.color` | `#040308` | `#05030a` | 轻微蓝紫偏移 |
| `peony-glow/index.ts` | `grade.vignette` | `0.3` | `0.38` | 强化暗角聚拢视线 |
| `peony-glow/index.ts` | `grade.grain` | `0.03` | `0.05` | 增加胶片颗粒质感 |
| `peony-glow/index.ts` | `grade.contrast` | `0.2` | `0.24` | 提升暗调对比 |
| `peony-glow/index.ts` | `grade.lift` | `0.04` | `0.09` | 暗部不再死黑 |
| `peony-glow/index.ts` | `grade.shadowTint` | `#6b79ad` | `#5a6aa0` | 阴影更冷 |
| `peony-glow/index.ts` | `grade.highlightTint` | `#fff0d8` | `#ffe9c8` | 高光更暖 |

### 4.2 新增布光 mood

| 文件 | mood | 关键色 | 作用 |
| :--- | :--- | :--- | :--- |
| `src/engine/StudioLighting.ts` | `velvet-nocturnal` | key `#fff4eb` / rim `#9db4ff` / under `#ff9d6e` | 低主光 + 冷轮廓 + 暖底光，暗调暖花专用 |
| `src/types/scene.ts` | `LightingMood` union | 新增 `'velvet-nocturnal'` | 类型支持 |

### 4.3 花瓣与花蕊

| 文件 | 参数 | 旧值 | 新值 | 原因 |
| :--- | :--- | :--- | :--- | :--- |
| `PetalMaterial.ts` | `uGlowIntensity` | `0.72` | `0.82` | 增强次表面散射暖意 |
| `PetalMaterial.ts` | `uCoreColor` | `#ff9d2e` | `#ff9d6e` | 花心从橙黄改为柔和暖桃 |
| `PetalMaterial.ts` | cavity floor | `mix(0.16, 0.42, uLayerRatio)` | `mix(0.24, 0.46, uLayerRatio)` | 暗部保留空气感 |
| `StamenMaterial.ts` | 花丝 emissive | `#b45309` / 0.18 | `#8c4a06` / 0.12 | 降低自发光，让花丝只是反光 |
| `StamenMaterial.ts` | 花药 emissive | `#ffaa2b` / 0.34 | `#7a3e00` / 0.07 | 防止花药像灯泡 |
| `StamenMaterial.ts` | 花粉 emissive | `#fbbf24` / 0.36 | `#d49e2e` / 0.22 | 花粉从光源变回高光颗粒 |
| `PeonyBuilder.ts` | `coreLight.intensity` | `0.6` → `0.28` → `0.18` | `0.18` | 花心是柔和暖核 |
| `PeonyBuilder.ts` | `coreLight.position.y` | `0.5` → `0.72` → `0.86` → `0.9` | `0.9` | 抬到心皮上方，让光在内壁散射 |

### 4.4 水珠

| 文件 | 参数 | 旧值 | 新值 | 原因 |
| :--- | :--- | :--- | :--- | :--- |
| `DewDropSystem.ts` | 外层花瓣密度 | 3 滴 | 4–5 滴 | 让水珠分布更可信 |
| `DewDropSystem.ts` | 内层花瓣密度 | 2 滴 | 2–3 滴 | 内层较干 |
| `DewDropSystem.ts` | `u` 范围 | `[-0.8, 0.8]` | `[-0.7, 0.55]` | 偏向受光侧/叶缘 |
| `DewDropSystem.ts` | `v` 范围 | `[0.5, 0.92]` | `[0.55, 0.94]` | 集中在可见的中上段 |
| `DewDropSystem.ts` | hero scale | `1.0–1.5` | `1.25–1.85` | 突出主水珠 |
| `DewDropSystem.ts` | normal scale | `1.0` | `0.72–1.35` | 增加尺寸变化 |
| `DewDropSystem.ts` | 几何半径 | `0.024` | `0.034` | 让水珠在屏上可见 |
| `DewDropSystem.ts` | 法向偏移 | `0.009` | `0.012` | 避免与花瓣穿插 |
| `DewMaterial.ts` | `roughness` | `0.02` | `0.012` | 更锐利的高光 |
| `DewMaterial.ts` | `clearcoat` | `1.0` | `1.0`（不变） | 保持清漆 |
| `DewMaterial.ts` | `clearcoatRoughness` | `0.02` | `0.02`（不变） | 保持锐利 |
| `DewMaterial.ts` | `specularIntensity` | `1.0` | `1.45` | 增强高光 star 感 |
| `DewMaterial.ts` | `emissive` | 无 | `#e8f0ff` / 0.08 | 极弱冷边，模拟月光凝聚 |

### 4.5 叶片与茎

| 文件 | 参数 | 旧值 | 新值 | 原因 |
| :--- | :--- | :--- | :--- | :--- |
| `LeafMaterial.ts` | body gradient stops | `#092416 → #1e5730` | `#061a15 → #194634` | 压暗并向蓝绿偏移 |
| `LeafMaterial.ts` | 叶脉颜色 | `rgba(104,152,104,…)` | `rgba(92,142,128,…)` | 叶脉向蓝绿偏移 |
| `LeafMaterial.ts` | 斑驳高光色 | `rgba(52,120,74,…)` | `rgba(40,96,78,…)` | 避免过亮绿 |
| `LeafMaterial.ts` | `sheenColor` | `#2a5f3e` | `#2a5f58` | 蓝绿 sheen |
| `LeafMaterial.ts` | `sheen` | `0.1` | `0.08` | 降低雾感 |
| `LeafMaterial.ts` | `roughness` | `0.54` | `0.58` | 更哑光 |
| `LeafMaterial.ts` | `clearcoat` | `0.08` | `0.0` | 去掉打蜡感 |
| `LeafMaterial.ts` | `envMapIntensity` | `0.2` | `0.08` | 避免环境反射带暖色 |
| `LeafMaterial.ts` | leaf transmit | `leafPigment * (0.06 key + 0.1 rim)` | `leafTint * (0.05 key + 0.115 rim)` | 透光染成月光绿 |
| `LeafMaterial.ts` | shader cache key | `v3` | `v4` | 避免缓存旧程序 |
| `StemMaterial.ts` | `uStemLowColor` | `#173b25` | `#12322a` | 下段更青暗 |
| `StemMaterial.ts` | `uStemHighColor` | `#3d2b2f` | `#38273c` | 上段花青素偏紫蓝 |
| `StemMaterial.ts` | `plainMaterial.color` | `#234a30` | `#1c4235` | 叶柄/花托同步 |
| `StemMaterial.ts` | `sheenColor` | `#3f7a53` | `#2f6a5c` | 蓝绿 sheen |
| `StemMaterial.ts` | shader cache key | `v3` | `v4` | 避免缓存旧程序 |
| `PeonyBuilder.ts` | `createSepal.color` | `#1f442d` | `#132f28` | 萼片压暗 |
| `PeonyBuilder.ts` | `createSepal.sheenColor` | `#6f8f63` | `#3f7068` | 蓝绿 sheen |
| `PeonyBuilder.ts` | `createSepal.clearcoat` | `0.14` | `0.08` | 降低清漆 |
| `PeonyBuilder.ts` | `createSepal.envMapIntensity` | `0.3` | `0.18` | 避免过亮 |
| `PeonyBuilder.ts` | `createBud.color` | `#4f6b42` | `#2a3d30` | 苞片压暗 |
| `PeonyBuilder.ts` | `createBud.sheenColor` | `#b06a78` | `#4f7068` | 蓝绿 sheen |
| `PeonyBuilder.ts` | `createBud.clearcoat` | `0.16` | `0.1` | 降低清漆 |
| `PeonyBuilder.ts` | `createBud.envMapIntensity` | `0.26` | `0.2` | 避免过亮 |

### 4.6 音频（v14，已于 v26 被配乐引擎取代）

> v26 起环境声 Profile 被「一作品一曲」的程序化配乐取代，下表仅作历史记录。
> 现行方案见 `docs/platform/08-ambient-audio.md` 与本文 4.8。

| 文件 | 参数 | 旧值 | 新值 | 原因 |
| :--- | :--- | :--- | :--- | :--- |
| `ambientSoundscape.ts` | `AmbientProfile` | 7 字段 | 新增 `chimeDelay?` / `chimeLevel?` / `chimeDecay?` | 允许按效果微调钟声 |
| `ambientSoundscape.ts` | `scheduleChime` delay | 固定 7–15 秒 | 读取 `profile.chimeDelay` | 稀疏化钟声 |
| `ambientSoundscape.ts` | `playChime` peak | 固定 `0.035` | 读取 `profile.chimeLevel` | 降低响度 |
| `ambientSoundscape.ts` | `playChime` decay | 固定 `4.4` 秒 | 读取 `profile.chimeDecay` | 延长悬置尾音 |
| `peony-glow profile` | `root / fifth / octave` | `110 / 164.81 / 220` | `73.42 / 110 / 146.83` | D 小调空五度，无三音 |
| `peony-glow profile` | `filterHz` | `760` | `520` | 低通压暗 |
| `peony-glow profile` | `windHz` | `420` | `300` | 低频气流 |
| `peony-glow profile` | `windLevel` | `0.018` | `0.009` | 极轻风噪 |
| `peony-glow profile` | `chimeNotes` | A 大调色彩 `[440,523.25,659.25,783.99]` | A 小调五声 `[220,261.63,329.63,392]` | 去除明亮大三度 |
| `peony-glow profile` | `chimeDelay` | 默认 | `[11000, 23000]` | 11–23 秒稀疏钟声 |
| `peony-glow profile` | `chimeLevel` | 默认 | `0.022` | 更轻 |
| `peony-glow profile` | `chimeDecay` | 默认 | `6.2` | 长衰减 |

### 4.7 逆光夜景重布光（v17–v25）

光池/光幕/尘埃/调色都加上之后画面仍然平，逐项探针定位到四个根因（详见
`docs/09` 的「氛围为什么调不出来」）：

| 项 | 旧值 | 新值 | 理由 |
| :--- | :--- | :--- | :--- |
| `scene.environmentIntensity` | 1.0（隐式） | mood 字段，`velvet-nocturnal` 为 0.13 | 摄影棚 IBL 是全向平光，占花瓣亮度 85%+ |
| 主光灯位 | (4.5, 7, 4)，与经典机位夹角 ~45° | mood 字段 (4.6, 2.6, -4.8)，仰角 ~21° | 真正的背光，经典机位与侧逆光机位同时成立 |
| 主光强度/色 | 1.45 / `#fff4eb` | 5.0 / `#ffe0bd` | 物理单位下给足强度，暖色透射 |
| 冷补光强度/色 | 1.55 / `#9db4ff` | 0.18 / `#a89bff` | 冷光打在深红花瓣上去饱和成灰粉；暗面层次交给透射光 |
| 半球光 | 0.28 | 0.36 | 补一点环境，避免叶片全黑 |
| 花瓣透射 | `前向瓣 × 0.07/0.1` | `backface × (0.5 + 0.5 × 前向瓣) × 0.55/0.5` | 偏轴背光才有透射光 |
| 花瓣 `specularIntensity` / `sheen` | 1.0 / 0.14 | 0.5 / 0.08 | 丝绒花瓣镜面弱，减少灰粉反光 |
| 水珠反射 | 被 `scene.environmentIntensity` 覆盖 | 显式 `material.envMap`，`envMapIntensity 0.34` | three.js 在 `scene.environment` 下忽略材质自带强度 |
| 尘埃对焦 | 写死 4.9 | 每帧 `camera.distanceTo(focusTarget)` | 竖屏/长焦机位不再整场失焦 |
| 尘埃 | 520 个，aperture 2.6，alpha 上限 1.0 | 320 个，aperture 1.5，alpha 上限 0.45 | 圆斑过大过亮会读成平铺圆圈/雪点 |
| 光池/光幕 | `#4a5a8a` 1.65 / 0.072 | `#40508a` 1.45 / 0.105 | 更深的蓝、略收紧的光池，光幕更可感 |
| 曝光 / 调色 | 1.02 / 暗角 0.38、对比 0.24、抬黑 0.09 | 1.12 / 0.42、0.26、0.07 | 主体回到曝光中心，暗部更沉 |
| 竖屏/植株取景 | 竖屏花冠偏小、植株花冠顶被裁 | 竖屏 target y −0.25；植株 target y −0.35 / halfHeight 2.3 | 花冠完整入画、茎仍出画 |

### 4.8 配乐、动效与五幕时间线（v26）

v25 解决了「光」的氛围，但画面仍然只是一张会呼吸的静物：
没有会动的露珠、没有离枝的花瓣、没有属于自己的音乐、也没有让人沉浸的观看模式。
v26 补的是**时间维度上的情绪设计**：

| 项 | 旧值 | 新值 | 理由 |
| :--- | :--- | :--- | :--- |
| 时间轴 | 12s 四幕（含苞/摇曳/流脉/归静） | 32s 五幕（夜静·含苞 4s / 初绽·微光 8s / 盛放·盈露 8s / 流脉·极光 8s / 归静·露落 4s） | 60 BPM 下一幕一小节，幕切换全部落在小节线上；给「含苞」与「露落」各留 1 小节呼吸 |
| 开合包络 `budScale` | 0.42 | 0.16 | 牡丹 `baseTilt` 已半张，0.42 时读成「半开」；配合 `buildFlower.setOpenness` 的含苞收拢系数（baseTilt × 0.3，开放度 0.62 处回到 1，盛开形态不变），第一幕才真正收成花苞 |
| 初绽缓动 | `easeOutCubic` | `easeInOutCubic` | 先试探再舒展，末端收住；避免「猛地弹开」 |
| 辉度唤醒 | 恒定目标值 × 光浪 | `glowLow 0.58`，随初绽由暗转亮，回敛降回 | 光是随花开被「点亮」的，而不是全程等亮 |
| 主露珠 | 全部静止贴合 | 新增 5 颗滑落主露珠（`runners`）：沿花瓣中脉滑落 → 瓣缘脱离 → 自由落体拉长成泪滴并淡出 | 「水珠能动」——一滴露珠完成一次完整的下落，是画面里最具体的时间事件 |
| 露珠脱离音效 | 无 | `SceneContext.emitCue('dew', strength)` → 上行滑音「嘀嗒」 | 让观众**听见**那一滴露珠落下，视听同步 |
| 离枝花瓣 | 无 | 外层花瓣共享几何/材质，在流脉一幕中途脱离（0.71）缓慢飘摆下落（0.955 淡出） | 给高潮一幕一个「失去」的意象，与配乐全声部呼应 |
| 花粉光点 | 未接入 | `createPollenMotes` 170 颗，暖粉，围绕花心螺旋 | 主体附近的「活」颗粒，与镜头景深尘埃分工 |
| 配乐 | `AmbientSoundscape` 全站同一段长音，只换根音 | `ProceduralMusic` 演奏 per-scene 谱面：牡丹为 **D 小调夜曲 · 60 BPM**，i9–VImaj7–iv7–Vsus4，铺底/低音/竖琴拨弦/钟琴/空气五声部，段落能量与五幕对齐 | 「所有效果用一个音效肯定不对」——背景音乐必须是作品自己的 |
| 聚焦模式 | 只有全屏按钮（失败则隐藏 HUD） | `F` / 顶栏「聚焦」/ 底栏按钮：全屏 + 隐藏 HUD + 5.5vh 电影黑边 + 2.6s 静止自隐光标与退出按钮 + 5.2s 曲目提示，`Esc` 退出 | 让观众从「操作工具」切到「看一件作品」 |
| 快捷键 | `Space / H / S / M / Esc`，焦点在按钮上时全部失效 | 新增 `F`；仅文本输入拦截全部按键，按钮焦点只让出空格 | 点过任何按钮后快捷键不再失灵 |

**配乐实测（探针接输出端测 RMS，音量 70%）**：含苞段 RMS 0.024–0.029，盛放/流脉段 0.042–0.071，
峰值 0.13；暂停 2.5s 后 0.00014（上下文挂起），恢复后 0.032。详见 `docs/platform/08-ambient-audio.md`。

**验证截图（`D:/tmp/peony-audit/`）**：`r4-act1-still`（花苞收拢成立）、`r4-act2-unfurl`（半开）、
`r2-act3-bloom`（盛放，右下可见坠落中的露珠）、`r3-act4-surge`（流脉 + 右侧离枝花瓣）、
`r4-act5-settle`（回敛）、`r2-focus`（聚焦模式黑边与提示）、`r2-drawer-audio`（曲目信息与音量）。

### 4.9 电影运镜（v27）

v26 给了作品时间轴上的事件，但镜头始终是**一个固定机位的静观**：五幕里花瓣在开、露珠在落，
机位却纹丝不动，画面读起来像「同一张照片的若干状态」而不是一段被拍摄下来的影像。
v27 补的是**镜头语言**——缩放（变焦）、旋转（环绕 / 荷兰角）、运镜（推拉 / 升降）、角度（平视 / 俯视）。

设计原则：**运镜不是新的时间轴，而是叠加在机位预设之上的偏移层。**

| 项 | 做法 | 理由 |
| :--- | :--- | :--- |
| 声明方式 | `SceneModule.getCameraMove?(): CameraMove`（`src/types/scene.ts`），纯数据：`keys[{at, dolly, orbit, elevation, zoom, roll, target}]` + `breathe` | 场景只描述「镜头怎么动」，不持有相机；任何预设（经典/微距/俯视/剪影/植株）都能套同一条运镜 |
| 通道语义 | 全部为**相对基准机位**的偏移：`dolly` 距离倍率、`orbit` 方位角（度）、`elevation` 俯仰（度）、`zoom` FOV 倍率、`roll` 荷兰角（度）、`target` 注视点偏移 | 基准球坐标由预设解析（`CameraController.refreshBase`）后缓存；换预设只换基准，不重写运镜 |
| 采样 | `src/engine/cameraMove.ts` 纯函数采样器：按 `at` 排序的周期三次 Hermite（Catmull-Rom 切线、首尾环绕），按时间轴**进度**取值 | 循环 C1 连续（实测首尾差 0.0000，单步最大变化 0.073），拖动进度条即拖动镜头，暂停即定格 |
| 次级呼吸 | 关键帧之上叠 4 个整数周期（8s）的稳定器微动：dolly ±0.5%、orbit ±0.45°、elev ±0.3°、roll ±0.1° | 镜头任何时刻都不是「死」的，整数周期不破坏循环衔接 |
| 安全约束 | 距离夹在 `[MIN_DISTANCE 1.8, max]`；俯仰夹在 `[π/2−maxPolar, π/2−minPolar]`；FOV 夹在 `[18, 78]` | 推近不会钻进花心（微距预设基准 2.77 × 0.822 = 2.27 仍在最小距离之上）；机位不会翻到地下或越过天顶 |
| 荷兰角 | `roll` 在 `controls.update()` **之后** `camera.rotateZ(roll)`；全程 ≤ 1.5° | OrbitControls 每帧 `lookAt` 会重置朝向，必须后置叠加；小角度是「呼吸感」而不是「失衡」 |
| 接管规则 | 用户拖拽/滚轮 → `manualCamera = true`，运镜立即让位；重选机位预设 → 阻尼滑回当前进度对应的运镜姿态；关闭「自动运镜」→ 平滑回到预设基准机位 | 观众想看哪里就该能看哪里；但自动运镜是作品的一部分，默认开启 |
| 未声明运镜的场景 | 沿用旧的 `sin/cos` 轻微漂移 | 其它作品零改动，不强迫每件都写运镜 |

**牡丹的长镜头（`src/scenes/peony-glow/cameraMove.ts`，32s 一条不断的长镜头，起幅 = 落幅）**：

| 进度 | 幕 | 镜头动作 | dolly | orbit | elev | zoom | roll |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 0.000 | 夜静·含苞 | 起幅：略高略远的冷夜远景，花苞小而孤独 | 1.14 | −5° | +4.5° | 1.05 | 0° |
| 0.070 | 夜静·含苞 | 屏息，极缓前移 | 1.10 | −4.5° | +4.2° | 1.04 | 0° |
| 0.125 | 初绽·微光 | 开始推近 | 1.03 | −2.5° | +2.5° | 1.015 | −0.3° |
| 0.250 | 初绽·微光 | 推近 + 右弧 + 下降到平视 | 0.95 | +4.5° | −2.5° | 0.985 | −0.8° |
| 0.375 | 盛放·盈露 | 贴近花冠，微斜 | 0.90 | +11° | −5.5° | 0.97 | −1.2° |
| 0.500 | 盛放·盈露 | 贴面横移，露珠高光依次掠过 | 0.875 | +18° | −4° | 0.955 | −1.5° |
| 0.625 | 盛放→流脉 | 横移到位（最大环绕 25°），机位开始抬起 | 0.885 | +25° | +0.5° | 0.95 | −0.9° |
| 0.700 | 流脉·极光 | 反向横摇，摇臂升起 | 0.85 | +17° | +5.5° | 0.938 | −0.2° |
| 0.765 | 流脉·极光 | 光浪峰值：最近、最高点前一刻 | 0.822 | +8° | +9.5° | 0.93 | +0.3° |
| 0.835 | 流脉·极光 | 摇臂升至最高，俯视整个花盘 | 0.86 | −1° | +12.5° | 0.942 | +0.4° |
| 0.875 | 流脉→归静 | 高位停顿，开始释放 | 0.905 | −5° | +13.2° | 0.952 | +0.35° |
| 0.940 | 归静·露落 | 缓缓拉远下降 | 1.00 | −4.6° | +9.6° | 0.998 | +0.15° |
| 1.000 | 归静·露落 | 落幅：与起幅完全一致 | 1.14 | −5° | +4.5° | 1.05 | 0° |

叙事弧：**远观（孤独）→ 推近右绕（靠近）→ 贴面横移（亲密）→ 升臂俯视（抽离与全貌）→ 拉远回位（余韵）**。
方向变化（右绕 +25° 后反向回到 −5°）与高度变化（−5.5° 低位 → +13.2° 俯视）让镜头本身有「起—承—转—合」，
而不是单向匀速推近。低机位只出现在盛放段（此时花冠已经展开、侧面轮廓最饱满），俯视只出现在流脉与归静段
（此时花心、花蕊与整圈花瓣层次最完整）。

**验证（`D:/tmp/peony-audit/`）**：
- `v27-cam-{000,025,0375,050,0625,070,0765,0835,0875,094}`：经典机位沿时间轴 10 个取样点的构图（起幅远景 → 推近右绕 → 贴面横移 → 微距 → 俯视 → 回位），以及 `v27-wrap-{097,0995,0005}` 循环衔接帧；
- `v27-pre-{macro-050,macro-0765,mandala-0765,plant-0765,calyx-050,plant-025}`：同一条运镜套在微距 / 俯视 / 植株 / 剪影预设上，构图均成立、无穿模；
- `v27-beh-{a-choreo-050,b-manual-drag,b2-manual-hold,c-preset-resume,d-drawer-autodrift-off,d2-autodrift-off,e-autodrift-on}`：拖拽接管后不回弹、重选预设恢复运镜、关闭/开启自动运镜的平滑切换；
- `v27-wrap-{097,0995,0005}`：循环衔接连续性（0.97、0.995 与 0.005 构图无明显跳变）；
- 数值探针（esbuild 打包采样器后 node 运行）：0 NaN；进度 0 与 1 输出差 0.0000；0.99999 与 0 差 ≤0.0009；单步（0.0005 进度）最大变化 0.073（出现在 0.7475，摇臂上升段）。

---

## 五、不做的决定（同样重要）

| 决定 | 理由 |
| :--- | :--- |
| 不把牡丹改成白色 | 参考图是白牡丹，但本项目第一个示例是红牡丹；借鉴的是氛围语法，不是色相 |
| 不启用 SSAO | 薄壳花瓣边缘容易出脏边；当前靠阴影贴图 + 着色器 cavity 已足够 |
| 不启用真实 DOF | 粒子 `createBokehDust` 已承担浅景深光学；全屏 DOF 会模糊花瓣边缘 |
| 不加体积雾 / 体积光 | 已有 `createLightVeil` 作为前景空气层；体积特效会让画面过满 |
| 不把叶片做得非常写实 | 目标不是植物图鉴，而是“夜色中一朵发光的牡丹”；叶片应退为配角 |

---

## 六、验证批次

截图保存在 `D:/tmp/peony-audit/`，命名规则 `<preset>-v<版本>.png`：

| 版本 | 说明 |
| :--- | :--- |
| v10 | 基线：纯黑背景、氛围缺失 |
| v11–v13 | 调整背景、光池、水珠、花蕊曝光、冷暖分离 |
| v14 | 叶片/茎/音频参数初调 |
| v15 | 萼片/苞片压暗 |
| v16 | 叶片清漆与环境反射进一步压低 |
| v17–v25 | 环境强度纳入 mood、背光重布光、透射 backface 因子、水珠独立 envMap、尘埃对焦跟随相机 |
| v26 | 32s 五幕时间线、花苞收拢、滑落露珠 + 事件音效、离枝花瓣、花粉光点、per-scene 配乐引擎、聚焦模式 |
| v27 | 电影运镜：`getCameraMove()` 循环关键帧 + 周期 Hermite 采样器，牡丹 32s 长镜头（推拉/环绕/升降/变焦/荷兰角），自动运镜可关、拖拽即接管。`npm run typecheck` 与 `npx vite build --outDir /tmp/luminaria-dist-verify-v27` 通过 |

每个版本均包含 7 个机位：

- `hero` 主花冠横屏
- `macro` 花心微距
- `mandala` 俯视花盘
- `calyx` 侧逆光 / 花萼
- `plant` 植株全景
- `hero-portrait` 竖屏花冠
- `plant-portrait` 竖屏植株

---

## 七、可复用到后续作品的原则

1. **氛围不是后期特效堆砌，而是前期布光 + 色彩 + 空间的统一决策。**
2. **暗调画面必须先解决“主体从黑底浮出”的问题，再谈细节。**
3. **冷暖分离要有明确分工：** 背景冷、阴影冷、空气冷；主体受光面暖、花心暖。
4. **任何发光元素（花蕊、水珠、花粉）都必须先回答“它是光源还是反光”。** 反光更接近真实，也更有质感。
5. **音频是氛围的另一半，而且必须是作品自己的音乐。** 不只是垫音：调式、和弦进行、配器与段落起伏都该跟着画面走，露珠落地要有声。看作品时，应该有一个「聚焦」的观看模式，而不是永远隔着一圈工具。
6. **配角（叶、茎、萼片）的颜色必须压到与主情绪同温区，否则会自动抢戏。**
7. **镜头也是动效。** 画面里所有东西都在动、只有机位不动，读起来就是静物；把推拉、环绕、升降、变焦与俯仰写成按进度采样的相对偏移，一条长镜头就能把「看花」变成「拍摄这朵花」。运镜让位给用户拖拽，但默认必须在。

---

## 八、关联文档

- [`docs/guides/09-procedural-flower-quality-standard.md`](../../guides/09-procedural-flower-quality-standard.md)
- [`docs/scenes/peony-glow/02-peony-glow-implementation.md`](02-peony-glow-implementation.md)
- [`docs/platform/08-ambient-audio.md`](../../platform/08-ambient-audio.md)
