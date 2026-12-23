# 40 · 风过枫林 `wind-maple`：参考实现的直接复用与原生重排

> 30s / 60fps / 1800 帧 / 30s 无缝闭环 · 创作母本 `docs/creative/wind-maple.md` v1.4 · 实现记录 v1.3（2026-12-22，新增「氛围调色」开关 `look`：cinematic 暮色胶片 / natural 写实原样）

## 1. 这个作品回答什么

参考 Gaussian-Splat-Lite 预览目录里的 **Maple in the Wind**（`wind-maple`）做一件 Shader Scenes 原生的秋日枫林：一棵红枫站在林间空地，风从远林推来，草浪先动、树冠后动，叶片一片片离枝；斜阳穿过倾斜的树冠，把空中的红与地上的红读成同一个颜色。

一句话故事：**风把一树的红交给草地，光又把它读回天空。**

### 复用策略（v1.1 更新）

v1.0 只取「视觉意图」，靠手调参数逼近参考；用户指出参考源码与素材都在，应当**直接复用**。v1.1 改为：

- 参考分支 `origin/example/wind-maple`（37d4ce8）导出的 `D:/tmp/ref-wind-maple/*.js` 是**逐行移植源**：breezeMap 的 LCG 与 64² 格点、wood.js 树皮、model.js blade() 调色、grow.js 响应曲线、crown.js 抽枝、meadow.js 的 earth()/石块/四层草、sunlight.js 的 surface()/composite()/sky()、panorama.js 的 41m 投影、generate.worker.js 的 woodland() 调色，全部按公式照搬。
- 两张真实素材 `surfaces.webp`（bark 512² / humus 384² / litter 384²）与 `forest.webp`（2048×640 全景）直接复制到 `public/assets/textures/wind-maple/`，运行时加载、逐像素套用参考 `woodland()`。
- **不接第三方 renderer**：GSL 的 `ProceduralSplats`/`SplatModifier` 依赖 TSL + WebGPU，npm 1.11.1 没有这些 API；本项目仍用经典 `WebGLRenderer` + `EffectComposer`。复用的是算法与数据，渲染仍走 `subjects → effects → scenes`。

## 2. 分层与文件

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 创作母本 | `docs/creative/wind-maple.md` | 故事、因果链、效果规格、60 行逐帧表、9 个锚点、验收清单 |
| 共享素材 | `src/subjects/flora/shared/surfaces.ts` | 加载 `surfaces.webp`，切出 bark/humus/litter 三张 DataTexture，缓存 |
| 共享风场 | `src/subjects/flora/shared/windField.ts` | 256² breezeMap（seed 321533）逐字节移植；`getBreezeTexture()` 单例共享给树 / 草 / 落叶 |
| 共享色彩 | `src/subjects/flora/shared/display.ts` | 显示域颜色：`displayColor()` 保留参考的 sRGB 数值，不走 THREE.Color 的自动转换 |
| 主体 | `src/subjects/flora/maple/` | 可复用枫树主体（骨架 / 树皮 / 五裂叶 / 风位移 / 叶锚点），`createMapleSubject()` 异步工厂 |
| 主体 | `src/subjects/flora/meadow/` | 可复用林间地面（地形 / 苔藓花岗岩 / 四层草 / 落叶毯），`createMeadowSubject()` 异步工厂 |
| 效果 | `src/effects/atmosphere/autumnSky.ts` | `forest.webp` 全景 + `woodland()` 调色 + 41m 球面投影 + 参考太阳盘/光晕 |
| 效果 | `src/effects/atmosphere/sunShafts.ts` | 11 条窄加法光带，随光包络显隐；v1.3 新增 `setOpacityScale()` 供氛围层缩放不透明度（能量包络不动） |
| 效果 | `src/effects/particles/mapleFall.ts` | 560 片离枝叶 + 300 颗浮尘，来自树冠锚点 |
| 效果 | `src/effects/atmosphere/mistBank.ts` | 复用贴地薄雾；雾色取冷色槽变换后的 `sky.haze` |
| 共享原语 | `src/rendering/post/displayTint.ts` | `tintDisplayColor()`：显示域色板变换（cloud-rift 与 wind-maple 共用；`natural` 恒等） |
| 主体 | `src/subjects/flora/meadow/index.ts` | v1.3 增 `MeadowPalette.grassTint`（显示域乘色 uniform）：草叶颜色是构建期烘焙的顶点色，这是运行时唯一能整体压暗 / 偏冷草叶的槽 |
| 场景 | `src/scenes/wind-maple/config.ts` | 4 套配色、6 个 range 参数 + 1 个 `look` toggle、3 个机位、取景框、默认配置 |
| 场景 | `src/scenes/wind-maple/look.ts` | `WIND_MAPLE_LOOKS`（natural / cinematic）+ `transformWindMaplePalette()` + `windMapleHemiColors()`：只换"胶片"不换内容 |
| 场景 | `src/scenes/wind-maple/choreography.ts` | 8 条包络 + `sunDirection()` + `evaluateWindMaple()` |
| 场景 | `src/scenes/wind-maple/cameraMove.ts` | 8 个硬切分镜 + 呼吸 |
| 场景 | `src/scenes/wind-maple/index.ts` | `WindMapleEffect`：编排、灯光 / 尾迹 / cue / 参数 / 配色 / `applyLook()` |
| 平台 | `scenesRegistry.ts` / `sceneDetails.ts` / `scores.ts` | 注册、详情提示词 v1.2、两首配乐 |
| 交付 | `public/assets/images/effect_wind_maple_cover.jpg` | p=0.5625 真实渲染封面 |

## 3. 主体：红枫与林间地面（均可复用）

### 3.1 红枫（`physical subject`）

- 骨架：一条中央领导枝 + 六主枝 + 二十一细枝；顶芽/侧芽规则抽出约 **58,176 片**五裂叶实例（软件光栅 3,928）。`buildMapleSkeleton()` / `buildMapleWoodGeometry()` 可单独调用。
- 树皮：`MeshStandardMaterial.onBeforeCompile` 注入 wood.js 的 textures 采样、twist/warp/flute/buttress、scar/knot/ring/wound、grain/plate/channel/fissure、lichen/moss 全套分支；当年生小枝混红褐嫩色。主干不平移，柔度按高度与枝径渐进。
- 冠叶：五裂卡片，`wmMapleMask` 负责裂片轮廓，`wmMapleVeins` 只压暗一档；受光用参考 `surface()` 的 `diffuse · (0.84·exposure+0.55)` 增益与琥珀透射，再走参考 `composite()` 的暖色直射。
- 锚点：`getLeafAnchors()` 同时供树冠实例与落叶场使用；树上的叶与离枝的叶来自同一组位置，数量守恒。
- 共享风场：`WIND_GLSL` 提供 `wmCanopyShift` / `wmLeafAngle` / `wmGrassBend` / `wmBreeze`，采样入口 `wmField(p)` 与参考 `field(p)` 完全一致；线性漂移改成圆周漂移、倍频取整（3/8/11/2/5），闭环 p=0/1 逐项相等。

### 3.2 林间地面（`physical subject`）

- 半径 30m 的极坐标地形，法线由 `floorY` 差分；地面着色逐行移植 meadow.js `earth()`：腐殖土/落叶层图集双采样、坡度受光、石块接触遮蔽、远端雾化。
- 石块：参考的 10 块手工定位主石 + 288 块小石 + 58 块外圈石；1792² 接触遮蔽栅格（44 texel/m）供小植物避让；花岗岩灰 + 苔藓/地衣顶点色，多边形几何代替 splat 点云。
- 草：参考四层草（空地 5,300 丛 / 外圈 11,600 / 填充 43,300 / 远景 16,300），本项目为补足多边形草叶的覆盖面积，外圈/填充/远景分别加密到 17,000 / 50,000 / 21,000 丛；配色逐行照搬参考 `stroke()` 的 r/g/b 公式，再走 grow.js 的地面调色。
- 落叶：树下红毯 27,800 次尝试 + 外圈干叶带 4,500 次（参考 22,900，四边形叶片面积更大所以抽稀）；参考的 `blade(dropped=true)` 调色 + `litterStart..litterEnd` 提亮。

## 4. 场层

- **天幕**：`forest.webp` 2048×640 逐像素套用参考 `woodland()`（RGB 调色写入纹理、A 存雾比例）；片元按 panorama.js 的 41m 球面投影取近景树线、云层按太阳方位旋转；composite() 扣雾散射、叠暖色直射，太阳盘/光晕按角距平方计算，最后统一交给 `wmDisplay()`。
- **光柱**：11 条窄加法 ribbon（降级 5 条），从草面沿太阳方向延伸，横向指数羽化、纵向噪声撕边；能量来自 `lightEnvelope`，高潮 0.5–0.625 打开。`setEnergy` 上限 1，氛围层加粗光柱走 `setOpacityScale(look.shaftScale)`（只缩放不透明度，不改包络）。
- **落叶 / 浮尘**：560 片叶与 300 颗尘按进度解析求值；落点取风场圆周漂移，飞行相位整数圈，落地后留在草面；浮尘只在光柱附近亮，不亮过叶缘。
- **薄雾**：复用 `mistBank`，密度 0.22、半径 27，随阵风拉斜一档；雾色取冷色槽变换后的 `sky.haze`，浓度倍率 `look.mistScale`。

## 5. 编排

### 5.1 时间轴与包络

`choreography.ts` 的八条包络全部是归一化进度 `p` 的解析函数：

| 函数 | 作用 |
| :--- | :--- |
| `windEnvelope` | 两阵主风 + 余风，p=0/1 同值 |
| `grassWindEnvelope` | 取 `windEnvelope((p + 0.035) % 1)`，草浪领先树冠 |
| `shedEnvelope` | 0.245 起离枝，0.66–0.76 退，0.775 后小回声 |
| `lightEnvelope` | 0.42 底光，0.48–0.73 云隙开到 1 |
| `mistEnvelope` | 0.46 底雾，阵风时 +0.16 |
| `windPhase` | `p * TAU * 3`，30 秒三个整数周期 |

`evaluateWindMaple(progress, sunAngle, windScale)` 输出一帧全部状态；场景不存动画状态，暂停、回帧、循环同帧。

### 5.2 运镜

`cameraMove.ts`：8 个硬切镜头，与母本八幕一一对应。`still-grove` 起幅与 `home` 落幅逐项相等（dolly 1 / orbit 0 / elevation 0 / roll 0 / target 0），F1801 ≡ F0001。

**竖屏不在这里补偿。** 竖屏由 `CameraController` 的 `subjectFrame.portrait` 按画幅抬高基准距离；v1.1 把竖屏取景中心抬到 y=4.55、halfHeight 5.2，使等比例退到 ~24m 后相机仍保持 ~1.5m 视高（此前会压到 0.3m 贴地，前景只剩稀疏草根）。场景侧不再叠加 `resolveKeys`。

### 5.3 场景级参数

- 4 套配色：晚照枫林 / 晨霜金枫 / 绛霞暮色 / 灰碧雨后。
- 6 个参数：风力、落叶密度、阳光角度、薄雾浓度、浮尘亮度、泛光强度；1 个开关：氛围调色（`look`，默认开 = cinematic）。
- 3 个机位：林间全景、草间低机位、树冠侧望。
- 指针只在画布上给 900ms 真实时钟衰减的局部轻拂，不改全局风相位。v1.2 按 `storm-meadow/hand.js` 的采样节奏：先用画面宽高比修正屏幕距离 `travel`，由时间戳求 `firm = 0.34 + 0.66·min(1, speed/0.85)`，再按 `travel / 0.018` 段插值逐段 raycast 地面并 `wake.comb()`；快速掠过时尾迹仍连续，不会因单次命中间距过大而断笔。
- 连续正向跨 0.25 / 0.5 / 0.625 三个锚点分别触发 `petal` / `chime` / `petal`。
- 低性能降级：detail 0.5（冠叶 3,928、草丛 ×0.3、落叶 ×0.45）、光带 5、阴影关闭。

### 5.4 氛围调色开关（`look.ts`）

「氛围感」与「视觉方向」分离（方法论与量化标准见 `docs/guides/42-atmosphere-look.md`）：题材、主体、构图、运镜、时间轴因果、风 / 叶 / 草运动属于**视觉方向层**，开关一概不动；影调分布、主色相集中度、光比、介质、后期属于**氛围层**，由 `look` 一次性切换。

**接入前基线**（1440×1080，`D:/tmp/wm-look-base/`，`img-stats.mjs`）：meanLuma 0.470–0.494、darkPct 0.5–1.0%、meanSat 0.246–0.286、主色相 橙红 40–51% / 黄 25–34% / 青蓝 11–19%、edge 0.076–0.103——全画面中高调，没有暗部、没有唯一主色、空气透明。

| 项 | `natural`（关，写实原样） | `cinematic`（开，默认，「暮色胶片」） |
| :--- | :--- | :--- |
| 后期 grade | vignette 0.18 / grain 0.025 / contrast 0.06 / lift 0.02 / saturation 1.02 / chromatic 0 / 阴影与高光取配色槽 | vignette 0.42 / grain 0.04 / contrast 0.22 / lift 0.026 / saturation 1.20 / chromatic 0.0009 / shadow `#06141e` / highlight `#ffd39a` |
| 泛光 / 曝光 | threshold 0.90 / radius 0.55 / strengthScale 1 / exposure 1.0 | threshold 0.70 / radius 0.60 / strengthScale 1.55 / exposure 0.90 |
| 色板变换 | 逐项恒等 | 冷色槽 `sat 1.30, gain 0.54, shift [0.80,0.97,1.16]` 压暗偏青蓝；暖色槽 `sat 1.32, gain 1.00, shift [1.10,0.94,0.80]` 提纯偏金红 |
| 树皮三槽 | 恒等 | 冷色槽 + `barkGain 2.0`、`barkShift [0.92,0.97,1.04]`：暗部保住树皮纹理，读成「暮色里的褐」而不是纯黑剪影或青石 |
| 草叶 | 恒等 `[1,1,1]` | 显示域乘色 `grassTint [0.72,0.80,0.94]`：压暗偏冷，把烘焙草色收进暮色环境 |
| 灯光 / 介质倍率 | 全 1 | sun 1.30 / fill 0.72 / shaft 1.6 / mist 1.2 / dust 1.35 / fog 1.6 |

- **轨道差异（为什么倍率只在这些地方）**：叶 / 草 / 落叶 / 天幕 / 光柱 / 雾是显示域 ShaderMaterial（`wmDisplay()`），不吃场景灯；树皮 / 土 / 石 / 地形是 PBR，吃 `DirectionalLight`（太阳）与 `HemisphereLight`（天光）；草叶颜色是 `createMeadowSubject()` 构建期烘焙的顶点色，`applyPalette` 改不了，所以新增 `grassTint` 槽。压半球光只影响 PBR，不会改叶与草的亮度——不要拿它当「压环境光」的杠杆。
- **`applyLook()` 是唯一入口**：`setParam('look', bool)` 与 `applyPalette(id)` 都走它，把 `transformWindMaplePalette()` 结果写回主体、天幕、光柱、落叶、薄雾、太阳 / 天光、背景 / 雾 / 曝光 / 泛光 / 调色；`init()` 末尾也调用它。`update()` 中薄雾、浮尘、雾密度、暗角均乘 `this.look` 的倍率。
- **显示域恒等**：`tintDisplayColor()` 在显示域做「按 luma 饱和拉伸 → 乘亮度 → 通道偏移」再编码回 `#rrggbb`；`natural` 的 `sat=1 / gain=1 / shift=[1,1,1]` 逐项恒等。例：`sky.zenith #5f7a8f → #26415e`、`sky.horizon #b9b6a8 → #505f67`、`maple.leaves #a85a44 → #cf502d`、`shafts #ffe0b0 → #ffd280`、`litter #8a3d24 → #ae3513`、`bark #4d4038 → #50423b`（barkGain 2.0 后回到原亮度附近、只做偏冷）。

**实测对照**（同机位 6 个进度，`D:/tmp/wm-look-c6/` 与 `D:/tmp/wm-look-base/`，`img-stats.mjs`）：

| 进度 | natural meanLuma / darkPct / meanSat / edge | cinematic meanLuma / darkPct / meanSat / edge | cinematic 主色相 |
| :--- | :--- | :--- | :--- |
| 0.02 | 0.492 / 0.5% / 0.248 / 0.077 | 0.251 / 6.3% / 0.434 / 0.055 | 橙红 27% + 黄 11% + 青蓝 48% |
| 0.25 | 0.482 / 0.7% / 0.265 / 0.088 | 0.248 / 6.3% / 0.454 / 0.062 | 橙红 30% + 黄 10% + 青蓝 47% |
| 0.4375 | 0.470 / 1.0% / 0.286 / 0.103 | 0.249 / 6.4% / 0.473 / 0.072 | 橙红 36% + 黄 10% + 青蓝 41% |
| 0.5625 | 0.485 / 0.5% / 0.270 / 0.082 | 0.269 / 4.8% / 0.444 / 0.064 | 橙红 37% + 黄 13% + 青蓝 39% |
| 0.75 | 0.494 / 0.5% / 0.246 / 0.077 | 0.251 / 6.0% / 0.434 / 0.055 | 橙红 27% + 黄 11% + 青蓝 49% |
| 0.95 | 0.489 / 0.5% / 0.248 / 0.076 | 0.251 / 6.3% / 0.431 / 0.055 | 橙红 28% + 黄 11% + 青蓝 48% |

- 影调整体下移：meanLuma 减半（~0.49 → ~0.25），p05 0.21 → 0.11、p95 0.70 → 0.39–0.45，暗部像素 6 倍；`edge` 降 20–30%（暗角与压暗让草叶高频不再抢戏）。它不是《云隙》式的夜景深暗（darkPct 72–89%），而是**黄昏林间**：天空与远林沉进深蓝灰（天空 `rgb(29,52,77)`、远林 `rgb(62,66,80)`），草地压进暗橄榄（前景 `rgb(86,79,48)`、中景 `rgb(61,66,53)`），树冠保持深绯（`rgb(83,37,32)`）——红枫成为画面唯一暖源。
- 主色相从「橙红 / 黄 / 青蓝三分」收成**暖红橙（27–37%）+ 冷蓝（39–49%）双色**，`meanSat` 0.25–0.29 → 0.43–0.47；视觉上红枫与暮蓝天空形成经典冷暖对照。
- 树皮：基线 `rgb(70,71,61)` → 初版冷色槽直通 `rgb(21,25,25)`（纯黑剪影）→ `barkGain 1.5 / fill 0.72` 后 `rgb(23,29,30)` → `barkGain 2.0 + barkShift` 后 `rgb(39,41,37)`：纹理与苔藓可读，读成暮色里的暗褐。
- 四套配色 × cinematic 均抽检通过（`D:/tmp/wm-look-verify/`）：晨霜金枫 → 金橙 + 暮蓝；绛霞暮色 → 深绯 + 紫蓝；灰碧雨后 → 灰橙 + 冷蓝；晚照枫林 → 深红 + 暮蓝。

## 6. 显示域 → 线性：直接复用参考颜色的关键

参考实现是**显示域直出**（无色调映射）；本项目在线性工作空间合成，最后统一走 ACESFilmic + sRGB。若只做 `pow(c, 2.2)` 再进 ACES，红叶会被压成暗紫红、草会发灰。`WIND_GLSL` 新增：

- `wmDisplay(d)`：用 ACES 输入/输出矩阵的解析逆 + RRT+ODT 的逐通道逆，把目标显示色反解成场景线性值；经过 OutputPass 后正好落回 `d`。
- `wmAerialDisplay(col, …, hazeDisplay)`：先在显示域混入参考雾色，再交给 `wmDisplay()`。
- `displayColor(hex)`：uniform/顶点色保持参考的显示域数值（避免 THREE.Color 默认 sRGB→线性转换）。

MeshStandard 材质（树皮、土、石）仍走 PBR，因此对这类材质的参考色做了固定压暗与去饱和（树皮 ×0.62 / 土 ×0.58 / 石 ×0.62），让受光后回到参考的显示亮度。

## 7. 踩坑与修正

1. **shader 函数定义位置**：`onBeforeCompile` 注入的 `float bSat(...)` 放在 `#include <color_fragment>` 之后会报 `'{' : syntax error`，必须移到 `BARK_FRAGMENT_HEAD`。
2. **GLSL 保留字**：`patch` 是保留字，重命名为 `patchN`。
3. **叶子读成红色细线**：五裂轮廓靠 `wmMapleMask`，叶面法向不能贴视线；保留真实叶面朝向、靠受光增益与琥珀透射提亮。
4. **树冠像蝴蝶翅**：六主枝左右对称、中脊缺失。修法：加中央领导枝 + 3 条领导枝细枝。
5. **树冠过暗过饱和**：体素受光 `exp(-acc·0.055)` 把几乎全部叶片压到 0.06；改为 0.009 并补回参考 `composite()` 的暖色直射。
6. **草面发灰 / 露出黄土**：草色必须走 grow.js 的 `groundGrade`（含 finishColor），多边形草叶比高斯 splat 窄，需加密外圈并适度加宽；土底色 ×0.58。
7. **落叶像红色纸屑**：外圈干叶带按参考面积抽稀到 4,500 次、尺寸 ×0.62，地表落叶色 ×0.82，并把树冠投影半径扩大到 6.6m。
8. **竖屏前景贴地**：见 §5.2；取景中心抬高后前景恢复草面密度。
9. **闭环验证误判**：点击滑条两端只能到约 0.02 / 0.97；必须用键盘 `Home` / `End` 精确落 0 / 1（脚本 `D:/tmp/wm-loopdiff.mjs`）。
10. **写实直出没有「氛围」**：接入前 `darkPct` 0.5–1%、`meanSat` 0.25–0.29、橙红 / 黄 / 青蓝三分、光柱几乎不可见（见 §5.4 基线）。这不是 bug，是参考复刻的写实取向；氛围需要单独一层 `look`，且默认打开、可一键切回原样。
11. **对 `wind-maple` 无效的杠杆**：压 `HemisphereLight` 不会让叶与草变暗——它们是显示域 ShaderMaterial，不走 three 标准光照；`maple.applyPalette` 能实时改叶 / 树皮 / 天幕 / 雾色，但草叶顶点色是构建期烘焙的（`palette.grassRoot/grassTip` 运行时是死槽）。修法：色板只动实时槽，草叶另加 `MeadowPalette.grassTint` 显示域乘色 uniform（`natural` 为 `[1,1,1]`，逐项恒等）。
12. **冷色槽把树皮压成纯黑剪影**：树皮着色把 `uBarkTint`（相对默认树皮的**线性**比值）乘进显示域 `barkCol` 后再 `wmToLinear()`，等于压暗两次；冷色槽 gain 0.54 直接把树干打到 `rgb(21,25,25)`。只抬半球光（0.66→0.72）与 `barkGain 1.5` 只到 `rgb(23,29,30)`；最终 `barkGain 2.0`（gain 0.54×2.0）配独立 `barkShift [0.92,0.97,1.04]`（少蓝一点）后 `rgb(39,41,37)`，树皮纹理与根部苔藓可读，且仍是暮色里的暗褐而不是青石。
13. **光柱能量封顶 1，调 `setEnergy` 加不粗**：`sunShafts.setEnergy` 钳在 `[0,1]`，高潮帧本来就是 1，乘倍率无效。修法：给 `SunShaftsLayer` 加 `setOpacityScale(scale)` 只缩放每束 `uOpacity`（`natural = 1` 恒等），能量包络保持原样；`cinematic` 取 1.6——初版 2.2 时光柱像硬边笔刷压过树冠，回落到 1.6 后是穿过薄雾的斜阳束。
14. **显示域色板原语复用**：`cloud-rift/look.ts` 的 `tintColor()` 提到 `src/rendering/post/displayTint.ts`（`tintDisplayColor`），cloud-rift 保留 `tintColor()` 薄封装；两边共用同一套「按 luma 饱和拉伸 → 乘亮度 → 通道偏移」公式，`natural` 恒等。改完 cloud-rift 冒烟截图正常。

## 8. 验收记录

| 项目 | 结果 |
| :--- | :--- |
| `npm run typecheck` | 通过 |
| `npm run build` | 通过（wind-maple chunk 49.97 kB / gzip 19.49 kB，v1.3 复测） |
| 母本校验 | `wind-maple.md: OK (60 frame rows, 9 anchors, 12 acceptance items)`（v1.2） |
| 精确闭环 | Home / End：`p0_vs_p1` mean 0、changedPct 0（max 0–0.3 为 JPEG 量化噪声） |
| 横屏 | 1440×1080，p=0.5625；树冠 / 落叶 / 光柱 / 地面红点同框 |
| 竖屏 | 810×1440，p=0.5625；前景草面连续，冠层与光带完整 |
| 封面 | `effect_wind_maple_cover.jpg`，p=0.5625 重取 |
| 配乐 | `wind-maple`（strings / 72 BPM）与 `wind-maple-bud`（musicbox / 96 BPM） |
| 元数据 | registry indexLabel 13，sceneDetails prompt v1.4，母本 v1.4 |
| 氛围调色开关（v1.3） | `D:/tmp/wm-look-base/`（接入前）→ `D:/tmp/wm-look-n6/`（natural）：6 帧 `img-diff` mean 0 / max 0–2.7 / changedPct 0，逐像素恒等；`D:/tmp/wm-look-c6/`（cinematic）：meanLuma 0.25–0.27、darkPct 4.8–6.4%、meanSat 0.43–0.47、暖红橙 + 冷蓝双色（§5.4 表）；开关往返 `D:/tmp/wm-look-verify/` `toggle_on_1` vs `toggle_on_2` mean 0 / max 0；四套配色 × cinematic 抽检无 pageerror；竖屏 `D:/tmp/wm-look-portrait/` 树冠 / 叶带 / 地面红 / 光柱同框；闭环 `wm-loopdiff.mjs`（cinematic）与 `wm-loopdiff-look.mjs off`（natural）均 mean 0 / max 0.3 / changedPct 0；软件 GL `D:/tmp/wm-swgl-check.mjs` 无 pageerror、开关正常（后期跳过，色板与灯光倍率生效）；`typecheck`、`build` 通过 |

## 9. 未做 / 边界

- 没有运行 GSL 的 200 万 splat 管线；参考的几何/纹理/风场/光照公式在多层架构里等价重排，多边形草叶与石块仍是可辨的近似。
- 参考的体积阴影贴图未移植；地表受光用解析的树冠投影椭圆近似，光带用窄 ribbon 近似。
- 未完成场景（garden-of-light / nocturnal-wings / silk-wave / vesper-bloom）不在本次回归范围。
- 四套配色与三个机位预设未逐一取帧；本次验收聚焦默认配色、默认机位、首尾闭环与竖屏构图。
- v1.3 氛围调色只做了 look 层（色板 / 后期 / 光柱 / 雾 / 浮尘 / 灯光倍率）：草叶只靠 `grassTint` 整体乘色，没有按受光池分区压暗；封面 `effect_wind_maple_cover.jpg` 仍是 natural 时期取帧（新默认 cinematic 下卡片与画面会有色调差，如需一致可重取，p=0.5625）。
- `meadow/index.ts` 已 1100+ 行（超 600 行硬上限，见 `docs/plan/README.md` 工程待办）；v1.3 只在其中加了 8 行 `grassTint` 槽，未借机拆分。
