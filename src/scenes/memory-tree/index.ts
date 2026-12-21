import * as THREE from 'three';
import {
  createAmbientHaze,
  createContactRipples,
  createFireflies,
  createLightShafts,
  createMistBank,
  createNightHorizon,
  createNocturnalStage,
  createPointerMotes,
  createPointerRipples,
  createSoftGlow,
  createWaterMirror,
  createWaterSurface,
  type ContactRipplesLayer,
  type EffectLayer,
  type FirefliesLayer,
  type PointerMotesLayer,
  type PointerRipplesLayer,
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
  createTreeOccluderMaterial,
  type CanopyUniforms,
  type FilamentUniforms,
  type SeedGlowUniforms,
  type TreeOccluderUniforms,
} from './materials';
import { pickEmberSite, sampleRootSeed } from './fieldSampling';
import { MEMORY_TREE_ISLAND, createIsland, islandHeight, type IslandResult } from './ground';
import {
  WILLOW_ENVELOPE,
  WILLOW_TREE,
  createTreeSubject,
  type TreeSubject,
} from '../../subjects/flora/tree';
// 记忆瓶是唯一留在本场景的道具：信笺 = 记忆，语义与「记忆之树」一致。
// 宫灯与许愿牌属于许愿树（另开场景），subject 保留在 subjects/objects/，本场景不再编排。
import { createDriftBottleSubject, type DriftBottleSubject } from '../../subjects/objects';

/**
 * 时间轴：30 秒，8 个镜头（每镜 3.75s = 64 BPM 4/4 一小节 / 96 BPM 3/4 两小节）。
 * 幕次与 `cameraMove.ts` 的 8 个镜头一一对应。v7.7：默认单次播放，叙事在最后一幕
 * 保持「整树炽亮 + 倒影」的最终效果定格（不再熄灭回火种，那会被读成"重置"）；
 * 手动开启循环时 1.0 → 0.0 是一次干净的硬切（终帧全景 → 开场黑场）。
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
 * 记忆瓶摆放表（v7）：只留两个做点缀——水面太空时它们给水面一点"有人在"的痕迹，
 * 但不能抢树。位置/朝向/缩放/亮度系数：
 * - 近景左前：侧身对着英雄机位（瓶口朝 +X 偏 0.42 rad），瓶形可读；
 * - 远景右后：更小更暗，给水面纵深。
 * 数量刻意少：9 个成环的瓶子是上一版「许愿树」的配置，在记忆树里会抢走开场唯一的焦点。
 */
const MEMORY_TREE_BOTTLES: Array<{
  x: number;
  z: number;
  scale: number;
  yaw: number;
  energy: number;
}> = [
  { x: -2.35, z: 3.15, scale: 0.92, yaw: 0.42, energy: 1.0 },
  { x: 3.3, z: -1.8, scale: 0.78, yaw: -0.55, energy: 0.82 },
];

/**
 * 夜的纵深参数（v7.2）。月亮方位按分镜投影校核（与 `CameraController.samplePose` 同数学）：
 * 方位 170° / 仰角 8.5° 时——S1 起幅月亮落在画幅左侧 (585, 267)、落幅 (670, 209)，
 * 都在岩洲（x ≈ 830）的左上方；S7 英雄帧落在冠层右侧 (1197,104)→(1013,146)，
 * 离冠幅右缘约 200px；S4–S6 的近景与仰拍里它出画，不会抢主体。
 * 远岸峰高按机位高度标定：远层 9 / 近层 5（相对水面），在 S2 低机位（+0.41）与
 * S7（+3.1）下都高出地平线 2–5°，月亮方位留了垭口。
 */
const MEMORY_TREE_NIGHT = {
  moon: { azimuth: 170, elevation: 8.5, distance: 170, angularSize: 1.8, energy: 1.25, halo: 0.26 },
  farRadius: 82,
  skyHeight: 120,
  skyGlow: 0.34,
  ridges: [
    { radius: 74, height: 9, seed: 3.1, haze: 0.55, hazeHeight: 3.2, aerial: 0.1 },
    { radius: 58, height: 5, seed: 8.7, haze: 0.3, hazeHeight: 1.8, aerial: 0.02 },
  ],
} as const;

/**
 * 记忆之树 · 根脉光流（Roots of Memory）。
 *
 * 概念（v6 叙事）：一棵由光构成的树，长在深夜的静水之上。开场**只有火种**——
 * 树完全沉在黑暗里，火种是画面唯一的亮源。随后火种把能量送出去：波前自根尖沿主干
 * 快速上行，火种在身后逐渐熄灭；光经过之处枝干逐段点亮，抵达冠梢后光叶自下而上
 * 燃起，整棵树炽亮如金，最终在水镜里映出倒影，又在终幕沉回火种，等待下一次醒来。
 *
 * 这是「场主体」，不是物理主体：它不需要树皮、木纹、PBR 或实体根系。
 * 树形（枝干拓扑 / 粗细 / 冠层轮廓）来自独立 subject：
 * `src/subjects/flora/tree/`（参考剪影 → 骨架 + 轮廓，自动采集），
 * 场景只负责把它放进这片夜色里，并为它编排效果与镜头（docs/11 / docs/16 / docs/17）。
 *
 * 道具只有记忆瓶（v7）：灯笼与许愿牌属于许愿树，另开场景（docs/18 保留为它的规格）。
 */

export class MemoryTreeEffect implements SceneModule {
  public readonly id = 'memory-tree';

  private context: SceneContext | null = null;
  private root: THREE.Group | null = null;
  /** 独立可复用的树 subject（形态来自参考剪影采集，不属于场景私有） */
  private subject: TreeSubject | null = null;

  // 记忆瓶（subjects/objects/，场景只负责摆放与光逻辑编排）
  private bottles: Array<{ subject: DriftBottleSubject; baseY: number; energy: number }> = [];
  /** 记忆瓶的接触水纹（effects/atmosphere/contactRipples） */
  private ripples: ContactRipplesLayer | null = null;
  /** 指针轻拂水面时激起的短寿命波纹（effects/atmosphere/pointerRipples） */
  private pointerRipples: PointerRipplesLayer | null = null;
  /** 树体落光层：默认持续飘落，鼠标悬浮树上时局部强调（effects/particles/pointerMotes） */
  private hoverMotes: PointerMotesLayer | null = null;
  /** 冠层采样点做的射线代理：只命中真实树形范围，不命中矩形包围盒空角 */
  private hoverProxy: THREE.Points | null = null;

  // 场主体图层（属于这棵树本身）
  private filamentUniforms: FilamentUniforms | null = null;
  /** 主干 / 粗枝的近黑实体遮挡体（与能量丝共享叙事 uniform） */
  private occluderUniforms: TreeOccluderUniforms | null = null;
  private canopyUniforms: CanopyUniforms | null = null;
  private canopyPoints: THREE.Points | null = null;
  private fieldUniforms: CanopyUniforms | null = null;
  private fieldPoints: THREE.Points | null = null;
  private seedUniforms: SeedGlowUniforms | null = null;
  private seedPoints: THREE.Points | null = null;
  /** 小岛：树与火种的落脚点（不透明剪影体，埋进土里的根由它遮住） */
  private island: IslandResult | null = null;
  /** 火种在 root 局部空间的位置（主干前方的一小片洲面空地） */
  private readonly emberLocal = new THREE.Vector3(0, 0.12, 0.3);

  // 可复用氛围图层（effects/）
  private water: EffectLayer<THREE.Mesh> | null = null;
  private mist: EffectLayer<THREE.Mesh> | null = null;
  private shafts: EffectLayer<THREE.Mesh> | null = null;
  private glow: EffectLayer<THREE.Mesh> | null = null;
  private emberGlow: EffectLayer<THREE.Mesh> | null = null;
  private haze: EffectLayer<THREE.Points> | null = null;
  private fireflies: FirefliesLayer | null = null;
  private mirror: WaterMirrorLayer | null = null;
  private horizon: EffectLayer<THREE.Group> | null = null;
  private stage: ReturnType<typeof createNocturnalStage> | null = null;

  /** 镜像面（世界 y）：取小岛的水线高度（`MEMORY_TREE_ISLAND.waterY`） */
  private waterY = MEMORY_TREE_ISLAND.waterY;
  /** 倒影能量倍率（docs/15 §10.2：0.42 接近本体 40% 上限，不抢英雄帧） */
  private readonly mirrorEnergy = 0.42;
  /** 倒影纵深压缩：+9° 俯角机位下 1:1 镜像的冠层倒影会落到画幅之外；0.34 又压得太狠，
   *  冠层倒影被岛体挡住、只剩一团"金沙"。0.6 让枝干倒影从岛边连续往下延伸（v7）。 */
  private readonly mirrorCompress = 0.6;
  /** 大气透视参照点（与 getSubjectFrame 的 target 一致） */
  private readonly subjectCenter = new THREE.Vector3(0, 2.55, 0);
  /** 软件光栅下关闭镜像倒影 / 飘落光粒 / 月光束 / 薄雾 */
  private lowPower = false;
  /** 分镜：S2 微距的注视点跟随实际火种落点（init 里生成） */
  private cameraMove: CameraMove = MEMORY_TREE_CAMERA_MOVE;

  private activePalette: TreePaletteSpec = TREE_PALETTES[0];
  private motionAmplitude = 0.72;
  private lightEnergy = 1.06;
  private motionFactor = 1.0;
  /** 终帧保持叙事进度 1，但环境用独立时钟继续呼吸（0 = 尚未进入终帧保持） */
  private finalHoldStart = 0;

  public init(context: SceneContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.25 : 1.0;
    this.lowPower = context.isSoftwareGl;

    const palette = this.activePalette;
    const root = new THREE.Group();
    root.name = 'roots-of-memory-tree';
    this.root = root;

    // ---- 背景与雾：先定基调，几何再往上长 ----
    context.setBackground(palette.bgColor);
    context.setFog(palette.fogColor, 0.022);

    // 星空压到 620 颗（v7.2）：星点改为**远壳层 + 仰角下限**——之前是充满一个球体，
    // 一半落在水面以下、还有一部分飘在主体与相机之间；现在只铺在远天上，
    // 由远岸剪影按深度遮挡，夜才读得出"天"和"地"。
    root.add(createStarField(620, 96, 91, { innerRatio: 0.85, minElevation: 5, size: 0.11 }));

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
    // 冠层落在台面上的光：暖金光叶为主、混一点冷青氛围色（树的光是金火花 + 青骨架）
    island.uniforms.uCanopyColor.value
      .setHex(palette.glowColor)
      .lerp(new THREE.Color(palette.leafColorA), 0.6);
    root.add(island.mesh);
    this.waterY = MEMORY_TREE_ISLAND.waterY;

    // ---- 枝干：独立 subject（参考剪影 → 骨架），换树只换采集数据 ----
    // v7.1：加程序化根系（根颈—板根—侧根，贴洲面外展、末段入土）。
    // 场景叫「根脉光流」，剪影骨架只有地上部分——没有根系时波前只能从主干基部起步。
    const subject = createTreeSubject(WILLOW_TREE, {
      height: 5.8,
      depthSpread: 2.0,
      radialSegments: 10,
      roots: { ground: islandHeight },
    });
    this.subject = subject;

    // ---- 火种落点：主干基部前方（+z 半侧）、离根系最远的那处空地 ----
    const emberSite = pickEmberSite(subject.segments, islandHeight, subject.trunkBase);
    this.emberLocal.set(emberSite.x, emberSite.y, emberSite.z);
    // S2 火种微距的注视点跟着火种走
    this.cameraMove = createMemoryTreeCameraMove(emberSite);

    const filament = createFilamentMaterial({
      veinColor: palette.veinColor,
      rootColor: palette.rootColor,
      pulseColor: palette.leafColorA,
    });
    this.filamentUniforms = filament.uniforms;
    // 火种照明用物体空间坐标（倒影里的暖光自动落在镜像火种上）
    this.filamentUniforms.uEmberPos.value.copy(this.emberLocal);

    const filamentMesh = new THREE.Mesh(subject.geometry, filament.material);
    filamentMesh.name = 'memory-tree-energy-filaments';
    root.add(filamentMesh);

    // ---- 实体遮挡体（v7.3）：主干与粗枝的近黑不透明实体 ----
    // 与能量丝共用同一份几何：不透明、写深度、在加法层之前渲染，
    // 挡住管壁后面的背景与远枝——S2 微距里的主干才不是一张半透明"布条"。
    const occluder = createTreeOccluderMaterial({
      veinColor: palette.veinColor,
      rootColor: palette.rootColor,
      pulseColor: palette.leafColorA,
      filament: this.filamentUniforms,
    });
    this.occluderUniforms = occluder.uniforms;
    const occluderMesh = new THREE.Mesh(subject.geometry, occluder.material);
    occluderMesh.name = 'memory-tree-trunk-occluder';
    root.add(occluderMesh);

    // ---- 光叶：沿真实提取的细枝散布（形态随 subject 自动变化） ----
    const canopyRandom = createSeededRandom(8821);
    const canopy = subject.sampleFoliage(canopyRandom, {
      // subject 现在是 3D 径向外扩枝（约 3× 枝长），密度按比例调低保持光叶总量
      density: 170,
      jitter: 0.22,
      maxTwigRadius: 0.05,
      minHeight: 0.8,
      rampHeight: 1.8,
      // v7：体素封顶——不封顶时顶部中央 4 个体素里有全树 10% 的光叶，叠成白球
      maxPerCell: 40,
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

    // ---- 轮廓场：体积层（subject 用参考图轮廓 mask 采样） ----
    const fieldRandom = createSeededRandom(4417);
    const field = subject.sampleCrownField(fieldRandom, {
      count: 9000,
      baseY: subject.crownBaseY,
      topY: subject.bounds.max.y,
      halfWidth: subject.halfWidth,
      depth: 2.4,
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
    // 火种是**落在洲面上、主干前方**的一小堆炭，不是挂在树前的一颗绒球：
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

    // ---- 树体落光：默认就有，鼠标悬浮树上时局部强调 ----
    // 出生点取自真实冠层采样点，所以粒子永远只在树形范围内；不对天空/水面发射。
    this.hoverMotes = createPointerMotes({
      color: palette.leafColorA,
      accentColor: palette.leafColorB,
      sources: canopy.positions,
      count: this.lowPower ? 150 : 320,
      fallDistance: 2.4,
      sway: 0.22,
      size: 8.5,
      hoverRadius: 1.2,
      seed: 6653,
      name: 'memory-tree-hover-motes',
    });
    root.add(this.hoverMotes.object);

    // 射线代理用同一批冠层采样点，阈值命中真实枝叶附近，不用矩形包围盒的空角。
    const hoverProxyGeometry = new THREE.BufferGeometry();
    hoverProxyGeometry.setAttribute('position', new THREE.BufferAttribute(canopy.positions, 3));
    hoverProxyGeometry.computeBoundingSphere();
    const hoverProxyMaterial = new THREE.PointsMaterial({ size: 0, transparent: true, opacity: 0 });
    this.hoverProxy = new THREE.Points(hoverProxyGeometry, hoverProxyMaterial);
    this.hoverProxy.name = 'memory-tree-hover-proxy';

    // ---- 记忆瓶（subjects/objects/driftBottle）：水面上的两个点缀 ----
    // 场景只负责摆放与光逻辑编排；物体本体是独立 subject（许愿树场景会复用它）。
    const bottlePalette = { glass: palette.glowColor, paper: palette.leafColorA };
    for (let i = 0; i < MEMORY_TREE_BOTTLES.length; i += 1) {
      const spec = MEMORY_TREE_BOTTLES[i];
      const bottle = createDriftBottleSubject({
        scale: spec.scale,
        seed: 0.8 + i * 1.37,
        palette: bottlePalette,
      });
      const baseY = this.waterY + 0.015;
      bottle.object.position.set(spec.x, baseY, spec.z);
      bottle.object.rotation.y = spec.yaw;
      context.scene.add(bottle.object);
      context.disposables.trackObject(bottle.object);
      this.bottles.push({ subject: bottle, baseY, energy: spec.energy });
    }

    // 接触水纹：吃水线亮边 + 向外扩散的涟漪。瓶子是漂浮物，没有这一层它读成悬在黑里。
    this.ripples = createContactRipples({
      waterY: this.waterY,
      color: palette.glowColor,
      sites: MEMORY_TREE_BOTTLES.map((spec, i) => ({
        x: spec.x,
        z: spec.z,
        yaw: spec.yaw,
        halfLength: 0.21 * spec.scale,
        halfWidth: 0.09 * spec.scale,
        seed: i * 0.37,
      })),
      name: 'memory-tree-bottle-ripples',
    });
    context.scene.add(this.ripples.object);
    context.disposables.trackObject(this.ripples.object);

    // ---- 镜像倒影（effects/atmosphere/waterMirror） ----
    // 把发光体克隆一份沿水面翻转、压缩纵深、共享 uniform、向深处渐隐。
    if (!this.lowPower && this.fireflies) {
      const fireflyMaterial = this.fireflies.object.material as THREE.ShaderMaterial;
      this.mirror = createWaterMirror({
        waterY: this.waterY,
        compress: this.mirrorCompress,
        energy: this.mirrorEnergy,
        // 水纹扰动：倒影按深度做水平位移，读成"水里的影子"而不是一张贴图
        wobble: 0.035,
        name: 'memory-tree-mirror',
        sources: [
          { geometry: subject.geometry, material: filament.material, kind: 'mesh', flipSide: true },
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
      sheen: 0.85,
      name: 'memory-tree-water-plane',
    });
    context.scene.add(this.water.object);
    context.disposables.trackObject(this.water.object);

    // ---- 指针涟漪：鼠标在真实水面交点处轻拂，而不是在屏幕空间画一圈装饰光 ----
    this.pointerRipples = createPointerRipples({
      waterY: this.waterY,
      color: palette.glowColor,
      count: this.lowPower ? 4 : 8,
      size: 6,
      name: 'memory-tree-pointer-ripples',
    });
    context.scene.add(this.pointerRipples.object);
    context.disposables.trackObject(this.pointerRipples.object);

    // ---- 夜的纵深：天幕地平辉光 + 远岸 + 远水月光路 + 月亮（effects/atmosphere/nightHorizon）----
    // v7.2：此前画面只有半径 16 的水面圆盘，再往外是虚空——没有地平线、没有远岸、
    // 月亮也看不到。这一层全部世界锚定，随环绕产生视差；颜色用 palette.nightColor
    // （夜不跟主体配色走，秋枫配色里它也必须是冷的）。
    this.horizon = createNightHorizon({
      color: palette.nightColor,
      waterY: this.waterY,
      moon: { ...MEMORY_TREE_NIGHT.moon },
      farRadius: MEMORY_TREE_NIGHT.farRadius,
      skyHeight: MEMORY_TREE_NIGHT.skyHeight,
      skyGlow: MEMORY_TREE_NIGHT.skyGlow,
      ridges: MEMORY_TREE_NIGHT.ridges.map((spec) => ({ ...spec })),
      name: 'memory-tree-night-horizon',
    });
    context.scene.add(this.horizon.object);
    context.disposables.trackObject(this.horizon.object);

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

    // ---- 方向光束：月光带（effects/atmosphere/lightShafts） ----
    // 放在主体之后（月亮方位一侧），给出"光从右上来"的暗示。软件光栅下关闭。
    // v7.2：面片移到月亮方位（方位 170°）并关掉它自带的假月晕——月亮现在是真的，
    // 再画一团屏幕外的月晕只会和真月亮各说各话。
    if (!this.lowPower) {
      this.shafts = createLightShafts({
        color: 0x9fd4e6,
        energy: 0.055,
        position: [3, 5, -14],
        scale: [34, 24],
        slope: 0.42,
        halo: false,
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
      // v7.5 提亮：曝光 1.03→1.15、阈值 0.60→0.55、对比 0.34→0.30、lift 0.015→0.022——
      // 远景英雄帧（S7）里整树偏暗、暗部层次被压死；抬曝光 + 抬暗部，同时保留高光余量。
      bloom: { strength: 0.86, radius: 0.68, threshold: 0.55 },
      exposure: 1.15,
      fog: { color: '#06161c', density: 0.018 },
      grade: {
        vignette: 0.46,
        grain: 0.04,
        contrast: 0.30,
        lift: 0.022,
        saturation: 1.14,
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

    // ---- 场景内指针交互：水面轻拂起涟漪，树体悬浮只强调已有落光 ----
    // 直接监听渲染画布（与 plum-rain 的交互模式一致）：HUD 控件是它的兄弟节点，
    // 指针进入播放条/抽屉时不会触发这里的射线检测；不另造全局 pointer 契约。
    const dom = context.renderer.domElement;
    const pointerRaycaster = new THREE.Raycaster();
    pointerRaycaster.params.Points.threshold = 0.22;
    const pointerNdc = new THREE.Vector2();
    const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.waterY);
    const waterHit = new THREE.Vector3();
    const localHoverHit = new THREE.Vector3();
    let lastHoverTime = 0;
    const HOVER_INTERVAL_MS = 95;

    const handlePointerMove = (event: PointerEvent) => {
      if (context.reducedMotion || event.buttons !== 0) return;
      const now = performance.now();
      if (now - lastHoverTime < HOVER_INTERVAL_MS) return;

      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      pointerRaycaster.setFromCamera(pointerNdc, context.camera);

      // 树优先：用冠层采样点云命中真实树形，不用包围盒空角；命中才强调落粒。
      if (this.hoverProxy) {
        root.updateMatrixWorld();
        this.hoverProxy.matrixWorld.copy(root.matrixWorld);
        const hoverHits = pointerRaycaster.intersectObject(this.hoverProxy, false);
        if (hoverHits.length > 0) {
          localHoverHit.copy(hoverHits[0].point);
          root.worldToLocal(localHoverHit);
          this.hoverMotes?.setHover(localHoverHit);
          lastHoverTime = now;
          return;
        }
      }
      this.hoverMotes?.setHover(null);

      const onWater = pointerRaycaster.ray.intersectPlane(waterPlane, waterHit);
      if (!onWater) return;
      const radial = Math.hypot(waterHit.x, waterHit.z);
      // 洲体遮住的水面不响应；远处接近圆盘边缘的波纹会被透视拉成噪点，也收掉。
      if (radial < MEMORY_TREE_ISLAND.radius + 0.16 || radial > 14.4) return;
      this.pointerRipples?.spawn(waterHit.x, waterHit.z, 0.68);
      lastHoverTime = now;
    };

    const handlePointerLeave = () => this.hoverMotes?.setHover(null);
    dom.addEventListener('pointermove', handlePointerMove, { passive: true });
    dom.addEventListener('pointerleave', handlePointerLeave);
    context.disposables.defer(() => {
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerleave', handlePointerLeave);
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
    // 终帧：叙事停在完整效果（progress = 1），但环境时钟继续走——粒子、水纹、雾和呼吸不能冻住。
    const finalHold = Boolean(
      timeline && progress >= 0.999 && !timeline.isPlaying && this.motionFactor >= 1,
    );
    if (!finalHold) {
      this.finalHoldStart = 0;
    } else if (this.finalHoldStart === 0) {
      this.finalHoldStart = performance.now() / 1000;
    }
    const ambientElapsed = finalHold
      ? duration + (performance.now() / 1000 - this.finalHoldStart)
      : elapsed;
    const ambientProgress = ambientElapsed / duration;
    const cycle = ambientProgress * TAU;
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
    //   S8 0.875–1.0    俯视水镜：整树保持炽亮，俯瞰冠层与水面倒影，镜头升起拉回定场机位
    //                    （v7.7：默认单次播放后，结尾不再熄灭回火种——那读成"重置"；
    //                     终帧定格在整树燃尽的金色效果上）
    const IGNITE_AT = 0.125;
    const FRONT_SPAN = 0.27; // 0.125→0.395：S2 末刚到根颈，S3 末掠过冠梢
    const frontRaw = clamp((progress - IGNITE_AT) / FRONT_SPAN, 0, 1);
    // 1.45 次幂 = "先蓄势、后加速"：S2 微距里火种先把能量送出去（波前沿根颈抬头、顺着主干
    // 升出画幅上缘），进入 S3 后像被点燃的引线一样一路冲上主枝与冠梢，S4 开头在冠梢收束。
    const front = Math.pow(frontRaw, 1.45);
    // 超过 1.0 才能把冠梢也扫完：litGate 在 head = 1.16 时全树为 1
    const pulseHead = front * 1.16;

    // 全树"已醒"（uIgnite）：波前出发即醒来，此后一直亮到结尾（v7.7 去掉 S8 的熄灭）
    const awake = easeOutCubic(clamp(frontRaw / 0.06, 0, 1));
    // 冠层共鸣：S6 末 → S7 英雄帧升到峰值，之后保持满值到终帧（不是回落，也不是熄灭）——
    // 单次播放停下时画面就是"整树炽亮 + 倒影"的最终效果
    const resonance = easeInOutCubic(clamp((progress - 0.64) / 0.20, 0, 1));
    // 冠层光叶：波前抵达枝梢之后才开始，自下而上逐步点亮（0.24→0.50，S4 内完成大半）
    const ignite = easeInOutCubic(clamp((progress - 0.24) / 0.26, 0, 1));
    // 体积雾略早于光叶半拍：先"发热"再显出光点
    const fieldIgnite = easeInOutCubic(clamp((progress - 0.22) / 0.28, 0, 1));
    // 火种：S1 满亮 → S2 把能量送出去后逐渐熄灭（0.135→0.24，跨满整段微距），此后不再点亮
    const emberOut = 1 - easeInOutCubic(clamp((progress - 0.135) / 0.105, 0, 1));
    const seedFade = emberOut;
    // 火种在把能量"送出去"的瞬间会亮一下（S2 开头）
    const emberFlare = 1 + 0.35 * phaseBell(progress, 0.125, 0.20);

    // 波前强度：出发即亮，抵达冠梢后交给逐步点亮的冠层（0.385→0.46 退场）
    const pulseStrength =
      easeOutCubic(clamp((progress - IGNITE_AT) / 0.02, 0, 1)) *
      (1 - easeInOutCubic(clamp((progress - 0.385) / 0.075, 0, 1))) *
      (0.95 + 0.30 * resonance);

    const energy = this.lightEnergy * (0.92 + 0.24 * awake + 0.34 * resonance);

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
    this.filamentUniforms.uTime.value = ambientElapsed;
    this.filamentUniforms.uCenterDist.value = centerDist;
    this.filamentUniforms.uDepthFade.value = depthFade;

    // ---- 光叶：沿细枝的高频火花 ----
    this.canopyUniforms.uTime.value = ambientElapsed;
    this.canopyUniforms.uEnergy.value = energy * (1 + resonance * 0.22);
    this.canopyUniforms.uIgnite.value = ignite;
    this.canopyUniforms.uCenterDist.value = centerDist;
    this.canopyUniforms.uDepthFade.value = depthFade * 0.8;

    // ---- 轮廓场：由柳树包络约束的体积累积，先发热再显出光点 ----
    if (this.fieldUniforms) {
      this.fieldUniforms.uTime.value = ambientElapsed;
      this.fieldUniforms.uEnergy.value = energy * (0.90 + resonance * 0.50);
      this.fieldUniforms.uIgnite.value = fieldIgnite;
      this.fieldUniforms.uCenterDist.value = centerDist;
      this.fieldUniforms.uDepthFade.value = depthFade * 0.8;
    }

    // ---- 根部种子：开场与收束时的唯一焦点（S2 开头把能量送出去时会亮一下） ----
    if (this.seedUniforms) {
      this.seedUniforms.uTime.value = ambientElapsed;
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
        emberGlow * emberFlare * (0.88 + 0.12 * Math.sin(ambientElapsed * 2.1));
      // 冠层光：与光叶同一条 ignite 包络，共鸣时更亮；树熄灭时台面一起暗下去
      this.island.uniforms.uCanopyGlow.value = ignite * (0.105 + 0.085 * resonance);
    }

    // ---- 树体落光：默认就存在，鼠标悬浮只让树附近的粒子更亮 ----
    // 粒子出生点来自冠层采样，所以永远只在树形范围内；seek 时与光叶同步。
    const moteGate = clamp((ignite - 0.18) / 0.55, 0, 1);
    if (this.hoverMotes) {
      this.hoverMotes.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: moteGate * (0.55 + 0.85 * resonance) * energy,
      });
    }

    // ---- 浮游萤火：全程存在，随醒来与共鸣增亮（S1 压到最低，让火种成为唯一焦点） ----
    if (this.fireflies) {
      this.fireflies.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: (0.14 + 0.34 * awake + 0.55 * resonance) * lerp(0.7, 1.0, this.motionFactor),
      });
    }

    // ---- 水面：池光 + 环岸光晕 + 掠射光泽 + 周期涟漪环 ----
    // S1 略微收一点冷光，让火种的暖光成为绝对焦点；醒来后水面恢复亮度。
    // v7：共鸣时抬到 0.84——之前水面在英雄帧里几乎不可见，倒影落在一片黑里读成"金沙"。
    if (this.water) {
      this.water.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: 0.56 + 0.14 * seedFade + 0.40 * resonance,
      });
    }
    // 指针波纹是水面自己的反应：开场也要能轻拂，强度只随夜色略微起伏。
    this.pointerRipples?.update({
      elapsed: ambientElapsed,
      progress: ambientProgress,
      energy: 0.62 + 0.16 * seedFade + 0.22 * resonance,
    });

    // ---- 夜的纵深：世界是常驻的，不跟着树的叙事亮灭 ----
    // 夜只随共鸣极轻微地呼吸；火种仍是 S1 唯一的暖源与唯一的变化源。
    this.horizon?.update({
      elapsed: ambientElapsed,
      progress: ambientProgress,
      energy: 1.0 + 0.1 * resonance,
      camera: camera ?? undefined,
    });

    // ---- 镜像倒影：本体 uniform 自动同步；这里只推进水纹扰动的时间 ----
    this.mirror?.update({ elapsed: ambientElapsed, progress: ambientProgress, energy: 1 });
    // ---- 记忆瓶接触水纹：开场就有一圈很淡的冷光（世界不能全黑），随树亮起 ----
    this.ripples?.update({
      elapsed: ambientElapsed,
      progress: ambientProgress,
      energy: 0.35 + 0.3 * awake + 0.35 * resonance,
    });

    // ---- 低空薄雾：随火种与共鸣略微增厚 ----
    if (this.mist) {
      this.mist.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: 0.5 + 0.16 * seedFade + 0.24 * resonance,
      });
    }

    // ---- 基部柔光晕：冷色托底压到很低，避免把背景洗成灰蓝、吃掉对比 ----
    if (this.glow) {
      this.glow.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        camera: camera ?? undefined,
        energy:
          (0.06 + 0.10 * seedFade + 0.08 * resonance) * lerp(0.7, 1.0, awake),
      });
    }
    // ---- 火种暖晕：只在火种亮着的时候出现，随呼吸轻微起伏；送出能量时亮一下 ----
    if (this.emberGlow) {
      const emberBreath = 0.88 + 0.12 * Math.sin(ambientElapsed * 2.1);
      this.emberGlow.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        camera: camera ?? undefined,
        energy: seedFade * emberBreath * emberFlare * 0.8 * (0.8 + 0.2 * resonance),
      });
    }

    // ---- 月光束与月晕：极淡的方向感，强度跟随整体能量（压低以保持暗部干净） ----
    if (this.shafts) {
      this.shafts.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: 0.72 + 0.32 * resonance,
      });
    }

    // ---- 体积氛围雾：压低，别把黑场洗成灰蓝 ----
    if (this.haze) {
      this.haze.update({
        elapsed: ambientElapsed,
        progress: ambientProgress,
        energy: 0.36 + 0.42 * resonance,
      });
    }

    // ---- 舞台：尘埃亮度跟随火种与冠层共鸣 ----
    if (this.stage) {
      this.stage.update({
        elapsed: ambientElapsed,
        delta: 0,
        progress: ambientProgress,
        reducedMotion: this.motionFactor < 1,
      });
      this.stage.setParam('dustLevel', 0.34 + 0.30 * seedFade + 0.42 * resonance);
    }

    // ---- 记忆瓶：玻璃轮廓始终只有一层冷光，信笺跟着树亮 ----
    // S1「只有火种」：信笺不亮（glow = 0），只剩玻璃轮廓在月光里的冷边——
    // 瓶是"漂着的记忆"，不是第二个光源；树亮起来之后信笺才被点亮，结尾随树一起熄灭。
    const bottleGlass = 0.16 + 0.24 * awake + 0.20 * resonance;
    const bottleGlow = ignite * (0.5 + 0.5 * resonance);
    for (const item of this.bottles) {
      item.subject.object.position.y = item.baseY;
      item.subject.update({
        elapsed: ambientElapsed,
        energy: bottleGlass * item.energy,
        glow: bottleGlow * item.energy,
      });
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
    this.occluderUniforms?.uVeinColor.value.setHex(found.veinColor);
    this.occluderUniforms?.uRootColor.value.setHex(found.rootColor);
    this.occluderUniforms?.uPulseColor.value.setHex(found.leafColorA);
    this.canopyUniforms?.uLeafColor.value.setHex(found.leafColorA);
    this.canopyUniforms?.uAccentColor.value.setHex(found.leafColorB);
    this.fieldUniforms?.uLeafColor.value.setHex(found.glowColor);
    this.fieldUniforms?.uAccentColor.value.setHex(found.glowColor);
    this.seedUniforms?.uColor.value.setHex(found.leafColorA);
    // 岛面被火种照亮的那片暖光跟随配色
    this.island?.uniforms.uEmberColor.value.setHex(found.leafColorA);
    // 冠层落在台面上的光：暖金光叶为主、混一点冷青氛围色（树的光是金火花 + 青骨架）
    this.island?.uniforms.uCanopyColor.value
      .setHex(found.glowColor)
      .lerp(new THREE.Color(found.leafColorA), 0.6);

    // 氛围层配色统一从这里下发
    this.water?.setColor?.(found.glowColor);
    this.ripples?.setColor(found.glowColor);
    this.pointerRipples?.setColor(found.glowColor);
    this.mist?.setColor?.(found.glowColor);
    this.glow?.setColor?.(found.glowColor);
    this.emberGlow?.setColor?.(found.leafColorA);
    this.haze?.setColor?.(found.glowColor);
    // 夜不跟主体配色走：月光 / 天幕 / 远岸雾 / 远水保持冷色
    this.horizon?.setColor?.(found.nightColor);
    this.hoverMotes?.setColors(found.leafColorA, found.leafColorB);
    this.fireflies?.setColors(found.leafColorA, found.leafColorB);
    for (const item of this.bottles) {
      item.subject.applyPalette({ glass: found.glowColor, paper: found.leafColorA });
    }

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
      if (this.ripples) scene.remove(this.ripples.object);
      if (this.pointerRipples) scene.remove(this.pointerRipples.object);
      if (this.horizon) scene.remove(this.horizon.object);
      for (const item of this.bottles) scene.remove(item.subject.object);
    }
    for (const item of this.bottles) item.subject.dispose();
    this.bottles = [];
    // 场景直挂图层自己管理几何与材质
    this.water?.dispose();
    this.mist?.dispose();
    this.shafts?.dispose();
    this.glow?.dispose();
    this.emberGlow?.dispose();
    this.ripples?.dispose();
    this.ripples = null;
    this.pointerRipples?.dispose();
    this.pointerRipples = null;
    this.hoverProxy?.geometry.dispose();
    (this.hoverProxy?.material as THREE.Material | undefined)?.dispose();
    this.hoverProxy = null;
    this.horizon?.dispose();
    this.horizon = null;
    // 根节点下的图层与场主体统一释放
    this.haze?.dispose();
    this.hoverMotes?.dispose();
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
    this.subject?.dispose();
    this.subject = null;
    this.root = null;
    this.filamentUniforms = null;
    this.occluderUniforms = null;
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
    this.hoverMotes = null;
    this.fireflies = null;
    this.mirror = null;
    this.stage = null;
    this.finalHoldStart = 0;
    this.context = null;
  }
}

export function createMemoryTreeEffect(): SceneModule {
  return new MemoryTreeEffect();
}
