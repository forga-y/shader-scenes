# 三层架构：物体 / 效果 / 场景

> 本文档定义 Luminaria Studio 内容模型的三个维度，以及它们之间的依赖方向。
> 核心结论：**一件作品是场景，不是一个效果。物体、效果都可以被别的场景复用。**

---

## 一、三个维度

| 维度 | 目录 | 回答的问题 | 例子 |
| :--- | :--- | :--- | :--- |
| **物体** Subject | `src/subjects/` | 东西**是什么** | 牡丹、花瓣露珠、蝶群、瓶 |
| **效果** Effect | `src/effects/` | 东西**怎么被看见** | 夜景舞台、花期开合、露水凝结 |
| **场景** Scene | `src/scenes/` | **这一件作品**是什么 | 微光牡丹、夜梅微雨、机械蝶群 |

依赖方向单向：

```
scenes/  ──→  effects/  ──→  rendering/ + sources/
   │            │
   └────────────┴──→  subjects/  ──→  sources/ + rendering/
```

`subjects/` 与 `effects/` 之间**互不依赖**：物体不知道效果，效果也不知道具体物体。
场景是唯一同时认识两者的地方——这正是它存在的理由。

---

## 二、判据：一段代码该放哪

> - 描述**东西长什么样** → `subjects/`
> - 描述**怎么被看见**，且能被别的场景复用 → `effects/`
> - 描述**这一件作品**：摆什么、镜头怎么走、时间轴几幕 → `scenes/`

再补一条反例判据：

> **如果一个“效果”只在一个场景里成立，它就不是效果，是那个场景的一部分。**

---

## 三、重构前的问题

### 3.1 效果维度根本不存在

重构前只有 `src/effects/` 一层，而里面装的是**作品**。于是“效果”这件事被写死在每个作品的 `index.ts` 里。

以 `peony-glow` 为例，它的 `index.ts` 同时承担了六件事：

| 原本写在 `peony-glow/index.ts` 里的东西 | 它其实属于 |
| :--- | :--- |
| 花瓣轮数、叶节点、开合延迟 | 物体（已迁移） |
| 花瓣 SSS 着色器、叶片/茎材质 | 物体（已迁移） |
| 背景光池 + 空气光幕 + 景深尘埃 + 调色 | **效果**（原先不存在） |
| 绽放曲线 + 光浪扫掠 | **效果**（原先不存在） |
| 四幕时间轴、7 个参数、5 个镜头 | 场景 ✓ |
| 布光 mood 选择 | 场景 ✓ |

结果：**第二个夜景作品想把“光池+空气光+调色”搬过去，只能复制粘贴。**
复制出来的代码迟早会漂移——这正是“效果维度缺失”的具体代价。

### 3.2 物体被囚禁在效果里

同一个“花”被三种方式重写：

| 概念 | 位置 | 实现 |
| :--- | :--- | :--- |
| 花 | `peony-glow` | `buildFlower` + 形态数据（正确做法） |
| 花 | `garden-of-light/objects/GardenFlora.ts` | `ConeGeometry` 拼三层花瓣 |
| 花 | `vesper-bloom/index.ts`（485 行内联） | 循环摆 `createVascularPetalGeometry` |

### 3.3 死代码是隔离的直接证据

`peony-glow/objects/PollenParticleSystem.ts` 写了 117 行，**从未被 import**。
因为它“只属于牡丹”，而牡丹场景当时用了别的方案。若它在公共库里，
`vesper-bloom` 就不会再手写一份花粉。

### 3.4 依赖方向被反转

`effects/peony-glow/config.ts`（效果配置）反向 import 了 `objects/PeonyMorphology`（物体），
而 `PeonyBuilder` 又需要 `config.ts` 里的 `PeonyPaletteSpec`——
**物体反过来读效果的配置**。

---

## 四、目标结构

```
src/
├── engine/         运行时内核：EngineHost / Camera / Lighting / Post / Disposal
├── sources/        几何构造源（L0）
│   └── procedural/botanical/   物种无关：petalProfile / leafProfile / flowerSpec / buildFlower
├── rendering/      渲染原语：背景 / 光幕 / 粒子 / 后处理 / GLSL 噪声
│
├── subjects/       ★ 物体库
│   └── flora/
│       ├── shared/            跨物种部件：灯向契约、水珠材质、花瓣露珠、花粉光点
│       └── peony/             morphology / palette / materials / createPeonySubject
│
├── effects/        ★ 效果库
│   ├── types.ts               Effect / EffectContext / EffectFrameState 契约
│   ├── atmosphere/
│   │   └── nocturnalStage.ts  夜景舞台：光池 + 空气光 + 景深尘埃 + 暗调调色
│   └── motion/
│       └── bloomCycle.ts      花期开合：绽放包络 + 光浪扫掠
│
├── scenes/         ★ 场景（作品）
│   └── peony-glow/            index.ts + config.ts —— 只做编排
│
└── audio/          程序化环境声
```

---

## 五、这次实际做了什么

### 5.1 物体层（`subjects/`）

| 原路径 | 新路径 |
| :--- | :--- |
| `effects/peony-glow/objects/PeonyMorphology.ts` | `subjects/flora/peony/morphology.ts` |
| `effects/peony-glow/objects/PeonyBuilder.ts` | `subjects/flora/peony/index.ts`（`createPeonySubject`） |
| `effects/peony-glow/materials/*.ts` | `subjects/flora/peony/materials/*.ts` |
| `effects/peony-glow/materials/DewMaterial.ts` | `subjects/flora/shared/dewMaterial.ts` |
| `effects/peony-glow/objects/DewDropSystem.ts` | `subjects/flora/shared/petalDew.ts` |
| `effects/peony-glow/objects/PollenParticleSystem.ts` | `subjects/flora/shared/pollenMotes.ts` |

关键契约修正：

- **`PeonyPalette extends FlowerColorSet`**，字段统一为 `base/mid/tip/glow/core/stamen`。
  效果层 `PeonyPaletteSpec extends PeonyPalette` 追加 `swatch/particleColor`。
  **依赖方向纠正：效果继承物体。**
- 物体自带 `DEFAULT_PEONY_PALETTE`，脱离任何效果也能独立创建。
- `FlowerLightRig` 合并了原本重复的 `PetalLightRig` + `LeafLightRig`。
- 露珠/花粉泛化为物种无关部件（由 `PetalInstanceRecord` 驱动），并补 `dispose()`。

### 5.2 效果层（`effects/`）

新增契约（`effects/types.ts`）：

```ts
export interface Effect {
  readonly id: string;
  attach(context: EffectContext): void;
  update(state: EffectFrameState): void;
  setParam?(key: string, value: number | boolean | string): void;
  setColor?(hex: string): void;
  dispose(): void;
}
```

`EffectContext` 包含 `scene / camera / renderer / isSoftwareGl / keyDirection / post`，
其中 `post` 是后处理通道（`setBloom / setExposure / setGrade / setFog`）——
舞台类效果天然需要统一的光学收口，否则“夜景”只能是一堆 3D 图层。

> 注意区分两个相近概念：
> - `SceneContext`（`types/scene.ts`）：引擎 → 场景，包含布光、显存托管、后处理等全套能力。
> - `EffectContext`（`effects/types.ts`）：场景 → 效果，是前者的一个**只读子集**。

已抽出的两个效果：

| 效果 | 文件 | 从哪来 | 为什么它是效果而不是场景的一部分 |
| :--- | :--- | :--- | :--- |
| 夜景舞台 | `atmosphere/nocturnalStage.ts` | `peony-glow` 里 60 行手搭图层 | 光池/空气光/尘埃/调色与牡丹无关，任何夜景都能用 |
| 花期开合 | `motion/bloomCycle.ts` | `peony-glow` 里的绽放包络与光浪 | 任何有开合概念的花、任何多幕时间轴都能用 |

### 5.3 场景层（`scenes/`）

10 个作品目录整体从 `src/effects/` 迁到 `src/scenes/`。
`peony-glow/index.ts` 现在只做编排：

```ts
// 物体
const peony = createPeonySubject({ palette, openness, scale, isSoftwareGl, maxAnisotropy, lighting });
const dew = createPetalDewSystem({ petalRecords: peony.petalRecords, isSoftwareGl });

// 效果
const stage = createNocturnalStage({ poolColor: '#4a5a8a', veilColor: '#9db4ff', /* ... */ });
stage.attach({ scene, camera, renderer, isSoftwareGl, keyDirection, post: context });

const bloom = createBloomCycle({ budScale: 0.42, openRange: [0, 0.28], /* ... */ });

// 每帧
bloom.update({ elapsed, delta, progress, reducedMotion });
peony.setOpenness(bloom.output.openness, stagger);
peony.update(elapsed, delta, sway, bloom.output.glowIntensity, bloom.output.surgeWave);
stage.setParam('dustLevel', bloom.output.glowIntensity);
stage.update({ elapsed, delta, progress, reducedMotion });
```

一行几何构造都没有。

### 5.4 契约与文件重命名

`scenes/` 里写着 `implements EffectModule` 是新的混淆源，因此统一到“场景”：

| 旧 | 新 |
| :--- | :--- |
| `types/effect.ts` | `types/scene.ts` |
| `EffectModule` / `EffectContext` / `EffectParamValue` / `EffectTimelineSpec` | `SceneModule` / `SceneContext` / `SceneParamValue` / `SceneTimelineSpec` |
| `EffectPalette` / `EffectDetail` / `EffectRegistryEntry` / `EffectCategory` | `ScenePalette` / `SceneDetail` / `SceneRegistryEntry` / `SceneCategory` |
| `registry/effectsRegistry.ts` | `registry/scenesRegistry.ts` |
| `registry/effectDetails.ts` | `registry/sceneDetails.ts` |
| `utils/effectPrompt.ts` | `utils/scenePrompt.ts` |
| `hooks/useEffectHost.ts` | `hooks/useSceneHost.ts` |
| `components/EffectDetailPage.tsx` 等 | `components/SceneDetailPage.tsx` 等 |

保留 `Effect*` 命名的只有**效果层自身**（`Effect` / `EffectContext` / `EffectFrameState` / `EffectPostSink`）
与 Three.js 自带的 `EffectComposer`。

> 路由地址仍是 `#/effect/<id>` 与 `#/effects/<id>`：URL 是产品对外接口，
> 改名会破坏已有链接，因此代码层改名、URL 保持稳定。

---

## 六、怎么新增内容

### 6.1 新增一个物体

```
src/subjects/flora/camellia/
├── index.ts          createCamelliaSubject(options)
├── morphology.ts     CAMELIA_MORPHOLOGY: FlowerMorphology
├── palette.ts        CamelliaPalette + DEFAULT_CAMELIA_PALETTE
└── materials/        petalMaterial / leafMaterial / stemMaterial
```

约束：

1. **形态只写数据**。层数、倾角、开合延迟全部进 `FlowerMorphology`，不要在 `index.ts` 里写循环摆花瓣。
2. **材质只关心自己的身份**。接受 `FlowerColorSet`，不接受某个场景的具体配色类型。
3. **复用 `shared/` 的部件**。露珠、花粉、灯向契约都不需要重写。
4. **物体不 import `scenes/` 或 `effects/`**。需要新能力就下沉到 `subjects/shared/`。

### 6.2 新增一个效果

```ts
// src/effects/atmosphere/morningHaze.ts
export function createMorningHaze(options: MorningHazeOptions): Effect { ... }
```

约束：

1. **必须能被第二个场景用不同参数复用**，否则不要单独成模块。
2. 只通过 `EffectContext` 读场景（只读），通过 `post` 写后处理。
3. 自己创建的资源自己 `dispose()`。
4. 不要在效果里引用任何具体物体类型。

### 6.3 新增一个场景（作品）

```ts
// src/scenes/moonlit-garden/index.ts
export class MoonlitGardenScene implements SceneModule {
  init(context: SceneContext) {
    const peonyA = createPeonySubject({ /* ... */ });
    const peonyB = createPeonySubject({ /* 不同配色与尺度 */ });
    const dew = createPetalDewSystem({ /* ... */ });
    const stage = createNocturnalStage({ /* 不同光池颜色 */ });
    // 场景的独特之处：多主体构图、各自的时间轴、镜头切换
  }
}
```

场景是**唯一**可以同时 import 物体与效果的地方。
多物体场景（如“月下花园”：三株牡丹 + 蝶群 + 雾）就是这一层未来的主要增长点。

### 6.4 运镜：场景声明的循环镜头

镜头语言归场景所有，但相机本身归引擎所有。场景通过 `SceneModule.getCameraMove?(): CameraMove`
声明一条**循环运镜**，`EngineHost` 在初始化时交给 `CameraController.setCameraMove()`；
`src/engine/cameraMove.ts` 是主体无关的纯函数采样器（周期三次 Hermite + 整数周期呼吸）。

```ts
// src/scenes/peony-glow/cameraMove.ts
export const PEONY_CAMERA_MOVE: CameraMove = {
  keys: [
    { at: 0.0, dolly: 1.14, orbit: -5, elevation: 4.5, zoom: 1.05, roll: 0, target: [0, 0, 0] },
    { at: 0.5, dolly: 0.875, orbit: 18, elevation: -4, zoom: 0.955, roll: -1.5, target: [0, 0.04, 0] },
    // ...
    { at: 1.0, dolly: 1.14, orbit: -5, elevation: 4.5, zoom: 1.05, roll: 0, target: [0, 0, 0] },
  ],
  breathe: { cycles: 4, dolly: 0.005, orbit: 0.45, elevation: 0.3, roll: 0.1 },
};
```

规则：

1. **只写相对偏移**（`dolly` 距离倍率、`orbit` 方位角、`elevation` 俯仰、`zoom` FOV 倍率、`roll` 荷兰角、
   `target` 注视点偏移），绝不写绝对机位——基准由 `CameraPreset` 解析，换预设不重写运镜。
2. **按时间轴进度采样**：拖动进度条即拖动镜头，暂停即定格；不要用 `fract(time * speed)`，
   否则循环与进度条不同步。
3. **起幅 = 落幅**，并让插值在首尾 C1 连续；`breathe.cycles` 必须取整数，否则循环处会跳。
4. 俯仰与距离由 `CameraController` 夹在极角与最小距离之内；荷兰角在 `controls.update()` 之后叠加。
5. 用户拖拽 / 滚轮立即接管（`manualCamera`），重选预设或重新开启「自动运镜」时平滑滑回；
   未声明 `getCameraMove()` 的场景沿用旧的轻微漂移，无需改动。

---

## 七、剩余迁移清单

| 优先级 | 场景 | 现有物体 | 建议去向 | 风险 |
| :--- | :--- | :--- | :--- | :--- |
| 高 | `garden-of-light` | `objects/GardenFlora.ts`（ConeGeometry 花 + 蝶群） | `subjects/flora/garden-flower/` + `subjects/fauna/butterfly-swarm/` | 低：视觉会**变好**而非等价 |
| 高 | `nocturnal-wings` | `objects/MechanicalButterfly.ts` | `subjects/fauna/mechanical-butterfly/` | 低：纯搬迁 |
| 中 | `plum-rain` | 梅枝 / 瓶 / 涟漪 | `subjects/flora/plum-branch/` + `subjects/props/vase/` + `rendering/surfaces/ripple/` | 中：三者耦合，需先拆接口 |
| 中 | `vesper-bloom` | 485 行内联花 + 手写花粉 | `subjects/flora/vesper-flower/` + 复用 `shared/pollenMotes` | 中高：基于旧几何构造器，迁移会改变观感 |
| — | ~~`crystal-lotus`~~ | 已整体替换为 `mud-and-skylight`（`subjects/flora/lotus/` + `effects/{inkWater,inkSky,waterMist,tyndallShafts,beamDust}`） | 已完成，见 docs/34 | — |
| 低 | `silk-wave` / `memory-tree` / `tiger-awakening` / `particle-fountain` | 无独立物体，都是程序化场 / 图像点云 | 不需要迁移 | — |

其余场景的共同效果也值得继续下沉，例如：

- `silk-wave` / `vesper-bloom` 的光带与辉光 → `effects/optics/` 下的通用光效
- `plum-rain` 的水面涟漪 → `effects/surface/rippleField`
- 多数场景都在手写的“粒子上升 + 闪烁” → `effects/particles/driftingMotes`

迁移一个场景的验收标准：

1. `scenes/<id>/` 下不再有 `objects/` 或 `materials/` 目录；
2. 该场景的 `index.ts` 不再出现 `new THREE.Mesh(` / `new THREE.BufferGeometry(`；
3. `npm run typecheck` 通过；
4. 六机位截图与迁移前对比，除刻意改进外无视觉回归。

---

## 八、一句话总结

**物体是演员，效果是灯光与镜头语言，场景是这一场戏。**
演员不该为某一场戏存在，灯光不该只服务一个演员，
而一场戏的价值恰恰来自“选谁上场、用什么光、按什么节奏”。

---

## 九、关联文档

- [`docs/architecture/01-architecture-design.md`](01-architecture-design.md) — 整体分层与运行时保障
- [`docs/architecture/03-extensibility-guide.md`](03-extensibility-guide.md) — 新增内容的六步流程
- [`docs/guides/09-procedural-flower-quality-standard.md`](../guides/09-procedural-flower-quality-standard.md) — 花卉质量闸门
- [`docs/scenes/peony-glow/10-atmosphere-design-for-peony-glow.md`](../scenes/peony-glow/10-atmosphere-design-for-peony-glow.md) — 氛围设计手记
