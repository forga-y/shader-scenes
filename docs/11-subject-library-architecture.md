# 物体库分层：让效果只做效果的事

> 本文档定义 Luminaria Studio 的**物体库（Subject Library）**分层规则。
> 它回答一个问题：场景里“看得见的东西”应该写在哪里，为什么不能写在效果目录里。

---

## 一、问题：按效果组织，导致物体被囚禁

重构前的目录是这样：

```
src/effects/peony-glow/
├── index.ts
├── config.ts
├── objects/
│   ├── PeonyMorphology.ts        ← 牡丹的形态数据
│   ├── PeonyBuilder.ts           ← 牡丹的装配入口
│   ├── DewDropSystem.ts          ← 花瓣露珠（其实任何花都能用）
│   └── PollenParticleSystem.ts   ← 花粉光点（其实任何花都能用）
└── materials/
    ├── PetalMaterial.ts          ← 花瓣 SSS 材质
    ├── LeafMaterial.ts
    ├── StemMaterial.ts
    ├── StamenMaterial.ts
    └── DewMaterial.ts
```

表面上“每个效果一个目录”很整齐，但它把**物体的定义权**绑死在**某一个效果**上。这带来四个具体后果：

### 1. 物体无法被复用，只能被复制

全仓库 `effects/` 之间**没有任何一条 import**。于是同一个概念被反复重写：

| 概念 | 出现位置 | 实现方式 |
| :--- | :--- | :--- |
| 花 | `peony-glow` | `buildFlower` + `FlowerMorphology`（正确做法） |
| 花 | `garden-of-light/objects/GardenFlora.ts` | 用 `ConeGeometry` 拼三层花瓣 |
| 花 | `vesper-bloom/index.ts`（485 行内联） | `createVascularPetalGeometry` 循环摆片 |
| 花粉 | `peony-glow/objects/PollenParticleSystem.ts` | 轨道式散景光点 |
| 花粉 | `vesper-bloom/index.ts` 第 333 行起 | 手写 `BufferGeometry` 平铺点 |

三种花、两套花粉，互不相认。质量最高的那套（`buildFlower`）反而只服务一个场景。

### 2. 死代码是隔离的直接证据

`peony-glow/objects/PollenParticleSystem.ts` 写了 117 行，**从未被任何文件 import**。
因为它是“给牡丹用的”，而牡丹的 `index.ts` 当时用 `createBokehDust` 替代了它。
如果它在 `subjects/flora/shared/` 里，它会天然被当成公共部件，`vesper-bloom` 也就不会再去手写一份。

### 3. 依赖方向被反转

`effects/peony-glow/config.ts`（效果的配置）反过来 import 了 `objects/PeonyMorphology`（物体）。
配置层本该是最外层的“用户意图描述”，却依赖了最内层的实现细节。
更糟的是 `PeonyBuilder` 需要 `PeonyPaletteSpec` —— 一个定义在效果 `config.ts` 里的类型。
**物体反过来读效果的配置**，这是分层的典型坏味道。

### 4. “效果”这个词失去边界

`peony-glow/index.ts` 里同时存在：时间轴编排、参数响应、相机取景、布光情绪、
后处理调色、背景光池、空气光幕、景深尘埃，以及**构造一朵花的全部材质与几何**。
当一个文件同时描述“东西长什么样”和“这一刻怎么被看见”，它就无法被任何东西复用。

---

## 二、判据：一句话区分物体与效果

> **如果一段代码描述的是“东西长什么样”，它属于 `subjects/`；
> 如果描述的是“这一刻怎么被看见”，它属于 `effects/`。**

按这条判据切分：

| 归 `subjects/` | 归 `effects/` |
| :--- | :--- |
| 花瓣轮数、倾角、开合延迟 | 12 秒四幕时间轴 |
| 花瓣曲面、叶脉法线、厚度图 | 盛开度 / 露珠密度等滑杆 |
| 花瓣 SSS 着色、茎的色素渐变 | 主光方向、布光 mood 选择 |
| 花心暖光点光源 | 背景光池颜色与强度 |
| 露珠如何在花瓣上贴合 | 空气光幕的锥角与高度 |
| 花粉光点的轨道形态 | 景深尘埃的数量与光圈 |
| 物体默认配色 | 四套艺术指导配色 + 色卡 |

注意“花心暖光”归物体：它是**物体自身的一部分**（花杯内壁的内散射），
不是场景布光；它的强度随物体一起定义，但效果可以覆盖。

---

## 三、目标分层

```
src/
├── engine/         共享渲染内核：EngineHost / Camera / Lighting / Post / Disposal
├── sources/        几何构造源（L0）
│   └── procedural/
│       ├── botanical/       ← 物种无关：petalProfile / leafProfile / flowerSpec / buildFlower
│       └── create*.ts       ← 单一几何构造器
├── rendering/      渲染原语：背景 / 光幕 / 粒子 / 后处理 / GLSL 噪声
├── subjects/       ★ 物体库（本次新增）
│   └── flora/
│       ├── shared/          ← 跨物种部件
│       │   ├── lightRig.ts      灯向契约（花瓣/叶片共用）
│       │   ├── dewMaterial.ts   水珠材质
│       │   ├── petalDew.ts      花瓣露珠系统（任意 hasDew 花瓣可用）
│       │   └── pollenMotes.ts   花粉光点系统
│       └── peony/           ← 具体物种
│           ├── index.ts         createPeonySubject（唯一入口）
│           ├── morphology.ts    FlowerMorphology 数据
│           ├── palette.ts       PeonyPalette 契约 + 默认配色
│           └── materials/       花瓣/叶/茎/蕊材质
├── effects/        ★ 只剩编排：时间轴 / 参数 / 相机 / 布光 / 后处理 / 构图
└── audio/          程序化环境声
```

### 依赖方向（单向，不可逆）

```
effects/  ──→  subjects/  ──→  sources/ + rendering/
   ↑                ↑
   └── 只允许向左 ───┘         subjects 不允许 import effects
```

验证方式（应返回空）：

```bash
grep -rn "effects/" src/subjects/ | grep -v "^\S*: \*"
```

---

## 四、这次实际做了什么

### 4.1 文件迁移

| 原路径 | 新路径 | 说明 |
| :--- | :--- | :--- |
| `effects/peony-glow/objects/PeonyMorphology.ts` | `subjects/flora/peony/morphology.ts` | 形态数据 |
| `effects/peony-glow/objects/PeonyBuilder.ts` | `subjects/flora/peony/index.ts` | 改为 `createPeonySubject()` |
| `effects/peony-glow/materials/PetalMaterial.ts` | `subjects/flora/peony/materials/petalMaterial.ts` | 花瓣 SSS |
| `effects/peony-glow/materials/PetalTextureGenerator.ts` | `subjects/flora/peony/materials/petalTextures.ts` | 程序化贴图 |
| `effects/peony-glow/materials/LeafMaterial.ts` | `subjects/flora/peony/materials/leafMaterial.ts` | 叶片 |
| `effects/peony-glow/materials/StemMaterial.ts` | `subjects/flora/peony/materials/stemMaterial.ts` | 茎弯曲 |
| `effects/peony-glow/materials/StamenMaterial.ts` | `subjects/flora/peony/materials/stamenMaterial.ts` | 花蕊 |
| `effects/peony-glow/materials/DewMaterial.ts` | `subjects/flora/shared/dewMaterial.ts` | **跨物种**：水珠材质 |
| `effects/peony-glow/objects/DewDropSystem.ts` | `subjects/flora/shared/petalDew.ts` | **跨物种**：花瓣露珠 |
| `effects/peony-glow/objects/PollenParticleSystem.ts` | `subjects/flora/shared/pollenMotes.ts` | **跨物种**：花粉光点 |

`effects/peony-glow/` 现在只剩 `index.ts` + `config.ts` 两个文件。

### 4.2 新增的契约

**`FlowerLightRig`（`shared/lightRig.ts`）**
原本 `PetalLightRig` 与 `LeafLightRig` 是两份字段完全相同的接口，各自定义在材质文件里。
现在统一成一份，明确约定“所有方向与颜色都在世界空间”，避免再次出现视图/世界空间混用的老 bug。

**`PeonyPalette`（`peony/palette.ts`）**
```ts
export interface PeonyPalette extends FlowerColorSet {
  id: string;
  name: string;
}
export const DEFAULT_PEONY_PALETTE: PeonyPalette = { /* ... */ };
```
字段名与 `FlowerColorSet` 完全一致（`base/mid/tip/glow/core/stamen`），
所以 `createPeonySubject` 里不需要任何字段映射。
效果层的 `PeonyPaletteSpec extends PeonyPalette` 追加 `swatch/secondarySwatch/particleColor`。
**依赖方向因此被纠正：效果继承物体，而不是物体读取效果。**

**物体自带默认配色**
一个可复用物体必须能在“没有任何效果配置”的情况下独立成立。
`createPeonySubject()` 不传 `palette` 也能创建一朵完整的牡丹。

**物体自己管自己的资源**
```ts
export interface PeonySubject extends FlowerAssembly {
  textures: BotanicalPetalTextures;
  leafTextures: PeonyLeafTextures;
  coreLight: THREE.PointLight;
  applyPalette: (palette: PeonyPalette) => void;
  dispose: () => void;   // 只释放物体自己创建的贴图
}
```
几何与材质由 `DisposableRegistry.trackObject(root)` 统一回收，
贴图由 `subject.dispose()` 回收，效果层只需要 `defer(() => peony.dispose())`。
露珠系统同理，`PetalDewSystem.dispose()` 释放自己的几何与材质。

### 4.3 效果层瘦身结果

`effects/peony-glow/index.ts` 从 325 行降到约 320 行，但**语义密度完全不同**：
现在它只包含时间轴、参数、相机、布光 mood、背景、光幕、尘埃、后处理。
一行几何构造都没有。

想换成别的花，只改这一处：

```ts
const peony = createPeonySubject({
  palette: this.activePalette,
  openness: this.config.bloomOpenness,
  scale: this.config.flowerScale,
  isSoftwareGl: context.isSoftwareGl,
  maxAnisotropy,
  lighting: context.lighting,
});
```

---

## 五、怎么新增一个物种

以“山茶（camellia）”为例，**不需要改任何效果**：

```
src/subjects/flora/camellia/
├── index.ts          createCamelliaSubject(options)
├── morphology.ts     CAMELIA_MORPHOLOGY: FlowerMorphology
├── palette.ts        CamelliaPalette + DEFAULT_CAMELIA_PALETTE
└── materials/
    ├── petalMaterial.ts
    ├── leafMaterial.ts
    └── stemMaterial.ts
```

然后在 `subjects/flora/index.ts` 加一行 `export * from './camellia';`。

关键约束：

1. **形态只写数据**。不要在 `index.ts` 里写 `for (let i = 0; i < 7; i++)` 摆花瓣——
   层数、倾角、开合延迟全部进 `FlowerMorphology`。
2. **材质只关心自己的身份**。花瓣材质应该接受 `FlowerColorSet`，不要接受某个效果的具体配色类型。
3. **复用 `shared/` 的部件**。露珠、花粉、灯向契约都不需要重写。
4. **物体不 import `effects/`**。如果发现需要，说明这个能力该下沉到 `subjects/shared/`。

任何效果只要把 `createPeonySubject(...)` 换成 `createCamelliaSubject(...)`，
时间轴、参数、布光、后处理、构图都能原样复用。

---

## 六、剩余迁移清单

当前只完成了 `peony-glow`。其余 9 个效果的物体仍在各自目录内，
按“收益 / 风险”排序如下：

| 优先级 | 效果 | 现有物体 | 建议去向 | 风险 |
| :--- | :--- | :--- | :--- | :--- |
| 高 | `garden-of-light` | `objects/GardenFlora.ts`（ConeGeometry 花 + 蝶群） | `flora/garden-flower/` + `fauna/butterfly-swarm/` | 低：视觉可保持，但花会变成 `buildFlower` 体系，观感会**变好**而非等价 |
| 高 | `nocturnal-wings` | `objects/MechanicalButterfly.ts` | `fauna/mechanical-butterfly/` | 低：纯搬迁 |
| 中 | `plum-rain` | `PlumVaseAndBranches.ts` / `WaterRippleSurface.ts` / `PlumRainSystem.ts` | `flora/plum-branch/` + `props/vase/` + `rendering/surfaces/ripple/` | 中：三者互相耦合，需要先拆接口 |
| 中 | `vesper-bloom` | 485 行内联花 + 手写花粉 | `flora/vesper-flower/` + 复用 `shared/pollenMotes` | 中高：材质基于 `createVascularPetalGeometry`，迁移到 `buildFlower` 会改变观感 |
| 低 | `crystal-lotus` | 使用已废弃的 `createPetalGeometry` 门面 | `flora/lotus/` | 低收益，可等 `createPetalGeometry` 正式下线时一并处理 |
| 低 | `silk-wave` / `memory-tree` / `tiger-awakening` / `particle-fountain` | 无独立“物体”，都是程序化场 / 图像点云 | 不需要迁移 | — |

迁移一个效果时的验收标准：

1. `effects/<id>/` 下不再有 `objects/` 或 `materials/` 目录；
2. 物体目录不出现 `from '.*effects/'`；
3. `npm run typecheck` 通过；
4. 六机位截图与迁移前逐张对比，除刻意改进外无视觉回归。

---

## 七、一句话总结

**效果是“一场戏”，物体是“演员”。**
演员不该为了某一场戏而存在，也不该知道剧本有几幕。
把演员放进演员库，戏才能换演员；把剧本交给导演，演员才能演别的戏。

---

## 八、关联文档

- [`docs/01-architecture-design.md`](01-architecture-design.md) — 整体分层与运行时保障
- [`docs/03-extensibility-guide.md`](03-extensibility-guide.md) — 新增效果的五步流程
- [`docs/09-procedural-flower-quality-standard.md`](09-procedural-flower-quality-standard.md) — 花卉质量闸门
- [`docs/10-atmosphere-design-for-peony-glow.md`](10-atmosphere-design-for-peony-glow.md) — 氛围设计手记
