import * as THREE from 'three';
import {
  createGradientDome,
  createLayeredStars,
  createLightPlume,
  createSoftGlow,
  type EffectLayer,
  type GradientDomeLayer,
  type LayeredStars,
  type LightPlumeLayer,
} from '../../effects';
import {
  STAR_BOTTLE_MOUTH_Y,
  createStarBottlePlinth,
  createStarBottleSubject,
  type StarBottlePlinth,
  type StarBottleSubject,
} from '../../subjects/objects';
import type {
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { FOUNTAIN_CAMERA_MOVE } from './cameraMove';
import {
  coreGlow,
  corePressure,
  echoEnergy,
  firstFilament,
  footGlowFor,
  galaxyForm,
  galaxySpin,
  mouthGlow,
  plumeEnergy,
  seaLevel,
  skyEnergy,
  vignetteFor,
} from './choreography';
import {
  FOUNTAIN_CAMERA_PRESETS,
  FOUNTAIN_PALETTES,
  type FountainPaletteSpec,
} from './config';

const FOUNTAIN_DURATION = 30;

/**
 * 《星屑琉璃瓶 · 倒出一片星海》时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/particle-fountain.md`（瓶里养着一片光，它被倒出来旋成一片星海，然后被收回瓶中）：
 *
 * | 幕 | 进度 | 时间 | 幕名 | 画面 |
 * | :--- | :--- | :--- | :--- | :--- |
 * | 1 | 0.0000–0.1167 | 0–3.5s | 瓶中·微澜 | 静瓶：光海 0.52 缓慢起伏、悬浮星屑游动、瓶脚柔光；瓶口无光 |
 * | 2 | 0.1167–0.2333 | 3.5–7s | 蓄光·将满 | 液面升到 0.80、光核变亮；约 F0401 瓶口溢出第一缕光丝 |
 * | 3 | 0.2333–0.3833 | 7–11.5s | 涌出·成泉 | F0421 第一束光冲出瓶口；羽流升腾、减速、悬停成雾团；液面下降 |
 * | 4 | 0.3833–0.5333 | 11.5–16s | 旋开·星海 | 雾团旋转展开成倾斜盘面；F0811 旋臂可辨；F0961 星海完整、发射关闭 |
 * | 5 | 0.5333–0.6833 | 16–20.5s | 空瓶·星海 | 高潮：瓶只剩玻璃轮廓（液面 0.12），星海完整缓慢自转；F1111 核球最亮 |
 * | 6 | 0.6833–0.8167 | 20.5–24.5s | 归潮·漏斗 | 外缘先收、被瓶口吸成漏斗；F1381 漏斗最盛；F1471 最后一缕落回 |
 * | 7 | 0.8167–0.9167 | 24.5–27.5s | 盈满·回响 | 瓶内比开场更亮、光晕外扩；F1561 回响峰值 |
 * | 8 | 0.9167–1.0000 | 27.5–30s | 归静·待明 | 亮度与液面回到开场；F1801 ≡ F0001 |
 */
const FOUNTAIN_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: FOUNTAIN_DURATION,
  phases: [
    { id: 'still-vessel', label: '瓶中·微澜', start: 0.0, end: 0.1167 },
    { id: 'gathering', label: '蓄光·将满', start: 0.1167, end: 0.2333 },
    { id: 'plume', label: '涌出·成泉', start: 0.2333, end: 0.3833 },
    { id: 'unfold', label: '旋开·星海', start: 0.3833, end: 0.5333 },
    { id: 'empty-vessel', label: '空瓶·星海', start: 0.5333, end: 0.6833 },
    { id: 'funnel', label: '归潮·漏斗', start: 0.6833, end: 0.8167 },
    { id: 'echo', label: '盈满·回响', start: 0.8167, end: 0.9167 },
    { id: 'loop-close', label: '归静·待明', start: 0.9167, end: 1.0 },
  ],
};

/** 星海中心 / 半径 / 倾角：盘面必须整体高于瓶口，并朝相机一侧下倾才读得出旋臂 */
const GALAXY_CENTER: [number, number, number] = [0, 3.5, 0];
const GALAXY_RADIUS = 2.3;
const GALAXY_TILT = 24;
/** 景深对焦点：瓶口与星海之间的羽流轴 */
const FOCUS_POINT = new THREE.Vector3(0, 2.6, 0);
/** 画面事件进度：第一束光冲出瓶口 / 最后一缕光落回瓶口 */
const FIRST_BURST_AT = 0.2333;
const LAST_RETURN_AT = 0.8167;

interface FountainRuntimeConfig {
  fountainPower: number;
  starDensity: number;
  galaxySpin: number;
  seaGlow: number;
  bokehStrength: number;
  bloomStrength: number;
}

const DEFAULT_RUNTIME_CONFIG: FountainRuntimeConfig = {
  fountainPower: 1.0,
  starDensity: 1.0,
  galaxySpin: 1.0,
  seaGlow: 1.0,
  bokehStrength: 0.4,
  bloomStrength: 0.55,
};

/** 主体取景框：横屏把「瓶 → 瓶口 → 羽流 → 星海」整条垂直轴放进来；竖屏收窄、上移 */
const FOUNTAIN_SUBJECT_FRAME: SubjectFrame = {
  target: [0, 2.25, 0],
  halfWidth: 3.0,
  halfHeight: 2.7,
  padding: 1.05,
  portrait: {
    target: [0, 2.4, 0],
    halfWidth: 2.8,
    halfHeight: 2.9,
    padding: 1.05,
  },
};

/**
 * 《星屑琉璃瓶 · 倒出一片星海》场景（物理主体 + 场粒子）。
 *
 * 一件讲「倒出与收回」的夜景：
 * - 物体（`subjects/objects/starBottle`）：有壁厚的琉璃瓶 + 瓶内光海（液体 / 液面 / 光核 / 悬浮星屑），
 *   以及瓶脚下的薄砚石台（顶面径向焦散，不是厚圆柱展台）。
 *   `level`（液面高度）是全片最重要的读数：瓶里还剩多少光；
 * - 效果：`lightPlume`（约 26,000 颗同一批粒子的涌泉 / 星海 / 漏斗三形态，全部按进度解析求值）、
 *   渐变天幕、分层星空、瓶口 / 瓶脚 / 第一缕光丝三团柔光；
 * - 场景自身：八幕 30s 时间轴、叙事包络、6 分镜运镜、3 机位预设、6 个参数、4 套配色。
 *
 * 场景只做编排：不构造主体几何、不写粒子着色器。所有运动由归一化进度解析求值（不存状态），
 * 因此拖动时间轴、暂停、循环都落在同一帧画面，F0001 ≡ F1801。
 */
export class ParticleFountainEffect implements SceneModule {
  public readonly id = 'particle-fountain';

  private context: SceneContext | null = null;
  private config: FountainRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
  private activePalette: FountainPaletteSpec = FOUNTAIN_PALETTES[0];

  private bottle: StarBottleSubject | null = null;
  private plinth: StarBottlePlinth | null = null;
  private plume: LightPlumeLayer | null = null;
  private dome: GradientDomeLayer | null = null;
  private stars: LayeredStars | null = null;
  private footGlow: EffectLayer<THREE.Mesh> | null = null;
  private mouthGlowLayer: EffectLayer<THREE.Mesh> | null = null;
  private filament: EffectLayer<THREE.Mesh> | null = null;

  private lastProgress = 0;
  private pointerBoostAt = -1e9;

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.activePalette;

    // 冷调夜色：瓶与石台靠边光读出形体，暖只留给光核、核球与瓶口回响
    context.setLightingMood('nocturnal-cool');

    // ---- 物体：星屑琉璃瓶（瓶内光海的液面高度就是读数） ----
    const bottle = createStarBottleSubject({
      palette: {
        glass: palette.glass,
        rim: palette.rim,
        seaDeep: palette.seaDeep,
        seaSurface: palette.seaSurface,
        core: palette.core,
        mote: palette.mote,
      },
      // 玻璃高光 / 边缘光跟着场景三点光走，机位转动后依然贴着瓶形
      lighting: context.lighting,
    });
    this.bottle = bottle;
    context.scene.add(bottle.object);
    context.disposables.trackObject(bottle.object);
    context.disposables.defer(() => bottle.dispose());

    // ---- 夜石台：薄砚石，不是展台；顶面只有瓶脚一圈随光海呼吸的冷蓝焦散 ----
    const plinth = createStarBottlePlinth({
      stone: palette.plinth,
      light: palette.footGlow,
    });
    this.plinth = plinth;
    context.scene.add(plinth.object);
    context.disposables.trackObject(plinth.object);
    context.disposables.defer(() => plinth.dispose());

    // ---- 效果：墨蓝渐变天幕 + 三层星 ----
    const dome = createGradientDome({
      topColor: palette.skyTop,
      midColor: palette.skyMid,
      bottomColor: palette.skyBottom,
      horizonGlow: palette.horizonGlow,
      glow: 0.28,
    });
    this.dome = dome;
    context.scene.add(dome.object);
    context.disposables.trackObject(dome.object);
    context.disposables.defer(() => dome.dispose());

    const stars = createLayeredStars({
      farCount: context.isSoftwareGl ? 520 : 900,
      midCount: context.isSoftwareGl ? 160 : 260,
      nearCount: context.isSoftwareGl ? 14 : 26,
      radius: 46,
      seed: 20260808,
      farColor: palette.backgroundStars,
      midColor: palette.backgroundStars,
      nearColor: palette.starWarm,
      focus: [0, 2.4, 0],
    });
    this.stars = stars;
    context.scene.add(stars.object);
    context.disposables.trackObject(stars.object);
    context.disposables.defer(() => stars.dispose());

    // ---- 效果：光羽（约 26,000 颗同一批粒子的涌泉 / 星海 / 漏斗） ----
    const plume = createLightPlume({
      count: context.isSoftwareGl ? 12000 : 26000,
      streams: 44,
      seed: 20260808,
      duration: FOUNTAIN_DURATION,
      mouth: [0, STAR_BOTTLE_MOUTH_Y, 0],
      mouthRadius: 0.1,
      galaxyCenter: GALAXY_CENTER,
      galaxyRadius: GALAXY_RADIUS,
      galaxyTilt: GALAXY_TILT,
      drag: 2.4,
      palette: {
        warm: palette.starWarm,
        cool: palette.starCool,
        core: palette.starCore,
      },
    });
    this.plume = plume;
    context.scene.add(plume.object);
    context.disposables.trackObject(plume.object);
    context.disposables.defer(() => plume.dispose());

    // ---- 效果：瓶脚柔光 / 瓶口光晕 / 第一缕光丝 ----
    const footGlow = createSoftGlow({
      color: palette.footGlow,
      scale: [1.3, 0.55],
      position: [0, 0.02, 0],
      flatten: 2.3,
      coreFalloff: 3.2,
      depthTest: false,
      name: 'bottle-foot-glow',
    });
    this.footGlow = footGlow;
    context.scene.add(footGlow.object);
    context.disposables.trackObject(footGlow.object);
    context.disposables.defer(() => footGlow.dispose());

    const mouthGlow = createSoftGlow({
      color: palette.mouthGlow,
      scale: [1.5, 1.5],
      position: [0, STAR_BOTTLE_MOUTH_Y + 0.1, 0],
      flatten: 1.0,
      coreFalloff: 4.2,
      depthTest: false,
      name: 'bottle-mouth-glow',
    });
    this.mouthGlowLayer = mouthGlow;
    context.scene.add(mouthGlow.object);
    context.disposables.trackObject(mouthGlow.object);
    context.disposables.defer(() => mouthGlow.dispose());

    const filament = createSoftGlow({
      color: palette.rim,
      scale: [0.16, 0.3],
      position: [0, STAR_BOTTLE_MOUTH_Y + 0.1, 0],
      flatten: 0.16,
      coreFalloff: 3.0,
      depthTest: false,
      name: 'first-filament',
    });
    this.filament = filament;
    context.scene.add(filament.object);
    context.disposables.trackObject(filament.object);
    context.disposables.defer(() => filament.dispose());

    // ---- 指针互动：轻拂 / 点击让瓶口与光核亮一下（暂停时仍可互动；用真实时钟衰减） ----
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

    // ---- 后处理：高阈值 Bloom（只抓光核、核球、口沿亮线与最亮的粒子） ----
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.5,
      threshold: 0.86,
    });
    context.setExposure(1.05);
    context.setGrade({
      vignette: 0.38,
      grain: 0.04,
      contrast: 0.18,
      lift: 0.03,
      saturation: 1.0,
      shadowTint: '#2c4660',
      highlightTint: '#f6ecd8',
      chromatic: 0.001,
      dither: 1.0,
    });
    context.setBackground(palette.skyTop);
    context.setFog(palette.skyMid, 0.012);

    this.lastProgress = 0;
    this.pointerBoostAt = -1e9;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return FOUNTAIN_TIMELINE_SPEC;
  }

  public getCameraMove() {
    return FOUNTAIN_CAMERA_MOVE;
  }

  public getSubjectFrame(): SubjectFrame {
    return FOUNTAIN_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return FOUNTAIN_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    const bottle = this.bottle;
    const plume = this.plume;
    if (!context || !bottle || !plume) return;

    const duration = timeline ? timeline.duration : FOUNTAIN_DURATION;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const playing = timeline ? timeline.isPlaying : true;

    // 指针互动：真实时钟衰减，暂停时同样有效
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const boost = Math.max(0, 1 - (now - this.pointerBoostAt) / 900);

    // ---- 叙事包络 ----
    const level = seaLevel(progress);
    const pressure = Math.min(1.3, corePressure(progress) * this.config.seaGlow + 0.2 * boost);
    const echo = echoEnergy(progress);
    const form = galaxyForm(progress);
    const spinRate = this.config.galaxySpin * (context.reducedMotion ? 0.4 : 1);
    const spin = galaxySpin(progress, spinRate);
    const core = coreGlow(progress);
    const mouth = Math.min(1.4, mouthGlow(progress) + 0.45 * boost);
    const filamentEnergy = firstFilament(progress);
    const sky = skyEnergy(progress);

    const viewportHeight = context.renderer.domElement.height || 1080;

    // ---- 瓶与光海：液面高度是读数 ----
    bottle.update({ progress, level, pressure, echo, viewportHeight });
    this.plinth?.update({ pressure, echo });

    // ---- 光羽：同一批粒子的涌泉 / 星海 / 漏斗 ----
    plume.update({
      elapsed,
      progress,
      energy: plumeEnergy(progress),
      camera: context.camera,
      form,
      spin,
      coreGlow: core,
      power: this.config.fountainPower,
      density: this.config.starDensity,
      viewportHeight,
      focusDistance: context.camera.position.distanceTo(FOCUS_POINT),
      aperture: this.config.bokehStrength,
    });

    // ---- 夜空与柔光 ----
    this.dome?.update({ elapsed, progress, energy: 0.6 + 0.4 * sky });
    this.stars?.update({ elapsed, progress, energy: Math.min(1.6, sky * 1.5), camera: context.camera });
    this.footGlow?.update({
      elapsed,
      progress,
      energy: 0.25 * footGlowFor(progress) * this.config.seaGlow * (1 + 0.5 * echo),
      camera: context.camera,
    });
    this.mouthGlowLayer?.update({
      elapsed,
      progress,
      energy: mouth * 0.85,
      camera: context.camera,
    });

    // 第一缕光丝：从口沿探出又收回（蓄光到顶的信号）
    const filament = this.filament;
    if (filament) {
      filament.update({ elapsed, progress, energy: filamentEnergy * 1.15, camera: context.camera });
      filament.object.position.y = STAR_BOTTLE_MOUTH_Y + 0.08 + 0.3 * filamentEnergy;
      filament.object.scale.set(0.16, 0.3 + 0.6 * filamentEnergy, 1);
    }

    // ---- 画面事件 cue：只在连续正向播放跨过事件进度时各触发一次 ----
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      if (this.lastProgress < FIRST_BURST_AT && progress >= FIRST_BURST_AT) {
        context.emitCue('chime', 0.9);
      }
      if (this.lastProgress < LAST_RETURN_AT && progress >= LAST_RETURN_AT) {
        context.emitCue('dew', 0.8);
      }
    }
    this.lastProgress = progress;

    // ---- 呼吸暗角 ----
    context.setGrade({ vignette: vignetteFor(progress) });
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'fountainPower':
        this.config.fountainPower = value;
        break;
      case 'starDensity':
        this.config.starDensity = value;
        break;
      case 'galaxySpin':
        this.config.galaxySpin = value;
        break;
      case 'seaGlow':
        this.config.seaGlow = value;
        break;
      case 'bokehStrength':
        this.config.bokehStrength = value;
        break;
      case 'bloomStrength':
        this.config.bloomStrength = value;
        this.context?.setBloom({ strength: value });
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = FOUNTAIN_PALETTES.find((palette) => palette.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.bottle?.applyPalette({
      glass: found.glass,
      rim: found.rim,
      seaDeep: found.seaDeep,
      seaSurface: found.seaSurface,
      core: found.core,
      mote: found.mote,
    });
    this.plume?.setPalette({ warm: found.starWarm, cool: found.starCool, core: found.starCore });
    this.dome?.setPalette({
      topColor: found.skyTop,
      midColor: found.skyMid,
      bottomColor: found.skyBottom,
      horizonGlow: found.horizonGlow,
    });
    this.stars?.setColor(found.backgroundStars);
    this.footGlow?.setColor?.(found.footGlow);
    this.mouthGlowLayer?.setColor?.(found.mouthGlow);
    this.filament?.setColor?.(found.rim);

    this.plinth?.applyPalette({ stone: found.plinth, light: found.footGlow });

    this.context?.setBackground(found.skyTop);
    this.context?.setFog(found.skyMid, 0.012);
  }

  public dispose(): void {
    this.bottle = null;
    this.plinth = null;
    this.plume = null;
    this.dome = null;
    this.stars = null;
    this.footGlow = null;
    this.mouthGlowLayer = null;
    this.filament = null;
    this.context = null;
  }
}

export function createParticleFountainEffect(): SceneModule {
  return new ParticleFountainEffect();
}
