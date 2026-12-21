# 参考研究清单

外部参考项目一律浅克隆到仓库根目录 `research/`（被 `.gitignore` 排除、不入库）；本文件记录可公开访问的地址、锁定的版本、本地路径和示例目录，方便直接打开对照。详细分析在各自的研究笔记里。

## 项目

| 项目 | 地址 | 在线演示 / 工具 | 本地路径与版本 | 许可 | 研究笔记 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Gaussian-Splat-Lite | <https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite> | [示例站](https://gaussian-splat-lite.vercel.app/examples/#basic-viewer) · [文档](https://gaussian-splat-lite.vercel.app/docs/) · [SOG/RAD 转换器](https://gaussian-splat-lite.vercel.app/converter/) · [查看器](https://gaussian-splat-lite.vercel.app/viewer/) | `research/Gaussian-Splat-Lite` = `v1.11.1`（`36731fd`，浅克隆，只有 2 个示例）；`main` = `v2.0.0`（`f2e9f70`，20 个示例）在只读 worktree `D:/tmp/gsl-main` | Apache-2.0 | [`gaussian-splat-lite.md`](gaussian-splat-lite.md) |

> `gaussian-splat-lite-preview.vercel.app` 与 `gaussian-splat-lite.vercel.app` 是同一站点的两个域名，都能打开；主 README 用的是后者。示例地址格式为 `https://gaussian-splat-lite.vercel.app/examples/#<id>`。

## Gaussian-Splat-Lite 示例目录（`main` v2.0.0）

| 示例 id | 演示 | 内容 | 对本项目的参考价值 |
| :--- | :--- | :--- | :--- |
| `wind-maple` | [#wind-maple](https://gaussian-splat-lite.vercel.app/examples/#wind-maple) | Maple in the Wind：红枫、草甸、落叶、低斜阳与体积光 | **已移植**（v1.1 逐行复刻，见 `docs/scenes/wind-maple/40`）；保持现状 |
| `storm-meadow` | [#storm-meadow](https://gaussian-splat-lite.vercel.app/examples/#storm-meadow) | 风暴草甸：沙丘、草海、海面、低空雨云与云隙光、指针拨草 | **最契合的下一块**：wakeField / 草叶弧线 / 指针笔刷 / 噪声贴图 / 地形图已落地；剩余 7 层体积云与海面共用云层、波谱打包、浅水折射、草叶近地受光模型 |
| `water-simulation` | [#water-simulation](https://gaussian-splat-lite.vercel.app/examples/#water-simulation) | 实验台浅水：玻璃水槽、浮鸭、手指拨水与摇杯、折射吸收、二维浅水求解器 | 浅水求解器（cell/face 通量、白浪携带距离）体量大，适合未来专门的水场景；`rollOff` 已移植到星瓶 |
| `reveal` | [#reveal](https://gaussian-splat-lite.vercel.app/examples/#reveal) | 光轨按弧长分数播种，把场景里的物件一一点亮显形 | **可逆光轨**（`lightTrails` + `trailModifier`）尚未移植，适合记忆树 / 霜蝶星图 / 梅枝这类「线条长出来」的表达 |
| `mirror` | [#mirror](https://gaussian-splat-lite.vercel.app/examples/#mirror) | 平面镜：离轴反射相机捕获倒影 | **已移植**（`planarMirror.ts`，plum-rain） |
| `bubble-portals` | [#bubble-portals](https://gaussian-splat-lite.vercel.app/examples/#bubble-portals) | 第一人称穿过流动的肥皂泡门，带音频 | 薄膜干涉色**已移植**（星瓶前壁）；传送门漫游不适合画廊，跳过 |
| `glass-refraction` | [#glass-refraction](https://gaussian-splat-lite.vercel.app/examples/#glass-refraction) | 玻璃工作室：玻璃器物的透射与折射、独立背景捕获通道 | 可借：背景捕获 + `MeshPhysicalMaterial` 透射；适合星瓶 / 露珠类玻璃主体 |
| `particle-morph` | [#particle-morph](https://gaussian-splat-lite.vercel.app/examples/#particle-morph) | 两个静态点云之间的可逆粒子过渡：配对纹理 + 按高度剥离 + 收缩成尘 | 需按本项目时间轴重写；适合火树银花 / 星瓶 / 霜蝶的形态转换 |
| `paint` | [#paint](https://gaussian-splat-lite.vercel.app/examples/#paint) | 在场景上画画：笔刷采样节奏 + 分层脏区上传 | 笔刷节奏**已移植**（wind-maple 悬停尾迹）；分层上传留作参考 |
| `depth-of-field` | [#depth-of-field](https://gaussian-splat-lite.vercel.app/examples/#depth-of-field) | 景深后期 | 仅参考（TSL 实现，本项目后期链路不同） |
| `chromatic-trip` | [#chromatic-trip](https://gaussian-splat-lite.vercel.app/examples/#chromatic-trip) | 色差拖尾的旅程 | 仅参考（TSL modifier） |
| `interactive-deform` | [#interactive-deform](https://gaussian-splat-lite.vercel.app/examples/#interactive-deform) | 拖拽让点云局部形变 | 仅参考：形变时同步更新法线/协方差的思想 |
| `clipping` | [#clipping](https://gaussian-splat-lite.vercel.app/examples/#clipping) | 带手柄的裁剪盒 | 不适用（点云剖切） |
| `blind-data` | [#blind-data](https://gaussian-splat-lite.vercel.app/examples/#blind-data) | 物体检查、点云着色改写 | 不适用 |
| `neural-denoising` | [#neural-denoising](https://gaussian-splat-lite.vercel.app/examples/#neural-denoising) | 随机透明渲染 + 神经降噪对比 | 不适用（本项目不做随机透明） |
| `basic-viewer` | [#basic-viewer](https://gaussian-splat-lite.vercel.app/examples/#basic-viewer) | 基础查看器与渲染选项面板 | 不适用 |
| `rad` | [#rad](https://gaussian-splat-lite.vercel.app/examples/#rad) | RAD 流式 LOD 查看器 | 不适用 |
| `lcc2` | [#lcc2](https://gaussian-splat-lite.vercel.app/examples/#lcc2) | LCC2 索引分片流式查看器 | 不适用 |
| `streaming-sog` | [#streaming-sog](https://gaussian-splat-lite.vercel.app/examples/#streaming-sog) | SOG 流式 LOD 查看器 | 不适用 |
| `3d-tiles` | [#3d-tiles](https://gaussian-splat-lite.vercel.app/examples/#3d-tiles) | 地球地形影像 + splat 瓦片流式加载 | 不适用（GIS 级场景） |

## 更新本地参考

```sh
# 只取 main（v2.0.0，20 个示例）到本地只读 worktree，不动 v1.11.1 的浅克隆
git -C research/Gaussian-Splat-Lite fetch --depth 1 origin main:refs/remotes/origin/main
git -C research/Gaussian-Splat-Lite worktree add D:/tmp/gsl-main origin/main
```

`wind-maple` 示例在 v1.11.1 时只存在于独立分支 `example/wind-maple`（`37d4ce8`），`main` v2.0.0 已收录；当时导出的逐行移植源在 `D:/tmp/ref-wind-maple/`。
