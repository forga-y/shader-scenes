# 40 · 风过枫林 `wind-maple`：参考实现的直接复用与原生重排

> 30s / 60fps / 1800 帧 / 30s 无缝闭环 · 创作母本 `docs/creative/wind-maple.md` v1.3 · 实现记录 v1.2（2026-12-22）

## 1. 这个作品回答什么

参考 Gaussian-Splat-Lite 预览目录里的 **Maple in the Wind**（`wind-maple`）做一件 Luminaria 原生的秋日枫林：一棵红枫站在林间空地，风从远林推来，草浪先动、树冠后动，叶片一片片离枝；斜阳穿过倾斜的树冠，把空中的红与地上的红读成同一个颜色。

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
| 效果 | `src/effects/atmosphere/sunShafts.ts` | 11 条窄加法光带，随光包络显隐 |
| 效果 | `src/effects/particles/mapleFall.ts` | 560 片离枝叶 + 300 颗浮尘，来自树冠锚点 |
| 效果 | `src/effects/atmosphere/mistBank.ts` | 复用贴地薄雾 |
| 场景 | `src/scenes/wind-maple/` | config / choreography / cameraMove / index 编排 |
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
- **光柱**：11 条窄加法 ribbon（降级 5 条），从草面沿太阳方向延伸，横向指数羽化、纵向噪声撕边；能量来自 `lightEnvelope`，高潮 0.5–0.625 打开。
- **落叶 / 浮尘**：560 片叶与 300 颗尘按进度解析求值；落点取风场圆周漂移，飞行相位整数圈，落地后留在草面；浮尘只在光柱附近亮，不亮过叶缘。
- **薄雾**：复用 `mistBank`，密度 0.22、半径 27，随阵风拉斜一档。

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
- 6 个参数：风力、落叶密度、阳光角度、薄雾浓度、浮尘亮度、泛光强度。
- 3 个机位：林间全景、草间低机位、树冠侧望。
- 指针只在画布上给 900ms 真实时钟衰减的局部轻拂，不改全局风相位。v1.2 按 `storm-meadow/hand.js` 的采样节奏：先用画面宽高比修正屏幕距离 `travel`，由时间戳求 `firm = 0.34 + 0.66·min(1, speed/0.85)`，再按 `travel / 0.018` 段插值逐段 raycast 地面并 `wake.comb()`；快速掠过时尾迹仍连续，不会因单次命中间距过大而断笔。
- 连续正向跨 0.25 / 0.5 / 0.625 三个锚点分别触发 `petal` / `chime` / `petal`。
- 低性能降级：detail 0.5（冠叶 3,928、草丛 ×0.3、落叶 ×0.45）、光带 5、阴影关闭。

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

## 8. 验收记录

| 项目 | 结果 |
| :--- | :--- |
| `npm run typecheck` | 通过 |
| `npm run build` | 通过（wind-maple chunk 45.77 kB / gzip 17.77 kB） |
| 母本校验 | `wind-maple.md: OK (60 frame rows, 9 anchors, 12 acceptance items)`（v1.2） |
| 精确闭环 | Home / End：`p0_vs_p1` mean 0、changedPct 0（max 0–0.3 为 JPEG 量化噪声） |
| 横屏 | 1440×1080，p=0.5625；树冠 / 落叶 / 光柱 / 地面红点同框 |
| 竖屏 | 810×1440，p=0.5625；前景草面连续，冠层与光带完整 |
| 封面 | `effect_wind_maple_cover.jpg`，p=0.5625 重取 |
| 配乐 | `wind-maple`（strings / 72 BPM）与 `wind-maple-bud`（musicbox / 96 BPM） |
| 元数据 | registry indexLabel 13，sceneDetails prompt v1.2，母本 v1.2 |

## 9. 未做 / 边界

- 没有运行 GSL 的 200 万 splat 管线；参考的几何/纹理/风场/光照公式在多层架构里等价重排，多边形草叶与石块仍是可辨的近似。
- 参考的体积阴影贴图未移植；地表受光用解析的树冠投影椭圆近似，光带用窄 ribbon 近似。
- 未完成场景（garden-of-light / nocturnal-wings / silk-wave / vesper-bloom）不在本次回归范围。
- 四套配色与三个机位预设未逐一取帧；本次验收聚焦默认配色、默认机位、首尾闭环与竖屏构图。
