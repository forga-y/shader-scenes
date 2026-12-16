import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createBloomCycle, createNocturnalStage } from '../../effects';
import { createPeonySubject, PEONY_MORPHOLOGY, type PeonySubject } from '../../subjects/flora/peony';
import {
  createDriftingPetal,
  createPetalDewSystem,
  createPollenMotes,
  type DriftingPetal,
  type PetalDewSystem,
  type PollenMotes,
} from '../../subjects/flora/shared';
import {
  DEFAULT_PEONY_CONFIG,
  PEONY_CAMERA_PRESETS,
  PEONY_PALETTES,
  type PeonyPaletteSpec,
  type PeonyRuntimeConfig,
} from './config';
import { PEONY_CAMERA_MOVE } from './cameraMove';

/**
 * 五幕时间轴（32s / 8 小节 @ 60 BPM）。
 *
 * 幕与幕的切换全部落在小节线上，配乐谱面（`scores.ts` 的 peony-glow）
 * 用同样的区间划分段落能量——画面与音乐同时换气：
 *
 * | 幕 | 进度 | 时长 | 画面 | 音乐能量 |
 * | :--- | :--- | :--- | :--- | :--- |
 * | 夜静·含苞 | 0.000–0.125 | 4s | 花苞微光，尘埃缓浮 | 0.30 铺底 + 低音 |
 * | 初绽·微光 | 0.125–0.375 | 8s | 层层舒展，辉度唤醒 | 0.52 拨弦进入 |
 * | 盛放·盈露 | 0.375–0.625 | 8s | 全开轻摇，露珠滑落 | 0.76 旋律展开 |
 * | 流脉·极光 | 0.625–0.875 | 8s | 光浪沿花瓣流动，花瓣离枝 | 0.98 全声部高潮 |
 * | 归静·露落 | 0.875–1.000 | 4s | 回敛含苞，最后一滴露坠落 | 0.42 收束回环 |
 */
const PEONY_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: 32,
  phases: [
    { id: 'still', label: '夜静·含苞', start: 0.0, end: 0.125 },
    { id: 'unfurl', label: '初绽·微光', start: 0.125, end: 0.375 },
    { id: 'bloom', label: '盛放·盈露', start: 0.375, end: 0.625 },
    { id: 'surge', label: '流脉·极光', start: 0.625, end: 0.875 },
    { id: 'settle', label: '归静·露落', start: 0.875, end: 1.0 },
  ],
};

/**
 * 会滑落、滴坠的主露珠时间窗（归一化进度）。
 * 滑落约 1.4s，坠落约 1.3s：在 32s 的循环里各有一次清晰的「嘀嗒」。
 */
const DEW_RUNNERS = [
  { slideStart: 0.43, detach: 0.475, end: 0.517 },
  { slideStart: 0.5, detach: 0.545, end: 0.587 },
  { slideStart: 0.6, detach: 0.645, end: 0.687 },
  { slideStart: 0.72, detach: 0.765, end: 0.807 },
  // 归静一幕的最后一滴：在花回敛时从瓣缘坠落
  { slideStart: 0.905, detach: 0.95, end: 0.992 },
];

/** 离枝花瓣的时间窗：流脉一幕中途脱离，缓慢飘摆到画面下方 */
const DRIFTING_PETAL_WINDOW: [number, number] = [0.71, 0.955];

/**
 * 「微光牡丹」场景。
 *
 * 这是一件**作品**，由三个维度组合而成：
 *
 * | 维度 | 本场景用了什么 |
 * | :--- | :--- |
 * | 物体 `subjects/` | 牡丹（形态 + 材质身份）、花瓣露珠（含滑落主露珠）、离枝花瓣、花粉光点 |
 * | 效果 `effects/` | 夜景舞台（光池/空气光/尘埃/调色）、花期开合（绽放/辉度唤醒/光浪） |
 * | 场景自身 | 五幕 32s 时间轴、7 个参数、5 个镜头、布光 mood 选择、画面事件提示（露珠 / 花瓣） |
 *
 * 场景不构造几何、不写着色器、不手搭氛围图层——
 * 它只做“选哪些东西、摆在哪、怎么被时间推动”。
 *
 * 想换一朵别的花？替换 `createPeonySubject` 一行即可。
 * 想换一种氛围？换 `createNocturnalStage` 的参数即可。
 * 想换一首曲子？改 `src/audio/music/scores.ts` 里本场景的谱面即可。
 */
export class PeonyGlowEffect implements SceneModule {
  public readonly id = 'peony-glow';

  private context: SceneContext | null = null;
  private config: PeonyRuntimeConfig = { ...DEFAULT_PEONY_CONFIG };
  private activePalette: PeonyPaletteSpec = PEONY_PALETTES[0];

  private peony: PeonySubject | null = null;
  private dewSystem: PetalDewSystem | null = null;
  private driftingPetal: DriftingPetal | null = null;
  private pollen: PollenMotes | null = null;
  private stage: ReturnType<typeof createNocturnalStage> | null = null;
  private bloom: ReturnType<typeof createBloomCycle> | null = null;

  private lastEffectiveOpenness = -1;
  private motionFactor = 1;

  public init(context: SceneContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1;

    const maxAnisotropy = context.isSoftwareGl
      ? 1
      : context.renderer.capabilities.getMaxAnisotropy();

    // 丝绒暗夜布光：低主光 + 暖轮廓/底光，让暗调牡丹的暗面从背景中分离
    context.setLightingMood('velvet-nocturnal');

    // ---- 物体：牡丹 ----
    const peony = createPeonySubject({
      palette: this.activePalette,
      openness: this.config.bloomOpenness,
      scale: this.config.flowerScale,
      isSoftwareGl: context.isSoftwareGl,
      maxAnisotropy,
      lighting: context.lighting,
    });
    this.peony = peony;
    context.scene.add(peony.root);
    context.disposables.trackObject(peony.root);
    context.disposables.defer(() => peony.dispose());
    peony.setOpenness(this.config.bloomOpenness, this.config.layerStagger);

    // ---- 物体：花瓣露珠（静态微珠 + 会滑落滴坠的主露珠）----
    const dewSystem = createPetalDewSystem({
      petalRecords: peony.petalRecords,
      isSoftwareGl: context.isSoftwareGl,
      envMap: context.envMap,
      runners: DEW_RUNNERS,
      // 露珠脱离瓣缘的瞬间向声音层报一声「嘀嗒」
      onDrop: (strength) => context.emitCue('dew', strength),
    });
    this.dewSystem = dewSystem;
    peony.headGroup.add(dewSystem.mesh);
    context.disposables.trackObject(dewSystem.mesh);
    context.disposables.defer(() => dewSystem.dispose());
    dewSystem.syncToPetals(this.config.dewDensity);

    // ---- 物体：离枝花瓣（流脉一幕中途脱离，飘摆下落）----
    const driftingPetal = createDriftingPetal({
      petalRecords: peony.petalRecords,
      parent: peony.root,
      isSoftwareGl: context.isSoftwareGl,
      window: DRIFTING_PETAL_WINDOW,
      pickIndex: 1,
      onDetach: () => context.emitCue('petal', 0.8),
    });
    this.driftingPetal = driftingPetal;
    context.disposables.defer(() => driftingPetal.dispose());

    // ---- 物体：花心四周的花粉光点（围绕花心缓慢螺旋，参与主体构图）----
    const pollen = createPollenMotes({
      count: 170,
      color: this.activePalette.particleColor,
      radius: [0.7, 3.3],
      height: [-1.3, 2.2],
      seed: 99173,
    });
    this.pollen = pollen;
    peony.root.add(pollen.points);
    context.disposables.defer(() => pollen.dispose());

    // ---- 效果：夜景舞台 ----
    // 冷蓝紫光池与暖色花瓣形成冷暖分离，是暗夜花卉氛围的关键。
    const stage = createNocturnalStage({
      poolColor: '#40508a',
      outerColor: '#030207',
      topColor: '#151028',
      poolIntensity: 1.45,
      poolRadius: 0.62,
      keyWash: 0.9,
      veilColor: '#8ea6f0',
      veilIntensity: 0.105,
      veilCone: 1.3,
      hazeBand: 0.55,
      hazeHeight: -0.46,
      dustCount: 320,
      dustRadius: [1.0, 5.5],
      dustHeight: [-2.8, 3.6],
      dustFocus: 4.9,
      dustAperture: 1.5,
      dustBaseSize: 4.8,
      dustIntensity: 1.15,
      dustCoolColor: '#7fa8ff',
      focusTarget: [0, 0.45, 0],
      // 阈值 0.78：只让真正的高亮薄缘与水珠高光触发柔和光晕，
      // 再低会让微距花蕊重新过曝。
      bloom: { strength: this.config.bloomStrength, radius: 0.52, threshold: 0.78 },
      exposure: 1.12,
      fog: { color: '#05030a', density: 0.026 },
      grade: {
        vignette: 0.42,
        grain: 0.05,
        contrast: 0.26,
        lift: 0.07,
        saturation: 1.04,
        shadowTint: '#5a6aa0',
        highlightTint: '#ffe9c8',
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
    stage.setColor(this.activePalette.particleColor);

    // ---- 效果：花期开合 ----
    // 五幕包络：含苞 → 初绽 → 盛放 → 光浪 → 归静回敛；
    // 辉度随绽放由暗转亮（glowLow 0.6），光浪峰值叠加 0.26。
    // budScale 0.16：牡丹的 baseTilt 已经让花瓣半张，开合系数的变化区间有限，
    // 只有压到 0.16 左右，第一幕才真正读成「含苞」而不是「半开」。
    const bloom = createBloomCycle({
      budScale: 0.16,
      openRange: [0.125, 0.375],
      closeRange: [0.875, 1.0],
      surgeRange: [0.65, 0.875],
      surgeWaveRange: [0.63, 0.89],
      surgeGain: 0.26,
      glowLow: 0.58,
      glowRamp: [0.08, 0.42],
    });
    bloom.setTargetOpenness(this.config.bloomOpenness);
    bloom.setTargetGlow(this.config.glowIntensity);
    this.bloom = bloom;

    this.lastEffectiveOpenness = -1;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return PEONY_TIMELINE_SPEC;
  }

  public getCameraMove(): CameraMove {
    return PEONY_CAMERA_MOVE;
  }

  public getSubjectFrame(): SubjectFrame {
    const scale = this.config.flowerScale;
    const frame = PEONY_MORPHOLOGY.bloomFrame;
    const scaleFrame = (f: typeof frame) => ({
      target: [f.target[0] * scale, f.target[1] * scale, f.target[2] * scale] as [
        number,
        number,
        number,
      ],
      halfWidth: f.halfWidth * scale,
      halfHeight: f.halfHeight * scale,
      padding: f.padding,
    });
    return {
      ...scaleFrame(frame),
      portrait: frame.portrait ? scaleFrame(frame.portrait) : undefined,
    };
  }

  public update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void {
    if (!this.peony || !this.bloom || !this.stage) return;

    const duration = timeline ? timeline.duration : PEONY_TIMELINE_SPEC.duration;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const isLoop = timeline ? timeline.loop : true;

    this.bloom.update({
      elapsed,
      delta,
      progress,
      reducedMotion: this.motionFactor < 1,
    });

    const { openness, glowIntensity, surgeWave } = this.bloom.output;

    // 开合是重活（重算每片花瓣变换 + 静态水珠重新贴合），只在真正变化时才做
    if (Math.abs(openness - this.lastEffectiveOpenness) > 0.0008) {
      this.lastEffectiveOpenness = openness;
      this.peony.setOpenness(openness, this.config.layerStagger);
      this.dewSystem?.syncToPetals(this.config.dewDensity);
    }

    this.peony.update(
      elapsed,
      delta,
      this.config.swaySpeed * this.motionFactor,
      glowIntensity,
      surgeWave,
    );

    // 会滑落的主露珠：由进度解析驱动，脱离瞬间回调已接到声音层
    this.dewSystem?.update(progress, delta, duration);
    this.driftingPetal?.update(progress, delta);
    this.pollen?.update(elapsed, glowIntensity, duration);

    // 尘埃跟随主体辉度明灭，而不是恒定亮度
    this.stage.setParam('dustLevel', glowIntensity);
    this.stage.update({ elapsed, delta, progress, reducedMotion: !isLoop });
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;

    switch (key) {
      case 'flowerScale':
        this.config.flowerScale = value;
        this.peony?.setScale(value);
        break;
      case 'bloomOpenness':
        this.config.bloomOpenness = value;
        this.lastEffectiveOpenness = -1;
        this.bloom?.setTargetOpenness(value);
        this.peony?.setOpenness(value, this.config.layerStagger);
        this.dewSystem?.syncToPetals(this.config.dewDensity);
        break;
      case 'layerStagger':
        this.config.layerStagger = value;
        this.lastEffectiveOpenness = -1;
        this.peony?.setOpenness(this.config.bloomOpenness, value);
        this.dewSystem?.syncToPetals(this.config.dewDensity);
        break;
      case 'glowIntensity':
        this.config.glowIntensity = value;
        this.bloom?.setTargetGlow(value);
        break;
      case 'dewDensity':
        this.config.dewDensity = value;
        this.dewSystem?.syncToPetals(value);
        break;
      case 'swaySpeed':
        this.config.swaySpeed = value;
        break;
      case 'bloomStrength':
        this.config.bloomStrength = value;
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = PEONY_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.peony?.applyPalette(found);
    this.stage?.setColor(found.particleColor);
    this.pollen?.setColor(found.particleColor);
  }

  public getCameraPresets() {
    return PEONY_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.peony && this.context) this.context.scene.remove(this.peony.root);
    this.stage?.dispose();
    this.bloom?.dispose();
    this.dewSystem?.dispose();
    this.driftingPetal?.dispose();
    this.pollen?.dispose();
    this.peony = null;
    this.dewSystem = null;
    this.driftingPetal = null;
    this.pollen = null;
    this.stage = null;
    this.bloom = null;
    this.context = null;
  }
}

export function createPeonyGlowEffect(): SceneModule {
  return new PeonyGlowEffect();
}
