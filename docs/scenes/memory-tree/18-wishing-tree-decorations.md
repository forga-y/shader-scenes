# 18 · 许愿树装饰：灯笼 / 许愿牌 / 漂流瓶（Subjects + 场景编排）

> **状态（v7）**：本文件保留为**许愿树场景**的规格。记忆树场景已不再编排灯笼与许愿牌
> （只留两只记忆瓶），三个 subject 原样保留在 `src/subjects/objects/`，不删除。
> 评审结论、决策与"做许愿树时直接用"的教训见 `docs/19` §1 与 §4。

> 结论：装饰先做成独立可复用的 **Subjects**（`src/subjects/objects/`），
> 场景只负责挂点、数量、配色、亮度时间轴与摆放。物体本体可在任意场景直接复用。

---

## 1. 灯笼：程序化 Subject，不下载外部模型

**选用程序化建模**，理由：

- 本仓库是纯程序化视觉管线（无二进制模型资产、无外部网络依赖、无素材许可流程）；
- 中式宫灯结构常见且规则：六角鼓腹纸罩 + 屋檐顶盖 + 六根竖框 + 顶饰 + 流苏；
- 程序化生成确定性、零许可风险，自发光材质直接匹配夜间加法泛光风格；
- 若未来要替换写实 glTF 灯笼，只需替换 `subjects/objects/lantern/` 内部实现，
  场景接口 `createLanternSubject()` 不变。

### `src/subjects/objects/lantern/index.ts`
- `createLanternSubject({ scale, palette, seed })`
- 返回 `LanternSubject`：`object`（原点=挂点，沿 -Y 垂挂）、`glowAnchor`、`height`、`radius`、
  `update({ elapsed, energy })`、`applyPalette()`、`dispose()`
- 结构：挂绳、顶饰、六角屋檐、六角鼓腹纸罩（Shaders + 竖框压暗 + 纸纹/闪烁）、
  竖框、底盖、底珠、流苏、自带面相机加法光晕 `subjects/objects/shared/halo.ts`。

## 2. 许愿牌 Subject

### `src/subjects/objects/wishingPlaque/index.ts`
- `createWishingPlaqueSubject({ scale, seed, palette, cordLength })`
- 圆角木牌（ExtrudeGeometry，UV 归一化）、顶部红绳、金珠、底部红穗；
- 牌面 Shader：木纹 + 金边 + 3×6 格程序化「许愿字迹」微光（不依赖字体贴图）；
- `update({ elapsed, energy })` 内含轻微摆荡（x/z 旋转）；场景只负责位置与朝向。

## 3. 漂流瓶 Subject

### `src/subjects/objects/driftBottle/index.ts`
- `createDriftBottleSubject({ scale, seed, palette })`
- 车削玻璃瓶身（横躺沿 +X，原点=瓶身中心）+ 软木塞 + 瓶颈麻绳 + 瓶内信笺卷
  （暖光竖排字迹 Shader）；
- 玻璃 Shader：菲涅尔轮廓在夜色里独立可读（不随信笺熄灭）；自带小暖光晕；
- `update({ elapsed, energy })` 负责随水面的上下起伏与摇晃。

> 实现注记：光晕 shader 的 `pow(1.0 - r, 2.2)` 在 r>1 时会得到 NaN，经后处理泛光
> 会把整帧染黑；已将底数 clamp 到 0..1（`halo.ts`），这是加法 shader 的通用注意事项。

---

## 4. 场景编排（`src/scenes/memory-tree/index.ts`）

画面改为「湖心许愿树」：

| 装饰 | 数量 | 摆放 | 时间轴亮度 |
| :--- | :--- | :--- | :--- |
| 宫灯 | 2 盏（主灯 + 副灯） | 从 `subject.segments` 找左右主枝挂点（按半径 0.03–0.12 与目标位置选点），整组绕挂点轻摆 | `0.05 + 0.54·awake + 0.25·resonance`（S1 只留微光，随树醒来点亮） |
| 许愿牌 | 26 块（低配 14） | 细枝确定性采样挂点（间距 ≥0.34，y 1.75–4.85），牌面朝向树外侧并带随机偏转 | `0.10 + 0.58·ignite + 0.30·resonance`（字迹随波前点亮） |
| 漂流瓶 | 9 个 | 湖面近/中/远景固定表 `MEMORY_TREE_BOTTLES`：前景大、远景小，围绕小岛错落漂着 | `0.42 + 0.12·awake + 0.26·resonance`（始终可见玻璃轮廓与信笺微光） |

- 灯笼与许愿牌挂到场景 `root` 组（随树整体呼吸转动）；漂流瓶加入 `context.scene`
  并单独登记释放。
- 切换场景配色时同步下发：灯笼纸色/牌面字色跟随 `leafColorA`，瓶玻璃跟随 `glowColor`，
  瓶内信笺跟随 `leafColorA`。
- 装饰全部来自 `src/subjects/objects/index.ts`（并在 `src/subjects/index.ts` 导出），
  其它场景可直接 import 复用。

## 5. 验证

- 英雄帧 `D:/tmp/mt17-hero.png`：两盏宫灯挂枝、许愿牌成簇、湖面 8–9 个漂流瓶由近到远。
- 仰视环绕 `D:/tmp/mt17-orbit.png`：灯笼六角纸罩/屋檐/流苏、许愿牌红绳与微光字迹清晰。
- 俯视水镜 `D:/tmp/mt15-mirror.png`：树冠与许愿牌在暖光中收束，瓶影分布湖面。
- `npm run typecheck`、`npm run build` 通过。
