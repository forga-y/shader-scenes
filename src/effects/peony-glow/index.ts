import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/effect';
import { easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import {
  DEFAULT_PEONY_CONFIG,
  PEONY_CAMERA_PRESETS,
  PEONY_PALETTES,
  type PeonyRuntimeConfig,
} from './config';
import { buildPeonyAssembly, type PeonyAssembly } from './objects/PeonyBuilder';
import { PEONY_MORPHOLOGY } from './objects/PeonyMorphology';
import { createDewDropSystem, type DewDropSystem } from './objects/DewDropSystem';
import {
  createPollenParticleSystem,
  type PollenParticleSystem,
} from './objects/PollenParticleSystem';

const PEONY_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'budding', label: '含苞初绽', start: 0.0, end: 0.28 },
    { id: 'sway', label: '盈露轻舞', start: 0.28, end: 0.64 },
    { id: 'surge', label: '极光流脉', start: 0.64, end: 0.86 },
    { id: 'settle', label: '归静回环', start: 0.86, end: 1.0 },
  ],
};

/**
 * 微光牡丹效果主模块：
 * 实现统一 EffectModule 生命周期契约与 12 秒四幕时间轴编排，
 * 支持花瓣含苞→盛开→极光流脉的进度拖拽与无缝循环。
 */
export class PeonyGlowEffect implements EffectModule {
  public readonly id = 'peony-glow';

  private context: EffectContext | null = null;
  private config: PeonyRuntimeConfig = { ...DEFAULT_PEONY_CONFIG };
  private activePalette = PEONY_PALETTES[0];
  private peony: PeonyAssembly | null = null;
  private dewSystem: DewDropSystem | null = null;
  private pollen: PollenParticleSystem | null = null;
  private lastEffectiveOpenness = -1;
  private motionFactor = 1;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1;

    const maxAnisotropy = context.isSoftwareGl
      ? 1
      : context.renderer.capabilities.getMaxAnisotropy();

    const peonyAssembly = buildPeonyAssembly(
      this.activePalette,
      this.config.bloomOpenness,
      context.isSoftwareGl,
      maxAnisotropy,
    );
    this.peony = peonyAssembly;
    context.scene.add(peonyAssembly.root);
    context.disposables.trackObject(peonyAssembly.root);
    context.disposables.defer(() => peonyAssembly.textures.dispose());
    context.disposables.defer(() => peonyAssembly.leafTextures.dispose());

    // 由形态定义驱动的整体尺度与分层开合，保持与注册表默认参数一致
    peonyAssembly.setScale(this.config.flowerScale);
    peonyAssembly.setOpenness(this.config.bloomOpenness, this.config.layerStagger);

    // 将水珠系统挂载到花头节点下，使用局部矩阵同步贴合，随花头惯性一起运动
    this.dewSystem = createDewDropSystem(this.peony.petalRecords, context.isSoftwareGl);
    this.peony.headGroup.add(this.dewSystem.mesh);
    context.disposables.trackObject(this.dewSystem.mesh);
    this.dewSystem.syncToPetals(this.config.dewDensity);

    this.pollen = createPollenParticleSystem(110, this.activePalette.particleColor);
    context.scene.add(this.pollen.points);
    context.disposables.trackObject(this.pollen.points);

    // 校准牡丹专属高阈值 HDR 泛光，确保仅花蕊、水珠高光与薄缘透光触发光晕
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.4,
      threshold: 0.88,
    });
    context.setExposure(0.96);
    this.lastEffectiveOpenness = -1;
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return PEONY_TIMELINE_SPEC;
  }

  public getSubjectFrame(): SubjectFrame {
    const scale = this.config.flowerScale;
    const [x, y, z] = PEONY_MORPHOLOGY.subjectTarget;
    return {
      target: [x * scale, y * scale, z * scale],
      halfWidth: PEONY_MORPHOLOGY.subjectHalfWidth * scale,
      halfHeight: PEONY_MORPHOLOGY.subjectHalfHeight * scale,
      padding: 1.04,
    };
  }

  public update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void {
    if (!this.peony || !this.pollen) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;

    // 阶段 1：花苞从半敛态逐步绽放至当前设定盛开度；循环模式末尾优雅回敛衔接下一轮
    let openScale = 1;
    if (progress < 0.28) {
      openScale = lerp(0.42, 1.0, easeOutCubic(progress / 0.28));
    } else if (isLoop && progress > 0.86) {
      openScale = lerp(1.0, 0.42, easeInOutCubic((progress - 0.86) / 0.14));
    }

    const effectiveOpenness = this.config.bloomOpenness * openScale;
    if (Math.abs(effectiveOpenness - this.lastEffectiveOpenness) > 0.0008) {
      this.lastEffectiveOpenness = effectiveOpenness;
      this.peony.setOpenness(effectiveOpenness, this.config.layerStagger);
      this.dewSystem?.syncToPetals(this.config.dewDensity);
    }

    // 阶段 3：极光流脉峰值能量温柔抬升与径向光浪扫掠
    const glowSurge = phaseBell(progress, 0.64, 0.86);
    const surgeWave =
      progress >= 0.62 && progress <= 0.88 ? (progress - 0.62) / (0.88 - 0.62) : 0;
    const effectiveGlow = this.config.glowIntensity * (1 + glowSurge * 0.24);

    this.peony.update(
      elapsed,
      delta,
      this.config.swaySpeed * this.motionFactor,
      effectiveGlow,
      surgeWave,
    );
    this.pollen.update(elapsed, effectiveGlow);
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;

    switch (key) {
      case 'flowerScale':
        this.config.flowerScale = value;
        this.peony?.setScale(value);
        break;
      case 'bloomOpenness':
        this.config.bloomOpenness = value;
        this.lastEffectiveOpenness = -1;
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
    this.pollen?.setColor(found.particleColor);
  }

  public getCameraPresets() {
    return PEONY_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context) {
      if (this.peony) this.context.scene.remove(this.peony.root);
      if (this.pollen) this.context.scene.remove(this.pollen.points);
    }
    this.peony = null;
    this.dewSystem = null;
    this.pollen = null;
    this.context = null;
  }
}

export function createPeonyGlowEffect(): EffectModule {
  return new PeonyGlowEffect();
}
