# 牡丹植株真实感 Pilot

本文件记录 `threejs-procedural-art` skill 在牡丹上的第一次验证，以及本轮实际落地的结构与约束。

## 1. 目标

- 让牡丹从“悬浮花头”变成有支撑关系的完整植株；
- 在花冠近景之外增加植株全景；
- 让茎叶具备可读的材质、叶脉与风动；
- 让生成提示词与代码结构保持一致。

## 2. 物体解剖

```text
PeonyPlant
├── Stem
│   ├── LeafNode ×3
│   │   ├── Petiole
│   │   └── CompoundLeaf
│   │       └── Leaflet ×5
│   └── SideBud
├── Receptacle
│   ├── Sepals ×5
│   └── FlowerHead
│       ├── PetalWhorl ×5 (7/9/11/12/11)
│       ├── StamenCrown (128 filaments + 5 carpels)
│       ├── DewDrops
│       └── Pollen
```

实现位置：

- `subjects/flora/peony/morphology.ts`：花瓣轮、叶节点、叶柄、侧生花苞、花冠/全株取景（纯数据）；
- `src/sources/procedural/botanical/buildFlower.ts`：通用装配器——主茎、叶柄、五出复叶、侧生花苞、花萼与叶片弹簧；
- `subjects/flora/peony/index.ts`：`createPeonySubject()` 只负责把牡丹的材质套件接到通用装配器上；
- `subjects/flora/peony/materials/leafMaterial.ts`：主脉/侧脉法线、叶绿素色差与叶材质。

## 3. 构图与取景

- 默认 `hero`：花冠近景，使用花冠 `SubjectFrame`；
- 新增 `plant`：植株全景，使用 `CameraPreset.subjectFrame` 覆盖全株边界；
- 竖屏时相机拉远，不缩放植株；
- 用户手动缩放后，Resize 不夺回镜头。

## 4. 材质与光照

- 花瓣保留原有的 SSS、叶脉法线、厚度与露珠；
- 叶片新增程序化主脉/侧脉法线、低饱和绿色与轻微 Sheen；
- 花茎/叶柄改为蜡质 `MeshPhysicalMaterial`；
- 花萼与侧生花苞增加蜡质与背面色差；
- 保留深色背景与花心暖光，让叶片靠轮廓光而非自发光显形。

## 5. 物理与动态

- 茎叶共享低频风场；
- 主茎通过顶点着色器沿高度连续弯曲，叶片挂点、花托与花头同步位移；
- 叶片与叶柄使用弹簧/阻尼层级，产生相位滞后与轻微扭转；
- 花头独立 `headGroup`，相对主茎做小幅惯性滞后；
- 花瓣保持五层错峰开合，外轮先行、内轮跟随；
- `prefers-reduced-motion` 通过 `motionFactor` 降低风摆振幅；
- 露珠继续使用花瓣解析曲面锚定，随开合重新贴合。

## 6. 提示词

`effectDetails['peony-glow']` 升级为 `v2.0`，section 调整为：

1. 创作意图
2. 视觉构图
3. 物体解剖
4. 材质与光照
5. 物理与动态
6. 取景与性能

约束新增：

- 叶片必须通过可见叶柄连接主茎；
- 侧生花苞必须通过花梗连接叶腋；
- 茎叶运动必须来自共享风场与弹簧/阻尼层级；
- 画布比例变化必须通过相机取景适配。

## 7. 验收

- [x] 花冠近景保持原视觉重心；
- [x] 新增植株全景预设；
- [x] 叶片、叶柄、叶轴、侧生花苞与 256 颗花药花粉颗粒可见；
- [x] 叶片风摆、花头惯性滞后与花瓣开合可同时运行；
- [x] 提示词与代码结构一致；
- [x] 程序化环境声可按作品切换 profile；
- [x] `npm run typecheck` / `npm run build` 通过。

## 8. 下一步

- 主茎骨骼分段/关节（当前为顶点着色器连续弯曲 + 花头独立滞后）；
- 花瓣穿插近似约束；
- 为不同作品继续细调环境声 profile；
- 将同一结构迁移到莲花、暮光花与花园花。
