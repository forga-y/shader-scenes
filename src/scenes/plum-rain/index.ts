import * as THREE from 'three';
import {
  createMirrorPool,
  createMistBank,
  createOvercastNightSky,
  createPlanarMirror,
  createRainStreaks,
  type EffectLayer,
  type MirrorPoolLayer,
  type PlanarMirror,
  type OvercastNightSkyLayer,
  type RainStreaksLayer,
} from '../../effects';
import {
  PLUM_MAX_RIPPLES,
  createPlumArrangement,
  createPlumStars,
  plumLandingPoint,
  type PlumArrangement,
  type PlumStars,
} from '../../subjects/flora/plum';
import type {
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { PLUM_CAMERA_MOVE } from './cameraMove';
import {
  mistEnergy,
  moonGlowEnergy,
  rainAmount,
  reflectionStability,
  starBranch,
  starGlow,
  vignetteFor,
  wetness,
} from './choreography';
import {
  PLUM_CAMERA_PRESETS,
  PLUM_PALETTES,
  type PlumPaletteSpec,
} from './config';
import { PLUM_DURATION, PLUM_SEED, createPlumSchedule, type PlumSchedule } from './schedule';

/**
 * 《夜梅微雨 · 落花星雨》时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/plum-rain.md`（枝把花交给了水，水把花还给了枝）：
 *
 * | 幕 | 进度 | 时间 | 幕名 | 画面 |
 * | :--- | :--- | :--- | :--- | :--- |
 * | 1 | 0.0000–0.1167 | 0–3.5s | 瓶中·一枝 | 暗夜静帧：梅瓶、墨枝、108 朵半开梅花、墨镜倒影；无雨无星无漪 |
 * | 2 | 0.1167–0.2333 | 3.5–7s | 夜雨·初湿 | 细雨落下、雨纹铺满、花瓣湿透；F0313 第一朵离枝，F0361 第一颗星与第一圈涟漪 |
 * | 3 | 0.2333–0.3833 | 7–11.5s | 落花·成星 | 花按梢头→近瓶口一朵朵松手，星点渐多、涟漪成网、倒影被撕碎 |
 * | 4 | 0.3833–0.5333 | 11.5–16s | 星雨·最盛 | 雨与落花同时最密（F0811 峰值），水面星群在密度上超过枝上花 |
 * | 5 | 0.5333–0.6833 | 16–20.5s | 枝空·见骨 | 镜头微仰看枝骨；F1081 最后一朵离枝，F1147 最后一瓣落水，枝空水满 |
 * | 6 | 0.6833–0.8167 | 20.5–24.5s | 水满·星枝 | 星子沿枝的倒影连成星枝，倒影枝骨被冷白辉光点亮；F1381 达峰，上下两株梅对照 |
 * | 7 | 0.8167–0.9167 | 24.5–27.5s | 雨歇·星升 | 雨停、雨纹收住、涟漪散尽、星枝辉光收回；F1561 第一颗星离水化瓣升空 |
 * | 8 | 0.9167–1.0000 | 27.5–30s | 归枝·待明 | 花瓣盘旋上升回到各自枝位、重新合为花苞；F1741 全部归位，F1801 ≡ F0001 |
 */
const PLUM_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: PLUM_DURATION,
  phases: [
    { id: 'still-branch', label: '瓶中·一枝', start: 0.0, end: 0.1167 },
    { id: 'first-rain', label: '夜雨·初湿', start: 0.1167, end: 0.2333 },
    { id: 'falling-stars', label: '落花·成星', start: 0.2333, end: 0.3833 },
    { id: 'star-rain', label: '星雨·最盛', start: 0.3833, end: 0.5333 },
    { id: 'bare-branch', label: '枝空·见骨', start: 0.5333, end: 0.6833 },
    { id: 'starry-branch', label: '水满·星枝', start: 0.6833, end: 0.8167 },
    { id: 'stars-return', label: '雨歇·星升', start: 0.8167, end: 0.9167 },
    { id: 'loop-close', label: '归枝·待明', start: 0.9167, end: 1.0 },
  ],
};

interface PlumRuntimeConfig {
  rainDensity: number;
  fallSpeed: number;
  rippleEnergy: number;
  starGlow: number;
  waterClarity: number;
  bloomStrength: number;
}

const DEFAULT_RUNTIME_CONFIG: PlumRuntimeConfig = {
  rainDensity: 0.85,
  fallSpeed: 1.0,
  rippleEnergy: 1.0,
  starGlow: 1.0,
  waterClarity: 0.72,
  bloomStrength: 0.5,
};

/** 主体取景框：横屏全幅雅集（瓶右三、枝左上、前景水面）；竖屏把主体收窄上移 */
const PLUM_SUBJECT_FRAME: SubjectFrame = {
  target: [-0.32, 1.05, 0.25],
  halfWidth: 2.0,
  halfHeight: 1.78,
  padding: 1.05,
  portrait: {
    target: [-0.28, 1.15, 0.18],
    halfWidth: 1.62,
    halfHeight: 2.0,
    padding: 1.05,
  },
};

/**
 * 《夜梅微雨 · 落花星雨》场景（物理主体轨道）。
 *
 * 一件讲「借与还」的夜景：
 * - 物体（`subjects/flora/plum`）：梅瓶 + 岸石 + 折线梅枝 + 108 朵梅花（InstancedMesh，逐朵
 *   生命周期：在枝 → 整朵离枝翻卷下落 → 沉进自己的倒影 → 从倒影处化瓣升空归枝）+ 星；
 *   镜像倒影是同一套几何与材质的 `scale.y = -1` 副本，被涟漪顶点错位撕碎；
 * - 效果：墨色镜池（共用涟漪数组：落花涟漪 12 槽 + 互动 6 槽 + 雨纹）、夜雨雨丝、
 *   阴夜天幕（云后月晕）、贴水薄雾；
 * - 场景自身：八幕 30s 时间轴、叙事包络、8 分镜运镜、3 机位预设、6 个参数、4 套配色。
 *
 * 场景只做编排：不构造几何、不写着色器。星的位置由倒影决定——每颗星占据
 * 「那朵花在枝上时，它的倒影在水面的位置」（按当前机位解析求出），
 * 因此 108 颗星自然排成枝的形状，星枝成形不需要任何魔法把戏。
 */
export class PlumRainEffect implements SceneModule {
  public readonly id = 'plum-rain';

  private context: SceneContext | null = null;
  private config: PlumRuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };
  private activePalette: PlumPaletteSpec = PLUM_PALETTES[0];

  private schedule: PlumSchedule | null = null;
  private arrangement: PlumArrangement | null = null;
  private stars: PlumStars | null = null;
  private pool: MirrorPoolLayer | null = null;
  private planarMirror: PlanarMirror | null = null;
  private reflectionHidden: THREE.Object3D[] = [];
  private rain: RainStreaksLayer | null = null;
  private sky: OvercastNightSkyLayer | null = null;
  private mist: EffectLayer<THREE.Mesh> | null = null;

  private ripples: THREE.IUniform<THREE.Vector4[]> | null = null;
  private lastProgress = 0;
  private lastPetalCueAt = 0;
  private lastChimeCueAt = 0;

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.activePalette;

    // 墨色天光：冷青主光从左后上方（云后月色）来，与天幕月晕、雨丝斜落同一方向
    context.setLightingMood('ink-dawn');

    const schedule = createPlumSchedule(PLUM_SEED);
    this.schedule = schedule;

    // ---- 共享涟漪数组：主体镜像顶点与水面片元读同一份引用 ----
    const ripples: THREE.IUniform<THREE.Vector4[]> = {
      value: Array.from({ length: PLUM_MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -1, 0)),
    };
    this.ripples = ripples;

    // ---- 物体：一瓶梅（真实组 + 镜像组） ----
    const arrangement = createPlumArrangement({
      palette,
      lighting: context.lighting,
      ripples,
      seed: PLUM_SEED,
    });
    this.arrangement = arrangement;
    this.applySubjectLighting(palette);

    context.scene.add(arrangement.root);
    context.scene.add(arrangement.mirrorRoot);
    context.disposables.trackObject(arrangement.root);
    context.disposables.trackObject(arrangement.mirrorRoot);
    context.disposables.defer(() => arrangement.dispose());

    // ---- 物体：星（落花在水里的名字） ----
    const stars = createPlumStars({
      anchors: schedule.anchors,
      palette,
      timings: schedule.timings,
    });
    this.stars = stars;
    context.scene.add(stars.object);
    context.disposables.trackObject(stars.object);
    context.disposables.defer(() => stars.dispose());

    // ---- 效果：阴夜天幕（云后月晕在左上，与主光同向） ----
    const keyDir = context.lighting.keyDirection;
    const sky = createOvercastNightSky({
      topColor: palette.skyTop,
      horizonColor: palette.skyHorizon,
      glowColor: palette.moonGlow,
      glowCore: palette.moonCore,
      cloudColor: palette.cloud,
      starColor: '#c7d2e6',
      glowDirection: [keyDir.x, keyDir.y, keyDir.z],
    });
    this.sky = sky;
    context.scene.add(sky.object);
    context.disposables.trackObject(sky.object);
    context.disposables.defer(() => sky.dispose());

    // ---- 效果：离轴平面镜捕获（水面反射的基底，不替换现有镜像克隆） ----
    const planar = createPlanarMirror({
      waterY: 0,
      width: 46,
      height: 46,
      resolution: context.isSoftwareGl ? 512 : 1024,
    });
    this.planarMirror = planar;
    context.disposables.defer(() => planar.dispose());

    // ---- 效果：墨色镜池（水面 + 解析涟漪 + 雨纹） ----
    // 落花涟漪落在花瓣自己的水面落点（花位正下方、让开瓶与岸石），不随镜头移动
    const landing = new THREE.Vector3();
    const pool = createMirrorPool({
      ripples,
      drops: schedule.anchors.map((anchor, index) => {
        plumLandingPoint(anchor, landing);
        return {
          landing: landing.clone(),
          releaseAt: schedule.releaseAt[index],
          baseFallDur: schedule.timings[index].baseFallDur,
          strength: 0.86 + 0.14 * Math.min(1, anchor.position.y / 2.9),
        };
      }),
      waterY: 0,
      size: 46,
      duration: PLUM_DURATION,
      deepColor: palette.waterDeep,
      farColor: palette.waterFar,
      skyColor: palette.waterSky,
      rippleColor: palette.ripple,
      reflection: planar.texture,
      reflectionRect: planar.rect,
      reflectionStrength: 0.22,
    });
    this.pool = pool;
    context.scene.add(pool.object);
    context.disposables.trackObject(pool.object);
    context.disposables.defer(() => pool.dispose());
    // 捕获时排除水面自身和旧的镜像克隆，避免递归 / 双重倒影
    this.reflectionHidden = [pool.object, arrangement.mirrorRoot];

    // ---- 效果：夜雨雨丝（细、密、短、淡：近处只是一两道虚影，远处融进夜色） ----
    const rain = createRainStreaks({
      count: 1040,
      color: palette.rain,
      halfWidth: 6.4,
      zMin: -3.4,
      zMax: 2.6,
      topY: 5.9,
      bottomY: -0.02,
      windSlope: 0.15,
      duration: PLUM_DURATION,
      opacity: 0.19,
    });
    this.rain = rain;
    context.scene.add(rain.object);
    context.disposables.trackObject(rain.object);
    context.disposables.defer(() => rain.dispose());

    // ---- 效果：贴水薄雾 ----
    const mist = createMistBank({
      color: palette.mist,
      y: 0.07,
      radius: 14,
      density: 0.2,
      beltFalloff: 0.06,
      stretch: 1.25,
    });
    this.mist = mist;
    context.scene.add(mist.object);
    context.disposables.trackObject(mist.object);
    context.disposables.defer(() => mist.dispose());

    // ---- 指针互动：点击 / 轻拂水面激起更亮更宽的涟漪（暂停时仍可互动） ----
    const dom = context.renderer.domElement;
    let lastHoverAt = 0;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      pool.raycastAndSpawnRipple(event.clientX, event.clientY, context.camera, dom, 1.2);
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (context.reducedMotion || event.buttons !== 0) return;
      const now = performance.now();
      if (now - lastHoverAt < 150) return;
      lastHoverAt = now;
      pool.raycastAndSpawnRipple(event.clientX, event.clientY, context.camera, dom, 0.55);
    };

    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    context.disposables.defer(() => {
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
    });

    // ---- 后处理：高阈值 Bloom（只抓星、湿瓣高光、瓶口沿光与星枝）；冷青暗部 + 暖白高光 ----
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.5,
      threshold: 0.88,
    });
    context.setExposure(1.05);
    context.setGrade({
      vignette: 0.4,
      grain: 0.04,
      contrast: 0.2,
      lift: 0.04,
      saturation: 1.0,
      shadowTint: '#3d566b',
      highlightTint: '#f4ead9',
      chromatic: 0.001,
      dither: 1.0,
    });
    context.setBackground(palette.skyTop);
    context.setFog(palette.skyHorizon, 0.014);

    this.lastProgress = 0;
    this.lastPetalCueAt = 0;
    this.lastChimeCueAt = 0;
  }

  private applySubjectLighting(palette: PlumPaletteSpec): void {
    const shared = this.arrangement?.shared;
    if (!shared) return;
    shared.uKeyColor.value = new THREE.Color(palette.keyColor);
    shared.uRimColor.value = new THREE.Color(palette.rimColor);
    shared.uAmbient.value.set(palette.ambient);
    shared.uKeyEnergy.value = 1.0;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return PLUM_TIMELINE_SPEC;
  }

  public getCameraMove() {
    return PLUM_CAMERA_MOVE;
  }

  public getSubjectFrame(): SubjectFrame {
    return PLUM_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return PLUM_CAMERA_PRESETS;
  }

  public update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    const arrangement = this.arrangement;
    const stars = this.stars;
    const schedule = this.schedule;
    const pool = this.pool;
    if (!context || !arrangement || !stars || !schedule || !pool) return;

    const duration = timeline ? timeline.duration : PLUM_DURATION;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const playing = timeline ? timeline.isPlaying : true;
    const speed = this.config.fallSpeed;

    // ---- 叙事包络 ----
    const rainEnv = rainAmount(progress);
    const rain = Math.min(1.2, rainEnv * this.config.rainDensity);
    const wet = wetness(progress);
    const branchGlow = starBranch(progress);
    const glowEnv = starGlow(progress) * this.config.starGlow;
    const stability = reflectionStability(progress);
    const moon = moonGlowEnergy(progress);
    const mist = mistEnergy(progress);

    // 倒影安定度：水越碎，涟漪对倒影顶点的错位越明显
    arrangement.shared.uMirrorDistort.value = 0.55 + 0.75 * (1 - stability);

    // ---- 星：花在水里的光，按当前机位钉在各自倒影位；花本身仍浮在真实落点上 ----
    const canvasHeight = context.renderer.domElement.height || 720;
    stars.update(
      progress,
      context.camera.position,
      speed,
      { starBranch: branchGlow, starGlow: glowEnv },
      canvasHeight,
      context.camera.fov,
    );

    // ---- 108 朵梅花：在枝 / 下落 / 水面漂浮 / 从自己的水面位置归枝 ----
    arrangement.update(progress, schedule.timings, speed, {
      wet,
      starBranch: branchGlow,
    });

    // ---- 水面：涟漪数组（落花涟漪 + 互动涟漪）、雨纹、墨镜底色 ----
    pool.updateFrame({
      progress,
      delta,
      elapsed,
      fallSpeed: speed,
      rain,
      rippleEnergy: this.config.rippleEnergy,
      clarity: this.config.waterClarity,
      stability,
    });

    // ---- 夜雨、天幕、薄雾 ----
    this.rain?.update({ progress, elapsed, amount: rain });
    this.sky?.update({ progress, elapsed, energy: 1 });
    this.sky?.setGlowEnergy(moon);
    this.mist?.update({ progress, elapsed, energy: mist });

    // ---- 画面事件 cue：离枝（petal）与落水成星（chime），只在连续正向播放跨过事件进度时触发 ----
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const count = schedule.anchors.length;
      for (let i = 0; i < count; i += 1) {
        const releaseAt = schedule.releaseAt[i];
        const landAt = releaseAt + schedule.timings[i].baseFallDur / Math.max(0.25, speed);
        if (this.lastProgress < releaseAt && progress >= releaseAt) {
          if (now - this.lastPetalCueAt > 200) {
            context.emitCue('petal', 0.5);
            this.lastPetalCueAt = now;
          }
        }
        if (this.lastProgress < landAt && progress >= landAt) {
          if (now - this.lastChimeCueAt > 170) {
            context.emitCue('chime', 0.8);
            this.lastChimeCueAt = now;
          }
        }
      }
    }
    this.lastProgress = progress;

    // ---- 呼吸暗角 ----
    context.setGrade({ vignette: vignetteFor(progress) });
  }

  public beforeRender(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ): void {
    if (!this.planarMirror || this.reflectionHidden.length === 0) return;
    this.planarMirror.capture(renderer, scene, camera, this.reflectionHidden);
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'rainDensity':
        this.config.rainDensity = value;
        break;
      case 'fallSpeed':
        this.config.fallSpeed = value;
        this.stars?.refreshSchedule(value);
        break;
      case 'rippleEnergy':
        this.config.rippleEnergy = value;
        break;
      case 'starGlow':
        this.config.starGlow = value;
        break;
      case 'waterClarity':
        this.config.waterClarity = value;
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
    const found = PLUM_PALETTES.find((palette) => palette.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.arrangement?.applyPalette(found);
    this.applySubjectLighting(found);
    this.stars?.applyPalette(found);
    this.pool?.setPalette({
      deepColor: found.waterDeep,
      farColor: found.waterFar,
      skyColor: found.waterSky,
      rippleColor: found.ripple,
    });
    this.rain?.setColor(found.rain);
    this.sky?.setPalette({
      topColor: found.skyTop,
      horizonColor: found.skyHorizon,
      glowColor: found.moonGlow,
      glowCore: found.moonCore,
      cloudColor: found.cloud,
      starColor: '#c7d2e6',
    });
    this.mist?.setColor?.(found.mist);

    this.context?.setBackground(found.skyTop);
    this.context?.setFog(found.skyHorizon, 0.014);
  }

  public dispose(): void {
    this.schedule = null;
    this.arrangement = null;
    this.stars = null;
    this.pool = null;
    this.planarMirror = null;
    this.reflectionHidden = [];
    this.rain = null;
    this.sky = null;
    this.mist = null;
    this.ripples = null;
    this.context = null;
  }
}

export function createPlumRainEffect(): SceneModule {
  return new PlumRainEffect();
}
