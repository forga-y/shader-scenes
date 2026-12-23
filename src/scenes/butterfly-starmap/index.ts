import * as THREE from 'three';
import {
  createFallingMotes,
  createFireFlame,
  createFrostDust,
  createFrostFall,
  createGradientDome,
  createLayeredStars,
  createSoftGlow,
  createStarMap,
  createWarmStream,
  type EffectLayer,
  type FallingMotesLayer,
  type FireFlameLayer,
  type FrostDustLayer,
  type FrostFallLayer,
  type GradientDomeLayer,
  type LayeredStars,
  type StarMapLayer,
  type WarmStreamLayer,
} from '../../effects';
import { tintDisplayColor } from '../../rendering/post/displayTint';
import {
  buildVeinStarSegments,
  buildVeinStarSlots,
  createFrostButterflySubject,
  createNightLampSubject,
  type FrostButterflySubject,
  type NightLampSubject,
} from '../../subjects';
import { LAMP_FLAME_POS, LAMP_LIGHT_POS, LAMP_WICK_POS } from '../../subjects/fauna/frostButterfly/lamp';
import { TAU } from '../../utils/math';
import type {
  SceneContext,
  SceneCueKind,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { BUTTERFLY_CAMERA_MOVE } from './cameraMove';
import {
  branchClearRadius,
  branchFrost,
  butterflyPose,
  fanEnergy,
  fireSeedPosition,
  frostCoverage,
  frostShedEnergy,
  igniteEnergy,
  ignitionPathParamNear,
  igniteProgress,
  lampEnergy,
  oldLineEnergy,
  seedEnergy,
  skyEnergy,
  starForm,
  starMapEnergy,
  starReturn,
  starSpin,
  STAR_CENTER,
  STAR_RADIUS,
  STAR_TILT,
  warmFlow,
  windEnergy,
} from './choreography';
import {
  BUTTERFLY_CAMERA_PRESETS,
  BUTTERFLY_PALETTES,
  type ButterflyPaletteSpec,
} from './config';
import { BUTTERFLY_LOOKS, transformButterflyPalette, type ButterflyLook } from './look';

const BUTTERFLY_DURATION = 30;
const STAR_MAP_COUNT = 320;
const SEED = 20261224;
const FOCUS_POINT = new THREE.Vector3(0.18, 2.0, 0);
/** 第六幕路径附近多远内的星槽位参与逐星点亮（世界米） */
const IGNITE_CAPTURE_DISTANCE = 0.42;
const CUE_LIST: [number, SceneCueKind, number][] = [
  [0.31, 'dew', 0.65],
  [0.535, 'chime', 0.95],
  [0.625, 'chime', 0.8],
  [0.875, 'dew', 0.85],
];

/**
 * 《霜蝶 · 翅上的星图》v3.0「饲灯成星」时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/butterfly-starmap.md`（蝶扇暖救灯 → 灯复燃化星 → 蝶点亮星路 → 衔火种归枝）。
 */
const BUTTERFLY_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: BUTTERFLY_DURATION,
  phases: [
    { id: 'frost-seal', label: '霜封·余烬', start: 0.0, end: 0.125 },
    { id: 'cold-leap', label: '惊寒·短跃', start: 0.125, end: 0.25 },
    { id: 'fan-warm', label: '扇暖·融霜', start: 0.25, end: 0.375 },
    { id: 'lamp-out', label: '灯灭·余热线', start: 0.375, end: 0.5 },
    { id: 'rekindle', label: '复燃·火成星', start: 0.5, end: 0.625 },
    { id: 'ignite-stars', label: '循脉·点星路', start: 0.625, end: 0.75 },
    { id: 'fire-seed', label: '衔火·归栖', start: 0.75, end: 0.875 },
    { id: 'frost-return', label: '霜落·留暖', start: 0.875, end: 1.0 },
  ],
};

/** 主体取景框：横屏容纳栖枝 → 蝶 → 灯焰 → 星图；竖屏收窄但四翅与星图仍同框。 */
const BUTTERFLY_SUBJECT_FRAME: SubjectFrame = {
  target: [0.14, 1.7, 0],
  halfWidth: 1.65,
  halfHeight: 1.45,
  padding: 1.06,
  orbit: { target: [0.14, 1.42, 0], minElevation: -35, maxElevation: 74 },
  portrait: {
    target: [0.02, 1.78, 0],
    halfWidth: 1.72,
    halfHeight: 1.72,
    padding: 1.06,
  },
};

interface ButterflyRuntimeConfig {
  look: boolean;
  oldLineGlow: number;
  starDensity: number;
  mapSpin: number;
  frostGlow: number;
  bokehStrength: number;
  bloomStrength: number;
}

const DEFAULT_RUNTIME_CONFIG: ButterflyRuntimeConfig = {
  look: true,
  oldLineGlow: 1.0,
  starDensity: 1.0,
  mapSpin: 1.0,
  frostGlow: 1.0,
  bokehStrength: 0.35,
  bloomStrength: 0.5,
};

/**
 * 《霜蝶 · 翅上的星图》v3.0 场景（物理主体 + 多层叙事介质）。
 *
 * - 物体：霜蝶（四翅 / 翅脉 / 霜晶 / 旧暖线）与将熄的小油灯、枯枝、枝霜壳、冰凌；
 * - 故事本体介质（两种 look 下都工作）：泪滴火舌 + 火星 + 烟、扇翅暖流、融霜崩落、
 *   带横向风偏的风雪、320 星由灯焰升起并可被蝶逐段点亮的四脉星图、火种亮核、火光 PointLight；
 * - look 增强层（natural 下能量全 0）：天幕月晕薄雾、天幕月光束、天幕低空雾环（三者画在
 *   360° 球面天幕上而非空间面片）、前景冰尘、灯外暖晕；
 * - 场景自身：八幕 30s 时间轴、解析包络与飞行物理、连续无硬切运镜、4 机位预设、
 *   6 滑杆 + 氛围开关、4 套配色。
 *
 * 场景只做编排：所有运动按归一化进度解析求值，不存状态，F1801 ≡ F0001。
 */
export class ButterflyStarmapEffect implements SceneModule {
  public readonly id = 'butterfly-starmap';

  private context: SceneContext | null = null;
  private config: ButterflyRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
  private activePalette: ButterflyPaletteSpec = BUTTERFLY_PALETTES[0];
  private look: ButterflyLook = BUTTERFLY_LOOKS.cinematic;

  private butterfly: FrostButterflySubject | null = null;
  private lamp: NightLampSubject | null = null;
  private starMap: StarMapLayer | null = null;
  private dome: GradientDomeLayer | null = null;
  private stars: LayeredStars | null = null;
  private fireFlame: FireFlameLayer | null = null;
  private warmStream: WarmStreamLayer | null = null;
  private frostFall: FrostFallLayer | null = null;
  private windSnow: FallingMotesLayer | null = null;
  private lampGlow: EffectLayer<THREE.Mesh> | null = null;
  private warmWash: EffectLayer<THREE.Mesh> | null = null;
  private starCoreGlow: EffectLayer<THREE.Mesh> | null = null;
  private seedGlow: EffectLayer<THREE.Mesh> | null = null;
  private seedCore: THREE.Mesh | null = null;
  private iceDust: FrostDustLayer | null = null;
  private lampHalo: EffectLayer<THREE.Mesh> | null = null;
  private lampPoint: THREE.PointLight | null = null;

  /** 320 颗灯焰火星源云的固定偏移；星图从这里升起、也回收到这里 */
  private readonly emberOffsets = new Float32Array(STAR_MAP_COUNT * 3);
  private readonly sources = new Float32Array(STAR_MAP_COUNT * 3);
  private lastProgress = 0;
  private pointerBoostAt = -1e9;

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.activePalette;

    context.setLightingMood('nocturnal-cool');

    // ---- 物体：霜蝶（翅纹是旧暖线的载体，也是星图拓扑的源头） ----
    const butterfly = createFrostButterflySubject({
      palette: {
        membrane: palette.membrane,
        frost: palette.frost,
        vein: palette.vein,
        oldWarm: palette.oldWarm,
        body: palette.body,
      },
      seed: SEED,
    });
    this.butterfly = butterfly;
    context.scene.add(butterfly.object);
    context.disposables.trackObject(butterfly.object);
    context.disposables.defer(() => butterfly.dispose());

    // ---- 物体：小油灯、枯枝、枝霜壳与冰凌 ----
    const lamp = createNightLampSubject({
      palette: {
        wick: palette.lamp,
        branch: palette.branch,
        holder: palette.holder,
        frost: palette.frost,
      },
    });
    this.lamp = lamp;
    context.scene.add(lamp.object);
    context.disposables.trackObject(lamp.object);
    context.disposables.defer(() => lamp.dispose());

    // ---- 故事层：真实泪滴火舌 + 180 火星 + 轻烟 ----
    const fireFlame = createFireFlame({
      position: LAMP_FLAME_POS,
      baseHeight: 0.3,
      seed: SEED,
      outerColor: palette.lamp,
      coreColor: '#fff2d2',
      tipColor: '#e85a20',
      smokeColor: palette.glow,
    });
    this.fireFlame = fireFlame;
    context.scene.add(fireFlame.object);
    context.disposables.trackObject(fireFlame.object);
    context.disposables.defer(() => fireFlame.dispose());

    // ---- 故事层：扇翅暖流（蝶翼 → 灯芯） ----
    const warmStream = createWarmStream({
      source: [-0.02, 1.22, 0.12],
      target: LAMP_WICK_POS.toArray() as [number, number, number],
      count: context.isSoftwareGl ? 520 : 900,
      seed: SEED + 7,
      color: palette.lamp,
      coreColor: '#fff2d6',
    });
    this.warmStream = warmStream;
    context.scene.add(warmStream.object);
    context.disposables.trackObject(warmStream.object);
    context.disposables.defer(() => warmStream.dispose());

    // ---- 故事层：融霜崩落（双翼抖落、近灯变暖金） ----
    const frostFall = createFrostFall({
      count: context.isSoftwareGl ? 460 : 800,
      seed: SEED + 13,
      spread: [0.48, 0.24, 0.08],
      frostColor: palette.frost,
      warmColor: palette.lamp,
      lampPosition: LAMP_WICK_POS.toArray() as [number, number, number],
    });
    this.frostFall = frostFall;
    context.scene.add(frostFall.object);
    context.disposables.trackObject(frostFall.object);
    context.disposables.defer(() => frostFall.dispose());

    // ---- 故事层：带横向风偏的风雪 ----
    const windSnow = createFallingMotes({
      color: palette.frost,
      accentColor: palette.membrane,
      count: context.isSoftwareGl ? 240 : 420,
      topY: [2.5, 4.3],
      radius: 2.5,
      fallDistance: 4.4,
      sway: 0.14,
      size: 4.2,
      seed: SEED + 19,
      name: 'butterfly-wind-snow',
      windX: 0.3,
    });
    this.windSnow = windSnow;
    context.scene.add(windSnow.object);
    context.disposables.trackObject(windSnow.object);
    context.disposables.defer(() => windSnow.dispose());

    // ---- 故事层：320 星四脉星图（槽位来自真实翅脉，igniteOrder 来自第六幕弧长路径） ----
    const slots = buildVeinStarSlots(STAR_MAP_COUNT, STAR_CENTER, STAR_RADIUS, STAR_TILT, SEED);
    for (const slot of slots) {
      const near = ignitionPathParamNear(slot.position);
      slot.igniteOrder = near.dist <= IGNITE_CAPTURE_DISTANCE ? near.s : 1.5;
    }
    const starMap = createStarMap({
      count: STAR_MAP_COUNT,
      seed: SEED,
      center: STAR_CENTER,
      radius: STAR_RADIUS,
      tilt: STAR_TILT,
      slots,
      segments: buildVeinStarSegments(STAR_CENTER, STAR_RADIUS, STAR_TILT),
      palette: {
        cool: palette.starCool,
        warm: palette.starWarm,
        core: palette.starCore,
      },
    });
    this.starMap = starMap;
    context.scene.add(starMap.object);
    context.disposables.trackObject(starMap.object);
    context.disposables.defer(() => starMap.dispose());

    // 灯焰源云固定偏移：围绕火尖的一个小螺旋簇，随灯温轻微缩放
    let rngState = SEED >>> 0;
    const nextRand = (): number => {
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      return rngState / 4294967296;
    };
    for (let i = 0; i < STAR_MAP_COUNT; i += 1) {
      const ang = nextRand() * TAU;
      const r = 0.012 + Math.sqrt(nextRand()) * 0.055;
      this.emberOffsets[i * 3] = Math.cos(ang) * r;
      this.emberOffsets[i * 3 + 1] = nextRand() * 0.075;
      this.emberOffsets[i * 3 + 2] = Math.sin(ang) * r * 0.7;
    }

    // ---- 效果：墨蓝渐变天幕（含月光环境大气）+ 三层星 ----
    const dome = createGradientDome({
      topColor: palette.skyTop,
      midColor: palette.skyMid,
      bottomColor: palette.skyBottom,
      horizonGlow: palette.horizonGlow,
      glow: 0.24,
    });
    this.dome = dome;
    context.scene.add(dome.object);
    context.disposables.trackObject(dome.object);
    context.disposables.defer(() => dome.dispose());

    const stars = createLayeredStars({
      farCount: context.isSoftwareGl ? 460 : 700,
      midCount: context.isSoftwareGl ? 130 : 200,
      nearCount: context.isSoftwareGl ? 12 : 20,
      radius: 46,
      seed: SEED,
      farColor: palette.backgroundStars,
      midColor: palette.backgroundStars,
      nearColor: palette.starWarm,
      focus: [0.14, 1.9, 0],
    });
    this.stars = stars;
    context.scene.add(stars.object);
    context.disposables.trackObject(stars.object);
    context.disposables.defer(() => stars.dispose());

    // ---- 火芯柔光 + 火光暖空气域 + 星图心柔光（故事本体） ----
    const lampGlow = createSoftGlow({
      color: palette.lamp,
      scale: [0.28, 0.28],
      position: LAMP_WICK_POS.toArray() as [number, number, number],
      flatten: 1.0,
      coreFalloff: 6.4,
      depthTest: false,
      radialEdge: true,
      name: 'lamp-wick-glow',
    });
    this.lampGlow = lampGlow;
    context.scene.add(lampGlow.object);
    context.disposables.trackObject(lampGlow.object);
    context.disposables.defer(() => lampGlow.dispose());

    const warmWash = createSoftGlow({
      color: palette.lamp,
      scale: [2.0, 1.65],
      position: [0.56, 1.3, 0.05],
      flatten: 1.0,
      coreFalloff: 5.6,
      depthTest: false,
      radialEdge: true,
      name: 'lamp-warm-air-wash',
    });
    this.warmWash = warmWash;
    warmWash.object.renderOrder = -2;
    context.scene.add(warmWash.object);
    context.disposables.trackObject(warmWash.object);
    context.disposables.defer(() => warmWash.dispose());

    const starCoreGlow = createSoftGlow({
      color: palette.starCore,
      scale: [0.24, 0.24],
      position: STAR_CENTER,
      flatten: 1.0,
      coreFalloff: 14.0,
      depthTest: false,
      radialEdge: true,
      name: 'star-map-core-glow',
    });
    this.starCoreGlow = starCoreGlow;
    context.scene.add(starCoreGlow.object);
    context.disposables.trackObject(starCoreGlow.object);
    context.disposables.defer(() => starCoreGlow.dispose());

    // 第七幕「衔火种」：贴随蝶身再入旧暖线的一粒暖白亮核 + 柔光（故事本体）
    const seedCoreGeo = new THREE.SphereGeometry(0.01, 12, 10);
    const seedCoreMat = new THREE.MeshBasicMaterial({
      color: palette.starCore,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const seedCore = new THREE.Mesh(seedCoreGeo, seedCoreMat);
    seedCore.position.set(...STAR_CENTER);
    seedCore.renderOrder = 9;
    seedCore.name = 'fire-seed-core';
    this.seedCore = seedCore;
    context.scene.add(seedCore);
    context.disposables.trackObject(seedCore);
    context.disposables.defer(() => {
      seedCoreGeo.dispose();
      seedCoreMat.dispose();
    });

    const seedGlow = createSoftGlow({
      color: palette.starCore,
      scale: [0.24, 0.24],
      position: STAR_CENTER,
      flatten: 1.0,
      coreFalloff: 13.0,
      depthTest: false,
      radialEdge: true,
      name: 'fire-seed-glow',
    });
    this.seedGlow = seedGlow;
    context.scene.add(seedGlow.object);
    context.disposables.trackObject(seedGlow.object);
    context.disposables.defer(() => seedGlow.dispose());

    // ---- 月光薄雾 / 月光束 / 低空雾环属于环境本身：统一由天幕球壳按视线方向绘制，
    // 不再用固定位置的面片布景（旋转或拉远后露出矩形块与硬边）。能量在 applyLook 写入，
    // natural 下全部为 0。 ----

    const iceDust = createFrostDust({
      count: context.isSoftwareGl ? 420 : 950,
      bokeh: context.isSoftwareGl ? 10 : 22,
      color: palette.membrane,
      silver: palette.frost,
      warm: '#ffe7c4',
      seed: SEED,
      name: 'butterfly-ice-dust',
    });
    this.iceDust = iceDust;
    context.scene.add(iceDust.object);
    context.disposables.trackObject(iceDust.object);
    context.disposables.defer(() => iceDust.dispose());

    const lampHalo = createSoftGlow({
      color: palette.lamp,
      scale: [1.5, 1.5],
      position: [0.58, 1.08, 0.06],
      flatten: 1.0,
      coreFalloff: 6.8,
      depthTest: false,
      radialEdge: true,
      name: 'lamp-warm-air-halo',
    });
    this.lampHalo = lampHalo;
    context.scene.add(lampHalo.object);
    context.disposables.trackObject(lampHalo.object);
    context.disposables.defer(() => lampHalo.dispose());

    // 火光真实落在枯枝、灯杯与霜壳（MeshStandardMaterial / 霜壳着色器）上
    const lampPoint = new THREE.PointLight(palette.lamp, 0, 5.0, 2);
    lampPoint.position.copy(LAMP_LIGHT_POS);
    lampPoint.name = 'lamp-branch-point-light';
    context.scene.add(lampPoint);
    this.lampPoint = lampPoint;
    context.disposables.defer(() => {
      context.scene.remove(lampPoint);
      lampPoint.dispose();
    });

    // ---- 指针互动：真实时钟衰减，暂停时仍可轻拂旧暖线与星核 ----
    const dom = context.renderer.domElement;
    let lastHoverAt = 0;
    const handlePointerDown = (): void => {
      this.pointerBoostAt = performance.now();
    };
    const handlePointerMove = (event: PointerEvent): void => {
      if (event.buttons !== 0) return;
      const now = performance.now();
      if (now - lastHoverAt < 140) return;
      lastHoverAt = now;
      this.pointerBoostAt = now;
    };
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    context.disposables.defer(() => {
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
    });

    this.applyLook();

    this.lastProgress = 0;
    this.pointerBoostAt = -1e9;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return BUTTERFLY_TIMELINE_SPEC;
  }

  public getCameraMove() {
    return BUTTERFLY_CAMERA_MOVE;
  }

  public getSubjectFrame(): SubjectFrame {
    return BUTTERFLY_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return BUTTERFLY_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    const butterfly = this.butterfly;
    const starMap = this.starMap;
    if (!context || !butterfly || !starMap) return;

    const duration = timeline ? timeline.duration : BUTTERFLY_DURATION;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const playing = timeline ? timeline.isPlaying : true;

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const boost = Math.max(0, 1 - (now - this.pointerBoostAt) / 900);
    const look = this.look;
    const loopAngle = progress * TAU;

    // ---- 叙事包络 ----
    const pose = butterflyPose(progress, context.reducedMotion);
    const frost = Math.min(1, frostCoverage(progress) * this.config.frostGlow);
    const warm = warmFlow(progress);
    const oldLine = Math.min(
      1.35,
      oldLineEnergy(progress) * this.config.oldLineGlow * look.oldLineScale + 0.22 * boost,
    );
    const form = starForm(progress);
    const ret = starReturn(progress);
    const spin = starSpin(progress, this.config.mapSpin * (context.reducedMotion ? 0.4 : 1));
    const lamp = Math.min(1.35, lampEnergy(progress));
    const sky = skyEnergy(progress);
    const wind = windEnergy(progress);
    const fan = fanEnergy(progress);
    const starE = starMapEnergy(progress);
    const igniteE = igniteEnergy(progress);
    const seedE = seedEnergy(progress);
    const viewportHeight = context.renderer.domElement.height || 1080;
    const pixelScale = Math.max(0.6, Math.min(2, viewportHeight / 900));

    // ---- 物体：霜蝶与灯（霜 / 暖 / 旧暖线都是读数） ----
    butterfly.update({
      progress,
      position: pose.position,
      yaw: pose.yaw,
      pitch: pose.pitch,
      roll: pose.roll,
      wingOpen: pose.wingOpen,
      flap: pose.flap,
      frost,
      warm,
      oldLine,
      viewportHeight,
    });
    this.lamp?.update(
      lamp * look.lampSubjectScale,
      branchFrost(progress),
      branchClearRadius(progress),
    );
    if (this.lamp) {
      // ±0.006 rad 极轻微刚性风颤，整数倍频闭环
      this.lamp.object.rotation.z = 0.006 * wind * Math.sin(loopAngle * 11);
    }

    // ---- 火舌：残烬微小豆火、灯灭为 0、复燃腾起 0.24m 泪滴火舌 ----
    const flameFactor = lamp <= 0.001 ? 0 : 0.08 + 0.95 * Math.pow(Math.min(1.2, lamp / 1.2), 1.3);
    const emberFactor =
      Math.min(1, lamp * 0.45) +
      (smoothWindow(progress, 0.445, 0.54, 0.65) * 0.9 +
        smoothWindow(progress, 0.52, 0.585, 0.65) * 0.5);
    const smokeFactor =
      smoothWindow(progress, 0.38, 0.44, 0.53) * 0.75 +
      smoothWindow(progress, 0.86, 0.9, 0.98) * 0.4;
    this.fireFlame?.update({
      progress,
      elapsed,
      flame: flameFactor,
      emberEnergy: Math.min(1.4, emberFactor),
      smokeEnergy: Math.min(1, smokeFactor),
      riseScale: 1 + 1.4 * form,
    });

    // ---- 扇翅暖流：从蝶翼中点注入灯芯，随下扑一股股涌出 ----
    const source: [number, number, number] = [
      pose.position[0] + Math.sin(pose.yaw) * 0.06,
      pose.position[1] + 0.02,
      pose.position[2] + Math.cos(pose.yaw) * 0.06,
    ];
    const pulse = 0.72 + 0.55 * Math.max(0, -pose.beatWave);
    this.warmStream?.update({
      elapsed,
      progress,
      source,
      target: LAMP_WICK_POS,
      energy: fan * look.warmWashScale,
      pulse,
      pixelScale,
    });

    // ---- 融霜崩落与风雪 ----
    this.frostFall?.update({
      elapsed,
      progress,
      origin: pose.position,
      energy: frostShedEnergy(progress),
      wind,
      pixelScale,
    });
    this.windSnow?.update({
      elapsed,
      progress,
      energy: 0.18 + 0.72 * wind,
    });
    this.windSnow?.setWindX(0.3 + 1.35 * wind);

    // ---- 星图：320 颗来自灯焰火星源云，成形升空、逐星点亮、回收回火 ----
    const emberScale = 0.35 + 0.65 * Math.min(1.3, lamp);
    const sway = Math.sin(loopAngle * 9) * 0.008;
    for (let i = 0; i < STAR_MAP_COUNT; i += 1) {
      this.sources[i * 3] = LAMP_WICK_POS.x + this.emberOffsets[i * 3] * emberScale + sway * (i % 3);
      this.sources[i * 3 + 1] = LAMP_WICK_POS.y + this.emberOffsets[i * 3 + 1] * emberScale;
      this.sources[i * 3 + 2] = LAMP_WICK_POS.z + this.emberOffsets[i * 3 + 2] * emberScale;
    }
    starMap.update({
      elapsed,
      progress,
      sources: this.sources,
      form,
      return: ret,
      spin,
      energy: starE * look.starEnergyScale + 0.14 * boost,
      density: this.config.starDensity,
      viewportHeight,
      focusDistance: context.camera.position.distanceTo(FOCUS_POINT),
      aperture: this.config.bokehStrength,
      lineOpacity: look.lineOpacity,
      igniteProgress: igniteProgress(progress),
      igniteEnergy: igniteE,
    });

    // ---- 火种亮核：星核 → 蝶身 → 旧暖线 ----
    const seedPos = fireSeedPosition(progress, pose.position);
    if (this.seedCore) {
      this.seedCore.position.set(...seedPos);
      const mat = this.seedCore.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(1, seedE * 0.95);
      this.seedCore.visible = seedE > 0.002;
    }
    this.seedGlow?.update({
      elapsed: glowTime(loopAngle),
      progress,
      energy: seedE * 0.75,
      camera: context.camera,
    });
    if (this.seedGlow) this.seedGlow.object.position.set(...seedPos);

    // ---- 夜空、柔光与 look 介质（时钟用周期相位，p=0 与 p=1 逐项相等） ----
    const starTwinkleTime = (loopAngle * 7) / 1.4;
    const gTime = glowTime(loopAngle);
    const dustProgress = 0.5 - 0.5 * Math.cos(loopAngle);
    this.dome?.update({
      elapsed: gTime,
      progress,
      energy: (0.7 + 0.3 * sky) * look.domeGlowScale,
      camera: context.camera,
    });
    this.stars?.update({
      elapsed: starTwinkleTime,
      progress,
      energy: Math.min(1.8, sky * 1.8),
      camera: context.camera,
    });
    this.lampGlow?.update({
      elapsed: gTime,
      progress,
      energy: lamp * 0.28 * look.lampGlowScale,
      camera: context.camera,
    });
    this.warmWash?.update({
      elapsed: gTime,
      progress,
      energy: lamp * 0.22 * look.warmWashScale,
      camera: context.camera,
    });
    this.starCoreGlow?.update({
      elapsed: gTime,
      progress,
      // 星核平时不留任何孤立圆点，只在火种从星核诞生的窗口亮起（闭环：p=0 与 p=1 窗口均为 0）
      energy:
        (smoothWindow(progress, 0.735, 0.752, 0.772) * 0.26 + 0.05 * boost) * (1 - ret) * look.starGlowScale,
      camera: context.camera,
    });
    if (this.iceDust) {
      this.iceDust.setPixelHeight(viewportHeight);
      this.iceDust.update({
        progress: dustProgress,
        dawn: Math.min(1, warm * 0.28 + lamp * 0.5),
        energy: look.dustEnergy * (0.28 + 0.42 * frost),
      });
    }
    this.lampHalo?.update({
      elapsed: gTime,
      progress,
      energy: look.lampHaloScale * lamp * 0.16,
      camera: context.camera,
    });
    if (this.lampPoint) this.lampPoint.intensity = lamp * 4.8 * look.lampLight;

    // ---- 画面事件 cue：只在连续正向播放跨过锚点时触发一次 ----
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      for (const [at, kind, strength] of CUE_LIST) {
        if (this.lastProgress < at && progress >= at) context.emitCue(kind, strength);
      }
    }
    this.lastProgress = progress;

    context.setGrade({
      vignette: look.grade.vignette - 0.05 * form,
    });
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (key === 'look') {
      if (typeof value !== 'boolean' || value === this.config.look) return;
      this.config.look = value;
      this.applyLook();
      return;
    }
    if (typeof value !== 'number') return;
    switch (key) {
      case 'oldLineGlow':
        this.config.oldLineGlow = value;
        break;
      case 'starDensity':
        this.config.starDensity = value;
        break;
      case 'mapSpin':
        this.config.mapSpin = value;
        break;
      case 'frostGlow':
        this.config.frostGlow = value;
        break;
      case 'bokehStrength':
        this.config.bokehStrength = value;
        break;
      case 'bloomStrength':
        this.config.bloomStrength = value;
        this.context?.setBloom({ strength: value * this.look.bloom.strengthScale });
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = BUTTERFLY_PALETTES.find((palette) => palette.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.applyLook();
  }

  /** 把当前配色按 look 变换后写进主体、场层、介质与后处理；时间轴 / 运镜 / 形态不受影响 */
  private applyLook(): void {
    const look = BUTTERFLY_LOOKS[this.config.look ? 'cinematic' : 'natural'];
    this.look = look;
    const active = transformButterflyPalette(this.activePalette, look);
    const base = this.activePalette;

    this.butterfly?.applyPalette({
      membrane: active.membrane,
      frost: active.frost,
      vein: active.vein,
      oldWarm: active.oldWarm,
      body: active.body,
    });
    this.lamp?.applyPalette({
      wick: active.lamp,
      branch: active.branch,
      holder: active.holder,
      frost: active.frost,
    });
    this.starMap?.setPalette({
      cool: active.starCool,
      warm: active.starWarm,
      core: active.starCore,
    });
    this.dome?.setPalette({
      topColor: active.skyTop,
      midColor: active.skyMid,
      bottomColor: active.skyBottom,
      horizonGlow: active.horizonGlow,
    });
    this.stars?.setColor(active.backgroundStars);
    this.fireFlame?.setColors(
      tintDisplayColor(active.lamp, 1.35, 0.92, [1.12, 0.78, 0.42]),
      tintDisplayColor(active.starCore, 0.7, 1.12, [1, 1, 1]),
      tintDisplayColor(active.lamp, 1.2, 0.72, [1.15, 0.62, 0.34]),
    );
    this.warmStream?.setPalette(active.lamp, tintDisplayColor(active.starCore, 0.6, 1.1, [1, 1, 1]));
    this.frostFall?.setColors(active.frost, active.lamp);
    this.windSnow?.setColors(active.frost, active.membrane);
    this.lampGlow?.setColor?.(active.lamp);
    this.warmWash?.setColor?.(tintDisplayColor(active.lamp, 0.52, 1.05, [1, 1, 1]));
    this.starCoreGlow?.setColor?.(tintDisplayColor(active.lamp, 0.55, 0.98, [1, 1, 1]));
    this.seedGlow?.setColor?.(active.starCore);
    if (this.seedCore) (this.seedCore.material as THREE.MeshBasicMaterial).color.set(active.starCore);
    this.lampHalo?.setColor?.(tintDisplayColor(active.lamp, 0.5, 1.05, [1, 1, 1]));
    this.dome?.setAtmosphere({
      moonDir: [0.36, 0.62, -0.7],
      moonColor: tintDisplayColor(active.glow, 0.68, 1.0, [0.9, 1, 1.02]),
      shaftColor: tintDisplayColor(active.glow, 0.8, 1.0, [0.95, 1, 1]),
      mistColor: tintDisplayColor(active.glow, 0.85, 0.9, [0.9, 1, 1.05]),
      hazeEnergy: look.moonHazeScale * 0.26,
      shaftEnergy: look.shaftEnergy * 0.2,
      mistEnergy: look.mistEnergy * 0.08,
      mistHeight: -0.03,
    });
    this.iceDust?.setPalette(active.membrane, active.frost, tintDisplayColor(base.lamp, 0.45, 1.05, [1, 1, 1]));
    if (this.lampPoint) this.lampPoint.color.set(active.lamp);
    this.starCoreGlow?.object.scale.set(this.config.look ? 0.2 : 0.24, this.config.look ? 0.2 : 0.24, 1);

    const context = this.context;
    if (!context) return;
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength * look.bloom.strengthScale,
      radius: look.bloom.radius,
      threshold: look.bloom.threshold,
    });
    context.setExposure(look.exposure);
    context.setGrade({
      vignette: look.grade.vignette,
      grain: look.grade.grain,
      contrast: look.grade.contrast,
      lift: look.grade.lift,
      saturation: look.grade.saturation,
      shadowTint: look.grade.shadowTint,
      highlightTint: look.grade.highlightTint,
      chromatic: look.grade.chromatic,
      dither: 1,
    });
    context.setBackground(active.skyTop);
    context.setFog(
      tintDisplayColor(active.skyMid, look.fogColor.sat, look.fogColor.gain, look.fogColor.shift),
      look.fogDensity,
    );
  }

  public dispose(): void {
    this.butterfly = null;
    this.lamp = null;
    this.starMap = null;
    this.dome = null;
    this.stars = null;
    this.fireFlame = null;
    this.warmStream = null;
    this.frostFall = null;
    this.windSnow = null;
    this.lampGlow = null;
    this.warmWash = null;
    this.starCoreGlow = null;
    this.seedGlow = null;
    this.seedCore = null;
    this.iceDust = null;
    this.lampHalo = null;
    this.lampPoint = null;
    this.context = null;
  }
}

function glowTime(loopAngle: number): number {
  return Math.sin(loopAngle) * 6;
}

/** 平滑钟形窗口，用于火星与烟的发射强度（端点解析为 0） */
function smoothWindow(p: number, start: number, peak: number, end: number): number {
  if (p <= start || p >= end) return 0;
  const t = p <= peak ? (p - start) / Math.max(1e-6, peak - start) : 1 - (p - peak) / Math.max(1e-6, end - peak);
  return t * t * (3 - 2 * t);
}

export function createButterflyStarmapEffect(): SceneModule {
  return new ButterflyStarmapEffect();
}
