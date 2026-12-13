# 新增效果扩展开发指南

本工程采用**共享渲染内核 + 插件式效果注册**架构，新增任意 3D 或 GLSL 视觉实验无需改动 `src/engine/` 或控制栏 UI 代码。

---

## 1. 标准六步接入流程

### Step 1：先想清楚“物体”还是“效果”

**判据：描述“东西长什么样”的进 `src/subjects/`；描述“这一刻怎么被看见”的进 `src/effects/`。**
详见 [`docs/11-subject-library-architecture.md`](11-subject-library-architecture.md)。

- 如果这次要用的东西已经存在（牡丹、露珠、花粉…），直接 `import` 物体库，**不要复制几何代码**。
- 如果是一个新物种，在 `src/subjects/flora/<species>/` 建目录：
  `index.ts`（`create<Species>Subject`）、`morphology.ts`（纯数据）、`palette.ts`、`materials/`。
- 效果目录本身**不应该出现 `objects/` 或 `materials/`** —— 出现就说明有东西该下沉。

### Step 2：创建效果目录
在 `src/effects/` 下新建效果子目录（例如 `src/effects/sakura-rain/`），只放编排相关代码：
- `config.ts`：默认参数、滑块 Schema（`EffectParamSchema[]`）、配色方案（可 `extends` 物体配色）、相机预设。
- `index.ts`：导出实现 `EffectModule` 接口的主类及工厂函数，负责组装物体 + 布光 + 后处理 + 时间轴。

### Step 3：实现 `EffectModule` 生命周期契约（支持异步采样）
```ts
import type { EffectContext, EffectModule, EffectParamValue } from '../../types/effect';

export class CustomEffect implements EffectModule {
  public readonly id = 'custom-effect';
  private context: EffectContext | null = null;

  public async init(context: EffectContext): Promise<void> {
    this.context = context;
    const motionFactor = context.reducedMotion ? 0.25 : 1.0;

    // 1. 可选：异步调用 src/sources/image/sampleImageToPoints() 或直接复用 src/rendering/ 原语
    // 2. 构建网格并添加到 context.scene
    // 3. 使用 context.disposables.trackObject(root) 托管显存清理
    // 4. 若有非 Three.js 资源（定时器、事件监听等），使用 context.disposables.defer(() => ...)
    // 5. 按需通过 context.setBloom({...}) 校准泛光参数
  }

  public getTimelineSpec() {
    return {
      duration: 12,
      phases: [
        { id: 'gather', label: '聚能入场', start: 0.0, end: 0.28 },
        { id: 'bloom', label: '主态演化', start: 0.28, end: 0.7 },
        { id: 'peak', label: '巅峰脉冲', start: 0.7, end: 0.88 },
        { id: 'settle', label: '归静回环', start: 0.88, end: 1.0 },
      ],
    };
  }

  public update(elapsed: number, _delta: number, timeline?: import('../../types/effect').TimelineSnapshot): void {
    // 优先使用 timeline.progress (0..1) 编写缓动与阶段包络，保证进度条拖拽与循环首尾衔接顺滑
    // 请勿在此处 new Vector3/Matrix4，避免 GC 抖动
  }

  public setParam(key: string, value: EffectParamValue): void {
    // 响应底部控制坞滑块变更
  }

  public applyPalette(paletteId: string): void {
    // 响应底部配色切换（可选）
  }

  public getCameraPresets() {
    return [/* CameraPreset[] */];
  }

  public dispose(): void {
    // 从 context.scene 移除根节点并清空引用；GPU 与 defer 清理栈由引擎按 LIFO 逆序自动执行
    this.context = null;
  }
}
```

### Step 4：声明主体取景（推荐）
如果作品的构图需要随画布比例自适应，实现可选的 `getSubjectFrame()`，只声明主体范围，不要在 resize 回调里缩放物体：

```ts
public getSubjectFrame() {
  return {
    target: [0, 0.4, 0] as [number, number, number],
    halfWidth: 2.4,
    halfHeight: 1.6,
    padding: 1.04,
  };
}
```

相机预设可标记 `framing: 'contain'`（完整容纳主体）或 `'none'`（保留微距/局部裁切）。共享 `CameraController` 会按画布宽高比重新计算距离；用户手动拖拽或缩放后不会被强制夺取镜头。

### Step 5：注册到通用入口
打开 `src/registry/effectsRegistry.ts`，在 `EFFECTS_REGISTRY` 数组中追加一条配置：
- 提供 `id`、`title`、`category`（如 `'botanical' | 'particles' | 'shader' | 'optics'`）、`coverImage`、`palettes`、`params`、`defaultCameraPresetId`。
- 通过动态 `load: () => import('../effects/your-effect').then(m => m.createYourEffect())` 实现代码按需分包加载。
- 在文件顶部 `import { EFFECT_DETAILS } from './effectDetails';`，并挂载 `detail: EFFECT_DETAILS['your-effect']`，把理解层内容接入详情页。

### Step 6：补齐详情与生成提示词
在 `src/registry/effectDetails.ts` 新增与作品 id 同名的条目，至少回答“为什么这样创作”和“如何让生成流程复现它”：

```ts
'your-effect': {
  statement: [
    '作品母题、视觉重心与整体气质。',
    '它与共享渲染内核、时间轴或交互之间的关系。',
  ],
  prompt: {
    version: 'v1.0',
    summary: '一句话描述最终要生成的画面。',
    sections: [
      { label: '创作意图', content: '……' },
      { label: '视觉构图', content: '……' },
      { label: '材质与光照', content: '……' },
      { label: '动态与交互', content: '……' },
    ],
    constraints: [
      '程序化生成边界：不使用外部模型或贴图。',
      '性能预算：合批、单 Draw Call 或降级路径。',
      '资源释放：切换场景时必须完整清理。',
    ],
  },
}
```

`EFFECT_DETAILS` 整体由 `satisfies Record<string, EffectDetail>` 约束，新增条目会立即接受类型检查。

完成后，**首页网格 / 列表、分类筛选器、作品详情、顶部序号切换器及底部控制栏滑块**将全部自动生效。首页卡片只显示发现所需信息；创作陈述与提示词只在详情页呈现，避免信息层级倒置。

---

## 2. 跨效果复用的公共原语库与实验沙盒

1. **`src/sources/` 数据、模型与几何构造源**：
   - `image/sampleImageToPoints.ts`：离线 Canvas 2D 采样灰度/色彩线稿生成三维浮雕点云坐标。
   - `models/loadNormalizedGltf.ts`：标准 GLB / GLTF 异步加载器与包围盒归一化封装。
   - `svg/sampleSvgToCurves.ts`：`SVGLoader` 线稿解析为居中 `CatmullRomCurve3` 三维曲线簇。
   - `procedural/botanical/`：跨花种共享的植物框架——参数化花瓣曲面（`petalProfile.ts`）、参数化小叶曲面（`leafProfile.ts`）、形态数据契约（`flowerSpec.ts`）、通用装配器与材质注入契约（`buildFlower.ts`）、共享高度场贴图管线（`heightFieldTextures.ts`）。新增一种花只需要再写一份 `FlowerMorphology` + 一套材质套件。
   - `procedural/createPetalGeometry.ts`：旧花瓣 API 的兼容门面（`crystal-lotus` 等仍在使用），新代码请走 `procedural/botanical/`。
   - `procedural/createVascularPetalGeometry.ts`：通用维管花瓣曲面生成器。
   - `procedural/createVesselGeometry.ts`：通用车削器皿 `LatheGeometry` 轮廓构造器。
2. **`src/rendering/` 视觉原语**：
   - `materials/createGlassVesselMaterial.ts`：带 GLSL 菲涅尔边缘光的琉璃/玉瓷物理材质工厂。
   - `shaders/glslNoise.ts`：公共 GLSL 3D Simplex Noise 与无散度 Curl Noise 块。
   - `particles/createParticleCloud.ts`：自定义 GLSL 软核光晕点云（含脉动与离散度驱动）。
   - `particles/createSparkleParticleSystem.ts`：GPU 喷泉抛体动力学、Curl 湍流、四芒星闪烁与距离散景（Depth Bokeh）粒子原语。
   - `particles/createStarField.ts`：背景景深星辰粒子场。
   - `trails/createParticleRibbonTrails.ts`：单 DrawCall 相机面向体积丝带拖尾原语（支持时间轴双向回溯）。
   - `beams/createBeam.ts`：基于 `CatmullRomCurve3` 的叠加光束与光丝生成器。
3. **`src/experiments/` 原型沙盒**：探索性的原型脚本放在此目录，**不准直接接入生产注册表**，验证成熟后再按 `EffectModule` 契约迁入 `src/effects/`。

---

## 3. 性能与兼容性基线

1. **零每帧内存分配**：循环内使用的临时向量、四元数与矩阵应声明在模块作用域（如 `const _vec3 = new THREE.Vector3()`）。
2. **大批量重复元素实例化与边界球计算**：同构物体超过 20 个时统一使用 `THREE.InstancedMesh`，并在更新矩阵后调用 `computeBoundingSphere()` 防止视角旋转时被错误视锥剔除；动态顶点膨胀的点云需设置 `frustumCulled = false`。
3. **软件光栅与高分屏保护**：渲染内核已自动将硬件 DPR 限幅在 `1.65`，并在软件光栅下关闭多通道 `UnrealBloom`；若使用了 `transmission` 或高开销片元效果，仍需读取 `context.isSoftwareGl` 提供轻量透明回退。
4. **控制栏遮挡规范**：全屏视口中心保持 100% 无遮挡，不向侧面添加悬浮面板，且不要在 WebGL 画布上方覆盖 CSS `backdrop-blur`。
