# 氛围设计手记：peony-glow（冷夜牡丹）

> 目标：把“质感不错但氛围不足”的牡丹示例，推进到具备专业数字艺术作品的情绪完成度。
> 本文档承接 `docs/09-procedural-flower-quality-standard.md`，专注“氛围感”这一单一维度。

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
| 音频氛围 | `AmbientSoundscape` + `AmbientProfile` | `src/audio/ambientSoundscape.ts` |

---

## 四、本轮参数变更总表

> **路径变更说明（2026-12-13 后续重构）**：下表记录的是当时调整参数的位置。
> 这些文件后来已迁入物体库，对应关系为：
> `PeonyBuilder.ts → subjects/flora/peony/index.ts`、
> `DewDropSystem.ts → subjects/flora/shared/petalDew.ts`、
> `materials/*.ts → subjects/flora/peony/materials/*.ts`。
> 详见 [`docs/11-subject-effect-scene-architecture.md`](11-subject-effect-scene-architecture.md)。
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

### 4.6 音频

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
5. **音频是氛围的另一半。** 低频、稀疏、悬置的音垫，能让画面情绪向后景延伸。
6. **配角（叶、茎、萼片）的颜色必须压到与主情绪同温区，否则会自动抢戏。**

---

## 八、关联文档

- [`docs/09-procedural-flower-quality-standard.md`](09-procedural-flower-quality-standard.md)
- [`docs/02-peony-glow-implementation.md`](02-peony-glow-implementation.md)
- [`docs/08-ambient-audio.md`](08-ambient-audio.md)
