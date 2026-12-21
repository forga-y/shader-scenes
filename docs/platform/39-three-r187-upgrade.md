# Three.js r175 → r187 升级与 Gaussian-Splat-Lite 接入准备

> 日期：2026-12-21
> 起因：参考研究 [`docs/research/gaussian-splat-lite.md`](../research/gaussian-splat-lite.md)——`gaussian-splat-lite` 要求 `three >= 0.187.0`，且 r176–r187 的高级能力（新 PMREM、PBR 能量守恒、`MeshPhysicalMaterial` 新参数等）后续都要用到。
> 结论：升级完成；已完成场景画面无可见回归；`gaussian-splat-lite@1.11.1` 已安装并在经典 `WebGLRenderer` 路径下冒烟通过。

## 1. 变更清单

| 文件 | 变更 |
| :--- | :--- |
| `package.json` / `package-lock.json` | `three` `^0.175.0` → `^0.187.0`；`@types/three` `^0.175.0` → `^0.187.0`；新增运行时依赖 `gaussian-splat-lite@^1.11.1` |
| `src/engine/PostProcessingPipeline.ts` | 泛光强度换算：场景侧 `setBloom({ strength })` 仍按旧版（r175）语义，写入 `UnrealBloomPass` 时取 `strength²`；新增 `legacyBloomStrength` 字段与 `toR187BloomStrength()` 静态方法及注释 |
| `vite.config.ts` | `optimizeDeps.entries: ['index.html']`（不扫描 `research/` 里的参考仓库 HTML）；`optimizeDeps.include` 显式列出全部运行时依赖（含 `three/tsl`、`three/webgpu`、`three/addons/postprocessing/Pass.js`、`gaussian-splat-lite`），启动时一次预构建完成；`server.watch.ignored` 增加 `**/research/**` |
| `.gitignore` | 忽略 `research/`（参考仓库是嵌套 git 仓库，不入库） |
| `docs/research/gaussian-splat-lite.md` | §0、§9、§11 同步为“已升级、已安装、已冒烟”的状态 |

未改任何场景、主体、效果源码；未改 `subjects/` / `effects/` / `scenes/`。

## 2. 升级中发现的画面回归：UnrealBloomPass 合成公式变化

升级后首轮截图对比（同一进度、同一视口 1440×1080）显示部分场景整体发白、光晕明显变宽变亮：`silk-wave`、`garden-of-light`、`vesper-bloom` 最重，`particle-fountain` 星海周围蓝雾变浓，其余场景轻微。

**原因**：three r187 重写了 `UnrealBloomPass` 的最终合成（[r187 release notes](https://github.com/mrdoob/three.js/releases/tag/r187) 中 `UnrealBloomPass` 相关改动，含 blur kernel 改为 3σ 长尾 + 双线性合并采样）：

- **r175**：composite 输出 `rgb = s·Σ(f_i·T_i)`、`alpha = s·Σf_i`（`Σf_i = 3.0`，与 radius 无关）；`blendMaterial` 为 `AdditiveBlending`、非预乘（`SRC_ALPHA, ONE`），最终叠加量 ≈ `3·s²·Σ(f_i·T_i)`。
- **r187**：composite 改为 `rgb = 3·s·Σ(f_i·T_i)`、`alpha = max(rgb)`；`blendMaterial` 加 `premultipliedAlpha: true`（`ONE, ONE`），叠加量 = `3·s·Σ(f_i·T_i)`。

即新版的泛光增益是旧版的 `1/s` 倍：只有 `strength = 1` 时与旧版一致，低强度时明显更亮（`s=0.5` 时约 2 倍，`s=0.68` 时约 1.47 倍）。各场景的泛光参数都是按旧版观感调过的，因此属于回归。

**修复**：`PostProcessingPipeline.toR187BloomStrength(legacy) = legacy²`，场景侧接口与参数完全不变。

**探针校准**（`D:/tmp/bloom-probe`：黑底 800×600、中心 HDR 白点 + 120 个亮点、`EffectComposer + UnrealBloomPass + OutputPass`、ACES 1.08，r175 与 r187 各自独立构建对照；数值为亮度剖面 `dx=0/20/40/60/100/150/220/300/380 px` 的 R 通道）：

| 场景参数（旧语义） | 版本 / 实际传入 | 均值 | 能量 | 剖面 |
| :--- | :--- | ---: | ---: | :--- |
| s=0.68 r=0.65 t=0.75 | r175 / 0.68 | 30.50 | 14.80M | 255,250,208,163,92,59,24,10,3 |
| 同上 | r187 / 0.68（未换算） | 39.99 | 19.38M | 255,252,225,191,120,79,45,16,7 |
| 同上 | r187 / **0.4624**（0.68²） | 29.75 | 14.43M | 255,249,210,166,93,58,32,9,4 |
| s=0.5 r=0.5 t=0.86 | r175 / 0.5 | 16.57 | 8.05M | 255,245,172,115,52,31,9,3,0 |
| 同上 | r187 / 0.5（未换算） | 28.94 | 14.05M | 255,251,214,169,93,57,31,8,3 |
| 同上 | r187 / **0.25**（0.5²） | 16.40 | 7.97M | 254,244,177,118,54,31,15,3,1 |
| s=0.78 r=0.6 t=0.58 | r175 / 0.78 | 37.98 | 18.51M | 255,252,220,182,112,75,33,15,4 |
| 同上 | r187 / **0.6084**（0.78²） | 37.16 | 18.11M | 255,251,222,184,113,74,42,14,6 |

换算后均值/能量误差 < 3%；残余差异只是新模糊核的长尾略宽（220 px 处 30–32 vs 24，/255 量级），视觉不可辨。调 radius（如 −0.05）不能消除长尾且会整体变暗，故 radius 保持原值。

**r176–r187 其他迁移项排查**（对照 [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)）：

- `MeshPhysicalMaterial.iridescenceThicknessRange` 在 r187 已弃用，改名 `iridescenceThicknessMinimum` / `iridescenceThicknessMaximum`。`src/scenes/silk-wave/index.ts` 仍用旧名：类型检查通过、渲染正常，但属于待清理项（该场景尚未优化，不在本次回归范围）。
- r181：PBR 间接高光算法改进、粗糙材质能量守恒（略亮）、PMREM 改进；r183：`RoomEnvironment` 场景位置更新；r187：PMREM 改为 cube render target。三者共同导致环境光照明下的 PBR 材质有轻微差异（已完成场景 mean ≤ 1.5 / big% ≤ 0.33%，肉眼不可辨）。
- `PCFSoftShadowMap` 弃用、`Clock` 弃用、`WebGLRenderer.setViewport/setScissor` 在绑定 render target 时不再乘 pixelRatio 等：本项目未使用或不受影响。
- 9 处 `onBeforeCompile` 注入的 shader chunk（`common` / `begin_vertex` / `color_fragment` / `roughnessmap_fragment` / `emissivemap_fragment`）在 r187 中仍存在且语义未变，全部正常编译（无 console 报错）。

## 3. Vite 配置：参考仓库与预构建

- 根目录新增 `research/` 后，Vite 的依赖扫描会把 `research/Gaussian-Splat-Lite/**/index.html` 当作入口，因其中 import 未安装的 `gaussian-splat-lite` 而报错；已用 `optimizeDeps.entries: ['index.html']` 限定入口，并在 `server.watch.ignored` 里排除 `research/`。
- 升级 three 后开发期曾出现“运行中懒发现新依赖 → 二次预构建 → 清理临时目录”的过程；当前环境的文件删除保护会拦截大批量删除导致 dev server 退出。已将全部运行时依赖（含 `three/addons/*`、`three/tsl`、`three/webgpu`、`gaussian-splat-lite`）写入 `optimizeDeps.include`，启动时一次预构建完成，不再触发运行中二次优化。**以后新增运行时依赖（尤其 `three/addons/*` 或引用新库的场景）时，记得同步把模块名加进这个列表。**

## 4. 已完成场景回归（同一进度、1440×1080，暂停后截图）

对比脚本：`D:/tmp/all-scenes-shot.mjs`（12 场景批量截图）+ `D:/tmp/img-diff.mjs`（逐像素平均差 `mean`、最大差 `max`、差值 > 6/255 的像素占比 `changed%`、> 24/255 的 `big%`）。升级前基线 `D:/tmp/three-before`，修复后 `D:/tmp/three-after2`。

按“已完成且经过优化的场景”回归（memory-tree、tiger-awakening、peony-glow、mud-and-skylight、plum-rain、particle-fountain、butterfly-starmap、fire-silver-bloom）：

| 场景 | 进度 | 升级后首轮（未换算泛光）mean / big% | 修复后 mean / max / changed% / big% |
| :--- | :--- | :--- | :--- |
| butterfly-starmap | 0.31 | 0.078 / 0.02 | 0.063 / 49 / 0.32 / 0.02 |
| butterfly-starmap | 0.5625 | 0.045 / 0.02 | 0.045 / 67.7 / 0.27 / 0.02 |
| fire-silver-bloom | 0.31 | 0.247 / 0.15 | 0.243 / 60 / 1.37 / 0.15 |
| fire-silver-bloom | 0.5625 | 0.672 / 0.33 | 0.672 / 70.7 / 4.12 / 0.33 |
| memory-tree | 0.31 | 1.049 / 0 | 0.971 / 20.3 / 1.50 / 0 |
| memory-tree | 0.5625 | 1.160 / 0.02 | 0.979 / 37.3 / 1.88 / 0.03 |
| mud-and-skylight | 0.31 | 0.008 / 0 | 0.008 / 39 / 0 / 0 |
| mud-and-skylight | 0.5625 | 0.010 / 0 | 0.010 / 18 / 0.01 / 0 |
| particle-fountain | 0.31 | 0.085 / 0 | 0.036 / 12.3 / 0.01 / 0 |
| particle-fountain | 0.5625 | **8.020 / 10.72** | **0.900 / 16 / 0.76 / 0** |
| peony-glow | 0.31 | 1.347 / 0.09 | 1.134 / 192 / 1.57 / 0.07 |
| peony-glow | 0.5625 | 1.862 / 0.32 | 1.511 / 210 / 3.38 / 0.19 |
| plum-rain | 0.31 | 0.003 / 0 | 0.003 / 6 / 0 / 0 |
| plum-rain | 0.5625 | 0.002 / 0 | 0.002 / 5 / 0 / 0 |
| tiger-awakening | 0.31 | 0.726 / 0 | 0.504 / 18 / 0.14 / 0 |
| tiger-awakening | 0.5625 | 0.945 / 0 | 0.632 / 15.7 / 0.13 / 0 |

- 修复后所有已完成场景 mean ≤ 1.5、big% ≤ 0.33%；`mud-and-skylight`、`plum-rain` 像素级一致；`particle-fountain` 的蓝色雾晕完全回到升级前水平。
- 残余微小差异（`peony-glow`、`memory-tree`、`fire-silver-bloom` 的个别亮像素）来自 r181/r183/r187 的 PBR 与 PMREM 改进、`RoomEnvironment` 位置更新以及粒子实时呼吸/星点抖动，逐张目视对比无差异。
- `garden-of-light`、`nocturnal-wings`、`silk-wave`、`vesper-bloom` 四个尚未优化完成的场景不参与本次回归；泛光换算对所有场景统一生效，它们也回到升级前的观感。
- 依赖安装完成并重启 dev server（清空 `node_modules/.vite`）后复测 `fire-silver-bloom` / `memory-tree` / `particle-fountain` 0.5625：与修复后帧的 mean 分别为 0 / 0.003 / 0.016，确认预构建配置与依赖安装未改变渲染结果。

## 5. Gaussian-Splat-Lite 冒烟验证

用临时页面（项目根 `__gsl-smoke.html` + `__gsl-smoke.js`，验证后已删除）在真实 dev server 中跑通经典 `WebGLRenderer` 路径：

- `new THREE.WebGLRenderer({ antialias: false })` + `GaussianSplatRenderer({ renderer })` + `new SplatMesh({ url: '/research/Gaussian-Splat-Lite/examples/JunkShop-SH3.sog' })`。
- 结果：`status: "rendered"`，`numSplats: 1,000,000`，`backend: "webgl"`，`synchronousSort: false`（CPU Worker 排序 + 索引纹理路径），`frames: 20`；截图可见完整的杂货店柜台场景（非黑屏/非花屏）。
- 唯一 console 报错是 favicon 404；其余为 ANGLE 的 HLSL 无害 warning。无 `pageerror`。
- 提示：库的 `dist` 静态 import `three/tsl` 与 `three/webgpu`，首个真正引用它的场景 chunk 会带上这些代码；模型素材放 `public/assets/`，不要放 `research/`（参考仓库不入库）。

## 6. 验证命令与结果

```sh
npm run typecheck   # 通过
npm run build       # 通过（vite 6.4.6，three 0.187.0）
```

- 批量截图：`SCENES="..." node D:/tmp/all-scenes-shot.mjs <outdir> 0.31 0.5625`
- 像素对比：`node D:/tmp/img-diff.mjs <dirA> <dirB> 6`
- 泛光探针：`D:/tmp/bloom-probe/run2.mjs`（r175/r187 本地 three 构建 + 官方 `UnrealBloomPass`，端口 8124）
- 冒烟：`D:/tmp/gsl-smoke.mjs`（已随临时页面一并清理，结论保留在本文件）

## 7. 后续复用建议与遗留

- **第一个 3DGS 场景**：在场景 `init()` 中创建 `GaussianSplatRenderer` 单例并 `scene.add`，`SplatMesh` 加载 `.spz` / `.sog`；`await splat.initialized` 后用 `getBoundingBox()` 定机位；`dispose()` 中调用 `splatRenderer.dispose()`。渲染器单例属于场景层，不放进 `subjects/`（分层约束：`subjects/` 不得依赖 effects/scenes）。
- **可复用的库能力**（按优先级）：`SplatMesh` + `GaussianSplatRenderer`（基础显示、运镜）；`SplatEdit` / `SplatEditBlind`（SDF 或字段选区的改色/淡出/隐藏，适合做“扫描物随叙事点亮/褪色”）；`postDecode`（加载期位移/缩放/改色 DSL）；`SplatCapture`（离屏出图/环境贴图）；大场景再上 `RadStreamScheduler` / `SogStreamScheduler`。
- **待清理**：`silk-wave` 的 `iridescenceThicknessRange` 换为 `iridescenceThicknessMinimum` / `iridescenceThicknessMaximum`（等该场景正式优化时一起改）。
- **未验证**：`WebGPURenderer` 路径（本项目仍用经典 `WebGLRenderer`）；`NeuralDenoiseNode` / 随机透明模式；流式调度器。需要时再单独验证。
- 新增依赖或 `three/addons/*` 引用时，同步更新 `vite.config.ts` 的 `optimizeDeps.include`。
