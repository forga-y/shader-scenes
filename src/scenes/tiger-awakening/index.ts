import * as THREE from 'three';
import { createNocturnalStage } from '../../effects';
import { createBeamSculpture, type BeamSculpture } from '../../effects/light/beamSculpture';
import { createTigerSubject, type TigerPalette, type TigerSubject } from '../../subjects/fauna/tiger';
import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { TAU, clamp, easeInOutCubic, easeOutCubic, phaseBell } from '../../utils/math';
import { TIGER_CAMERA_MOVE } from './cameraMove';
import { TIGER_CAMERA_PRESETS, TIGER_PALETTES, type TigerPaletteSpec } from './config';

const TIGER_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'converge', label: '光束汇聚', start: 0.0, end: 0.2 },
    { id: 'sculpt', label: '扫描成像', start: 0.2, end: 0.58 },
    { id: 'awaken', label: '双眸觉醒', start: 0.58, end: 0.82 },
    { id: 'dissolve', label: '余烬回流', start: 0.82, end: 1.0 },
  ],
};

/** 头部单位 → 世界单位 */
const HEAD_SCALE = 2.6;
/** 表面点数：靠大量低亮度点的重叠把形体"叠"出来，而不是一颗颗亮点的撒盐 */
const SURFACE_POINTS = 300_000;

/**
 * 光之觉醒（The Awakening · 光束雕虎）。
 *
 * 场景层只做编排：**主体 + 效果 + 时间轴 + 相机**。
 * 这里不构造任何几何——形体来自 `subjects/fauna/tiger`，
 * "怎么被看见"来自 `effects/light/beamSculpture`。
 *
 * 旧版为什么坏、这一版为什么这么设计，见 `docs/13-tiger-awakening-redesign.md`。
 */
export class TigerAwakeningEffect implements SceneModule {
  public readonly id = 'tiger-awakening';

  private context: SceneContext | null = null;
  private subject: TigerSubject | null = null;
  private sculpture: BeamSculpture | null = null;
  private stage: ReturnType<typeof createNocturnalStage> | null = null;
  private stageRoot: THREE.Group | null = null;

  private activePalette: TigerPaletteSpec = TIGER_PALETTES[0];
  private beamLevel = 1.0;
  private sculptureEnergy = 1.0;
  private pointSize = 4.6;
  private motionFactor = 1.0;

  public init(context: SceneContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1.0;

    const subject = createTigerSubject({
      palette: this.activePalette,
      scale: HEAD_SCALE,
      count: SURFACE_POINTS,
    });
    this.subject = subject;

    const stageRoot = new THREE.Group();
    stageRoot.name = 'the-awakening-beam-tiger';
    this.stageRoot = stageRoot;
    stageRoot.add(subject.group);

    const sculpture = createBeamSculpture({
      surface: subject.surface,
      focus: subject.frame.target,
      radius: subject.frame.halfWidth,
      colors: toSculptureColors(this.activePalette),
      // 全息雕塑没有真实表面，摄影棚主光对它无意义；
      // 它的"光"是作者指定的：左上前方打下来，让头部有受光面与背光面。
      keyDirection: new THREE.Vector3(-0.5, 0.62, 0.6).normalize(),
      pointSize: this.pointSize,
      isSoftwareGl: context.isSoftwareGl,
    });
    this.sculpture = sculpture;
    sculpture.attach({
      scene: context.scene,
      camera: context.camera,
      renderer: context.renderer,
      isSoftwareGl: context.isSoftwareGl,
      keyDirection: context.lighting.keyDirection,
      post: context,
    });
    // 效果自己把根节点挂到了 scene；这里把它改挂到舞台层级下，
    // 这样主体与光束可以做整体变换（光束的平板照明在局部空间计算，会跟着一起转）。
    context.scene.remove(sculpture.root);
    stageRoot.add(sculpture.root);

    context.scene.add(stageRoot);
    context.disposables.trackObject(stageRoot);

    // ---- 效果：夜景舞台 ----
    // 纯黑虚空会让点云读成"贴在黑底上的噪点"：深靛蓝的背景光池把鎏金虎首
    // 从黑暗里托出来（冷底衬暖金），空气中的薄雾给背景光柱一个"被看见"的介质，
    // 景深尘埃让镜头前后有东西在飘。池色用低饱和靛蓝——不含绿，避免把金色
    // 往黄绿方向带，换配色时也不会撞色。
    const stage = createNocturnalStage({
      poolColor: '#26356e',
      outerColor: '#04040a',
      topColor: '#0e1024',
      // 光池压低一档：它正好位于头部正后方，透过半透明主体会把金毛染成紫灰
      poolIntensity: 0.85,
      poolRadius: 0.58,
      keyWash: 0.55,
      // 空气光幕是画在主体之上的全屏加法层：冷蓝光幕叠在鎏金毛色上会把
      // 中间调染成紫灰（金 + 蓝 = 紫）。改成暖色薄雾、压低强度，
      // 让"空气里的光"是金色的尘，而不是一层冷滤镜。
      veilColor: '#ffd7a8',
      veilIntensity: 0.035,
      veilCone: 1.15,
      hazeBand: 0.42,
      hazeHeight: -0.42,
      dustCount: 320,
      dustRadius: [1.2, 5.8],
      dustHeight: [-2.4, 3.2],
      dustFocus: 8.2,
      dustAperture: 1.45,
      dustBaseSize: 4.2,
      dustIntensity: 1.05,
      dustCoolColor: '#ffd9a0',
      focusTarget: [0, 0.1, 0.4],
      bloom: { strength: 0.62, radius: 0.52, threshold: 0.68 },
      exposure: 1.06,
      fog: { color: '#05050d', density: 0.028 },
      grade: {
        vignette: 0.44,
        grain: 0.04,
        contrast: 0.24,
        lift: 0.03,
        saturation: 1.06,
        // 暗部色调偏暖中性：靛蓝暗部会把鎏金毛色的条纹染成紫灰，
        // 夜景的冷感由背景光池与尘埃提供，不靠把主体阴影刷蓝。
        shadowTint: '#2e242a',
        highlightTint: '#fff1da',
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

    context.setBackground('#03060b');
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return TIGER_TIMELINE_SPEC;
  }

  public getCameraMove(): CameraMove {
    return TIGER_CAMERA_MOVE;
  }

  public getSubjectFrame(): SubjectFrame {
    const frame = this.subject?.frame ?? {
      target: [0, 0, 0] as [number, number, number],
      halfWidth: 2.65,
      halfHeight: 2.76,
    };
    return {
      target: frame.target,
      halfWidth: frame.halfWidth,
      halfHeight: frame.halfHeight,
      padding: 1.06,
    };
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.subject || !this.sculpture || !this.stageRoot) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;

    // 尾声：粒子向上飘散并逐颗熄灭（余烬回流），循环衔接
    const dissolve = isLoop ? easeInOutCubic(clamp((progress - 0.84) / 0.16, 0, 1)) : 0;

    // 1) 光柱：开场亮起，全程保持，尾声收束
    const shaftIn = easeOutCubic(clamp(progress / 0.14, 0, 1));
    const shaftLevel = this.beamLevel * shaftIn * (1 - dissolve);

    // 2) 扫描显形：扫描线自上而下
    const reveal = easeInOutCubic(clamp((progress - 0.14) / 0.42, 0, 1));
    // 3) 扫描线强度：只在"还在成像"时存在。
    //    旧版留了 0.22 的底噪，导致扫描结束后仍有一条横线飘在主体下方，
    //    读起来像 UI 残留而不是光。这里改成随成像进度归零。
    const scanning = phaseBell(progress, 0.14, 0.62);
    const scanLevel = this.beamLevel * scanning * (1 - dissolve);

    // 4) 双眸：主体成形之后才点亮
    const eyeIgnition = easeInOutCubic(clamp((progress - 0.55) / 0.16, 0, 1)) * (1 - dissolve);
    // 眼睛的存在感跟随扫描线：扫描线还没扫过眼部时不可见，
    // 否则眼睛会先于主体出现在一片虚空中（旧版就是这样，只剩两个光球）。
    // 点火前只保留极淡的虹膜底光，不能半亮不亮地糊成两块棕斑；
    // 余烬回流时先于粒子熄灭，不让两只眼睛孤零零浮在飘散的尘里。
    const eyeFade = 1 - easeInOutCubic(clamp((progress - 0.83) / 0.08, 0, 1));
    const eyePresence = easeOutCubic(clamp((progress - 0.5) / 0.08, 0, 1)) * eyeFade;

    const breathe = 0.5 + 0.5 * Math.sin(progress * TAU * 2);
    const energy = this.sculptureEnergy * (0.9 + 0.1 * breathe);

    this.sculpture.setReveal(reveal);
    this.sculpture.setDissolve(dissolve);
    this.sculpture.setScanLevel(scanLevel);
    this.sculpture.setShaftLevel(shaftLevel);
    this.sculpture.setEnergy(energy);
    this.sculpture.update({
      elapsed,
      delta: 0,
      progress,
      reducedMotion: this.motionFactor < 1,
    });

    this.subject.eyes.setIgnition(eyeIgnition);
    this.subject.eyes.setPresence(eyePresence);
    this.subject.eyes.update(elapsed);

    // 舞台：尘埃亮度跟随光束与双眸——光落下来时空气里的颗粒才被照亮
    if (this.stage) {
      this.stage.update({
        elapsed,
        delta: 0,
        progress,
        reducedMotion: this.motionFactor < 1,
      });
      this.stage.setParam('dustLevel', 0.5 + 0.5 * shaftLevel + 0.45 * eyeIgnition);
    }

    // 整体轻微摆动：让"体积"在动起来时仍然读得出来
    const sway = this.motionFactor;
    this.stageRoot.rotation.y = Math.sin(progress * TAU) * 0.055 * sway;
    this.stageRoot.rotation.x = Math.cos(progress * TAU) * 0.018 * sway;
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'beamLevel':
        this.beamLevel = value;
        break;
      case 'sculptureEnergy':
        this.sculptureEnergy = value;
        break;
      case 'pointSize':
        this.pointSize = value;
        this.sculpture?.setParam?.('pointSize', value);
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = TIGER_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.subject?.applyPalette(found as TigerPalette);
    this.sculpture?.setColors(toSculptureColors(found));
  }

  public getCameraPresets() {
    return TIGER_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.stageRoot) {
      this.context.scene.remove(this.stageRoot);
    }
    this.stage?.dispose();
    this.sculpture?.dispose();
    this.subject?.dispose();
    this.stage = null;
    this.sculpture = null;
    this.subject = null;
    this.stageRoot = null;
    this.context = null;
  }
}

function toSculptureColors(palette: TigerPaletteSpec) {
  return {
    fur: palette.fur,
    furLight: palette.furLight,
    stripe: palette.stripe,
    beam: palette.beam,
  };
}

export function createTigerAwakeningEffect(): SceneModule {
  return new TigerAwakeningEffect();
}
