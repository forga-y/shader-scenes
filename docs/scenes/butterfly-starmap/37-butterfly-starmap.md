# 37 · 霜蝶 · 翅上的星图（butterfly-starmap）实现记录

> 对应创作母本：`docs/creative/butterfly-starmap.md` v2.0
> 场景 id：`butterfly-starmap` · 30s / 60fps / 1800 帧 · 首尾无缝闭环
> 说明：§3–§6 保留 v1.0 初版实现记录（其中 1 主干 + 6 侧支、6 分镜、中心 y=2.6 等已被 §7–§8 取代），现行契约以 §7–§8 与母本 v2.0 为准。

## 1. 这一件作品在做什么

把「火树银花」式的奇观反过来：不做会喷烟花的树，也不做会发光的蝴蝶。这里是一只在寒夜里结霜的蝶，把翅上的霜交给一盏将熄的灯；暖沿翅脉把霜化成星，星按翅脉拓扑排成星图；蝶循图飞回，星收进翅脉，霜重新盖上，只留一条旧暖线。

观众复述句：**「它把翅膀上的霜变成星路，跟着星路回家，霜又回到翅上。」**

## 2. 分层归属

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 物理主体 | `src/subjects/fauna/frostButterfly/geometry.ts` | 四翅参数化曲面、分叉翅脉、翅脉采样；左右由 `side` 镜像，不用负缩放 |
| 物理主体 | `src/subjects/fauna/frostButterfly/index.ts` | 霜蝶：半透杯曲翅膜、脉上霜晶、旧暖线、胸腹、六足、触角、振翅与位姿 |
| 物理主体 | `src/subjects/fauna/frostButterfly/lamp.ts` | 将熄的灯与细枯枝；灯芯是唯一暖点，枝不做展台 |
| 场效果 | `src/effects/particles/starMap.ts` | 同一批 320 颗星点的霜晶 / 星图 / 回脉三形态，附极淡脉络连线 |
| 可复用效果 | `src/effects/atmosphere/gradientDome.ts` / `layeredStars.ts` / `softGlow.ts` | 墨蓝渐变天幕、三层星、灯芯与星核柔光 |
| 场景编排 | `src/scenes/butterfly-starmap/` | 八幕时间轴、叙事包络、6 分镜运镜、3 机位、6 参数、4 配色、cue 与指针互动 |

依赖方向保持单向：`subjects` 不 import `effects` / `scenes`；`effects` 不认识蝴蝶，星点来源由场景每帧从主体采样后传入。

## 3. 关键实现决定

### 3.1 翅脉是地图的源头

`wingVeins()` 为每片翅生成 1 条主干 + 6 条侧支。`frostButterfly.sampleVeinWorld(320)` 把当前翅脉采样成世界坐标，`starMap.update({ sources })` 每帧写入星点位置属性。因此星图不是另一张画出来的图，而是翅纹被放大后的读数；机位、振翅、飞行位置改变时，星点起点仍贴着翅脉。

### 3.2 三形态是同一批粒子

星点只有一组 320 个顶点：

- `form = 0` 时贴在翅脉上，读作霜晶；
- `form → 1` 时在顶点着色器里 `mix(source, slot, form)`，排成四翅展开的星图；
- `return → 1` 时按 `aReturnOrder` 倒序回到翅脉，远的先走、近的最后回到翅心。

数量恒定，没有替换、闪烁或凭空消失。星图槽位按「左/右前翅主干 + 侧支、左/右后翅主干 + 侧支」八条脉展开，整体倾斜 18°；内快外慢自转由 `uSpin / sqrt(r)` 给出。

### 3.3 暖是路径，不是灯带

`warmFlow(p)` 是沿脉推进的归一化距离。霜晶点有 `aFlow`，片元/顶点两侧共同用 `smoothstep(uWarm ± 0.09, aFlow)` 决定融解；翅膜只在融过的区域留极淡暖影。旧暖线是右前翅的一条独立细管，首尾都在，回收瞬间亮一档后收敛。

### 3.4 灯与枝的语义

灯芯半径 0.018，不做火焰贴片；灯晕由可复用 `softGlow` 提供，半径压到 0.46（脚本要求 ≤0.3 的暖核，外晕只是空气）。枝是一段有轻微起伏的细枯管，蝶足落在枝上；它没有底座、没有展台、没有倒影。

### 3.5 解析闭环

所有包络用 `sampleCurve()` 的分段 smoothstep，p=0 与 p=1 取值相同且端点导数为零；振翅用整数倍频 `sin(p·TAU·9)`，首尾都为零；运镜镜 1 起幅与镜 6 终点通道一致。指针反馈走真实时钟衰减，不改变解析时间轴。

## 4. 踩坑与修正

1. **第一版星图是三角扇网**：八条槽位用了同一套扇形角度，连线交叉成蜘蛛网，读不出翅脉。改为四翅八脉的独立方向（左上 / 右上 / 左下 / 右下），每脉从中心向外发散，连线只连同一脉的相邻点。
2. **星核柔光是一团白雾**：`softGlow` 尺度 1.25、能量 1.0 把星图中心洗白。压到 0.6 尺度、能量 `form·(0.22+0.42·echo)`，同时提高核心衰减到 6.2，星点才重新可读。
3. **灯晕过大**：0.9 尺度的橙光像一盏路灯，不像将熄的灯芯。压到 0.46、衰减 5.4、能量 ×0.62。
4. **主体太小、画面太空**：默认机位从 [0,1.95,7.2] 收到 [0,1.78,5.2]，主体框同步收窄；四翅与星图仍完整同框。
5. **霜蝶像四片叶子**：加长前翅、强化前缘偏置、合翅时把 fold 从 1.02 提到 1.34，并让胸腹有弱自发光；翅脉线 opacity 从 0.5 降到 0.16–0.36，避免叶脉贴纸感。
6. **配乐段落必须独立**：`BUTTERFLY_SECTIONS` 按八幕 0.125 分界给能量；两首曲目音色分别为 `harp` / `musicbox`，不复用上一场景的音色对。

## 5. 验收记录

- `npm run typecheck`：通过。
- `npm run build`：通过（仅有既存大 chunk 警告）。
- 母本校验：`check_script.py` → `OK (60 frame rows, 9 anchors, 12 acceptance items)`。
- 闭环像素比对（暂停帧，隐藏 HUD，p=0 vs p=1）：`{"mae":0,"changedPct":0,"maxPix":1}`。
- 指针互动（暂停在高潮帧）：`before vs after` MAE 0.1067 / changedPct 0.458，松开后回到原帧。
- 真实渲染封面：`public/assets/images/effect_butterfly_starmap_cover.jpg`，取点 0.5625（F1013），1440×1080 / JPEG q90。
- QA 帧：`D:/tmp/butterfly-shots-final/`（0 / 0.25 / 0.5625 / 0.8125）。

## 6. 仍未做（留给后续迭代）

- 翅形仍是程序化薄蜡面，近景还没有真实鳞粉微观结构；若要做「霜翅微距」特写级镜头，需要补鳞粉法线与更细的翅缘缺口。
- 星图连线目前是极淡辅助线（opacity 0.05），只负责把点连成图；若未来要求更明确的「路」，应做成低亮脉络效果层而不是加粗线条。

## 7. 生物结构重建（v2.0，与化蛹成蝶同一真实鳞翅目标准）

v1.0 的霜蝶四翅是「极坐标椭圆 + 正弦叶脉网格」，蝶身是「胸球 + 腹胶囊 + 头球 + 细管微珠触角」，读作「四片叶子 + 小玩具」。按 `skills/threejs-procedural-art/references/object-anatomy.md`（部件层级、比例优于面数、平片不是完整结构）与化蛹成蝶 v1.5 的真实形态机制，整体重构主体与星图拓扑；**叙事契约全部保留**（`FrostButterflyState / sampleVeinWorld` 接口、霜晶 / 暖沿脉推进、旧暖线、320 星点三形态、30s 闭环、分层单向）。

### 7.1 翅形与脉序（`src/subjects/fauna/frostButterfly/geometry.ts`）
- **真实轮廓**：用极坐标关键帧 `OUTLINE[fore|hind]`（v=0 后缘 → 1 前缘，给出 angle / radius / cup）+ Catmull-Rom 插值替代原椭圆 envelope。前翅前缘拱起、顶角圆钝、外缘略内凹、臀角明显；后翅更短更圆、外缘带轻微波浪（scalloped）。保留 `wingPoint(side,kind,u,v)` 签名与杯曲薄蜡语义，霜晶 / 星图 / 旧暖线 / 翅膜着色共用同一坐标。
- **真实脉序**：`VEIN_PATHS` 按修改版 Comstock-Needham 系统给出前翅 8 脉 / 后翅 7 脉（前缘加厚脉 C、Sc+R、盘室放射分支 R / M / Cu / 臀脉），替代原「1 主干 + 6 对称侧支」的叶脉。`main` 为贯通主干（旧暖线沿它走）。
- **脉序单一真源**：`buildVeinGLSL(kind)` 由 `VEIN_PATHS` 生成 (u,v) 空间的真实脉距 GLSL，注入 `MEMBRANE_FRAGMENT`，让翅膜的脉处厚度 / 霜附着 / 暖融解严格沿真实脉；`buildVeinStarSlots()` 同样由 `VEIN_PATHS` 采样四翅脉序放大成星图槽位。

### 7.2 蝶身解剖（`frostButterfly/index.ts`）
`buildBodyGeometry()` 用 `tagPart()` 写 `aPart` + `mergeGeometries` 一次绘制，含绒毛中胸、头、10 节渐细腹、两侧大复眼、弯曲棒状触角（末端膨大）、三对分节足、tegula 翅基关节与虹吸口器；`BODY_VERT/FRAG` 冷调着色（固定冷月顶光 + 边缘光 + 收敛复眼柔光 + 近灯暖反光），不依赖场景灯，暗夜下可读。原触角微摆移除（已并入蝶身几何，闭环更干净）。

### 7.3 翅膜与霜晶
- `MEMBRANE_FRAGMENT`：真实脉距场替代正弦叶脉，加前缘加厚（costa）、鳞粉瓦状微纹与脉处厚度，薄蜡半透与暖融淡影保留。
- 霜晶：改为按真实脉路径进度采样（原实现以 u 兼作路径参数与径向 u，分支霜晶会跑到翅根），`aFlow` 取该点离翅根的 u，暖沿脉推进语义不变；`FROST_FRAGMENT` 加微弱六角棱，近景不止是圆点。

### 7.4 星图拓扑对齐（`starMap.ts` + `src/scenes/butterfly-starmap/index.ts`）
- `starMap.ts` 新增 `StarMapSlot` 契约与 `options.slots`，连线改为按实际 `branchIndex` 分组（不再硬编码 8 条）；保留 `buildTargets()` 作为无槽位时的回退，效果层不反向依赖主体。
- 场景用 `buildVeinStarSlots(320, starCenter, 1.32, 18, seed)` 把四翅真实脉序放大成星图槽位，坐实「星图 = 翅纹被放大」；星图中心 `[0,3.02,0]`、半径 `1.32`（原 `[0,2.6,0]` / `1.5`；§8 进一步分离四根），让「空翅、星满」上下对照分明、不压在蝴蝶翅上。

### 7.5 验证与踩坑
- `npm run typecheck` / `npm run build` 通过；闭环 p=0 vs p=0.9999 `mean 0.249 / changed 0.16%`。
- **坑**：`BODY_FRAG` 误用 `position`（片元不可见）报 `'position' : undeclared identifier`，加 `varying float vY` 传局部 y 修好。
- 封面（0.5625）重取并同步 `public/` 与 `dist/`；形态学来源沿用化蛹成蝶 v1.5（Britannica Lepidoptera Form-and-function、SpringerPlus 2016 eyespot focus）与 `object-anatomy.md`，只借结构关系不照抄几何纹理。

## 8. 脚本对齐与氛围重构（v2.0 母本 / look「月海琥珀」）

用户要求「把场景脚本都调整一下，调整合理，让其更加具有氛围感」。做法分两层推进，避免滤镜式调色掩盖结构与叙事缺陷：

1. **视觉方向层先行**（与 look 无关的结构、叙事、运镜修正），完成后抓定稿视觉基线；
2. **氛围层只走 `applyLook()`**（42 号规范），`natural` 逐项恒等于视觉基线、新增介质能量全为 0。

### 8.1 视觉方向与叙事修正

- **开场蝶姿**：由正对镜头的「两片竖直薄刃」改为 3/4 侧立合翅——`POSE_KEYS` p=0 与 p=1 为 `position:[0,0.95,0], yaw:-0.58, pitch:0.04, roll:-0.02, wingOpen:0.08`，合拢四翅呈清晰侧立面，复眼、棒端触角、翅脉、霜晶、枯枝同时可读。栖枝管半径 `0.018 → 0.024`。
- **星生时序前移**（原第 3 幕「第一颗星离翅」名不副实）：
  - `STAR_FORM_KEYS`：`[0,0],[0.25,0.045],[0.3125,0.32],[0.375,0.56],[0.4375,0.92],[0.5,1],[0.625,1],[0.75,0.52],[0.8125,0],[1,0]`——p=0.25（7.5s）先导星即开始离翅，p=0.3125 翅上方已肉眼可见一小片星云。
  - `FROST_KEYS` 同步提前退霜（0.25→0.68、0.3125→0.3），`POSE_KEYS` 在 p=0.375 升到 `y≈1.38` 让星与空翅同框。
- **回收不插灯焰**：原 p=0.8125 蝶位 `[0.48,1.03,0.08]` 距灯芯 0.975 过近，下垂腹部穿过灯芯与灯杯。改为 `[0.48,1.24,0.06]` **悬停于灯焰上方一寸**交换余温。
- **灯熄时点按曲线写准**：`LAMP_KEYS` 在 p=0.8125 仍有 0.24，至 **p=0.875（26.25s）** 才归零；母本与注册表统一改为「星全归后余温再熄」，不再写「第 7 幕开始即灯熄」。
- **8 分镜硬切 + `zoom` 光学推近**：`cameraMove.ts` 改为 8 个 `shots`，区间严格对齐八幕（`0–0.125` … `0.875–1.0`）。因 `CameraController` 的 `containMinDistance` 把 dolly 下限钳在约 0.77（fitDistance≈4.0），特写推近主要靠 `zoom`（0.44–1.04，乘 `baseFov` 42° 并钳在 [18,78]）。镜 3 `frost-thaw` 用 `zoom 0.46→0.48` 做翅脉微距，镜 5 高潮 `dolly 1.06 / zoom 1.04` 定场让空翅与星图上下同框，镜 8 末键与镜 1 首键完全一致。跨硬切行：F0226、F0676、F1126、F1576。
- **闭环真实时钟清理**：
  - 星闪 `layeredStars` 原吃真实 `elapsed`，改传 `starTwinkleTime = (2πp·7)/1.4`（7 整周期）。
  - 柔光噪声改传 `glowTime = Math.sin(2πp) * 6`。
  - `frostDust` 内部 `t = uProgress*180` 含非整数倍频，不是 p 的周期函数；传 `dustProgress = 0.5 - 0.5*cos(2πp)` 使其在 p=0 与 p=1 均落 `t=0` 且端点导数为 0。

### 8.2 星图四根分离拓扑与盘面自转（`geometry.ts` + `effects/particles/starMap.ts`）

1. **问题**：30 条真实脉在 `wingPoint` 中起点都是翅根 `(0,0)`，缩放后全部槽位汇于一个奇点，前后扇区重叠 → 星图像松针放射；连线是静态 `LineBasicMaterial` 绕 y 转 `-0.6*spin`，星点却在 `rel.xz` 水平自转 → 线星错位。
2. **`mapVeinToStar(branch, u, v, radius, center, tilt, jx, jy, jz)`**（星点与连线唯一真源）：
   - `sampleVeinUv` 对 `VEIN_PATHS` 做 Catmull-Rom 平滑（`t=(i+0.15+0.7*rnd())/n` 分层采样）；
   - 缩放 `scale=(radius/0.62)*0.88`，再加四根解剖偏移：前翅根 `(side*0.106R, +0.076R)`、后翅根 `(side*0.098R, -0.091R)`；z 压扁 0.6 后绕 X 倾 `tilt` 并加 `center`。星图中心 `[0,3.02,0]`、标称半径 `1.32`、倾 18°，世界 y 约 2.2–3.9，四片翅在盘面上清楚分离成四叶蝶形。
   - `buildVeinStarSegments(center, radius, tiltDeg)` 生成 30 条各 22 点的平滑折线；`core` 槽位只在主脉前 20% / 支脉前 13%。
3. **连线改 `ShaderMaterial` 共用主 uniforms**：`StarMapOptions.segments` 接收外部折线；新增 `LINE_VERTEX` 与星点 `VERTEX` 使用**逐字相同的 `starSlot()`**——先逆绕 X 倾角回盘面局部 XY，在局部 XY 旋转 `ang = uSpin / sqrt(max(0.85, r))`，再绕 X 倾回世界。连线透明度在顶点算 `smoothstep(0.18,0.96,uForm) * (1 - smoothstep(0,0.72,uReturn)) * uDensity * uLineOpacity`。几何位置直接写世界坐标，`lines` 不再设 position/rotation（`points` 在原点）。
4. **温和进动**：`SPIN_KEYS` 峰值从 1.05 rad（在 1/√r 下把内圈拧成漩涡）降到 **0.24 rad**（0.24 rad 峰值、0.8125 归零），读作星盘呼吸而非陀螺。
5. **外圈先归的真实语义**：着色器 `ret = smoothstep(aReturnOrder, aReturnOrder+0.18, uReturn)` 中 `order` 小者先完成归位，故槽位改为 `returnOrder = clamp((1 - min(1, r/(radius*1.08))) * 0.82, 0, 0.82)`（外圈 order 小先归、内圈后归，p=0.8125 全归）。
6. **暖星心**：新增 `starCoreGlow`（`softGlow` 尺度 0.4 / cinematic 0.3、`coreFalloff 7.8`、`radialEdge: true`），只点在星图中心作琥珀焦点，不铺大饼。

### 8.3 `look.ts` 氛围胶片（42 号规范 opt-in）

- **开关与入口**：`BUTTERFLY_PARAMS` 首位 `{ type:'toggle', key:'look', label:'氛围调色', defaultValue:true }`（现 1 开关 + 6 滑杆）。`applyLook()` 是唯一写入入口，`init()` 末尾、`setParam('look')`、`applyPalette()` 均调它；`bloomStrength` 滑杆写 `value * look.bloom.strengthScale`。
- **`natural`（look=false）**：全部色板 `IDENTITY_TINT`（`tintDisplayColor(hex,1,1,[1,1,1])` 精确往返）、`bloom {0.88,0.5,1}`、`exposure 1.02`、`grade {vignette:0.34, grain:0.035, contrast:0.16, lift:0.025, saturation:0.98, chromatic:0.001, shadowTint:'#24344a', highlightTint:'#f6ecd8'}`；`skyBottomGain 1`、`domeGlowScale 1`、`oldLineScale/lampSubjectScale/lampGlowScale/starGlowScale/starEnergyScale 1`、`lineOpacity 0.065`、`fogDensity 0.011`；所有新增介质倍率（`moonHazeScale/shaftEnergy/mistEnergy/dustEnergy/lampLight/lampHaloScale`）全为 **0**。
- **`cinematic`（默认「月海琥珀」）**：
  - 后期：grade `{vignette:0.42, grain:0.036, contrast:0.18, lift:0.024, saturation:1.12, chromatic:0.001, shadowTint:'#0d2034', highlightTint:'#ffe1b5'}`；bloom `{0.74, 0.6, 1.35}`；exposure `1.06`。
  - 色板 tint（`sat, gain, shift`）：`sky (1.1,0.76,[0.85,0.97,1.1])` + `skyBottomGain 1.9`（压天幕顶中、补下半幅深海蓝地板）；`cool (1.12,0.88,[0.9,0.98,1.08])`；`frost (0.9,1.06,[0.95,1.0,1.05])`；`warm (1.28,1.08,[1.12,0.93,0.7])`；`starCore (1.1,1,[1.03,1,0.92])`；`pbrWood (1.05,1.22,[1.02,1,0.98])`（PBR 线性化二次压暗补偿）；`fogColor (1.08,0.85,[0.86,0.98,1.1])`、`fogDensity 0.014`。
  - 能量倍率：`moonHazeScale 0.84`、`shaftEnergy 1.3`、`mistEnergy 1.0`、`dustEnergy 1.0`、`oldLineScale 1.32`、`lampSubjectScale 0.5`（压灯主体 Fresnel 球泡圈）、`lampLight 1.15`、`lampGlowScale 2.0`、`lampHaloScale 0.95`、`starGlowScale 1.3`、`starEnergyScale 1.3`、`lineOpacity 0.09`、`domeGlowScale 0.42`（压掉天幕中部横贯亮蓝接缝）。

### 8.4 介质与光路清单（全在场景层，`natural` 下零能量）

| 介质 | 实现 | 位置 / 尺度 | 作用 |
| :--- | :--- | :--- | :--- |
| 月光薄雾 `moonHaze` | `softGlow` radialEdge，`renderOrder -4` | `[2.6,4.6,-6.5]`，`[11.5,8.6]`，`coreFalloff 2.6`，能量 `0.32*moonHazeScale` | **右上偏置**月光空气感；故意不放在主体正后方 |
| 斜向月光束 `moonShafts` | `createLightShafts` | `[0.5,3.0,-12]`，`[26,16]`，`slope 0.42`，energy `0.16*shaftEnergy*(0.8+0.2*sky)` | 给出「月光从右上来」的冷光方向 |
| 低雾带 `lowMist` | `softGlow` radialEdge（扁平椭圆），`renderOrder -3` | `[0,0.18,-2.8]`，`[13.5,3.2]`，`flatten 1.3`，能量 `0.13*mistEnergy` | 枝下低空薄雾地板，替代原死黑底部 |
| 冰尘散景 `iceDust` | `createFrostDust` | 950 粒（软件 GL 420）+ 22 bokeh（软件 10），seed 20261221 | 空气中冷暖微光粒子与前景虚化散景，走 `dustProgress` 闭环 |
| 灯暖空气晕 `lampHalo` | `softGlow` radialEdge，`coreFalloff 6.2` | `[0.48,0.99,0.06]`，`[1.55,1.55]`，能量 `0.24*lampHaloScale*lamp` | 替代灯主体球面 Fresnel 硬圈（后者 `lampSubjectScale` 压到 0.5） |
| 灯暖点光 `lampPoint` | `THREE.PointLight`（distance 4.2, decay 2） | `[0.48,1.06,0.16]`，`intensity = lamp * look.lampLight` | 只作用于 PBR 枯枝与灯杯，真实洒出琥珀暖光池；`natural` 下 intensity=0 |

布光核心原则：**主体正后方保持深墨蓝丝绒底**以托住半透薄翼与细星线，光铺在周围空气（右上月光雾 + 斜束 + 枝下低雾 + 枯枝暖光池）里，形成「墨蓝—冰青冷主色 + 琥珀暖局部光比」。

### 8.5 实测指标、验证与踩坑

- **母本校验**：`python skills/scene-mother-script/scripts/check_script.py docs/creative/butterfly-starmap.md` → `OK (60 frame rows, 9 anchors, 12 acceptance items)`。
- **氛围前后量化对比**（1440×1080，`D:/tmp/img-stats.mjs`，`D:/tmp/bs-look-base/` vs `D:/tmp/bs-final/cine6/`）：

| 进度 | 改前 meanLuma / darkPct | cinematic meanLuma | darkPct | midPct | p50 / p95 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 0.02 未醒 | 0.018–0.025 / 95.8–99.2% | 0.079 | 82.8% | 14.7% | 0.039 / 0.368 |
| 0.25 灯近 | 同上死黑真空 | 0.190 | 40.1% | 54.1% | 0.141 / 0.567 |
| 0.4375 展图 | 同上 | 0.086 | 70.8% | 29.0% | 0.013 / 0.316 |
| 0.5625 高潮 | 同上 | 0.100 | 65.0% | 34.8% | 0.036 / 0.340 |
| 0.75 循路 | 同上 | 0.177 | 36.1% | 62.9% | — |
| 0.95 霜复 | 同上 | 0.091 | 75.8% | 22.3% | — |

改前色相约 99% 挤在单一蓝 bin；cinematic 高潮为蓝 bin 77% + 青 bin 23%，并由灯芯/枯枝暖光池/暖星心提供琥珀局部点缀。

- **回归脚本与结果**（`D:/tmp/bs-final-verify.mjs`，输出 `D:/tmp/bs-final/`，截图统一 JPEG q92）：
  - `natural` 开关往返（关→开→关，6 帧）：`img-diff` mean 0、changed% 0、big% 0。
  - 双 look 闭环（p=0 vs p=1）：cinematic `mean 0.001, changed% 0, big% 0`，natural `mean 0, changed% 0`。
  - 四套配色在 cinematic 与 natural 下切换、2 个手动预设（霜翅微距、星图俯瞰）切换：桌面 / 竖屏 810×1440 / SwiftShader 软件 GL 全部 `errors []`。
- **封面**：`ONLY=butterfly-starmap node scripts/capture-covers.mjs` 取高潮 `0.5625`（默认开 look 即 cinematic），同步 `public/` 与 `dist/`。
- **构建**：`npm run typecheck` 通过；Vite 生产构建通过。本机 C 盘仅剩约 0.5GB 空余导致系统 pagefile 无法扩展、commit 占用 ~98% 时，默认 `npm run build` 末尾 `reportCompressedSize` 的 gzip-size 步骤会因 OOM 失败；用 Vite API `build({ build: { reportCompressedSize: false } })` 可在 12s 内正常出包（与画面代码无关）。
- **踩坑记录**：
  1. **水平 `mistBank` 在低机位下读成水面波纹/倒影**（违反母本「不要水、不要倒影」），已彻底移除 `ambientMist` 与水平 `groundMist`，改用右上偏置 `softGlow` 与扁平椭圆 `lowMist`。
  2. **亮雾直接垫在主体正后方会洗掉薄翼与细星线对比**（曾使 meanLuma 飙到 0.27–0.48 像牛奶雾）——月光薄雾必须偏置到 `[2.6,4.6,-6.5]`。
  3. **灯主体球面 Fresnel halo（`pow(1-ndv, 2.6)`）在轮廓最亮，读成硬边肥皂泡圈**——用 `lampSubjectScale` 压暗它，改由径向 `lampHalo` 柔光面片给暖空气晕。
  4. **暖色加法防 ACES 偏绿**：暖薄晕与暖尘色用低饱和暖白（`tintDisplayColor(lamp, 0.45, 1.05, [1,1,1])` 与 `#ffe7c4`），不拿纯橙直接叠蓝底。
  5. **PBR 色板经 `tintDisplayColor` 后会被 three 线性化二次压暗**，枯枝/灯杯需 `pbrWood.gain=1.22` 补偿；ShaderMaterial 不吃场景 PointLight（点光只照 PBR 枝与灯杯）。
  6. **JPEG 质量假差与假基线**：q92 基线与 q94 测试图对比会出现稳定的 mean 0.3–0.56 假差（统一 q92 后归零）；`bs-seek.mjs` 不操作设置抽屉，自从 look 默认开后抓的是 cinematic 而非 natural（`D:/tmp/bs-look-base4/` 即此无效基线，弃用）；抓 natural 用显式切开关的 `bs-look.mjs`。

## 9. v3.0「饲灯成星」骨架重做与画面精修

母本 `docs/creative/butterfly-starmap.md` 升 v3.0（推翻 v2 的 8 硬切、高空星图来自蝶翅、pitch≈0 平飞；保留 v2.0 的 OUTLINE / Comstock-Needham 脉序 / 蝶身解剖与 `mapVeinToStar` 拓扑）。v3.0 实现分两步：先落地骨架与多层介质，再按逐帧取帧做质感精修。

### 9.1 骨架与叙事介质

- **飞行物理重写**（`choreography.ts`）：局部头 +Y、右翼 +X、背侧 -Z，Euler `'YXZ'`；`pitch = π/2 - noseUp` 使水平飞行头顺速度切线、背朝天足朝下，静栖约 20°、扇暖悬停约 43°；`FLAP_CYCLES=84` 非对称大振幅振翅 + 下扑升力沉浮 + 转弯 roll 侧倾；第 2 幕 PRE_PATH_KEYS 三次约 0.12m 短跳，第 6 幕沿 `IGNITION_CONTROL_POINTS` 3D 弧线弧长 `uIgnite(p)` 取点。
- **包络**：`lampEnergy`（0.08→0.8 扇暖→p=0.39–0.425 归零→p=0.535 复燃 1.22→0.08）、`frostCoverage`、`oldLineEnergy`（开场暗藏 0.12、灯灭低谷独亮、p=0.85 衔火种峰值 1.35）、`branchFrost/branchClearRadius`、`skyEnergy`、`windEnergy`、`STAR_FORM/RETURN/SPIN/ENERGY`、`FAN/WING_OPEN/POWER`、`SEED_ENERGY`、`frostShedEnergy`。全部纯函数解析求值，p=0 与 p=1 逐项相等。
- **可复用效果层**：`src/effects/light/fireFlame.ts`（双层泪滴火舌 + 180 螺旋火星 + 轻烟）、`warmStream.ts`（900 粒蝶翼→灯芯贝塞尔暖流，随下扑脉动）、`src/effects/particles/frostFall.ts`（800 粒融霜崩落，近灯转暖金）、`fallingMotes.ts` 增可选 `windX`（默认 0 不影响他场景），`starMap.ts` 增 `igniteOrder / uIgnite / uIgniteEnergy` 逐星点亮（星点与连线共用 `starSlot()`）。
- **运镜与交互**（`cameraMove.ts` / `config.ts` / 平台）：单条周期 Hermite 无硬切，`setAutoDrift` 清 `manualCamera`、数字键 1–4 切镜、播放条上方可见 `CameraLensBar`、4 预设全 `framing:'none'` 宽缩放范围（0.55–24m）、`SubjectFrame.orbit` 绕 `[0.14,1.42,0]` 且俯仰恒定 -10°–56°。

### 9.2 逐帧质感精修（v3.0 定稿）

首轮取帧发现五处扎眼缺陷，逐一修复：

1. **枝霜壳像白色塑料管**（`lamp.ts`）：原 `SHEATH_FRAGMENT` 整管均一发亮、两端白封帽、硬切边、完全盖住暗枯枝。改为顶点噪声毛边 + 两端渐隐（露暗枯枝端头）+ 上/迎风面偏置 `upFace` + 三频斑驳 `crust` 与霜粒 `grain` 打散，亮度压到 `diff=(dot·0.18+0.08)` 远低于 Bloom 阈值；霜壳半径 0.0295→0.0268；冰凌 26→22 枚（跳过灯周裸圈）、长度 0.012–0.046、半径 0.0018–0.0034、亮度 ×0.38。**GLSL 坑**：变量名 `patch` 是 GLSL 保留字，编译报 `'patch' : Illegal use of reserved word`，改 `crust`。
2. **开场合翅不成立、旧暖线过亮**（`frostButterfly/index.ts`、`choreography.ts`）：原 `fold=1.34-1.16·wingOpen` 在 wingOpen=0.08 时只折 71°，仍读作左右分开的四片扇面。改为 `openT=(wingOpen-0.08)/0.92`、`fold=1.555-1.375·openT`（静栖 ≈89° 两翼贴合、展开仍 0.18 rad）；`oldLineMaterial.opacity=0.08+0.92·oldLine`，`OLD_LINE_KEYS` 开场 0.22→0.12、末键同步 0.12 保闭环；`WING_OPEN_KEYS` p=0.875 由 0.4→0.12 让归栖帧真合翅。
3. **复燃帧暖光过曝吞蝶翼**（`index.ts`、`look.ts`）：`warmWash` 尺度 [2.6,2.2]→[2.0,1.65]、能量 `lamp·0.44`→`0.22`，`lampGlow` 0.34→0.28，`lampHalo` 尺度 1.85→1.5、能量 ×0.24→×0.16；cinematic `warmWashScale 1→1`（story 层一致，仅改场景基础系数）、`lampGlowScale 1.6→1.35`、`lampHaloScale 0.95→0.68`、bloom threshold 0.72→0.8 / strengthScale 1.3→1.15 / exposure 1.05→1.0。
4. **星图中心灰白圆斑**（`index.ts`）：`starCoreGlow` 尺度 0.38→0.24（`applyLook` 缩放 0.34→0.20）、`coreFalloff 9→14`、能量 `starE·0.26`→`0.13` 并乘 `(1-ret)` 随星图回收熄灭、颜色改暖琥珀 `tintDisplayColor(lamp,0.55,0.98,[1,1,1])`，读作星核微光而非灰球。
5. **墨蓝底被月光雾/低雾洗亮**（`index.ts`、`look.ts`）：`moonHaze` 能量 ×0.32→×0.21（cinematic `moonHazeScale 0.84→0.68`）、`lowMist` 尺度 [13.5,3.2]→[12,2.2]、能量 ×0.13→×0.07（`mistEnergy 1→0.62`）、`shaftEnergy 1.3→1.0`、`dustEnergy 1→0.68`、`skyBottomGain 1.9→1.55`；风雪 560→420 粒、size 5.6→4.2。开场 darkPct 90.8% / meanLuma 0.040，复燃最高 70.3% / 0.096，色相 90–94% 集中蓝 bin + 6–12% 青 + 1–3% 暖点缀，恢复「深墨蓝丝绒底 + 局部冷暖光域」。

### 9.3 验收与同步

- `check_script.py` OK（60 行 / 9 锚点 / 12 验收）；`npm run typecheck` 通过；Vite 生产构建通过（C 盘 commit 紧张时用 `build({build:{reportCompressedSize:false}})`）。
- 回归 `D:/tmp/bs-final-verify.mjs`（输出 `D:/tmp/bs-v3-final/`）：desktop / 竖屏 810×1440 / SwiftShader 软件 GL 全 `errors []`，可见镜头栏 `lensBar=1`；cinematic 闭环 mean 0.003 / changed 0%，natural 闭环 mean 0.002 / changed 0%，natural 开关往返 6 帧 mean 0 / changed 0%。
- 封面取 p=0.70（逐星点亮，金琥珀星路与冰银未点区对照），`scripts/capture-covers.mjs` 同步并覆盖 `public/` 与 `dist/`；`sceneDetails.ts` 升 v3.0、`scenesRegistry.ts` highlights/description/coverCaption/techStack 同步；`config.ts` 文件头注释同步。
- 取帧脚本：`D:/tmp/bs-seek.mjs`（帧精确进度）、`D:/tmp/bs-final-verify.mjs`；量化 `D:/tmp/img-stats.mjs`。

### 9.4 星图视觉语法修订（v3.1，用户红框指出「星图很奇怪」）

- **导演诊断**：寓意没问题——星图是「灯火的火星升上夜空排成她的翅脉」，即「你给我的暖，变成照见你的光」。问题在视觉语法：v3.0 用 30 条贯穿全程的亮弧硬线画脉络（`lineOpacity` 0.09）、320 星点每条脉只约 10 颗且亮度被 `branchLift 0.56` 压暗，结果**线比星亮、星是碎屑**；所有脉都从 `t=0` 翅根出发，30 根线精确汇于两个数学奇点、末端无线尾星悬空，几何上就是伞骨/烟花引线；上下两片星点疏密失衡；星图中心常驻 `starCoreGlow` 圆斑像「肚脐」。
- **改为星座星链语法**（保留拓扑与 320 星数，不改 `mapVeinToStar` 映射本身）：
  - `geometry.ts`：新增 `STAR_ROOT_CUT = 0.16`，`buildVeinStarSlots` 与 `buildVeinStarSegments` 都只在 `t∈[0.16,1]` 外段生成（连线不画汇聚段、但星与线严格在同一参数区间上，避免点线错位）；星点 `size` 分级为末梢 `0.046` / 主干 `0.032` / 支脉 `0.024` + 微随机，每条脉 `i===n-1` 固定在 `t=0.99` 作**收尾亮星**并 `core=1`；抖动收小（0.008R→0.004R）让星真正串成链。
  - `starMap.ts`：`branchLift` 主 0.82→1.0、支 0.56→0.78，星成为主角；线 alpha 改为 `baseAlpha*uLineOpacity + baseAlpha*vLit*0.34*uIgniteEnergy`——未点亮连线**完全不展示**（`lineOpacity` natural 与 cinematic 均 0——用户明确「骨架只是光点着落点、不能展示，隐藏掉」，线仅作槽位参考），**只有被点亮的路段亮起金线**（「路被点亮」而非「骨架一直在」）。星色加火→星冷却：`mix(fireTint, starTint, smoothstep(0.15,0.88,blend))`，离火暖金、升空冷却冰银、点亮转暖金、回收随 blend 回落转暖隐入火。
  - 中心圆斑清理：`starCoreGlow` 平时能量为 0（仅 `smoothWindow(p,0.735,0.752,0.772)*0.26` 诞生窗亮一下，且乘 `(1-ret)` 闭环）；`seedGlow`（火种柔光）尺度 [0.5,0.5]→[0.24,0.24]、`coreFalloff` 5.8→13、能量 ×0.9→×0.75，`seedCore` 球半径 0.018→0.01——之前 0.5m 的火种圆盘在中心像「小月亮/灰球」。
- **母本回写**：`docs/creative/butterfly-starmap.md` 升 **v3.1**（头部版本注记、§4.7 星链语法与火→星冷却、§7 逐帧表 F1081–F1140 与 F1261–F1290、§8 星图与点亮段），`sceneDetails.prompt.version` 同步 `'v3.1'` 并更新星图段描述。
- **复验**：`npm run typecheck` / `build` 通过；`D:/tmp/bs-final-verify.mjs` 重跑（输出 `D:/tmp/bs-v3-final2/`）desktop / 竖屏 / SwiftShader 全 `errors []`，cinematic 闭环 mean 0.003 / natural 闭环 0.002 / natural 开关往返 mean≤0.001（changed% 全 0）；封面 0.70 重取并同步 public 与 dist。

## 10. v3.2 世界环境天幕与自由机位规范（用户指出「背景应是环境的一部分，自由旋转缩放才是规范」）

### 10.1 问题根因

拉远或旋转后，上方背景露出明显的矩形亮蓝块和竖直硬边界。根因是 v3.0 把三个**环境光介质**做成了**空间里的 2D 面片布景**：
- `moonShafts`（`lightShafts.ts`）：26m 固定平面片放在 `[0.5,3.0,-12]`，`SHAFT_FRAGMENT` 只在 `vUv.y` 方向淡出，**x 方向没有淡出**，面片左右边缘把光带硬切；拉远后整块平面浮在视野里。
- `moonHaze`（`softGlow` billboard，`[2.6,4.6,-6.5]`，尺度 11.5×8.6）：每帧对齐相机四元数、但中心钉死在世界里一点，旋转视角后变成「悬浮的一张椭圆布」。
- `lowMist`（`softGlow` 扁平椭圆，`[0,0.12,-2.8]`）：同样固定在一点，非视角方向上露出色块轮廓。

### 10.2 修复：环境大气收进 360° 球面天幕

1. `src/effects/atmosphere/gradientDome.ts`：
   - 新增 `GradientDomeAtmosphere`（`moonDir / moonColor / shaftColor / mistColor / hazeEnergy / shaftEnergy / mistEnergy / mistHeight`）与 `dome.setAtmosphere(partial)`，`GradientDomeOptions.atmosphere` 可初始化；**所有能量默认 0**。
   - 片元按视线方向 `dir = normalize(vDir)` 求值：
     - 月晕薄雾：月源角距离 `theta = acos(dot(dir, uMoonDir))` 的三尺度指数散射（`broad/halo/inner`）× 2 octave 球面值噪声薄云调制，下地平渐隐 `smoothstep(-0.18,0.12,h)`；
     - 月光束：绕月源建立正交基 `(axU, axV)`，方位角 `az = atan2(...)` 上取整数频率正弦幂次（9/17/5，天然在 ±π 闭合无接缝）形成发散扇形光束，径向 `smoothstep(0.10,0.44,theta)*exp(-theta²*2.3)` 平滑消散 + 地平线渐隐；
     - 低空雾环：`dir.y` 上以 `mistHeight` 为中心、0.085 宽的高斯雾带，中心高度由低频球面噪声起伏，绕地平线 360° 整圈连续。
     - 三段环境分别包在 `if (u*Energy > 0.0)` 里：**关闭时不消耗片元噪声计算**，且老场景（chrysalis / fire-silver-bloom / particle-fountain）未开大气，画面逐像素不变。
   - `update({ camera, elapsed })` 传入 `camera` 时 `mesh.position.copy(camera.position)`：球心跟随相机，局部 `vDir` 不变，等价无限远环境天幕（拉远到 24m 也碰不到球壳边界）。
2. `src/scenes/butterfly-starmap/index.ts` 与 `look.ts`：
   - 删除 `moonHaze / moonShafts / lowMist` 三个面片的创建、update、setColor 与 dispose 引用（不再 import `createLightShafts`）。
   - `applyLook()` 中 `dome.setAtmosphere({ moonDir:[0.36,0.62,-0.70], moonColor/shaftColor/mistColor: 沿用原 tintDisplayColor 配色, hazeEnergy: look.moonHazeScale*0.26, shaftEnergy: look.shaftEnergy*0.2, mistEnergy: look.mistEnergy*0.08, mistHeight:-0.03 })`；`natural` 下三个 look 倍率为 0 → 天幕环境项全 0。
   - `update` 中 `dome.update` 传 `elapsed: gTime`（`sin(2πp)*6` 周期时钟）与 `camera: context.camera`，保证噪声漂移闭环 `p=0 ≡ p=1`。
   - 手动环绕俯仰放宽：`BUTTERFLY_SUBJECT_FRAME.orbit` 由 `-10°–56°` 改为 `-35°–74°`（场景是开放夜空无地面，允许更自由仰视与俯视）。

### 10.3 自由旋转缩放与「自动运镜」状态同步（平台级，所有场景生效）

- 旧问题：`OrbitControls` `start` 事件让 `CameraController.manualCamera=true`（导演运镜内部已停走），但 `autoDrift` 字段与 React state 仍为 true → UI 显示「自动运镜 · 开」，点一下变成关（还是手动），再点一下才恢复导演运镜；`reducedMotion` 初始关运镜时 UI 也误显示「开」。
- `CameraController.ts`：新增 `CameraControlState { autoDrift, manualCamera }`、`getControlState()`、`subscribeControlState()` 与 `emitControlState()`。`onControlStart` 在置 `manualCamera=true` 的同时设 `autoDrift=false` 并广播；`setAutoDrift` / `snapToPreset` / `transitionToPreset` / `setInteractive(false)` 同步状态后广播；`dispose` 清空订阅集。
- `EngineHost.ts`：转发 `getCameraControlState()` 与 `subscribeCameraControl()`。
- `SceneViewport.tsx`：`useEffect` 订阅 `host.subscribeCameraControl` 同步 `autoDrift` state 并读取初值（兼容 `reducedMotion`）；`handleToggleAutoDrift` 改为纯函数式 `const next = !autoDrift; host.setAutoDrift(next); setAutoDrift(next)`（不再在 setState updater 里做副作用）；`handleResetDefaults` 同时 `setAutoDrift(true)` 恢复自动运镜。`CameraLensBar` 开关补 hover 提示。

### 10.4 验收记录（v3.2）

- `npm run typecheck` 通过；`check_script.py` 校验通过。
- 环境截图 `D:/tmp/bs-env/env/`（脚本 `D:/tmp/bs-env-orbit.mjs`）：方位角 0°/45°/90°/135°/180°/225°/270°/315°（d=14m）与距离 2.2m / 6m / 24m 远近测试，所有画面无矩形亮蓝块、无竖直硬边、无球壳边缘；右上月源侧可见柔和月光散射与斜向月光束，背月侧（az=180°）为干净墨蓝星夜与地平线薄雾。
- 交互实测 `D:/tmp/bs-orbit-ui.mjs`（真实鼠标拖拽 + 滚轮 + 点击按钮）：
  - 初始按钮 `自动运镜 · 开` → 播放状态下拖拽后变 `自动运镜 · 关`（`autoDrift:false, manualCamera:true`）→ 滚轮拉远（距离 4.3m→5.94m）后仍为 `关` → 点击按钮变回 `自动运镜 · 开`（`autoDrift:true, manualCamera:false`），相机平滑滑回当前进度导演轨迹。
- 回归：cinematic 闭环（p=0 vs p=1）`mean 0.003 / changed 0%`；`natural` 关→开→关往返 3 帧全部 `mean 0 / changed 0%`；竖屏 810×1440、SwiftShader 软件 GL（960×640）、chrysalis 天幕兼容测试全部 `errors []`。
- 母本升 **v3.2**（`docs/creative/butterfly-starmap.md` 头部、§2 空间表、§4.8、§4.10、§8 下游指令、§9 验收清单），`sceneDetails.prompt.version` 同步 `'v3.2'`，`AGENTS.md`「Rendering and visual rules」写入「世界环境天幕 + 自由旋转缩放默认规范」两条平台契约，封面 p=0.70 重取并同步 public 与 dist。

### 10.5 撤掉常驻悬浮镜头预设栏（v3.3，用户圈出底部栏「这个不需要」）

- `CameraLensBar`（v3.0 §4.10 母本自己要求新增的播放条上方常驻预设栏）与平台 UX 契约（`docs/platform/06-ux-information-architecture.md`：参数、配色与镜头设置统一放在右侧设置抽屉，避免遮挡画面）重复，且在演示时占一条视觉横带。
- 处理：删除 `src/components/viewport/CameraLensBar.tsx` 及 `SceneViewport.tsx` 引用；`SettingsDrawer` 的 `Camera` 区保留全部 4 个机位预设与「自动运镜」开关（补齐 hover title 提示数字键 1–4 与回导演镜头），全局数字键 1–4 切镜保留（不依赖该组件）。手动接管状态同步（`subscribeCameraControl` → 抽屉「自动运镜」按钮）不受影响。
- 同步：母本升 **v3.3**、`sceneDetails.prompt.version='v3.3'`、`docs/platform/06-ux-information-architecture.md` 与 `AGENTS.md` 明确「不加常驻悬浮预设栏」。同时把「母本不规定具体 HUD 外壳组件」沉淀进 `scene-mother-script` skill。

