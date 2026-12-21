# 35 · 《夜梅微雨 · 落花星雨》v2 重构：30 秒八幕「借与还」与星枝

> 依据创作母本 `docs/creative/plum-rain.md`（v2.3：故事 / 因果链 / 效果规格 / 每 0.5s 逐帧表 / 帧精确锚点 / 发散指令 / 验收清单）。
> 整体替换旧版 12s 四幕实现（`objects/PlumVaseAndBranches.ts`、`PlumRainSystem.ts`、`WaterRippleSurface.ts` 已删除，
> `src/scenes/plum-rain/objects/` 目录已移除）。旧版评审结论保留在 `docs/scenes/plum-rain/04-plum-rain-review-and-design.md`。
> 场景 id 仍为 `plum-rain`，注册表、详情、配乐、封面脚本同步迁移。

## 1. 场景定位与轨道判定

**物理主体轨道**：主体是「一瓶梅」——梅瓶、岸石、梅枝、108 朵五瓣梅花，有解剖（花瓣 / 萼片 / 蕊丝 / 花药 / 含苞度）、
有 PBR 式布光、湿润与逆光透射。星子虽然是加法发光，但它的位置由倒影几何解析决定（`computeStarRest`），
不是独立的粒子场，所以也归在主体库 `src/subjects/flora/plum/stars.ts`。
可复用的环境层（镜面水池、夜雨雨丝、阴夜天幕、贴水薄雾）放 `src/effects/`，场景只做编排。

## 2. 分层落位

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 主体 | `src/subjects/flora/plum/palette.ts` | `PlumFlowerPalette`：瓶釉 / 石 / 枝 / 花瓣 / 花蕊 / 星 / 星枝 16 个色槽 |
| 主体 | `src/subjects/flora/plum/vessel.ts` | 梅瓶 / 岸石位置、器形剖面、`plumVaseOuterRadiusAt` 与 `plumVaseClearance`：骨架避让瓶体与瓶口内径的唯一事实来源 |
| 主体 | `src/subjects/flora/plum/morphology.ts` | `buildPlumSkeleton(seed)`：6 主枝 + 3 分叉 + 短刺，折线骨架 + Chaikin 圆角化，108 个锚点（位置 / 法向 / 大小 / 开度 / 暖度 / 相位 / `reach`）；`PLUM_LANDING_Y` + `plumLandingPoint` 给出花位正下方的水面落点（岸石外、相机无关） |
| 主体 | `src/subjects/flora/plum/blossom.ts` | 合并几何：五瓣 + 萼片 + 蕊丝 + 花药，属性 `aLocal / aRot / aPart`，`aOpen` 在顶点着色器里开合（含瓣爪弯折） |
| 主体 | `src/subjects/flora/plum/hardware.ts` | 梅枝渐细管（折线路径 + 平行输运 + 节环）、`PLUM_VASE_PROFILE` 车削素瓷瓶、青黑岸石 |
| 主体 | `src/subjects/flora/plum/materials.ts` | 共享 uniforms（主光 / 轮廓光 / 环境光 / 湿润 / 星枝 / 涟漪 / 镜像）、4 个主体材质（含镜像宏 `uMirror`）、星枝加法材质、`GLSL_NOISE / GLSL_RIPPLE_DISPLACE / GLSL_MIRROR_LIGHT` |
| 主体 | `src/subjects/flora/plum/arrangement.ts` | `createPlumArrangement`：108 朵 `InstancedMesh` + 共享同一份 `instanceMatrix` 的镜像根、星枝网格、每帧 `update(progress, timings, fallSpeed, env)`；生命周期 attached → falling → floating（一直浮到归枝，随水流漂散）→ rising → attached |
| 主体 | `src/subjects/flora/plum/stars.ts` | `computeStarRest`（倒影落点）、`createPlumStars`：108 点 `Points`，按落水 / 离水时刻显隐、星枝期增亮 |
| 效果 | `src/effects/atmosphere/planarMirror.ts` | v2.3：离轴平面镜捕获，镜面矩形作反射相机近平面、`setViewOffset()` 对准当前机位；导出线性纹理与 `{centerX, centerZ, width, height}` rect，`dispose()` 释放 RT |
| 效果 | `src/effects/atmosphere/mirrorPool.ts` | 半透墨色水面：按世界坐标把反射纹理映射回镜面 UV 后低强度混入；18 槽位解析涟漪写进共享 `uRipples`（12 落花 + 6 互动，落花涟漪写在花的真实落点）+ 程序化小雨纹（中心溅点、随距离淡出）+ 倒影扰动 |
| 效果 | `src/effects/particles/rainStreaks.ts` | 1040 根实例化细短雨丝（长 0.06–0.17、宽 0.0016–0.0034、斜度 0.15、头尾渐隐、深度衰减），整数倍频下落，按 `amount` 门控 |
| 效果 | `src/effects/atmosphere/overcastNightSky.ts` | 阴夜圆筒天幕：墨蓝→灰蓝渐变、云后月晕、低频云絮、远星 |
| 效果 | `src/effects/atmosphere/mistBank.ts` | 复用：贴水薄雾带 |
| 场景 | `src/scenes/plum-rain/` | `config.ts`（配色 / 参数 / 机位）/ `choreography.ts`（8 条包络）/ `schedule.ts`（落花时间表）/ `cameraMove.ts`（8 镜）/ `index.ts`（编排；`beforeRender()` 在相机更新后捕获离轴反射，隐藏水面自身与旧镜像克隆） |

依赖单向：`subjects/flora/plum/` 不 import `effects/` 或 `scenes/`。涟漪数组 `uRipples` 由场景创建，
作为参数传给 `createPlumArrangement` 与 `createMirrorPool`——是数据契约，不是跨层 import。
离轴反射同理：场景把 `planarMirror.texture` 与 `rect` 交给 `mirrorPool`，`mirrorPool` 不反向持有捕获相机。

## 3. 时间轴与因果联动

30s / 1800 帧 / 八幕，phase id 与镜头 id 一一对应。所有信号由归一化 `progress` 解析求值，不存状态：

| 幕 | 进度 | 时间 | 镜头 | 关键联动 |
| :--- | :--- | :--- | :--- | :--- |
| 瓶中·一枝 | 0.0000–0.1167 | 0–3.5s | `still-branch` 极慢推镜 | 静帧：瓶 / 枝 / 108 花 / 墨镜倒影；雨 0、星 0、涟漪 0 |
| 夜雨·初湿 | 0.1167–0.2333 | 3.5–7s | `first-rain` 缓侧移 | 雨起（0.1167）→ 湿瓣 → 5.2s 第一朵离枝 → 6.0s 第一星 + 第一圈涟漪 |
| 落花·成星 | 0.2333–0.3833 | 7–11.5s | `falling-stars` 推近压低 | 离枝加速（11.5s 已落 90 朵）；倒影安定度下降，被涟漪撕碎 |
| 星雨·最盛 | 0.3833–0.5333 | 11.5–16s | `star-rain` 继续压向水面 | 雨量峰值 1.0（0.3833–0.45）；13.5s 落花峰值；星群密度超过枝上花 |
| 枝空·见骨 | 0.5333–0.6833 | 16–20.5s | `bare-branch` 微仰看枝骨 | 18.0s 第 107 朵离枝、19.1s 最后落水；枝骨（折角 / 节 / 刺）成为主角 |
| 水满·星枝 | 0.6833–0.8167 | 20.5–24.5s | `starry-branch` 升高俯瞰 | 星枝包络 0.6833 起、0.7667（23.0s）达峰；倒影最静（0.95）；星子增亮增大 |
| 雨歇·星升 | 0.8167–0.9167 | 24.5–27.5s | `stars-return` 缓缓抬起 | 雨收（0.85 归零）、星枝收回（0.9167 归零）；26.0s 起星逐颗熄灭、浮花从水面升起 |
| 归枝·待明 | 0.9167–1.0000 | 27.5–30s | `loop-close` 精准回位 | 29.0s 全部归位合苞；雨 / 星 / 星枝 / 涟漪 / 湿润回到 F0001 |

**落花时间表（`schedule.ts`，确定性）**

- 名次：108 个锚点按 `reach` 降序（离瓶口越远越先松手；同距高的先落）。名次 `rank` 在累计离枝计数越过它的时刻离枝。
- `RELEASE_COUNT_KEYS`：5.2s:0 → 6.0:1 → 7.0:9 → 8.0:24 → 9.0:44 → 10.0:65 → 11.5:90 → 12.0:93 → 13.5:101 → 15.0:105 → 16.5:106 → 18.0:107。
- 下落时长 `fallSec = 0.8 + 0.3 * rank/107`（0.80–1.10s）：第一朵 5.2+0.8 = 6.0s 触水，最后一朵 18.0+1.1 = 19.1s 触水。
- 归枝：`returnStart = 26.0 + 1.5 * rank/107`，升空 `riseSec = 1.15 + 0.35 * heightT`（被 `29.0 − returnStart` 截断，下限 0.6），全部 ≤ 29.0s 归位。
- **守恒**：花本体始终 108 朵（枝上 + 下落 + 水面漂浮 + 归枝）；星是花在水里的光，与已落水的花一一对应，可见性由 `landAt`（出生）与 `returnStart`（熄灭）解析给出。
- **落点与星位分离**：`plumLandingPoint(anchor)` 给出花位正下方的水面落点（x/z 带确定性小漂移 ±0.09/±0.07；若落在岸石占地内，沿径向推开并给不同的额外距离 0.02–0.44 + 角度抖动，避免挤成一圈），y = `PLUM_LANDING_Y`（0.022）；落点不随相机变化。`landAt` 触水后花平躺浮着，**不沉没、不淡出、不消失**；`flow = (p - landAt) * (0.9 + 0.5 * a.warm)` 给出左向为主的解析漂移（越早落的花漂得越远），归枝时冻结在 `returnStart`。涟漪槽与 `chime` cue 都写在落点。
- **连续交接**：归枝从花自己漂浮的位置起，位置（含漂移与起伏）、姿态（先平躺→翻卷→回正）、尺寸（0.86→1）、开度（0.38→0.24→a.openness）都与漂浮末帧/枝上首帧连续，不在水面「跳一下」；`arrangement.update` 不再接收 `starPositions`，星位只由 `stars.ts` 自己使用。
- **星落在倒影上**：`computeStarRest(anchor, cameraPos)` 把锚点关于水面镜像后沿视线投影到 y = 0.022，
  `t = clamp(cy / (cy + anchor.y), 0, 0.94)`；机位一变星群落点随之重算，始终排成枝的倒影。星与触水同刻在倒影位亮起，花始终浮在真实落点附近；星是花的光，与花同生同灭，归枝时星熄灭、花从自己漂浮处升起。

**包络（`choreography.ts`，`sampleCurve` 分段 smoothstep，端点导数为零）**

| 包络 | 起点 | 峰值 | 归零 / 回归 | 驱动 |
| :--- | :--- | :--- | :--- | :--- |
| `rainAmount` | 0.1167 | 1.0 @ 0.3833–0.45 | 0.14 @ 0.8167，0 @ 0.85 | 雨丝门控、雨纹、雾、月晕压暗 |
| `wetness` | 0.05 | 1.0 @ 0.3833–0.8167 | 0.05 @ 1.0 | 花瓣 / 枝 / 瓶的湿润透光 |
| `starBranch` | 0.6833 | 1.0 @ 0.7667–0.8 | 0 @ 0.9167 | 星枝网格辉光、星子增亮增大、暗角微收 |
| `starGlow` | 1.0 | — | 0.86 @ 0.9，1.0 @ 1.0 | 星子整体亮度 |
| `reflectionStability` | 0.86 | 最低 0.5 @ 0.45；0.95 @ 0.7667 | 0.86 @ 1.0 | `uMirrorDistort = 0.55 + 0.75 * (1 − stability)` |
| `moonGlowEnergy` | 1.0 | 最低 0.5 @ 0.5333 | 1.0 @ 0.9–1.0 | 天幕月晕 |
| `mistEnergy` | 0.55 | 1.0 @ 0.3833 | 0.55 @ 1.0 | 贴水薄雾密度 |

## 4. 配置与契约

- 引擎侧无新增契约：复用 `ink-dawn` 灯光 mood、`CameraMove.shots` 硬切与呼吸、`emitCue('petal' | 'chime')`、`context.disposables`。
- 场景：`PLUM_SUBJECT_FRAME`（含竖屏收窄框）、3 个机位预设（`poetic-full` 全幅雅集 / `branch-macro` 疏影枝头 / `mirror-stars` 镜水星枝）、
  6 个参数（夜雨密度 0.85 / 落花缓急 1.0 / 涟漪光感 1.0 / 星子亮度 1.0 / 水镜清浊 0.72 / 泛光强度 0.5）、4 套配色
  （藏青夜梅 / 青瓷霜雪 / 朱砂墨韵 / 月白素影）。`fallSpeed` 变化时同步 `stars.refreshSchedule`。
- 后处理：Bloom `{strength: 0.5, radius: 0.5, threshold: 0.88}`、曝光 1.05、grade `{vignette: 0.4 − 0.03·starBranch, grain: 0.04, contrast: 0.2, lift: 0.04, shadowTint '#3d566b', highlightTint '#f4ead9', chromatic 0.001, dither 1.0}`。
- 互动：沿 `renderer.domElement` 监听——按下（主键）strength 1.2；按住移动 150ms 节流 strength 0.55（`reducedMotion` 关闭）；走 `mirrorPool.raycastAndSpawnRipple` 占 6 个互动槽位，按真实 `delta` 老化，暂停时仍可互动。
- 声音：正向连续播放跨过 `releaseAt` 发 `petal`（200ms 节流）、跨过 `landAt` 发 `chime`（170ms 节流）。
- 封面：`public/assets/images/effect_plum_rain_cover.jpg`（进度 0.767 星枝成形），`scripts/capture-covers.mjs` 的 `'plum-rain'` 已改为 `0.767`。

## 5. 迭代中踩过的坑（都已修）

1. **`uMirror` 重复声明**：四个主体片元着色器各自声明 `uniform float uMirror;`，而 `GLSL_MIRROR_LIGHT` 里也声明了，整批材质编译失败。
   → 只在 `GLSL_MIRROR_LIGHT` 声明一次；镜像宏只覆盖 `uMirror` 与镜像变换。
2. **星子变成巨大光斑**：点尺寸按透视投影 `size * (viewportH / 2tan(fov/2)) / (-mv.z)`，`uSizeScale ≈ 1390`，屏幕上全是几十像素的圆盘。
   → 改为近似恒定屏幕尺寸：`uSizeScale = viewportH / 110`、`atten = clamp(4.8 / max(2.6, -mv.z), 0.55, 1.0)`、`gl_PointSize = clamp(size * uSizeScale * atten, 1.5, 22)`；光晕 0.34、星芒 `0.18 + 0.26 * vBranch`。
3. **涟漪泛白成靶环 / 左下角一团泛光**：先换不透明绿水面、不透明水色、红星空、绿花等探针逐层排除，确认泛光团来自水面片元的加法高光。
   → 细环（`wid = 0.018 + 0.06z`）、`ring` 上限 1.2、角向断续 `0.68 + 0.32 sin(6θ + 11z + 3.1r)`、距离衰减 `lineAtten = clamp(4.5 / max(1.8, camDist), 0.3, 1)`、压低系数；雨纹同样细碎。
4. **画面底部出现黑弧（像山丘边）**：天幕圆筒高度只有几十，半透水面下透出了筒底。
   → `overcastNightSky` 默认 `height 150 / centerY −22`，并把「几何中心」与「方向求值中心」分开（`domeCenterY = 2` 作为 uniform 传入）。
5. **星枝被下缘裁掉 / 0.70 时镜头看向天空**：第 6 镜第一个键原本在 `at: 0.5`，前半段相机还停在仰视空枝的姿态。
   → 在 `at: 0.12` 加早键（`elevation 8.5, zoom 1.1, target y −0.75`），0.767 与 0.70 都能完整看到星枝；0.82 仍全幅。
6. **花瓣过曝**：降低花瓣 diffuse（0.98→0.74）与透射（0.95→0.72），Bloom 阈值 0.86→0.88、默认强度 0.55→0.5。
7. **倒影比本体还亮**：镜像压暗 `uMirrorDim` 0.82→0.58。
8. **星枝读不出来**：辉光输出 `0.62/0.46 → 0.9/0.6 → 1.35/0.82`，同时星枝期星子尺寸 ×(1 + 0.7·uStarBranch)、透明度 +0.55·uStarBranch（上限 1.25）。
9. **时间表首稿损坏 + 计数上限 106**：重写 `schedule.ts` 并让 `RELEASE_COUNT_KEYS` 到 107，保证 108 朵全部离枝、全部归位。
10. **调试探针**：`mirrorPool.ts`、`stars.ts`、`materials.ts` 的片元输出已全部还原为正式代码（无残留 `return;` / `DEBUG`）。
11. **枝条穿瓶（结构错误）**：用户截图指出「结构不太对，穿在了瓶子上面」。根因：`PLUM_NECK` 定在 y=1.08（口沿 y=1.166 之下 0.086），三支主枝从瓶颈内以 25°–48° 仰角直接向外长，第一段就横穿瓶颈壁；`fork3` 也从瓶口点近乎水平向左伸出，等于从颈壁捅出来。
    → 新增 `vessel.ts` 作为器形唯一事实来源；`PLUM_NECK` 改到瓶颈内局部高度 0.99（y=1.10）；每支主枝前面接一段「瓶口段」——从 `PLUM_NECK` 竖直穿到口沿之上 0.034 的**出瓶点**（沿水平走向偏 0.012–0.02），过了口沿才转向；`growBranch` 新增 `avoidVase`：每一步按 `plumVaseClearance(p, r) ≥ 0.045` 检查，蹭到瓶身就把方向抬起（`dir.y ≥ 0.42`）并径向外推重迈，兜底提到口沿之上；`fork3` 改为从 `main1` 的 t=0.2 处分出（已出瓶）；花位加 `tFloor = (collarLength + 0.06) / arcLength`，瓶口段不长花。
    → 用 `D:/tmp/plum-geom-probe.ts`（esbuild 打包）逐段细采样验证：19 条枝 `wallHits = 0`、`mouthViolations = 0`，过口沿时径向 0.008–0.013 + 管半径 0.024–0.031 ≤ 口内半径 0.064；108 个花位无一落在瓶壁内；「疏影枝头」微距复拍确认三枝从瓶口内升起、口沿之上才分叉。
12. **花瓣落进倒影 / 雨不像雨**：用户截图指出「花瓣应该落在水面上，并且雨有些奇怪，不太真实」。根因：旧版把落点直接设为 `computeStarRest`（倒影位），花沿斜线飘进水里 0.6–1.0 单位的深处，在暗背景上像落进天空；涟漪也跟着写在倒影位。雨丝宽长亮（500 根、0.9–1.5 长、斜度 0.22）且雨纹半径长到 0.5 以上，远看是一层斜线雨幕和满屏靶环。
    → 落点与星位**解耦**：`plumLandingPoint` 让花竖直落在自己枝位的正下方水面（岸石外、相机无关）；`arrangement.ts` 新增水面停留阶段（花平躺、随涟漪轻漂；初版 0.55s 后下沉淡出，坑 13 改为全程漂浮）；`mirrorPool` 的 `MirrorPoolDrop.landing` 改为实际落点并去掉 `mirrorRestOnWater`，移除 `MirrorPoolFrame.cameraPosition`；星仍在按机位算出的倒影位亮起，保留「星枝」叙事。
    → 雨丝改为 1040 根、长 0.06–0.17、宽 0.0016–0.0034、斜度 0.15、不透明度 0.19、头尾渐隐 + 深度衰减 + 远近淡出；雨纹改成 0.26 网格、半径 0.004→0.032 的小溅点，`detailFade` 在 5–12 单位外淡出，避免远处靶环。
    → 复拍 0.30 / 0.42 / 0.46 / 0.767 / 0.88：花落在石旁水面、平躺有镜像和涟漪，星仍组成星枝；雨退成细弱夜雨，不再抢主体。
13. **落花在水面消失 / 挤成白色花环**：用户指出「落下去的花不应该消失，消失了不够高级，不符合现实」。根因是坑 12 的 `resting` 阶段在 0.55s 后把花缩小淡出，星阶段花 `scale = 0`；花本体不再在场。直接让花一直显示后，46/108 个落点被推到同一半径 `PLUM_STONE_RADIUS + 0.05`，在岸石旁挤成一圈亮白花环。
    → 生命周期改为 attached → falling → **floating** → rising → attached：花从 `landAt` 一直浮到 `returnStart`，不沉没、不淡出、不消失；`arrangement.update` 去掉 `starPositions` 参数，归枝从花自己的漂浮位置起。为使交接不跳帧，漂浮末帧与归枝首帧的位置（含 `flow` 漂移与 sin 起伏）、姿态（平躺 yaw `a.phase + 0.6` → 翻卷 → 回正）、尺寸（0.86 → 1）、开度（0.38 → 0.24 → `a.openness`）逐项对齐；下落末段也提前收到同一尺寸 / 开度。
    → `plumLandingPoint` 的岸石避让不再统一推到固定半径：按 `anchor.index / phase` 给 0.02–0.44 的额外距离与 ±0.12 rad 角度抖动；漂浮期再加解析水流漂移 `flow = (p - landAt) * (0.9 + 0.5 * a.warm)`（左向为主、越早落漂得越远），让 108 朵花自然散开。星仍是花在水里的光，两者同生同灭，守恒口径改为「花本体始终 108 朵」。
    → 复拍 0.42 / 0.60 / 0.767 / 0.88 / 0.95：花全程可见、随水流自然的漂浮带；0.88 花从水面升起归枝，0.95 全部归枝、水面回墨镜。

## 6. 验收与取帧

- `npm run typecheck`、`npm run build` 通过。
- 截图核验（`BASE_URL=http://localhost:3009`，1440×1080，暂停 + 隐藏 HUD）：
  0.05（开场墨镜）/ 0.135（初雨）/ 0.20（雨丝 + 满枝 + 雨纹）/ 0.30 / 0.50 / 0.60 / 0.62 / 0.70 / 0.74 / 0.767（星枝成形，封面）/ 0.82 / 0.85 / 0.88 / 0.95；
  竖屏 540×960 核验 0.05 与 0.767（主体框完整，不裁枝也不裁星枝）。
- 「疏影枝头」微距预设核验瓶口结构（0.05，全幅 + 瓶口特写）：三支主枝从瓶口内穿出、口沿之上才分叉，颈壁 / 瓶肩无穿模；几何探针 `wallHits = 0`。
- 落花 / 夜雨修订后复拍 0.30 / 0.42 / 0.46（含水面局部裁切）/ 0.767 / 0.88：花落在石旁水面、有镜像与涟漪，星仍组成星枝；雨为细短低亮夜雨，远处水面无成片白圈。
- 全程漂浮修订后复拍 0.42 / 0.60 / 0.767 / 0.88 / 0.95：花从触水到归枝一直在场，随水流散成自然漂浮带；0.88 从水面升起归枝，0.95 全部归枝、水面回墨镜；封面 0.767 重取。
- 未逐一截图核验（逻辑已接）：另外三套配色、「镜水星枝」预设、点击 / 轻拂互动涟漪、`petal / chime` 音频反馈。
- 三处同步：`scenesRegistry.ts`（描述 / 技术栈 / 亮点 / 封面路径）、`sceneDetails.ts`（statement + prompt v2.2）、
  `docs/creative/plum-rain.md`（v2.2，§10 实现对应表）；`docs/README.md` 已登记本文档（编号 35）。
