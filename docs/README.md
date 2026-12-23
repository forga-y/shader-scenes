# 文档索引

> 阅读顺序：**为什么（creative）→ 是什么（architecture / guides）→ 怎么实现（scenes / platform）**。
> 编号 01–34 是历史编号，保持稳定（代码注释、提交记录与记忆里都用 `docs/34` 这类编号指代）；新文档放进对应目录，编号从 35 继续递增。

## 目录结构

| 目录 | 放什么 | 什么时候读 |
| :--- | :--- | :--- |
| [`creative/`](creative/README.md) | **创作母本**：故事内核、寓意、角色、因果链、逐帧效果脚本、给下游模型的发散指令 | 动任何画面之前先读；新增作品先写这里 |
| [`architecture/`](architecture/) | 系统架构、三层架构（物体 / 效果 / 场景）、新增作品扩展指南 | 新增场景、改分层、改渲染内核时 |
| [`guides/`](guides/) | 跨场景的质量规范（程序化花朵视觉质量清单 L1–L7） | 判断「像不像、够不够好」时 |
| [`platform/`](platform/) | 平台能力：UX / 信息架构、程序化配乐、封面取帧、时间轴与字幕、视口与详情页迭代 | 改界面、音频、封面、交互时 |
| [`plan/`](plan/README.md) | **计划与待办**：参考示例复用清单、决策记录、工程待办、已完成归档 | 开工前先扫一遍；做完/搁置/新发现待办时先改这里 |
| [`research/`](research/) | 第三方参考项目研究笔记（源码在根目录 `research/` 下本地浅克隆，不入库） | 评估是否引入外部库、借鉴渲染/数据技术时 |
| [`scenes/<scene-id>/`](scenes/) | 单个作品的实现记录、踩坑、迭代历史 | 改对应作品时 |

## 全部文档

### creative — 创作母本

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| — | [`creative/README.md`](creative/README.md) | 创作流程：故事 → 母本脚本 → 技术文档 → 实现 → 验收，以及新作品的脚本模板 |
| — | [`creative/mud-and-skylight.md`](creative/mud-and-skylight.md) | 《淤泥与天光》故事与逐帧效果脚本 v2（当前创作事实来源） |
| — | [`creative/plum-rain.md`](creative/plum-rain.md) | 《夜梅微雨 · 落花星雨》故事与逐帧效果脚本 v2.3（30s 八幕：借与还；离轴平面镜倒影） |
| — | [`creative/particle-fountain.md`](creative/particle-fountain.md) | 《星屑琉璃瓶 · 倒出一片星海》故事与逐帧效果脚本 v2（30s 八幕：倒出与收回） |
| — | [`creative/butterfly-starmap.md`](creative/butterfly-starmap.md) | 《霜蝶 · 翅上的星图》故事与逐帧效果脚本 v3.3（30s 八幕「饲灯成星」：蝶扇暖救灯 → 灯复燃化星 → 蝶点亮星路又衔回一粒火种；360° 天幕月光环境与自由机位、无常驻悬浮镜头栏） |
| — | [`creative/fire-silver-bloom.md`](creative/fire-silver-bloom.md) | 《火树银花 · 灰烬里的春》故事与逐帧效果脚本 v1（30s 八幕：火把春天烧进疤里） |
| — | [`creative/wind-maple.md`](creative/wind-maple.md) | 《风过枫林》故事与逐帧效果脚本 v1.3（30s 八幕：风把一树的红交给草地，光又把它读回天空；悬停笔画采样） |
| — | [`creative/cloud-rift.md`](creative/cloud-rift.md) | 《云隙 · WHERE THE SKY BREATHES》故事与逐帧效果脚本 v1.1（30s 八幕：风先到 → 草浪 → 云隙 → 暖金光掠过沙丘 / 草尖 / 远海浪尖 → 云合拢；首尾无缝闭环；增补氛围调色开关） |
| — | [`creative/frostborn.md`](creative/frostborn.md) | 《霜脉 Frostborn》故事与逐帧效果脚本 v2.0（180s 七幕单次叙事：静默 → 诞生 → 枝晶生长 → 蔓延 → 冰境 → 破晓 → 凝定；三分钟滚轮驱动的 scrollytelling，终帧定格非循环） |
| — | [`creative/chrysalis.md`](creative/chrysalis.md) | 《化蛹 · 化不开的那一粒》故事与逐帧效果脚本 v1.2（30s 八幕闭环：虫影溶解成 1200 粒光尘，唯一化不开的旧斑落成眼斑瞳孔；已实现，见 `44-chrysalis`） |

### architecture — 架构

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 01 | [`01-architecture-design.md`](architecture/01-architecture-design.md) | 系统架构设计说明 |
| 03 | [`03-extensibility-guide.md`](architecture/03-extensibility-guide.md) | 新增作品（场景）扩展开发指南 |
| 11 | [`11-subject-effect-scene-architecture.md`](architecture/11-subject-effect-scene-architecture.md) | 三层架构：物体 / 效果 / 场景 |

### guides — 质量规范

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 09 | [`09-procedural-flower-quality-standard.md`](guides/09-procedural-flower-quality-standard.md) | 程序化花朵视觉质量规范（检查清单） |
| 42 | [`42-atmosphere-look.md`](guides/42-atmosphere-look.md) | 氛围感调色规范：氛围层的五个可操作维度与量化指标、视觉方向层 / 氛围层分层契约、`look.ts` 通用结构与两条渲染轨道的落点差异、`wind-maple` 设计定稿与实测、铁律与验收流程 |

### platform — 平台能力

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 06 | [`06-ux-information-architecture.md`](platform/06-ux-information-architecture.md) | UX 与信息架构：发现 → 理解 → 体验 |
| 08 | [`08-ambient-audio.md`](platform/08-ambient-audio.md) | 程序化配乐设计（每场景 2 首） |
| 12 | [`12-cover-art-pipeline.md`](platform/12-cover-art-pipeline.md) | 封面取帧管线（真实渲染帧） |
| 23 | [`23-timeline-subtitle-ui.md`](platform/23-timeline-subtitle-ui.md) | 时间轴整理与画面字幕、默认单次播放 |
| 25 | [`25-viewport-chrome-v7.8.md`](platform/25-viewport-chrome-v7.8.md) | 视口顶栏与播放条 |
| 26 | [`26-scene-only-controls-v7.9.md`](platform/26-scene-only-controls-v7.9.md) | 场景专属控制收敛 |
| 27 | [`27-uxui-fullbleed-v8.md`](platform/27-uxui-fullbleed-v8.md) | UX/UI 全铺重构 |
| 28 | [`28-detail-page-structure-v8.1.md`](platform/28-detail-page-structure-v8.1.md) | 详情页结构重排 |
| 29 | [`29-detail-focus-v8.2.md`](platform/29-detail-focus-v8.2.md) | 详情页聚焦重构 |
| 30 | [`30-volume-control-v8.3.md`](platform/30-volume-control-v8.3.md) | 竖向音量控制 |
| 31 | [`31-scene-pointer-language-v8.4.md`](platform/31-scene-pointer-language-v8.4.md) | 场景指针语言 |
| 39 | [`39-three-r187-upgrade.md`](platform/39-three-r187-upgrade.md) | three r175 → r187 升级、UnrealBloomPass 泛光换算、已完成场景回归、Gaussian-Splat-Lite 接入准备 |

### plan — 计划与待办

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| — | [`plan/README.md`](plan/README.md) | 跨会话待办唯一事实来源：决策记录（氛围层 look 与视觉方向分层、wind-maple 接入 look、滚轮叙事以场景级 opt-in 落地于 frostborn、tileNoise→mistBank 暂不做、地形图等地形场景）、GSL 参考示例复用优先级（storm-meadow 剩余 / reveal 可逆光轨 / water-simulation / glass-refraction / particle-morph）、工程待办、已完成归档 |

### research — 参考研究

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| — | [`README.md`](research/README.md) | 参考研究清单：外部项目的 GitHub 地址、在线演示/文档/工具入口、锁定版本与本地路径、20 个示例的演示链接与参考价值 |
| — | [`gaussian-splat-lite.md`](research/gaussian-splat-lite.md) | Gaussian-Splat-Lite 研究：渲染管线/排序/格式/流式 LOD/WASM、wind-maple 源码复用、20 个示例的 A/B/C 档复用清单、wakeField / 草叶弧线 / rollOff / 薄膜色 / 离轴平面镜 / 指针笔刷采样 / 噪声贴图 / 四通道地形图落地记录、生命周期与模块规范 |

### scenes — 单作品记录

**mud-and-skylight · 淤泥与天光**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 34 | [`34-mud-and-skylight.md`](scenes/mud-and-skylight/34-mud-and-skylight.md) | 重构记录、材质与氛围修正、水下淤泥世界（v2） |

**memory-tree · 记忆之树**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 14 | [`14-memory-tree-rewrite.md`](scenes/memory-tree/14-memory-tree-rewrite.md) | 重写设计与踩坑记录 |
| 15 | [`15-memory-tree-cinematic-revision-plan.md`](scenes/memory-tree/15-memory-tree-cinematic-revision-plan.md) | 电影化改版方案（第三轮） |
| 16 | [`16-memory-tree-30s-cut-and-effects-library.md`](scenes/memory-tree/16-memory-tree-30s-cut-and-effects-library.md) | 30 秒八镜头分镜与效果图层库（第四轮） |
| 17 | [`17-contour-tree-subject.md`](scenes/memory-tree/17-contour-tree-subject.md) | 参考剪影 → 骨架 Subject（第五轮） |
| 18 | [`18-wishing-tree-decorations.md`](scenes/memory-tree/18-wishing-tree-decorations.md) | 许愿树装饰：灯笼 / 许愿牌 / 漂流瓶 |
| 19 | [`19-memory-tree-v7-review-and-fixes.md`](scenes/memory-tree/19-memory-tree-v7-review-and-fixes.md) | 回到记忆树：评审结论与 v7 修正 |
| 20 | [`20-memory-tree-root-system.md`](scenes/memory-tree/20-memory-tree-root-system.md) | 根脉：剪影 subject 接上程序化根系（v7.1） |
| 21 | [`21-memory-tree-v7.3-v7.4.md`](scenes/memory-tree/21-memory-tree-v7.3-v7.4.md) | 主干实体、圆角化建管、细枝管径门 |
| 22 | [`22-memory-tree-v7.5-brightness.md`](scenes/memory-tree/22-memory-tree-v7.5-brightness.md) | 整体提亮 |
| 24 | [`24-memory-tree-v7.7-final-hold.md`](scenes/memory-tree/24-memory-tree-v7.7-final-hold.md) | 终帧定格与播放模式 |
| 32 | [`32-memory-tree-pointer-interaction-v8.5.md`](scenes/memory-tree/32-memory-tree-pointer-interaction-v8.5.md) | 场景内指针交互（水面涟漪 / 树上落光） |
| 33 | [`33-memory-tree-trunk-realism-v8.6.md`](scenes/memory-tree/33-memory-tree-trunk-realism-v8.6.md) | 主干实体化与树皮（v8.6–v8.10） |

**tiger-awakening · 光之觉醒**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 13 | [`13-tiger-awakening-redesign.md`](scenes/tiger-awakening/13-tiger-awakening-redesign.md) | 轮廓拟合 SDF 虎首、光束与眼神 |

**peony-glow · 微光牡丹**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 02 | [`02-peony-glow-implementation.md`](scenes/peony-glow/02-peony-glow-implementation.md) | 技术实现文档 |
| 07 | [`07-peony-plant-realism.md`](scenes/peony-glow/07-peony-plant-realism.md) | 植株真实感 Pilot |
| 10 | [`10-atmosphere-design-for-peony-glow.md`](scenes/peony-glow/10-atmosphere-design-for-peony-glow.md) | 氛围设计手记 |

**plum-rain · 夜梅微雨**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 04 | [`04-plum-rain-review-and-design.md`](scenes/plum-rain/04-plum-rain-review-and-design.md) | 评审吸收与三维重构（旧版 12s 四幕，历史记录） |
| 35 | [`35-plum-rain-v2-starry-branch.md`](scenes/plum-rain/35-plum-rain-v2-starry-branch.md) | v2 重构：30s 八幕「借与还」、108 朵实例化梅、星枝与镜面水池；v2.3 增补离轴平面镜捕获（按创作母本 v2.3） |

**particle-fountain · 星屑琉璃瓶**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 05 | [`05-vfx-primitives-and-fountain.md`](scenes/particle-fountain/05-vfx-primitives-and-fountain.md) | 粒子特效底座升级与旧版喷泉实现记录（历史） |
| 36 | [`36-particle-fountain-v2-pour-a-galaxy.md`](scenes/particle-fountain/36-particle-fountain-v2-pour-a-galaxy.md) | v2 重构：30s 八幕「倒出与收回」、琉璃瓶 + 光海主体、同一批粒子的涌泉 / 星海 / 漏斗（按创作母本 v2.0） |

**butterfly-starmap · 霜蝶**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 37 | [`37-butterfly-starmap.md`](scenes/butterfly-starmap/37-butterfly-starmap.md) | 30s 八幕「饲灯成星」：YXZ 飞行物理 + 泪滴火舌/暖流/融霜/风雪 + 320 星逐星点亮 + 连续运镜与「雪夜炉火」氛围 + 球面天幕环境（按创作母本 v3.3） |

**chrysalis · 化蛹**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| — | [`化蛹-技术转译.md`](scenes/chrysalis/化蛹-技术转译.md) | 导演评审 + 六维评级（3.5/5，有条件通过）+ 本地/全网复用调研 + 逐层技术拆解 + 最小原型 P1–P4 + 母本 v1.1 修订清单 |
| 44 | [`44-chrysalis.md`](scenes/chrysalis/44-chrysalis.md) | 30s 八幕「化开旧的，只留一粒化不开的旧斑」：半透琥珀蛹主体（壳 / 虫影 / 4 原基 / 旧斑 / 成蝶 / 新幼虫 / 叶与丝，两代同根装配保证闭环）+ 1200 粒光尘三形态（`cellDust`）+ 亮缝与壳内光（`seamLight`）+ `look` 氛围调色（amber 默认 / natural）+ 6 分镜循环运镜 + 两首配乐；含"壳过亮像灯罩""裂壳贯穿全长""空壳坠落后壳内光悬空""湿翅脉冷青"等 14 条踩坑 |

**fire-silver-bloom · 火树银花**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 38 | [`38-fire-silver-bloom.md`](scenes/fire-silver-bloom/38-fire-silver-bloom.md) | 30s 八幕「火把春天烧进疤里」：焦树物理主体 + 432 颗粒子的烟花 / 银灰 / 银花三形态（按创作母本 v1.0） |

**wind-maple · 风过枫林**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 40 | [`40-wind-maple.md`](scenes/wind-maple/40-wind-maple.md) | 30s 八幕「风把一树的红交给草地，光又把它读回天空」：红枫 / 草面物理主体 + 统一风场、落叶、光柱、悬停尾迹（按创作母本 v1.4，逐段屏幕采样，参考 GSL wind-maple / storm-meadow）；v1.3 新增「氛围调色」开关 `look`（cinematic 暮色胶片 / natural 写实原样）+ `grassTint` 草叶乘色槽 + 光柱不透明度倍率 |

**cloud-rift · 云隙**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 41 | [`41-cloud-rift.md`](scenes/cloud-rift/41-cloud-rift.md) | 30s 八幕「风经过大地，光曾来过，万物记住了那一瞬」：四向自洽孤岛主体（`coastDist` 四向岸线 + 六层 23 万草叶覆盖 360°）+ 风暴天幕 / 撕裂状云隙 / 5 条错开光柱 / 地形高度驱动的水线 / 破碎金色浪尖 / 普通混合低空雾 + `look` 氛围调色开关（cinematic 默认 / natural 写实）+ 可拉远俯瞰全岛（`maxDistanceScale 2.6`）；按创作母本 v1.1，含"加法雾色经 ACES 偏绿""四向孤岛""两种 hash 岸线错位"等 13 条踩坑 |

**frostborn · 霜脉**

| 编号 | 文档 | 一句话 |
| :--- | :--- | :--- |
| 43 | [`43-frostborn.md`](scenes/frostborn/43-frostborn.md) | 180s 七幕单次叙事 + 全仓库首个滚轮叙事场景：确定性六方枝晶实例几何（`frostCrystal` 四材质 / 晶核 `plate` 模式 / 顶点着色器按进度生长）+ 冻面霜脉水珠（`frostPane`）+ 天幕 / 逆光冷雾 / 悬浮霜尘（`frostDust`）+ 前景剪影冰枝与电影化调色 + 单程运镜（`loop:false`）+ 平台 opt-in 能力（`interaction:'scroll'`、`ScrollNarrative`、`autoplay:false`、`setCameraInteractive`）；含"晶核碎针""薄片发白""冻面豹纹""破晓暖雾洗屏""三分钟帧号超出校验器"等 17 条踩坑 |

## 约定

- 一篇文档只回答一个问题：创作母本回答「为什么这样拍」，架构文档回答「分层怎么定」，单作品文档回答「怎么实现、踩过什么坑」。
- 新增作品：先写 `creative/<scene-id>.md`（故事 + 逐帧脚本 + 发散指令），再写 `scenes/<scene-id>/35-....md` 记录实现。
- 修改画面后同步三处：`scenesRegistry.ts` 描述、`sceneDetails.ts` 的 statement / prompt（并升版本号）、对应 `creative/<scene-id>.md` 的锚点表。
- 历史编号不改名；移动或改名文档时必须同步全仓库引用（`grep -rn "docs/<编号>"`）。
