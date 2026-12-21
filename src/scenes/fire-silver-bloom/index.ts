import * as THREE from 'three';
import {
  createFireAshBloom,
  createGradientDome,
  createLayeredStars,
  createSoftGlow,
  type EffectLayer,
  type FireAshLayer,
  type GradientDomeLayer,
  type LayeredStars,
} from '../../effects';
import {
  createAshGroundSubject,
  createCharredTreeSubject,
  type AshGroundSubject,
  type CharredTreeSubject,
} from '../../subjects';
import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createFireBloomCameraMove } from './cameraMove';
import {
  budBreath,
  budEnergy,
  crackEnergy,
  emberEnergy,
  flowerGlow,
  skyEnergy,
  vignetteFor,
} from './choreography';
import {
  FIRE_BLOOM_CAMERA_PRESETS,
  FIRE_BLOOM_PALETTES,
  type FireBloomPaletteSpec,
} from './config';

const FIRE_BLOOM_DURATION = 30;
/** 同一批场粒子的数量：12 簇 × 36 颗；软件光栅降级时减半 */
const BLOOM_COUNT = 432;
/** F0451 第一簇炸开 → chime */
const FIRST_BURST_AT = 0.25;
/** F1351 灰入树皮 → dew */
const ASH_ENTER_AT = 0.75;
const FOCUS_POINT = new THREE.Vector3(0, 1.55, 0);

/**
 * 《火树银花 · 灰烬里的春》时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/fire-silver-bloom.md`（火把春天烧进疤里）。
 */
const FIRE_BLOOM_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: FIRE_BLOOM_DURATION,
  phases: [
    { id: 'charred-ember', label: '焦枝·余烬', start: 0.0, end: 0.125 },
    { id: 'fuse-rise', label: '引线·升空', start: 0.125, end: 0.25 },
    { id: 'burst-silver', label: '炸开·银花', start: 0.25, end: 0.375 },
    { id: 'ash-roost', label: '落灰·栖枝', start: 0.375, end: 0.5 },
    { id: 'silver-bloom', label: '焦枝·银花', start: 0.5, end: 0.625 },
    { id: 'wither-ash', label: '花谢·化灰', start: 0.625, end: 0.75 },
    { id: 'ash-enter-bud', label: '灰入·芽醒', start: 0.75, end: 0.875 },
    { id: 'night-await', label: '夜尽·待明', start: 0.875, end: 1.0 },
  ],
};

/**
 * 场景级取景框（默认预设 `tree-and-sky` 使用）：只框住焦树本体，
 * 让运镜的 dolly 有推近到树皮微距的余量（contain 下推近不得越过该框的取景距离）；
 * 高潮帧的「焦树 + 十二簇」由分镜 5 的 dolly / target 偏移完成。
 */
const FIRE_BLOOM_SUBJECT_FRAME: SubjectFrame = {
  target: [0, 2.05, 0],
  halfWidth: 1.5,
  halfHeight: 1.7,
  padding: 1.05,
  portrait: {
    target: [0, 2.05, 0],
    halfWidth: 1.35,
    halfHeight: 1.8,
    padding: 1.05,
  },
};

interface FireBloomRuntimeConfig {
  fireworkEnergy: number;
  ashDensity: number;
  flowerSize: number;
  budGlow: number;
  bokehStrength: number;
  bloomStrength: number;
}

const DEFAULT_RUNTIME_CONFIG: FireBloomRuntimeConfig = {
  fireworkEnergy: 1.0,
  ashDensity: 1.0,
  flowerSize: 1.0,
  budGlow: 1.0,
  bokehStrength: 0.06,
  bloomStrength: 0.5,
};

/**
 * 《火树银花 · 灰烬里的春》场景（物理主体 + 场粒子）。
 *
 * - 物体：烧焦的树（主干 / 六主枝 / 十二细枝、树皮裂纹、六处旧银芽）与暗地面；
 * - 效果：同一批 432 颗粒子的烟花 / 银灰 / 银花三形态，渐变天幕、三层星、爆心与银花柔光；
 * - 场景自身：八幕 30s 时间轴、叙事包络、8 分镜运镜、3 机位预设、6 参数、4 套配色。
 *
 * 场景只做编排：所有运动按归一化进度解析求值，不存状态，F0001 ≡ F1801。
 */
export class FireSilverBloomEffect implements SceneModule {
  public readonly id = 'fire-silver-bloom';

  private context: SceneContext | null = null;
  private config: FireBloomRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
  private activePalette: FireBloomPaletteSpec = FIRE_BLOOM_PALETTES[0];
  private cameraMove: CameraMove = createFireBloomCameraMove(4 / 3);

  private tree: CharredTreeSubject | null = null;
  private ground: AshGroundSubject | null = null;
  private bloom: FireAshLayer | null = null;
  private dome: GradientDomeLayer | null = null;
  private stars: LayeredStars | null = null;
  private flowerGlowLayer: EffectLayer<THREE.Mesh> | null = null;

  private bloomCount = BLOOM_COUNT;
  private readonly sourceBuffer = new Float32Array(BLOOM_COUNT * 3);
  private lastProgress = 0;
  private pointerBoostAt = -1e9;

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.activePalette;
    const lowPower = context.isSoftwareGl;

    context.setLightingMood('nocturnal-cool');

    // 运镜随画幅构造：竖屏放大 dolly，保证十二簇银花完整同框
    this.cameraMove = createFireBloomCameraMove(context.camera.aspect);

    // ---- 物体：焦树（火之后的证人：裂纹是落点，旧芽首尾都在） ----
    const tree = createCharredTreeSubject({
      palette: {
        bark: palette.bark,
        crack: palette.crack,
        ash: palette.ash,
        silver: palette.silver,
        warm: palette.warm,
        bud: palette.bud,
      },
      seed: 20261221,
    });
    this.tree = tree;
    context.scene.add(tree.object);
    context.disposables.trackObject(tree.object);
    context.disposables.defer(() => tree.dispose());

    // ---- 物体：暗地面（不是展台，只是夜在树下的一小块地面） ----
    const ground = createAshGroundSubject(palette.ground);
    this.ground = ground;
    context.scene.add(ground.object);
    context.disposables.trackObject(ground.object);
    context.disposables.defer(() => ground.dispose());

    // ---- 效果：同一批 432 颗粒子的烟花 / 银灰 / 银花三形态 ----
    this.bloomCount = lowPower ? BLOOM_COUNT / 2 : BLOOM_COUNT;
    const bloom = createFireAshBloom({
      count: this.bloomCount,
      clusters: 12,
      seed: 20261221,
      burstY: 4.2,
      palette: {
        ash: palette.ash,
        silver: palette.silver,
        warm: palette.warm,
        core: palette.warm,
      },
    });
    this.bloom = bloom;
    context.scene.add(bloom.object);
    context.disposables.trackObject(bloom.object);
    context.disposables.defer(() => bloom.dispose());

    // ---- 效果：墨蓝渐变天幕 + 三层星 ----
    const dome = createGradientDome({
      topColor: palette.skyTop,
      midColor: palette.skyMid,
      bottomColor: palette.skyBottom,
      horizonGlow: palette.horizonGlow,
      glow: 0.2,
    });
    this.dome = dome;
    context.scene.add(dome.object);
    context.disposables.trackObject(dome.object);
    context.disposables.defer(() => dome.dispose());

    const stars = createLayeredStars({
      farCount: lowPower ? 350 : 700,
      midCount: lowPower ? 100 : 200,
      nearCount: lowPower ? 10 : 20,
      radius: 46,
      seed: 20261221,
      farColor: palette.backgroundStars,
      midColor: palette.backgroundStars,
      nearColor: palette.bud,
      focus: [0, 2.2, 0],
    });
    this.stars = stars;
    context.scene.add(stars.object);
    context.disposables.trackObject(stars.object);
    context.disposables.defer(() => stars.dispose());

    // ---- 效果：银花柔光（只在花冠成形时极轻地托一下夜色，不洗白焦树） ----
    const flowerGlowLayer = createSoftGlow({
      color: palette.glow,
      scale: [3.6, 2.8],
      position: [0, 1.45, 0],
      flatten: 1.0,
      coreFalloff: 5.0,
      depthTest: false,
      name: 'silver-bloom-glow',
    });
    this.flowerGlowLayer = flowerGlowLayer;
    context.scene.add(flowerGlowLayer.object);
    context.disposables.trackObject(flowerGlowLayer.object);
    context.disposables.defer(() => flowerGlowLayer.dispose());

    // ---- 指针互动：真实时钟衰减，暂停时仍可轻拂旧芽与银花 ----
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
      radius: 0.55,
      threshold: 0.88,
    });
    context.setExposure(1.02);
    context.setGrade({
      vignette: 0.36,
      grain: 0.04,
      contrast: 0.16,
      lift: 0.022,
      saturation: 0.98,
      shadowTint: '#1c2a44',
      highlightTint: '#f3e6cf',
      chromatic: 0.001,
      dither: 1.0,
    });
    context.setBackground(palette.skyTop);
    context.setFog(palette.skyMid, 0.011);

    this.lastProgress = 0;
    this.pointerBoostAt = -1e9;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return FIRE_BLOOM_TIMELINE_SPEC;
  }

  public getCameraMove(): CameraMove {
    return this.cameraMove;
  }

  public getSubjectFrame(): SubjectFrame {
    return FIRE_BLOOM_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return FIRE_BLOOM_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    const tree = this.tree;
    const bloom = this.bloom;
    if (!context || !tree || !bloom) return;

    const duration = timeline ? timeline.duration : FIRE_BLOOM_DURATION;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const playing = timeline ? timeline.isPlaying : true;

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const boost = Math.max(0, 1 - (now - this.pointerBoostAt) / 900);

    // ---- 叙事包络 ----
    const bud = Math.min(
      1.4,
      budEnergy(progress) * this.config.budGlow * budBreath(progress) + 0.24 * boost * this.config.budGlow,
    );
    const crack = Math.min(1, crackEnergy(progress));
    const ember = emberEnergy(progress) * this.config.fireworkEnergy;
    const sky = skyEnergy(progress);
    const viewportHeight = context.renderer.domElement.height || 1080;

    // ---- 物体：焦树（旧芽呼吸 / 裂纹受暖；树本身不发光、不摇动） ----
    tree.update({ progress, budEnergy: bud, crackEnergy: crack, viewportHeight });

    // ---- 效果：裂纹世界坐标 → 同一批 432 颗粒子的三形态 ----
    const sources = tree.sampleCrackWorld(this.bloomCount, this.sourceBuffer);
    bloom.update({
      elapsed,
      progress,
      sources,
      energy: ember * (1 + 0.1 * boost),
      density: this.config.ashDensity,
      flowerScale: this.config.flowerSize,
      boost,
      motion: context.reducedMotion ? 0.4 : 1,
      viewportHeight,
      focusDistance: context.camera.position.distanceTo(FOCUS_POINT),
      aperture: this.config.bokehStrength,
    });

    // ---- 夜空与柔光 ----
    this.dome?.update({ elapsed, progress, energy: 0.62 + 0.38 * sky });
    this.stars?.update({
      elapsed,
      progress,
      energy: Math.min(1.5, sky * 1.45),
      camera: context.camera,
    });
    this.flowerGlowLayer?.update({
      elapsed,
      progress,
      energy: flowerGlow(progress) * (0.08 + 0.04 * boost),
      camera: context.camera,
    });

    // ---- 画面事件 cue：只在连续正向播放跨过锚点时触发一次 ----
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      if (this.lastProgress < FIRST_BURST_AT && progress >= FIRST_BURST_AT) {
        context.emitCue('chime', 0.85);
      }
      if (this.lastProgress < ASH_ENTER_AT && progress >= ASH_ENTER_AT) {
        context.emitCue('dew', 0.9);
      }
    }
    this.lastProgress = progress;

    context.setGrade({ vignette: vignetteFor(progress) });
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'fireworkEnergy':
        this.config.fireworkEnergy = value;
        break;
      case 'ashDensity':
        this.config.ashDensity = value;
        break;
      case 'flowerSize':
        this.config.flowerSize = value;
        break;
      case 'budGlow':
        this.config.budGlow = value;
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
    const found = FIRE_BLOOM_PALETTES.find((palette) => palette.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.tree?.applyPalette({
      bark: found.bark,
      crack: found.crack,
      ash: found.ash,
      silver: found.silver,
      warm: found.warm,
      bud: found.bud,
    });
    this.ground?.applyPalette(found.ground);
    this.bloom?.setPalette({
      ash: found.ash,
      silver: found.silver,
      warm: found.warm,
      core: found.warm,
    });
    this.dome?.setPalette({
      topColor: found.skyTop,
      midColor: found.skyMid,
      bottomColor: found.skyBottom,
      horizonGlow: found.horizonGlow,
    });
    this.stars?.setColor(found.backgroundStars);
    this.flowerGlowLayer?.setColor?.(found.glow);

    this.context?.setBackground(found.skyTop);
    this.context?.setFog(found.skyMid, 0.011);
  }

  public dispose(): void {
    this.tree = null;
    this.ground = null;
    this.bloom = null;
    this.dome = null;
    this.stars = null;
    this.flowerGlowLayer = null;
    this.context = null;
  }
}

export function createFireSilverBloomEffect(): SceneModule {
  return new FireSilverBloomEffect();
}
