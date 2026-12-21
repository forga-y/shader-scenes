# 16 · 记忆之树 · 30 秒八镜头分镜与效果图层库（第四轮 · 已实施）

> 承接 `docs/15`（v3 电影化改版）。这一轮解决两个问题：
> 1. 12 秒单镜到底太短、没有剪辑语言（镜头切换 / 变焦 / 多角度）；
> 2. 场景缺氛围层，而氛围层当时长在 `scenes/memory-tree/` 里，别的场景用不上。
>
> 结论：**镜头语言进引擎（`CameraMove.shots`），氛围层进 `src/effects/`（`EffectLayer`），
> 场景只保留编排与属于这棵树本身的场主体着色器。**

---

## 1. 从长镜头到剪辑台

v3 是一条 12 秒连续跟拍：一条样条、四个阶段、一个机位连续运动。它证明了"圆管能量丝 + 光叶 + 倒影"
这套视觉成立，但作为一件 30 秒的作品：

- 一个镜头装不下"沉睡 → 醒来 → 共鸣 → 沉回"的完整叙事弧；
- 没有硬切就没有节奏，观众感受不到"时间被剪过"；
- 没有变焦（焦段变化）与俯仰/滚转变化，画面始终是同一种"观察者站在水边"的视角。

v4 把时间轴定为 **30 秒 / 8 镜头 / 每镜 3.75 秒**，并与配乐对齐：
64 BPM 4/4 的一小节 = 3.75s，96 BPM 3/4 的两小节 = 3.75s。每镜正好一个音乐单位。

## 2. 分镜表（数值按真实几何校核）

基准：`baseTarget = [0, 2.55, 0]`、基准距离 10.2、基准 FOV 42°、水面 y = −1.07、树高 5.68（冠顶）。
`dolly` 乘基准距离（<1 推近），`orbit` / `elevation` 是叠加到球坐标上的角度（度），
`zoom` 乘 FOV（<1 长焦收窄、>1 广角），`target` 是叠加到基准目标上的偏移。

| # | 时间 | 镜头 | 运动 | dolly | orbit | elev | zoom | target 偏移 | 画面任务 |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S1 | 0–3.75s | 静水定场 | 缓推 + 微升 | 1.30→1.18 | −17→−12° | 2.5→5° | 1.07→1.03 | [−1.55,−0.35]→[−1.15,−0.5] | 大远景：冷蓝霜络树偏右三分线，火种在根尖，水面与倒影入画（水线 78%→81%） |
| S2 | 3.75–7.5s | 火种微距 | 滑轨推进 + 变焦眩晕 | 0.50→0.40 | −26→−14° | −4→−1° | 0.94→1.08 | [−0.35,−2.42]→[−0.15,−2.35] | 贴水仰拍火种（机位离水 0.84→1.20），推近同时拉广，根须在前景展开，暖光开始在主干上爬升 |
| S3 | 7.5–11.25s | 根脉上行 | 跟拍升降 + 绕行 | 0.58→0.52 | −8→+12° | −2→6° | 1.02→0.98 | [0.05,−1.35]→[0,−0.55] | 镜头随光带沿主干抬升（机位 0.99→2.55），20° 绕行让前后枝产生视差，琥珀波前扫过主干与主枝 |
| S4 | 11.25–15s | 枝桠穿行 | 近景横移 + 长焦 | 0.62→0.54 | 20→34° | 8→5° | 0.92→1.00 | [0.15,0.35]→[0.1,0.55] | 贴进冠层下缘：枝条扫过镜头，长焦压缩前后枝，看见"枝干是圆的"，金色光叶成团点亮 |
| S5 | 15–18.75s | 冠下仰望 | 仰拍环绕 | 0.80→0.74 | 38→52° | −12→−10° | 0.95→0.98 | [0,1.55]→[0,1.75] | 从冠层下缘仰望金色叶团（机位 2.40→2.99），波前抵达冠梢，整片冠层刚好全亮 |
| S6 | 18.75–22.5s | 冠层共鸣 | 拉远 + 反向环绕 | 0.88→1.08 | 46→22° | 4→7° | 0.96→1.00 | [0,0.55]→[0,0.05] | 冠层完全点亮，镜头后撤露出整片冠幅、飘落光粒与萤火 |
| S7 | 22.5–26.25s | 英雄全景 | 缓降 + 微推（停留） | 1.24→1.20 | 14→6° | 9→7.6° | 1.00→1.02 | [0,−1.12]→[0,−1.10] | 海报帧：冠顶距画幅顶 3–4%，水线 75%，倒影占下部约 22% |
| S8 | 26.25–30s | 俯视水镜 | 高机位俯瞰 → 升起拉远归位 | 1.10→1.30 | 2→−17° | 30→2.5° | 0.98→1.07 | [0,−2.20]→[−1.55,−0.35] | 从 5.96 高度俯瞰水面与完整倒影，后半段一切沉回霜络与火种，落幅 = S1 起幅，硬切回环 |

校核：所有机位都在水面上方（最低 S2 起幅 +0.84）；S1 起幅 = S8 落幅，循环点是一次干净的硬切。
次级呼吸：8 个整数周期（每镜一次），叠加在关键帧之上，首尾速度连续。

## 3. 引擎：镜头系统（`CameraShot`）

### 3.1 契约

`src/types/scene.ts`：

```ts
export type CameraShotEase = 'linear' | 'in' | 'out' | 'inOut';

export interface CameraShot {
  id?: string;
  from: number;              // 时间轴归一化起点（含）
  to: number;                // 时间轴归一化终点（不含）
  keys: CameraMoveKey[];     // 镜头内局部关键帧，at ∈ [0,1]
  ease?: CameraShotEase;     // 局部时间重映射，默认 linear
  breathe?: CameraMoveBreathe | null; // null = 本镜关闭呼吸
}

export interface CameraMove {
  keys?: CameraMoveKey[];    // 旧：整条周期样条（保留兼容）
  shots?: CameraShot[];      // 新：分镜（优先）
  breathe?: CameraMoveBreathe;
}
```

### 3.2 采样（`src/engine/cameraMove.ts`）

- `compileShots` 为每镜编译一条**非周期**三次 Hermite：两端切线为 0（起停柔和），中间节点用中心差分。
- 采样：按 `progress` 找 `from <= p < to` 的镜头（越界取最近），`local = (p - from) / (to - from)`，
  经 `ease` 后取局部样条；`CameraMoveSample.shotIndex` 记录当前镜号（连续运镜为 0）。
- 没有 `shots` 时走旧周期样条，行为不变。
- 关键帧缺失的 `dolly/orbit/elevation/zoom/roll/target` 分量沿用 v3 的归一化补齐规则。

### 3.3 硬切（`src/engine/CameraController.ts`）

`CameraController` 的阻尼插值原本用于"切预设时滑过去"。分镜之间必须是**硬切**，所以：

- 采样结果 `shotIndex` 与上一帧不同时，置 `isTransitioning = false`（跳过阻尼，直接落到目标机位）；
- `onControlStart`（用户拖拽接管）、`setCameraMove`、`setAutoDrift`、`snapToPreset`、`transitionToPreset`
  以及非编排态都重置 `lastShotIndex = -1`，保证"恢复自动运镜后的第一帧"不被误判为切镜。

### 3.4 场景侧

`scenes/memory-tree/cameraMove.ts` 只导出纯数据 `MEMORY_TREE_CAMERA_MOVE`；
`getCameraMove()` 返回它。引擎不认识记忆之树，任何场景声明 `shots` 就能获得同样的剪辑语言。

## 4. 效果图层库（`src/effects/`）

### 4.1 两种效果形态

| 形态 | 何时用 | 契约 |
| :--- | :--- | :--- |
| `Effect`（舞台型） | 接管后处理 / 渲染器状态的整套效果，如夜景舞台 | `attach(...)` / `update(...)` / `dispose()`，由场景在 init 里挂一次 |
| `EffectLayer<T>`（图层型） | 产出一个 `Object3D`，场景决定挂在哪、给多少能量 | `object`、`update({ elapsed, progress, energy, camera })`、可选 `setColor` / `setColors`、`dispose()` |

**归属判据：能被第二个场景原样复用（只改参数）的才进 `effects/`。**
"属于这棵树本身"的着色器（能量丝、光叶、冠层雾、火种）留在 `scenes/memory-tree/materials.ts`。

### 4.2 本轮落到 `effects/` 的图层

| 文件 | 导出 | 职责 | 可复用场景 |
| :--- | :--- | :--- | :--- |
| `atmosphere/waterSurface.ts` | `createWaterSurface` | 水平面片 + 池光 + 低频水纹 + 被水纹打碎的周期涟漪环 | 记忆之树、牡丹水盆、梅雨水面、任何"有水的夜景" |
| `atmosphere/waterMirror.ts` | `createWaterMirror` | 把任意发光体（mesh / points）克隆为沿水面翻转、压缩纵深、共享 uniform 的倒影 | 任何"水上有发光主体"的场景 |
| `atmosphere/lightShafts.ts` | `createLightShafts` | 斜向月光带 + 月晕 + 雾霭 | 夜景、窗光、林间光柱 |
| `atmosphere/mistBank.ts` | `createMistBank` | 贴地 / 贴水的漂移雾带（3 层值噪声 fbm，圆周相位无缝循环） | 水雾、地面薄雾 |
| `atmosphere/softGlow.ts` | `createSoftGlow` | 面向相机的柔光晕（核心 + 雾状外晕） | 任何需要"基部光晕 / 光池"的主体 |
| `atmosphere/ambientHaze.ts` | `createAmbientHaze` | 包裹主体的稀疏大软点体积雾（极低 alpha） | 任何需要"空气有厚度"的场景 |
| `particles/fallingMotes.ts` | `createFallingMotes` | 解析求值的飘落光粒（整数倍频速度，seek / 循环无缝） | 落花、雪、余烬、光尘 |
| `particles/fireflies.ts` | `createFireflies` | 浮游萤火 + 水面浮尘（共享 `uMirrorY / uMirrorEnergy`，可被倒影） | 夜景、林间、庭院 |

`effects/index.ts` 是唯一出口；场景只从 `../../effects` 导入，不直接摸子目录。

### 4.3 镜像约定（写进着色器的三个 uniform）

倒影图层不认识具体材质，只做两件事：克隆材质、覆盖三个 uniform。

- `uMirrorY`：水面世界高度；着色器用它做渐隐（`smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, worldY)`）；
  本体材质设 `-1e3`（恒为 1，行为不变）。
- `uMirrorEnergy`：倒影能量倍率（本体为 1）。
- `uDepthFade`：镜像设 0（倒影不是"更远的物体"）。

任何新的场主体着色器只要接受这三个 uniform（并有默认值），就自动可被 `createWaterMirror` 镜像。

### 4.4 场景侧编排（`scenes/memory-tree/index.ts`）

- 场主体：`buildTree` → 能量丝、冠层雾点、光叶、火种；
- 氛围层：水面、镜像、月光束、薄雾、柔光晕、氛围雾、飘落光粒、萤火、夜景舞台；
- 叙事包络（全部 `progress` 解析求值，`0` 与 `1` 同值，循环无缝）：
  `wake / sleep / awake / resonance / ignite / fieldIgnite / filamentIgnite / seedFade`；
- 每层只拿到一个 `energy`（或颜色），不知道叙事，也不知道镜头。

## 5. 这一轮踩到并修掉的问题（按发现顺序）

### 5.1 定场镜头里"整棵树不见了"

S1 大远景（距离约 13.3）里，树是加法混合的细线：屏幕上线宽不足 1px，抗锯齿与 JPEG 色度抽样
把它平均成 0。第一版只做了"月光轮廓"（`rim = pow(1-ndv, 2.6)`）且乘了 `coreMix`——
`coreMix` 正是"只让管芯亮"的因子，乘上去等于把轮廓光又收回了管芯，屏幕上只剩主干中线一条细线。

修复（三件事缺一不可）：

1. **霜络不乘 `coreMix`**：掠射边缘 `rim` 独立成项，管身用 `coreMix` 保持圆管截面；
2. **管身也要有冷色**：只给边缘，主干读成空心描边；加 `coreMix * 0.50` 的冷色管身，主干才是"被月光照着的霜柱"；
3. **远景能量补偿**：`rimBoost = clamp(uCenterDist / 6, 0.85, 2.6)`，近景几乎不变，远景把细线的能量补回来。

霜络权重 `dormant = 1 - smoothstep(0.38, 0.90, uIgnite)`：树未醒时满强度，暖光上行时退场。

### 5.2 琥珀波前读成"粉白灰"

加法混合下，冷青基色（`veinColor 0x2f93b3` 线性 B≈0.45）与暖金波前叠加，
R 被提起来的同时 B 也被冷色垫高，再经 ACES 与阴影青色偏移，结果是一片粉白灰。
逐通道探针确认后加 **让位因子**：

```glsl
float wave = 1.0 - 0.78 * clamp(band, 0.0, 1.0);
// 基色、霜络乘 wave；波前自身 pulse * band * twigDamp * 1.10
```

波前经过之处只留暖色，这才读得出"一道金色光带扫过主干"。

### 5.3 波前起点太靠前，"上行"无路可走

v4 初版 `uPulseHead = (progress + 0.16) / 0.82`，S1 开头波前已在 flow 0.27（主枝）。
按真实几何实测 flow→高度：根 0–0.2（y −0.99…0.17）、主干 0.2–0.5（y 0.3…2.6）、
主枝 0.5–0.6（y 2.1…3.3）、冠层 0.6–1.0（y 2.8…5.68）。
改成 `uPulseHead = progress / 0.62`：根尖出发，S5 末抵达冠梢（flow 1），
与冠层 `ignite` 包络（0.14→0.66 走完）在同一时刻收束。

### 5.4 涟漪环在俯视机位读成"画上去的椭圆"

`waterSurface.ts` 的环是解析高斯环，俯视时是一条完整、均匀的细亮线。
修复：环宽 0.085→0.12、副环加宽，并用水纹 `ripple` 调制（`ringGlint = 0.40 + 0.60 * smoothstep(0.34, 0.86, ripple)`），
真实水面的波纹只在迎光侧反光。

### 5.5 其他（沿用 v3 的修正）

- 火种点径 34+12 → 16+6、falloff 2.4 → 3.2、数量 140 → 320：从"爆米花圆片"变成一团有呼吸的火；
- `ignite` 起点 0.46 → 0.14：S4 枝桠穿行与 S5 仰望时冠层已经点亮，不再出现"两镜全黑"。

## 6. 配乐与镜头对齐

`src/audio/music/scores.ts`：

- 新增 `TREE_SECTIONS`：8 段，区间与 8 镜完全相同（0 / 0.125 / 0.25 / … / 0.875–1.0），
  能量 0.24 → 0.44 → 0.58 → 0.66 → 0.78 → 0.90 → 1.00 → 0.50；
- `memory-tree`（64 BPM 4/4，1 小节 = 3.75s）与 `memory-tree-lullaby`（96 BPM 3/4，2 小节 = 3.75s）共用这 8 段；
- 段落边界与镜头硬切落在同一个 `progress` 上，换镜即换乐句。

## 7. 验收与复现

```bash
npm run typecheck
npm run build
# 八镜定格（开发服务器 3009）
BASE_URL=http://localhost:3009 ROUTE=memory-tree \
  RATIOS=0.06,0.185,0.31,0.44,0.56,0.69,0.8,0.9 TAG=v4final \
  node C:/Users/glauy/AppData/Local/Temp/pwshot/shot.mjs
```

截图判读（v4final）：

- S1 0.06：冷蓝霜络树（干、枝、冠、根）+ 根尖火种 + 完整倒影，树偏右三分线；
- S2 0.185：火种微距，冷色主干在火种上方，暖光开始沿主干爬升；
- S3 0.31：主干与主枝上的琥珀波前清晰可读，前后枝有视差；
- S4 0.44：枝桠近景 + 成团金色光叶；
- S5 0.56：仰望满冠金叶；
- S6 0.69：冠层共鸣 + 飘落光粒；
- S7 0.8：英雄全景，金色冠层 + 水面 + 倒影；
- S8 0.9：俯视水镜，水纹与倒影完整入画；
- S8 0.97：回到霜络 + 火种，与 S1 同态，硬切回环无跳变。

## 8. 第五轮：岩洲与水平面（v5）

### 8.1 问题

v4 的树是"浮在水面上"的：根尖悬空、火种悬在半空，水面只是一张极淡的池光面片，
低机位远景里几乎读不到水平面。两件事必须同时解决——树要**长在地上**，水要**读得出是水面**。

### 8.2 岩洲（`src/scenes/memory-tree/ground.ts`）

- 新增 `MEMORY_TREE_ISLAND = { topY: -0.10, waterY: -0.38, radius: 2.0 }`，
  洲面高度 `islandHeight(x, z)` 由根生成（`ground:` 回调）与洲体网格**共用**，根才真正贴着坡面走；
- 岸线 `shoreline(a)` 三个谐波：`1 + 0.13 sin(3a+0.7) + 0.08 sin(5a+2.1) + 0.05 sin(9a+4.0)`，
  无对称轴；`waterSurface` 的环岸光晕用同一组系数（`SHORE_WOBBLE`），改一处要同步另一处；
- **平顶岩台**：`drop = smoothstep(0.55, 1.0, u)`，`topY - rise * pow(drop, 1.5) + collar + rough`。
  `u < 0.55` 是几乎水平的台面，之后才向水面跌落；圆丘 / 圆缓土坡在低机位下都会读成"沙丘 / 山包挡路"，
  平顶台地在侧视里才是一条低矮的暗色岩板，树像长在湖心礁上；
- 根颈土包 `0.115 * exp(-r²·1.6)`，只把主干基部（y = 0）包住；土石起伏幅度 0.02 / 0.01，保证根仍贴地；
- 网格极坐标 30 环 × 96 扇区，径向只到 1.04 倍岸线半径就停——水面是加法混合、不遮挡下方几何，
  水下裙边留长了会整片透出来，读成"洲下面还有一个洲"；`renderOrder = -3`，不透明 + 写深度，
  埋进土里的根与水面在洲下的部分被它自然遮住；
- 材质是**剪影体**不是 PBR 地形：通体近黑 `0x070d11`，只留三层光——
  1. 月光岸线：`moonSide = smoothstep(0.05, 0.85, N.x·0.50 − N.z·0.86)`（月亮在 +x / −z），
     `moon = pow(1 − ndv, 3.2) · (0.30 + 0.70·moonSide)`；
  2. 水线湿边：`shoreLine = exp(-((y − uWaterY)/0.035)²)`，压暗 `mix(1, 0.45, wet)` 之后叠加，
     冷色月光、近火种处 `mix(uRim, uEmberColor, emberNear)` 转暖；
  3. 火种暖光池：`lam = clamp(dot(Nb, L)·0.7 + 0.3)`，`lit = lam · pow(max(0, 1 − d/1.4), 2.4) · uEmberGlow`。
     紧支撑（1.4 单位外归零）是刻意的：指数尾巴会顺着台地亮到岸边，整块洲读成"被照亮的沙丘"；
- 颗粒：`grain = valueNoise(p·6.3)·0.52 + valueNoise(p·15.7)·0.34 + valueNoise(p·38.0)·0.14`，
  `grainMod = 0.88 + 0.22·h0`，噪声法线 `bump · 0.04`。第三层是给微距镜头准备的，但权重必须压低——
  高频颗粒一旦主导，暖光会把地面打成"豹纹 / 熔岩壳"；低频噪声法线会打成迷彩。

### 8.3 水面突出（`src/effects/atmosphere/waterSurface.ts`）

两个默认关闭的可选读法（旧调用方行为不变）：

- `shore?: { radius, width?, wobble? }`：环岸柔光。`d = r − radius·wobble`，
  `halo = exp(-max(d,0)/width) · smoothstep(-0.30, 0.04, d)`，再乘 `(0.42 + 0.58·waveMod)`
  让光晕被水纹打碎、乘近远侧偏置（远处水面更亮）、乘 `smoothstep(1.4, 3.6, dist)` 近相机渐隐；
- `sheen?: number`：掠射光泽。`grazing = pow(1 − clamp(V.y, 0, 1), 3.5)`，
  乘 `(0.22 + 0.78·smoothstep(1.6, 6.5, r))` 与 `(0.45 + 0.55·waveMod)`，色调用
  `mix(uColor, vec3(0.50, 0.68, 0.78), 0.35)` 偏冷，像远处水面接住夜色；
- 合成：`light = pool·0.24 + halo·0.34 + glints·0.28 + rings·0.15 + sheen·0.18`，
  `nearFade = smoothstep(1.5, 4.2, dist(camera, world))`，`a = light · edge · uEnergy · nearFade`；
- `waveMod = smoothstep(0.28, 0.86, ripple)` 把涟漪环与环岸光晕都交给水纹调制，避免"霓虹环 / 平亮地板"；
- 场景侧：`shore: { radius: 2.0, width: 1.15, wobble: true }, sheen: 0.6`，水面能量 `0.46 + 0.18·seedFade + 0.16·resonance`。

### 8.4 连带修正

- **`softGlow` 新增 `depthTest?: boolean`（默认 true）**：火种辉光是贴地的相机朝向面片，与不透明洲体相交，
  默认深度测试会在洲面上切出一条直缝——`emberGlow` 显式 `depthTest: false`；
- **`mistBank` 加近相机渐隐** `smoothstep(1.0, 3.6, dist)`：低机位下贴水雾会糊成前景亮带；
- **基部柔光晕**上移后撤：`scale [8.6, 3.0]`、`position [0, 1.15, -1.3]`；
- **火种改成扁煤堆**：`sampleRootSeed({ count: 150, baseY: -0.005, radius: 0.11, height: 0.06 })`，落在洲顶 [0.10, −0.02, 0.45]；
- **根收细**：半径 `trunkRadius · (0.26 + random·0.1)`，贴地偏移 `ground + 0.03 − 0.15·k`；
- **能量丝 `closeDim`**：`mix(0.45, 1.0, smoothstep(3.2, 7.0, uCenterDist))` 同时乘基色、电流、高光与 alpha，
  微距下粗根不再叠成半透明玻璃片；火种项 alpha 收到 `emberFall · (0.07 + 0.09·coreMix)`；
- **S2 重写为真正的火种微距**：`dolly 0.20→0.17 / orbit −26→−14 / elevation 9→11 / zoom 0.94→1.08 /
  roll −0.5→−0.2 / target 偏移 [0.10, −2.46, 0.45] → [0.10, −2.43, 0.45]`；
  焦平面压在火种上（距 2.04→1.73），机位略高于洲顶（+0.51→+0.55）。

### 8.5 踩坑记录

- 第一版圆丘（高 0.6、半径 1.9）在 S2 把画面下半部全挡成无光坡面；第二版压低成圆缓土坡仍读成沙丘；
  最终平顶岩台才读成"湖心礁"。
- 水面第一版在 S2 前景与竖屏右下角出现亮青楔形：来源是靠近相机的水面片，`nearFade` 后只剩很淡的残余；
- 微距下主干根部的半透明"玻璃片"经图层隔离（临时 `window.__mtDebug` 钩子，已移除）确认来自能量丝自身，
  不是雾或水面——`closeDim` + 根收细 + 火种 alpha 降低后消失。

### 8.6 验收

```bash
npm run typecheck
npm run build
BASE_URL=http://localhost:3009 ROUTE=memory-tree \
  RATIOS=0.06,0.185,0.31,0.44,0.56,0.69,0.8,0.9,0.97 TAG=v5final \
  node C:/Users/glauy/AppData/Local/Temp/pwshot/shotp.mjs
```

- S1 0.06：低矮平顶岩洲 + 岸线外一圈柔光 + 带涟漪条纹的水面 + 树与倒影同框；
- S2 0.185：洲面暖光池中心的扁煤堆火种，水线在身后，主干从画面上方入画；
- S3 0.31：水面环岸光晕与暖色波前；
- S7 0.8 / S8 0.9：水面与压缩倒影清晰可读；
- 0.97：回到与开场同态的霜络 + 火种。

---

## 9. 第六轮：只有火种 → 上行波前 → 逐步点亮（v6）

> 问题：v5 的叙事读不出来——开场整棵树就被霜络勾亮，"点亮"靠一个全局 `uIgnite` 让所有枝干同时变亮，
> 没有起点、没有传播、没有因果；而且整体亮度太淡，黑场被雾与柔光洗成灰蓝，看久了累。
>
> 结论：把叙事做成**由波前位置截断的传播**（只有火种 → 光从根颈沿主干快速上行、火种熄灭 →
> 自下而上点亮全树），同时把亮部抬到 HDR 量级、把环境层压下去，让亮部真的亮、黑部真的黑。

### 9.1 叙事包络（`src/scenes/memory-tree/index.ts`）

所有包络仍由 `progress` 解析求值，在 0 与 1 处同值（只有火种），循环与 seek 无缝：

| 量 | 公式 | 作用 |
| :--- | :--- | :--- |
| `frontRaw` | `clamp((p − 0.125) / 0.27, 0, 1)` | 波前行程：S2 起步，S4 开头走完 |
| `front` | `frontRaw ^ 1.45` | 先蓄势后加速：S2 里波前沿根颈抬头升出画幅上缘，S3 像引线一路冲上主枝与冠梢 |
| `pulseHead` | `front · 1.16` | 超过 1.0 才能把冠梢也扫完（`litGate` 在 head = 1.16 时全树为 1） |
| `pulseStrength` | `easeOutCubic(clamp((p − 0.125)/0.02)) · (1 − easeInOutCubic(clamp((p − 0.385)/0.075))) · (1 − sleep) · (0.95 + 0.30·resonance)` | 出发即亮，抵达冠梢后交给冠层 |
| `awake` | `easeOutCubic(clamp(frontRaw / 0.06)) · (1 − sleep)` | 写进 `uIgnite`；`uFrost` 恒为 0 |
| `emberOut` | `1 − easeInOutCubic(clamp((p − 0.135)/0.105))` | 火种随能量离开逐渐熄灭（跨满 S2） |
| `seedFade` | `max(emberOut, sleep)` | 火种可见度：S1 满亮 → S2 熄灭 → S8 后半段重新亮起 |
| `emberFlare` | `1 + 0.35·phaseBell(p, 0.125, 0.20)` | 送出能量瞬间亮一下 |
| `ignite` | `easeInOutCubic(clamp((p − 0.24)/0.26)) · (1 − sleep)` | 光叶：波前到枝梢后才自下而上燃起 |
| `fieldIgnite` | `easeInOutCubic(clamp((p − 0.22)/0.28)) · (1 − sleep)` | 体积雾略早半拍：先"发热"再显出光点 |
| `resonance` | `phaseBell(p, 0.66, 0.94) · (1 − sleep)` | S6 末 → S7 峰值 |
| `sleep` | `easeInOutCubic(clamp((p − 0.875)/0.125))` | S8 后半段全树熄灭、火种亮起 |
| `energy` | `lightEnergy · (0.88 + 0.22·awake + 0.30·resonance)` | 整体能量 |

图层能量：火种 `energy·seedFade·emberFlare·2.2`；光叶 `leafGate·(0.55 + 0.85·resonance)·energy`
（`leafGate = clamp((ignite − 0.45)/0.55)`）；萤火 `0.14 + 0.34·awake + 0.55·resonance`；
水面 `0.42 + 0.14·seedFade + 0.16·resonance`；薄雾 `0.42 + 0.16·seedFade + 0.22·resonance`；
基部柔光 `(0.04 + 0.10·seedFade + 0.06·resonance)·lerp(0.7, 1, awake)`；
火种暖晕 `seedFade·emberBreath·emberFlare·0.8·(0.8 + 0.2·resonance)`；
月光束 `0.62 + 0.3·resonance`；氛围雾 `0.30 + 0.38·resonance`；尘埃 `0.30 + 0.30·seedFade + 0.40·resonance`。

### 9.2 着色器（`src/scenes/memory-tree/materials.ts`）

- **霜络改为可选通道 `uFrost`**（默认 0）：本场景传 0，开场树完全不可见；需要冷色轮廓的复用场景可传 1；
- **已点亮区域由波前截断**：
  `litGate = (1 − smoothstep(uPulseHead − 0.06, uPulseHead + 0.02, vFlow)) · smoothstep(0.18, 0.30, vFlow)`，
  `lit = litGate · uIgnite`。头前全黑、头后留在身后亮着，中间 0.08 的过渡带就是"光刚走过"的轨迹；
- **波前不经过根系**：`rootCarry = smoothstep(0.16, 0.26, vFlow)`，波前项与 alpha 波前项都乘它；
  已点亮区域也只从 `flow ≥ 0.18` 开始——板根是 9 根重叠的开口管，带光或常亮会叠成白纸片 / 玻璃笼；
- **近相机渐隐**：`nearFade = smoothstep(1.2, 3.2, length(vViewPos))`；`closeDim` 放宽到 `mix(0.72, 1.0, smoothstep(3.2, 7.0, uCenterDist))`，
  根颈收手 `crownDim = mix(0.60, 1.0, smoothstep(0.0, 0.8, vHeight))`；
- **HDR 亮部**：基色 `(0.05 + 1.90·lit·crownDim)`、波前 `pulse·band·2.2·rootCarry·mix(0.62, 1, crownDim)`、
  电流 `(0.04 + 0.40·lit·crownDim)`、高光 `(0.05 + 0.50·lit·crownDim + 0.55·band·rootCarry)`；
  alpha 同步给足：`(0.02 + 0.54·lit·crownDim)·wave·twigDamp·nearFade + band·0.62·twigDamp·rootCarry·nearFade`；
- **波前色**：`mix(uPulseColor·(1.0, 0.82, 0.60), (1.0, 0.93, 0.80), 0.28)`，`uPulseWidth = 0.062`；
- **冠层**：光叶 `col·(0.24 + core·0.80)`、alpha `core·vAlpha·0.72`；CrownHaze `uLeafColor·1.15`、`0.92·vBright`、`falloff·vAlpha·0.0048`；
  火种点径 `3.6 + 1.8·breathe`、色 `0.90 + 2.40·falloff`、alpha `falloff·vAlpha·0.72`，能量 ×2.2；
- **岩洲**（`ground.ts`）：火种暖光池抬到 `lit·1.05·grainMod`。

### 9.3 舞台与调色（`src/scenes/memory-tree/index.ts` / `config.ts`）

`poolIntensity 0.5`、`keyWash 0.32`、`veilIntensity 0.012`、`hazeBand 0.4`、`dustIntensity 0.26`、
Bloom `{ strength: 0.78, radius: 0.66, threshold: 0.60 }`、`exposure 1.03`、
`grade { vignette 0.52, grain 0.04, contrast 0.34, lift 0.015, saturation 1.12, shadowTint '#123842', highlightTint '#fff2dc' }`；
`TREE_PARAMS.bloomStrength` 默认值 0.55 → 0.78。

### 9.4 踩坑记录

- **波前经过根系 → 白色纸片**：S2 微距里贴镜头的板根（9 根重叠开口管）被波前带亮，加法混合在 1–2px 内
  从白热跳到硬边。用临时 `__mtKill` 钩子分别关掉 `band` 与 `lit` 定位到波前；`rootCarry` + `litGate` 的
  `smoothstep(0.18, 0.30, vFlow)` 把根排除后消失；
- **青色玻璃笼**：已点亮根系 + 强 `closeDim` 在根颈叠成一层青色玻璃笼；根不进入常亮态 + `closeDim` 放宽后消失；
- **S2 里波前太慢**：`front = frontRaw^1.85` 时 S2 几乎看不到波前，改成 1.45 后波前在 S2 中段就能升出画幅上缘；
- **冠层过曝成白团**：首版光叶与冠层雾系数过大，整片冠层 clip 成白并拖出大光晕；收到上述数值后
  保留白热核心 + 琥珀边缘；
- 诊断用临时钩子（`window.__mtDebug` / `window.__mtKill`）已全部移除。

### 9.5 验收

```bash
npm run typecheck
npm run build
BASE_URL=http://localhost:3009 ROUTE=memory-tree \
  RATIOS=0.06,0.13,0.15,0.17,0.19,0.21,0.23,0.25,0.27,0.30,0.34,0.375,0.42,0.47,0.56,0.69,0.8,0.9,0.97 TAG=v6final \
  node C:/Users/glauy/AppData/Local/Temp/pwshot/shotp.mjs
```

- S1 0.06：画面里只有洲顶火种与它照亮的暖光池、月光岸线与水面，树完全不可见；
- S2 0.13 / 0.17 / 0.21：火种先亮一下再逐渐熄灭，波前从根颈沿主干升出画幅上缘，没有白纸片；
- S3 0.30：波前在主干与主枝上加速上冲，身后留下炽亮的枝干；
- S4 0.375–0.47：波前收束在冠梢，光叶自下而上燃起；
- S5–S7 0.56 / 0.69 / 0.8：整棵树炽亮如金，金色冠层与黑底强对比；
- S8 0.9 / 0.97：全树熄灭、火种重新亮起，0.97 与 0.06 同态。

---

## 10. 第七轮：真实的物理树根与纹理（v6.1）

> 问题：v6 的叙事让根系在画面里看不见了，但形态本身是错的——每条根是 5 段直管加逐步随机抖动
> （折线感），从主干侧面突然伸出一根细管（没有根颈过渡），第一段先横走再垂直落地（肘状折角），
> 根尖停在 42% 半径的开口截面上（像被剪断的水管），截面永远是正圆（贴地像并排的水管）。
> 顺带：能量丝表面没有任何纹理，洲面只有三层平滑值噪声，微距下读成"糊成一片的云纹"。
>
> 结论：根系按真实树木的**根颈—板根—侧根**结构重建并改成**连续管**；能量丝加周向坐标驱动的
> 树皮纤维纹理；洲面加土粒、小石子与干裂纹。叙事（v6）不变。

### 10.1 根系几何（`src/scenes/memory-tree/treeGeometry.ts`）

`growRoot()` 取代旧的 `growGroundRoot()`，路径是**平滑参数曲线**，没有任何逐段随机抖动：

- 方位角 `angleAt(s) = azimuth + bend·s + wobble·sin(s·wobFreq·π + φ)`（bend ±0.43 rad、wobble 0.08–0.22，
  短根须 ×1.7，否则读成一根直钉）；主根 18 段、侧根 13 段、根须 10 段；
- **根颈下降段**：起点在主干表面稍内（0.78·主干半径），高度 `startT = 0.03–0.13`（0.07–0.30 m），
  `descend = smoothstep(0, 1, s/sGround)`（`sGround` 0.26–0.38）把根平滑落到地面；
- **贴地起伏**：中心离地 = `r·embed + arch`（`embed` 每条根 0.42–0.76：有的半埋、有的浮在土面；
  40% 的根中段拱起 0.025–0.07 m）；
- **末段入土**：`dive = (r·embed + 0.16–0.26)·smoothstep(0.76, 1, s)`，根尖沉到地面以下；
- **半径**：`r(s) = rStart·(0.08 + 0.92·(1−s)^1.2)·(1 + 0.22·e^(−10s))`——根颈外扩、向外收细到 8%（根尖接近闭合）；
  主根 `rStart = 主干半径·(0.34–0.46)`、长 `0.89–1.36 m`；侧根半径 = 分叉处父根半径 × 0.66–0.80、
  长 = 父根长 × (0.34–0.56)·(1 − 0.3·s)，从父根**表面**斜出（不从头心分叉）；`rootDepth` 改为侧根代数（场景传 2）；
- **截面**：根颈处横向椭圆化 `flute = fluteBase·e^(−5s)`（0.28–0.38），
  `R(θ) = r·(1 + flute·cos2θ + 0.35·flute·cos(3θ + phase))`，法线取截面曲线的真实法线 `R·e − R'·e'`；
- **主干根颈外扩**：`rAt(t)` 由 `1 + 0.15·e^(−8t)` 改为 `1 + 0.32·e^(−9t)`，主干采样 8 段 → 12 段
  （8 段时外扩只会落成两截折线）。

### 10.2 连续管（`pushRing` / `pushTubePath`）

根不再用"分段直管"拼：`pushTubePath` 沿折线逐环建截面、**相邻环共享顶点**，标架用**平行输运**沿程传递。
原因：分段管在弯曲处有重叠与缝隙，加法混合把重叠的那一圈叠亮成**环纹**（竹节 / 蚯蚓）。
`TreeSegment` 仍保留根段（供冠层采样、火种落点求解），合批时根段跳过、由路径管负责。
几何新增周向坐标 `aAngle`（0..1 绕管一圈）。

### 10.3 flow 归一化解耦

根系与树**分开映射**：根 `flow` = 0–0.16（根尖 0 → 根颈 0.16），主干基部 0.16 → 冠梢 1.0。
这样根系长短、分叉代数变化不再挤占主干与冠层的 flow 区间，着色器里 `rootCarry`（0.16→0.26）与
`litGate`（0.18→0.30）的阈值始终落在"根颈 → 主干基部"上，波前不会因为根变长而跑到根上去。

### 10.4 树皮纹理（`src/scenes/memory-tree/materials.ts`）

顶点着色器传 `vAngle = aAngle`；片元里：

```glsl
float barkGate = 1.0 - smoothstep(0.34, 0.60, vFlow);          // 只给根与主干
float ridge = sin(vAngle * 2π * 5.0  + sin(vFlow * 8.0  + vAngle * 2π * 2.0) * 1.25 + vFlow * 2.5);
float fine  = sin(vAngle * 2π * 13.0 + sin(vFlow * 17.0 + vAngle * 2π * 3.0) * 1.4);
float crackMask = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(vFlow * 23.0 + vAngle * 2π * 3.0 + 1.3));
float crack = smoothstep(0.84, 1.0, sin(vFlow * 68.0 + vAngle * 2π * 2.0 + ridge * 1.6)) * crackMask;
float bark = 0.95 + 0.26 * ridge + 0.12 * fine - 0.09 * crack;   // 均值 1，不改整体亮度
float barkMod = mix(1.0, clamp(bark, 0.45, 1.40), barkGate);
```

`barkMod` 乘在已点亮基色与火种照明两项上（周向项全部是整数倍 2π，接缝连续）。
顺带：`rootGate` 由 `smoothstep(-0.5, 0.25, vHeight)` 改为 `smoothstep(-0.48, 0.06, vHeight)`（洲面在 y ≈ −0.10，
旧阈值把地面上的根压暗了一半）；火种照明 `0.55 → 0.80`、alpha `(0.08 + 0.11·coreMix) → (0.10 + 0.16·coreMix)`。

### 10.5 洲面纹理（`src/scenes/memory-tree/ground.ts`）

- `grain` 加 92 倍频微颗粒（6.3/15.7/38/92，权重 0.36/0.28/0.22/0.14）；
- `pebbles`：9.5 格的 Voronoi 圆粒，每格至多一粒、半径随机、只在 42% 的格子出现；暖光下石子略亮（`1 + 0.32·peb`）；
- `cracks`：两层低频噪声的等值线压出干裂纹（近水线湿土处减弱），`col *= 1 − 0.16·crk`；
- 噪声法线只用中频两层、`e = 0.04`、幅度 `0.012`（见踩坑）。

### 10.6 火种落点与 S2 跟随

`pickEmberSite(segments, ground)` 取代 `pickEmberAzimuth`：对**全部根段**（主根 + 侧根 + 根须）采样求最小间隙，
在 +z 半侧、半径 0.40–0.56 的环带里选间隙最大且贴近 0.46 的点（当前种子下约 [0.22, 0.02, 0.49]）。
`cameraMove.ts` 新增 `createMemoryTreeCameraMove(ember)`：只平移 S2（`id: 'ember'`）的 target 偏移
（`EMBER_REFERENCE = [0.10, −0.02, 0.45]` 是分镜校核时的火种位置），构图相对火种与校核时完全一致。

### 10.7 踩坑记录

- **环纹（竹节 / 蚯蚓）**：第一版根仍用分段管 + 截面椭圆化，弯曲处每段首尾重叠被加法混合叠亮成环；
  改成连续管（共享环）后消失。横向裂纹 `crack` 权重过大且布满整条根时同样读成竹节——必须局部化并降权。
- **暖光池变"沙纹 / 磨砂金属"**：噪声法线的差分步长 `e` 降到 0.012 且带上 38 倍频后，梯度被放大成
  一圈圈平行纹；改回 `e = 0.04`、只用中频两层、幅度 0.012。
- **调试时近景看不见根**：霜络的 `wide = smoothstep(4.5, 11, uCenterDist)` 是"远景轮廓装置"，
  近景必然收手；检查根系几何时临时把 `wide` 置 1、打开 `uFrost` 并停用运镜（`?mtroots`），验收后已全部移除。
- **预设机位不能用来检查根系**：`resolvePreset` 的 `distance = max(nominalDistance, fitDistance)` 只会推远不会拉近，
  "根系脉络"预设被重新取景成整树远景。

### 10.8 验收

```bash
npm run typecheck && npm run build
BASE_URL=http://localhost:3009 ROUTE=memory-tree W=1400 H=900 \
  RATIOS=0.06,0.13,0.17,0.185,0.21,0.25,0.30,0.375,0.47,0.56,0.69,0.8,0.9,0.97 TAG=v61final \
  node C:/Users/glauy/AppData/Local/Temp/pwshot/shotp.mjs
```

- 调试视图（`?mtroots`，已移除）：根颈外扩、9 条板根贴地外展、侧根与根须分叉、末段入土、无环纹无折角；
- S1 0.06：仍然只有火种与暖光池，树不可见；
- S2 0.13 / 0.185：火种居中，洲面有土粒与小石子，没有沙纹；根在暗处（不抢火种）；
- S3 0.30：主干与枝有纵向树皮纤维，波前与已点亮枝干正常；
- S7 0.8：英雄帧无回归。
