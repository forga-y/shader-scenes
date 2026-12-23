# 计划与待办（Backlog）

> 这份文件是跨会话的「下一步做什么、什么不做」的唯一事实来源。开工前先扫一遍；做完、搁置、放弃或发现新待办时，**先改这里**再动代码/文档。
> 状态只有四种：**待做** / **进行中** / **搁置** / **不做**。完成项移到文末「已完成」并记日期与提交号。
> 每条待办写清：来源 → 要做什么 → 建议落点 → 验收方式（同帧前后截图 + loopdiff + typecheck/build + 三处同步：registry / sceneDetails / 创作母本）。

## 决策记录

| 日期 | 决策 | 原因 |
| :--- | :--- | :--- |
| 2026-12-22 | `wind-maple`（风过枫林）保持现状，不再往上叠新效果 | 已是接近真实的场景，参考复刻到位；避免回归风险 |
| 2026-12-22 | 修正上一条：`wind-maple` **不叠新效果**，但接入氛围层 `look`（默认 cinematic「暮色胶片」+ 参数面板切换） | 用户指出画面缺氛围感。氛围层只换"胶片"（色板 / 灯光与介质倍率 / 后期），不动时间轴、运镜、主体与因果链，不属于"叠新效果"；与 cloud-rift 的 `look` 同一套方法论，已沉淀为 `docs/guides/42-atmosphere-look.md`。`natural` 与接入前逐像素一致，回归风险可控 |
| 2026-12-22 | `tileNoise` 接 `mistBank` **暂不做** | 会让 memory-tree / plum-rain / wind-maple 三个已完成场景的雾同时变样，需三份同帧对照；收益（更细腻、更省）当前不紧迫 |
| 2026-12-22 | 四通道地形图暂不接 `wind-maple` | `floorY` 太平缓：太阳 15°–75° 下 G 恒为 1、B 0.92–1、A≈1，接上无可见收益；等有真实高差的场景再消费 |
| 2026-12-22 | 参考研究清单放 `docs/research/README.md` | 根目录 `research/` 被 `.gitignore` 排除不入库，清单必须入库才能跨会话保留 |
| 2026-12-22 | 参考项目**只借效果、不搬场景**；新作品一律先写创作母本再实现 | 参考示例是技术演示（第一人称穿泡、实验台浮鸭、给点云涂色），题材不合画廊气质；本项目标准是 30s 八幕因果闭环，母本是唯一事实来源 |
| 2026-12-22 | 把「氛围感」与「视觉方向」分层：`cloud-rift` 默认 `cinematic` 调色 + `look` 开关可切回 `natural` | 用户指出云隙偏写实、与既往作品氛围不统一。量化后发现氛围感来自影调分布（darkPct）、主色相集中度、光比与后期，而风/云/光/浪运动与构图属视觉方向层不动；`look.ts` 只换"胶片"不换内容，场景级 opt-in，不波及已完成场景 |
| 2026-12-22 | 滚轮叙事（滚动切分镜）**暂不做**，只留作未来大场景候选 | 用户明确当前场景不需要；滚轮已被 OrbitControls 占用做缩放，贸然改成切分镜会破坏现有操作。设计约束已记入下方待办，避免以后重新推导 |
| 2026-12-23 | 滚轮叙事以**场景级 opt-in** 落地于新作品《霜脉》`frostborn`：`interaction:'scroll'` + `ScrollNarrative` 组件，既有场景零改动 | 用户给出《霜脉》60 秒导演脚本，后按反馈延长为 180 秒三分钟版并重建氛围层，明确要求滚轮驱动 scrollytelling（下进上退、慢滚观察、停手定格、自动播放共用一条时间轴）。滚轮冲突在场景内解决：滚动叙事场景关闭 OrbitControls（`setCameraInteractive(false)`）并隐藏 `PlaybackDock`；其余场景不声明 `interaction` 即保持原样。配套平台能力：`CameraMove.loop:false` 单程样条、`framing:'none'` 机位自带缩放上下限、`EngineHost` `autoplay:false` 进场暂停 |

## 待办：参考示例复用（Gaussian-Splat-Lite → Shader Scenes）

地址与演示链接见 [`docs/research/README.md`](../research/README.md)，逐项分析见 [`docs/research/gaussian-splat-lite.md`](../research/gaussian-splat-lite.md) §14。`wind-maple` / `mirror` / `bubble-portals`（薄膜色）/ `paint`（笔刷节奏）/ `storm-meadow` 的五项地基均已落地，不再列。

| 优先级 | 条目 | 来源示例 | 要做什么 | 建议落点 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| P1 | 体积风暴云 + 天空/海面共用云层 | `storm-meadow` `sky.js` / `sea.js` | 7 层积分：域扭曲采样、远亮边积分到近暗底、天空与水面共享 drift、`bell()` 软光窗 | 新作品「风暴草甸」；或未来水场景的天空 | 待做（`cloud-rift` 先用 3 层噪声 + 撕裂开口落地，7 层积分仍未做） |
| P1 | 波谱打包 `bakeWaves` | `storm-meadow` `waves.js` | 256 个高斯波包、周期边界、高度+曲率一张 / 斜率一张 RGBA8 表；片元按 `dFdx/dFdy` 算 LOD | `effects/atmosphere/inkWater.ts`、`mirrorPool.ts` | 待做 |
| P1 | 可逆光轨粒子 | `reveal` `lightTrails.js` + `trailModifier.js` | 按弧长分数 `getPointAt(birth)` 播种、正倒放同一批粒子、core/inner/outer 三层辉光 + 头部光斑 | 记忆树 / 霜蝶星图 / 梅枝；先确认 `createParticleRibbonTrails.ts` 缺口再决定是否重写 | 待做 |
| P1 | 草叶近地受光模型 | `storm-meadow` `light.js` `grass()` | 地形图四通道驱动：天光随开阔度、坡脚自遮蔽 `shaded/reached`、逆光草尖透射 `tips` | 新作品；或等地形图有消费者的场景 | 待做（依赖地形图场景） |
| P2 | 浅水求解器 + 折射吸收 | `water-simulation` `fluid.js` / `refraction.js` | cell/face 通量、粘性混合、白浪「离开起白点后走了多远」漂移量；`throughWater()` 按路径长通道吸收 + 深度 mip 模糊捕获 | 专门的水场景（938 行独立求解器，体量大，不塞进旧场景） | 待做 |
| P2 | 玻璃背景捕获 + 透射 | `glass-refraction` `glassPass.js` | 半浮点捕获、独立环境场景、`MeshPhysicalMaterial` transmission；需按本项目后处理链重排顺序 | 星瓶 / 露珠 / 玻璃主体 | 待做 |
| P2 | 可逆粒子形态转换 | `particle-morph` `morphPairs.js` / `morphParticles.js` / `stormFlow.js` | 配对纹理 + 按高度 peel 延迟 + 球向散射剪切 + 收缩成尘 + 混向中点色；按 `progress` 解析求值 | 火树银花 / 星瓶 / 霜蝶的形态转换 | 待做（需按本项目时间轴重写） |
| P3 | 形变伴随法线/协方差更新 | `examples/shared/deformSplat.js` | 位移梯度 → 局部坐标轴偏转 → 旋转扫（Jacobi）重新正交化 | 叶片/花瓣网格形变时同步法线 | 评估中 |
| P3 | 暂停态省电帧闸 | `examples/shared/frameGate.js` | 一帧在飞、只留最新待画帧 | 播放器暂停态 | 评估中 |
| P3 | 分层脏区纹理上传 | `paint/paintLayer.js` | `DataArrayTexture` 128² 层 + 空间哈希只更新被笔画触及的层 | 未来大量实例的局部状态更新 | 评估中 |
| — | `tileNoise` → `mistBank` | 已落地模块 `tileNoise.ts` | 逐片元 fbm 换成 mipmap 噪声贴图，三场景共用 | `effects/atmosphere/mistBank.ts` | 搁置（见决策记录） |

**不做 / 仅参考**：`basic-viewer`、`rad`、`lcc2`、`streaming-sog`、`3d-tiles`（点云查看器与 GIS 流式，与程序化画廊无关）；`blind-data`、`clipping`、`neural-denoising`、`chromatic-trip`、`depth-of-field`、`interactive-deform`（仅 TSL 效果参考或完全不适用）；`bubble-portals` 的传送门漫游（薄膜色已落地）。

## 待办：新作品构思（脚本先行）

原则：**先定题材与故事，再决定用哪些效果**；效果从已落地模块和上面「参考示例复用」表里挑，脚本 §4 效果规格逐项标注「复用已落地 / 移植参考 / 新写」。不从效果反推题材硬凑。

流程（复用现有 `skills/scene-mother-script/`，不新造）：

1. **候选概念**：每个方向先写一句话「拍什么关系/变化」+ 内核 + 可复用效果清单，一次出 2–3 个比稿，选定后再展开。
2. **母本**：`skills/scene-mother-script`（`--brief`）生成 `docs/creative/<scene-id>.md`（故事 / 寓意 / 因果链 / 效果规格 / 八幕 / 逐帧表 / 帧精确锚点 / 验收清单），跑 `check_script.py` 通过。
3. **技术文档与实现**：母本定稿后才写 `docs/scenes/<scene-id>/` 与代码，改画面同步 registry / sceneDetails / 母本三处。

| 候选效果簇 | 可复用效果 | 题材方向（候选） | 状态 |
| :--- | :--- | :--- | :--- |
| 风暴草甸簇 | 体积风暴云与云隙光、波谱海面、草浪与草叶受光、`wakeField`、`tileNoise`、地形图 | **《云隙》**：风暴压着沙丘与远海，风先到、草浪伏下，云裂开一道光扫过草海与浪尖，光收回、草直起回到开场。氛围：湿冷灰绿 + 云隙暖金，辽阔、风的味道；拍「等待与借到一瞬光」 | 已落地 v1.4（默认 cinematic 调色 + `look` 开关 + 四向孤岛 360° 草甸 + 拉远俯瞰，见 `docs/scenes/cloud-rift/41-cloud-rift.md` §3.1/§5.4）；波谱海面 / 7 层域扭曲云层 / 草叶地形图受光仍未做 |
| 可逆光轨簇 | `reveal` 按弧长播种光轨 + 三层辉光；已落地 `wakeField`、镜面捕获 | **《提灯的人》**：深夜码头/暗室，一束细光沿弧线游走，把沉睡的旧物轮廓一笔笔描亮，走完原路收回、一切回到黑暗。氛围：深蓝夜 + 暖金细线，静、神秘；拍「光走过的地方才存在」 | 待构思 |
| 浅水与浮物簇 | `water-simulation` 浅水求解器、折射吸收、`rollOff`、`planarMirror` | **《退潮》**：黎明浅滩，水面如镜托着一只纸船，手指拨水涟漪荡开又合拢，潮水退去露出湿沙，水再漫回来。氛围：青灰晨雾、湿润、安静；拍「留下与带走」 | 待构思 |
| 玻璃与折射簇 | `glass-refraction` 背景捕获 + 透射；已落地薄膜色、`rollOff` | **《窗上的雾》**：冷白晨光里一扇起雾的玻璃窗，光穿过窗面折射出倒置的院子和彩虹边，雾里慢慢聚出又散掉一个影子，最后只剩一滴水滑下。氛围：冷白 + 一点暖，干净、脆弱、微距；拍「隔着什么看」 | 待构思 |
| 粒子形态转换簇 | `particle-morph` 配对纹理 + 剥离 + 收缩成尘 | **《蒲公英的夜航》**：一株蒲公英在夜风里散成光尘，飘过旷野与水面，最后在另一处重新聚成一株、回到原位。氛围：月夜银白、轻盈、慢；拍「离开是为了回到」 | 待构思 |

> 所有新作品都要有**氛围感**（温度、湿度、光线、声音、色彩先立住），且题材不得与现有作品（记忆树 / 虎啸 / 牡丹 / 淤泥与天光 / 夜梅微雨 / 星屑琉璃瓶 / 霜蝶 / 火树银花 / 风过枫林 / 云隙 / 霜脉）重复。`wind-maple` 保留现状，不重做。

## 待办：作品与工程

| 条目 | 现状 | 下一步 | 状态 |
| :--- | :--- | :--- | :--- |
| `garden-of-light` / `nocturnal-wings` / `silk-wave` / `vesper-bloom` 未优化 | 未做 v2 级优化，不参与升级回归 | 逐个按已完成场景标准重做后再纳入回归 | 待做 |
| `silk-wave` 使用已弃用的 `iridescenceThicknessRange` | `src/scenes/silk-wave/index.ts:49` | 重做该场景时换新 API | 待做 |
| 逻辑大文件按「触碰时再拆」 | `memory-tree/index.ts` 1114 行、`meadow/index.ts` 1100 行、`beamSculpture.ts` 983 行 | 下一次改到哪个就在那次改动里拆，不单独清理 | 待做 |

## 已完成（归档）

| 日期 | 条目 | 提交 / 文档 |
| :--- | :--- | :--- |
| 2026-12-21 | three r175 → r187、泛光换算、GSL 接入准备 | `docs/platform/39-three-r187-upgrade.md` |
| 2026-12-22 | 代码组织规范写入 `AGENTS.md`、GSL 上游 main 全局审查（A/B/C 清单） | `2457460` |
| 2026-12-22 | `wakeField` 弹簧尾迹接入 wind-maple | `5cba945` |
| 2026-12-22 | 草叶弧线弯曲、`rollOff`、薄膜干涉色 | `2de4e77` |
| 2026-12-22 | 离轴平面镜捕获 → plum-rain | `ecafc6d` |
| 2026-12-22 | 指针笔刷采样节奏 → wind-maple 尾迹 | `8a35151` |
| 2026-12-22 | `tileNoise.ts` 无缝噪声贴图 + `bakeTerrainMap()` 四通道地形图（地基，未接场景） | `085edbb` |
| 2026-12-22 | 参考研究清单 `docs/research/README.md`（地址、版本、20 个示例目录） | `1f3a7e6` |
| 2026-12-22 | 新作品《云隙》`cloud-rift` v1.0：海岸草甸主体 + `stormSky` / `riftBeam` / `coastSea` / `coastMist` + 八幕编排 / 两首配乐 / 封面；闭环 mean 0 | `docs/creative/cloud-rift.md`、`docs/scenes/cloud-rift/41-cloud-rift.md` |
| 2026-12-22 | 《云隙》升 v1.4：v1.1 氛围调色开关（cinematic/natural）+ v1.2 真实感审查（斜三角/黑崖/云底竖纹）+ v1.3 海边闪烁与水线（fwidth 抗锯齿 + 地形高度驱动水线）+ v1.4 360° 孤岛（四向岸线 + 六层草甸 + 拉远俯瞰）| 用户三轮反馈：氛围不足 / 两处硬伤 / 旋转背面是死的；8 方位截图 + 用户机位 + 俯瞰全通过，闭环 mean 0 |
| 2026-12-22 | 氛围感调色规范 `docs/guides/42-atmosphere-look.md`；`wind-maple` 升 v1.3：`look` 开关（cinematic 暮色胶片 / natural 写实原样）、`displayTint.ts` 共享显示域色板变换、`sunShafts.setOpacityScale`、`MeadowPalette.grassTint` | 用户要求「把风过枫林做出氛围感，参数面板要有切换，先把方法沉淀成文档再落地」；natural 6 帧 `img-diff` mean 0，cinematic meanLuma 0.25–0.27 / meanSat 0.43–0.47 / 暖红橙 + 冷蓝双色，两种 look 闭环 mean 0；详见 `docs/scenes/wind-maple/40-wind-maple.md` §5.4 |
| 2026-12-23 | 新作品《霜脉》`frostborn` v2.0：180s 七幕单次叙事 + 滚轮叙事；`frostCrystal`（确定性六方枝晶实例几何 + 三材质）/ `frostPane`（冻面霜脉水珠）/ `frostSky` / `frostMist` + 单程运镜 / 两首配乐 / 封面；平台能力 `loop:false`、`autoplay:false`、`setCameraInteractive`、`ScrollNarrative` | 用户给出导演脚本「微小的秩序如何在静默中诞生」，反馈「一分钟不够 / 滚轮太快 / 氛围不足」后延长到三分钟并重建氛围层；14 个进度取帧六轮视觉修正，`fb-ui.mjs` 验证滚轮 / 键盘 / Home-End / Space 自动播放 / 暂停定格；详见 `docs/creative/frostborn.md`、`docs/scenes/frostborn/43-frostborn.md` |
