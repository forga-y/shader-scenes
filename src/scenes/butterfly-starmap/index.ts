import * as THREE from 'three';
import {
  createGradientDome,
  createLayeredStars,
  createSoftGlow,
  createStarMap,
  type EffectLayer,
  type GradientDomeLayer,
  type LayeredStars,
  type StarMapLayer,
} from '../../effects';
import {
  createFrostButterflySubject,
  createNightLampSubject,
  type FrostButterflySubject,
  type NightLampSubject,
} from '../../subjects';
import type {
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { BUTTERFLY_CAMERA_MOVE } from './cameraMove';
import {
  butterflyPose,
  echoEnergy,
  frostCoverage,
  lampEnergy,
  oldLineEnergy,
  skyEnergy,
  starForm,
  starReturn,
  starSpin,
  vignetteFor,
  warmFlow,
} from './choreography';
import {
  BUTTERFLY_CAMERA_PRESETS,
  BUTTERFLY_PALETTES,
  type ButterflyPaletteSpec,
} from './config';

const BUTTERFLY_DURATION = 30;
const STAR_MAP_COUNT = 320;
const FIRST_STAR_AT = 0.25;
const LAST_RETURN_AT = 0.8167;
const FOCUS_POINT = new THREE.Vector3(0, 2.05, 0);

/**
 * 《霜蝶 · 翅上的星图》时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/butterfly-starmap.md`（翅纹变成路，路再把翅纹还回来）。
 */
const BUTTERFLY_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: BUTTERFLY_DURATION,
  phases: [
    { id: 'frost-still', label: '霜翅·未醒', start: 0.0, end: 0.125 },
    { id: 'lamp-near', label: '灯近·微暖', start: 0.125, end: 0.25 },
    { id: 'frost-thaw', label: '霜融·星生', start: 0.25, end: 0.375 },
    { id: 'map-unfold', label: '展图·星路', start: 0.375, end: 0.5 },
    { id: 'empty-wings', label: '空翅·星满', start: 0.5, end: 0.625 },
    { id: 'follow-map', label: '循路·归飞', start: 0.625, end: 0.75 },
    { id: 'stars-return', label: '收星·回暖', start: 0.75, end: 0.875 },
    { id: 'frost-restore', label: '霜复·待光', start: 0.875, end: 1.0 },
  ],
};

/** 主体取景框：横屏容纳栖枝 → 蝶 → 星图；竖屏收窄但四翅与星图仍同框。 */
const BUTTERFLY_SUBJECT_FRAME: SubjectFrame = {
  target: [0, 1.78, 0],
  halfWidth: 1.65,
  halfHeight: 1.45,
  padding: 1.06,
  portrait: {
    target: [0, 1.82, 0],
    halfWidth: 1.45,
    halfHeight: 1.75,
    padding: 1.06,
  },
};

interface ButterflyRuntimeConfig {
  oldLineGlow: number;
  starDensity: number;
  mapSpin: number;
  frostGlow: number;
  bokehStrength: number;
  bloomStrength: number;
}

const DEFAULT_RUNTIME_CONFIG: ButterflyRuntimeConfig = {
  oldLineGlow: 1.0,
  starDensity: 1.0,
  mapSpin: 1.0,
  frostGlow: 1.0,
  bokehStrength: 0.35,
  bloomStrength: 0.5,
};

/**
 * 《霜蝶 · 翅上的星图》场景（物理主体 + 场粒子）。
 *
 * - 物体：霜蝶（四翅 / 翅脉 / 霜晶 / 旧暖线）与将熄的灯、栖枝；
 * - 效果：320 颗同一批星点的翅上霜晶 → 夜空星图 → 回脉暖线三形态，渐变天幕、分层星与两团柔光；
 * - 场景自身：八幕 30s 时间轴、叙事包络、6 分镜运镜、3 机位预设、6 参数、4 套配色。
 *
 * 场景只做编排：所有运动按归一化进度解析求值，不存状态，F0001 ≡ F1801。
 */
export class ButterflyStarmapEffect implements SceneModule {
  public readonly id = 'butterfly-starmap';

  private context: SceneContext | null = null;
  private config: ButterflyRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
  private activePalette: ButterflyPaletteSpec = BUTTERFLY_PALETTES[0];

  private butterfly: FrostButterflySubject | null = null;
  private lamp: NightLampSubject | null = null;
  private starMap: StarMapLayer | null = null;
  private dome: GradientDomeLayer | null = null;
  private stars: LayeredStars | null = null;
  private lampGlow: EffectLayer<THREE.Mesh> | null = null;
  private starCoreGlow: EffectLayer<THREE.Mesh> | null = null;

  private readonly sourceBuffer = new Float32Array(STAR_MAP_COUNT * 3);
  private lastProgress = 0;
  private pointerBoostAt = -1e9;

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.activePalette;

    context.setLightingMood('nocturnal-cool');

    // ---- 物体：霜蝶（翅纹是地图的源头与终点） ----
    const butterfly = createFrostButterflySubject({
      palette: {
        membrane: palette.membrane,
        frost: palette.frost,
        vein: palette.vein,
        oldWarm: palette.oldWarm,
        body: palette.body,
      },
      seed: 20261221,
    });
    this.butterfly = butterfly;
    context.scene.add(butterfly.object);
    context.disposables.trackObject(butterfly.object);
    context.disposables.defer(() => butterfly.dispose());

    // ---- 物体：将熄的灯与细枯枝（不是展台） ----
    const lamp = createNightLampSubject({
      palette: { wick: palette.lamp, branch: palette.branch, holder: palette.holder },
    });
    this.lamp = lamp;
    context.scene.add(lamp.object);
    context.disposables.trackObject(lamp.object);
    context.disposables.defer(() => lamp.dispose());

    // ---- 效果：星图（同一批 320 颗星点，由翅脉采样点映射） ----
    const starMap = createStarMap({
      count: STAR_MAP_COUNT,
      seed: 20261221,
      center: [0, 2.6, 0],
      radius: 1.5,
      tilt: 18,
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

    // ---- 效果：墨蓝渐变天幕 + 三层星 ----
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
      seed: 20261221,
      farColor: palette.backgroundStars,
      midColor: palette.backgroundStars,
      nearColor: palette.starWarm,
      focus: [0, 1.9, 0],
    });
    this.stars = stars;
    context.scene.add(stars.object);
    context.disposables.trackObject(stars.object);
    context.disposables.defer(() => stars.dispose());

    // ---- 效果：灯芯柔光与星图核柔光（Bloom 只抓这两处与旧暖线） ----
    const lampGlow = createSoftGlow({
      color: palette.lamp,
      scale: [0.46, 0.46],
      position: [0.48, 0.975, 0.075],
      flatten: 1.0,
      coreFalloff: 5.4,
      depthTest: false,
      name: 'lamp-wick-glow',
    });
    this.lampGlow = lampGlow;
    context.scene.add(lampGlow.object);
    context.disposables.trackObject(lampGlow.object);
    context.disposables.defer(() => lampGlow.dispose());

    const starCoreGlow = createSoftGlow({
      color: palette.starCore,
      scale: [0.6, 0.6],
      position: [0, 2.6, 0],
      flatten: 1.0,
      coreFalloff: 6.2,
      depthTest: false,
      name: 'star-map-core-glow',
    });
    this.starCoreGlow = starCoreGlow;
    context.scene.add(starCoreGlow.object);
    context.disposables.trackObject(starCoreGlow.object);
    context.disposables.defer(() => starCoreGlow.dispose());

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

    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.5,
      threshold: 0.88,
    });
    context.setExposure(1.02);
    context.setGrade({
      vignette: 0.34,
      grain: 0.035,
      contrast: 0.16,
      lift: 0.025,
      saturation: 0.98,
      shadowTint: '#24344a',
      highlightTint: '#f6ecd8',
      chromatic: 0.001,
      dither: 1.0,
    });
    context.setBackground(palette.skyTop);
    context.setFog(palette.skyMid, 0.011);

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

    // ---- 叙事包络 ----
    const pose = butterflyPose(progress, context.reducedMotion);
    const frost = Math.min(1, frostCoverage(progress) * this.config.frostGlow);
    const warm = warmFlow(progress);
    const oldLine = Math.min(1.2, oldLineEnergy(progress) * this.config.oldLineGlow + 0.22 * boost);
    const form = starForm(progress);
    const ret = starReturn(progress);
    const spin = starSpin(progress, this.config.mapSpin * (context.reducedMotion ? 0.4 : 1));
    const lamp = Math.min(1.3, lampEnergy(progress) + 0.12 * boost);
    const echo = echoEnergy(progress);
    const sky = skyEnergy(progress);
    const viewportHeight = context.renderer.domElement.height || 1080;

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
    this.lamp?.update(lamp);

    // ---- 效果：翅脉世界坐标 → 同一批 320 颗星点的三形态 ----
    const sources = butterfly.sampleVeinWorld(STAR_MAP_COUNT, this.sourceBuffer);
    starMap.update({
      elapsed,
      progress,
      sources,
      form,
      return: ret,
      spin,
      energy: 0.34 + 0.78 * form + 0.22 * echo + 0.12 * boost,
      density: this.config.starDensity,
      viewportHeight,
      focusDistance: context.camera.position.distanceTo(FOCUS_POINT),
      aperture: this.config.bokehStrength,
    });

    // ---- 夜空与柔光 ----
    this.dome?.update({ elapsed, progress, energy: 0.7 + 0.3 * sky });
    this.stars?.update({ elapsed, progress, energy: Math.min(1.8, sky * 1.8), camera: context.camera });
    this.lampGlow?.update({ elapsed, progress, energy: lamp * 0.62, camera: context.camera });
    this.starCoreGlow?.update({
      elapsed,
      progress,
      energy: form * (0.22 + 0.42 * echo) + 0.1 * boost,
      camera: context.camera,
    });

    // ---- 画面事件 cue：只在连续正向播放跨过锚点时触发一次 ----
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      if (this.lastProgress < FIRST_STAR_AT && progress >= FIRST_STAR_AT) {
        context.emitCue('chime', 0.8);
      }
      if (this.lastProgress < LAST_RETURN_AT && progress >= LAST_RETURN_AT) {
        context.emitCue('dew', 0.9);
      }
    }
    this.lastProgress = progress;

    context.setGrade({ vignette: vignetteFor(progress) });
  }

  public setParam(key: string, value: SceneParamValue): void {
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
        this.context?.setBloom({ strength: value });
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = BUTTERFLY_PALETTES.find((palette) => palette.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.butterfly?.applyPalette({
      membrane: found.membrane,
      frost: found.frost,
      vein: found.vein,
      oldWarm: found.oldWarm,
      body: found.body,
    });
    this.lamp?.applyPalette({ wick: found.lamp, branch: found.branch, holder: found.holder });
    this.starMap?.setPalette({
      cool: found.starCool,
      warm: found.starWarm,
      core: found.starCore,
    });
    this.dome?.setPalette({
      topColor: found.skyTop,
      midColor: found.skyMid,
      bottomColor: found.skyBottom,
      horizonGlow: found.horizonGlow,
    });
    this.stars?.setColor(found.backgroundStars);
    this.lampGlow?.setColor?.(found.lamp);
    this.starCoreGlow?.setColor?.(found.starCore);

    this.context?.setBackground(found.skyTop);
    this.context?.setFog(found.skyMid, 0.011);
  }

  public dispose(): void {
    this.butterfly = null;
    this.lamp = null;
    this.starMap = null;
    this.dome = null;
    this.stars = null;
    this.lampGlow = null;
    this.starCoreGlow = null;
    this.context = null;
  }
}

export function createButterflyStarmapEffect(): SceneModule {
  return new ButterflyStarmapEffect();
}
