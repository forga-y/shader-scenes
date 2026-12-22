# 41 · 云隙 `cloud-rift`：风暴海岸草甸与云隙体积光

> 30s / 60fps / 1800 帧 / 八幕不等长 / 首尾无缝闭环 · 创作母本 `docs/creative/cloud-rift.md` v1.0 · 实现记录 v1.4（2026-12-22，新增「氛围调色」开关 + 真实感审查修正 + 海边闪烁/水线精修 + 360° 孤岛全向草甸与拉远）

## 1. 这个作品回答什么

风暴压着海岸草甸与远海：风先于雨抵达，草浪由远及近伏倒；低云被撕开一道口子，暖金光斜射下来，依次掠过沙丘、草尖与露珠，最后落在远海把浪尖点亮；云合拢、光收回，世界回到冷灰蓝，但草还记得风的方向。

一句话故事：**风经过大地，光曾来过，万物记住了那一瞬。**

## 2. 分层与文件

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 创作母本 | `docs/creative/cloud-rift.md` | 故事、因果链、效果规格、60 行逐帧表、14 个锚点、验收清单 |
| 共享地基 | `src/subjects/flora/shared/tileNoise.ts` | 新增 `getTileNoiseTexture()` 单例（512² 无缝噪声），云 / 海 / 雾共用 |
| 主体 | `src/subjects/flora/coastMeadow/geometry.ts` | 沙丘-海岸-浅海连续地形 `coastHeight()`、`shoreZ()`、地形网格、四层草叶分布与实例几何 |
| 主体 | `src/subjects/flora/coastMeadow/shaders.ts` | 草叶顶点（风前沿 + 弧长弯曲 + wake）/ 片元（天光 + 光池 + 逆光薄边 + 露珠）、地表细节注入 |
| 主体 | `src/subjects/flora/coastMeadow/index.ts` | `createCoastMeadowSubject()`：地形 MeshStandard + 草叶 ShaderMaterial + 调色/状态/dispose |
| 效果 | `src/effects/atmosphere/stormSky.ts` | 三层体积云 + 撕裂状云隙 + 云后暖金天空（`setRift(rift, warmGlow)`） |
| 效果 | `src/effects/atmosphere/riftBeam.ts` | 云隙体积光：5 条错开的光柱 ribbon，`setOrigin / setTarget / setEnergy / setNarrow` |
| 效果 | `src/effects/atmosphere/coastSea.ts` | 远海：解析波浪 + 菲涅尔 + 光池内的破碎金色浪尖高光 |
| 效果 | `src/effects/atmosphere/coastMist.ts` | 低空海雾 / 贴地薄雾（普通透明混合，受风偏移，光池内被照亮） |
| 场景 | `src/scenes/cloud-rift/config.ts` | 4 套配色、5 个 range 参数 + 1 个 `look` toggle、3 个机位、取景框、默认配置 |
| 场景 | `src/scenes/cloud-rift/look.ts` | `CLOUD_RIFT_LOOKS`（natural / cinematic）+ `tintColor()` + `transformPalette()`：只换"胶片"不换内容 |
| 场景 | `src/scenes/cloud-rift/choreography.ts` | 7 条包络 + 光落点扫掠路径 `LIGHT_PATH` + `evaluateCloudRift()` |
| 场景 | `src/scenes/cloud-rift/cameraMove.ts` | 8 个连续镜头（无硬切）+ 呼吸 |
| 场景 | `src/scenes/cloud-rift/index.ts` | `CloudRiftEffect`：编排、灯光、指针尾迹、cue、参数 / 配色 |
| 平台 | `scenesRegistry.ts` / `sceneDetails.ts` / `scores.ts` | 注册条目、详情提示词 v1.0、两首配乐 |
| 交付 | `public/assets/images/effect_cloud_rift_cover.jpg` | p=0.6833 真实渲染封面（1440×1080 JPEG q88） |

## 3. 主体：海岸草甸（`physical subject` + 草叶场层）

### 3.1 地形

- `shoreZ(x)`：**正面（-z）**海岸线世界 z ≈ **-21**（±3.6 的噪声摆动）；`COAST_SEA_LEVEL = -0.9`。
- **四向统一岸线（v1.4）**：`coastDist(x,z)` 是「岛内有效距离」（>0 在岛、=0 岸线、<0 在海）——正面 `dFront = z - shoreZ(x)`（严格保持原构图），背面 `dBack = 31 + 2·noise - z`，两侧 `dLeft/dRight = ±53 ± 2.2·noise - x`；四条用多项式 `smin(a,b,k=6)` 圆角化，避免交汇折角。旧版矩形 `coastMask` 只在正面有真实岸线、其余三面是笔直下沉边，转到背面就是光秃硬切孤岛——v1.4 后四面都是蜿蜒自然岸 + 沙滩。
- `coastHeight(x, z)`：`d = coastDist(x,z)`。`d < 0` 时向海下降（-0.9 → -3.5 的浅海底）；`d ≥ 0` 时 `rise = smoothstep(0, 20, d)` 抬到内陆基准 1.08m，叠**沙丘走廊** `dune`（两侧 `flank = smoothstep(2.5, 10, |x| + 3.5·noise)` 起沙丘，中间留出通向海面的草甸走廊）、**中景沙脊** `ridge`（z ∈ [-21, -15]）与细节噪声；不再乘 coastMask / 减 submerge，整个高度由四向 `d` 统一驱动。
- 近岸高频细节压低：`detail = (0.06·noise2(x·0.55,z·0.55) + 0.03·noise2(x·1.9,z·1.8))·(0.25 + 0.75·shoreDetail)`，`shoreDetail = smoothstep(4,12,d)`——近岸 d<4m 只留 25% 高频，避免 1.9 倍频的 3m 波长把海岸线抖成锯齿。
- 地形网格：x ∈ [-84, 84]、z ∈ [-62, 44]、步长 **0.5**（v1.3 从 0.75 加密，近岸交线更平顺）；`uv` 存世界 xz 供地表细节采样。
- 地表：`MeshStandardMaterial({vertexColors, roughness 0.93, envMapIntensity 0.12})`；顶点色 `paintTerrain()` 按离岸距离 / 高度 / 噪声混 `soil / moss / sand / wetSand` 后 `pow(·, 2.2)`，沙滩带从 d<0.8m 扩到 **d<6m**；`onBeforeCompile` 注入 `COAST_SOIL_PATTERN`（低频斑块 + 细颗粒 + 卵石 + 近岸湿润压暗 0.22，**全部高频按 `fwidth` 屏幕空间像素足迹淡出**）与 `emissivemap_fragment` 的近岸自发光提亮 `vec3(0.038,0.037,0.033)·(1-smoothstep(0,0.9,vCoastY))`——低环境光下沙滩仍可读，不再退化成黑崖。`vCoastY` 存**高于海平面的米数**（`position.y + 0.9`），不是世界 y。`customProgramCacheKey` 随 shader 改动升到 `'coast-meadow-soil-v2'`。
- **地表高频抗闪烁（v1.3）**：`chPx = max(fwidth(sp.x), fwidth(sp.y))`；细颗粒最高频 `sp·11.0 → sp·4.6`，按 `grainFade = 1-smoothstep(0.05,0.22, chPx·4.6)` 混向均值 0.5；卵石 `sp·6.3 → sp·3.1`，按 `pebbleFade = 1-smoothstep(0.04,0.18, chPx·3.1)` 淡出到 0。斜视近景一个像素跨多个噪声周期时收敛到均值，不再逐帧闪成密集暗点。

### 3.2 草叶（六层约 23 万片；四向覆盖整座孤岛）

| 层 | 数量 | 范围 | 说明 |
| :--- | :--- | :--- | :--- |
| A 前景 | 12,000 × detail | x∈[-11,11]，z∈[3.8,13.6] | 镜头脚下 `x²+(z-14)²<1.6` 留空；部分带露珠（dew 0.2） |
| B 中景 | 46,000 × detail | x∈[-26,26]，z∈[-11,5.5] | 草浪主舞台 |
| C 远景 | 34,000 × detail | x∈[-40,40]，z∈[-20,-8] | 正面岸边一带 |
| D 沙丘外缘 | 18,000 × detail | x=±[6,42]，z∈[-20,9] | 正面沙丘侧翼 |
| E 背面草甸（v1.4） | 76,000 × detail | x∈[-48,48]，z∈[9,31] | 背面草浪，密度与正面相当，直达潮线 |
| F 侧翼环草（v1.4） | 26,000 × detail | x=±[42,53]，z∈[-20,30] | 闭合 ±x 两侧与背角的草线 |

- 每片 7 顶点 5 三角；`push()` 跳过 `y < seaLevel + 0.015` 的根（草根贴近潮线，不留一圈光秃的湿沙黑带）；`tone ∈ [0.74,1.14]`、`dry = rand²·0.85`；实例包围球中心 (0,1,0)、半径 80 覆盖整岛。
- A–D 只在正面 ±x≤42 / z≤13.6，转到背面/侧面就露出光秃裸坡；E/F 两层把草线闭合到四向岸线，任意 45° 方位都是连续草甸→沙滩→海（见 §6 第 12 条）。
- 顶点着色：静止中心线向叶面朝向倾斜 + 弯弧，叶尖收窄；风前沿 `arrival = clamp((uFrontZ - aRoot.z)/8, 0, 1)`，`localWind = uWind·arrival`；`wmGrassBend(aRoot.xz, uPhase - (aRoot.z+30)·0.055, localWind, drive)`；wake 投影到风向 / 侧向叠加后 `curveXZ *= 1 - wakeFlat·0.92`；沿弧长积分（`curvature = |curve|·2.1`，`angle = min(curvature·arc, 1.46)` 之后直行）。
- 片元着色：`col = vColor·uAmbient`（冷天光）；暖光池 `pool = exp(-d²/r²)·energy`，`col += vColor·uLightColor·pool·(0.35+1.1·tip)·0.75`；逆光薄边 `+= uLightColor·pow(vT,2.6)·pool·(0.5+0.5·(1-|vU|))·0.22`；露珠 `+= vec3(0.6,0.72,0.82)·dew·(0.05+0.5·pool)`；最后 `wmAerialDisplay` → `wmDisplay`。
- `reducedMotion` 时 `wind × 0.55`；`detail` 由 `isSoftwareGl` 降到 0.4。

## 4. 场层

### 4.1 风暴天幕（`stormSky`）

- `SphereGeometry(330, 64, 40)` BackSide、`depthTest:false`、`renderOrder -20`；全部颜色 `displayColor()` 写入，片元末尾 `wmDisplay()`。
- 三层云共用 `skyCloud(p, t)`：`texture2D(uNoiseMap, p·0.16).r·0.52 + (p·0.37).g·0.30 + (p·0.8).b·0.18`，各带圆周漂移；`q = ray.xz / max(ray.y, 0.10)` 是 y=1 云平面投影（钳制下限从 0.055 抬高，避免低仰角 q 沿竖向冻结把噪声拉成等距竖条；云隙在仰角 15.5°、ray.y≈0.267 处不受影响）。
- 云层淡出 `horizon = smoothstep(0.02, 0.14, ray.y)`（原 0.012–0.085）：低仰角拉伸的云噪声在显形前就溶进雾带，彻底消除云底竖纹。
  - 高层 `high`：`smoothstep(0.46,0.68)`，`mix(..., high·0.5)`；
  - 中层 `mid`：`smoothstep(0.42,0.64)`，`mix(..., mid·0.66)`；
  - 低层 `lowBody = smoothstep(0.29, 0.40, lowN)`（窄阈值 → 云边脆），`lowMass` 大尺度明暗 `mix(0.5, 1.16, …)`，`low = lowBody·(1-open)`。
- **云隙**：`c = rot(0.985, ±0.17)·(q - uRiftQ)`，`uRiftQ = (0.502, -3.571)`（仰角 ≈15.5°、偏右 8°，与 `RIFT_DIRECTION` 对应）；**各向同性坐标 `cn = (c.x·0.95, c.y·0.26)`**（仰角 16° 处 q 的纵向导数是横向的 3.8 倍，不缩小 c.y 开口会被压成飞碟）；`tear = |cn| + w1·0.13 + w2·0.05`（`wmN2` 两层撕边），`openR = mix(0.05, 0.36, uRift)`，`open = 1 - smoothstep(0.6·openR, 1.3·openR, tear)`。
- 云后暖光**只存在于开口内**：`bg = open·(0.74 + 0.26·core)`、`lit = mix(sky, uWarm, bg·uWarmGlow)`；低云再叠 `uWarm·core·uWarmGlow·0.38` 的暖边。`core = exp(-|cn|²·5.5)`。
- 地平线：`lowHaze = mix(uHorizon, uHaze, 0.38)` 只在 `ray.y < 0.045` 混入。

### 4.2 云隙体积光（`riftBeam`）

- `ribbons = 5`（降级 3）片加法 ribbon，**每片相对光轴横向错开** `uOffset = center·3.4`、宽度 `top 3.6–5.0 / bottom 6.4–9.0`（× `narrow`）、`uRoll = center·0.12`，合起来是几条并行光柱而不是单一圆锥。
- 片元：`edge = pow(max(0, 1-x²), 2.4)`（边缘平滑归零，无硬边）、`fade = smoothstep(0, 0.18, vUv.y)·(1-smoothstep(0.93, 1, vUv.y))`（上端在云隙里渐显，去掉"光锥尖顶"）、`streak/grain` 噪声、`vNear = smoothstep(10, 52, |world - cam|)`（贴镜头淡出，避免光带扫过镜头糊成一片）、`uOpacity = 0.17·(0.5+0.5·core)`。
- 能量 `lightEnergy·(0.55+0.45·rift)`，宽度 `beamNarrow = 0.35+0.65·rift`。

### 4.3 远海（`coastSea`）

- `PlaneGeometry(780, 780)` 绕 X 转 -90°，中心原点（x,z ∈ [-390,390]），y = 海平面 -0.9，`renderOrder -2`（v1.4 从 760×444/z=-172 扩大）：**完全覆盖半径 330 的天幕球底盘**，拉远俯瞰也只看到海面渐隐进雾带，不露矩形近边或天幕球下半球灰盘；同时覆盖草甸四周沉入水下的地形，杜绝草海之间黑空档；侧边 `sideFade = 1-smoothstep(250,375,|x|)` 渐隐到雾色。
- 波浪：4 条斜向正弦（幅 0.4 / 0.28 / 0.17 / 0.1，相位 `ph, 2ph+1.3, 3ph+2.4, 4ph+0.7`）+ 两层噪声细纹求法线；`fres = (1-ndv)^4`；近岸浅水色带由**地形高度查找表**驱动（v1.3）：256×192 DataTexture 编码 `coastHeight(x,z)` 在潮线 ±0.3m 的窄带（8-bit 单通道 ~2mm 精度），片元 `terrainY = -1.2 + tex.r·0.6`，`shoreDist = -0.9 - terrainY` 即真实水深，严格贴合四向岸线（含外缘下沉区），不会出现旧版 `shoreLine` 公式与地形不一致的亮楔；`farT = smoothstep(190, 340, dist)` 混向 `mix(haze, skyReflect, 0.5)·0.62`。
- 水线（v1.3）：`waterline = 1-smoothstep(0,0.14,shoreDist)` 混向 `mix(haze,shallow,0.45)·(0.16+0.16·foamBreak)`（噪声打碎，不成笔直亮线）；`foamBand = smoothstep(0.015,0.05,shoreDist)·(1-smoothstep(0.05,0.14,shoreDist))`，极轻 `vec3(0.05,0.06,0.06)·foamBreak`。海面保持不透明（曾试浅水透明 alpha，斜掠角会露出天幕灰盘与亮缝，已回退）。
- 浪尖高光：`raw = (spec·1.9 + ndh^24·0.05 + ndh^9·0.03) · breakUp · pool · lightEnergy`，`breakUp = smoothstep(0.5, 0.78, 三层噪声)`（第三层高频把连续镜面亮带打碎成点），`glint = smoothstep(0.40, 0.47, raw)·(1-farT·0.6)`，`col += mix(uGlint, vec3(1.0), 0.3)·glint·0.78`（往暖白拉一点，且降系数：纯暖金加法在 R 先饱和，剩下的 G 会把亮点染成黄绿）。
- 光池半径用 `frame.lightRadius·1.2`（比草甸宽）。

### 4.4 低空雾（`coastMist`）

- 水平 `PlaneGeometry(520, 320)`，y = 海平面 + 0.45，`renderOrder 3`，**普通透明混合**（见 §6 绿带）。
- `sea = smoothstep(-22,-38,z)·(1-smoothstep(90,190,-z))·0.62`、`land = smoothstep(-22,-13,z)·0.4`、`nearFade = smoothstep(2.5, 9, dist)`、`sideFade = 1-smoothstep(130,250,|x|)`（矩形雾面侧边渐隐）；`pool` 照亮处颜色向 `uLightColor` 混并 `·(0.72+0.5·pool)`；alpha clamp 0.55。

## 5. 编排

### 5.1 时间轴与包络（`choreography.ts`）

八幕不等长：0–0.1333 / 0.1333–0.2333 / 0.2333–0.3333 / 0.3333–0.4667 / 0.4667–0.6 / 0.6–0.7333 / 0.7333–0.8667 / 0.8667–1。

| 函数 | 区间与形状 |
| :--- | :--- |
| `windEnvelope` | `0.04 + 0.96·pulse(0.05, 0.17, 0.78, 0.9)` |
| `frontEnvelope` | `-26 + 48·ramp(0.05, 0.2333)·(1-ramp(0.86, 0.995))`（风到达前沿） |
| `riftEnvelope` | `ramp(0.325, 0.45)·(1-ramp(0.7, 0.83))` |
| `warmEnvelope` | `ramp(0.285, 0.36)·(1-ramp(0.7, 0.84))` |
| `lightEnvelope` | `ramp(0.36, 0.44)·(1-ramp(0.7, 0.82))` |
| `glintEnvelope` | `ramp(0.4, 0.5)·(1-ramp(0.735, 0.8))·(0.72+0.4·pulse(0.57,0.63,0.71,0.77))` |
| `mistEnvelope` | `0.55 + 0.25·pulse(0.08, 0.16, 0.74, 0.88)` |
| `windPhase` | `p·TAU·3`（30s 三个整数周期） |

`LIGHT_PATH` 是非均匀关键点（首尾同键），`sampleSweep()` 用相邻键有限差分做三次 Hermite：远海 (0.4,-36) → 海岸 (1.9,-25) → 中景草甸 (1.1,-16) → 近景 (-0.7,1.5) → 转向远海 (2.2,-54) → 退场。`lightRadius = 7 + 8·pulse(0.45,0.55,0.76,0.86)`。

### 5.2 运镜（`cameraMove.ts`）

8 个**连续**镜头（无硬切），与八幕一一对应：`before-silence / wind-letter / low-sky / rift-opens / light-over-land / sea-answers / light-leaves / wind-remembers`；`low-sky` 抬 elevation 至 +1.5、target y +0.35（"天幕低垂"），`sea-answers` 把 target 偏到 `[0.55, 0.02, -0.9]` 并推 dolly 0.895→0.92，`wind-remembers` 全部回 0；呼吸 `{cycles:6, phase:0.25, dolly:0.004, orbit:0.18, elevation:0.12, roll:0.03}`。首尾键逐项相等。

### 5.3 场景级参数与配色

- 机位与拉远：预设 `coast/low/seaward` 均为 `contain`；`CLOUD_RIFT_SUBJECT_FRAME.maxDistanceScale = 2.6`（v1.4，横竖屏同值）——基准 24m 允许拉到 ~62m 看全岛。默认 1.28 不变（其他场景零影响）；再远会超过 `camera.far=400`（天幕球 r=330 + 机位 100m）被裁出灰盘，故封顶 2.6。
- 参数：`wind / light / mist / wave / bloom`（默认 1 / 1 / 0.55 / 1 / 0.22；bloom 走 `setBloom({strength})`）+ `look`（toggle，默认 `true` = `cinematic`）。
- 配色 4 套：`storm-front`（默认）、`after-rain`、`dusk-siege`、`snow-coming`；`applyPalette()` 先换基础配色再走 `applyLook()`，同步主体、天幕、海、光、雾、灯、背景 / 雾 / 调色。
- 灯光：`setLightingMood('abyssal-minimal')` + `HemisphereLight(hemiSky, hemiGround, 0.9·hemiScale)` + `DirectionalLight(fill, 0.35·fillScale)` + `SpotLight(sun, 0 → 2.4·lightScale·lightEnergy, angle 0.115)`，spot 位置随 `frame.lightOrigin`、目标随落点。
- 指针：`createWakeField({pivot:[0,6], shore:9})`，屏幕 → 地面射线步进 + 二分求交，`travel/0.018` 分段 `wake.comb()`；`groundAt` 在 `z < -23` 返回 null；悬停时 `wind += 0.08·boost`（900ms 真实时钟衰减），不改全局相位。
- Cue：跨 0.2333 → `petal`，跨 0.3333 → `chime`，跨 0.6 → `dew`。
- 雾 / 调色随帧：`setFog(haze, (0.0042 + mist·config.mist·0.0016)·fogScale)`、`vignette = look.grade.vignette + 0.05·(1-light)`。

### 5.4 氛围调色开关（`look.ts`）

「氛围感」与「视觉方向」分离：题材、主体、构图、运镜、时间轴因果、风 / 云 / 光 / 浪的运动属于**视觉方向层**，开关一概不动；影调分布、主色相集中度、光比、介质、后期属于**氛围层**，由 `look` 一次性切换。

| 项 | `natural`（关，"写实风光"） | `cinematic`（开，默认，"胶片调色"） |
| :--- | :--- | :--- |
| 后期 grade | vignette 0.22 / contrast 0.07 / lift 0.018 / saturation 1.0 / chromatic 0 / shadow `#141c24` / highlight `#e8e2d4` | vignette 0.45 / grain 0.04 / contrast 0.20 / lift 0.056 / saturation 1.28 / chromatic 0.0012 / shadow `#0c2a38` / highlight `#ffe3ae` |
| 泛光 / 曝光 | threshold 0.86 / strengthScale 1 / exposure 1.0 | threshold 0.58 / strengthScale 1.65 / exposure 0.98 |
| 色板变换 | 逐项恒等 | 冷色槽 `tintColor(sat 1.55, gain 0.68, shift [0.86,1,1.08])` 压暗偏青；暖色槽 `sat 1.30, gain 1.0, shift [1.06,0.96,0.84]` 提纯偏金 |
| 灯光 / 介质倍率 | 全 1 | hemi 0.5 / fill 0.3 / spot 1.3 / beam 1.2 / mist 0.85 / fog 1.9 —— 环境光压低，把云隙光柱与金色浪尖提成唯一亮部 |

- `tintColor()` 在**显示域**做「按 luma 饱和拉伸 → 乘亮度 → 通道偏移」再编码回 `#rrggbb`：`natural` 时 sat/gain=1、shift=[1,1,1] 逐项恒等；`cinematic` 时确实改变色板（如 sky.zenith `#2f3c49 → #18293b`、grassDry `#8c825e → #555938`、sky.warm `#f2c98a → #ffc46e`），不是近似恒等。
- `applyLook()` 是切换的唯一入口：`setParam('look', bool)` 与 `applyPalette(id)` 都调它，把 `transformPalette()` 结果写回所有图层、灯光、背景 / 雾 / 曝光 / 泛光 / 调色；`update()` 中的 spot / beam / mist / fog / vignette 均乘 `this.look` 的倍率，所以切换即时生效且不破坏后续帧求值。
- 量化对照（`D:/tmp/img-stats.mjs`，480 宽）：同一帧 p=0.02 由 natural 的 meanLuma 0.19 / darkPct 22.7 / meanSat 0.339 / edge 0.0527 → cinematic 的 0.061 / 88.5 / 0.870 / 0.0156；p=0.6833 由 0.229 / 20.0 / 0.293 → 0.109 / 72.1 / 0.722，主色相集中到蓝青（61%）+ 暖金（7%），与《淤泥与天光》白莲（0.076 / 80 / 0.833）、《夜色红玫瑰》（0.157 / 40.4 / 0.808）同属"深暗部 + 单主色 + 低细节密度"的一路。

### 5.5 配乐（`scores.ts`）

`SCENE_PLAYLISTS['cloud-rift']` 两首，8 段 energy 与八幕对齐（0.2 / 0.42 / 0.56 / 0.72 / 0.88 / 1.0 / 0.6 / 0.24）：

- 《潮前 · D 小调低弦》60 BPM，`min9 / maj7 / maj7 / min7`，`timbre 'strings'`，seed 20261223；
- 《一线光 · G 大调风琴》64 BPM，`maj7 / maj / min7 / maj7`，`timbre 'choir'`，seed 20261224。

## 6. 踩坑与修正

1. **地表整片发亮发灰**：`MeshStandardMaterial.envMapIntensity` 在 `envMap === null` 时被 `scene.environmentIntensity`（=1）覆盖（three 源码 `WebGLMaterials`）。显式传 `envMap: context.envMap`，再压 `envMapIntensity: 0.12`，同时把草 / 土 / 沙配色整体压暗一档。
2. **地平线被洗成白带**：天幕原来 `mix(col, uHaze, smoothstep(0.075, 0, ray.y))` 过强；改 `lowHaze = mix(uHorizon, uHaze, 0.38)`、`smoothstep(0.045, 0, ray.y)`，海面远景雾也改为 `mix(uHaze, uSkyReflect, 0.5)·farT·0.62`。
3. **海面只剩一条细线**：海平面从 0 降到 -0.9、海岸线从 -30 移到 -21、内陆基准抬到 1.08m + 沙丘走廊 + 中景沙脊，相机注视点从 y=1.6 抬到 2.6（地平线落在画面上部 ~1/3）。
4. **云隙像"飞碟"（同心环 + 压扁椭圆）**：三个原因叠加——(a) q 平面投影在仰角 16° 处纵横向导数比 3.8:1，`c.y` 系数过大把开口压成水平椭圆；(b) 用"内外一圈 rim band"画出同心环；(c) 暖光高斯比开口大，光晕从云缝里漏出来。修法：各向同性坐标 `cn = (c.x·0.95, c.y·0.26)` + 两层 `wmN2` 撕边；去掉 rim band，改成"云被剪影在亮背景前 + 低云按 `core` 染暖"；暖光只存在于 `open` 之内（`bg = open·(…)`），开口外用 `sky`，光晕消失。
5. **体积光像探照灯圆锥**：5 片 ribbon 原来共用光轴只改 roll → 叠成单个圆锥，边缘 `exp(-x²·2.2)` 在 x=1 仍有 0.11 残留成硬边，上端 `smoothstep(0, 0.12)` 让锥尖顶悬在天空里。修法：ribbon 横向错开成并行光柱；`edge = pow(1-x², 2.4)` 平滑归零；上端渐显拉到 0.18 并 `pow(fade, 1.2)`；加 `vNear` 贴镜头淡出（否则光带扫到镜头前会糊成大片棕色）。
6. **草甸在"光经过大地"整片过曝**：`vColor·uLightColor·pool·(0.45+1.35·tip)·1.85` 与逆光项 `·0.8` 相加后叶尖达到 ~1.3（display 域）直接顶到 0.985；且光池半径 15m 覆盖整个前景。修法：暖光系数 1.85→0.75、逆光 0.8→0.22、露珠 1.05→0.5；草甸光池半径取 `frame.lightRadius·0.5`（前景留暗，中景受光），海面取 `·1.2`。
7. **海面出现"绿带"（最难找的一个）**：排查顺序是"海面高光 → 草叶 → 地表 → 雾层"，逐层隐藏对照才定位到**低空雾**。原因是**加法混合 + ACES**：中性灰雾色 `uColor·0.62` 加到蓝海上，线性值 B 通道本来就高，经 ACES 逐通道压缩时 B 先饱和，输出被推向绿灰；低亮度暖色加法同样会偏绿（`#f2c98a` 在低强度叠蓝灰 ≈ 绿）。修法：(a) `coastMist` 改**普通透明混合**，只用雾色替换海面，色相稳定；(b) 浪尖高光改成**窄阈值近似二值** `smoothstep(0.40, 0.47, raw)` 且第三层高频噪声把浪脊打碎成点，彻底去掉中低亮度暖色过渡带。
8. **云层像一块均匀灰幕**：`skyCloud` 采样倍率太低（0.052/0.121/0.27）→ 提到 0.16/0.37/0.8；低云自身没有明暗 → 加 `lowMass` 大尺度 `mix(0.5, 1.16, …)`，低云基色比天顶更暗，云层层次才出来。
9. **云隙位置与光轴脱节**：`uRiftQ`（天幕）与 `RIFT_DIRECTION`（体积光起点）必须由同一组方位 / 仰角推导；改成仰角 15.5°、偏右 8° 后光柱斜射，同时 `uRiftQ = (0.502, -3.571)`。
10. **用户截图两处硬伤（v1.2 深度审查）**：① 草甸与海之间一块**浅灰白斜三角**（纯色无纹理的直线切边）；② 草甸右端一圈**黑色陡崖**。逐层隔离（`D:/tmp/cr-iso/`，临时 `window.__crAudit` 句柄隐藏单层，验证后已移除）定位：斜三角来自地形有限矩形边界 + 海面近边 z=-16 停在前方留下的空档；黑崖来自草线以下的裸露地形坡面在极低环境光下退化成黑。修法分四步：(a) 地形网格扩到 x∈[-84,84]/z∈[-62,44]，`coastMask` 下沉边缘移到视野外（|x| 60→78、z 30→40），海面近边延伸到 z=+50 覆盖水下地形；(b) 海面/雾面侧边 `sideFade` 渐隐到雾色，消除斜角矩形硬边；(c) 沙滩带 d<0.8m→d<6m、湿沙色 `#2f2e29→#4a4a43`、`chWet` 压暗 0.34→0.22、草根阈值 0.12→0.03；(d) 地表 `emissivemap_fragment` 给潮线上 0.9m 补 `vec3(0.038,0.037,0.033)` 自发光，暗调里沙滩仍可读。
11. **云底等距竖条纹**：`q = ray.xz/max(ray.y, 0.055)` 在低仰角被钳住，q 沿竖向冻结、噪声被拉成等间距竖条（`preset-sea.jpg` 最明显）。钳制下限抬到 0.10（云隙在 ray.y≈0.267 不受影响），云淡出区间 `smoothstep(0.012,0.085)` → `smoothstep(0.02,0.14)`，让拉伸噪声在显形前溶进雾带；修复后 `fix_presetSea.jpg` 竖纹消失。
12. **用户反馈「背面是死的、像孤岛、旋转到后面明显不合理」（v1.4 360° 审查）**：用 `D:/tmp/cr-orbit-exact.mjs`（每步精确 45°）拍 8 方位总览，确认旧版只有正面 ±x≤42 / z≤13.6 有草，其余三面是 `coastMask` 矩形下沉的裸坡 + 硬切边。修法：(a) `coastDist()` 用四条噪声岸线 + `smin` 圆角做四向统一岛形，正面 `shoreZ` 保持不动；(b) `coastHeight()` 去掉 coastMask/submerge，四向由 `d` 驱动(height 与岸线同一函数)；(c) `paintTerrain()` 的 `d` 从 `z-shoreZ(x)` 改成 `coastDist()`，沙滩/湿沙带四向都有；(d) 新增 E 背面草甸 76k + F 侧翼环草 26k，把草线闭合成整岛；(e) 拉远审查发现海面近边 z=+50 与天幕球下半球灰盘 → 海面扩到 780×780 中心原点，`maxDistanceScale=2.6` 封顶（更远会超 far=400 被裁）。前后对比：`D:/tmp/cr-360/exact1/`（改前，背面裸坡）→ `exact2/` → `final360/`（改后，8 方位连续草甸）；用户机位 `D:/tmp/cr-360/ua/userA.jpg` / `userB.jpg`，俯瞰 `D:/tmp/cr-360/zoom/safe_front.jpg` / `safe_back.jpg`。
13. **水线亮楔（v1.3）**：海面旧 `shoreLine` 用 `wmN2`（fract hash）而地形 `shoreZ` 用 `noise2`（imul hash），两条岸线不一致 → 水色带与真实交线错位，斜角出现亮楔；且 `coastMask` 外缘下沉区岸线偏离 shoreZ。逐层隔离（隐藏 sea/terrain）定位后改为地形高度查找表驱动 `shoreDist`，亮楔消失。试过浅水透明 alpha 透出湿沙，但斜掠角露出天幕灰盘与亮缝，回退为不透明 + 噪声打碎的窄水线带。

## 7. 验收记录

| 项目 | 结果 |
| :--- | :--- |
| `npm run typecheck` | 通过 |
| `npm run build` | 通过（`cloud-rift` chunk 47.30 kB / gzip 18.20 kB） |
| 闭环 `D:/tmp/cr-loopdiff-look.mjs`（键盘 Home / End 精确 0 / 1，带中点 sanity 校验） | `cinematic` 与 `natural` 两种状态均 `p0_vs_p1` / `p0999_vs_p1` / `p0_vs_p0` mean 0 / max 0 / changedPct 0；中点对照 mean 21.5 / 24.5 确认进度条确实移动 |
| 同帧截图对照 | `D:/tmp/cr-shots2` → `cr-shots15` 共 14 轮（v1.0 调参）；`cr-look2 / cr-look3 / cr-look4` 共 3 轮（look 调参，锚点 0.02 / 0.1333 / 0.2333 / 0.3333 / 0.45 / 0.55 / 0.6 / 0.6833 / 0.7333 / 0.8667） |
| 氛围量化 | `D:/tmp/img-stats.mjs`：natural 帧与调色前基线同帧一致（0.02 meanLuma 0.19 / darkPct 22.7 / sat 0.339 vs 0.19 / 22.6 / 0.339）；cinematic 帧暗部 52–89%、meanSat 0.65–0.88、主色相集中蓝青 + 暖金 |
| 开关与配色联动 | `cr-look.mjs` 两种状态四帧对照；`D:/tmp/cr-palettes/` 三套非默认配色（雨后初晴 / 暮色压境 / 薄雪将至）在 cinematic 下、暮色压境在 natural 下均已截图检查 |
| 竖屏 810×1440 | 云隙、光柱、海带、前景草四层同框，地平线约 62% 高度，无裁切（`D:/tmp/cr-look4-portrait/`） |
| 封面 | `public/assets/images/effect_cloud_rift_cover.jpg`（p=0.6833，1440×1080，无 HUD，新默认 cinematic） |
| 降级路径 | `isSoftwareGl` → 草叶 detail 0.4、光带 3 条、无后期（软件 GL 冒烟截图 `D:/tmp/cr-swgl.jpg` + look 切换正常）；`reducedMotion` → 风 ×0.55（look 开关冒烟通过） |
| 真实感审查（v1.2） | 用户截图两处硬伤已修：`D:/tmp/cr-orbit/orbit_final_user.jpg`（原问题机位）斜三角 / 黑崖 / 云底竖纹均消失；`D:/tmp/cr-iso/fix6_noSky.jpg` 沙滩可见、草→沙→海过渡自然；三预设机位 + 默认机位 `D:/tmp/cr-final/` 复核无穿帮；逐层隔离定位过程见 §6 第 10 条 |
| 海边闪烁 / 水线（v1.3） | 固定机位近邻两帧沙滩区无密集暗点（`D:/tmp/cr-iso/flick_a_sand.png` / `flick_b_sand.png`）；高度查找表水线无亮楔；亮楔隔离与浅水透明回退见 §6 第 13 条 |
| 360° 孤岛（v1.4） | `D:/tmp/cr-360/final360-sheet.png` 8 个精确 45° 方位全部连续草甸 + 自然沙滩入海、无裸坡 / 硬边；用户斜角机位 `D:/tmp/cr-360/ua/userA.jpg` / `userB.jpg` 通过；拉远 `D:/tmp/cr-360/zoom/safe_front.jpg` / `safe_back.jpg` 全岛可读、无灰盘 / 矩形边；改前对比 `exact1-sheet.png`，逐层定位见 §6 第 12 条 |

### 已知不足（后续可打磨）

- 云隙开口仍是"云被剪掉"的柔性轮廓，缺少体积云的内部层次与边缘翻卷；`storm-meadow` 的 7 层域扭曲积分（`docs/plan/README.md` P1 待办）接上后应替换。
- 海面高光在小光池（p≈0.45，半径 7m）时较稀疏，只有零星闪点；可加一层极窄的镜面"金线"随波峰移动。
- 草甸前景与中景的交界处仍能看出土壤底色（受光时偏褐），可再加密 B 层靠近 z≈4–6 的过渡带。
- 软件 GL 跳过后期管线（`PostProcessingPipeline` 在软件 GL 直出），因此 cinematic 的 grade / bloom 在降级路径不生效，仅色板与灯光倍率生效；opening p=0.02 在 cinematic 下 darkPct 88.5%，比《淤泥与天光》白莲（80%）更暗，如需更强开场可读性可微抬 `lift`。
