# 44 · 化蛹 `chrysalis`：半透琥珀蛹、1200 粒光尘与落成瞳孔的旧斑

> 按创作母本 `docs/creative/chrysalis.md` v1.2 与 `docs/scenes/chrysalis/化蛹-技术转译.md` §8.1 实现；v1.3 氛围感深化与 v1.4 叶背叶形化见 §10。
> 30s / 60fps / 1800 帧 / 八幕无缝闭环；轨道：physical（壳、虫影、原基、旧斑、成蝶、新幼虫、叶与丝）+ field（光尘、亮缝）。

## 1. 这个作品回答什么

一枚悬在叶背的琥珀色蛹里，旧的虫影从尾到头化成 1200 粒光尘；4 处翅原基与腹中那粒化不开的旧斑不化。
光尘绕旧斑成漩涡，翅脉从原基抽出，光尘先脉后鳞沿骨架归位；旧斑被流带进后翅，正好落在眼斑中心成了瞳孔。
亮缝沿背缝裂开，湿翅出壳、充气展开、晾干定色；蝶起飞的风把松脱的空壳带落，旧丝上又挂下一条新幼虫，化成同一枚蛹。
**闭环由构造保证**：所有通道都是归一化进度 `p` 的解析函数，首末机位键相同，主壳与「下一代」两套完整装配同挂一个壳根，`p=0` 与 `p=1` 逐项相等。

## 2. 分层与文件

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 母本 | `docs/creative/chrysalis.md` | v1.2：故事、八幕、60 行逐帧表、22 锚点、14 条验收（`check_script.py` 通过） |
| 转译 | `docs/scenes/chrysalis/化蛹-技术转译.md` | 导演评审 + 六维评级 3.5/5 + 复用调研 + 逐层拆解 + 原型 P1–P4（§8.1） |
| 主体 | `src/subjects/fauna/chrysalis/palette.ts` | `ChrysalisPalette`（33 槽）+ `DEFAULT_CHRYSALIS_PALETTE`（琥珀叶背） |
| 主体 | `.../geometry.ts` | 壳形 `shellRadius(t)`、`buildShellGeometry()`（Lathe 64×48）、`grubSpine()` / `buildGrubGeometry()`（C 形 8 腹节）、`buildLarvaGeometry()`（J 形）、`buildSweptTube()`（丝与悬丝）、`buildLeafGeometry()`（5.2×2.6 叶背）、全部锚点常量 |
| 主体 | `.../wings.ts` | `WING_SPECS`（前后翅轮廓 72 点、翅脉锚点与分叉）、`foldWingPoint()` 壳内折拢、`eyespotFoldedLocal()`、`buildWingGeometry()`（`aLocal/aCrumple/aFolded`）、`buildCellSlots()`（1200 槽位：前翅 2×(112 脉+168 鳞)、后翅 2×(80+120)、身体 240） |
| 主体 | `.../shaders.ts` | 7 套 GLSL：`SHELL_VERT/FRAG`（壳自尾显形、背缝按 `uCrackFront` 张开、内壁、腹节）、`GRUB_VERT/FRAG`（颗粒溶解、边缘暖光、`uHarden` 转壳）、`RIM_VERT`、`PRIMORDIA_FRAG`、`SPECK_FRAG`、`WING_VERT/FRAG`（折拢→皱缩→展开三态、贝塞尔翅脉、鳞粉、眼斑同心环、湿高光）、`BODY_FRAG`、`LEAF_VERT/FRAG`（主侧脉、斑驳、壳后逆光、延时叶影 `uSweepAmt`、冷光 `uCold`）、`SILK_FRAG` |
| 主体 | `.../shell.ts` | `createChrysalisShell()`：外壳（DoubleSide，renderOrder 5）+ 内壁（0.94 缩放，BackSide）+ `detachGroup` 承载空壳刚体运动 |
| 主体 | `.../grub.ts` | `createChrysalisGrub({form:'curled'\|'larva'})`：虫影/幼虫 + 4 处翅原基（溶解只隐身体，原基不随之消失） |
| 主体 | `.../speck.ts` | `createChrysalisSpeck()`：唯一旧斑（核→暖边，`setGlow`） |
| 主体 | `.../butterfly.ts` | `createChrysalisButterfly()`：左右翅（共用材质、镜像 `aFolded/aCrumple`）、合并几何身体（胸/头/腹/触角/六足/口器）、内置旧斑子节点；`emerged` 切换 renderOrder 与深度层 |
| 主体 | `.../backdrop.ts` | `createChrysalisBackdrop()`：叶背（轻摆）、丝与丝垫、卵点（`eggOpacity`） |
| 主体 | `.../index.ts` | `createChrysalisSubject()`：壳根（`SHELL_CENTER` + 8° 倾角 + 轻颤）、primary（壳 A + 虫影 A + 成蝶）与 successor（幼虫 B + 壳 B + 虫影 B + 旧斑 B）同根装配 |
| 效果 | `src/effects/particles/cellDust.ts` | `createCellDust()`：单 Points 1200 粒解析迁移（溶解→漩涡→归位），`gl_PointSize` 按 `uPxPerUnit/depth` 换算，加法混合、不写深度；`aRank > uDensity` 直接移出裁剪实现密度参数；`setPointer()` 让已成形粒子向指针聚拢并略提亮 |
| 效果 | `src/effects/light/seamLight.ts` | `createSeamLight()`：背缝光带（56 段、`halfWidth 0.011`、沿壳面 `radiusAt(y)`）+ 壳内光精灵（Canvas 径向渐变，加法） |
| 场景 | `src/scenes/chrysalis/config.ts` | 4 套配色（琥珀叶背 / 月白纸茧 / 铜绿苔影 / 紫晶幻昼）、6 参数（溶解速度 / 光尘密度 / 壳透光度 / 旧斑亮度 / 泛光强度 / 氛围调色）、3 个 `framing:'none'` 机位、取景框（含 portrait） |
| 场景 | `src/scenes/chrysalis/look.ts` | 氛围档 `natural` 恒等 / `amber`「琥珀暮色」（默认）；`transformPalette()` 按冷/暖槽过 `tintDisplayColor` |
| 场景 | `src/scenes/chrysalis/choreography.ts` | `evaluateChrysalis(p, config, reducedMotion)`：全部包络（溶解、原基、旧斑路径 `speckPositionAt`、翅 unfold/expand/dry、亮缝、裂壳、空壳坠落、成蝶 14 键姿态 `POSE_KEYS`、回响、下一代延时、叶背逆光/叶影/冷光） |
| 场景 | `src/scenes/chrysalis/cameraMove.ts` | 6 分镜循环运镜（rest / dissolve-veins / wings / crack / dry-flight / return），边界硬切，首末键相同 |
| 场景 | `src/scenes/chrysalis/index.ts` | `ChrysalisEffect`：编排主体 / 光尘 / 亮缝 / 天幕 / 后期 / cue；指针轻拂（`pointermove` → 过壳中心垂直视线平面取点，收进壳半径 0.46，真实时钟 0.8s 衰减）；参数、配色、`look`、dispose |
| 注册 | `scenesRegistry.ts` / `sceneDetails.ts` | 条目 16（封面、12 条 highlights、`cursor:'petal'`）、详情提示词 v1.2（6 节 + 13 条约束） |
| 配乐 | `src/audio/music/scores.ts` | `CHRYSALIS_SECTIONS`（八幕能量）+ 两首：`chrysalis`「化蛹 · D 小调悬丝」48 BPM 4/4 strings；`chrysalis-wings`「成翅 · A 小调拨弦」72 BPM 3/4 harp |
| 导出 | `src/subjects/index.ts` / `src/effects/index.ts` | 新增 chrysalis 主体、`cellDust`、`seamLight` 导出 |
| 封面 | `public/assets/images/effect_chrysalis_cover.jpg` | p=0.5625（F1013）真实渲染 1440×1080 JPEG q88，UI 隐藏 |
| 脚本 | `scripts/capture-covers.mjs` | `RATIO` 增 `'chrysalis': 0.5625`；`CHROME_PATH` 可选覆盖浏览器路径 |

## 3. 主体：形态、材质与装配

### 3.1 壳形与背缝

- `shellRadius(t) = 0.28 · sin(π·t^0.82)^0.72 · (1 + 0.05·sin(10πt)·sin(πt))`：上端收尖接悬丝、最大半径 0.28 在下三分之一、腹节波纹 5 道。`buildShellGeometry()` 用 `LatheGeometry` 64 环 × 48 径向，按 `t` 缩放半径。
- 锚点：`SHELL_CENTER (0,1.45,0)`、倾角 8°、半长 0.6、叶背 `LEAF_Z -0.7`、丝垫 `(0.05,2.30,-0.7)`、卵 `(-0.52,2.02,-0.66)`、旧斑起点 `SPECK_START (0.03,-0.45,0.03)`（壳局部，尾端）。
- 外壳 `SHELL_FRAG`：自尾向头显形（`uGrow`）；`vLocal.z>0` 且 `|vLocal.x| < (uCrack·0.085·prof+0.002)·front` 时 discard —— 裂口只在正面背缝、宽度随 `uCrack` 张开；`front = smoothstep(uCrackFront+0.03, uCrackFront-0.05, arc)` 让裂口跟着亮缝从胸背交点向壳顶推进，而不是一次贯穿全长；下半壳 `uLowerFade` 渐隐，给成蝶身体让出可读性。
- 壳色被刻意压暗：`mix(uDark, uShell*0.5, 0.42·back+0.18·body+0.05·seg) + uRim·fres·0.85 + uInner·0.08~0.16`，alpha `0.26+0.46·fres+0.22·back`（上限 0.92）。内壁 0.94 缩放、`uOpacity*0.42`，只做「壳有厚度」的暗边。

### 3.2 翅：壳内折拢 → 湿皱 → 展开 → 定色

- `foldWingPoint(kind, x, y)`：把平面翅面卷到壳内壁 —— `yf` 沿 Y 线性折叠，方位角 `phi = FOLD_PHI + (y-chordRoot)·1.1`（`FOLD_PHI 0.85`），半径 `0.86·shellRadius(yf)`。四翅在正面可见、不穿出壳面；后翅眼斑落点 `eyespotFoldedLocal()` 在壳内（母本 v1.2 修正沿用）。
- 顶点三态：`p = mix(mix(aFolded, aCrumple, uUnfold), position, e)`；`aCrumple` 向翅根压到 34%，折痕 `sin(28dx+7dy)`、厚度起伏 `0.028·sin(23dx+9dy)+0.012·crease`（压低了频率与幅度，避免读成硬纸片）。`uFlap` 绕翅根 x 抬起，驱动合翅再开、首振、飞行振翅。
- 翅面 `WING_FRAG`：前翅 7 条 / 后翅 5 条二次贝塞尔脉（`qbez`），`vein = smoothstep(0.0075,0.0022,d)`；膜色 `mix(membraneShade, membrane, 0.3+0.7·dry)·0.86`，鳞粉 `hash21(floor(p·320))` / `floor(p·110)` 干后显色；湿翅脉用 `mix(mix(uVeinYoung, uMembraneShade, 0.6), uVein, dry)`（冷白向膜色拉暖再过渡到深褐脉）；湿高光 `(0.5,0.5,0.44)·wet·(0.16+0.34·fres)`。
- 眼斑：`q = p - (0.30,-0.26)`，半径带角向扰动；环 0.113/0.104→0.070/0.080（直径 0.22）、虹膜 0.079→0.040（0.15）、内暗环 0.049→0.024（0.09）、瞳孔 0.034→0.026（0.06）、外奶环 0.124→0.104；全部 `×dry`，湿时只是「空着一圈」，定色才显形。
- 旧斑 `speck.ts` 是独立小主体：成蝶体内挂一份（`emerged` 后 renderOrder 7、亮在眼斑瞳孔中心），壳内一份（旧斑本尊），下一代壳内再挂一份（`succSpeckVisible`）。

### 3.3 两代同根装配（闭环的关键）

`index.ts` 的 `shellRoot` 位于 `SHELL_CENTER`、`rotation.z = 8° + flutter`：

- `primaryGroup`：壳 A（`detachGroup` 内，可独立坠落）+ 虫影 A（带原基）+ 成蝶（含旧斑）。成蝶在 `emerged` 前贴壳内折拢、在 `0.875` 前出画。
- `successorGroup`：幼虫 B + 壳 B + 虫影 B（带原基）+ 旧斑 B（`SPECK_START`）。`successorVisible = p>0.875`，壳 B 由 `uGrow` 从尾向头长出、幼虫 B 在 `uHarden` 中转壳。
- `p→1` 时 successor 的壳形、虫影、原基、旧斑、悬丝、卵点与 `p→0` 的 primary 逐项相等；`detachVisible = p<0.896` 让空壳在回到原位前离场。

## 4. 场层

- **光尘 `cellDust.ts`**：`slots` 来自 `buildCellSlots()`（1200 槽，壳局部坐标，左右镜像 z 取反；软件 GL 减半为 600）。`source/release` 由场景沿 `grubSpine(s)` 采样（`s = pow(rnd,1.25)` 尾端略密，`release = 0.125+0.14s±0.006`）。顶点 shader：`rel = smoothstep(aRelease, aRelease+0.06, uP)` 释放、`arr = smoothstep(aOrder, aOrder+0.07, uP)` 归位；迁移态绕旧斑成漩涡（`r = mix(0.05,0.16,fract(aSeed·7.31))`，角速度随 `aSeed` 与 `uSwirlRate`），`formed = smoothstep(0.02,0.10,rel)` 让未成形粒子颜色与 alpha 同乘 0；`gl_PointSize = max(1.6, uSize·aSize·(1+0.45(1-arr))·uPxPerUnit/max(0.1,-mv.z))`，`uPxPerUnit = pixelHeight / (2·tan(fov/2))`。加法混合、`depthWrite:false`、`renderOrder 2`。
- **亮缝与壳内光 `seamLight.ts`**：背缝光带 56 段沿 `radiusAt(y)` 贴壳面（`baseY -0.06 → topY 0.54`），片元 `front = uProgress·1.1-0.05`、`lit = smoothstep(0,0.05,front-vArc)`、`tip` 亮端、`across = exp(-vAcross²·3.4)`，`glow *= 1-0.82·uCrack` 在壳张开后让位给裂口；壳内光是 `THREE.Sprite`（Canvas 64px 径向渐变，加法，`opacity = clamp(interior·0.5)`）。
- **天幕**：`createGradientDome`（radius 60、glow 0.3），四槽由 `domePalette()` 从 `palette.dome` 映射。

## 5. 场景编排

- **八幕**（`TIMELINE`）：悬蛹·静 0–0.125 / 起溶·尾先化 0.125–0.25 / 化尽·只余一粒 0.25–0.375 / 成脉·归位 0.375–0.5 / 空壳·有翅 0.5–0.625 / 裂壳·羽化 0.625–0.75 / 晾翅·试飞 0.75–0.875 / 新蛹·归 0.875–1。
- **关键包络**（`choreography.ts`）：`dissolveEnd = 0.125+0.145/max(0.4,config.dissolve)`；`veinReveal 0.285–0.385`、`membraneReveal 0.37–0.445`；旧斑 `speckPositionAt` 0.3111→0.4833 二次贝塞尔经 `SPECK_CTRL_BFLY`、`t = 1-(1-u)^1.8` 减速入位；`unfold 0.645–0.675`、`expand 0.665–0.75`、`dry 0.75–0.795`、`fade 0.855–0.868`；`seamProgress 0.625–0.662`、`shellCrack 0.635–0.68`、`shellLowerFade 0.66–0.72`；空壳 `wobble 0.83–0.845`、`fallU = clamp((p-0.875)/0.02)`、`detachVisible p<0.896`；成蝶 14 键 `POSE_KEYS`（壳内→裂口探出→挂壳缘→起飞→掠卵→右上出画）；`echoEnv = gauss(p,0.8122,0.02)`；延时段 `timelapseEnv 0.878–0.995`、`succShellGrow = larvaHarden 0.9267–0.9533`、`succEcho 0.925–0.978`。
- **运镜**（`cameraMove.ts`）：6 镜与八幕对齐，`loop:true`、`breathe {cycles:2, dolly:0.004, orbit:0.3, elevation:0.15}`。高潮镜 `wings` 的 dolly 为 `0.66→0.62→0.58`（距离约 2.08→1.83），保证整个蛹壳 + 四翅 + 眼斑瞳孔同框，横竖屏都不裁顶。
- **后期**：`setExposure(look.exposure·(1+0.05·openEnv-0.04·timelapseEnv))`；`setBloom({strength: 0.45·config.bloom·look.bloom.strengthScale·(0.8+0.35·openEnv+0.15·echoEnv-0.1·timelapseEnv), radius, threshold})`；`setGrade` 暗角随延时段 +0.05。
- **氛围档 `look`**：`natural` 恒等；`amber`（默认）vignette 0.30 / grain 0.03 / contrast 0.16 / sat 1.12 / shadowTint `#0c2420` / highlightTint `#ffe0b0` / bloom 阈值 0.72 半径 0.6 / 冷槽 `{sat 1.35, gain 0.72, shift [0.84,1.0,1.06]}` / 暖槽 `{sat 1.25, gain 1.05, shift [1.06,0.96,0.82]}` / backlightScale 1.15。`applyLook()` 经 `transformPalette()` 把 33 个色槽分别过 `tintDisplayColor` 后写回主体、光尘、亮缝、天幕，再 `setBackground/setFog`。
- **参数**：`dissolve`（0.7–1.4）、`dust`（0.3–1 → `setDensity`）、`shell`（0.6–1.3 乘 `shellOpacity`）、`speck`（0.4–2 乘 `speckGlow`）、`bloom`（0–2）、`look`（toggle，默认 true）。
- **指针轻拂**（母本 §4.10）：`renderer.domElement` 的 `pointermove` 把指针方向投到「过壳中心、垂直视线」的平面上，偏移收进壳半径 0.46；衰减 `pointerAmt = max(0, 1-(now-pointerAt)/800)`（reduced-motion ×0.5）。效果两处：光尘 `setPointer()` 把已成形粒子向指针拢（`gather = amt·formed·(1-0.7·arr)·smoothstep(0.42,0.05,dist)`，位移 ×0.55、点径 ×(1+0.35·gather)、alpha ×(1+0.5·gather)）；旧斑 `speckGlow + 0.32·pointerAmt`。世界点按壳根 z 倾角解析求逆进壳局部，不依赖上一帧矩阵；指针量只叠加，不进 `evaluateChrysalis`，暂停 / 回帧 / 闭环不受影响。
- **配乐与 cue**：`scores.ts` 新增 `CHRYSALIS_SECTIONS` 与两首曲目（主曲 D 小调 48 BPM 4/4 strings、副曲 A 小调 72 BPM 3/4 harp）；`CUE_LIST` 在 0.125 `chime`、0.5 `dew`、0.625 `petal`、0.9333 `dew`。

## 6. 与母本 / 技术转译的差异回写

| 项 | 母本 / 转译 | 实现 | 说明 |
| :--- | :--- | :--- | :--- |
| 指针交互 | §4.10 指针轻拂聚拢光尘、旧斑微亮（真实时钟衰减 0.8s） | 已实现：`cellDust.setPointer()` + 场景 `pointermove` + `speckGlow` 叠加 | 真实时钟衰减 0.8s，reduced-motion 减半；只叠加位移 / 亮度，不改解析进度 |
| cue 种类 | §4.9 bloom / tick | `dew` / `petal` | 平台 `SceneCueKind` 仅 `dew \| petal \| chime` 三种，取气质最近者 |
| 延时叶影 | §4.7 / §6 Act 8 叶影快扫、光转冷 | 叶背 shader 内 `uSweepAmt` 斜带 + `uCold`，无独立影带几何 | 效果等价，少一层透明几何 |
| 翅原基位置 | §7 胸节 x ±0.10、y 1.55–1.75 | 壳局部 x ±0.085、y 0.11 / 0.29（世界 y≈1.56 / 1.74），半径 0.03 | 按原型 P2 观感收小（原 0.035 读成 4 个亮点），仍在母本区间内 |
| 旧斑起点 | §7 腹中 (0.03, 1.00, 0.03) | 壳局部 `SPECK_START (0.03,-0.45,0.03)` → 世界 (0.03,1.00,0.03) | 同一位置，改为挂在壳根下的局部坐标 |
| 眼斑同心环 | 直径 0.22 / 0.15 / 0.09 / 0.06 | 半径 0.11 / 0.075 / 0.045 / 0.03 | 一致 |
| 高潮机位 | 封面取点 0.5625、四翅与瞳孔同框 | `wings` 镜 dolly 0.66→0.58 | 原 0.56→0.46 在 16:9 与竖屏都裁掉壳顶，已收 |
| 封面 | 0.5625（F1013） | `RATIO['chrysalis'] = 0.5625`，1440×1080 q88 | 一致 |

## 7. 踩坑与修正

1. **壳过亮像灯罩**：首轮壳色 `uShell` 全量叠加、内壁 `uOpacity 0.58`、壳内光系数偏大，整壳读成发光纸灯笼，虫影看不见。改为壳体色 ×0.5 + 暗部权重、alpha `0.26+0.46·fres+0.22·back`、内壁 ×0.42、壳内光系数减半；虫影才成为壳内深褐 C 形。
2. **4 处翅原基读成粉白圆点**：半径 0.035 + 片缩放 (1.15,0.8,0.45) + 高亮片元，像贴了 4 颗珍珠。改半径 0.03、片缩放 (1.0,0.72,0.42)、`col = uColor·(0.42+0.3·fres)`、`alpha = uReveal·(0.62+0.18·fres)`，成为「不发光的小片」。
3. **叶背读成线框网格**：初版主脉/侧脉过粗、侧脉等距笔直、`glow` 半径 1.15 过宽，整张叶背像坐标纸。重写叶脉：主脉 `exp(-(across/0.009)²)`、侧脉加 `sin(along·1.7)` 相位扰动并收窄可见范围、加 `mottle` 斑驳、`glow` 半径 1.45 且强度 ×0.45、`edgeFade = smoothstep(2.6,2.0,|x|)·smoothstep(1.3,0.9,|y|)` 把叶缘混入深色。
4. **叶背卵点像白点**：`MeshBasicMaterial` 原色 + opacity 1，比旧斑还亮。颜色 ×0.5、opacity `0.5·eggOpacity`。
5. **折拢翅被壳面挡住**：`FOLD_PHI 1.15` 时四翅贴在壳侧后方，正面只露一点边。改 `FOLD_PHI 0.85` 把四翅移到正面可见；翅膜整体 ×0.86 防止壳内过亮。
6. **光尘亮到裂壳后仍像星点**：`dustEnergy` 原在 0.8–0.865 才衰减，裂壳段壳内外都是金点。衰减窗改到 `0.6–0.655`，裂壳前光尘先退场。
7. **裂壳是一条贯穿全长的黑线**：`SHELL_FRAG` 只用 `uCrack` 判宽，亮缝推进时裂口已经全长张开。新增 `uCrackFront`（由场景传 `frame.seamProgress`），`front = smoothstep(uCrackFront+0.03, uCrackFront-0.05, arc)`，裂口随亮缝自胸背向壳顶推进；同时把亮缝光带加宽（`halfWidth 0.011`）、增亮（×2.1、alpha 0.6），高潮段 `shellInterior` 由 0.5 收到 0.38，避免壳内光洗白四翅。
8. **高潮帧裁顶（横竖屏都裁）**：`wings` 镜 dolly 0.56→0.46（≈1.5m）在 1080 宽下壳顶出画、竖屏更严重。dolly 收到 0.66→0.62→0.58（≈2.08→1.83m），整个蛹壳、悬丝、四翅与眼斑瞳孔同框。
9. **湿翅脉冷青像蜻蜓**：`uVeinYoung` 直接取 `dustVein`（经冷槽调色成冰蓝），湿翅阶段奶白膜上浮着青蓝脉线。改为 `mix(mix(uVeinYoung, uMembraneShade, 0.6), uVein, dry)` 把未硬化的软脉向膜色拉暖，湿高光也从 `(0.42,0.52,0.55)` 收到 `(0.5,0.5,0.44)`；`blue-probe` 实测偏蓝像素 15957 → 41。
10. **空壳坠落后壳内光悬在原位**：壳内光是 `seamLight` 的精灵，挂在壳根而非 `detachGroup`；`p≥0.875` 空壳坠落后 `shellInterior` 仍有 0.25，画面里留下一团悬空橙色光斑（p=0.875 / 0.90 两帧可见）。改为 `p<0.875` 时乘 `(1-smoothstep(0.83,0.875,p))`、`0.875–0.89` 为 0、`p≥0.89` 接 `succInterior`（与 `p=0` 的 0.12 基线相等）。
11. **湿皱翅像硬纸片碎片**：`aCrumple` 折痕 `sin(42dx+9dy)`、z 起伏 0.05 + 0.02，在展开前段呈锯齿硬片。折痕频率降到 28/7、z 收到 `0.028+0.012`，成为软皱的浅色翅芽。
12. **`createGradientDome` 调色板字段名不一致**：`ChrysalisPalette.dome` 是 `{top,mid,bottom,glow}`，天幕要 `{topColor,midColor,bottomColor,horizonGlow}`，直接传类型不过。加 `domePalette()` 映射，创建与 `setPalette` 共用。
13. **`gl_PointSize` 不能写死 `300/z`**：原型阶段发现不同视口/像素比下粒子大小跳变；改用 `uPxPerUnit = pixelHeight / (2·tan(fov/2))` 由相机与画布高度实时换算，并按 `max(1.6, …)` 兜底。
14. **封面脚本在本机跑不起来**：项目 `node_modules` 没有 `playwright-core`，从 WorkBuddy 工具目录链接后又因版本期望 chromium-1259 headless-shell 而失败。脚本加 `executablePath: process.env.CHROME_PATH || undefined`，用 `CHROME_PATH=<chromium-1255 chrome.exe>` 运行。
15. **开场虫影被描成亮金毛边**：`GRUB_FRAG` 的溶解前沿 `edgeGlow = keep·(1-keep)·4` 在 `uDissolve=0` 时仍沿尾端颗粒边界亮起，加轮廓光 0.25，开场读成「金色乱线勾的 C」。改为 `keep = uDissolve<=0 ? 1 : …`、`edgeGlow × smoothstep(0,0.05,uDissolve)`，轮廓光降到 0.16（硬化段仍 0.5）；开场变成干净的深褐 C 形，溶解时尾端才亮边。
16. **4 处翅原基读成白色杏仁片**：淡青 `#bfe0e6` 经冷槽调色后亮度仍高、alpha 0.62，在琥珀壳上像 4 片白药片。片元压到 `col·(0.34+0.26·fres)`、`alpha 0.52+0.16·fres`，并把三套配色的 primordia 加深到 `#8fd2dc / #9fd6e4 / #9ccbe8`；开场读成不发光的小青片，高潮前（0.42–0.47）照常融回翅根。
17. **指针量不能进解析包络**：`pointerAmt` 由 `performance.now()` 驱动，若写进 `evaluateChrysalis` 会破坏暂停 / 回帧 / 闭环的纯函数性。只在 `applyFrame` 里作为加性项叠加（光尘位移 / 亮度、`speckGlow`），`dispose()` 重置 `pointerAt`，`pointerleave` 立即归零。

## 8. 验证

| 项 | 命令 / 方式 | 结果 |
| :--- | :--- | :--- |
| 类型检查 | `npm run typecheck` | 通过 |
| 生产构建 | `npm run build` | 通过，`dist/assets/chrysalis-*.js` 46.47 kB（gzip 16.12 kB） |
| 文件规模 | `wc -l` | 主体 10 文件 1834 行（最大 `shaders.ts` 385）；效果 445 行（`cellDust.ts` 253）；场景 5 文件 1274 行（`index.ts` 475，已超 400 软上限，低于 600 硬上限）；无生成数据文件 |
| 指针轻拂 | `node D:/tmp/chrys-pointer.mjs 0.30` / `0.02`（未拂 / 拂后 150ms / 松手 1.4s 三帧） | 光尘向指针聚拢并提亮、旧斑微亮；松手 1.4s 后与未拂帧一致；无控制台报错 |
| 分幕取帧 | `node D:/tmp/scene-shot.mjs chrysalis <dir> <p…>` | 7 轮共 35+ 帧：开场 / 溶解中 / 漩涡 / 翅面 / 高潮 / 裂壳 / 羽化 / 定色 / 回响 / 起飞 / 坠落 / 新幼虫 / 归位 |
| 闭环端点 | p=0.001 与 p=0.999 截图 `img-diff` | mean 0.249 / max 136 / changed 0.59% / big 0.04%（差值来自呼吸运镜与 0.06s 相位，无结构跳变） |
| 竖屏 | `scene-shot … 1080x1440` 0.02 / 0.5625 / 0.8122 / 0.95 | 悬蛹、四翅与眼斑瞳孔、回响、新蛹四帧均完整入画 |
| 封面 | `CHROME_PATH=… ONLY=chrysalis BASE_URL=http://localhost:3009 node scripts/capture-covers.mjs` | `effect_chrysalis_cover.jpg` 1440×1080 q88，无 HUD |
| 偏色探针 | `D:/tmp/blue-probe.mjs` | 湿翅帧偏蓝像素 15957 → 41；高潮帧 0 |
| 控制台 | 取帧脚本收集 error / pageerror | 无本场景报错 |

## 9. 验收对照（母本 §9）

1. **30s 能说出故事** —— 达成（逐帧序列：悬蛹 → 尾先溶 → 漩涡 → 成脉归位 → 空壳有翅 → 裂壳 → 展翅定色 → 掠卵出画 → 空壳坠落 → 新幼虫化蛹）。
2. **开场静态可读** —— 达成（p=0.001 / 0.02：琥珀壳、深褐 C 形虫影、4 处淡青原基不发光、唯一暖点旧斑、悬丝、叶背卵点与斜向叶脉同时可辨）。
3. **第一次释放可读** —— 达成（p=0.15：虫影尾端被溶解纹吃掉，金尘从尾端边缘溢出；4 原基与旧斑在波前经过时不动）。
4. **中段结构可辨** —— 达成（p=0.30 光尘成柱、翅脉自原基抽出；p=0.4378 翅面由线变面；p=0.50 / 0.5625 四翅贴壁完整）。
5. **高潮是关系而非亮度峰值** —— 达成（p=0.5625：壳内旧我全空、四翅贴壁、旧斑落成眼斑亮瞳三者同框，壳内光 0.38 克制）。
6. **回收完整** —— 达成（旧斑仅 1 粒、经 `speckPositionAt` 入位；光尘 1200 粒固定、裂壳前退场；空壳坠落由 `wobble→fallU` 接在起飞后）。
7. **回响比开场亮一档** —— 达成（p=0.8122：翅全开、眼斑与瞳孔最亮、旧斑即瞳孔可读；随后 `echoEnv` 收敛）。
8. **结尾逐项相等** —— 达成（p=0.975 与 p=0.02 同形同位；p=0.001 / 0.999 像素差 mean 0.249）。
9. **竖屏** —— 达成（见 §8）。
10. **禁止项** —— 达成（无彩虹蝶翼、无霓虹粉紫、无十字星芒、无水面倒影；成蝶翅为奶白 + 深褐脉 + 黄黑眼斑）。
11. **羽化段真实** —— 达成（p=0.66 皱缩 34% → p=0.6833 展开中 → p=0.75 全开湿亮 → p=0.8122 定色哑光）。
12. **旧斑不是特效** —— 达成（p=0.001 腹中暖点、p=0.30 被漩涡带离、p=0.5625 成瞳核、p=0.8122 瞳孔最亮）。
13. **Act 8 可读为延时摄影** —— 达成（p=0.90：叶影斜带 `uSweepAmt`、`uCold` 冷光、卵点 `eggOpacity` 减 75%，新幼虫沿旧丝挂成 J 形；p=0.9333 新蛹成形、p=0.975 归位）。
14. **现实依据** —— 达成（翅原基不参与溶解，翅脉从原基抽出；溶解是虫影自身颗粒崩散，不是叠一层粒子）。

**已知取舍**：成蝶起飞时下压翅风对空壳的物理耦合用时间包络近似（`wobble` 起于 0.83、`fallU` 起于 0.875，与首振 0.8167 对齐）；cue 用平台仅有的 `dew / petal / chime` 近似母本 §4.9 的 bloom / tick；指针轻拂只作用于光尘与旧斑，不改变壳内光与翅（母本 §4.10 只要求这两项）。

## 10. 氛围感深化（v1.3，导演视角六轮迭代）

按 `docs/guides/42-atmosphere-look.md` 的「暗部占比 / 主色相集中 / 光比 / 介质」四项量化，从「平涂暖壳 + 黑虚空」重做为「暗调叶背透光 + 单一暖绿光路」的电影画面。全部改动只作用于视觉层（配色、着色器、介质、运镜、look），叙事通道与闭环结构不变。

### 10.1 四层光路重构
- **叶背（主体底板）**：`buildLeafGeometry` 从 5.2×2.6 扩到 7.2×4.2，各机位（含开场推近）整幅落在叶背上、不留纯黑虚空；`LEAF_FRAG` 重写为「叶肉斑驳 + 逆光羽状脉 + 壳后透光池」。叶脉只作 `reach` 范围与 `uBacklight` 调制、向叶缘淡出，杜绝横贯全屏的青绿激光网格；叶缘 `edgeFade` 混向提亮后的 `uDeep` 而非死黑。
- **光池（避开 ACES 橄榄绿）**：暖色加法叠青绿叶肉会被 ACES 推成橄榄黄绿（docs/42 铁律）。最终方案是「叶背透光」而非「盖一层白雾」：先用 `mix` 把青绿叶肉压向暖白 `mix(uWarm, vec3(1.0), 0.55)`、再叠暖白透光增益，保留叶脉与叶肉纹理；`uBackPos` 对准壳后略下。
- **壳与虫影**：壳恢复半透（`alpha = uOpacity·(0.42+0.42·fres+0.22·back)` 一线）、背光透射收窄；虫影改回深褐 C 形剪影，4 处原基缩片并压暗（不再像「眼睛」或「笑脸」），腹中旧斑维持唯一暖点。
- **介质与后期**：新增 `createSoftGlow` 叶—壳间散射光晕（`haze`）+ `createGradientDome` 天幕，`look` 补 `backlightScale / moteScale / hazeScale / fogDensity` 单一入口；`setFog(active.fog, look.fogDensity)` 走 look，保证 natural 逐项恒等。

### 10.2 量化验收（六轮收敛）
| 帧 | meanLuma | darkPct | 主色相（琥珀/青绿） | 观感 |
| :--- | :--- | :--- | :--- | :--- |
| 开场 p=0.02 | 0.077 | 76.1% | 30% / 30% | 暗调、叶脉与透光池可读、壳半透、虫影深褐 |
| 漩涡 p=0.34 | 0.183 | 44.8% | 31% / 26% | 中段从过亮收回，暗部保留 |
| 高潮 p=0.5625 | 0.195 | 43.5% | 25% / 22% | 折翅与眼斑亮瞳同框，光池不洗白 |
| 回响 p=0.8122 | 0.098 | 72.3% | 4% / 31% | 成蝶与卵点、暗部协调 |

迭代中暴露并修正的导演级问题：①首轮整体过曝成「白昼绿叶」（meanLuma 0.455 / darkPct 8.6%）→ 压环境回暗调；②叶脉成青绿激光网格 → 脉限 `reach`、加相位扰动、淡出叶缘；③光池在青底上被 ACES 推成橄榄黄绿 → 暖白 `mix` 透光；④第五版盖白雾洗掉叶脉 → 改「叶背透光」增益；⑤中段落点偏亮洗掉暗部 → 收 `backlight`/`shellInterior`/`haze` 包络。

### 10.3 闭环与开关回归
- **闭环坑**：压 `backlight` 包络时把衰减项写成 `-0.4`，导致 p=0 为 0.42、p=1 为 0.25（差 0.17）。改为 `-0.23`（等于两段抬升 0.13+0.1 之和），p=0 与 p=1 逐项相等；`img-diff` p=0 vs p=0.999 从 mean 3.453 / changed 22.59% 收敛到 mean 1.073 / changed 1.35%（余量来自呼吸运镜与 0.03s 相位）。
- **look 开关**：`氛围调色`（默认开 = amber / 关 = natural）实测 p=0.34 关 meanLuma 0.213 / darkPct 30.4%（写实），开 meanLuma 0.173 / darkPct 47.9%（琥珀暮色），色相从单一绿转向琥珀+青绿双主色，无异常。
- **封面**：`effect_chrysalis_cover.jpg` 已重取（0.5625，meanLuma 0.192 / darkPct 44.5%），同步 `public/` 与 `dist/`。
- **验证**：`npm run typecheck` / `npm run build` 通过；运镜 `rest` 首键与 `return` 末键同为 `dolly 0.86 / orbit 0 / elevation 0 / roll 0.2 / target [0,0,0]`。

### 10.4 叶背几何：矩形 → 卵状叶片（v1.4）
拉远机位下原 `PlaneGeometry(7.2, 4.8)` + 矩形 `edgeFade` 会露出方形边界，读作「一块方形绿板」而非「一片叶子」。改为真实叶片轮廓：
- **几何**（`geometry.ts`）：`buildLeafGeometry()` 返回参数化 `BufferGeometry`，长轴沿 `LEAF_DIR=(0.86,0.5)`（与 `LEAF_FRAG` 主脉同向），叶廓 `sin(π·t^0.78)^0.85`（最宽在叶基起 41%，两端收尖，长 8.4 / 宽 5.2），中脉弯曲与着色器 `curve` 同式；顶点属性 `aMargin = 1−|v|`（叶缘 0 / 主脉 1）。
- **着色**（`shaders.ts`）：`LEAF_VERT` 传 `vMargin`；`LEAF_FRAG` 的 `edgeFade` 由矩形 `abs(p.x)/abs(p.y)` 改为沿真实叶缘 `smoothstep(0,0.16,vMargin)·endFade`，杜绝方形硬边；新增叶缘逆光细边 `rimBand` 托出完整卵状叶廓；`reach` 由圆形高斯改为沿叶长/短轴铺开、加 `blade` 底值让叶肉在叶缘与光池间连续（不再空心）；光池 `glow` 略沿长轴拉长，读作「光透过叶肉」。
- **介质**（`softGlow.ts`）：新增可选 `radialEdge`（默认 false 不影响其他场景），`chrysalis-haze` 开启后柔光片沿圆形径向淡出，避免加法柔光片露出方形边；`dome` 地平辉光 `0.45→0.18` 压掉拉远时左右两条抢镜绿带。
- **验收**：隔离确认方形边界来自叶背几何/着色而非 haze 或浮尘；开场 darkPct 75.2% / meanLuma 0.082、封面 darkPct 44.6%，与 v1.3 暗调一致；闭环 p=0 vs p=0.999 mean 1.159 / changed 1.44%；封面重取并同步 `public/` 与 `dist/`。

## 11. 蝴蝶生物结构重建（v1.5，按 6 点要求 + 真实鳞翅目形态）

此前成蝶翅面是「两对细长椭圆 + 手抄几条贝塞尔脉」，蝶身仅一坨深色体块、无触角/复眼/翅基关节，翅膀像贴在身体两侧而非长在胸上。按用户 6 点要求重做生物结构，**保留三态顶点属性（`aFolded / aCrumple / position`）与光尘/旧斑叙事契约**，只升级形态。

### 11.1 六点要求与落实
1. **四翅 + 前后翅连接位置**：`WING_SPECS` 明确 `fore.root=[0.045,0.105]`、`hind.root=[0.045,-0.06]`，前翅下缘压到 `y≈0.045` 与后翅前缘搭接；中胸两侧新增 `tegula` 翅基关节（`aPart=6`），四翅由胸侧长出而非贴片。
2. **前翅恢复三角形轮廓**：`FORE_ANCHORS` 改圆角三角形——前缘（costa）拱起、顶角圆钝 `[0.585,0.295]`、外缘略内凹、内缘较直、臀角明显，长宽比约 1.6，不再像细长羽毛。
3. **后翅眼斑强化**：`WING_FRAG` 由单色同心圈改为真实蛱蝶四层结构（白焦点 → 内黑盘 → 黄/虹膜环 → 外黑环 + 奶油外晕，`uEyespot>0.5` 仅后翅），叠角向扰动与鳞粉齿边；`HIND_ANCHORS` 更短更圆、外缘轻微波浪（scalloped）。
4. **头/胸/腹分明**：`buildBodyGeometry()` 重建为粗壮绒毛中胸（`aPart=0`）+ 头（`1`）+ 10 节渐细腹（`2`）+ 两侧大复眼（`3`）+ 三对分节足（`5`）+ 虹吸口器（`6`）；`BODY_VERT/FRAG` 用 `aPart` 区分绒毛、分节与光泽。
5. **弯曲棒状触角**：`buildSweptTube` 建 5 点外弧上扬触角（`aPart=4`），末端 `smoothstep(0.66,0.94,s)` 棒状膨大。
6. **翅—身合理连接**：`tegula` 覆在前/后翅根与中胸之间，配合翅根搭接，消除「翅膀悬空贴片」。

### 11.2 脉序单一真源与真实形态依据
- `wings.ts` 的 `FORE_VEINS/FORE_BRANCHES`、`HIND_VEINS/HIND_BRANCHES` 按修改版 Comstock-Needham 系统重建：R 与 M/Cu 主干围出长而无脉的**盘室（discal cell）**，远端 `discocellular` 横脉闭合后再分出 R3–5 / M1–3 / CuA1 / 臀脉；后翅脉退化、更短更圆（heteroneurous）。同一份数据既驱动 `buildCellSlots()` 的 1200 粒光尘槽位，又由 `buildVeinGLSL(kind)` 注入 `WING_FRAG` 的 `// __VEIN_GLSL__`，杜绝两处手抄漂移。
- **外部来源与借鉴边界**（`reference-research.md`）：
  - Britannica《Lepidoptera – Form and Function》（`britannica.com/animal/Lepidoptera/Form-and-function`）：借鉴脉序命名与盘室/异脉（heteroneurous）结构、棒状触角、大复眼、虹吸口器、3 对足的**生物结构关系**；未照抄任何几何或纹理。
  - SpringerPlus 2016《Focusing on butterfly eyespot focus》：借鉴蛱蝶眼斑由内到外的**四层色环顺序**（中央白焦点 → 内黑盘 → 浅色/黄色环 → 外黑环）；环半径与配色由本项目色板和叙事（旧斑入瞳）自定。
  - 全网未找到可直接复用且满足「三态折拢/皱缩/展开 + 光尘槽位 + 旧斑入瞳 + 闭环」契约的现成 three.js 蝴蝶模型，因此在已验证的参数化框架内按真实形态机制升级（`skills/threejs-procedural-art/references/object-anatomy.md`：部件层级、比例优于面数、平片不是完整结构）。

### 11.3 踩坑与修正（v1.5）
- **复眼白点**：`BODY_FRAG` 复眼 `gloss*0.55` 叠在近黑的 `uBody(#3a2c1e)` 上反差过强，读作「瞪白眼」。改为指数 `18→34`、系数 `0.55→0.2`，复眼底色 `mix(uBody,uRim,0.18)` 掺暖褐、shade 抬到 `0.62+0.38·ndv`，收敛为湿润小反光。
- **旧斑偏离眼斑中心（根因）**：`choreography.ts` 的 `SPECK_END_BFLY` 来自 `eyespotFoldedLocal()`（壳内**折拢态**眼斑落点），但出壳后翅面经 `WING_VERT` 的 `folded→crumple→expanded→flap` 展开，旧斑却停在折拢坐标，展开态下偏到眼斑一侧。修复：在 `wings.ts` 新增 `eyespotCenterAt(unfold,expand,flap)`，逐字复刻 `WING_VERT` 的三态混合与绕翅根 flap 旋转；`speckPositionAt(p,unfold,expand,flap)` 在入位后（`p≥0.4833`）直接钉在该实时坐标，`unfold=expand=flap=0` 时恒等于原 `SPECK_END_BFLY`，入位弧线保持连续。实测 p=0.75/0.78/0.8122/0.83/0.84 旧斑始终精确落在后翅眼斑白焦点中央。
- **GLSL 注入语法**：`// __VEIN_GLSL__` 占位符须独占一行，若与中文注释同行，替换后最后一条 GLSL 语句后接中文注释会触发 `ERROR: '?' : syntax error`。
- **闭环 / 验证**：`npm run typecheck` / `npm run build` 通过；闭环 p=0 vs p=0.999 `mean 1.181 / changed 1.42%`（与 v1.4 一致，余量来自真实时钟浮尘与 JPEG 压缩）；封面（0.5625）重取并同步 `public/` 与 `dist/`。
