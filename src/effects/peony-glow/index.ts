import * as THREE from 'three';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/effect';
import { easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { createStudioBackdrop } from '../../rendering/backdrop/createStudioBackdrop';
import { createLightVeil } from '../../rendering/atmosphere/createLightVeil';
import { createBokehDust, type BokehDustSystem } from '../../rendering/particles/createBokehDust';
import { createPeonySubject, PEONY_MORPHOLOGY, type PeonySubject } from '../../subjects/flora/peony';
import { createPetalDewSystem, type PetalDewSystem } from '../../subjects/flora/shared';
import {
  DEFAULT_PEONY_CONFIG,
  PEONY_CAMERA_PRESETS,
  PEONY_PALETTES,
  type PeonyPaletteSpec,
  type PeonyRuntimeConfig,
} from './config';

const PEONY_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'budding', label: '含苞初绽', start: 0.0, end: 0.28 },
    { id: 'sway', label: '盈露轻舞', start: 0.28, end: 0.64 },
    { id: 'surge', label: '极光流脉', start: 0.64, end: 0.86 },
    { id: 'settle', label: '归静回环', start: 0.86, end: 1.0 },
  ],
};

const _keyView = new THREE.Vector3();

/**
 * 微光牡丹效果。
 *
 * **本文件只做编排，不构造任何几何。**
 *
 * 场景里的“东西”全部来自物体库：
 * - 牡丹 → `subjects/flora/peony`（形态 + 材质身份）
 * - 花瓣露珠 → `subjects/flora/shared`（物种无关的植物部件）
 *
 * 本文件负责的是“这一刻怎么被看见”：
 * 四幕时间轴、参数滑杆、镜头预设、布光情绪、背景光池、空气光、景深尘埃、后处理调色。
 *
 * 想换一朵别的花？只替换 `createPeonySubject` 这一行，
 * 时间轴、参数、布光与后处理可以原样复用。
 */
export class PeonyGlowEffect implements EffectModule {
  public readonly id = 'peony-glow';

  private context: EffectContext | null = null;
  private config: PeonyRuntimeConfig = { ...DEFAULT_PEONY_CONFIG };
  private activePalette: PeonyPaletteSpec = PEONY_PALETTES[0];
  private peony: PeonySubject | null = null;
  private dewSystem: PetalDewSystem | null = null;
  private dust: BokehDustSystem | null = null;
  private backdrop: THREE.Mesh | null = null;
  private veil: THREE.Mesh | null = null;
  private keyDirection = new THREE.Vector3(0.5, 0.75, 0.45).normalize();
  private lastEffectiveOpenness = -1;
  private motionFactor = 1;

  public init(context: EffectContext): void {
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

    // 由形态定义驱动的分层开合，保持与注册表默认参数一致
    peony.setOpenness(this.config.bloomOpenness, this.config.layerStagger);

    // ---- 物体：花瓣露珠 ----
    // 挂到花头节点下，用局部矩阵贴合，随花头惯性一起运动
    this.dewSystem = createPetalDewSystem({
      petalRecords: peony.petalRecords,
      isSoftwareGl: context.isSoftwareGl,
    });
    peony.headGroup.add(this.dewSystem.mesh);
    context.disposables.trackObject(this.dewSystem.mesh);
    this.dewSystem.syncToPetals(this.config.dewDensity);

    this.keyDirection.copy(context.lighting.keyDirection);

    // ---- 氛围：景深虚化尘埃 ----
    // 焦内是细小微粒，焦外是柔和大圆斑。
    // 全部清晰的小光点读起来像噪点；有虚有实才读成“镜头前有灰尘在光里飘”。
    this.dust = createBokehDust({
      count: 520,
      radius: [0.5, 6.2],
      height: [-2.8, 3.8],
      focus: 4.9,
      aperture: 2.6,
      baseSize: 5.5,
      color: this.activePalette.particleColor,
      coolColor: '#8fb6ff',
      intensity: 1.35,
    });
    context.scene.add(this.dust.points);
    context.disposables.trackObject(this.dust.points);

    // ---- 氛围：摄影棚背景 ----
    // 纯黑背景会让花瓣轮廓与背景糊在一起，主体没有“被光托住”的感觉。
    // 冷蓝紫光池与暖色花瓣形成强烈冷暖分离，是暗夜花卉氛围的关键。
    this.backdrop = createStudioBackdrop({
      innerColor: '#4a5a8a',
      outerColor: '#040208',
      topColor: '#1a1430',
      floorColor: '#020206',
      intensity: 1.65,
      radius: 0.72,
      keyWash: 0.78,
      dither: 0.02,
    });
    context.scene.add(this.backdrop);
    context.disposables.trackObject(this.backdrop);

    // ---- 氛围：前景光幕 ----
    // 只照亮物体不照亮空气，物体就像贴在黑底上的贴纸。
    // 冷调空气光，与暖色花瓣形成冷暖分离。
    this.veil = createLightVeil({
      color: '#9db4ff',
      intensity: 0.072,
      cone: 1.15,
      hazeBand: 0.5,
      hazeHeight: -0.42,
    });
    context.scene.add(this.veil);
    context.disposables.trackObject(this.veil);

    // ---- 后处理：高阈值 HDR 泛光 + 暗调古典调色 ----
    // 阈值 0.78：只让真正的高亮薄缘与水珠高光触发柔和光晕，
    // 再低会让微距花蕊重新过曝。
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.52,
      threshold: 0.78,
    });
    context.setExposure(1.02);
    context.setFog('#05030a', 0.026);
    context.setGrade({
      vignette: 0.38,
      grain: 0.05,
      contrast: 0.24,
      lift: 0.09,
      saturation: 1.02,
      shadowTint: '#5a6aa0',
      highlightTint: '#ffe9c8',
    });
    this.lastEffectiveOpenness = -1;
  }

  public getTimelineSpec(): EffectTimelineSpec {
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
    if (!this.peony || !this.dust) return;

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
    this.dust.update(elapsed, 0.75 + effectiveGlow * 0.35);
    this.syncAtmosphereToCamera(elapsed);
  }

  /**
   * 把主光方向投影到屏幕空间，让背景光晕与前景光幕跟随相机。
   *
   * 背景与光幕是屏幕空间图层，但“光从哪边来”取决于相机。
   * 写死方向的话，镜头一转到主光背侧，光晕就会出现在错误的一边。
   */
  private syncAtmosphereToCamera(elapsed: number): void {
    const camera = this.context?.camera;
    if (!camera || !this.backdrop || !this.veil) return;

    _keyView.copy(this.keyDirection).transformDirection(camera.matrixWorldInverse);
    const planar = Math.hypot(_keyView.x, _keyView.y);
    if (planar < 1e-3) return;

    const dirX = _keyView.x / planar;
    const dirY = _keyView.y / planar;
    // 视图空间 -Z 是画面深处：光在主体背后时空气散射最强，正面光时最弱
    const backlit = THREE.MathUtils.clamp(0.5 - _keyView.z * 0.5, 0, 1);

    const backdropUniforms = (this.backdrop.material as THREE.ShaderMaterial).uniforms;
    (backdropUniforms.uKeyDir.value as THREE.Vector2).set(dirX, dirY);
    backdropUniforms.uKeyWash.value = 0.2 + 0.3 * backlit;
    backdropUniforms.uTime.value = elapsed;

    const veilUniforms = (this.veil.material as THREE.ShaderMaterial).uniforms;
    (veilUniforms.uKeyDir.value as THREE.Vector2).set(dirX, dirY);
    veilUniforms.uCone.value = 0.45 + 0.75 * backlit;
    veilUniforms.uTime.value = elapsed;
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
    this.dust?.setColor(found.particleColor);
  }

  public getCameraPresets() {
    return PEONY_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context) {
      if (this.peony) this.context.scene.remove(this.peony.root);
      if (this.dust) {
        this.context.scene.remove(this.dust.points);
        this.dust.dispose();
      }
      if (this.backdrop) this.context.scene.remove(this.backdrop);
      if (this.veil) this.context.scene.remove(this.veil);
    }
    this.dewSystem?.dispose();
    this.peony = null;
    this.dewSystem = null;
    this.dust = null;
    this.backdrop = null;
    this.veil = null;
    this.context = null;
  }
}

export function createPeonyGlowEffect(): EffectModule {
  return new PeonyGlowEffect();
}
