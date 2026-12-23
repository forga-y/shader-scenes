# 43 · 霜脉 `frostborn`：微冰晶世界与滚轮叙事

> 180s / 60fps / 10800 帧 / 七幕单次叙事 · 终帧定格（非循环）· 滚轮驱动 scrollytelling · 创作母本 `docs/creative/frostborn.md` v4.0 · 实现记录 v4.0（2026-12-23：从「六臂雪花拼贴」彻底重构为「一扇结霜的冷玻璃」——单套羽状凝华语法、连续贴面晶膜带、噪声打散的凝华场、微距浅景深、窄破晓余晖）
>
> §1.1–§1.4 与 §9 的 1–23 条为 v1–v3 历史迭代记录（保留作踩坑依据）；v4.0 的对象重构见 §1.5，分层与实现以 §2、§4–§8 的现行描述为准。

## 1. 这个作品回答什么

一块深冷的玻璃在静默里凝出一小簇羽芽；羽芽沿玻璃蜿蜒蔓延，两侧按约 60° 长出渐短的羽枝，羽枝再生三级微刺，长成一株羽状霜枝；冷边与别处划痕上的霜枝依次成核、朝中央合围，中央留一块通透玻璃能看见后方冷雾；最后远处右上方渗来极淡的暖金，生长停下，镜头停住，画面静置。

一句话故事：**微小的秩序如何在静默的冷玻璃上凝华，并逐渐形成一个宏大的世界。**

它是全仓库第一个**滚动叙事（scrollytelling）**场景：滚轮向下推进、向上回退，慢滚是观察，快滚是浏览，停下即定格；自动播放与滚动共用同一条 180 秒时间轴。画面的一切（生长、镜头、光、雾、破晓、后期）都是归一化进度 `p` 的纯函数，因此前进 / 回退 / 任意 seek / 自动播放得到同一帧。

### 1.5 v4.0 对象重构：从「雪花标本」到「一夜结霜的玻璃」（2026-12-23）

用户看 v3 关键帧后指出「效果有问题」。逐帧复查（p=0.1333 / 0.2 / 0.45 / 0.7333 / 0.9）确认根因不是某个参数或 shader，而是**对象与几何原语都选错了**：v3 虽在文档里改成「贴面霜花」，代码里每株仍是「以中心为原点、六角棱柱段向外辐射」，导致 `fern` 变成「三根粗杆 + 等距梳齿」、`stellar` 变成「六根杆」，五种 habit 是五种互相打架的图标；实心六角棱柱 + 菲涅尔边只能读成塑料梳；冻面的 `substrateFrost` 平滑圆环与 `crack` 的 noise 等值线画成等高线 / 水渍；破晓暖光洗掉半屏。

v4.0 的彻底重构（经用户确认选「彻底重构主体 + 微距摄影写实」）：

1. **单一羽状语法，废弃五 habit 拼贴**：`habits.ts` 重写为 `buildFrostFrond()` / `FrostBranch`——蜿蜒主轴 + 羽状渐尖包络的一级羽枝 + 三级微刺；侧枝位置有微扰与偶发缺口、长度乘局部簇状起伏，打破等距对称的「羽毛图标」；每段出生由母枝尖端到达时间反解 `easeInv(t) = 1-√(1-t)`，因果严格。
2. **连续贴面晶膜带，废弃实心棱柱**：`geometry.ts` 把每条枝编译成「一整条连续弯曲的屋脊晶膜带」实例（18 环、中央脊线 + 两侧薄刃、沿弧长柳叶包络渐细收尖），弯曲公式与 `habits.ts` 的 `pointOn()` 严格同式；顶点着色器按 `aBend` 连续蜿蜒生长，微距下无分段接缝或折纸三角。
3. **霜色与浅景深**：`shaders.ts` 改为带蓝影的半透明白霜 + 晶脊 / 菲涅尔银白棱缘，三级微刺靠密度与棱缘亮度读成蓬松霜缘；焦平面 `uFocusCenter / uFocusRadius` 随拉远放宽，焦内清晰、焦外柔化入冷雾；破晓暖光只擦过迎光棱缘与晶脊。
4. **冷玻璃凝华场**：`frostPane/shaders.ts` 删掉 `crack` 的 noise 等值线（等高线元凶）与平滑圆环，`substrateFrost` 用强噪声域扭曲 + 宽软化打散前缘；水珠沿冷边与成核点成簇；中央留通透窗。
5. **布局与运镜**：`specs.ts` 改为一株实焦主霜枝 + 八株冷边次级霜枝朝中央合围 + 前景失焦暗枝 + 远晶剪影；微距开场机位稍退以免把凝核羽芽放大成粗刺；`frostSky` 破晓暖光指数提到 110、强度 0.2，只留右上角一小片余晖；`frostMist` 冰境浓度与雾密度下调，不再吞掉霜枝；`frostDust` 大幅削减失焦光斑。
6. **v4-i…v4-l 精修（消除最后两处视觉缺陷）**：逐帧复查发现冻面仍残留细闭合等高线环、羽枝在微距下偏「银线鱼骨」——
   - 等高线双元凶：`frostPane/shaders.ts` 的 `crack = abs(fpNoise - 0.5)` 已删，但细霜脉 `1-abs(2·fpNoise-1)` 脊线同样会闭合成环；改为 `scratchLayer()` 单元格短直划痕 + 高频稀疏颗粒 `grainA/grainB`，彻底清除所有 noise 等值线；
   - 羽状蓬松度：`habits.ts` 一级羽枝 40→56、长度系数 0.30→0.22，三级微刺 5–10→9–15 根、长度 0.32–0.50→0.17–0.30，从「长针梳齿」变成致密绒羽；
   - 晶膜带宽：`CRYSTAL_VERTEX` 面内半宽 ×2.1、法向厚度 ×0.48，`CRYSTAL_FRAGMENT` 用 `spine/blade` 把银白脊线收在中央、整片薄刃是带蓝影的半透明白霜，不再是一根银线；
   - 冷玻璃可读性：`substrateFrost` 之外加 `edgeRime` 冷边霜凇与 `condensation` 合成，让「一扇结霜的玻璃」在冰境成立，中央仍留通透窗；
   - 冰境景别：`cameraMove.ts` p=0.65 起 dolly 0.78→0.55、0.7333 0.92→0.50、末三键 0.76→0.46，整窗填满画幅而非漂浮小枝；
   - 封面管线：`scripts/capture-covers.mjs` 滚动叙事取帧距离 `2400`→`7200`（`180s × 40px/s`，此前只推到 0.2444 进度），重取 `effect_frostborn_cover.jpg`（0.7333，HUD 隐藏，JPEG q88）。
7. **v4-m…v4-o 冷边结霜带（让「一扇结霜的玻璃」真正成立）**：v4-l 封面仍像「蓝色底上飘着十几根独立霜枝」。根因是冻面 `radial` 压暗 + `vign` 边缘渐隐把 `edgeRime` 一并抹掉。修法：`frostPane/shaders.ts` 把冷边霜凇改为域扭曲的不规则羽化前缘 `rimeFront`（`rp = p + rimeWarp·1.6`，含 `+0.35·rp.y` 冷边偏置），加 `rimeMottle / rimeGrain / rimeNeedle` 结晶纹理（非等值线），把 `col += uFrost·edgeRime·rimeTex·0.15` 提到 `radial` 压暗之后，并让 `alpha = max(alpha, edgeRime·rimeTex·0.42·(1-smoothstep(0.86,1.0,radial)))` 在渐隐区内仍可见；`specs.ts` 沿结霜前缘（半径 3.9–5.2）新增 16 株尺度渐变、朝内的羽状微霜枝，把「边缘霜凇」与「大霜枝」连成连续凝华，中央通透窗保留。踩坑：`smoothstep` 方向写反会把霜凇画成中央大圆斑；`coarse:true` 微枝读成裸叉枝，须用非 coarse 低细节羽芽。
8. **验证**：`check_script.py` 通过（母本 v4.0，360 行 / 15 锚点 / 15 验收）；`sceneDetails.ts` 的 frostborn 条目同步由 v3.0 更新为 v4.0；v4-a…v4-o 十五轮逐帧取帧对比，p=0.0667 凝核为小簇羽芽且无提前结霜带、p=0.2/0.45 羽状绒密参差、p=0.7333 冷边结霜带 + 中央通透窗 + 连续霜枝同框、p=0.9 破晓仅右上角窄暖光不洗屏；横屏 / 竖屏 / UI 检查通过，控制台仅剩 `THREE.Clock` 与 `PCFSoftShadowMap` 两条弃用告警，无场景或着色器报错；`npm run typecheck` / `npm run build` 通过（frostborn chunk 48.34 kB / gzip 17.12 kB）。

> 结论：v3 的失败是「用几何画雪花」而非「用光学与凝华呈现结霜」。换成单套羽状凝华语法 + 连续晶膜 + 微距浅景深后，才从「几何贴纸」变成可信的窗霜；v4-i…v4-l 进一步清掉噪声等值线环、把银线鱼骨养成了致密绒羽与半透明冰膜。

### 1.1 v2.0 用户反馈与修正（2026-12-23）

用户反馈两点：**「一分钟不够，滚动起来非常快，三分钟？」**与**「画面感太弱，没有足够的氛围感」**。v2.0 的回应：

1. **时长 60s → 180s，滚动同步放慢**：`FROSTBORN_DURATION = 180`；七幕归一化进度、运镜关键帧、生长包络全部不变（同一段变化拉慢三倍，叙事呼吸更充分）；滚轮映射 `1/2400` → `1/7200`（全片约 7200px，标准滚轮一格 100px ≈ 2.5s），触摸全片 2000 → 6000px，单次上限 0.12 → 0.05，键盘步进改成按秒数（2s / 6s）除以时间轴实际时长；指示器自动显示 `/ 03:00`；母本升 v2.0（360 行逐帧、15 锚点、F10801 终帧）。
2. **氛围层重建（氛围 ≠ 加亮）**：把「深蓝暗部 + 冰白高光 + 逆光介质 + 影调分层」作为同一条光路落到每一层——
   - 色板全面转冷并加深：冰蓝 `#8fc4e8`、深蓝 `#081726`、天幕顶 `#060d17`、银白 `#f4faff`，暗部/高光调色 `#3a5d84` / `#eaf5ff`；
   - 天幕低处压暗、冷侧逆光晕拆成「紧光核 `pow(dot,14)` + 宽散射 `pow(dot,2.6)`」，破晓暖金只收在来向附近；
   - 冻面加主体后方冷光池并把四周压暗，霜脉改成更细的 `p·9.5 / p·19` 羽状纹；
   - 冷雾按视线与冷侧逆光的夹角做散射（朝光面亮、背光面沉蓝灰），远层更亮；
   - 新增 `frostDust`：约 1300 粒悬浮霜尘 + 26 个近镜失焦光斑，加法混合、大小随距离衰减、闪烁与漂移是进度的解析函数，给浅景深与空气介质感；
   - 前景冰枝改用第四种材质身份「前景剪影冰枝」（暗蓝大枝 + 银棱 + 极淡霜粒），与中景透亮枝晶拉开近暗远亮的纵深；
   - 后期：Bloom 0.22→0.30 起 / threshold 0.62→0.5 / radius 0.55→0.72，grade 对比 0.16→0.24、饱和度 0.94→1.06、暗角 0.36→0.5。
3. **结果**：冰境帧从「一层灰白雪花贴纸」变成「暗蓝前景剪影框住发光的中景枝群、远处冷雾与悬浮霜尘」；破晓帧是冷蓝森林右侧一小片淡金天光，冷暖比例明确，仍无闪白 / 光柱 / 装饰。

### 1.2 v2.1 首屏晶核形体审查（2026-12-23）

用户看首屏（约 00:12）后指出「形状非常不合理、突兀」：原晶核是一块占画幅约三分之一的**平板六角棱柱**，边缘一条白亮线、面内几乎无层次，像凭空贴上的一块塑料板；随后主枝也从它中心直接穿出。

重做方案：

1. **形体改为阶状六角多面体**：`geometry.ts` 新增 `createFacetPlateGeometry()`（底环 → 侧壁 → 两级斜棱 → 顶尖，每个面独立法线），`createFrostPlateGeometry()` 单独编译 `plate: true` 实例，`frostCrystal/index.ts` 用 `THREE.Group` 挂「枝晶实例 mesh + 晶核实例 mesh」共用同一份材质与进度；晶核不再是平板，而是侧壁与斜面分别受光的六角晶芽。
2. **体量克制**：半径 `0.055 → 0.032 → 0.022`、厚度 `0.024 → 0.048 → 0.022`，出生时刻 `3.2s → 9.6s`；片元对 `vDepth < -0.5` 的晶核把 alpha ×0.62 并混入冰蓝透亮，不再是不透明宝石。
3. **补上因果过渡**：新增 6 条「短棱线」枝晶（半径 0.075、11.4s 出生、无二级枝），在晶核与主枝晶之间先探出六向短棱，把「凝核 → 六向延伸 → 主枝晶」接成连续过程。
4. **锚回冻面**：冻面着色器在晶核周围加六向微霜晕 `spokes = pow(|cos(3·angle)|,16) · exp(-r·1.5)`，凝华起点有表面依据，不再像悬浮贴片。

### 1.3 v2.2 首屏「模糊失真」复查（2026-12-23）

用户继续指出首屏「有种模糊失真感觉，而不是那种氛围感」。逐层取帧后确认：v2.1 的宽软 `spokes` 在 0.6m 微距下被放大成横贯画面的六向星芒；低频 `p·9.5 / p·19` 霜脉与 `-0.55,0.35` 焦点不匹配，读成无焦点的软斑；水珠半径偏大，进一步强化「失焦照片」错觉。v2.2 修正：

1. **删除宽软星芒**：移除 `spokes` 及后续的窄 `crystalHalo`，不再用径向光晕交代晶核落点；改由冷光池 `pool` 与晶核自身形体完成锚定。
2. **微距清晰层改为三向霜针**：`frostPane/shaders.ts` 新增 `rotate2()` + `needleFamily()`，用三组不同频率 / 角度的等距晶纹（`168 / 152 / 184`），叠加低频相位弯折与分段遮罩；`macroFrost()` 输出锐利霜针与细晶粒，并用 `px * freq` 控制线宽与淡出，微距锋利、拉远不闪烁。第一版域扭曲脊状噪声会产生「变形虫」块，第二版三向等距纹又太像网格；最终版收紧分段阈值、打散角度与频率、把清晰层按 `focus` 收拢到晶核附近，既不糊也不像工程网格。
3. **焦点与外围分工**：`focus = exp(-|p-uHero|²/1.35)` 只控制清晰霜晶密度，外围保留低频冷雾与暗部；`macro = macroFrost · max(frostRegion, 0.35·focus) · (0.18 + 0.82·focus)`，中心是微距实焦，边缘是氛围虚焦，而不是全屏模糊。
4. **水珠收小**：大珠 `cell 0.09→0.062 / scale 1.0→0.86 / threshold 0.6→0.72`，细珠 `0.042→0.028 / 0.92→0.82 / 0.68→0.76`，减少近镜大光斑的失焦错觉；珠面高光收紧到 `r²·0.028` 的锐利小点。
5. **结果**：p=0 / 0.0667 / 0.1333 取帧里，宽软六向星芒与奶白软斑消失，冻面是深蓝玻璃上稀疏、细长、锐利的霜针与少量冷凝水珠；晶核是清晰实焦，外围冷雾承担氛围，符合用户要的「模糊但有氛围」与「失焦失真」的区别。

### 1.4 v3.0 真实性重做：形态多样性与生长因果（2026-12-23）

用户继续指出「当前冰霜形态不符合现实、不多样，生长也不符合现实逻辑」。调研后确认根本问题不是某一处Shader，而是**对象选错了**：v1–v2 做的是「悬浮在空气中的完整六臂雪花」，两张参考却是「贴附在冷玻璃上的霜花」。六重对称是晶格事实，但真实窗霜是基底约束、多核、多晶型、分层的结果。

参考依据：

- Kim / Henson / Lin（SIGGRAPH 2004）混合冰生长模型：DLA 单独像真菌，相场单独过粗滑，混合才有前缘指状与后部冰盖；扩散 / 界面动力学 / 潜热分别对应不同尺度。
- Kobayashi 相场的实时实现（Ollibolli8/Frost、mysimulator）：六向表面能各向异性 `ε = ε̄(1 + δcos6θ)` + 潜热减速；种子从窗框、下缘、划痕出发；明确说明开放玻璃中央的孤立晶体会读成「纸雪花」。
- 中谷图 / Reiter 元胞模型：温度决定板 / 柱，水汽决定分枝程度；板 `β/γ≈0.35/0.08`，星状枝晶 `0.6/0.008`，蕨状枝晶 `0.8/0.02`；−2℃ 板、−5℃ 针、−15℃ 星状 / 蕨状枝晶。
- 气象科普：窗霜从冷边 / 划痕 / 灰尘成核，靠框与下缘更冷更厚，中心常较清晰；羽状、扇状、蕨叶、针状、粒状并存。

v3.0 的回应：

1. **对象改为贴面霜花**：全部主体晶体贴附冻面（`z ≈ -1.05`）或近镜冰面，旋转改为面内朝向 + 极小倾角；不再是空中悬浮的立体雪花。
2. **形态分化为五类**：`src/subjects/mineral/frostCrystal/habits.ts` 新增 `CrystalHabit = 'plate' | 'needle' | 'stellar' | 'fern' | 'rime'`，每类有独立的臂长、侧枝密度、侧枝长度、二次枝数量与尖端分叉规则。蕨叶不再用六条等长主枝，而是 2–3 条主导枝 + 高密度 ±60° 羽状侧枝；首次高潮前加入板 / 针 / 雾凇微晶样本。
3. **生长有因果**：侧枝出生时刻由母枝尖端到达该位置的时间 `arrival = parentBirth + parentGrow × t` 加上小凝华延迟推导；二次枝再从侧枝到达时间推导。母枝未到，侧枝不会先出现。几何仍一次生成，播放 / 回退 / seek 只改 `uProgress`。
4. **冻面有凝华场**：`frostPane/shaders.ts` 新增 `substrateFrost()`，十枚种子按 `uSeeds[12] = (x, y, birth, radius)` 从冷边 / 划痕向暖区推进；六向指状前缘被噪声打断，细霜脉只在推进过的区域内出现，雾膜在晶体之间不均匀铺开，中心留清晰区。
5. **保留确定性**：没有采用实时相场 / DLA 逐帧模拟；所有生长场都是解析进度函数，滚轮任意 seek 仍得同帧。形态语法借鉴物理规则，但不冒充严格物理测量。
6. **结果**：p=0.2 读成有主导方向的蕨叶霜枝；p=0.45 同框蕨叶主体 + 板 / 针 / 雾凇微晶；p=0.7333 冰境里蕨叶、星状、针状、板状、远晶剪影并存；破晓仍是冷调为主，暖金只在一侧。

## 2. 分层与文件

| 层 | 文件 | 职责 |
| :--- | :--- | :--- |
| 创作母本 | `docs/creative/frostborn.md` | 故事、七幕、360 行逐帧表、15 个锚点、15 条验收（`check_script.py` 通过，v4.0） |
| 主体 | `src/subjects/mineral/frostCrystal/habits.ts` | v4 单套羽状语法 `buildFrostFrond()` / `FrostBranch`：蜿蜒主轴 + 羽状渐尖包络的一级羽枝 + 三级微刺；侧枝位置微扰 / 偶发缺口 / 长度簇状起伏；出生由母枝尖端到达时间反解 `easeInv(t)=1-√(1-t)` |
| 主体 | `src/subjects/mineral/frostCrystal/geometry.ts` | 把每条枝编译成「一整条连续弯曲的屋脊晶膜带」实例（18 环、中央脊线 + 两侧薄刃、柳叶包络渐细收尖）；每段携带 `aOrigin/aAxis/aSide/aDims/aGrow/aExtra/aDepth/aBend`；弯曲与 `pointOn()` 严格同式，无分段接缝 |
| 主体 | `src/subjects/mineral/frostCrystal/shaders.ts` | 顶点：按 `uProgress` 与 `aBend` 连续蜿蜒展开整条晶膜；片元：带蓝影半透明白霜 + 中央脊线 / 菲涅尔银白棱缘 + 微晶闪烁 + 浅景深焦平面 `uFocusCenter/uFocusRadius`（焦内清晰、焦外柔化入冷雾）+ 生长前沿亮端 + 破晓窄暖缘 |
| 主体 | `src/subjects/mineral/frostCrystal/index.ts` | `createFrostCrystalSubject()`：单份连续晶膜带实例几何；`update({progress, dawn, frost})`、`setFocus / setPalette / setFogDensity / setLightDirections / dispose` |
| 主体 | `src/subjects/mineral/frostPane/shaders.ts` | 冷玻璃：深蓝玻璃底 + 中央通透窗 + 成簇冷凝水珠（沿冷边与成核点）+ 噪声域扭曲打散的冷边凝华膜 `substrateFrost()`（无等值圆环）+ 单向短划痕；删去 noise 等值线裂纹 |
| 主体 | `src/subjects/mineral/frostPane/index.ts` | `createFrostPaneSubject()`：六角柱薄板置于 `z = -1.4`，`depthWrite:false`、`renderOrder 0`；`uSeeds[12]` 由场景注入，`FrostPaneSeed = {x,y,birth,radius}` |
| 效果 | `src/effects/atmosphere/frostSky.ts` | 天幕：三段冷蓝灰渐变 + 冷白侧逆光晕 + 破晓淡金余晖（`setDawn`，指数 110 收束在右上角一小片，不洗屏） |
| 效果 | `src/effects/atmosphere/frostMist.ts` | 冷雾：12（软件 GL 6）层柔边雾幕，沿 x 缓慢漂移形成视差；普通透明混合，朝冷侧逆光来向散射，破晓极轻染暖；`nearFade` 避免近雾洗白微距 |
| 效果 | `src/effects/atmosphere/frostDust.ts` | 悬浮霜尘：620 粒细尘 + 7 个近镜失焦光斑，加法混合点精灵；漂移 / 闪烁按 `progress × 180` 解析求值，近镜与远处双向淡出 |
| 场景 | `src/scenes/frostborn/config.ts` | 4 套配色（霜银 / 冰川深蓝 / 破晓金 / 灰霜）、4 个 range 参数（辉光 / 冷雾 / 破晓暖光 / 霜面细节）、3 个 `framing:'none'` 机位、取景框 |
| 场景 | `src/scenes/frostborn/choreography.ts` | 七幕常量 + `evaluateFrostborn(p, config)`：破晓包络、冻面 / 枝面霜量、曝光、Bloom、冷雾、主光、雾密度（冰境下调不吞主体） |
| 场景 | `src/scenes/frostborn/cameraMove.ts` | 180 秒单程样条（`loop:false`）：微距贴冷玻璃 → 横移贴近 → 持续后退横移 → 冰境全景 → 缓推收束 → 末三键完全相等停稳 |
| 场景 | `src/scenes/frostborn/specs.ts` | `HERO_CENTER` / `PANE_FRONT_Z` / 十枚冻面凝华种子 / `buildCrystalSpecs()`：一株实焦主霜枝 + 八株冷边次级霜枝朝中央合围 + 前景失焦暗枝 + 远晶剪影 |
| 场景 | `src/scenes/frostborn/index.ts` | `FrostbornEffect`：编排主体 / 场层 / 镜头 / 光 / 雾 / 后处理与 cue，按进度设置晶膜焦平面半径，参数 / 配色、dispose；暖光来向偏右上 |

| 平台 | `src/components/viewport/ScrollNarrative.tsx` | 滚动叙事控制器 + 极简指示器（`FROSTBORN · 00:18 / 03:00` + 1px 进度线 + 播放按钮） |
| 平台 | `src/types/scene.ts` | `CameraMove.loop?`、`CameraPreset.minDistance/maxDistance`、`SceneRegistryEntry.interaction?: 'scroll'`、`scrollTitle?` |
| 平台 | `src/engine/cameraMove.ts` | `loop:false` 时进度钳制 [0,1]、单程样条（两端零切线），`progress=1` 采到末键 |
| 平台 | `src/engine/CameraController.ts` | `setInteractive(false)` 关闭 OrbitControls；`framing:'none'` 机位支持自带缩放上下限 |
| 平台 | `src/engine/EngineHost.ts` / `src/hooks/useSceneHost.ts` | `autoplay:false`（进场暂停在 0，等滚动接管）、`setCameraInteractive()`；`entry.interaction === 'scroll'` 时传入 |
| 平台 | `src/components/SceneViewport.tsx` | 滚动叙事场景隐藏 `PlaybackDock`，挂载 `ScrollNarrative`，容器 `touch-action:none` |
| 注册 | `scenesRegistry.ts` / `sceneDetails.ts` / `scores.ts` | 条目 15（`interaction:'scroll'`、`scrollTitle:'FROSTBORN'`）、详情提示词 v4.0、两首配乐（C 小调玻璃 / A 小调音乐盒） |
| 交付 | `public/assets/images/effect_frostborn_cover.jpg` | p=0.7333（冰境）真实渲染封面 1440×1080 JPEG q88 |
| 脚本 | `scripts/capture-covers.mjs` | 新增 `frostborn: 0.7333` 与 `SCROLL_IDS` 分支（Home + 滚轮推进，不依赖播放条） |

## 3. 平台新增能力（均 opt-in，不影响既有场景）

- **非循环运镜**：`CameraMove.loop = false` → `createCameraMoveSampler` 用 `normalizeShotKeys`（单程、两端零切线），采样时把 progress 钳制在 `[0,1]`，`p=1` 采到末键而非绕回 0。缺省仍为 `loop !== false` 周期样条，其他场景逐字节不变。
- **`framing:'none'` 机位的缩放上下限**：`CameraPreset` 新增 `minDistance/maxDistance`。`resolvePreset` 在 `framing:'none'` 分支读这两个字段；只有未提供 `maxDistance` 时才回落到全局 `DEFAULT_MAX_DISTANCE`。
- **进入即暂停**：`EngineHostOptions.autoplay === false` 时初始化完成后立即 `timeline.pause()` 并按暂停快照再渲染一帧；`useSceneHost` 仅在 `entry.interaction === 'scroll'` 时传 false。
- **相机交互开关**：`CameraController.setInteractive(enabled)` 直接切 `controls.enabled` 并在关闭时清掉手动接管状态；`EngineHost.setCameraInteractive()` 转发。滚动叙事场景关闭轨道控制器，避免滚轮被缩放吃掉。
- **`SceneScrollConfig`（节奏覆盖，可选）**：`SceneRegistryEntry.scrollConfig?: { pixelsPerFilm?; touchPixelsPerFilm?; maxStep?; smoothRate? }`；省略时按作品时长自适应（缺省滚轮 40px = 1s，100px ≈ 2.5s；触摸全片像素为滚轮的 5/6；单次上限 5%；平滑 7/s）。`frostborn` 不配置，走缺省值（180s → 7200px / 6000px）。
- **`ScrollNarrative.tsx`**：
  - 输入：`wheel`（非 passive，忽略 `ctrlKey` 捏合缩放）、触摸拖动（缺省 6000px = 全片；滑过一屏约 24s）、键盘 `↑/←`、`↓/→` ±2s、`PageUp/PageDown` ±6s、`Home/End`；
  - 映射：缺省 `pixelsPerFilm = 时长 × 40`（180s = 7200px，100px ≈ 2.5s）、`touchPixelsPerFilm = pixelsPerFilm × 5/6`，单次事件上限 `MAX_STEP = 0.05`，目标进度钳制 [0,1]；修改时长时缺省节奏自动跟随；
  - 平滑：每帧指数逼近 `smooth += (target - smooth)·(1 - exp(-7·dt))`，再 `host.seekTimelineProgress(smooth)` —— 所有画面通道仍是进度的纯函数；
  - 自动播放接管：播放中目标进度跟随时间轴；任何滚动 / 按键先把 `target` 对齐到当前进度再暂停自动播放；
  - 指示器：左下 `FROSTBORN · mm:ss / 03:00`（由 `entry.scrollTitle` 与进度换算）、底部 1px 进度线（`scaleX`）、播放 / 暂停按钮；直接写 DOM，不触发 React 重渲染。

## 4. 主体：冰晶（v3 历史推导，v4 以 §1.5 与 §2 为准）

> **注意**：§4–§7 的细部推导写于 v3（六角棱柱 + 五 habit），仅作历史归档；
> v4.0 已改为「单套羽状语法 + 连续贴面晶膜带 + 冷玻璃凝华场」，现行事实以
> §1.5、§2 分层表和母本 v4.0 为准。以下 v3 段落保留以记录设计演进与踩坑。

### 4.1 生成（`geometry.ts`，v3）

- `CrystalSpec`：`seed / center / rotation(度) / radius / thickness / flatness / material / birth / growDuration / arms / detail / frost / haze / coarse / plate`。
- 每颗晶体用 `createSeededRandom(seed)` 生成：
  - 6 条主枝：角度 `k/6·TAU ± 0.05`，长度 `R·(0.84+0.16rng)`，出生 `0.012+0.04rng`，时长 `0.34+0.10rng`；
  - 侧枝：沿主枝 `t∈[0.08,0.92]` 均布，`sideCount = max(4, round((10+5rng)·detail))`，与主枝成 ±60°±0.05，长度 `R·(0.40+0.12rng)·(1-t)^0.72·(0.72+0.35rng)`，半径随父枝渐细，出生 = 父枝出生 + 父枝时长·t + 抖动；
  - 二级侧枝：同样 ±60°，长度约侧枝 26–38%，再乘 `(1-0.45·s)` 沿侧枝收短；侧枝末端 62% 概率分叉，主枝末端两条 ±0.42–0.54rad 的叉；
  - 枝段锥化：顶点着色器 `taper = mix(1.0, 0.3, position.z)`（越靠尖端越细）。
- 几何：单位六角棱柱沿 +Z（长 1、外接圆半径 1、环偏移 `π/6` 让一条棱正对晶体法线），`InstancedBufferGeometry` 每段一个实例：`aOrigin / aAxis / aSide / aDims(len, radius, crystalBirth, crystalGrowDur) / aGrow(branchBirth, branchGrow, depth, tone) / aExtra(material, flatness, frost, haze)`。
- **`plate` 模式**：整个晶体只有一个六角薄片实例（`axis = 旋转后的局部 +Z`、`dims = [thickness, radius, birth, grow]`、`depth = -1` 取消锥化且不参与生长前沿高亮），用于 9.6s 凝出的晶核；阶状多面体（底环→侧壁→两级斜棱→顶尖）每个面法线不同，受光有层次，不再是单薄平板。

### 4.2 生长（顶点着色器）

```
crystalP = clamp((uProgress - aDims.z) / aDims.w, 0, 1)
g        = clamp((crystalP - aGrow.x) / aGrow.y, 0, 1)
gEase    = 1 - (1-g)^2                // 起速略快、末段收稳
len      = aDims.x * gEase
rad      = aDims.y * (0.16 + 0.84*smoothstep(0, 0.28, g)) * taper
live     = step(0.0005, g)            // 未出生：所有顶点收在 aOrigin → 零面积
```

- 结构一次生成，播放 / 回滚 / seek 只改 `uProgress`，不重建几何、不重跑随机。
- 片元 `front = smoothstep(0.62, 0.98, vAlong) · growing` 让正在生长的枝端发亮，`growing` 在 `g→1` 时归零，因此静止后不再有亮端。

### 4.3 材质（三种身份，一份着色器）

| `material` | 身份 | 视觉 |
| :--- | :--- | :--- |
| 0 | 透明冰 | 深蓝厚度折射（`mix(uDeep, uIce·0.34, keyLambert…)`）+ 冷天幕反射 + 34 次幂镜面高光 + 菲涅尔棱缘银边 + 沿枝轴冰裂细纹；alpha `0.44 + rim·0.4 + spec·0.45 + front·0.3` |
| 1 | 霜化冰 | 乳白漫反射 + 柔反射 + 霜粒，用于前景大枝与部分侧晶；alpha 0.5 起 |
| 2 | 霜晶结构 | 针状微结构噪声，亮度随 `dot(N, halfVector)` 变化，用于远景剪影与少量侧晶 |

- 三者共用：枝面霜量 `frostMask`（随 `uFrostAmt` 与受光）、破晓暖色（`0.05·warmLambert + 0.16·rim·(0.35+0.65·warmLambert) + 0.05·trans`）、距离雾 `haze` 混向 `uMist`。
- 全部在**线性工作空间**直接计算（`THREE.Color` 已把十六进制转线性），材质 `transparent + NormalBlending + depthWrite:true + FrontSide`，由后期统一 ACES + sRGB。

## 5. 冻面（`frostPane`）

- 六角薄板：`CylinderGeometry(radius 6.5, thickness 0.5, 6)` 绕 X 转 `π/2` 平放在 XY 平面，位置 `[0, 0, -1.4]`；`transparent`、`depthWrite:false`、`renderOrder 0`（天幕 -10 → 冻面 0 → 晶体 1 → 冷雾 2）。
- 片元以世界 `xy` 为平面坐标 `p`，`px = max(|dFdx(p)|, |dFdy(p)|)` 为像素足迹：
  - 底：`mix(uDeep·(0.42+0.3·cloud), uIce·0.1, …)` 深蓝玻璃 + 低频云状杂质；
  - 霜脉：两层高频脊状噪声 `1-|2·noise(p·7.5)-1|` 与 `p·15` 加权，乘 `frostRegion = smoothstep(0.46,0.82, fbm(p·0.85))` 只长在约三分之一区域，`ridgeFade` 随拉远淡出到均值；`col = mix(col, uFrost·0.72, frost·0.62)`；
  - 微距霜针 `p·28` 仅近景可见（`needleFade`）；
  - 内部裂纹：`|noise(p·1.9)-0.5|` 的极细暗线 + 银边；
  - 冷凝水珠两层（大珠 cell 0.09 / 细珠 0.042），每层 `beadLayer` 返回（珠体、左上高光点、下缘亮边），以 `smoothstep(0.36,0.62, noise(p·2.4))` 成簇；`vis = 1-smoothstep(0.02,0.08, px/cell)` 拉远自动淡出，避免远景闪烁；
  - 破晓：`uWarm·uDawn·(0.03·dawnMask + 0.1·frost + 0.22·beadHi + 0.06·beadRim)`；
  - alpha：`(0.44 + 0.28·frost + 0.05·cloud + 0.3·beadMask) · vign`，`vign = 1-smoothstep(0.26,0.94, |p|/radius)` 边缘渐隐。

## 6. 场层

### 6.1 天幕（`frostSky`）

- `SphereGeometry(80)` BackSide、`depthTest:false`、`renderOrder -10`。
- 渐变：`h>0 → mix(mid, top)`；`h<0 → mix(mid, horizon)`。
- 冷侧逆光晕：`pow(dot(dir, coldDir), 5)·0.34·uColdEnergy`（`uColdEnergy = keyEnergy`，破晓时降到 0.8 但不归零）。
- 破晓淡金：`uWarm·uDawn·(0.34·pow(warmDot, 16) + 0.07·band)`；`band = exp(-((h-0.02)/0.14)²) · smoothstep(...)²`。**指数必须高**：相机正对暖光来向（`warmDir ≈ -z`），`pow(dot,5)` 会让整片天幕变成暖灰雾。

### 6.2 冷雾（`frostMist`）

- 一个 BufferGeometry 里 12 个朝向镜头的雾片四边形，`aMeta = [seed, speed, depth]`；`z = lerp(-8, 3.5, depth)`，尺寸 `lerp(17, 8.5, depth)·(0.85+0.3rng)`，横向 `±13·(0.55+0.45·depth)`，旋转 ±0.275rad。
- 片元：`drift = progress·60·0.045·speed`，两层 fbm → `cloud = smoothstep(0.36,0.78,…)`；`mask = 1-smoothstep(0.3,1,|vUv|)`；`nearFade = smoothstep(1.2,4.2, dist)`；`density = mix(0.085, 0.04, depth)`；`a = cloud·mask·density·uEnergy·nearFade`；`col = mix(uColor, uWarm, uDawn·0.14)`。
- 漂移相位由 `progress` 解析求值，回退时雾原路返回。

## 7. 编排与运镜

### 7.1 七幕与包络（`choreography.ts`）

| 幕 | 时间 | 进度 | 画面任务 |
| :--- | :--- | :--- | :--- |
| 静默 | 0–24s | 0–0.1333 | 微距贴冻面，深蓝玻璃、锐利霜针、水珠；9.6s 阶状晶核凝出，11.4s 六条针状短棱探出，多核凝华场从冷边推进，极慢推近 |
| 诞生 | 24–48s | 0.1333–0.2667 | 贴面蕨叶主枝从晶核伸出 2–3 条主导枝，侧枝按母枝到达时间沿 ±60° 展开；镜头先贴后拉 |
| 枝晶生长 | 48–81s | 0.2667–0.45 | 枝晶快速生长至 78s 完成，构图放宽到第一次高潮（F4321） |
| 蔓延 | 27–39s | 0.45–0.65 | 9 颗侧晶按各自出生 / 时长依次生长（其中两颗拖到破晓段收尾），前景大枝开始入画 |
| 冰境 | 117–147s | 0.65–0.8167 | 全景：中景枝群 + 两侧前景大枝 + 12 个远景剪影 + 冷雾视差，第二次高潮（F7921） |
| 破晓 | 49–56s | 0.8167–0.9333 | `dawn` 49s 起、54s 稳定；淡金环境光渗入天幕、棱缘、水珠与雾，生长放缓，镜头缓推收束 |
| 凝定 | 56–180s | 0.9333–1 | 生长全部完成、光稳定、末三键机位相等，静止观察；终帧无标题 / 标志 / 装饰 |

- `dawn = min(1, smoothstep(147/180, 162/180, p) · warmth)`（单调升至稳定，不回落）。
- `paneFrost = (0.62 + 0.38·smoothstep(0,0.45,p))·frost`；`crystalFrost = (0.85 + 0.15·smoothstep(0.2,0.6,p))·frost`。
- `exposure = 0.88 + 0.1·smoothstep(0.04,0.27) + 0.04·smoothstep(0.62,0.9)`（开场偏暗，生长段回到基准）。
- `bloomEnv = 0.3 + 0.24·smoothstep(0.24,0.42) - 0.05·smoothstep(0.5,0.68) - 0.03·smoothstep(0.84,0.94) + 0.03·bell(0.64,0.78)`；经 `setBloom({strength})` 按 strength² 写入 pass。
- `mistEnv = 0.62 + 0.28·smoothstep(0.45,0.68) + 0.08·smoothstep(0.8,0.92) - 0.08·smoothstep(0.05,0.25)`。
- `keyEnergy = 1 - 0.2·dawn`；`fogDensity = 0.007 + 0.003·mistEnv`。
- 后期：`setGrade({ vignette: 0.5-0.08·dawn, grain: 0.024, contrast: 0.24, lift: 0.015, saturation: 1.06, shadowTint, highlightTint, chromatic: 0, dither: 1 })`。
- 声音 cue 只在 `playing && step ∈ (0, 0.02)` 且跨过锚点时发一次（`birth / heroFull / spread / group / forest / dawn / settle`）。

### 7.2 单程运镜（`cameraMove.ts`）

- 基准机位 `wide`：`[0, 1.8, 20] → [0, 0.05, 0]`（基准距离 ≈20.08）；`dolly` 是距离倍率（距离 = 20.08·dolly，上限 `maxDistance 60`），`zoom` 乘基准 FOV，`orbit/elevation` 为度，`target` 为相对基准注视点的偏移。
- 关键节点：0s dolly 0.03（0.6m 微距）→ 0.1333 0.031 → 0.2667 0.36（7.2m）→ 0.35–0.45 0.37→0.47（第一次高潮保持 7.4–9.4m）→ 0.55 0.72 → 0.65 0.86 → 0.7333 1.0（20m 全景）→ 0.8833 0.85 → 0.9333 / 0.95 / 1.0 三键完全相等（dolly 0.8、orbit -1.4、elevation 0.2、zoom 0.96、roll -0.1、target [-0.15,0.1,-0.15]）。
- 无 `breathe`：停稳后不漂移，满足「镜头停下，画面静置」。

### 7.3 晶体布局（`index.ts`）

- 主体枝晶：中心 `(-0.55, 0.35, -1.05)`（冻面正面 `z=-1.15` 前 0.1），`radius 2.35 / thickness 0.13 / flatness 0.42 / material 0 / birth 8/60 / grow 0.30 / detail 1.5 / frost 0.35`。
- 晶核：同中心，`plate:true`、`radius 0.022 / thickness 0.022 / rotation [24,-19,8] / birth 9.6/180 / grow 0.05`；另加 6 条短棱线（`radius 0.075 / thickness 0.007 / birth 11.4/180 / coarse`）。
- 侧晶 9 颗（birth 0.452–0.6，其中 0.7 / 0.74 两颗时长 0.14–0.145 拖到破晓段）；前景枝 3 支（`z 2.0–4.4`，`radius 3.6–5.6`，霜化冰）；远景剪影 12 个（`createSeededRandom(0x5f0f7b0a)`，方位均布 ±0.225rad，`z -2.4…-8.0`，`material 2 / coarse / haze 0.42–0.64`）。
- 软件 GL：`detailScale 0.7`、侧晶保留 `[0,1,2,4,5,7,8]`、前景枝 2 支、远景 7 个、雾层 6。

## 8. 配色、参数、配乐、注册

- 配色 4 套：`frost-silver` 霜银（默认）、`glacier-blue` 冰川深蓝、`dawn-gold` 破晓金、`ash-frost` 灰霜；每套给 `crystal`（ice/silver/frost/deep/mist/warm）+ `sky`（top/mid/horizon/coldGlow/warm）+ `mist` + `gradeShadow/gradeHighlight`。
- 参数 4 个：`bloom` 辉光强度 0–2（默认 1）、`mist` 冷雾浓度 0–1.8（1）、`warmth` 破晓暖光 0–1.6（1）、`frost` 霜面细节 0–1.6（1）。
- 配乐两首（60 BPM，C 小调玻璃 / A 小调音乐盒，`scores.ts`）：七幕响度 0.18 / 0.34 / 0.66 / 0.78 / 0.94 / 0.68 / 0.38。
- 注册：`scenesRegistry.ts` 第 15 条（`category:'shader'`、`interaction:'scroll'`、`scrollTitle:'FROSTBORN'`、`coverImage:'/assets/images/effect_frostborn_cover.jpg'`、10 条 highlights）；`sceneDetails.ts` statement + prompt v3.0；`capture-covers.mjs` 的 `RATIO` 与 `SCROLL_IDS`。

## 9. 踩坑与修正

1. **母本校验与「单次叙事」冲突**：`check_script.py` 要求有终帧锚点 F10801，且无 `≡ F0001` 时仅警告；本作是非循环单次叙事，母本里显式写明 F10801 为「终帧定格、非循环」，校验通过且无警告。
2. **晶核被画成碎针 / 又被画成突兀大平板**：普通枝晶规格做晶核（`detail 0.25`）时短枝在微距下互相穿插成一团折纸；v1.0 改 `plate:true` 单六角薄片后，v2.0 首屏审查又发现它在 0.6m 微距下占画幅约三分之一、面内无层次、像凭空贴上的塑料板。v2.1 改为阶状六角多面体 + 半径/厚度收至 0.022 + 片元 alpha ×0.62 + 六向短棱与冻面六向微霜晕，才成为可信的凝华起点。
3. **晶核整片发白**：薄片 cap 的 `position.z = 1` 让 `front = smoothstep(0.62,0.98,vAlong)` 恒为 1，`front·0.95` 把整片刷白。`growing` 乘 `step(0.0, vDepth)` 排除晶片后，只靠菲涅尔棱缘亮边，恢复成透明冰片。
4. **冻面霜纹像豹纹**：`p·4.4` 脊状噪声的胞元在 1440 宽下约 55px，阈值又低，整屏都是大块奶白斑，比主体还亮。改为 `p·7.5` / `p·15` 两层高频、`frostRegion` 收窄到约 1/3 面积、混合强度 0.8 → 0.62，并把玻璃底压暗、alpha 0.30 → 0.44，冻面才成为「深冷玻璃 + 稀疏霜脉 + 水珠」。
5. **晶体读成白纸雪片**：初版透明冰 `trans·0.5 + body 偏亮 + alpha 0.30` 叠在亮冻面上，整枝是平白不透明。压暗体色（`uDeep·(0.62+0.34cloud)` → `uIce·0.34`）、降低透射与反射混入、alpha 提到 0.44 后，才读成深蓝玻璃 + 银棱。
6. **枝端亮端像塑料反光**：`front` 只在生长时存在，`g→1` 自动消失；但主枝较粗时亮端面积大，属于生长中的「锋面」，可接受。
7. **破晓整屏变米灰雾**：天幕暖光 `pow(dot(warmDir), 5)` 在相机正对暖光来向时几乎全屏命中；冷雾 `mix(uColor, uWarm, 0.58)` 与破晓雾量抬升把 12 层雾染成暖灰；晶体 / 冻面的暖色加法又把边缘全提亮。三处叠加后画面失去冷调对比。修正：天幕指数 5 → 16、强度 0.42/0.2 → 0.34/0.07；雾暖混 0.58 → 0.14、破晓雾量增量 0.18 → 0.08；晶体暖缘 0.38 → 0.16、冻面暖混整体减半；暖金只剩右上远处一小片天光与棱缘 / 水珠的淡金。
8. **第一次高潮主体变小变灰**：初版运镜在 0.4–0.45 把 dolly 放到 0.48–0.54（9.6–10.8m），主体只占画宽四成且被雾洗淡。dolly 收到 0.41–0.47、zoom 1.04，冷雾 `density` 0.13/0.055 → 0.085/0.04。
9. **微距开场被近雾洗白**：冷雾加 `nearFade = smoothstep(1.2, 4.2, dist)`，贴着镜头的雾片淡出；微距机位（距冻面 0.4–0.6m）不再糊成一片。
10. **滚动叙事与既有 UI 冲突**：`PlaybackDock`（含播放按钮、时间轴滑块、字幕开关）在滚动叙事场景隐藏，指示器由 `ScrollNarrative` 自己画；`OrbitControls` 在进入时 `setInteractive(false)`，否则滚轮会同时缩放相机。清理时恢复 `setCameraInteractive(true)`。
11. **滚轮单次事件过大**：`MAX_STEP = 0.12` 防止一次大 delta 从静默直接跳到冰境；`fb-shot` 里每块 ≤220px（≈0.0917）分块推进，避免被上限截断。
12. **封面脚本不适用**：`capture-covers.mjs` 依赖播放按钮与时间轴滑块，滚动叙事场景两者都不存在；加 `SCROLL_IDS` 分支用 Home + 滚轮推进到 `RATIO[id]`。
13. **三分钟母本超出校验器的四位数帧号假设**：`check_script.py` 原用 `F\d{4}` 解析 §6 帧段与 §7 锚点，180s 的帧号到 F10800；把两处正则放宽为 `F\d{4,6}`（其它规则不变），并把 120 行逐帧表按「原一行 → 三行 0.5s」展开为 360 行，锚点帧按 `3×(原帧-1)+1` 重算。
14. **时长变长不等于滚轮要变快**：只把 duration 改成 180 而保留 `1/2400` 映射，会让全片在 2400px 内走完，滚动反而更急；滚轮 / 触摸 / 键步都必须同步按新时长换算。
15. **氛围升级不能靠统一加亮**：第一版把天幕暖晕、雾暖混、晶体加法一起抬，结果是米灰洗屏。最终做法是把「冷暗底 + 冰白棱缘 + 逆光介质 + 前景剪影」作为同一条光路分给每层，并在冻面中心留一块冷光池聚拢视线；暗部仍暗，亮部才亮。
16. **前景枝与中景同亮会毁掉纵深**：原前景用霜化冰材质（material 1），亮度与中景枝晶相当，画面读成一层贴纸。新增 material 3 前景剪影（暗蓝体色 + 银棱 + 极淡霜粒、alpha 0.86）后，近暗远亮，冰境的框景关系才成立。
17. **近景霜脉过于涂鸦**：微距下 `p·4.4` 的粗脊状噪声读成大片奶白涂鸦；提到 `p·9.5 / p·19` 并把混合上限从 0.85 降到 0.5、凝霜区域收窄，才成为细羽状霜脉。
18. **宽软径向星芒被误读为失真**：`pow(|cos(3·angle)|,16) · exp(-r·1.5)` 在 0.6m 微距下把几像素相位差放大成横贯画面的软星芒。任何「径向锚定」在极近机位都必须极窄且低强度；本作最终完全删除径向项，只用冷光池与晶核自身交代落点。
19. **域扭曲脊状噪声在微距下会变成「变形虫」**：`p·92 / p·184` 的 ridged noise 配合 `0.05` 世界空间扭曲，产生的是大块软斑而不是霜晶；改成三向等距晶纹 + 小相位弯折 + 分段遮罩，并按 `px·freq` 淡出，才得到锐利霜针。
20. **全屏等距晶纹会像工程网格**：三组固定 60° 角度、高占空比线纹会立刻读成坐标纸。降低占空比、提高分段阈值、把角度打散为 `0 / 1.12 / 2.36`、第三族只留 0.22 权重，并用 `focus` 把清晰层收拢到晶核附近，才保留自然霜感。
21. **把窗霜做成悬浮六臂雪花是根本性错位**：v1–v2 的六条等长主枝无论怎么调材质，都读成「一张纸雪花贴在空气里」。真实窗霜是基底约束的凝华结构，起点在冷边 / 划痕 / 灰尘，形态是蕨叶、针、板、星状与粒状雾凇的混合。v3 先把所有晶体贴回冻面 / 近镜冰面，再拆分 habit，才解决「不像现实」的根因。
22. **蕨叶不能靠六条等长臂加多侧枝**：第一版 fern 仍用六臂，只是把侧枝数拉高，结果还是雪花。改为 2–3 条主导枝、臂长差异拉大、侧枝密度与二次枝数量显著提高、主枝变细后，才读成有生长方向的羽状霜枝。
23. **生长时序必须写成母枝到达时间**：只给每段枝随机出生时间会让侧枝先于母枝出现，看起来像炸开而不是结晶。v3 统一用 `arrival = parentBirth + parentGrow × t`，二次枝再以侧枝到达时间为基准；几何仍一次生成，确定性不受影响。

## 10. 验证

| 项 | 命令 / 方式 | 结果 |
| :--- | :--- | :--- |
| 母本校验 | `python skills/scene-mother-script/scripts/check_script.py docs/creative/frostborn.md` | 通过（360 行逐帧、15 锚点、15 验收，F10801 终帧） |
| 类型检查 | `npm run typecheck` | 通过 |
| 生产构建 | `npm run build` | 通过，`frostborn` 独立 chunk 50.32 kB（gzip 17.42 kB） |
| 文件规模 | `wc -l` | v3 拆分主体规格后 `scenes/frostborn/index.ts` 296 行 / `specs.ts` 152 行；新增最大文件 `habits.ts` 264 行，全部低于 400 行软上限 |
| 分幕取帧 | `node D:/tmp/fb-shot.mjs <dir> 1440x1080 <p...>` | 14 个进度逐轮审查；v1 修正 4 轮 + v2 氛围升级 2 轮 + v2.2 去失真 4 轮 + v3 多晶型贴面生长 2 轮 |

| 竖屏 | `fb-shot.mjs <dir> 1080x1440 0.4,0.7333,0.9` | 主体与冰晶林完整入画，无硬裁切 |
| 交互 | `node D:/tmp/fb-ui.mjs` | 初始 `FROSTBORN · 00:00 / 03:00`；滚轮 +1100px → `00:27`；`↑` → `00:25`；`PageDown` → `00:31`；`End` → `03:00`；`Home` → `00:00`；`Space` 播放 3s → `00:03`，再按暂停后保持不动 |
| 封面 | `node D:/tmp/fb-cover.mjs …/effect_frostborn_cover.jpg 0.7333` | 1440×1080 JPEG q88，无 HUD |
| 控制台 | 取帧脚本收集 error / warning | 仅 three 自身的 Clock 弃用与 PCFSoftShadowMap 提示，无本场景报错 |

## 11. 验收对照（母本 §9）

- 开场 0–24s：深蓝冷玻璃、稀疏锐利霜针、收小后的冷凝水珠，9.6s 后画面中心偏左在冷光池中凝出阶状晶核，11.4s 六条针状短棱探出，多核凝华场开始从冷边 / 划痕推进；无宽软星芒 / 奶白软斑 / 全屏网格 —— 达成（p=0 与 p=0.0667 取帧）。
- 诞生 24–48s：贴面蕨叶主枝从晶核伸出，2–3 条主导枝先到，侧枝按母枝到达时间沿 ±60° 逐级展开 —— 达成（p=0.1333 / 0.2 / 0.2667）。
- 枝晶生长 48–81s：主体完整，第一次高潮 p≈0.45 同框蕨叶主体与早生板 / 针 / 雾凇微晶，保持近景 —— 达成（p=0.45）。
- 蔓延 81–117s：9 颗侧晶各自出生 / 生长，蕨叶 / 星状 / 针状 / 板状 / 雾凇并存，前景枝入画 —— 达成（p=0.55 / 0.65）。
- 冰境 117–147s：多晶型中景枝群 + 两侧前景大枝 + 远景剪影 + 冷雾视差 + 冻面凝华场，封面取 p=0.7333 —— 达成。
- 破晓 147–168s：淡金仅一小片远处天光 + 棱缘 / 水珠淡金，无闪光 / 泛光 / 装饰光柱，冷调仍为主 —— 达成（p=0.9 / 0.9667 / 1.0）。
- 凝定 56–180s：生长全完成、光稳定、机位末三键相等，终帧无标题 / 标志 —— 达成（p=1.0）。
- 滚动交互：滚轮下进上退、慢滚观察、停手定格、键盘与 Home / End 可用，指示器 `FROSTBORN · mm:ss / 03:00` —— 达成（`fb-ui.mjs`）。
- 自动播放与滚动共用同一时间轴，`Space` 播放 / 暂停 —— 达成。
- 确定性：全部生成用固定种子、全部通道是 `p` 的纯函数，回退 / seek 同帧 —— 代码结构保证。
