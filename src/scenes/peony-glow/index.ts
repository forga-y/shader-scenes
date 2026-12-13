import type {
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createBloomCycle, createNocturnalStage } from '../../effects';
import { createPeonySubject, PEONY_MORPHOLOGY, type PeonySubject } from '../../subjects/flora/peony';
import { createPetalDewSystem, type PetalDewSystem } from '../../subjects/flora/shared';
import {
  DEFAULT_PEONY_CONFIG,
  PEONY_CAMERA_PRESETS,
  PEONY_PALETTES,
  type PeonyPaletteSpec,
  type PeonyRuntimeConfig,
} from './config';

const PEONY_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'budding', label: '含苞初绽', start: 0.0, end: 0.28 },
    { id: 'sway', label: '盈露轻舞', start: 0.28, end: 0.64 },
    { id: 'surge', label: '极光流脉', start: 0.64, end: 0.86 },
    { id: 'settle', label: '归静回环', start: 0.86, end: 1.0 },
  ],
};

/**
 * 「微光牡丹」场景。
 *
 * 这是一件**作品**，由三个维度组合而成：
 *
 * | 维度 | 本场景用了什么 |
 * | :--- | :--- |
 * | 物体 `subjects/` | 牡丹（形态 + 材质身份）、花瓣露珠 |
 * | 效果 `effects/` | 夜景舞台（光池/空气光/尘埃/调色）、花期开合（绽放/光浪） |
 * | 场景自身 | 四幕时间轴、7 个参数、5 个镜头、布光 mood 选择 |
 *
 * 场景不构造几何、不写着色器、不手搭氛围图层——
 * 它只做“选哪些东西、摆在哪、怎么被时间推动”。
 *
 * 想换一朵别的花？替换 `createPeonySubject` 一行即可。
 * 想换一种氛围？换 `createNocturnalStage` 的参数即可。
 */
export class PeonyGlowEffect implements SceneModule {
  public readonly id = 'peony-glow';

  private context: SceneContext | null = null;
  private config: PeonyRuntimeConfig = { ...DEFAULT_PEONY_CONFIG };
  private activePalette: PeonyPaletteSpec = PEONY_PALETTES[0];

  private peony: PeonySubject | null = null;
  private dewSystem: PetalDewSystem | null = null;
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

    // ---- 物体：花瓣露珠 ----
    const dewSystem = createPetalDewSystem({
      petalRecords: peony.petalRecords,
      isSoftwareGl: context.isSoftwareGl,
    });
    this.dewSystem = dewSystem;
    peony.headGroup.add(dewSystem.mesh);
    context.disposables.trackObject(dewSystem.mesh);
    context.disposables.defer(() => dewSystem.dispose());
    dewSystem.syncToPetals(this.config.dewDensity);

    // ---- 效果：夜景舞台 ----
    // 冷蓝紫光池与暖色花瓣形成冷暖分离，是暗夜花卉氛围的关键。
    const stage = createNocturnalStage({
      poolColor: '#4a5a8a',
      outerColor: '#040208',
      topColor: '#1a1430',
      poolIntensity: 1.65,
      poolRadius: 0.72,
      keyWash: 0.78,
      veilColor: '#9db4ff',
      veilIntensity: 0.072,
      veilCone: 1.15,
      hazeBand: 0.5,
      hazeHeight: -0.42,
      dustCount: 520,
      dustRadius: [0.5, 6.2],
      dustHeight: [-2.8, 3.8],
      dustFocus: 4.9,
      dustAperture: 2.6,
      dustBaseSize: 5.5,
      dustIntensity: 1.35,
      dustCoolColor: '#8fb6ff',
      // 阈值 0.78：只让真正的高亮薄缘与水珠高光触发柔和光晕，
      // 再低会让微距花蕊重新过曝。
      bloom: { strength: this.config.bloomStrength, radius: 0.52, threshold: 0.78 },
      exposure: 1.02,
      fog: { color: '#05030a', density: 0.026 },
      grade: {
        vignette: 0.38,
        grain: 0.05,
        contrast: 0.24,
        lift: 0.09,
        saturation: 1.02,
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
    const bloom = createBloomCycle({
      budScale: 0.42,
      openRange: [0, 0.28],
      closeRange: [0.86, 1.0],
      surgeRange: [0.64, 0.86],
      surgeWaveRange: [0.62, 0.88],
      surgeGain: 0.24,
    });
    bloom.setTargetOpenness(this.config.bloomOpenness);
    bloom.setTargetGlow(this.config.glowIntensity);
    this.bloom = bloom;

    this.lastEffectiveOpenness = -1;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return PEONY_TIMELINE_SPEC;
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

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;

    this.bloom.update({
      elapsed,
      delta,
      progress,
      reducedMotion: this.motionFactor < 1,
    });

    const { openness, glowIntensity, surgeWave } = this.bloom.output;

    // 开合是重活（重算每片花瓣变换 + 水珠重新贴合），只在真正变化时才做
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
  }

  public getCameraPresets() {
    return PEONY_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.peony && this.context) this.context.scene.remove(this.peony.root);
    this.stage?.dispose();
    this.bloom?.dispose();
    this.dewSystem?.dispose();
    this.peony = null;
    this.dewSystem = null;
    this.stage = null;
    this.bloom = null;
    this.context = null;
  }
}

export function createPeonyGlowEffect(): SceneModule {
  return new PeonyGlowEffect();
}
