# 41 · 云隙 `cloud-rift`：风暴海岸草甸与云隙体积光

> 30s / 60fps / 1800 帧 / 八幕不等长 / 首尾无缝闭环 · 创作母本 `docs/creative/cloud-rift.md` v1.0 · 实现记录 v1.0（2026-12-22）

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
| 场景 | `src/scenes/cloud-rift/config.ts` | 4 套配色、5 个参数、3 个机位、取景框、默认配置 |
| 场景 | `src/scenes/cloud-rift/choreography.ts` | 7 条包络 + 光落点扫掠路径 `LIGHT_PATH` + `evaluateCloudRift()` |
| 场景 | `src/scenes/cloud-rift/cameraMove.ts` | 8 个连续镜头（无硬切）+ 呼吸 |
| 场景 | `src/scenes/cloud-rift/index.ts` | `CloudRiftEffect`：编排、灯光、指针尾迹、cue、参数 / 配色 |
| 平台 | `scenesRegistry.ts` / `sceneDetails.ts` / `scores.ts` | 注册条目、详情提示词 v1.0、两首配乐 |
| 交付 | `public/assets/images/effect_cloud_rift_cover.jpg` | p=0.6833 真实渲染封面（1440×1080 JPEG q88） |

## 3. 主体：海岸草甸（`physical subject` + 草叶场层）

### 3.1 地形

- `shoreZ(x)`：海岸线世界 z ≈ **-21**（±3.6 的噪声摆动）；`COAST_SEA_LEVEL = -0.9`。
- `coastHeight(x, z)`：`d = z - shoreZ(x)`。`d < 0` 时向海下降（-0.9 → -3.5 的浅海底）；`d ≥ 0` 时 `rise = smoothstep(0, 20, d)` 抬到内陆基准 1.08m，叠**沙丘走廊** `dune`（两侧 `flank = smoothstep(2.5, 10, |x| + 3.5·noise)` 起沙丘，中间留出通向海面的草甸走廊）、**中景沙脊** `ridge`（z ∈ [-21, -15]）与细节噪声。
- 地形网格：x ∈ [-46, 46]、z ∈ [-42, 20]、步长 0.6；`uv` 存世界 xz 供地表细节采样。
- 地表：`MeshStandardMaterial({vertexColors, roughness 0.93, envMapIntensity 0.12})`；顶点色 `paintTerrain()` 按离岸距离 / 高度 / 噪声混 `soil / moss / sand / wetSand` 后 `pow(·, 2.2)`；`onBeforeCompile` 注入 `COAST_SOIL_PATTERN`（低频斑块 + 细颗粒 + 卵石 + 近岸湿润压暗 0.34）。

### 3.2 草叶（四层约 11 万片）

| 层 | 数量 | 范围 | 说明 |
| :--- | :--- | :--- | :--- |
| A 前景 | 12,000 × detail | x∈[-11,11]，z∈[3.8,13.6] | 镜头脚下 `x²+(z-14)²<1.6` 留空；部分带露珠（dew 0.2） |
| B 中景 | 46,000 × detail | x∈[-26,26]，z∈[-11,5.5] | 草浪主舞台 |
| C 远景 | 34,000 × detail | x∈[-40,40]，z∈[-20,-8] | 岸边一带 |
| D 沙丘外缘 | 18,000 × detail | x=±[6,42]，z∈[-20,9] | 沙丘侧翼 |

- 每片 7 顶点 5 三角；`push()` 跳过 `y < seaLevel + 0.12` 的根（不入水）；`tone ∈ [0.74,1.14]`、`dry = rand²·0.85`。
- 顶点着色：静止中心线向叶面朝向倾斜 + 弯弧，叶尖收窄；风前沿 `arrival = clamp((uFrontZ - aRoot.z)/8, 0, 1)`，`localWind = uWind·arrival`；`wmGrassBend(aRoot.xz, uPhase - (aRoot.z+30)·0.055, localWind, drive)`；wake 投影到风向 / 侧向叠加后 `curveXZ *= 1 - wakeFlat·0.92`；沿弧长积分（`curvature = |curve|·2.1`，`angle = min(curvature·arc, 1.46)` 之后直行）。
- 片元着色：`col = vColor·uAmbient`（冷天光）；暖光池 `pool = exp(-d²/r²)·energy`，`col += vColor·uLightColor·pool·(0.35+1.1·tip)·0.75`；逆光薄边 `+= uLightColor·pow(vT,2.6)·pool·(0.5+0.5·(1-|vU|))·0.22`；露珠 `+= vec3(0.6,0.72,0.82)·dew·(0.05+0.5·pool)`；最后 `wmAerialDisplay` → `wmDisplay`。
- `reducedMotion` 时 `wind × 0.55`；`detail` 由 `isSoftwareGl` 降到 0.4。

## 4. 场层

### 4.1 风暴天幕（`stormSky`）

- `SphereGeometry(330, 64, 40)` BackSide、`depthTest:false`、`renderOrder -20`；全部颜色 `displayColor()` 写入，片元末尾 `wmDisplay()`。
- 三层云共用 `skyCloud(p, t)`：`texture2D(uNoiseMap, p·0.16).r·0.52 + (p·0.37).g·0.30 + (p·0.8).b·0.18`，各带圆周漂移；`q = ray.xz / max(ray.y, 0.055)` 是 y=1 云平面投影。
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

- `PlaneGeometry(700, 336)` 绕 X 转 -90°，中心 z=-184（覆盖 z ∈ [-352, -16]），y = 海平面 -0.9，`renderOrder -2`。
- 波浪：4 条斜向正弦（幅 0.4 / 0.28 / 0.17 / 0.1，相位 `ph, 2ph+1.3, 3ph+2.4, 4ph+0.7`）+ 两层噪声细纹求法线；`fres = (1-ndv)^4`；`farT = smoothstep(190, 340, dist)` 混向 `mix(haze, skyReflect, 0.5)·0.62`。
- 浪尖高光：`raw = (spec·1.9 + ndh^24·0.05 + ndh^9·0.03) · breakUp · pool · lightEnergy`，`breakUp = smoothstep(0.5, 0.78, 三层噪声)`（第三层高频把连续镜面亮带打碎成点），`glint = smoothstep(0.40, 0.47, raw)·(1-farT·0.6)`，`col += uGlint·glint·0.95`。
- 光池半径用 `frame.lightRadius·1.2`（比草甸宽）。

### 4.4 低空雾（`coastMist`）

- 水平 `PlaneGeometry(520, 320)`，y = 海平面 + 0.45，`renderOrder 3`，**普通透明混合**（见 §6 绿带）。
- `sea = smoothstep(-22,-38,z)·(1-smoothstep(90,190,-z))·0.62`、`land = smoothstep(-22,-13,z)·0.4`、`nearFade = smoothstep(2.5, 9, dist)`；`pool` 照亮处颜色向 `uLightColor` 混并 `·(0.72+0.5·pool)`；alpha clamp 0.55。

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

- 参数：`wind / light / mist / wave / bloom`（默认 1 / 1 / 0.55 / 1 / 0.22；bloom 走 `setBloom({strength})`）。
- 配色 4 套：`storm-front`（默认）、`after-rain`、`dusk-siege`、`snow-coming`；`applyPalette()` 同步主体、天幕、海、光、雾、灯、背景 / 雾 / 调色。
- 灯光：`setLightingMood('abyssal-minimal')` + `HemisphereLight(hemiSky, hemiGround, 0.9)` + `DirectionalLight(fill, 0.35)` + `SpotLight(sun, 0 → 2.4·lightEnergy, angle 0.115)`，spot 位置随 `frame.lightOrigin`、目标随落点。
- 指针：`createWakeField({pivot:[0,6], shore:9})`，屏幕 → 地面射线步进 + 二分求交，`travel/0.018` 分段 `wake.comb()`；`groundAt` 在 `z < -23` 返回 null；悬停时 `wind += 0.08·boost`（900ms 真实时钟衰减），不改全局相位。
- Cue：跨 0.2333 → `petal`，跨 0.3333 → `chime`，跨 0.6 → `dew`。
- 雾 / 调色随帧：`setFog(haze, 0.0042 + mist·config.mist·0.0016)`、`vignette = 0.22 + 0.05·(1-light)`。

### 5.4 配乐（`scores.ts`）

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

## 7. 验收记录

| 项目 | 结果 |
| :--- | :--- |
| `npm run typecheck` | 通过 |
| `npm run build` | 通过（`cloud-rift` chunk 42.57 kB / gzip 16.35 kB） |
| 闭环 `D:/tmp/cr-loopdiff.mjs`（键盘 Home / End 精确 0 / 1） | `p0_vs_p1` mean 0 / max 0 / changedPct 0；`p0_vs_p0` 同样为 0（已存首帧确认渲染正常） |
| 同帧截图对照 | `D:/tmp/cr-shots2` → `cr-shots15` 共 14 轮，锚点 0.02 / 0.2333 / 0.3333 / 0.45 / 0.55 / 0.6 / 0.6833 / 0.7333 / 0.9 |
| 竖屏 810×1440 | 云隙、光柱、海带、前景草四层同框，地平线约 62% 高度，无裁切 |
| 封面 | `public/assets/images/effect_cloud_rift_cover.jpg`（p=0.6833，1440×1080，无 HUD） |
| 降级路径 | `isSoftwareGl` → 草叶 detail 0.4、光带 3 条；`reducedMotion` → 风 ×0.55（代码路径，未单独截图） |

### 已知不足（后续可打磨）

- 云隙开口仍是"云被剪掉"的柔性轮廓，缺少体积云的内部层次与边缘翻卷；`storm-meadow` 的 7 层域扭曲积分（`docs/plan/README.md` P1 待办）接上后应替换。
- 海面高光在小光池（p≈0.45，半径 7m）时较稀疏，只有零星闪点；可加一层极窄的镜面"金线"随波峰移动。
- 草甸前景与中景的交界处仍能看出土壤底色（受光时偏褐），可再加密 B 层靠近 z≈4–6 的过渡带。
- 4 套配色只做了色槽切换，`after-rain` / `dusk-siege` / `snow-coming` 未逐一截图验收。
