# Gaussian-Splat-Lite 研究笔记

> 参考仓库：<https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite>
> 在线示例：<https://gaussian-splat-lite.vercel.app/examples/#basic-viewer> · 文档：<https://gaussian-splat-lite.vercel.app/docs/> · 转换器：<https://gaussian-splat-lite.vercel.app/converter/>
> 示例清单与地址索引：见 [`README.md`](README.md)（参考研究清单）
> 本地位置：`research/Gaussian-Splat-Lite`（`git clone --depth 1`，`is-shallow-repository = true`）
> 版本 / 提交：`v1.11.1`（npm `gaussian-splat-lite`）/ `36731fd`（2026-11-28，`chore(release): 1.11.1`）
> 许可：Apache-2.0（`LICENSE`、`NOTICE`、`THIRD_PARTY_LICENSES.md`；含 Spark / SuperSplat 的 MIT 衍生部分）
> 研究日期：2026-12-21（同日完成 three 0.187.0 升级与依赖安装，见 `docs/platform/39-three-r187-upgrade.md`）

## 0. 一句话结论

Gaussian-Splat-Lite 是一个**只做「加载 → 解码 → 排序 → 光栅化」的 Three.js 3D Gaussian Splatting（3DGS）渲染库**：不训练、不生成，只负责把已训练好的 PLY / SPZ / SOG / RAD 高斯点云以 WebGPU 或 WebGL2 画出来，并附带 LOD 构建工具（`gsl-build-rad` / `gsl-build-sog`）、浏览器内转换器和三个大场景流式调度器。

对 Shader Scenes 的直接价值分两层：

1. **已具备直接接入条件（2026-12-21 更新）**：本库 peer 依赖 `three >= 0.187.0`，并在 `SplatAccumulator` 构造函数里硬抛错 `Gaussian Splat Lite requires Three.js r187 or above`。本项目已把 `three` 从 0.175.0 升到 **0.187.0**（`@types/three` 同步），并安装 `gaussian-splat-lite@1.11.1`；用经典 `WebGLRenderer` 路径实测加载 100 万 splat 的 SOG 并出图正常（`backend: "webgl"`）。升级细节、泛光兼容换算与已完成场景的回归数据见 [`docs/platform/39-three-r187-upgrade.md`](../platform/39-three-r187-upgrade.md)。
2. **技术上值得借的东西很多**：协方差投影与支持半径截断、半精度/10-bit 四元数打包、GPU 基数排序与 CPU/WASM 排序的取舍、随机透明 + 时域神经降噪、LOD 合并与 SH 码本、`postDecode` 的「记录一次、编译执行」DSL、投影阶段的 SDF 编辑。这些思路即使不引依赖，也能用在 Shader Scenes 自己的场主体/粒子效果上。

## 1. 仓库规模与构成

`--depth 1` 浅克隆，工作区约 84 MB（`.git` 约 41 MB）。按顶层目录统计（不含 `.git`）：

| 目录 | 文件数 | 行数 | 作用 |
| :--- | ---: | ---: | :--- |
| `src/` | 270 | 30,875 | 库主体：渲染、数据、加载、流式、场景对象、后期插件（`.js` 实现 + 同名 `.d.ts` 声明） |
| `rust/` | 36 | 12,581 | 三个 Rust crate：`gaussian-splat-lib`（解码器）、`gaussian-splat-rs`（wasm-bindgen 桥）、`gaussian-splat-cluster`（SH 码本最近邻） |
| `bin/` | 64 | 11,077 | Node CLI：`gsl-build-rad`、`gsl-build-sog` 及 `bin/rad/*`、`bin/sog/*` LOD 构建 |
| `examples/` | 69 | 70,952 | 在线示例站：基础查看器、Blind Data 演示、浏览器转换器 |
| `converter/` | 21 | 1,133 | 浏览器内批量转换器（PLY/SPZ → RAD/SOG） |
| `docs/` | 16 | 2,065 | 官方 API 文档（15 篇） |
| `c/` | 6 | 265 | libwebp 1.6.0 的 Emscripten 编解码模块构建 |
| `scripts/`、`test/` | 14 | 759 | 声明检查、类型打包、蓝噪声生成；7 个 Node 测试文件（256 行） |

工程约束：`package.json` 要求 **Node.js >= 22.12**；Rust 1.87 / edition 2021（仅从源码构建 WASM 时需要，npm 用户拿到的是预编译产物）。代码风格用 Biome，类型声明手写在 `.d.ts` 并随源码维护（`npm run check` = `check-js.js` + `tsc --noEmit` + `check-declarations.js`）。

## 2. 能力边界：它是什么 / 不是什么

| 能做 | 不能做 |
| :--- | :--- |
| 加载 PLY、SPZ、SOG（v1/v2/v3）、RAD；LCC2 通过索引加载 SOG/SPZ/PLY 分片 | 不包含训练管线：没有从多视角图片训练 3DGS 的代码 |
| 同一套 Three.js 场景 API 下走 WebGPU 原生、`WebGPURenderer` 的 WebGL2 回退、经典 `WebGLRenderer` 三种后端 | 不生成/不程序化建模（与 Shader Scenes 的程序化主体不是同一类工具） |
| 排序 alpha 混合（默认）与随机透明（`stochastic`）+ 神经降噪 | 不做骨骼/蒙皮动画；只有对象变换、`onFrame` 回调与加载期 `postDecode` 变换 |
| 大场景流式 LOD：`RadStreamScheduler` / `SogStreamScheduler` / `Lcc2StreamScheduler` | 不做碰撞/物理；LCC2 只导入高斯点与可选环境，不导入碰撞网格、BVH、虚拟 LOD、渲染提示 |
| 浏览器/CLI 把 PLY、SPZ 转成带 LOD 的 RAD 或 SOG v3 | 不编辑/导出回 PLY；`SplatEdit` 只是渲染期 SDF 改色/淡出/隐藏，不移动不删除 |
| 离屏渲染（`SplatCapture`：目标、读回像素、立方体贴图、环境贴图）、拾取（WASM 椭球求交） | 不提供拖拽/相机控制；示例里的 `CameraController` 在 `examples/shared/` |

## 3. 模块地图（`src/`）

| 路径 | 职责 | 关键点 |
| :--- | :--- | :--- |
| `src/index.js` | 包出口 | `GaussianSplatRenderer`、`SplatMesh`、`SplatLoader`、`Splats`、三个 StreamScheduler、`SplatCapture`、`SplatEdit*`、`postDecode`、`NeuralDenoise*` |
| `src/rendering/GaussianSplatRenderer.js`（918 行） | 渲染器本体，继承 `THREE.Mesh`，场景里加一个即可画所有 `SplatMesh` | 收集累加器、驱动排序、准备 uniform、按后端分派；`frustumCulled = false`，逐 splat 在着色器里裁剪 |
| `src/rendering/SplatAccumulator.js`（448 行） | 把场景里可见 `SplatMesh` 的数据聚成 GPU 纹理（两个 `RGBA32UI` 数组纹理 + SH/Blind 辅助纹理） | 构造时检查 three 版本 `>= 187` |
| `src/rendering/SplatGeometry.js` | 实例化几何：`SPLATS_PER_INSTANCE = 128`，`position.z` 即 splat 序号 | 排序模式用 quad（2 三角），随机模式用等边三角形包住同一椭圆（1 三角，面积约多 30%） |
| `src/rendering/webgl/` | 经典 `WebGLRenderer` 后端：GLSL3 着色器（`shaders/splatVertex.glsl`、`splatFragment.glsl`、`splatGenerate.glsl`）+ `OrderingTexture` | CPU 排序结果以 `RGBA32UI` 整数纹理上传（宽 4096，每行 16,384 个索引） |
| `src/rendering/tsl/` | `WebGPURenderer` 共用的 TSL 节点材质：`SplatMaterial`、`ProjectionProgram`（投影）、`GenerateProgram`（逐 splat 预处理 + SDF 编辑）、`SplatBackend` | 同一份逻辑同时服务原生 WebGPU 与 WebGL2 回退 |
| `src/rendering/webgpu/` | 原生 WebGPU 后端：`ProjectedSplats`（固定 compute 投影图 + 可见性压缩 + 间接绘制）、`RadixSort`、`ProjectionKernel`、`ProjectionCache` | 排序在 GPU 上每帧做，绘制用 `IndirectStorageBufferAttribute` |
| `src/rendering/webgl-fallback/` | `WebGPURenderer(forceWebGL)` 后端：TSL 材质 + CPU 排序索引纹理 | 与经典 WebGL 共用 `OrderingTexture` 思路 |
| `src/data/` | `Splats`（数据容器）、`IndexedSplats`、`RadPagedSplats`、`SogRegionSplats`、`textureLayout`、`splatCodec`、`shPalette*`、`blind*`、`raycast` | 2048×2048×N 层纹理布局；SH 调色板；Blind 字段 |
| `src/loaders/` | `SplatLoader`、`loadSplatData`、`workerDecode`（解码放 Worker）、`postDecode/*`（DSL 编译）、`rad/*`、`sog/*`、`stream/*` | 格式识别、下载/解码/优化三阶段进度 |
| `src/loaders/stream/` | 三个调度器的公共底座：`ChunkStreamScheduler`、`LodTreeScheduler`、`StreamWorkerPool`、`StreamCameras` 及 `rad-stream/`、`sog-stream/`、`lcc2-stream/` | 预算选择、分块加载、淡入淡出、冷却回收、内存上限 |
| `src/scene/` | `SplatMesh`（`THREE.Object3D`）、`SplatEdit`、`SplatEditBlind*` | 拾取、`recolor`/`opacity`、SDF 与 Blind 编辑组 |
| `src/capture/` | `SplatCapture` 及 WebGL/WebGPU 两套实现 | 离屏捕获不打断屏幕渲染 |
| `src/addons/` | 神经降噪：`NeuralDenoiseNode`（WebGPURenderer，含 WebGL2 回退）、`NeuralDenoisePass`（WebGLRenderer + EffectComposer）、`NeuralDenoiseXR`、权重与 GLSL/TSL 推理实现、`stochasticCoverage` | 权重内置，无额外下载；`quality` / `performance` 两档 |
| `src/runtime/` | `SplatWorker`（内联打包 Worker + RPC）、`WorkerRpc`、`wasm` 加载 | Worker 池按 WASM 峰值内存决定空闲超时（64 MiB→3 分钟，256 MiB→3 秒） |
| `src/utils/` | 半精度转换、变换分解、Three 版本读取 | `fromHalf`/`toHalf` 对外导出 |

## 4. 核心渲染管线

### 4.1 数据表示：每个 splat 两条 `RGBA32UI` 记录

splat 存进 `DataArrayTexture`：宽固定 2048（`SPLAT_TEX_WIDTH_BITS = 11`），高度按数据量紧凑取整（上限 2048），层数按需（默认最多 256 层，够 WebGL2 最低保证）；一个 splat 占两个 `uvec4`（见 `src/rendering/webgl/shaders/splatDefines.glsl`）：

- 记录 1：`center.xyz` 为 float32 原值；`w` 用 `packHalf2x16(alpha, shapeAmount)` 同时存不透明度与「宽核形状量」。
- 记录 2：`rg`、`b + ln(scales.x)`、`ln(scales.yz)` 用半精度；`w` 是 **smallest-three 四元数**：取绝对值最大的分量省去，剩下三个各 10 bit 量化（`encodeQuatSmallestThree32` / `decodeQuatSmallestThree32`），1 个 uint32 存下旋转。
- SH 高阶系数不放在这两条记录里：单独走 SH 调色板纹理（`shPalette*`），系数按 8-bit 尾数 + 5-bit 指数打包（`decodeSplatShRgb`）。

> 与 Shader Scenes 的联系：Shader Scenes 的加法点云是 `BufferGeometry` 顶点属性直传；如果未来粒子数上到百万级，这种「数据全放纹理、实例化几何只画 128×4 个角点」的布局比逐顶点属性更省带宽。

### 4.2 投影与光栅化（`splatVertex.glsl` / `ProjectionProgram.js`）

1. 按 `ordering` 纹理取出排序后的 `splatIndex`，`texelFetch` 读两条记录，`alpha == 0 || alpha < minAlpha` 直接丢弃。
2. 视图空间中心 `viewCenter = R·center·scale + t`，透视相机下 `z >= 0` 丢弃；裁剪 near/far；`clipXY`（默认 1.25）做比视锥略宽的 XY 裁剪。
3. 由 `exp(lnScales)` 与四元数构造 `RS` 矩阵；投影雅可比 `j0`、`j1`（透视：`J1 = focal/z`，`J2 = -J1·xy/z`），只算需要的 2D 协方差元素 `a = |RSᵀj0|²`、`b = <RSᵀj0, RSᵀj1>`、`d = |RSᵀj1|²`。
4. 抗锯齿与预模糊：`a,d += preBlurAmount`（默认 0.3），再 `a,d += blurAmount`（默认 0，等价于与 0.5 像素高斯卷积），`alpha *= sqrt(detOrig / det)` 做能量补偿。
5. **支持半径截断**：`r² = 2·ln(alpha / minAlpha)`，上限 `maxStdDev`（默认 `sqrt(8)`）；小于 `minPixelRadius`（默认 1 px）的 splat 直接不画——这是纯性能优化，因为截断处 alpha 已低于 `minAlpha`。
6. 特征分解得到椭圆长短轴方向与长度（`eigen2 = det / eigen1` 避免相近特征值相减的精度损失），四角点在 NDC 里偏移成朝向椭圆，UV 乘 `supportRadius`。
7. 片段着色器：`alpha = (alpha + fade)·exp(-0.5·z²) - fade`，`z² > supportRadius²` 或 `alpha < minAlpha` 丢弃；颜色只在这之后才解包（`unpackHalf2x16`）。
8. 宽核（`kernelPower != 0`，对应 `opacity_linear` / SOG v3 线性不透明度 > 1 的 splat）：核改为 `1 - (1 - exp(-0.5z²))^power`，边缘淡出量塞进 `supportRadiusSquared` 的低 16 位半精度里传递（`wideEdgeFade`）。
9. 输出：`encodeLinear` 时在光栅化前做 sRGB→线性；`PREMULTIPLIED_ALPHA` 时输出 `rgb*a, a`。

质量参数（`GaussianSplatRenderer` 构造项，均可在运行时改）：`maxStdDev`、`minPixelRadius`、`minAlpha`（默认 `0.5/255`）、`preBlurAmount`、`blurAmount`、`clipXY`、`focalAdjustment`（默认 2，等价缩放投影焦距，越大通常越锐）、`sortRadial`、`fastSort`、`transparent`、`encodeLinear`、`depthTest`、`depthWrite`、`premultipliedAlpha`。

### 4.3 排序：三种实现，一套契约

| 后端 | 排序位置 | 做法 | 帧节奏 |
| :--- | :--- | :--- | :--- |
| 原生 WebGPU | GPU compute，每帧 | `WebGPURadixSort`：8 bit/趟、workgroup 256、每线程 8 元素、3 级前缀和；`full` 4 趟（32 bit）、`fast` 3 趟（24 bit）、`front` 2 趟（16 bit，随机模式由近到远） | 绘制前同步完成 |
| `WebGPURenderer` 的 WebGL2 回退 | CPU Worker（WASM） | `SplatWorker.call('sortCenters32' | 'sort16CentersFront', …)` → 索引写入 `OrderingTexture` | 后台排序，新顺序就绪前沿用旧顺序 |
| 经典 `WebGLRenderer` | CPU Worker（WASM） | 同上；`minSortIntervalMs` 节流；`sortCenterCache` 避免重复上传排序中心 | 同上，排序期间可继续画上一帧顺序 |

- 排序方向：排序 alpha 混合用 `full` / `fast` 键做**由远到近**（back-to-front）；随机模式用 16-bit 键做**由近到远**（front-to-back）。`sortRadial: true` 改为按到相机距离排序，旋转时更稳。
- `fastSort: true`（默认）用 24-bit 键，对随机模式无效。
- 索引 0xFFFFFFFF 保留为「空 splat」，首趟把无效记录压掉，保证输出顺序确定。

### 4.4 逐帧流程（经典 WebGL 路径）

`GaussianSplatRenderer.onBeforeRender` → `prepareDraw`：

1. 读取当前渲染目标/视口尺寸与 `viewportOrigin`（WebXR 每眼各自视口）。
2. `autoUpdate && 新帧` 时触发 `updateInternal`：遍历场景里可见的 `SplatMesh`、收集上传与 SDF 编辑，生成/复用累加器（数据纹理）。
3. 若 `preUpdate`（默认，WebGL 下且非 XR）则**嵌套生成**：在本次绘制前把累加器写进纹理，使改动同帧可见；否则用 `setTimeout(0)` 推迟到下一轮。
4. 上传相机相关 uniform（`renderToView*`、`near/far`、`minAlpha` 派生的 `edgeFade`、质量参数等），`configureSplatOutput` 决定 `encodeLinear`（跟随后处理目标色彩空间，默认 sRGB 输出下会转线性再混合）。
5. 经典 WebGL 绑定两条 splat 纹理 + 排序纹理后直接绘制；原生 WebGPU 走 `projection.render(...)`（compute 投影 + 压缩 + 基数排序 + 间接绘制）。
6. 按需渲染：`onDirty` 回调 + `autoUpdate = false` + 手动 `await splatRenderer.update({ scene, camera })`；`shrinkResources()` 释放不再需要的累加器。

### 4.5 随机透明与神经降噪（可选）

- `splatRenderer.stochastic = true`：不混合、开深度测试与深度写入；每个 splat 用稳定种子（`stochasticSeeds` 纹理）在 32×32 蓝噪声（`src/rendering/blueNoise32.bin`，由 `scripts/generate-blue-noise.js` 生成）里按 32 个相位采样，`randomValue < alpha` 才保留片元；WebGL 下支持 4 分层样本写 `gl_SampleMask`。
- 噪点用内置权重的时域神经降噪器平滑（论文：Hu et al., *Ultra-fast Neural Inference for Stochastic Gaussian Splatting Denoising*, arXiv:2609.25604）：`NeuralDenoiseNode(scene, camera, mode)` 配 `RenderPipeline`（WebGPU 与 WebGL2 回退），或 `NeuralDenoisePass(scene, camera, mode)` 配 `EffectComposer`（经典 WebGL）。
- 细节：32 个相位后静止视角的均值不再变干净，节点因此把场景画进带 3 像素边距的目标，每 32 帧换一次 9 个内部偏移之一，让噪声场「换一块」继续收敛；切镜/换场景后调用 `reset()`；`stabilize` 属性控制与上一帧的融合；`autoAdvanceStochasticSample = false` 可手动控制 `stochasticSample`。
- 切换模式不会立刻生效，用只读的 `stochasticActive` 判断当前实际模式。

### 4.6 渲染期编辑：`SplatEdit`（SDF）与 `SplatEditBlind`

- `SplatEdit` + `SplatEditSdf`：在逐 splat 预处理阶段（`GenerateProgram` / `splatGenerate.glsl`）对每个 splat 求 SDF 距离，按 `softEdge` 平滑地改 RGBA（混合模式 `MULTIPLY_RGBA`、`SET_RGBA` 等）或透明度。形状：`all`、`plane`、`sphere`、`box`、`ellipsoid`、`cylinder`、`capsule`、`infinite_cone`。可挂在单个 `SplatMesh` 上（`edits`）或场景级。
- `SplatEditBlind` + `SplatEditBlindField`：按 SOG v3 的 Blind 自定义字段（如 `confidence`、物体 ID）选区间改色/淡出/隐藏，支持反转与 `softEdge`。
- 二者都**不改数据**，随时可改可删；捕获（`SplatCapture`）同样生效。

## 5. 数据格式与加载

| 格式 | 文件 | SH 上限 | 备注 |
| :--- | :--- | :--- | :--- |
| PLY | `.ply`（含压缩 PLY） | SH4 | 不透明度读 `opacity` 或 `opacity_linear`（可 >1，优先）；其他额外属性忽略 |
| SPZ | `.spz` | SH4 | 自动朝向按 Y-up |
| SOG | `.sog` 或 `meta.json` + `.webp` 图块 | v3：SH4；v1/v2：SH3 | v3 带 Blind 字段；`extras` 应用自定义 JSON；流式版用 `lod-meta.json` + `chunks/`；自动朝向按 Y-down |
| RAD | `.rad`（`RAD0` 魔数 + JSON 头）或 `.rad` + `.radc` 分页 | SH3 | 单文件支持 HTTP Range 流式；`--rad-chunked` 写出独立页文件 |
| LCC2 | `.lcc2` 索引 + 同目录 SOG/SPZ/PLY 伴生文件 | SH4 | 格式来自 XGRIDS（LCC2 白皮书）；不自动应用索引里的 `offset/shift/scale`，也不导入碰撞/BVH/渲染提示 |

**加载流程**：`SplatLoader` / `Splats` / `SplatMesh` 都走同一套：下载（`download`）→ 解码与可选 `postDecode`（`postDecode`）→ 渲染前整理（`optimize`）；进度事件 `SplatProgressEvent` 额外带 `stage`，每阶段从 0 重新计。解码在 Worker 里用 WASM 完成（`src/runtime/` + `src/loaders/workerDecode.js`），支持 `AbortSignal` 取消；本地分片文件用 `resolveFile` 回调提供。注意：**加载时 splat 会被重排**，索引与文件顺序不一定一致；流式数据的索引还会随可见细节变化。

**`postDecode` DSL**（`src/loaders/postDecode/`：`builder/compiler/optimizer/registers/runtime`）：用户写一个回调，但回调只在定义时执行一次，记录成寄存器指令程序，再对每个 splat 编译执行（移动、缩放、旋转、改不透明度、读外部数据）。这是「一次描述、逐元素编译」的轻量数据流编译器，值得借鉴到 Shader Scenes 的轮廓/场采样批处理上。

## 6. 大场景流式与 LOD

### 6.1 构建端

- **RAD**（`gsl-build-rad`，`bin/rad/*`）：PLY/SPZ 输入；`--lod-base`（默认 1.75，范围 1.1–16）控制层级间距；LOD 是一棵二叉合并树（N 个叶子 → 2N−1 个节点，`buildLod` 里以 `SEARCH_SCALE = 2` 的网格单元找合并候选）；共享 SH 码本默认每 8 个 splat 一条、最多 256K 条（`--sh-codebook`、`--cluster-sh` 迭代次数默认 10，`0` 关闭码本）；`--within-dist` 按球裁剪；`--memory-budget`（默认 4 GiB）控制临时文件/内存；输出不覆盖已有文件。
- **SOG**（`gsl-build-sog`，`bin/sog/*`）：`--lod-factor`（默认 2）每级约减半，直到 ≤ `--root-splats`（默认 256K）；`--region-splats`（默认 8K）限制单区域全层级总数；`--lod-chunk-count`（默认 256K）限制单块大小；`--lod-density`（默认 0.4，1.10.3 新增）偏小 splat 优先合并还是保留密集区细节；每块独立 SH 码本（SOG 高阶 SH 必须走码本，`--sh-codebook 0` 不支持）；`--sog-blind` 把 PLY 自定义字段写成 Blind 数据（粗层级保留单个输入 splat 的字段值，不做平均）；SOG v3 线性不透明度上限 1.5625，超出会被截断并报告，尺度相应放大补偿；WebP 用 libwebp 无损预设 1 + `exact=1`（`c/webp/`）。
- **浏览器内转换器**（`converter/` + `examples/converter/`）：1.11.0 起提供批量转换，估算层级、磁盘、内存与输出体积，可暂停/恢复/取消，支持 12 GiB 内存预设，导出 ZIP 直接在查看器打开；`gaussian-splat-lite/converter` 子路径导出 `convertFile` 与 `ConversionController`。

### 6.2 调度端（三个 Scheduler）

公共契约：构造空调度器 → `addSource({ url | file | fileBytes, transform, … })` 得到稳定 `sourceId` → `setCamera(camera)`（SOG/LCC2 还需 `setResolutionFromRenderer` 给 RAD）→ 每帧 `streaming.update()` 再 `renderer.render()` → `await firstRenderable` 等首帧可见数据 → 用完 `dispose()` + 从场景移除 `group`。

| 调度器 | 适用 | 选细节依据 | 主要参数（默认） |
| :--- | :--- | :--- | :--- |
| `RadStreamScheduler` | `.rad`（分页或 Range） | WASM 常驻 LOD 树遍历（`rust/gaussian-splat-rs/src/rad_lod.rs`，与 JS 侧同序、同 f64 精度）+ 屏幕投影误差 | `splatBudget` 3,000,000；`maxSh` 3；`splatBudgetTolerance` 0.1；`maxResidentCpuBytes` 2 GiB；`maxResidentGpuBytes` 1 GiB；`fadeDurationMs` 200；`cooldownMs` 2000；`maxConcurrentLoads` 4 |
| `SogStreamScheduler` | `lod-meta.json` 分块 | 相机距离 + 视场补偿 + 预算分配；`"target"` 模式向预算细化，`"limit"` 模式按距离带封顶 | `splatBudget` 3M；`maxSh` 4；`lodBaseDistance` 100；`lodMultiplier` 2；`lodBehindPenalty` 5；`lodDistanceShrink` 0；其余同上 |
| `Lcc2StreamScheduler` | `.lcc2` 索引 | 同上（复用 `chunk-stream` 的 `LodTreeScheduler` 选择树） | 同 `SogStreamScheduler` |

其他共同点：`group` 承载全部流式网格（统一变换/隐藏）；`stats` 给出可见数、加载进度、CPU/GPU 驻留估算；`removeSource(id)` 单独移除；`setSourceSettings` 可热改 `transform` 等；`onChange` 配按需渲染；`onError` 在无法继续选细节时停止加载但保留画面；LCC2 流式模型只读，拾取后要在选择刷新前读 `getSplat(hit.index)`。

## 7. WASM / Rust 层

| crate / 模块 | 内容 |
| :--- | :--- |
| `rust/gaussian-splat-lib` | 纯 Rust 解码器：`ply.rs`（1700 行，PLY 解析）、`spz.rs`（1865 行）、`sog.rs`、`rad.rs`（1576 行，RAD v1 / RADC）、`splat_encode.rs`（与着色器一致的记录打包）、`opacity.rs`（线性高斯质量 → 宽核不透明度换算）、`decoder.rs`（统一 `SplatReceiver` 接口） |
| `rust/gaussian-splat-rs` | `wasm-bindgen` 桥：`browser.rs`（`sort32_centers`、`set_sort_center_state`、`decode_to_splats`）、`sort.rs`（32-bit 与 16-bit 前向排序）、`morton.rs`（Morton 重排）、`rad_lod.rs`（常驻 RAD 树遍历）、`raycast.rs`（splat 椭球求交）、`sog_bounds.rs`、`webp.rs`、`cli.rs`（给 Node CLI 的有界解码批）、`splats.rs`（数据装配） |
| `rust/gaussian-splat-cluster` | 独立无导入 WASM：SH 码本最近邻（`nearest.rs`，用 relaxed SIMD 乘加，距离展开为 `|c|² − 2x·c`） |
| `c/webp` | Emscripten 构建 libwebp 1.6.0：编码（CLI 无损 preset 1 + `exact=1`）与解码（浏览器只接受静态无损 WebP，直接写入 Rust 拥有的像素缓冲）；`-msimd128` 自动向量化，禁用 libwebp 自带 SIMD（AVX2 在 emsdk 4.0.23 下编译失败） |

运行时特征：`SplatWorker` 把 worker 内联打包（`?worker&inline`），池上限 4 个，按 WASM 峰值内存决定空闲回收时间；排序状态（各 mesh 的中心/矩阵）可增量更新（`setSortCenterState`），避免每帧全量拷贝。

## 8. 值得 Shader Scenes 借鉴的设计

| 设计 | 本库做法 | 对 Shader Scenes 的可能用法 |
| :--- | :--- | :--- |
| 支持半径截断 | `r² = 2 ln(alpha / minAlpha)`，上限 `maxStdDev`，只画能到达 `minAlpha` 的片元 | 加法点云/柔光片的软边裁剪可按 alpha 阈值解析求半径，替代固定大小，减少 overdraw |
| 协方差投影 + 能量补偿 | 雅可比投影 2D 协方差，`alpha *= sqrt(detOrig/det)` 在加宽核时保能量 | 如果未来做「有朝向的椭圆粒子」（如羽毛、花瓣、灰烬片），可直接照搬这套投影与抗锯齿补偿 |
| 记录打包 | 两条 `RGBA32UI`：半精度颜色/尺度 + smallest-three 10-bit 四元数 + `packHalf2x16(alpha, shape)` | 高频重建的粒子属性可以压进纹理，减少每帧上传 |
| 排序策略分层 | GPU 基数排序 / CPU WASM 排序 + 节流；`sortRadial` 与深度排序；`fastSort` 24-bit 键 | 大量半透明粒子的绘制顺序若成瓶颈，可参考「排序在后台、旧序先画」的节奏 |
| 随机透明 + 时域降噪 | 蓝噪声 32 相位覆盖测试 + 时域神经降噪（含换噪声块的边距技巧） | 极多半透明叠加且排序代价过高时的替代路线；Shader Scenes 目前走加法混合不依赖排序，暂不需要 |
| LOD 合并与 SH 码本 | 空间网格找候选、二叉合并树、每块/全树码本聚类 | 若做「扫描实物」类作品（点云/摄影测量），这是现成工具链；程序化作品不需要 |
| `postDecode` DSL | 回调只执行一次，记录为寄存器程序再编译执行 | 批处理几何/属性的「声明式后处理」，可移植到 `subjects` 的拟合后处理 |
| 投影阶段 SDF 编辑 | 逐 splat 求 SDF 改色/透明，不改数据 | 与 Shader Scenes 的 SDF/场主体思路相通：可在粒子预处理阶段用 SDF 做区域性着色/显隐 |
| 按需渲染协议 | `onDirty` + `autoUpdate=false` + `update()` Promise + `shrinkResources()` | 与 Shader Scenes 的 `SceneModule` 生命周期和暂停态（时间轴归一化求值）可对照；适合做「只在变化时重绘」的省电模式 |
| 三后端共用一份 TSL | 原生 WebGPU compute 与 WebGL2 回退共用 `tsl/` 节点程序 | 如果 Shader Scenes 将来支持 WebGPU，可参考其「JS 侧选择分支、着色器保持一份」的写法 |

## 9. 集成到本项目的评估

**硬门槛（2026-12-21 状态：前两条已解决）**

- three 版本：**已解决**。本库要求 `>= 0.187.0`；本项目已升级到 `three ^0.187.0` + `@types/three ^0.187.0`。升级中唯一的画面回归来自 r187 重写的 `UnrealBloomPass` 合成公式（增益从约 `3·s²` 变为 `3·s`），已在 `PostProcessingPipeline` 内按 `strength²` 换算回旧观感；已完成场景升级前后像素差均回落到 mean ≤ 1.5 / big% ≤ 0.33%（详见 39 号文档）。
- 渲染器：**已验证可用**。本库默认推荐 `WebGPURenderer`（`antialias: false`），也支持经典 `WebGLRenderer`（GLSL3 + 整数纹理）；本项目是经典 `WebGLRenderer` + ACES 色调映射 + 后处理，冒烟测试走的正是经典 WebGL 路径。正式接入某个场景时仍需确认 splat 的线性混合、`encodeLinear`、色调映射与现有 `UnrealBloomPass` / `GradePass` 的叠加顺序（`SplatCapture` 文档建议 splat 可单独渲染到目标再合成）。
- 资源与构建：**已安装** `gaussian-splat-lite@1.11.1`（`node_modules` 约 17 MB；包内含 WASM 解码器、WebP 编解码、内联 Worker、降噪权重）。它的 `dist` 静态 import `three`、`three/tsl`、`three/webgpu`、`three/addons/postprocessing/Pass.js`，所以只有引用它的场景 chunk 会带上这些依赖（场景本身是动态 import 的）。`vite.config.ts` 的 `optimizeDeps.include` 已显式列出 `gaussian-splat-lite`、`three/tsl`、`three/webgpu`、`three/addons/postprocessing/Pass.js`，避免开发期懒发现触发二次预构建。CLI（`gsl-build-rad` / `gsl-build-sog`）需 Node >= 22.12；从源码构建 WASM 需 Rust 1.87（npm 安装不需要）。

**接入路径（已选：升级后接入）**

- 已完成：three 0.187.0 + `gaussian-splat-lite@1.11.1` + Vite 预构建配置 + 泛光兼容换算；经典 `WebGLRenderer` 下加载 `JunkShop-SH3.sog`（1,000,000 splat）渲染 20 帧成功。
- 新增 3DGS 场景时：在场景层 `init()` 里 `scene.add(new GaussianSplatRenderer({ renderer }))`（渲染器是场景级单例，负责画所有 `SplatMesh`），用 `new SplatMesh({ url })` 加载 `.spz` / `.sog` / `.rad`，`await splat.initialized` 后按 `getBoundingBox()` 定机位；`dispose()` 时调用 `splatRenderer.dispose()` 并移除网格。注意分层：`subjects/` 不得依赖 effects/scenes，渲染器单例与模型加载应放在 `scenes/<id>/`（或新建的渲染层），模型文件放 `public/assets/` 下；大场景再上 `RadStreamScheduler` / `SogStreamScheduler`。
- 只借技术（不引库）：按第 8 节挑 1–2 项移植到现有粒子/效果原语（优先：解析支持半径、椭圆协方差投影、属性打包）。

**许可与仓库卫生**

- Apache-2.0：可商用/可修改，需保留版权与 NOTICE，修改文件需标注；`THIRD_PARTY_LICENSES.md` 列出 Spark、SuperSplat（MIT）、ruzstd、flate2、zlib-rs、libwebp 等。
- `research/` 是嵌套 git 仓库（自带 `.git`），不应提交进主仓库；已把 `research/` 加入根 `.gitignore`，只保留本地参考与这份研究文档。

**风险**

- 单作者项目、版本号 1.x、更新频繁（`CHANGELOG.md` 约 960 行，近月多次功能/修复），API 可能继续变；测试量偏少（7 个 JS 测试文件 256 行 + Rust 测试）。
- 复杂场景的排序/流式行为对显存和带宽敏感（预算默认 3M splat、GPU 驻留 1 GiB），在 Shader Scenes 的轻量画廊定位下属于重资产。
- 文档与实现非常一致，但 `.d.ts` 是手写声明，TS 项目接入时需以 `npm run check` 的声明校验为准。

## 10. 关键数字速查

| 项 | 值 |
| :--- | :--- |
| 纹理布局 | 宽 2048、高按需（≤2048）的 `DataArrayTexture` 层（默认 ≤256 层）；每 splat 2 × `uvec4`（32 B 记录） |
| 实例化几何 | `SPLATS_PER_INSTANCE = 128`；排序模式 4 顶点 quad，随机模式 3 顶点三角 |
| 排序索引纹理 | 宽 4096，每行 16,384 个索引 |
| WebGPU 基数排序 | 8 bit/趟；full 4 趟 / fast 3 趟 / front 2 趟；workgroup 256；3 级前缀和 |
| 默认质量 | `maxStdDev √8`、`minPixelRadius 1`、`minAlpha 0.5/255`、`preBlurAmount 0.3`、`blurAmount 0`、`clipXY 1.25`、`focalAdjustment 2` |
| 随机模式 | 32 相位、32×32 蓝噪声；降噪边距 3 px、9 个内部偏移 |
| RAD 分页 | 页记录数 65,536，池 8 页；`RAD0` 魔数 |
| LOD 默认 | RAD `--lod-base 1.75`、码本 ≤256K、SH ≤3；SOG `--lod-factor 2`、chunk 256K、region 8K、root 256K、density 0.4、SH ≤4 |
| 流式默认 | `splatBudget 3,000,000`、CPU 2 GiB、GPU 1 GiB、淡入 200 ms、冷却 2000 ms、并发 4 |
| 依赖 | `three >= 0.187.0`；Node >= 22.12；Rust 1.87（源码构建） |

## 11. 复现与后续

```sh
# 已在项目根目录执行（最小深度浅克隆）
git clone --depth 1 https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite.git research/Gaussian-Splat-Lite

# 查看版本与浅克隆状态
git -C research/Gaussian-Splat-Lite log -1 --oneline
git -C research/Gaussian-Splat-Lite rev-parse --is-shallow-repository   # true
```

建议的后续实验（都在场景/素材层做，不再动 `research/` 里的参考仓库）：

1. 已在本项目完成：three 0.187.0 升级 + `gaussian-splat-lite@1.11.1` 安装 + 经典 `WebGLRenderer` 冒烟（`JunkShop-SH3.sog`，1,000,000 splat，20 帧出图）。见 `docs/platform/39-three-r187-upgrade.md`。
2. 用 `npx gsl-build-sog` / `gsl-build-rad` 试转一个公开 PLY，观察输出体积、LOD 层级与流式首帧时间，再决定模型素材放 `public/assets/splats/` 的格式。
3. 做第一个 3DGS 场景时：先用 `SplatMesh` + `GaussianSplatRenderer` 做静态展示与运镜，确认与 `UnrealBloomPass` / `GradePass` 的叠加效果，再考虑 `SplatEdit`（SDF 改色/隐藏）、`postDecode`（加载期变形）和流式 LOD。

## 12. 关键文件速查

| 主题 | 文件（相对 `research/Gaussian-Splat-Lite/`） |
| :--- | :--- |
| 总览与安装 | `README.md`、`package.json` |
| 渲染器 | `src/rendering/GaussianSplatRenderer.js`、`src/rendering/SplatAccumulator.js`、`src/rendering/backend.js` |
| 投影与片元着色器 | `src/rendering/webgl/shaders/splatVertex.glsl`、`splatFragment.glsl`、`splatGenerate.glsl`、`splatDefines.glsl` |
| TSL 共用程序 | `src/rendering/tsl/ProjectionProgram.js`、`GenerateProgram.js`、`SplatMaterial.js` |
| 原生 WebGPU | `src/rendering/webgpu/ProjectedSplats.js`、`RadixSort.js`、`ProjectionKernel.js` |
| 数据与纹理布局 | `src/data/textureLayout.js`、`src/data/defines.js`、`src/data/Splats.js`、`src/data/splatCodec.js` |
| 加载与 DSL | `src/loaders/SplatLoader.js`、`src/loaders/workerDecode.js`、`src/loaders/postDecode/*` |
| 流式调度 | `src/loaders/stream/chunk-stream/*`、`rad-stream/*`、`sog-stream/*`、`lcc2-stream/*` |
| 编辑与捕获 | `src/scene/SplatEdit.js`、`SplatEditBlind.js`、`src/capture/SplatCapture.js` |
| 神经降噪 | `src/addons/NeuralDenoiseNode.js`、`NeuralDenoisePass.js`、`neuralDenoisePasses.js`、`neuralDenoiseGL.js` |
| Rust / WASM | `rust/gaussian-splat-lib/src/*.rs`、`rust/gaussian-splat-rs/src/*.rs`、`rust/gaussian-splat-cluster/src/nearest.rs` |
| CLI 与转换器 | `bin/rad/lod.js`、`bin/sog/lod-levels.js`、`bin/build-rad.js`、`bin/build-sog.js`、`converter/*` |
| 官方文档 | `docs/GaussianSplatRenderer.md`、`StochasticRendering.md`、`NeuralDenoiseNode.md`、`SplatFileType.md`、`BuildRad.md`、`BuildSog.md`、`RadStreamScheduler.md`、`SogStreamScheduler.md`、`Lcc2StreamScheduler.md` |

## 13. 预览目录里的 `wind-maple` 分支（2026-12-21 追加）

`https://gaussian-splat-lite-preview.vercel.app/examples/#wind-maple` 的目录条目是 **Maple in the Wind**，但 v1.11.1 主分支的 `examples/` 里没有对应源码。实际实现在独立分支：

```sh
git -C research/Gaussian-Splat-Lite fetch --depth 1 origin \
  example/wind-maple:refs/remotes/origin/example/wind-maple
# 分支头：37d4ce8（Update CHANGELOG.md）
```

核心文件：`examples/wind-maple/windMaple.js`、`wind.js`、`generate.worker.js`、`model.js`、`orbit.js`、`panorama.js`。它用 `ProceduralSplats` 在 Worker 里生成约两百万 splat（枫树 + 草面），再用 `SplatModifier` 在 TSL/WebGPU 里做逐 splat 风场、动态日光与体积阴影；示例文案强调「two million procedural splats form the maple and meadow」。

**2026-12-21 更新：算法与素材已直接复用。** 把分支导出的 `windMaple.js / wind.js / generate.worker.js / model.js / grow.js / crown.js / branches.js / wood.js / geometry.js / meadow.js / sunlight.js / shadows.js / panorama.js` 作为逐行移植源，`surfaces.webp`（树皮/腐殖土/落叶层图集）与 `forest.webp`（2048×640 林缘全景）复制到 `public/assets/textures/wind-maple/`。共享层 `subjects/flora/shared/{surfaces,windField,display}.ts` 承担图集采样、256² breezeMap 与显示域→线性逆映射；`subjects/flora/maple`、`subjects/flora/meadow` 变成可复用的异步主体工厂；`effects/atmosphere/autumnSky` 逐像素套用参考 `woodland()` 并按 41m 球面投影。仍然不接第三方 renderer：splat 点云换成实例化多边形，体积阴影换成解析树冠投影 + 窄光带。实现细节与验收见 [`docs/scenes/wind-maple/40-wind-maple.md`](../scenes/wind-maple/40-wind-maple.md)。

## 14. 全局源码审查：可复用的效果、技巧与工程规范（2026-12-22）

把上游 `main`（提交 `f2e9f70`，发布版 2.0.0）完整检出到 `D:/tmp/gsl-main` 后，逐个审查了 20 个示例（`examples/examples/*`，另有一个 `shared/` 公共目录）与核心库（`src/{rendering,loaders,data,runtime,...}`）。结论分三档：**A = 算法可直接移植且本项目已有对应插槽；B = 思路值得借但要按本项目管道重写；C = 必须依赖 GSL/WebGPU，只能作为设计参考**。所有 A/B 项都**不需要**升级 three 或引入 3DGS 渲染器。

### 14.1 A 档：可直接移植到现有 `effects/` / `subjects/`

| 项 | 参考文件 | 移植到本项目 | 为什么值 |
| :--- | :--- | :--- | :--- |
| 数值稳定的无缝噪声贴图 | `examples/storm-meadow/noiseMap.js` `bakeNoise()` | `src/subjects/flora/shared/windField.ts` 旁新增 `tileNoise.ts`（已落地，见 14.10） | 比现在的 LCG+双线性更强的 quintic fade、四独立通道、多倍频权重、RGBA8 + mipmap；`cellsPer(length)` 把「一格多少米」统一成常量。风场、云、雾、波可共用一张图，避免每个场景重建噪声函数 |
| 烘焙地形四通道图（高度/日照/天空开阔度/向阳） | `storm-meadow/terrain.js` `bakeTerrain()` | `src/subjects/flora/shared/terrain.ts` 增加 `bakeTerrainMap()`（已落地，见 14.10） | 一次 CPU 烘焙，shader 与场景放置共用同一张半浮点图；日照沿光线做宽半影步进（不是硬阴影）。本项目 `mud-and-skylight` / `wind-maple` 的解析地面阴影可升级为此 |
| 阻尼耦合弹簧「尾迹场」 | `storm-meadow/wake.js` | `src/effects/atmosphere/` 新增 `wakeField.ts` | 只在被触碰矩形内更新、静止单元归零退出、RG8 纹理；比逐帧全图更新便宜得多。适合 pointer 扰动草浪/水面/落叶落点，是现有 `pointerRipples` 的通用化版本 |
| 保持根固定与长度不变的草叶弧线弯曲 | `storm-meadow/wind.js` `createGrassModifier()` | `src/subjects/flora/meadow/index.ts` 的叶片 shader | 参考用「沿轴弧长积分 → 旋转切线 + 法线」，而不是简单平移顶点；附带远处最小像素宽度（抗锯齿）与按视线遮挡剔草。已在 wind-maple 草浪落地 |
| 离轴平面镜捕获 | `mirror/planarMirror.js` | `src/effects/atmosphere/planarMirror.ts` + `mirrorPool.ts` 反射 UV 采样 | 镜面矩形就是反射相机近平面：相机固定沿法线看，`setViewOffset()` 按视线落点偏移视锥；比「翻转主相机方向再渲染」更省像素且倒影贴合镜面。已在 plum-rain 落地 |
| 波谱打包（高度+曲率，斜率单独一张） | `storm-meadow/waves.js` `bakeWaves()` | `src/effects/atmosphere/inkWater.ts` / `mirrorPool.ts` | 256 个高斯波包、周期边界、两张 RGBA8 表；片元按 `dFdx/dFdy` 算 LOD，两层波段叠加。比现在单层水波更有层次，且 CPU/GPU 同表 |
| 线性→显示的软滚降 `rollOff` | `water-simulation/display.js` | 直接落在 `src/subjects/objects/starBottle/index.ts` 的 `GLASS_FRAGMENT` | `min(c,0.85) + over/(over/0.15+1)`；比硬 clamp 更接近胶片高光，且和现有 `wmDisplay()` 的逆 ACES 互补（一个管光照反解，一个管最终亮部压缩） |
| 薄膜干涉色 | `bubble-portals/bubble/filmColor.js` `thinFilm()` | `src/rendering/materials/createGlassVesselMaterial.ts` 或新 `thinFilm.ts` | 厚度随高度变薄 + 双正弦涡旋 + 折射角修正 `sqrt(facing²-1/1.769)`；可以做出真实肥皂泡/油膜边缘色，比彩虹渐变可靠 |
| 按弧长分数播种的可逆光轨粒子 | `reveal/lightTrails.js` `emitSpecks()` + `trailModifier.js` | `src/rendering/trails/createParticleRibbonTrails.ts` 或新 `lightTrail.ts` | 出生时刻用 `curve.getPointAt(birth)`（弧长参数）而不是时间参数，正向/倒放采样同一批粒子；三层 core/inner/outer 辉光 + 头部光斑。闭环时间轴（Home/End 严格同帧）正好需要这种可逆播种 |
| 手写指针笔刷采样节奏 | `paint/brushInput.js`、`storm-meadow/hand.js` | `src/scenes/wind-maple/index.ts` 的悬停尾迹采样 | 按距离插值、时间戳求力度、屏幕→地面逐段射线采样；已在 wind-maple 落地，不需要新增全局 pointer 契约 |

### 14.2 B 档：思路值得借，但必须按本项目管道重写

| 项 | 参考 | 可借鉴点 | 为什么不是直接搬 |
| :--- | :--- | :--- | :--- |
| 粒子对 morph（上一轮评估） | `particle-morph/{morphPairs,morphParticles,stormFlow}.js` | 配对纹理 + 按高度 peel 延迟 + 球向散射剪切 + 收缩成尘 + 混向中点色 | modifier 只有 TSL，需 WebGPU + GSL 2.0；算法可移植，调度要用本项目的 `progress` 与解析求值 |
| 体积风暴云 7 层积分 + 同一云层供天空与水面反射 | `storm-meadow/sky.js`、`sea.js` | 域扭曲（`curl` 偏移采样坐标）、从远亮边积分到近暗底、天空与水面共享 drift；`bell()` 做软光窗 | 完全 TSL；本项目天幕是 GLSL 圆筒/球面，需重写但公式可用 |
| 浅水折射（颜色+深度捕获、水下相机、共享镜面捕获） | `water-simulation/refraction.js` | `throughWater()` 按路径长做通道吸收、按深度 mip 模糊捕获、镜像的正交视锥与可见区裁剪 | 依赖 GSL 自定义 render target 层与 SplatCapture；本项目可用 `WebGLRenderTarget` 重组，但要重新处理与 `UnrealBloomPass` 的顺序 |
| 二维浅水求解器（cell/face 通量、粘性混合、白浪携带距离） | `water-simulation/fluid.js` | 网格 face 通量、白水「离开起白点后走了多远」的漂移量、波 maker 的阻尼项 | 938 行独立求解器，体量大；只适合未来专门的水场景 |
| 形变时同步更新协方差（ Jacobi 旋转扫 4 次重新正交化） | `examples/shared/deformSplat.js` | 位移梯度→局部坐标轴偏转→Gram-Schmidt 式旋转扫；非均匀形变不能只改中心 | 只针对 splat 协方差；本项目叶片/花瓣是网格或解析点，可借「形变伴随法线更新」的思想 |
| 玻璃透射场景（背景捕获 + MeshPhysicalMaterial transmission） | `glass-refraction/glassPass.js` | 半浮点捕获、独立环境场景、透射材质；显示域/工作色彩空间显式转换 | 直接 `MeshPhysicalMaterial transmission` 本项目已可用，但人家做了 splat 背景捕获与双后端适配，需按本项目的后处理链重写 |
| 按需渲染的 GPU 帧闸 | `examples/shared/frameGate.js` | WebGL `fenceSync` + `MessageChannel` 只保留最新待画帧；WebGPU `onSubmittedWorkDone` | 本项目是持续播放画廊；暂停态可用其「一帧在飞、只留最新」思想做省电模式 |
| 分块上传的绘制纹理 | `paint/paintLayer.js` | `DataArrayTexture` 128² 层，按网格哈希只更新被笔画触及的层，新渲染器用 `clearLayerUpdates()` 重建全图 | 本项目无 splat storageIndex，但「空间哈希 + 分层脏区上传」适合大量实例的局部状态更新 |
| 单一 JS 实现 + 相邻 `.d.ts` 镜像导出，`npm run check` 校验 | 全库约定 | 见 §14.3 | 本项目本身是 TS，不必照搬；但「运行时与类型同一出口」 discipline 可映射到注册表/母本/提示词三处同步 |

### 14.3 C 档：只作设计参考，不建议在轻量画廊引入

- `SplatModifierStack` 的预编译/缓存/`releaseShaderModifiers()`：解决的是大量 shader 变体首次编译卡顿，本项目场景数少、动态 import 分片，暂不需要。
- `NeuralDenoiseNode` + 蓝噪声 32 相位 + 时域降噪：为随机透明的高密度 splat 服务；本项目加法点云不依赖排序与随机透明。
- RAD/SOG 流式 LOD、SH 码本、二叉合并树（`src/loaders/stream/*`、`bin/sog/lod-levels.js`）：面向 GIS 级超大场景；本项目素材是程序化生成，没有外部点云资产。
- WebGPU 基数排序、投影矩阵抖动（`src/rendering/projectionJitter.js`）：属于 splat 管线内部，不迁移。

### 14.4 编码规范：值得直接吸收到本项目

来自上游 `AGENTS.md` / `CONTRIBUTING.md` / `biome.json`，这些与本项目现有 `AGENTS.md` 不冲突，可作为补充纪律：

1. **不为假设情况写防御代码**。只在真实调用契约需要时做边界检查；不为"以后可能有人这么调"加 fallback 分支。检查是否重复：入口已校验的参数不在内部再校验一遍。
2. **文件短且单一职责，段落之间空一行**；注释只写"代码本身表达不了的约束"，不为显而易见的代码写注释。
3. **导入按字典序整理，字符串用双引号，LF 换行**（Biome 规则）。本项目 TS 侧可对应到统一格式化配置，不必引入 Biome。
4. **运行时与类型同一出口**：上游要求每个 `src/*.js` 有同名 `.d.ts` 且导出一致，`index.js` / `index.d.ts` 同步，`npm run check` 强制。本项目对应的三处是 scenesRegistry / sceneDetails / 创作母本 —— 已按"改画面必须同步三处"执行，可把这个契约写进验收清单。
5. **关闭的功能不进每帧循环**：共享渲染改动必须追踪三套后端（WebGPU / WebGL2 via WebGLRenderer / WebGL2 via WebGPURenderer）以及 GLSL 与 TSL 两条路径。本项目对应的是"disable 的 cue/pointer/post 不在 update 里求值"。
6. **渲染改动要报告实际跑过的路径**，并用前后同帧截图对比；上游要求 sorted / stochastic / mesh occlusion / transparent edges 四类路径分别说明。本项目已有同进度前后截图铁律，可补上"列出验证过的机位/比例/质量档"。
7. **生成物不入库**：`dist/`、`site-dist/`、WASM 输出等。本项目已把 `research/` 与 `.workbuddy-ai/` 排除；同理 `skills/scene-mother-script.zip` 这类打包产物不应提交。
8. **无自动化测试套件，验证靠 `release:check` 多命令组合 + 人工看画面**。上游明确"不要为测试加测试专用导出"，这与本项目用独立 `D:/tmp/*.mjs` 截图/比对脚本、不污染源码的作法一致。

### 14.5 落地建议（按性价比排序）

1. **先做 A 档的噪声贴图与地形图**：这两个是其它效果的地基。放在 `subjects/flora/shared/`，不引入依赖，测试方式是复用 `npm run typecheck` + 现有场景同帧对照。
2. **再把 wakeField 与草叶弧线接到 wind-maple**：这是最有可见收益的一项（指针拨草 + 更真实的倒伏）。两项都已完成落地，见 14.6 / 14.7。
3. **薄膜干涉色 + rollOff**：已在 `particle-fountain` 星瓶玻璃上落地，见 14.7；露珠仍保持光学水珠，不叠彩虹膜。
4. **可逆光轨只在新场景需要时才做**：`createParticleRibbonTrails.ts` 现有实现未必需要重写，先确认缺口。
5. **规范项直接并入 `AGENTS.md` 的"Editing discipline"**：只吸收 1、2、5、6 四条，避免文档膨胀。

### 14.6 wakeField 落地记录（2026-12-22）

**边界与时间轴**：`src/effects/atmosphere/wakeField.ts` 只负责弹簧场与 RG8 纹理；`src/scenes/wind-maple/index.ts` 负责把指针射线打到地形并把 `{texture, origin, span}` 传给 meadow，`src/subjects/flora/meadow/index.ts` 只接收纯数据，不反向依赖 effects。尾迹是用户交互状态，不属于作品时间轴，所以用 `performance.now()` 的真实 `dt` 积分，暂停时也能拨草；闭环截图 `p0/p1` 仍逐项相等（mean 0 / changedPct 0），不需要按 `progress` 求值或 `reset()`。

**交互取舍**：只订阅 `pointermove` 悬停笔画。主键拖拽属于 `CameraController`，按住拖动会直接改机位，因此场景不调用 `WakeField.press()`；该 API 保留给未来的非冲突入口。

**四个实测坑**（都是画面验证后才定位到的）：

1. RG8 `DataTexture` 宽 213 → 每行 426 字节，必须设 `unpackAlignment = 1`，否则 GPU 上传错行。
2. GLSL ES 中 `flat` 是插值限定符，变量名要用 `wakeFlat`，否则顶点着色器编译失败、草叶整层消失。
3. wake 场存世界 x/z；草叶倒伏角在 `windDir / sideDir` 坐标系里计算，先 `dot(wake, windDir)` / `dot(wake, sideDir)` 再叠加，不能直接拿 `wake.x/y` 当角度。
4. 细线草叶在远景里占像素很少，只压暗草色几乎读不出轨迹。地面材质复用同一组 wake uniforms 做一档轻压暗后，慢速悬停笔画的尾迹区相对对照区为 −21/−22/−11 RGB，对照区仅 +1；快速掠过仍会很淡，这是弹簧本来就会回落的正常结果。

**验证**：`npm run typecheck`、`npm run build`、`wm-loopdiff.mjs`（mean 0 / changedPct 0）、悬停笔画前后截图与区域取色均通过；调试探针与全局调试导出已移除，验证脚本留在 `D:/tmp/`。

### 14.7 草叶弧线、高光滚降与薄膜色落地（2026-12-22）

- **草叶弧线弯曲**：`src/subjects/flora/meadow/index.ts` 的 `BLADE_VERTEX` 改成按叶高弧长积分曲率，取参考 `createGrassModifier()` 的 `angle / straight / slide / rise` 四项；根部固定，切向旋转到 1.46 rad 后继续直行，wake 仍投影到 `windDir / sideDir` 坐标系。同帧截图确认草层完整、姿态更连续，没有出现整片同角度倒伏。
- **`rollOff`**：直接落在 `src/subjects/objects/starBottle/index.ts` 的 `GLASS_FRAGMENT`，`over = max(c-0.85,0)`、`min(c,0.85)+over/(over/0.15+1)`；没有新建 `display.ts` helper，因为目前只有一个真实消费者。
- **薄膜干涉色**：同在星瓶前壁，移植 `thinFilm()` 的厚度递减、双正弦涡旋、`n=1.33` 掠射角修正；`uProgress` 作为膜厚相位，闭环 p=0/p=1 仍相等。只在 `uBack=0` 的掠射边叠 0.1 强度，露珠不叠彩虹膜——水珠的光学结构不该被肥皂膜色污染。
- **结构与编码习惯**：上游的「工厂返回显式 `dispose()` 句柄」「模块入口只导出公共工厂与类型」「不为测试加专用导出」「捕获/数据纹理显式写清 UV 与色彩契约」「交互变化显式请求一帧」已经补进根级 `AGENTS.md` 的 `Lifecycle and boundary conventions`。格式化规则（双引号、字典序导入）没有照搬：本项目跟随现有 formatter，避免无收益的大量 diff。

### 14.8 离轴平面镜捕获落地（2026-12-22）

- **边界**：`src/effects/atmosphere/planarMirror.ts` 只拥有反射相机与 `WebGLRenderTarget`，导出 `{texture, rect, capture(), dispose()}`；`mirrorPool.ts` 只消费纹理与 rect，按水面世界坐标算镜面 UV；`plum-rain` 场景负责隐藏水面自身和旧镜像克隆，并在 `beforeRender()` 里捕获。`SceneModule` 新增可选 `beforeRender`，由 `EngineHost` 在 `cameraController.update()` 之后、主渲染之前调用——捕获必须用本帧最终机位，放 `update()` 里会拿到上一帧相机。
- **算法纠正**：第一版把主相机方向取反后 `lookAt()`，这是错的。参考实现是 `camera.quaternion = group.quaternion; rotateY(PI)`：反射相机**始终沿镜面法线看**，靠 `setViewOffset(width, height, localX, localY, width, height)` 偏移视锥。水平面（绕 x 轴 −90°）对应 `localX = worldX − centerX`、`localY = centerZ − worldZ`、`near = eyeY − waterY`、`fov = 2·atan(height / 2·near)`；相机 up 为世界 −z。
- **UV 契约**：参考面片用 `repeat.x = -1 / offset.x = 1` 修正左右镜像；本项目是自定义 `sampler2D`，repeat/offset 不会自动生效，所以在片元里显式写 `u = 1 − ((worldX − centerX)/width + 0.5)`、`v = (centerZ − worldZ)/height + 0.5`。纹理保持 `NoColorSpace`（线性），由 `mirrorPool` 混进墨色基底后再走统一显示映射；镜外由 `inside` 门限归零，不拉伸边缘。
- **取舍**：低强度（0.22）混入，不替换旧镜像克隆——旧克隆仍承担星枝的帧精确因果与锚点；捕获时隐藏它以免双重倒影。水面浮花 intentionally 不隐藏：它们本来就贴在水面，关闭反射后仍在，不是二次镜像。
- **验证**：`npm run typecheck` / `npm run build` 通过；`plum-loopdiff.mjs` 的 `p0_vs_p1`、`p0999_vs_p1`、`p0_vs_p0` 均为 mean/max/changedPct = 0。同帧 1440×1080 截图：开场 0.05 反射贴合瓶与枝；高潮 0.767 反射开/关 mean 2.918、changed 6.79%，放大后未见浮花重复；与错误投影版相比 mean 5.261、changed 8.7%。调试探针与临时参数改动均已移除。

### 14.9 指针笔刷采样节奏落地（2026-12-22）

- **边界**：只落在 `src/scenes/wind-maple/index.ts` 的 `handlePointer()`，没有新建共享输入模块——当前只有一个真实消费者。wakeField 继续只接收 `comb(a, b, firm)` 的世界命中点；屏幕坐标、时间戳与相机 aspect 都属于场景编排。
- **采样公式**：逐行取 `storm-meadow/hand.js` 的节奏，`du/dv` 为上一点到当前点的归一化屏幕位移，`travel = hypot(du * camera.aspect, dv)`，`speed = 1000*travel / max(4, min(80, dt))`，`firm = 0.34 + 0.66*min(1, speed/0.85)`，再按 `steps = ceil(travel/0.018)` 插值；每一段都重新做屏幕→地面射线求交，再交给 `wake.comb()`。
- **未照搬部分**：`paint/brushInput.js` 的 3px 起笔阈值、指针捕获与拖拽状态属于「按住绘制」；本项目尾迹只订阅悬停 `pointermove`，主键拖拽归 `CameraController`，所以不抢指针、不存 `dragging`。
- **验证**：`npm run typecheck` / `npm run build` 通过；`wm-loopdiff.mjs` 的 `p0_vs_p1`、`p0999_vs_p1` changedPct 均 0（max 0.3 来自真实时钟呼吸，不是时间轴漂移）。1440×1080 快速掠过 A/B（10 段 × 105px，间隔 8ms）在草面笔画带形成连续亮差带，笔画带相对对照区 +4/+3/+2 RGB；逐段 raycast 后快速笔画不再因单次命中间距过大而断笔。

### 14.10 噪声贴图与四通道地形图落地（2026-12-22）

- **边界**：`src/subjects/flora/shared/tileNoise.ts` 导出 `TILE_NOISE_CELLS` / `bakeTileNoise` / `createTileNoiseTexture` / `cellsPer`；`terrain.ts` 增加 `bakeTerrainMap()`，返回 `TerrainMap` 句柄（`data` / `texture` / `sample` / `setSun` / `dispose`）。两者都是纯数据地基，不引入依赖，也还没有场景消费者。
- **`tileNoise`**：逐行移植 `bakeNoise()` 的 LCG（种子 90217）、quintic fade、四独立通道与倍频权重；与参考在 (256,32,1) / (512,8,6) / (256,4,3) 三组参数下逐字节一致（diff = 0）。耗时 256²/32 格约 18ms、512²/8 格 6 倍频约 93ms。接缝跨边相邻差与内部相邻差同量级（1.0–1.2 对 1.2–1.5），四通道相关系数 |r| ≤ 0.04。贴图为 RGBA8、Repeat、LinearMipmapLinear + `generateMipmaps`、NoColorSpace；DataTexture 默认 `flipY = false`、`unpackAlignment = 1`（RGBA8 每行天然 4 字节对齐）。`cellsPer(length, cells = 32)` 保留参考的 32 格默认，`cells` 必须整除 `size` 且 `size` 为 2 的幂。
- **`bakeTerrainMap`**：高度源换成 `floorY`，一次烘焙 R 高度 / G 沿太阳宽半影 / B 八方向开阔度 / A 法线向阳；`setSun()` 只重算 G/A 并重新上传。纹理按参考 `light.js` 用 **RGBA16F**（`DataUtils.toHalfFloat`）而不是 RGBA32F：WebGL2 核心只保证半浮点可线性过滤，软件 GL 下 32F 可能退回最近邻；`data` 仍是未量化 Float32 源（半浮点往返最大误差 0.00096m）。UV 契约：flipY=false，第 j 行对应 v≈0（世界 z0 一侧），着色器取 `uv = (worldXZ - origin + cell / 2) / (size * cell)` 落在格点中心。
- **为什么没接进风过枫林**：用真实 `floorY` 在 [-32, 32]²、0.5m 格距烘焙后探测：太阳 15° / 25° / 42.5° / 75° 下 G 全图恒为 1（地形太平缓，没有山丘能挡光），B 0.92–1、A ≈ 1。接进草地着色只有成本没有可见收益，所以暂不接；树冠影仍走解析椭圆（地形图本来也不含树）。等有真实高差的场景再消费。
- **验证**：`npm run typecheck`、`npm run build` 通过；本轮只新增共享导出，没有场景运行时路径改动，画面与上一提交同帧一致。

审查基线：上游 `main` = `f2e9f70`（v2.0.0），本地研究仓库 checkout = `36731fd`（v1.11.1）。A/B 项的源码路径以 `D:/tmp/gsl-main` worktree 为准；该 worktree 与 `research/` 一样是本地参考，不入库。
