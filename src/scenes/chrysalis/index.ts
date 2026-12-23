import * as THREE from 'three';
import {
  createCellDust,
  createFrostDust,
  createGradientDome,
  createSeamLight,
  createSoftGlow,
  type CellDustLayer,
  type EffectLayer,
  type FrostDustLayer,
  type GradientDomeLayer,
  type SeamLightLayer,
} from '../../effects';
import {
  CHRYSALIS_THORAX_LOCAL,
  SHELL_CENTER,
  SHELL_TILT_DEG,
  SPECK_START,
  buildCellSlots,
  createChrysalisSubject,
  grubSpine,
  shellRadius,
  type ChrysalisPalette,
  type ChrysalisSubject,
} from '../../subjects';
import type {
  CameraMove,
  CameraPreset,
  SceneContext,
  SceneCueKind,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createSeededRandom } from '../../utils/random';
import { degToRad, smoothstep } from '../../utils/math';
import { createChrysalisCameraMove } from './cameraMove';
import { CHRYSALIS_DURATION, CUE_ANCHORS, evaluateChrysalis, type ChrysalisFrame } from './choreography';
import {
  CHRYSALIS_CAMERA_PRESETS,
  CHRYSALIS_PALETTES,
  CHRYSALIS_PARAMS,
  CHRYSALIS_SCENE_PALETTES,
  CHRYSALIS_SUBJECT_FRAME,
  DEFAULT_CHRYSALIS_CONFIG,
  type ChrysalisRuntimeConfig,
} from './config';
import { CHRYSALIS_LOOKS, transformPalette, type ChrysalisLook } from './look';

const TIMELINE: SceneTimelineSpec = {
  duration: CHRYSALIS_DURATION,
  phases: [
    { id: 'rest', label: '悬蛹·静', start: 0, end: 0.125 },
    { id: 'dissolve', label: '起溶·尾先化', start: 0.125, end: 0.25 },
    { id: 'empty', label: '化尽·只余一粒', start: 0.25, end: 0.375 },
    { id: 'veins', label: '成脉·归位', start: 0.375, end: 0.5 },
    { id: 'wings', label: '空壳·有翅', start: 0.5, end: 0.625 },
    { id: 'crack', label: '裂壳·羽化', start: 0.625, end: 0.75 },
    { id: 'flight', label: '晾翅·试飞', start: 0.75, end: 0.875 },
    { id: 'return', label: '新蛹·归', start: 0.875, end: 1 },
  ],
};

/** 表面 → 主光方向：低角度逆光从叶背方向来，壳逆光透亮、叶脉透出 */
const LIGHT_DIRECTION = new THREE.Vector3(-0.32, 0.5, -0.8).normalize();

const CUE_LIST: [number, SceneCueKind, number][] = [
  [CUE_ANCHORS.dissolve, 'chime', 0.5],
  [CUE_ANCHORS.bloom, 'dew', 0.55],
  [CUE_ANCHORS.crack, 'petal', 0.6],
  [CUE_ANCHORS.pupa, 'dew', 0.5],
];

/** 主体色板的天幕四槽 → 渐变天幕层字段 */
function domePalette(palette: ChrysalisPalette) {
  return {
    topColor: palette.dome.top,
    midColor: palette.dome.mid,
    bottomColor: palette.dome.bottom,
    horizonGlow: palette.dome.glow,
  };
}

/** 光尘源分布：沿虫影脊柱取体积点，尾端略密（尾先化），释放阈值自尾向头 */
function buildDustSource(count: number): { source: Float32Array; release: Float32Array } {
  const rnd = createSeededRandom(7707);
  const source = new Float32Array(count * 3);
  const release = new Float32Array(count);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const s = Math.pow(rnd(), 1.25);
    grubSpine(s, p);
    const a = rnd() * Math.PI * 2;
    const rr = 0.055 * Math.sqrt(rnd());
    source[i * 3] = p.x + Math.cos(a) * rr;
    source[i * 3 + 1] = p.y + Math.sin(a) * rr * 0.8;
    source[i * 3 + 2] = p.z + Math.sin(a) * rr;
    release[i] = 0.125 + 0.14 * s + (rnd() - 0.5) * 0.012;
  }
  return { source, release };
}

/**
 * 《化蛹 · 化不开的那一粒》场景编排（30s 八幕无缝闭环）。
 *
 * 主体：蛹壳 / 虫影 / 4 处翅原基 / 旧斑 / 成蝶 / 新幼虫 / 叶与丝（`src/subjects/fauna/chrysalis/`）。
 * 场层：1200 粒细胞光尘（`cellDust`）、亮缝与壳内光（`seamLight`）、渐变天幕。
 * 所有通道由归一化进度解析求值：溶解、成脉、归位、羽化、起飞、新蛹与后期共用同一个 p，
 * 暂停 / 回帧 / 循环必得同一帧，F1801 ≡ F0001 由构造保证。
 */
export class ChrysalisEffect implements SceneModule {
  public readonly id = 'chrysalis';

  private context: SceneContext | null = null;
  private config: ChrysalisRuntimeConfig = { ...DEFAULT_CHRYSALIS_CONFIG };
  private palette = CHRYSALIS_PALETTES[0];
  private active: ChrysalisPalette = CHRYSALIS_PALETTES[0].palette;
  private look: ChrysalisLook = CHRYSALIS_LOOKS.amber;
  private cameraMove: CameraMove = createChrysalisCameraMove();
  private subject: ChrysalisSubject | null = null;
  private dust: CellDustLayer | null = null;
  private seam: SeamLightLayer | null = null;
  private dome: GradientDomeLayer | null = null;
  private haze: EffectLayer<THREE.Mesh> | null = null;
  private motes: FrostDustLayer | null = null;
  private lastProgress = 0;
  private readonly bufferSize = new THREE.Vector2();
  private pointerAt = -1e9;
  private readonly pointerWorld = new THREE.Vector3();
  private readonly pointerLocal = new THREE.Vector3();

  public init(context: SceneContext): void {
    this.context = context;
    const lowPower = context.isSoftwareGl;
    context.setLightingMood('abyssal-minimal');

    const subject = createChrysalisSubject({
      palette: this.palette.palette,
      lightDir: LIGHT_DIRECTION.toArray() as [number, number, number],
    });
    this.subject = subject;
    context.scene.add(subject.object);
    context.disposables.trackObject(subject.object);
    context.disposables.defer(() => subject.dispose());

    // ---- 光尘：固定槽位（前翅 2×280 + 后翅 2×200 + 身体 240 = 1200；软件 GL 减半）----
    const slots = buildCellSlots(lowPower);
    const { source, release } = buildDustSource(slots.length);
    const dust = createCellDust({
      slots,
      source,
      release,
      swirl: {
        center: SPECK_START,
        radius: [0.05, 0.16],
        rise: 0.42,
        spin: 16,
      },
      palette: {
        vein: this.palette.palette.dustVein,
        scale: this.palette.palette.dustScale,
        body: this.palette.palette.dustBody,
      },
      swirlRate: context.reducedMotion ? 0.4 : 1,
      size: 0.0062,
    });
    this.dust = dust;
    // 光尘与壳内物体同一坐标空间（壳局部），挂在壳根同一层：由场景根下的壳根决定，
    // 这里直接挂到主体根上并按壳中心 + 倾角摆放。
    dust.object.position.set(...SHELL_CENTER);
    dust.object.rotation.z = degToRad(SHELL_TILT_DEG);
    context.scene.add(dust.object);
    context.disposables.trackObject(dust.object);
    context.disposables.defer(() => dust.dispose());

    // ---- 亮缝与壳内光：贴在壳局部背缝上 ----
    const seam = createSeamLight({
      palette: {
        seam: this.palette.palette.seam,
        spill: this.palette.palette.interior,
        interior: this.palette.palette.interior,
      },
      baseY: -0.06,
      topY: 0.54,
      radiusAt: (y) => shellRadius((y + 0.6) / 1.2),
      interiorPosition: [0, 0, 0.02],
      interiorScale: 0.82,
    });
    this.seam = seam;
    seam.object.position.set(...SHELL_CENTER);
    seam.object.rotation.z = degToRad(SHELL_TILT_DEG);
    context.scene.add(seam.object);
    context.disposables.trackObject(seam.object);
    context.disposables.defer(() => seam.dispose());

    // ---- 天幕 ----
    const dome = createGradientDome({
      ...domePalette(this.palette.palette),
      radius: 60,
      glow: 0.18,
    });
    this.dome = dome;
    context.scene.add(dome.object);
    context.disposables.trackObject(dome.object);
    context.disposables.defer(() => dome.dispose());

    // ---- 介质一：叶背与壳之间的空气散射（面向相机的加法柔光片；叶在后、壳遮挡）----
    const haze = createSoftGlow({
      color: '#cfe0b0',
      scale: [2.4, 2.2],
      position: [0.02, 1.44, -0.32],
      flatten: 1.1,
      coreFalloff: 2.2,
      depthTest: true,
      radialEdge: true,
      name: 'chrysalis-haze',
    });
    this.haze = haze;
    context.scene.add(haze.object);
    context.disposables.trackObject(haze.object);
    context.disposables.defer(() => haze.dispose());

    // ---- 介质二：空气浮尘 + 近镜失焦光斑（复用 frostDust，按本作小尺度缩放）----
    const motes = createFrostDust({
      count: lowPower ? 130 : 260,
      bokeh: lowPower ? 5 : 10,
      color: this.palette.palette.silk,
      silver: this.palette.palette.dustScale,
      warm: this.palette.palette.dustBody,
      seed: 20261224,
      name: 'chrysalis-motes',
    });
    this.motes = motes;
    motes.object.position.set(0, 1.45, 0.05);
    motes.object.scale.setScalar(0.55);
    context.scene.add(motes.object);
    context.disposables.trackObject(motes.object);
    context.disposables.defer(() => motes.dispose());

    // ---- 指针轻拂：真实时钟 0.8s 衰减，只让附近光尘聚拢、旧斑微亮，不改时间轴解析结果 ----
    const dom = context.renderer.domElement;
    const center = new THREE.Vector3(...SHELL_CENTER);
    const camDir = new THREE.Vector3();
    const ray = new THREE.Vector3();
    const offset = new THREE.Vector3();
    const handlePointer = (event: PointerEvent): void => {
      if (!event.isPrimary) return;
      const box = dom.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const u = (event.clientX - box.left) / box.width;
      const v = (event.clientY - box.top) / box.height;
      context.camera.getWorldDirection(camDir);
      ray.set(2 * u - 1, 1 - 2 * v, 0.5).unproject(context.camera).sub(context.camera.position).normalize();
      const denom = ray.dot(camDir);
      if (Math.abs(denom) < 1e-4) return;
      // 过壳中心、垂直视线的平面截取指针方向，再收进壳半径内（只拢壳内附近的光尘）
      const t = offset.subVectors(center, context.camera.position).dot(camDir) / denom;
      this.pointerWorld.copy(context.camera.position).addScaledVector(ray, t);
      offset.subVectors(this.pointerWorld, center);
      if (offset.length() > 0.46) offset.setLength(0.46);
      this.pointerWorld.copy(center).add(offset);
      this.pointerAt = performance.now();
    };
    const handleLeave = (): void => {
      this.pointerAt = -1e9;
    };
    dom.addEventListener('pointermove', handlePointer, { passive: true });
    dom.addEventListener('pointerleave', handleLeave);
    context.disposables.defer(() => {
      dom.removeEventListener('pointermove', handlePointer);
      dom.removeEventListener('pointerleave', handleLeave);
    });

    this.applyLook();
    this.lastProgress = 0;
    this.update(0, 0, undefined);
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return TIMELINE;
  }

  public getCameraMove(): CameraMove {
    return this.cameraMove;
  }

  public getSubjectFrame(): SubjectFrame {
    return CHRYSALIS_SUBJECT_FRAME;
  }

  public getCameraPresets(): CameraPreset[] {
    return CHRYSALIS_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    if (!context) return;

    const progress = timeline
      ? timeline.progress
      : Math.min(1, Math.max(0, elapsed / CHRYSALIS_DURATION));
    const frame = evaluateChrysalis(progress, this.config, context.reducedMotion);
    const p = frame.progress;

    this.applyFrame(frame, context);

    // 画面事件：只在连续正向播放跨锚点时触发一次，回滚不触发
    const playing = timeline ? timeline.isPlaying : true;
    const step = p - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      for (const [at, kind, strength] of CUE_LIST) {
        if (this.lastProgress < at && p >= at) context.emitCue(kind, strength);
      }
    }
    this.lastProgress = p;
  }

  private applyFrame(frame: ChrysalisFrame, context: SceneContext): void {
    const p = frame.progress;
    const look = this.look;
    // 指针轻拂强度：真实时钟 0.8s 衰减，reduced-motion 减半；只叠加亮度 / 聚拢，不进解析包络
    const pointerAmt =
      Math.max(0, 1 - (performance.now() - this.pointerAt) / 800) * (context.reducedMotion ? 0.5 : 1);
    const speckBoost = 0.32 * pointerAmt;

    this.subject?.update({
      time: frame.seconds,
      primary: {
        shell: {
          opacity: frame.shellOpacity,
          crack: frame.shellCrack,
          lowerFade: frame.shellLowerFade,
          interior: frame.shellInterior,
          grow: 1,
          crackFront: frame.seamProgress,
        },
        grub: { dissolve: frame.grubDissolve, opacity: 1 },
        primordia: { reveal: frame.primordiaReveal, glow: frame.primordiaGlow },
        butterfly: {
          unfold: frame.unfold,
          expand: frame.expand,
          dry: frame.dry,
          veinReveal: frame.veinReveal,
          membraneReveal: frame.membraneReveal,
          fade: frame.fade,
          flap: frame.flap,
          bodyReveal: frame.bodyReveal,
          emerged: frame.emerged,
          pose: frame.pose,
          speck: {
            position: frame.speckPosition,
            glow: frame.speckGlow + speckBoost,
            visible: frame.speckVisible,
          },
        },
        detach: frame.detach,
        flutter: frame.flutter,
      },
      successor: {
        visible: frame.successorVisible,
        larva: { dissolve: 0, harden: frame.larvaHarden, opacity: frame.larvaOpacity },
        shell: {
          opacity: frame.succShellOpacity,
          crack: 0,
          lowerFade: 0,
          interior: frame.succInterior,
          grow: frame.succShellGrow,
        },
        grub: { dissolve: 0, opacity: frame.succGrubOpacity },
        primordia: { reveal: frame.succPrimordiaReveal, glow: 0.04 },
        speck: { glow: frame.succSpeckGlow + speckBoost, visible: frame.succSpeckVisible },
      },
      backdrop: {
        time: frame.seconds,
        sway: context.reducedMotion ? 0.4 : 1,
        backlight: frame.backlight * look.backlightScale,
        sweep: frame.sweep,
        sweepAmount: frame.sweepAmount,
        cold: frame.cold,
        silkEnergy: frame.silkEnergy,
        eggOpacity: frame.eggOpacity,
      },
    });

    if (this.dust) {
      context.renderer.getDrawingBufferSize(this.bufferSize);
      this.dust.update({
        progress: p,
        energy: frame.dustEnergy,
        pixelHeight: this.bufferSize.y,
        camera: context.camera,
      });
      if (pointerAmt > 0) {
        // 世界 → 壳局部（壳根只有 z 轴倾角，解析求逆，避免依赖上一帧 matrixWorld）
        const dx = this.pointerWorld.x - SHELL_CENTER[0];
        const dy = this.pointerWorld.y - SHELL_CENTER[1];
        const dz = this.pointerWorld.z - SHELL_CENTER[2];
        const tilt = degToRad(SHELL_TILT_DEG);
        const c = Math.cos(tilt);
        const s = Math.sin(tilt);
        this.pointerLocal.set(dx * c + dy * s, -dx * s + dy * c, dz);
      }
      this.dust.setPointer(pointerAmt > 0 ? this.pointerLocal : null, pointerAmt);
    }

    if (this.seam) {
      // 主壳脱丝坠落（p≥0.875）后壳内光随壳熄灭，待新蛹回响（p≥0.89）在同一位置再亮；
      // 否则精灵不随空壳下落，会留下一团悬空光斑。p=0 与 p=1 的壳内光仍相等。
      const interior =
        p < 0.875
          ? frame.shellInterior * (1 - smoothstep(0.83, 0.875, p))
          : p >= 0.89
            ? frame.succInterior
            : 0;
      this.seam.update({
        elapsed: frame.seconds,
        progress: frame.seamProgress,
        energy: frame.seamEnergy,
        crack: frame.shellCrack,
        interior,
      });
    }

    this.dome?.update({ elapsed: frame.seconds, progress: p, energy: 1, camera: context.camera });

    // 介质：空气散射光晕（叶与壳之间）与浮尘 / 近镜光斑；倍率走 look，包络随叙事起落
    this.haze?.update({
      elapsed: frame.seconds,
      progress: p,
      energy:
        (0.05 + 0.05 * frame.openEnv + 0.04 * frame.echoEnv) * look.hazeScale * (1 - 0.55 * frame.timelapseEnv),
      camera: context.camera,
    });
    if (this.motes) {
      context.renderer.getDrawingBufferSize(this.bufferSize);
      this.motes.setPixelHeight(this.bufferSize.y);
      this.motes.update({
        progress: p,
        energy: (0.72 + 0.28 * frame.openEnv + 0.12 * frame.echoEnv - 0.3 * frame.timelapseEnv) * look.moteScale,
        dawn: 0,
      });
    }

    // ---- 后期：写实基线 × 氛围档；所有包络在 p=0 与 p=1 相等 ----
    context.setExposure(look.exposure * (1 + 0.05 * frame.openEnv - 0.04 * frame.timelapseEnv));
    context.setBloom({
      enabled: true,
      strength:
        0.45 *
        this.config.bloom *
        look.bloom.strengthScale *
        (0.8 + 0.35 * frame.openEnv + 0.15 * frame.echoEnv - 0.1 * frame.timelapseEnv),
      radius: look.bloom.radius,
      threshold: look.bloom.threshold,
    });
    context.setGrade({
      vignette: look.grade.vignette + 0.05 * frame.timelapseEnv,
      grain: look.grade.grain,
      contrast: look.grade.contrast,
      lift: look.grade.lift,
      saturation: look.grade.saturation,
      shadowTint: look.grade.shadowTint,
      highlightTint: look.grade.highlightTint,
      chromatic: look.grade.chromatic,
      dither: 1,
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
      case 'dissolve':
        this.config.dissolve = value;
        break;
      case 'dust':
        this.config.dust = value;
        this.dust?.setDensity(value);
        break;
      case 'shell':
        this.config.shell = value;
        break;
      case 'speck':
        this.config.speck = value;
        break;
      case 'bloom':
        this.config.bloom = value;
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = CHRYSALIS_PALETTES.find((item) => item.id === paletteId);
    if (!found) return;
    this.palette = found;
    this.applyLook();
  }

  /** 把当前配色按 look 变换后写进主体、场层与后处理；时间轴 / 运镜 / 形态不受影响 */
  private applyLook(): void {
    this.look = CHRYSALIS_LOOKS[this.config.look ? 'amber' : 'natural'];
    const look = this.look;
    const transformed = transformPalette(this.palette, look);
    const active = transformed.palette;
    this.active = active;
    this.subject?.setPalette(active);
    this.dust?.setPalette({ vein: active.dustVein, scale: active.dustScale, body: active.dustBody });
    this.dust?.setDensity(this.config.dust);
    this.seam?.setPalette({ seam: active.seam, spill: active.interior, interior: active.interior });
    this.dome?.setPalette(domePalette(this.palette.palette));
    this.haze?.setColor?.(active.leafWarm);
    this.motes?.setPalette(active.silk, active.dustScale, active.dustBody);
    this.context?.setBackground(active.background);
    this.context?.setFog(active.fog, look.fogDensity);
  }

  public dispose(): void {
    this.subject = null;
    this.dust = null;
    this.seam = null;
    this.dome = null;
    this.haze = null;
    this.motes = null;
    this.context = null;
    this.pointerAt = -1e9;
  }
}

export function createChrysalisEffect(): SceneModule {
  return new ChrysalisEffect();
}

export { CHRYSALIS_PARAMS, CHRYSALIS_SCENE_PALETTES };
export { CHRYSALIS_THORAX_LOCAL };
