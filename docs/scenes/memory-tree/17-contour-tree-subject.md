# 17 · 树的形态回到 Subject：参考剪影 → 骨架 Subject（第五轮 · 已实施）

> 结论先说：记忆之树的**树形**不再由场景里的手调参数递归生成。
> 参考剪影经 `scripts/extract-tree.mjs` 自动采集为枝干骨架数据，存进独立、可复用的
> `src/subjects/flora/tree/`；场景只编排效果、镜头与时间轴。

---

## 1. 为什么要推翻上一版「程序化树」

上一版（docs/14–16）的树体是 `src/scenes/memory-tree/treeGeometry.ts` 里的
`buildTree()`：递归二叉分叉 + 冠层穹顶约束，二十多个手写参数挂在场景
`index.ts` 的 `createMemoryTreeSubject` 调用处。`WILLOW_CONTOUR` 实际只贡献了：

1. `getSubjectFrame()` 里一个取景宽高比；
2. 一层低透明度冠层雾的外包络（`rowHalf` 逐行最外半宽，内部枝干结构全部丢弃）。

也就是说画面里看到的枝干拓扑、冠形、光叶位置都不是从参考图来的。后果：

- 渲染结果和参考柳树剪影对不上（参考图是宽冠、丰富枝杈；程序化生成是放射团冠）；
- 换一棵树 = 重新手调参数、反复渲染试错；
- 树的形态代码关在场景里，其它场景无法复用——违反 `docs/11` 的三层架构。

`docs/14` §5 留下的教训「不要把手写逐行包络塞进递归生长」本身没错，但正确结论
不是退回手调参数，而是**换输入方式**：直接从剪影的墨线笔画里提取真实枝干骨架。

---

## 2. 新管线：参考剪影 → 枝干骨架

脚本：`scripts/extract-tree.mjs`（`npm run extract-tree`）

```
PNG → Otsu 二值化 → 最大连通域 → 缩放（最长边 ≤ 1100）
    → Zhang-Suen 细化（1px 骨架）
    → 短毛刺剪除（≤5px，3 轮）
    → 距离变换（3-4 chamfer）求每像素笔画半宽
    → 骨架像素图：节点聚类（deg != 2 的像素团）+ deg-2 折线追踪
    → RDP 简化（eps 0.9px）+ 半径 3-tap 平滑
    → 合并度为 2 的节点（把被侧枝节点切碎的主干拼回连续折线）
    → 从树根（最底部窄带内最粗的端点）BFS 定向
    → flow = 根→梢路径弧长归一化（0..1）
    → 输出 <name>-branches.ts + 诊断图 D:/tmp/contour/<name>-branches.png
```

- 所有阈值都是算法常量（Otsu 自动阈值、毛刺长度、RDP 容差），不针对某张图手调。
- 输出 `TreeBranch = { from, to, pts: [x, y, r, flow][] }`，坐标归一化
  `halfWidth = 1`（与 `ContourPoint` 同一套约定）；`from/to` 是骨架节点编号，
  供 3D 深度沿分叉连续。
- 采集产物是构建产物：**不手改** `<name>-branches.ts`，重新跑脚本生成。

柳树当前采集结果：789 条枝链、3445 个折线点、最大高度 1.657（宽高比 0.829）。
诊断图 `D:/tmp/contour/willow-branches.png` 中骨架严格贴合原图枝干笔画。

---

## 3. Subject 层：`src/subjects/flora/tree/`

| 文件 | 职责 |
| :--- | :--- |
| `<name>-contour.ts` | 外轮廓 + 冠层包络（`npm run extract`，原管线不变） |
| `<name>-branches.ts` | 枝干骨架（`npm run extract-tree`） |
| `types.ts` | `TreeBranch` / `TreeSubjectSource` / `TreeSubject` 等契约 |
| `treeGeometry.ts` | 骨架 → 连续圆管几何（平行输运标架、绕序 `(i0,i1,j0)`）；2D→3D 深度展开 |
| `foliage.ts` | 沿真实细枝采样光叶 + 团块噪声 `clumpNoise` |
| `fieldSampling.ts` | 用轮廓 mask 采样冠层体积雾（场主体密度场） |
| `subject.ts` | `createTreeSubject(source, options)` 工厂 |
| `proceduralTree.ts` | **保留资产**：原 `scenes/memory-tree/treeGeometry.ts`（递归分叉 / 根颈板根），封装为 `createProceduralTreeSubject()`，与采集型 subject 实现同一 `TreeSubject` 契约 |
| `index.ts` | 导出采集数据、`WILLOW_TREE` 源与两个工厂 |

```ts
const subject = createTreeSubject(WILLOW_TREE, {
  height: 5.8,        // 世界高度（底部 y=0 → 冠顶）
  depthSpread: 1.15,  // 冠层前后展开幅度（世界单位）
  radialSegments: 10,
});
// subject.geometry / segments / bounds / height / halfWidth / crownBaseY
// subject.sampleFoliage(random, options)
// subject.sampleCrownField(random, options)
// subject.dispose()
```

- **依赖方向**：只依赖 `three`、`utils` 与 `_shared`，不 import effects/scenes。
- **确定性**：给定采集数据与随机数种子，几何与采样完全可复现。
- **2D→3D**：前沿 (x,y) 与参考图完全一致；z 由位置的低频确定噪声按径向展开
  （主干中轴 z≈0），侧转镜头才露出体积；节点处同坐标同 z，管与管无缝衔接。
- **场主体边界**：没有树皮 / PBR / 真实受光；只提供能量丝的路径与场采样。

> 其它树种（橡树 / 松 / 白桦）目前只有轮廓；要用它们只需对对应剪影跑一次
> `npm run extract-tree`，在 `tree/index.ts` 加一条 `*_TREE` 源即可，不改算法。

---

## 4. 场景层变化（`src/scenes/memory-tree/`）

- 删除 `src/scenes/memory-tree/treeGeometry.ts`（递归生长 / 根系 / 旧采样器）。
- 删除 `pickEmberSite` 的根系避让逻辑；火种落在主干前方岛上
  `(0.10, islandHeight + 0.04, 0.45)`，S2 机位注视点仍由
  `createMemoryTreeCameraMove` 跟随。
- `index.ts` 的 `init()` 改为消费 `createTreeSubject(WILLOW_TREE, ...)`：
  - 能量丝网格直接用 `subject.geometry`；
  - 光叶 `subject.sampleFoliage(canopyRandom, { density: 320, jitter: 0.22,
    maxTwigRadius: 0.05, minHeight: 0.8, rampHeight: 1.8 })`；
  - 冠层雾 `subject.sampleCrownField(fieldRandom, { count: 9000,
    baseY: subject.crownBaseY, topY: subject.bounds.max.y,
    halfWidth: subject.halfWidth, depth: 1.5 })`；
  - 取景比例仍用 `WILLOW_ENVELOPE`（同一张剪影的轮廓产物）。
- `fieldSampling.ts` 只保留场景叙事的火种采样 `sampleRootSeed`。
- `materials.ts` 两处着色器同步：
  - **flow 阈值**：骨架没有独立根系区段，`litGate` / `rootCarry` 的起点从
    old `0.16–0.30` 改为从 `0` 起步，波前从主干基部点亮整棵树；
  - **关闭树皮纹理**：v6.1 的纵向纤维 + 横向裂纹在真实细枝的近景里会变成
    规则的竹节/网格条纹；场主体本来就不该有树皮，回到干净的能量丝
    （`barkMod = 1.0`，保留注释记录原因）。

---

## 5. 验证

- 英雄帧（progress 0.80，`D:/tmp/memory-tree-hero2.png`）：树形清晰继承参考剪影
  的宽冠枝杈，光叶沿真实细枝成团分布，主干基部与岛面相接。
- S1（0.06）：整棵树沉入黑暗，仅火种与岛面暖光可见（`D:/tmp/mt2-006.png`）。
- S3（0.33，`D:/tmp/mt5-033.png`）：近景枝干为连续圆管，波前沿主干上行。
- 换树流程：`references/subjects/tree/<new>-silhouette.png` → `npm run extract`
  （轮廓）→ `npm run extract-tree`（骨架）→ `tree/index.ts` 导出 → 场景传新源。
  全程不改算法、不调形态参数。

---

## 6. 修订：不丢旧资产 + 主枝枝扇 3D 深度

### 6.1 恢复程序化树（保留资产，不再删除）

旧 `src/scenes/memory-tree/treeGeometry.ts` 是 docs/14–16 多轮迭代的成果，不能因为
换了形态来源就丢掉。已从 git 历史原样迁回
`src/subjects/flora/tree/proceduralTree.ts`（import 路径更新），并封装为
`createProceduralTreeSubject(options)`：

- 与 `createTreeSubject(source, options)` 实现同一个 `TreeSubject` 接口；
- 保留 `buildTree` / `growRoot` / 冠层光叶采样与全部注释；
- `ground` 与 `contour` 作为可注入选项，因此无需依赖任何 scene；
- 场景当前仍消费剪影采集型 `createTreeSubject(WILLOW_TREE, ...)`；
  需要程序化树时只需换成 `createProceduralTreeSubject({ ... })`，两者接口一致。

删除任何既有实现前，先确认它已迁入可复用的 `subjects/` 或归档在 docs 中。

### 6.2 从平面剪影重建真 3D Subject（最终方案 v5）

原则：**参考图只是 2D 投影**，不能把 2D 骨架直接当树本体。Subject 必须先在
`subjects/flora/tree/` 里被重建为完整 3D 树（正面骨架 + 径向外扩枝 + 三维补充分叉），
场景只是把已经成立的三维 subject 放进画面并叠加效果。真树的轮廓由分枝规律本身
保证接近原型，所以重建时**放行扩展分叉**，不把枝条死锁在 2D 投影内。

`treeGeometry.ts` 的最终重建流程：

- **A. 正面骨架层（去投影）**：保留参考剪影提取的骨架拓扑与正面轮廓；每条枝独立
  选相对图像平面的偏航角 ψ，`x = x_image·scale, y = y_image·scale`，
  `z = z_start + (x - x_start)·tanψ`，深度用 `D·tanh(raw/D)`（`D = depthSpread`，
  默认 2.0）平滑限幅；主干延续枝 ψ=0；节点 `z_start` 继承父枝末端 z，连续无缝。
- **B. 径向外扩枝（±120° 克隆）**：真实树冠绕主干 360° 辐射，参考图只画了正面。
  每个一级主枝子树以「主枝—树干连接点」为轴，绕竖轴复制两份 ±120°（带按枝哈希
  的相位与 0.82–0.95 比例扰动），补齐背面/侧面结构。克隆枝锚点与主干完全重合，
  投影落在原型轮廓内——**正面轮廓保持原型，树体已是完整三维**。
- **C. 3D 补充分叉**：沿全部 3D 枝段自由长出短细枝（`extraTwigDensity` 默认
  0.55 条/世界单位枝长，水平方位 360°、带上抬与卷曲、半径 ≤0.042），只受冠层
  包围盒/径向范围约束，不强行贴合 2D 投影。
- 冠层光叶 `sampleFoliage` 沿全部真实 3D 枝段采样；场景密度按枝长总量调到 130，
  冠层雾深度 2.4 与三维树冠深度匹配。

被淘汰的中间迭代（保留记录避免回退）：v1 单值高度场（薄纸，`D:/tmp/mt6-hero.png`）；
v2 逐链纯旋转（轮廓逐级缩窄，`D:/tmp/mt8-hero.png`）；v3 主枝共面方位角
（`D:/tmp/mt9-hero.png`）；v4 去投影 + 补枝（仍只有正面骨架，`D:/tmp/mt11-hero.png`）；
v5-radial 把骨架任意旋转铺满 360°（左右不平衡、轮廓塌陷，`D:/tmp/mt12-hero.png`）。

验证（1440×1080，本地 3009）：
- 英雄帧 `D:/tmp/mt13-hero.png`：宽冠轮廓贴合参考原型，前后层光叶与扩展枝让树体饱满；
- 仰视环绕 `D:/tmp/mt13-orbit.png`、侧向 `D:/tmp/mt13-side.png`：枝干 360° 展开、
  前后层次与视差明确，是真正的三维树而非平面投影。
