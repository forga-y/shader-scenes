import * as THREE from 'three';
import {
  createAmbientHaze,
  createFallingMotes,
  createFireflies,
  createLightShafts,
  createMistBank,
  createNocturnalStage,
  createSoftGlow,
  createWaterMirror,
  createWaterSurface,
  type EffectLayer,
  type FallingMotesLayer,
  type FirefliesLayer,
  type WaterMirrorLayer,
} from '../../effects';
import { createStarField } from '../../rendering/particles/createStarField';
import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { TAU, clamp, easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { createSeededRandom } from '../../utils/random';
import { TREE_CAMERA_PRESETS, TREE_PALETTES, type TreePaletteSpec } from './config';
import { MEMORY_TREE_CAMERA_MOVE, createMemoryTreeCameraMove } from './cameraMove';
import {
  createCanopyMaterial,
  createCrownHazeMaterial,
  createFilamentMaterial,
  createSeedGlowMaterial,
  type CanopyUniforms,
  type FilamentUniforms,
  type SeedGlowUniforms,
} from './materials';
import { buildTree, sampleFoliage, type TreeSegment } from './treeGeometry';
import { sampleCrownField, sampleRootSeed } from './fieldSampling';
import { MEMORY_TREE_ISLAND, createIsland, islandHeight, type IslandResult } from './ground';
import { WILLOW_CONTOUR, WILLOW_ENVELOPE } from '../../subjects/flora/tree';

/**
 * 时间轴：30 秒循环，8 个镜头（每镜 3.75s = 64 BPM 4/4 一小节 / 96 BPM 3/4 两小节）。
 * 幕次与 `cameraMove.ts` 的 8 个镜头一一对应；叙事能量在最后一幕回到开场状态，
 * 循环点（1.0 → 0.0）在画面与声音上都无跳变。
 */
const TREE_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: 30,
  phases: [
    { id: 'establish', label: '静水定场', start: 0.0, end: 0.125 },
    { id: 'ember', label: '火种微距', start: 0.125, end: 0.25 },
    { id: 'ascend', label: '根脉上行', start: 0.25, end: 0.375 },
    { id: 'boughs', label: '枝桠穿行', start: 0.375, end: 0.5 },
    { id: 'under-crown', label: '冠下仰望', start: 0.5, end: 0.625 },
    { id: 'resonance', label: '冠层共鸣', start: 0.625, end: 0.75 },
    { id: 'hero', label: '英雄全景', start: 0.75, end: 0.875 },
    { id: 'mirror', label: '俯视水镜', start: 0.875, end: 1.0 },
  ],
};

/**
 * 记忆之树 · 根脉光流（Roots of Memory）。
 *
 * 概念（v6 叙事）：一棵由光构成的树，长在深夜的静水之上。开场**只有火种**——
 * 树完全沉在黑暗里，火种是画面唯一的亮源。随后火种把能量送出去：波前自根尖沿主干
 * 快速上行，火种在身后逐渐熄灭；光经过之处枝干逐段点亮，抵达冠梢后光叶自下而上
 * 燃起，整棵树炽亮如金，最终在水镜里映出倒影，又在终幕沉回火种，等待下一次醒来。
 *
 * 这是「场主体」，不是物理主体：它不需要树皮、木纹、PBR 或实体根系。
 * 柳树剪影只提供两件事——粒子云的包络与能量路径的宏观比例；
 * 递归枝干退成低亮度能量丝，只负责 aFlow 拓扑。
 *
 * 场景只做编排（docs/11 / docs/16）：
 * - 场主体着色器（能量丝 / 光叶 / 冠层雾 / 火种）在 `materials.ts`；
 * - 通用氛围层（水面、镜像倒影、光束、薄雾、柔光晕、氛围雾、飘落光粒、萤火）
 *   全部来自 `src/effects/` 的可复用图层，这里只负责参数、挂载位置与叙事包络。
 */
/**
 * 火种落点：在朝向主相机（+z 半侧）的岛面上，找一处离根系最远的空地。
 *
 * 火种必须**落在地上、根与根之间**：悬在半空会被读成"贴上去的一颗球"，
 * 压在根上会被根挡住。根系（v6.1）除了 9 条主根还有侧根与根须，只按主根方位角
 * 找缝不够——一条侧根斜着扫过来就会从火种上压过去。这里直接对全部根段采样
 * 求最小间隙，在半径 0.40–0.56 的环带里选间隙最大的候选点。
 */
function pickEmberSite(
  segments: readonly TreeSegment[],
  ground: (x: number, z: number) => number,
): { x: number; y: number; z: number } {
  const samples: { x: number; z: number; r: number }[] = [];
  for (const seg of segments) {
    if (!seg.root) continue;
    const r = Math.max(seg.r0, seg.r1);
    samples.push({ x: seg.a.x, z: seg.a.z, r });
    samples.push({ x: (seg.a.x + seg.b.x) * 0.5, z: (seg.a.z + seg.b.z) * 0.5, r });
    samples.push({ x: seg.b.x, z: seg.b.z, r });
  }
  let best = { x: 0, z: 0.46 };
  let bestScore = -Infinity;
  const targetRadius = 0.46;
  for (let deg = 18; deg <= 162; deg += 3) {
    const a = (deg * Math.PI) / 180;
    for (let radius = 0.4; radius <= 0.56; radius += 0.02) {
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      let clearance = Infinity;
      for (const s of samples) {
        const d = Math.hypot(x - s.x, z - s.z) - s.r;
        if (d < clearance) clearance = d;
      }
      // 离根越远越好；同时偏好贴近目标半径（火种要在根颈附近、不是岛边）
      const score = clearance - 0.25 * Math.abs(radius - targetRadius);
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return { x: best.x, y: ground(best.x, best.z) + 0.04, z: best.z };
}

export class MemoryTreeEffect implements SceneModule {
  public readonly id = 'memory-tree';

  private context: SceneContext | null = null;
  private root: THREE.Group | null = null;

  // 场主体图层（属于这棵树本身）
  private filamentUniforms: FilamentUniforms | null = null;
  private canopyUniforms: CanopyUniforms | null = null;
  private canopyPoints: THREE.Points | null = null;
  private fieldUniforms: CanopyUniforms | null = null;
  private fieldPoints: THREE.Points | null = null;
  private seedUniforms: SeedGlowUniforms | null = null;
  private seedPoints: THREE.Points | null = null;
  /** 小岛：树与火种的落脚点（不透明剪影体，埋进土里的根由它遮住） */
  private island: IslandResult | null = null;
  /** 火种在 root 局部空间的位置（岛面之上、两根板根之间） */
  private readonly emberLocal = new THREE.Vector3(0, 0.12, 0.3);

  // 可复用氛围图层（effects/）
  private water: EffectLayer<THREE.Mesh> | null = null;
  private mist: EffectLayer<THREE.Mesh> | null = null;
  private shafts: EffectLayer<THREE.Mesh> | null = null;
  private glow: EffectLayer<THREE.Mesh> | null = null;
  private emberGlow: EffectLayer<THREE.Mesh> | null = null;
  private haze: EffectLayer<THREE.Points> | null = null;
  private leaves: FallingMotesLayer | null = null;
  private fireflies: FirefliesLayer | null = null;
  private mirror: WaterMirrorLayer | null = null;
  private stage: ReturnType<typeof createNocturnalStage> | null = null;

  /** 镜像面（世界 y）：取小岛的水线高度（`MEMORY_TREE_ISLAND.waterY`） */
  private waterY = MEMORY_TREE_ISLAND.waterY;
  /** 倒影能量倍率（docs/15 §10.2：0.42 接近本体 40% 上限，不抢英雄帧） */
  private readonly mirrorEnergy = 0.42;
  /** 倒影纵深压缩：+9° 俯角机位下 1:1 镜像的冠层倒影会落到画幅之外 */
  private readonly mirrorCompress = 0.34;
  /** 大气透视参照点（与 getSubjectFrame 的 target 一致） */
  private readonly subjectCenter = new THREE.Vector3(0, 2.55, 0);
  /** 软件光栅下关闭镜像倒影 / 飘落光粒 / 月光束 / 薄雾 */
  private lowPower = false;
  /** 分镜：S2 微距的注视点跟随实际火种落点（init 里生成） */
  private cameraMove: CameraMove = MEMORY_TREE_CAMERA_MOVE;

  private activePalette: TreePaletteSpec = TREE_PALETTES[0];
  private motionAmplitude = 0.72;
  private lightEnergy = 0.95;
  private motionFactor = 1.0;

  public init(context: SceneContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.25 : 1.0;
    this.lowPower = context.isSoftwareGl;

    const palette = this.activePalette;
    const root = new THREE.Group();
    root.name = 'roots-of-memory-procedural-tree';
    this.root = root;

    // ---- 背景与雾：先定基调，几何再往上长 ----
    context.setBackground(palette.bgColor);
    context.setFog(palette.fogColor, 0.022);

    // 星空压到 360 颗：背景噪点会和冠层争夺注意力，树冠就不再是画面里最密的区域。
    root.add(createStarField(360, 24, 96));

    // ---- 体积氛围雾：把悬浮的树"坐"进空间里（effects/atmosphere/ambientHaze） ----
    this.haze = createAmbientHaze({
      color: palette.glowColor,
      count: 220,
      center: [0, 2.4, 0],
      radius: 6.2,
      squash: 0.85,
      stretch: 1.1,
      seed: 7719,
    });
    root.add(this.haze.object);

    // ---- 小岛：先有地，树才有地方落脚（ground.ts） ----
    // 岛是不透明剪影体：根贴着坡面走、末段埋进土里（被岛体遮住），
    // 火种落在地面上，暖光有东西可照——树"长在地上"而不是"浮在水上"。
    const island = createIsland();
    this.island = island;
    root.add(island.mesh);
    this.waterY = MEMORY_TREE_ISLAND.waterY;

    // ---- 枝干 ----
    // 形体原型为柳树剪影：短裸干、宽 vase 冠、密集细枝梢。
    // "火树银花"的视觉重心在末梢粒子，不在粗干或根系。
    const tree = buildTree({
      seed: 20261214,
      trunkHeight: 2.3,
      trunkRadius: 0.24,
      crownRadius: 3.05,
      crownTop: 6.5,
      rootRadius: 0.85,
      // 侧根代数：主根 → 侧根 → 根须（微距里近处能看到根须抓地）
      rootDepth: 2,
      limbCount: 9,
      branchDepth: 6,
      // 12 边：9 边截面在近景（贴干上行）能数出棱线，圆柱感不成立
      radialSegments: 12,
      // 弹性相似律 r ∝ L^1.5：长度比 0.76 → 半径比 0.66。
      // 这两个数必须**解耦**，否则末梢会变成等粗橡胶软管。
      childLengthRatio: 0.76,
      childRadiusRatio: 0.66,
      // 地面高度：根系必须贴着岛面走并埋入土里
      ground: (x, z) => islandHeight(x, z),
    });

    // ---- 火种落点：岛面上离根系最远的那处空地 ----
    const emberSite = pickEmberSite(tree.segments, (x, z) => islandHeight(x, z));
    this.emberLocal.set(emberSite.x, emberSite.y, emberSite.z);
    // S2 火种微距的注视点跟着火种走（根系换了之后火种落点会变）
    this.cameraMove = createMemoryTreeCameraMove(emberSite);

    const filament = createFilamentMaterial({
      veinColor: palette.veinColor,
      rootColor: palette.rootColor,
      pulseColor: palette.leafColorA,
    });
    this.filamentUniforms = filament.uniforms;
    // 火种照明用物体空间坐标（倒影里的暖光自动落在镜像火种上）
    this.filamentUniforms.uEmberPos.value.copy(this.emberLocal);

    const filamentMesh = new THREE.Mesh(tree.geometry, filament.material);
    filamentMesh.name = 'memory-tree-energy-filaments';
    root.add(filamentMesh);

    // ---- 光叶：沿细枝散布（不是撒在末梢点上） ----
    const canopyRandom = createSeededRandom(8821);
    const canopy = sampleFoliage(tree.segments, canopyRandom, {
      // 团块门控的平均接受率只有约 0.10（团内满密度、空隙 10%），
      // 所以密度要给到 300，最终才是约 1.5 万枚光叶。
      density: 300,
      jitter: 0.2,
      maxTwigRadius: 0.032,
      minHeight: 0.95,
      rampHeight: 2.6,
    });
    const canopyGeometry = new THREE.BufferGeometry();
    canopyGeometry.setAttribute('position', new THREE.BufferAttribute(canopy.positions, 3));
    canopyGeometry.setAttribute('aPhase', new THREE.BufferAttribute(canopy.phases, 1));
    canopyGeometry.setAttribute('aFlow', new THREE.BufferAttribute(canopy.flows, 1));
    canopyGeometry.setAttribute('aSize', new THREE.BufferAttribute(canopy.sizes, 1));
    canopyGeometry.setAttribute('aTier', new THREE.BufferAttribute(canopy.tiers, 1));
    canopyGeometry.computeBoundingSphere();

    const canopyMat = createCanopyMaterial({
      leafColor: palette.leafColorA,
      accentColor: palette.leafColorB,
    });
    this.canopyUniforms = canopyMat.uniforms;
    this.canopyPoints = new THREE.Points(canopyGeometry, canopyMat.material);
    this.canopyPoints.frustumCulled = false;
    root.add(this.canopyPoints);

    // ---- 轮廓场：体积层 ----
    // 体积不是从枝条抖动出来的，而是直接由柳树剪影包络约束。
    const fieldRandom = createSeededRandom(4417);
    const crownTopY = tree.bounds.max.y;
    const crownHalfWidth = Math.max(Math.abs(tree.bounds.min.x), Math.abs(tree.bounds.max.x));
    const field = sampleCrownField({
      contour: WILLOW_CONTOUR,
      count: 9000,
      baseY: 2.3,
      topY: crownTopY,
      halfWidth: crownHalfWidth,
      depth: 1.5,
      random: fieldRandom,
    });
    const fieldGeometry = new THREE.BufferGeometry();
    fieldGeometry.setAttribute('position', new THREE.BufferAttribute(field.positions, 3));
    fieldGeometry.setAttribute('aPhase', new THREE.BufferAttribute(field.phases, 1));
    fieldGeometry.setAttribute('aFlow', new THREE.BufferAttribute(field.flows, 1));
    fieldGeometry.computeBoundingSphere();

    const fieldMat = createCrownHazeMaterial({
      leafColor: palette.glowColor,
      accentColor: palette.glowColor,
    });
    this.fieldUniforms = fieldMat.uniforms;
    this.fieldPoints = new THREE.Points(fieldGeometry, fieldMat.material);
    this.fieldPoints.frustumCulled = false;
    root.add(this.fieldPoints);

    // ---- 根部能量种子：开场与收束的焦点 ----
    // 火种是**落在洲面上、夹在两根板根之间**的一小堆炭，不是挂在树前的一颗绒球：
    // 扁而宽（半径 0.11 / 高 0.06），核心密、外缘疏（见 sampleRootSeed）——
    // v5 之前是细高的一柱（半径 0.08 / 高 0.13），微距里读成一支"仙女棒"。
    // 它的暖光由能量丝的 uEmberGlow 项与洲体着色器真正照到根、主干基部与地面。
    const seedRandom = createSeededRandom(2027);
    const seed = sampleRootSeed({
      count: 150,
      baseY: -0.005,
      radius: 0.11,
      height: 0.06,
      random: seedRandom,
    });
    const seedGeometry = new THREE.BufferGeometry();
    seedGeometry.setAttribute('position', new THREE.BufferAttribute(seed.positions, 3));
    seedGeometry.setAttribute('aPhase', new THREE.BufferAttribute(seed.phases, 1));
    seedGeometry.setAttribute('aFlow', new THREE.BufferAttribute(seed.flows, 1));
    seedGeometry.translate(this.emberLocal.x, this.emberLocal.y, this.emberLocal.z);
    seedGeometry.computeBoundingSphere();

    const seedMat = createSeedGlowMaterial({
      color: palette.leafColorA,
    });
    this.seedUniforms = seedMat.uniforms;
    this.seedPoints = new THREE.Points(seedGeometry, seedMat.material);
    this.seedPoints.frustumCulled = false;
    root.add(this.seedPoints);

    // ---- 浮游萤火：冠层周围 + 水面浮尘（effects/particles/fireflies） ----
    // 低配环境减量保留：微距与英雄帧里"空气在流动"主要靠它。
    this.fireflies = createFireflies({
      color: palette.leafColorA,
      accentColor: palette.leafColorB,
      count: this.lowPower ? 90 : 240,
      center: [0, 3.6, 0],
      radius: 3.4,
      height: 3.2,
      lowFraction: 0.28,
      lowY: this.waterY + 0.22,
      lowRadius: 4.4,
      lowRise: 1.1,
      size: 1,
      intensity: 0.85,
      seed: 9311,
    });
    root.add(this.fireflies.object);

    // ---- 飘落的光粒（effects/particles/fallingMotes） ----
    // 位置完全由时间轴进度解析求值：拖动进度条，落叶跟着走，seek 无跳变。
    if (!this.lowPower) {
      this.leaves = createFallingMotes({
        color: palette.leafColorA,
        accentColor: palette.leafColorB,
        count: 300,
        topY: [4.2, 5.4],
        radius: 2.5,
        fallDistance: 4.2,
        sway: 0.34,
        size: 8.5,
        seed: 6653,
      });
      root.add(this.leaves.object);
    }

    // ---- 镜像倒影（effects/atmosphere/waterMirror） ----
    // 把发光体克隆一份沿水面翻转、压缩纵深、共享 uniform、向深处渐隐。
    if (!this.lowPower && this.fireflies) {
      const fireflyMaterial = this.fireflies.object.material as THREE.ShaderMaterial;
      this.mirror = createWaterMirror({
        waterY: this.waterY,
        compress: this.mirrorCompress,
        energy: this.mirrorEnergy,
        name: 'memory-tree-mirror',
        sources: [
          { geometry: tree.geometry, material: filament.material, kind: 'mesh', flipSide: true },
          { geometry: canopyGeometry, material: canopyMat.material, kind: 'points' },
          { geometry: fieldGeometry, material: fieldMat.material, kind: 'points' },
          { geometry: seedGeometry, material: seedMat.material, kind: 'points' },
          { geometry: this.fireflies.object.geometry, material: fireflyMaterial, kind: 'points' },
        ],
      });
      root.add(this.mirror.object);
    }

    context.scene.add(root);
    context.disposables.trackObject(root);

    // ---- 水面：水平面片 + 池光 + 环岸光晕 + 掠射光泽 + 涟漪环（effects/atmosphere/waterSurface） ----
    // 环岸光晕贴着洲岸（同一组起伏系数）把洲"放"在水上；掠射光泽让远处水面接住夜色，
    // 低机位远景里才有一条可读的水平面，而不是黑场里悬着一座洲。
    this.water = createWaterSurface({
      color: palette.glowColor,
      waterY: this.waterY,
      radius: 16,
      ripples: 3,
      poolCenter: [0, 0],
      poolFalloff: 0.16,
      shore: { radius: MEMORY_TREE_ISLAND.radius, width: 1.15, wobble: true },
      sheen: 0.6,
      name: 'memory-tree-water-plane',
    });
    context.scene.add(this.water.object);
    context.disposables.trackObject(this.water.object);

    // ---- 低空薄雾：贴着水面的漂移雾带（effects/atmosphere/mistBank） ----
    if (!this.lowPower) {
      this.mist = createMistBank({
        color: palette.glowColor,
        y: this.waterY + 0.14,
        radius: 16,
        density: 0.22,
        beltFalloff: 0.055,
        stretch: 1,
        name: 'memory-tree-mist',
      });
      context.scene.add(this.mist.object);
      context.disposables.trackObject(this.mist.object);
    }

    // ---- 基部柔光晕：开场焦点 + 让树有"地面"（effects/atmosphere/softGlow） ----
    // 有了岛之后，这层冷光退到岛面以上、树后方的空气里：它托的是"树坐进夜色"，
    // 不再假装是地面（地面已经是岛体本身）。
    this.glow = createSoftGlow({
      color: palette.glowColor,
      scale: [8.6, 3.0],
      position: [0, 1.15, -1.3],
      name: 'memory-tree-base-glow',
    });
    context.scene.add(this.glow.object);
    context.disposables.trackObject(this.glow.object);

    // ---- 火种暖晕：火种自己的光，照亮它所在的那一小片空气 ----
    // 冷色基部柔光是"树坐进夜色"的托底，这层暖晕才是开场真正的焦点：
    // 暖色、圆形、尺寸只比火种大一圈，不参与镜像（倒影由火种点与暖光丝负责）。
    this.emberGlow = createSoftGlow({
      color: palette.leafColorA,
      scale: [1.5, 1.4],
      position: [this.emberLocal.x, this.emberLocal.y + 0.1, this.emberLocal.z],
      flatten: 1.0,
      coreFalloff: 5.5,
      // 面片穿过洲面：关掉深度测试，否则洲面会在暖晕里切出一条直线接缝
      depthTest: false,
      name: 'memory-tree-ember-glow',
    });
    context.scene.add(this.emberGlow.object);
    context.disposables.trackObject(this.emberGlow.object);

    // ---- 方向光束：月光带 + 月晕（effects/atmosphere/lightShafts） ----
    // 放在主体之后（右上），给出"光从右上来"的暗示。软件光栅下关闭。
    if (!this.lowPower) {
      this.shafts = createLightShafts({
        color: 0x9fd4e6,
        energy: 0.055,
        position: [7, 5, -13],
        scale: [34, 24],
        slope: 0.42,
        halo: true,
        name: 'memory-tree-moon-shafts',
      });
      context.scene.add(this.shafts.object);
      context.disposables.trackObject(this.shafts.object);
    }

    // ---- 效果：夜景舞台 ----
    // 深青蓝背景光池把树冠从黑暗里托出，空气薄雾与景深尘埃让画面有前后层次。
    const stage = createNocturnalStage({
      poolColor: '#14405a',
      outerColor: '#02060a',
      topColor: '#06141d',
      // v6：背景光池 / 主光洗亮 / 光幕整体压低，把画面留给"暗底 + 高亮光"的强对比
      poolIntensity: 0.5,
      poolRadius: 0.66,
      keyWash: 0.32,
      // 光幕叠加在主体之上：强度减半，避免把金色火花与青蓝骨架一起洗白
      veilColor: '#6fc8e8',
      veilIntensity: 0.012,
      veilCone: 1.1,
      hazeBand: 0.4,
      hazeHeight: -0.55,
      // 尘埃退回"空气"：更少、更小、更冷、更暗，与暖金飘落光粒明确区分。
      dustCount: 120,
      dustRadius: [1.4, 6.2],
      dustHeight: [-0.6, 5.6],
      dustFocus: 10.2,
      dustAperture: 1.4,
      dustBaseSize: 2.2,
      dustIntensity: 0.26,
      dustCoolColor: '#b9dceb',
      focusTarget: [0, 2.6, 0],
      // 泛光：阈值压低、强度提高，让"非常亮"的亮部真正晕开，而不是整画面泛灰
      bloom: { strength: 0.78, radius: 0.66, threshold: 0.60 },
      exposure: 1.03,
      fog: { color: '#06161c', density: 0.022 },
      grade: {
        vignette: 0.52,
        grain: 0.04,
        contrast: 0.34,
        lift: 0.015,
        saturation: 1.12,
        shadowTint: '#123842',
        highlightTint: '#fff2dc',
      },
    });
    this.stage = stage;
    stage.attach({
      scene: context.scene,
      camera: context.camera,
      renderer: context.renderer,
      isSoftwareGl: context.isSoftwareGl,
      keyDirection: context.lighting.keyDirection,
      post: context,
    });
    context.setBackground(palette.bgColor);
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return TREE_TIMELINE_SPEC;
  }

  public getCameraMove(): CameraMove {
    return this.cameraMove;
  }

  /**
   * 主体取景框：**必须声明**，否则共享相机不知道要把什么装进画面。
   * 取景比例来自真实柳树轮廓：全高 / 全宽 = height / (2 * halfWidth)。
   */
  public getSubjectFrame(): SubjectFrame {
    const aspect = WILLOW_ENVELOPE.height / (2 * WILLOW_ENVELOPE.halfWidth);
    const halfHeight = 3.35;
    const halfWidth = halfHeight / aspect;
    return {
      target: [0, 2.55, 0],
      halfWidth,
      halfHeight,
      padding: 1.06,
      portrait: {
        target: [0, 2.65, 0],
        halfWidth: halfWidth * 1.15,
        halfHeight: halfHeight * 1.06,
        padding: 1.05,
      },
    };
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.root || !this.filamentUniforms || !this.canopyUniforms) return;

    const duration = TREE_TIMELINE_SPEC.duration;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const cycle = progress * TAU;
    const m = this.motionAmplitude * this.motionFactor;

    // ---- 叙事包络（v6：只有火种 → 能量沿主干快速上行、火种熄灭 → 自下而上点亮全树） ----
    // 30s 八镜头里，所有包络在 progress = 0 与 1 处同值（只有火种），循环无缝：
    //   S1 0–0.125      静水定场：画面里只有火种（与它照亮的洲面、根弧），树完全沉在黑暗里
    //   S2 0.125–0.25   火种微距：火种先亮一下把能量送出去，波前自根尖出发慢慢爬上根颈，火种随之逐渐熄灭
    //   S3 0.25–0.375   根脉上行：波前加速——沿主干一路上冲、掠过主枝、直抵冠梢，身后留下炽亮的枝干
    //   S4 0.375–0.5    枝桠穿行：波前收束在冠梢，光叶自下而上逐步点亮
    //   S5 0.5–0.625    冠下仰望：整片冠层已亮
    //   S6 0.625–0.75   冠层共鸣峰值
    //   S7 0.75–0.875   英雄全景
    //   S8 0.875–1.0    俯视水镜：全树熄灭，火种重新亮起，回到与 S1 同态
    const IGNITE_AT = 0.125;
    const FRONT_SPAN = 0.27; // 0.125→0.395：S2 末刚到根颈，S3 末掠过冠梢
    const frontRaw = clamp((progress - IGNITE_AT) / FRONT_SPAN, 0, 1);
    // 1.45 次幂 = "先蓄势、后加速"：S2 微距里火种先把能量送出去（波前沿根颈抬头、顺着主干
    // 升出画幅上缘），进入 S3 后像被点燃的引线一样一路冲上主枝与冠梢，S4 开头在冠梢收束。
    const front = Math.pow(frontRaw, 1.45);
    // 超过 1.0 才能把冠梢也扫完：litGate 在 head = 1.16 时全树为 1
    const pulseHead = front * 1.16;

    // 沉睡：S8 俯视水镜后半段，全树熄灭、火种重新亮起（与开场同态）
    const sleep = easeInOutCubic(clamp((progress - 0.875) / 0.125, 0, 1));
    // 全树"已醒"（uIgnite）：波前出发即醒来，S8 随 sleep 归零
    const awake = easeOutCubic(clamp(frontRaw / 0.06, 0, 1)) * (1 - sleep);
    // 冠层共鸣：S6 末 → S7 英雄帧达到峰值，S8 前段回落
    const resonance = phaseBell(progress, 0.66, 0.94) * (1 - sleep);
    // 冠层光叶：波前抵达枝梢之后才开始，自下而上逐步点亮（0.24→0.50，S4 内完成大半）
    const ignite = easeInOutCubic(clamp((progress - 0.24) / 0.26, 0, 1)) * (1 - sleep);
    // 体积雾略早于光叶半拍：先"发热"再显出光点
    const fieldIgnite = easeInOutCubic(clamp((progress - 0.22) / 0.28, 0, 1)) * (1 - sleep);
    // 火种：S1 满亮 → S2 随能量离开而逐渐熄灭（0.135→0.24，跨满整段微距）→ S8 后半段重新亮起
    const emberOut = 1 - easeInOutCubic(clamp((progress - 0.135) / 0.105, 0, 1));
    const seedFade = Math.max(emberOut, sleep);
    // 火种在把能量"送出去"的瞬间会亮一下（S2 开头）
    const emberFlare = 1 + 0.35 * phaseBell(progress, 0.125, 0.20);

    // 波前强度：出发即亮，抵达冠梢后交给逐步点亮的冠层（0.385→0.46 退场）
    const pulseStrength =
      easeOutCubic(clamp((progress - IGNITE_AT) / 0.02, 0, 1)) *
      (1 - easeInOutCubic(clamp((progress - 0.385) / 0.075, 0, 1))) *
      (1 - sleep) *
      (0.95 + 0.30 * resonance);

    const energy = this.lightEnergy * (0.88 + 0.22 * awake + 0.30 * resonance);

    // ---- 大气透视基准：相机到主体中心的距离 ----
    // 后枝比前枝暗 30–45% 是纵深的唯一来源（全场加法混合、不写深度）。
    // 低机位时主干会被压得太暗，所以低机位把强度调低、高机位放开。
    const camera = this.context?.camera;
    const centerDist = camera ? camera.position.distanceTo(this.subjectCenter) : 10;
    const lowAngle = camera ? clamp((1.6 - camera.position.y) / 4.0, 0, 1) : 0;
    const depthFade = lerp(0.45, 0.25, lowAngle);

    // ---- 能量丝：只负责路径与波前，不做任何物理受光 ----
    // 波前自根尖（flow 0）出发，沿主干→主枝→冠梢快速上行（pulseHead 0→1.16，
    // S2 末到主干顶、S3 末到冠梢）；头前保持全黑、头后由 litGate 留成炽亮的已点亮枝干。
    // 定场（S1）里 pulseHead = 0、uIgnite = 0、uFrost = 0：树完全不可见，画面只有火种。
    this.filamentUniforms.uEnergy.value = energy;
    this.filamentUniforms.uPulseHead.value = pulseHead;
    this.filamentUniforms.uPulseWidth.value = 0.062;
    this.filamentUniforms.uPulseStrength.value = pulseStrength;
    this.filamentUniforms.uIgnite.value = awake;
    this.filamentUniforms.uFrost.value = 0;
    this.filamentUniforms.uTime.value = elapsed;
    this.filamentUniforms.uCenterDist.value = centerDist;
    this.filamentUniforms.uDepthFade.value = depthFade;

    // ---- 光叶：沿细枝的高频火花 ----
    this.canopyUniforms.uTime.value = elapsed;
    this.canopyUniforms.uEnergy.value = energy * (1 + resonance * 0.22);
    this.canopyUniforms.uIgnite.value = ignite;
    this.canopyUniforms.uCenterDist.value = centerDist;
    this.canopyUniforms.uDepthFade.value = depthFade * 0.8;

    // ---- 轮廓场：由柳树包络约束的体积累积，先发热再显出光点 ----
    if (this.fieldUniforms) {
      this.fieldUniforms.uTime.value = elapsed;
      this.fieldUniforms.uEnergy.value = energy * (0.90 + resonance * 0.50);
      this.fieldUniforms.uIgnite.value = fieldIgnite;
      this.fieldUniforms.uCenterDist.value = centerDist;
      this.fieldUniforms.uDepthFade.value = depthFade * 0.8;
    }

    // ---- 根部种子：开场与收束时的唯一焦点（S2 开头把能量送出去时会亮一下） ----
    if (this.seedUniforms) {
      this.seedUniforms.uTime.value = elapsed;
      this.seedUniforms.uEnergy.value = energy * seedFade * emberFlare * 2.2;
    }
    // 火种同时是场景里的暖光源：照亮周围一圈根弧与主干基部
    const emberGlow = clamp(seedFade, 0, 1);
    this.filamentUniforms.uEmberGlow.value = emberGlow;
    // ---- 小岛：火种的暖光真的落在地面上（世界坐标，随 root 的轻微摆动更新） ----
    if (this.island && this.root) {
      this.root.updateMatrixWorld();
      this.island.uniforms.uEmberPos.value
        .copy(this.emberLocal)
        .applyMatrix4(this.root.matrixWorld);
      this.island.uniforms.uEmberGlow.value =
        emberGlow * emberFlare * (0.88 + 0.12 * Math.sin(elapsed * 2.1));
    }

    // ---- 飘落的光粒：只在冠层点亮后出现，强度随共鸣提升 ----
    if (this.leaves) {
      const leafGate = clamp((ignite - 0.45) / 0.55, 0, 1);
      this.leaves.update({
        elapsed,
        progress,
        energy: leafGate * (0.55 + 0.85 * resonance) * energy,
      });
    }

    // ---- 浮游萤火：全程存在，随醒来与共鸣增亮（S1 压到最低，让火种成为唯一焦点） ----
    if (this.fireflies) {
      this.fireflies.update({
        elapsed,
        progress,
        energy: (0.14 + 0.34 * awake + 0.55 * resonance) * lerp(0.7, 1.0, this.motionFactor),
      });
    }

    // ---- 水面：池光 + 环岸光晕 + 掠射光泽 + 周期涟漪环 ----
    // S1 略微收一点冷光，让火种的暖光成为绝对焦点；醒来后水面恢复亮度。
    if (this.water) {
      this.water.update({ elapsed, progress, energy: 0.42 + 0.14 * seedFade + 0.16 * resonance });
    }

    // ---- 低空薄雾：随火种与共鸣略微增厚 ----
    if (this.mist) {
      this.mist.update({ elapsed, progress, energy: 0.42 + 0.16 * seedFade + 0.22 * resonance });
    }

    // ---- 基部柔光晕：冷色托底压到很低，避免把背景洗成灰蓝、吃掉对比 ----
    if (this.glow) {
      this.glow.update({
        elapsed,
        progress,
        camera: camera ?? undefined,
        energy:
          (0.04 + 0.10 * seedFade + 0.06 * resonance) * lerp(0.7, 1.0, awake),
      });
    }
    // ---- 火种暖晕：只在火种亮着的时候出现，随呼吸轻微起伏；送出能量时亮一下 ----
    if (this.emberGlow) {
      const emberBreath = 0.88 + 0.12 * Math.sin(elapsed * 2.1);
      this.emberGlow.update({
        elapsed,
        progress,
        camera: camera ?? undefined,
        energy: seedFade * emberBreath * emberFlare * 0.8 * (0.8 + 0.2 * resonance),
      });
    }

    // ---- 月光束与月晕：极淡的方向感，强度跟随整体能量（压低以保持暗部干净） ----
    if (this.shafts) {
      this.shafts.update({ elapsed, progress, energy: 0.62 + 0.3 * resonance });
    }

    // ---- 体积氛围雾：压低，别把黑场洗成灰蓝 ----
    if (this.haze) {
      this.haze.update({ elapsed, progress, energy: 0.30 + 0.38 * resonance });
    }

    // ---- 舞台：尘埃亮度跟随火种与冠层共鸣 ----
    if (this.stage) {
      this.stage.update({
        elapsed,
        delta: 0,
        progress,
        reducedMotion: this.motionFactor < 1,
      });
      this.stage.setParam('dustLevel', 0.30 + 0.30 * seedFade + 0.40 * resonance);
    }

    // ---- 整体呼吸：极轻，避免整棵树像被风吹的塑料模型（整数倍频保证循环无缝） ----
    this.root.rotation.y = Math.sin(cycle) * 0.022 * m;
    this.root.rotation.z = Math.cos(cycle) * 0.008 * m;
    if (this.canopyPoints) {
      this.canopyPoints.rotation.y = Math.sin(cycle * 2) * 0.018 * m;
    }
    if (this.fieldPoints) {
      this.fieldPoints.rotation.y = Math.sin(cycle * 2) * 0.018 * m;
    }
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'motionAmplitude':
        this.motionAmplitude = value;
        break;
      case 'lightEnergy':
        this.lightEnergy = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = TREE_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.filamentUniforms?.uVeinColor.value.setHex(found.veinColor);
    this.filamentUniforms?.uRootColor.value.setHex(found.rootColor);
    this.filamentUniforms?.uPulseColor.value.setHex(found.leafColorA);
    this.canopyUniforms?.uLeafColor.value.setHex(found.leafColorA);
    this.canopyUniforms?.uAccentColor.value.setHex(found.leafColorB);
    this.fieldUniforms?.uLeafColor.value.setHex(found.glowColor);
    this.fieldUniforms?.uAccentColor.value.setHex(found.glowColor);
    this.seedUniforms?.uColor.value.setHex(found.leafColorA);
    // 岛面被火种照亮的那片暖光跟随配色
    this.island?.uniforms.uEmberColor.value.setHex(found.leafColorA);

    // 氛围层配色统一从这里下发
    this.water?.setColor?.(found.glowColor);
    this.mist?.setColor?.(found.glowColor);
    this.glow?.setColor?.(found.glowColor);
    this.emberGlow?.setColor?.(found.leafColorA);
    this.haze?.setColor?.(found.glowColor);
    this.leaves?.setColors(found.leafColorA, found.leafColorB);
    this.fireflies?.setColors(found.leafColorA, found.leafColorB);

    this.context?.setBackground(found.bgColor);
    this.context?.setFog(found.fogColor, 0.022);
  }

  public getCameraPresets() {
    return TREE_CAMERA_PRESETS;
  }

  public dispose(): void {
    const scene = this.context?.scene;
    if (scene) {
      if (this.root) scene.remove(this.root);
      if (this.water) scene.remove(this.water.object);
      if (this.mist) scene.remove(this.mist.object);
      if (this.shafts) scene.remove(this.shafts.object);
      if (this.glow) scene.remove(this.glow.object);
      if (this.emberGlow) scene.remove(this.emberGlow.object);
    }
    // 场景直挂图层自己管理几何与材质
    this.water?.dispose();
    this.mist?.dispose();
    this.shafts?.dispose();
    this.glow?.dispose();
    this.emberGlow?.dispose();
    // 根节点下的图层与场主体统一释放
    this.haze?.dispose();
    this.leaves?.dispose();
    this.fireflies?.dispose();
    this.mirror?.dispose();
    this.root?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else if (material) (material as THREE.Material).dispose();
    });
    this.stage?.dispose();
    this.root = null;
    this.filamentUniforms = null;
    this.canopyUniforms = null;
    this.canopyPoints = null;
    this.fieldUniforms = null;
    this.fieldPoints = null;
    this.seedUniforms = null;
    this.seedPoints = null;
    this.island = null;
    this.water = null;
    this.mist = null;
    this.shafts = null;
    this.glow = null;
    this.emberGlow = null;
    this.haze = null;
    this.leaves = null;
    this.fireflies = null;
    this.mirror = null;
    this.stage = null;
    this.context = null;
  }
}

export function createMemoryTreeEffect(): SceneModule {
  return new MemoryTreeEffect();
}
