# 38 · 火树银花 · 灰烬里的春（fire-silver-bloom）实现记录

> 对应创作母本：`docs/creative/fire-silver-bloom.md` v1.0
> 场景 id：`fire-silver-bloom` · 30s / 60fps / 1800 帧 · 首尾无缝闭环

## 1. 这一件作品在做什么

反用成语「火树银花」：不做一棵会喷烟花的树，也不做把焦枝照成金枝的奇观。这里是一棵被烧焦的树，在元宵夜接住烟花落下的银灰；灰落进裂纹，焦枝开出银花；花谢成灰，灰渗进树皮变成芽——火没有毁掉它，只是把春天烧进了骨头里。

观众复述句：**「烧焦的树接住烟花的灰，开出银花，天亮前灰变成了芽。」**

## 2. 分层归属

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 物理主体 | `src/subjects/flora/charredTree/geometry.ts` | 主干（半径 0.15→0.03，尖梢）+ 六条主枝（0.042→0.003，带肘弯）+ 十八条细枝（0.011→0.0012）渐细管；`aArc` / `aRadius` 弧长属性；12 簇裂纹采样锚（六主枝中段 / 三枝梢 / 三段主干） |
| 物理主体 | `src/subjects/flora/charredTree/index.ts` | 焦树：程序化炭化树皮（`onBeforeCompile` 注入）、六处旧银芽（柔光点 + 短暖线）、`sampleCrackWorld(count)` 输出裂纹世界坐标 |
| 物理主体 | `src/subjects/flora/charredTree/ground.ts` | 薄、哑光、暗的夜地面，无展台 / 无倒影 |
| 场效果 | `src/effects/particles/fireAshBloom.ts` | 同一批 432 颗粒子的烟花 / 银灰 / 银花三形态，位置全部在顶点着色器按进度解析求值 |
| 可复用效果 | `src/effects/atmosphere/gradientDome.ts` / `layeredStars.ts` / `softGlow.ts` | 墨蓝渐变天幕、远 700 / 中 200 / 近 20 三层星、银花柔光 |
| 场景编排 | `src/scenes/fire-silver-bloom/` | `config.ts`（4 配色 / 6 参数 / 3 机位）、`choreography.ts`（叙事包络）、`cameraMove.ts`（8 分镜闭环运镜）、`index.ts`（编排、cue、指针互动） |
| 配乐 | `src/audio/music/scores.ts` | 主曲「余烬 · G 小调夜曲」60 BPM 4/4 音色 `rain`；副曲「春芽 · D 小调圆舞」92 BPM 3/4 音色 `pulse`；`FIRE_BLOOM_SECTIONS` 八幕能量 |

依赖方向保持单向：`subjects` 不 import `effects` / `scenes`；粒子层不认识树，每帧由场景调用 `tree.sampleCrackWorld(432)` 写入 `position` 属性，所以银花永远长在裂纹采样点上。

## 3. 关键实现决定

### 3.1 焦树是物理主体：先有形，再有皮

- 主干是真正的树干：从 y=−0.04 到 y=1.48 半径 0.15→0.03，不再一路收到针尖——早期版本主干在 y≈1.0 处只剩 0.05，被六条同样粗的枝基盖住，整棵树读成一把交叉的扁带。主枝从 y=0.80–1.00 的树心分出（基部埋在主干里），出皮后各自带肘弯与三条短细枝，左右不对称。
- 树皮颜色在着色器里做**去饱和**：`charcoal = mix(bark, gray(bark), 0.5)`，鳞片用 `bark.lerp(crack, 0.24)`，整体再乘 `0.66 + 0.5·grain`。共享的 `nocturnal-cool` 棚灯（RoomEnvironment 全向平光 + key 1.45）会把任何偏暖的漫反射洗成棕褐色；把 `envMapIntensity` 压到 0.12 并去饱和后，冷光下读作炭黑而不是木纹。
- 裂纹不是 fbm 等值线。等值线在 4 倍频 fbm 上占据约 20–30% 面积，一亮就是「金枝」。改为**正弦窄缝**：`abs(sin(x·22 + warp·4.2 + sin(y·2.6)·0.9)) < 0.15` 加一层 `x·47` 细缝，再用低频噪声 `brk` 把缝打断成段；总覆盖率约 5–7%，线宽约 1.4 cm（世界单位），任何 `crackEnergy` 下都是「细线」而不是色带。
- 树本身不发光：自发光只有 `uWarm · crackMask · (0.025 + 0.36·uCrackEnergy)` 一项，静止时几乎为零，回响峰值（0.8125）沿缝透暖，随后收敛回 0.025。
- 旧芽：六条主枝 t=0.82–0.91 处的暖色柔光点 + 短暖线，`depthTest: false`、`renderOrder 7`，避免芽点刚好落在枝背面被自身遮挡；数量与位置由骨架决定，首尾一致。

### 3.2 432 颗粒子 = 12 簇 × 36 颗，三形态解析求值

每簇 36 颗 = 6 颗暖核（`aCore=1`）+ 30 颗银白壳层（`aCore=0`，8 条射线 × 3–4 层，层半径 0.12 / 0.21 / 0.30 / 0.39）。

- **烟花**：同一簇的 36 颗在升空阶段收拢到爆心附近（`apex = burstCenter + aBurst·0.06`），读作一颗上升的暖核，带少量横向抖动；`burstAt` 起沿射线在 0.075 进度内炸到末态（`1−(1−u)^2.8`），壳层外缘略受重力，暖核只轻移。十二簇绕树顶成环，环半径 2.0–2.4；簇半径约 0.4 而不是 1.4–1.8——单簇半径等于环半径时相邻簇互相吞没，整片读成一条星带。
- **银灰**：从爆开末态慢速飘向自己的裂纹采样点（`fallEase` 为 smoothstep，带 ±0.075 的横向摆动），落点 `source + flower·0.3`。
- **银花**：落定后 `bloomU = smoothstep(landAt, landAt+0.075)` 沿 `aFlower` 长出来；`aFlower` 半径 `0.01 + 0.05·rand^1.6`、略向上偏，紧贴裂纹表面（采样点在 `radius·1.04`），不漂浮成球。
- **花谢化灰**：`witherStart = 0.645 + (1−returnOrder)·0.03`，外缘（`fr` 大）先谢，向 `source + flower·0.1` 收拢；`enterU` 阶段继续沉向 `source − flower·0.16`（进缝），同时 `alive` 在 0.795–0.822 淡出，没有「整簇瞬间消失」。
- 数量恒定：`density` 参数用固定序号裁剪（`step(aSeed.w, uDensity)`），不重建缓冲。
- 尺寸：`aSeed.y · (1+0.35·aCore) · viewportHeight/dist · (1+0.2·burstW)`，散景 `coc = |1/focus − 1/dist|·aperture·700`，默认 `bokehStrength` 0.06——0.12 时每颗都是 10px 软球，读成葡萄而不是花；`conserve` 按 `(sizePx/size)^1.25` 做能量守恒。

### 3.3 叙事包络与闭环

`choreography.ts` 全部用 `sampleCurve` 分段 smoothstep，首末键相等：

- `budEnergy` 0.18 → 回响 1.0（0.8125）→ 0.18；`crackEnergy` 0.04 → 高潮仅 0.2（保持冷白）→ 0.8125 的 1.0 → 0.04；`emberEnergy` 0 → 0.125 起升 → 0.25 的 1.15 → 0.9 归零；`flowerForm` 0.4375 起 0.22 → 0.5625 的 1.0 → 0.75 后 0；`skyEnergy` 0.55 → 1.0（0.375）→ 0.55；`echoEnergy` 只在 0.75–0.9375 之间。
- `vignetteFor = 0.36 − 0.045·flowerForm`，高潮略收暗角。
- cue：`chime` 在跨过 0.25、`dew` 在跨过 0.75 时各发一次，条件是 `playing && step > 0 && step < 0.02`，回拖与循环不重复触发。

### 3.4 运镜：8 分镜 + 竖屏逐镜头补足横向取景

- 基准机位 [0, 2.25, 7.6] → 注视点 [0, 2.05, 0]，`SubjectFrame` 只框焦树（半宽 1.5 / 半高 1.7）。`contain` 预设下 `containMinDistance = 4.65`（横屏）把高潮镜头的 `dolly 0.56` 夹到 0.61，`maxDistance = 7.6×1.28 = 9.73` 把 `dolly` 上限夹到 1.28。
- 关键帧全部是相对基准的偏移：`target.y` 以 2.05 为原点。高潮 F1013（0.5625）在 `dolly 0.56 / zoom 0.9 / target −0.68` 处视场约 3.2 高 × 4.3 宽，焦树占约 76% 高；第 3 幕 `dolly 0.95 / target +0.55` 视场约 5.5 高 × 7.4 宽，焦树与十二簇同框且左右各留约 13%。
- 竖屏：每个镜头声明 `minHalfWidth`（0.95–2.65），`resolveKeys()` 对每个关键帧计算 `needDolly = minHalfWidth / (7.6·tan21°·zoom·aspect)`；不够时先把 dolly 抬到 1.28，仍不够再补 zoom（上限 1.6，FOV 67°）。9:16 下第 3 幕自动变成 `dolly 1.28 / zoom 1.26`，十二簇与整树完整入画。
- 镜 1 起幅 = 镜 8 落幅（数值逐项相同），镜间硬切、镜内三次 Hermite + 整数周期呼吸（8 周期，phase 0.25）。

### 3.5 指针互动

`pointerdown` 与节流 140ms 的 `pointermove` 只更新时间戳 `pointerBoostAt`，`boost = max(0, 1 − (now − t)/900)` 用 `performance.now()` 真实时钟衰减，不写时间轴。效果：旧芽 +0.24·boost 亮度、粒子亮度 +10%、银花尺寸 +16% 与亮度 +0.22·boost、银花柔光 +0.04·boost；`crackEnergy` 不参与 boost（否则整棵树在悬停时变金枝）。

### 3.6 配乐

`scores.ts` 新增 `FIRE_BLOOM_SECTIONS`（八幕能量 0.2 / 0.42 / 0.86 / 0.62 / 1.0 / 0.58 / 0.72 / 0.22）与两首曲目：主曲 G 小调 60 BPM 4/4、`min9 / maj7 / min7 / sus4`、音色 `rain`；副曲 D 小调圆舞 92 BPM 3/4、`min7 / sus4 / maj7 / min9`、音色 `pulse`。种子 20261221 / 20261222。

## 4. 踩坑与修正

1. **第一版焦树是「对称 Y 形 + 平顶管」**：枝基不在主干上、六枝等长等角、管顶被平切。重写骨架：主干加长到 1.48 并收成尖梢，六枝从树心出发、带肘弯、长短不一，每条主枝三条短细枝；`computeVertexNormals()` 重算起伏后的法线。
2. **树皮被洗成浅褐 / 金枝**：原因有三——(a) 共享 `RoomEnvironment` 环境光把暗褐漫反射抬亮，压 `envMapIntensity` 到 0.12 并去饱和；(b) `crackEnergy` 被悬停 boost 抬高（截图脚本点击进度条后鼠标停在画布上），删掉 crack 的 boost；(c) fbm 等值线裂纹覆盖 20–30% 面积，改成正弦窄缝 + 低频打断，自发光只留 0.025 + 0.36·crackEnergy。
3. **自发光排查看不见原因**：把 `totalEmissiveRadiance` 临时换成灰度探针才发现 `crackEnergy` 在暂停帧仍为 1，根因是 boost 混进了裂纹能量而不是着色器本身；探针已移除。
4. **细枝纹理糊成一块**：`vBarkUv.x = uv.x·2π·aRadius`，半径 0.011 的细枝整圈只有 0.07 个噪声格子；改成 `max(aRadius, 0.032)` 设下限。
5. **烟花读成一条星带**：环半径 1.45–2.0 + 单簇半径 1.3–1.78 → 相邻簇互相吞没；且 `aBurst` 只用了 0.55 倍。改为环半径 2.0–2.4、单簇半径 0.4（8 射线 × 4 层）、`aBurst` 直接是末态偏移、升空阶段收拢成一颗暖核。
6. **银花是漂浮的软球**：`aFlower` 半径 0.095 + `bokehStrength 0.12` + 种子 0.042 → 10px 虚化圆点。收到半径 ≤0.06（`rand^1.6` 偏紧贴裂纹）、种子 0.024–0.04、散景默认 0.06、亮度 1.12，才读成「沿裂纹开的花簇」。
7. **爆心柔光是一团暖雾**：`softGlow` 4.6×3.2、能量 0.11 在爆点环中心形成无来源的亮斑；直接移除爆心柔光层，只留 3.6×2.8、能量 0.08 的银花柔光。
8. **旧芽在开场微距里看不到**：芽点落在枝背面被深度剔除；改 `depthTest: false`、`renderOrder 7`，并把第 1 镜改为枝梢半身（target +[0.3, −0.03, 0.15]、zoom 0.56），让焦皮、裂纹、旧芽同框。
9. **竖屏裁枝 / 裁爆点**：只按第 3 幕算一个全局 dolly 倍数不够（第 5 幕仍裁枝）；改为逐镜头 `minHalfWidth` + 逐关键帧 `resolveKeys()`。
10. **闭环像素比对曾经不为零**：点击进度条两端只能到约 0.02 / 0.97（自定义 div 滑条的 thumb 宽度）；改用键盘 `Home` / `End` 精确落到 0 / 1 后，p=0 与 p=1 像素差为 0。

## 5. 验收记录

- `npm run typecheck`：通过。
- `npm run build`：通过（仅有既存大 chunk 警告）。
- 母本校验：`check_script.py` → `OK (60 frame rows, 9 anchors, 12 acceptance items)`。
- 闭环像素比对（暂停帧，隐藏 HUD，1440×1080，键盘 Home/End 精确 0 / 1）：`mean 0 / max 0 / changedPct 0`。
- 指针互动（暂停在 0.5625，悬停前后）：`before vs during` mean 0.761 / max 86.3 / changedPct 2.12%；1.5s 后 `before vs after` mean 0 / max 0 / changedPct 0（真实时钟衰减回原帧）。
- 竖屏 9:16（810×1440）：0 / 0.31 / 0.5625 / 0.8125 四帧完整同框，地面不出画（`D:/tmp/fsb-verify/portrait_*.jpg`）。
- 真实渲染封面：`public/assets/images/effect_fire_silver_bloom_cover.jpg`，取点 0.5625（F1013），1440×1080 / JPEG。
- QA 帧：`D:/tmp/fsb-v9/`（0.4375 / 0.5625）、`D:/tmp/fsb-v8/`（0 / 0.19 / 0.25 / 0.31 / 0.4375 / 0.5625 / 0.625 / 0.75 / 0.8125 / 0.9375）。
- 控制台：循环、指针、竖屏三轮验证均无 `console.error` / `pageerror`。

## 6. 仍未做（留给后续迭代）

- 焦树仍是程序化骨架：树皮只有颜色 / 粗糙度变化，没有法线贴图与真实裂口深度；枝干近景（第 7 幕）读作「暗色光滑管 + 细暖缝」，若要「焦枝微距」级别的炭化质感，需要给树皮补程序化凹凸法线与裂口几何。
- 银花是沿裂纹的点簇（同一批粒子），没有花瓣 / 花蕊的形态；在 4K 竖屏近景下会读成星点串，若要「花」的轮廓，需要在效果层加低亮的花瓣片元或让粒子在花期内按螺旋排列，但不能引入新粒子。
- 第 3 幕十二簇在近水平机位下前后簇仍会部分重叠；若要让每簇完全分开，需要把机位抬高到 40° 以上，与「焦树与夜空同框」的叙事轴线冲突，当前选择保持水平视角。
