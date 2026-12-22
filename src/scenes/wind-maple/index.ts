import * as THREE from 'three';
import {
  createAutumnSky,
  createMapleFall,
  createMistBank,
  createSunShafts,
  createWakeField,
  type AutumnSkyLayer,
  type MapleFallLayer,
  type SunShaftsLayer,
  type WakeField,
} from '../../effects';
import { createMapleSubject, createMeadowSubject, type MapleSubject, type MeadowSubject } from '../../subjects';
import { loadSurfacesAtlas } from '../../subjects/flora/shared/surfaces';
import { floorY } from '../../subjects/flora/shared/terrain';
import type { EffectLayer } from '../../effects/types';
import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createWindMapleCameraMove } from './cameraMove';
import { evaluateWindMaple, sunDirection } from './choreography';
import {
  WIND_MAPLE_LOOKS,
  transformWindMaplePalette,
  windMapleHemiColors,
  type WindMapleLook,
} from './look';
import {
  DEFAULT_WIND_MAPLE_CONFIG,
  WIND_MAPLE_CAMERA_PRESETS,
  WIND_MAPLE_PALETTES,
  WIND_MAPLE_SUBJECT_FRAME,
  type WindMaplePaletteSpec,
  type WindMapleRuntimeConfig,
} from './config';

const DURATION = 30;
const LEAF_DETACH_AT = 0.25;
const LIGHT_READS_AT = 0.5;
const LEAF_LANDS_AT = 0.625;

const TIMELINE: SceneTimelineSpec = {
  duration: DURATION,
  phases: [
    { id: 'still-grove', label: '静林', start: 0, end: 0.125 },
    { id: 'wind-arrives', label: '风起', start: 0.125, end: 0.25 },
    { id: 'leaves-let-go', label: '离枝', start: 0.25, end: 0.375 },
    { id: 'airborne-band', label: '漫天', start: 0.375, end: 0.5 },
    { id: 'light-reads-back', label: '掠光', start: 0.5, end: 0.625 },
    { id: 'return-to-earth', label: '归根', start: 0.625, end: 0.75 },
    { id: 'afterwind', label: '余响', start: 0.75, end: 0.875 },
    { id: 'home', label: '归', start: 0.875, end: 1 },
  ],
};

/**
 * 《风过枫林》场景：物理主体（红枫 + 地面）+ 场层（草浪 / 落叶 / 浮尘 / 光柱）。
 *
 * 场景只负责编排：风、雾、光、叶的位置都按归一化进度解析求值，暂停、回帧与
 * 循环落在同一帧；指针只给一个真实时钟衰减的局部轻拂，不改变全局风相位。
 */
export class WindMapleEffect implements SceneModule {
  public readonly id = 'wind-maple';

  private context: SceneContext | null = null;
  private config: WindMapleRuntimeConfig = { ...DEFAULT_WIND_MAPLE_CONFIG };
  /** 基础配色（母本色槽）与按 look 变换后的实际色板 */
  private palette: WindMaplePaletteSpec = WIND_MAPLE_PALETTES[0];
  private activePalette: WindMaplePaletteSpec = WIND_MAPLE_PALETTES[0];
  private look: WindMapleLook = WIND_MAPLE_LOOKS.cinematic;
  private cameraMove: CameraMove = createWindMapleCameraMove(4 / 3);
  private lastProgress = 0;
  private pointerBoostAt = -1e9;
  private wake: WakeField | null = null;
  private tickWake: ((now: number) => void) | null = null;

  private maple: MapleSubject | null = null;
  private meadow: MeadowSubject | null = null;
  private sky: AutumnSkyLayer | null = null;
  private shafts: SunShaftsLayer | null = null;
  private fall: MapleFallLayer | null = null;
  private mist: EffectLayer<THREE.Mesh> | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private fill: THREE.HemisphereLight | null = null;

  public async init(context: SceneContext): Promise<void> {
    this.context = context;
    this.look = WIND_MAPLE_LOOKS[this.config.look ? 'cinematic' : 'natural'];
    const look = this.look;
    const palette = transformWindMaplePalette(this.palette, look);
    this.activePalette = palette;
    const hemi = windMapleHemiColors(look);
    const lowPower = context.isSoftwareGl;
    this.cameraMove = createWindMapleCameraMove(context.camera.aspect);

    context.setLightingMood('abyssal-minimal');

    // 直接复用参考实现的素材图集（树皮 / 腐殖土 / 落叶层）
    const surfaces = await loadSurfacesAtlas();

    // ---- 主体：红枫（枝梢先动，主干不动）与林间空地（风的另一极） ----
    // 参考实现约 5.8 万片五裂叶、3.4 万根草叶；低配（软件 GL）按 0.5 细节降采样。
    const detail = lowPower ? 0.5 : 1;
    const maple = await createMapleSubject({
      palette: palette.maple,
      seed: 20261221,
      detail,
      surfaces,
    });
    this.maple = maple;
    context.scene.add(maple.object);
    context.disposables.trackObject(maple.object);
    context.disposables.defer(() => maple.dispose());

    const meadow = await createMeadowSubject({
      palette: palette.meadow,
      seed: 20261221,
      detail,
      surfaces,
    });
    this.meadow = meadow;
    context.scene.add(meadow.object);
    context.disposables.trackObject(meadow.object);
    context.disposables.defer(() => meadow.dispose());

    // ---- 场层：天幕、光柱、离枝叶与浮尘、贴地薄雾 ----
    const sky = await createAutumnSky({ ...palette.sky, radius: 90 });
    this.sky = sky;
    context.scene.add(sky.object);
    context.disposables.trackObject(sky.object);
    context.disposables.defer(() => sky.dispose());

    const shafts = createSunShafts({
      color: palette.shafts,
      ribbons: lowPower ? 5 : 11,
      opacity: 0.15,
      sunDirection: sunDirection(this.config.sunAngle),
    });
    this.shafts = shafts;
    context.scene.add(shafts.object);
    context.disposables.trackObject(shafts.object);
    context.disposables.defer(() => shafts.dispose());

    const fall = createMapleFall({
      anchors: maple.getLeafAnchors(),
      palette: palette.maple,
      leafCount: lowPower ? 220 : 560,
      dustCount: lowPower ? 140 : 300,
    });
    this.fall = fall;
    context.scene.add(fall.object);
    context.disposables.trackObject(fall.object);
    context.disposables.defer(() => fall.dispose());

    const mist = createMistBank({
      color: new THREE.Color(palette.sky.haze).getHex(),
      y: 0.16,
      radius: 27,
      density: 0.22,
      beltFalloff: 0.028,
      stretch: 1.5,
    });
    this.mist = mist;
    context.scene.add(mist.object);
    context.disposables.trackObject(mist.object);
    context.disposables.defer(() => mist.dispose());

    // ---- 太阳：42.5° 高度角方向光，树冠与草面的斑驳影落在地面上 ----
    const sun = new THREE.DirectionalLight(new THREE.Color(palette.maple.sun), (lowPower ? 1.6 : 2.4) * look.sunScale);
    sun.name = 'maple-low-sun';
    sun.castShadow = !lowPower;
    sun.shadow.mapSize.set(lowPower ? 512 : 2048, lowPower ? 512 : 2048);
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 44;
    sun.shadow.camera.left = -9.5;
    sun.shadow.camera.right = 9.5;
    sun.shadow.camera.top = 9.5;
    sun.shadow.camera.bottom = -9.5;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.025;
    this.sun = sun;
    context.scene.add(sun);
    context.disposables.trackObject(sun);

    // 薄雾天光：阴天林间的主填充来自整片天空，不能让树干与石面掉进纯黑
    const fill = new THREE.HemisphereLight(hemi.sky, hemi.ground, (lowPower ? 0.7 : 0.95) * look.fillScale);
    fill.name = 'maple-overcast-fill';
    this.fill = fill;
    context.scene.add(fill);
    context.disposables.trackObject(fill);

    // ---- 指针：在草面留下阻尼尾迹，不改全局风相位 ----
    // wakeField 由 scene 层创建，只把纹理与坐标传给 subjects，保持单向依赖。
    const wake = createWakeField({ pivot: [0, 0], shore: 9 });
    this.wake = wake;
    context.disposables.defer(() => wake.dispose());

    const dom = context.renderer.domElement;
    const ray = new THREE.Vector3();
    type StrokeHit = { x: number; z: number; distance: number; u: number; v: number };
    let lastHoverAt = 0;
    let lastHit: StrokeHit | null = null;
    let lastWakeAt = performance.now();

    // 屏幕坐标 → 地面命中点：沿视线步进求交，复用共享 floorY 地形
    const groundAt = (u: number, v: number): { x: number; z: number; distance: number } | null => {
      ray.set(2 * u - 1, 1 - 2 * v, 0.5).unproject(context.camera).sub(context.camera.position).normalize();
      const origin = context.camera.position;
      let t0 = 0;
      for (let t = 0.5; t < 42; t += Math.max(0.2, t * 0.012)) {
        const below = (s: number): boolean =>
          origin.y + ray.y * s < floorY(origin.x + ray.x * s, origin.z + ray.z * s) + 0.22;
        if (below(t)) {
          let t1 = t;
          for (let k = 0; k < 8; k += 1) {
            const mid = (t0 + t1) / 2;
            if (below(mid)) t1 = mid;
            else t0 = mid;
          }
          return {
            x: origin.x + ray.x * t1,
            z: origin.z + ray.z * t1,
            distance: Math.hypot(ray.x * t1, ray.z * t1),
          };
        }
        t0 = t;
      }
      return null;
    };

    const handlePointer = (event: PointerEvent): void => {
      if (!event.isPrimary) return;
      const box = dom.getBoundingClientRect();
      const u = (event.clientX - box.left) / box.width;
      const v = (event.clientY - box.top) / box.height;
      const now = performance.now();
      const hit = groundAt(u, v);
      if (hit && lastHit && now - lastHoverAt < 400) {
        // 参考 storm-meadow/hand.js：先在屏幕空间按 0.018 归一化步长插值，
        // 再逐段打到地形，让笔画跟着山脊走；横向乘 aspect 保证步长等距。
        const du = u - lastHit.u;
        const dv = v - lastHit.v;
        const travel = Math.hypot(du * context.camera.aspect, dv);
        const speed = (1000 * travel) / Math.max(4, Math.min(80, now - lastHoverAt));
        const firm = 0.34 + 0.66 * Math.min(1, speed / 0.85);
        const steps = Math.max(1, Math.ceil(travel / 0.018));
        let a: StrokeHit | null = lastHit;
        for (let i = 1; i <= steps; i += 1) {
          const su = lastHit.u + (du * i) / steps;
          const sv = lastHit.v + (dv * i) / steps;
          const sample = groundAt(su, sv);
          const b: StrokeHit | null = sample ? { ...sample, u: su, v: sv } : null;
          if (a && b) wake.comb(a, b, firm);
          a = b;
        }
      }
      if (hit) lastHit = { ...hit, u, v };
      if (!hit) lastHit = null;
      lastHoverAt = now;
      this.pointerBoostAt = now;
    };
    // 主键拖拽属于镜头控制器；尾迹只订阅悬停移动，避免抢镜头手势。
    const handleLeave = (): void => {
      lastHit = null;
    };
    dom.addEventListener('pointermove', handlePointer, { passive: true });
    dom.addEventListener('pointerleave', handleLeave);
    context.disposables.defer(() => {
      dom.removeEventListener('pointermove', handlePointer);
      dom.removeEventListener('pointerleave', handleLeave);
    });
    // 尾迹是真实时钟驱动的交互，不随时间轴暂停；用 performance.now 的步进积分
    this.tickWake = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastWakeAt) / 1000));
      lastWakeAt = now;
      wake.update(dt);
    };

    this.applyLook();

    this.lastProgress = 0;
    this.pointerBoostAt = -1e9;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return TIMELINE;
  }

  public getCameraMove(): CameraMove {
    return this.cameraMove;
  }

  public getSubjectFrame(): SubjectFrame {
    return WIND_MAPLE_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return WIND_MAPLE_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    if (!context || !this.maple || !this.meadow || !this.fall) return;

    const progress = timeline ? timeline.progress : (elapsed % DURATION) / DURATION;
    const playing = timeline ? timeline.isPlaying : true;
    const now = performance.now();
    const boost = Math.max(0, 1 - (now - this.pointerBoostAt) / 900);
    this.tickWake?.(now);
    const frame = evaluateWindMaple(progress, this.config.sunAngle, this.config.wind);
    const wind = frame.wind + 0.1 * boost;

    // 太阳：位置随阳光角度变化；造型、雾与光柱读同一方向
    this.sun?.position.copy(frame.sunDirection).multiplyScalar(24);
    this.sun?.target.position.set(0, 2.6, 0);
    this.sun?.target.updateMatrixWorld();
    this.sky?.setSunDirection(frame.sunDirection);
    this.shafts?.setSunDirection(frame.sunDirection);

    this.maple.update({
      phase: frame.phase,
      wind,
      sunDirection: frame.sunDirection,
      reducedMotion: context.reducedMotion,
    });
    const wake = this.wake;
    this.meadow.update({
      phase: frame.phase,
      wind: frame.grassWind + 0.1 * boost,
      sunDirection: frame.sunDirection,
      reducedMotion: context.reducedMotion,
      wake: wake && wake.active
        ? { texture: wake.texture, origin: wake.origin, span: wake.span }
        : undefined,
    });
    this.sky?.update({ elapsed, progress, energy: frame.light, camera: context.camera });
    this.shafts?.setEnergy(0.32 + 0.68 * frame.light + 0.1 * boost);
    this.shafts?.update({ elapsed, progress, energy: frame.light, camera: context.camera });
    this.mist?.update({
      elapsed,
      progress,
      energy: frame.mist * (0.45 + this.config.mist) * this.look.mistScale,
      camera: context.camera,
    });

    this.fall.setState({
      progress,
      phase: frame.phase,
      wind,
      flight: frame.shed * this.config.leafDensity,
      light: (0.35 + 0.65 * frame.light) * this.config.dust * this.look.dustScale,
      sunDirection: frame.sunDirection,
      viewportHeight: context.renderer.domElement.height || 1080,
      reducedMotion: context.reducedMotion,
    });

    context.setFog(
      this.activePalette.sky.haze,
      (0.006 + frame.mist * this.config.mist * 0.004) * this.look.fogScale,
    );
    context.setGrade({ vignette: this.look.grade.vignette + 0.06 * (1 - frame.light) });

    // 画面事件：只在连续正向播放跨锚点时触发一次
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      if (this.lastProgress < LEAF_DETACH_AT && progress >= LEAF_DETACH_AT) {
        context.emitCue('petal', 0.7);
      }
      if (this.lastProgress < LIGHT_READS_AT && progress >= LIGHT_READS_AT) {
        context.emitCue('chime', 0.6);
      }
      if (this.lastProgress < LEAF_LANDS_AT && progress >= LEAF_LANDS_AT) {
        context.emitCue('petal', 0.45);
      }
    }
    this.lastProgress = progress;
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
      case 'wind':
        this.config.wind = value;
        break;
      case 'leafDensity':
        this.config.leafDensity = value;
        break;
      case 'sunAngle':
        this.config.sunAngle = value;
        break;
      case 'mist':
        this.config.mist = value;
        break;
      case 'dust':
        this.config.dust = value;
        break;
      case 'bloomStrength':
        this.config.bloomStrength = value;
        this.context?.setBloom({ strength: value * this.look.bloom.strengthScale });
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = WIND_MAPLE_PALETTES.find((item) => item.id === paletteId);
    if (!found) return;
    this.palette = found;
    this.applyLook();
  }

  /** 把当前配色按 look 变换后写进所有图层、灯光与后处理；时间轴 / 运镜 / 风不受影响 */
  private applyLook(): void {
    this.look = WIND_MAPLE_LOOKS[this.config.look ? 'cinematic' : 'natural'];
    const look = this.look;
    const found = transformWindMaplePalette(this.palette, look);
    this.activePalette = found;
    const hemi = windMapleHemiColors(look);
    this.maple?.applyPalette(found.maple);
    this.meadow?.applyPalette(found.meadow);
    this.sky?.setPalette(found.sky);
    this.shafts?.setPalette(found.shafts);
    this.shafts?.setOpacityScale(look.shaftScale);
    this.fall?.setPalette(found.maple);
    this.mist?.setColor?.(new THREE.Color(found.sky.haze).getHex());
    if (this.sun) {
      this.sun.color.set(found.maple.sun);
      this.sun.intensity = (this.context?.isSoftwareGl ? 1.6 : 2.4) * look.sunScale;
    }
    if (this.fill) {
      this.fill.color.set(hemi.sky);
      this.fill.groundColor.set(hemi.ground);
      this.fill.intensity = (this.context?.isSoftwareGl ? 0.7 : 0.95) * look.fillScale;
    }
    this.context?.setBackground(found.sky.horizon);
    this.context?.setFog(found.sky.haze, 0.006 * look.fogScale);
    this.context?.setExposure(look.exposure);
    this.context?.setBloom({
      enabled: true,
      strength: this.config.bloomStrength * look.bloom.strengthScale,
      radius: look.bloom.radius,
      threshold: look.bloom.threshold,
    });
    this.context?.setGrade({
      vignette: look.grade.vignette,
      grain: look.grade.grain,
      contrast: look.grade.contrast,
      lift: look.grade.lift,
      saturation: look.grade.saturation,
      shadowTint: look.grade.shadowTint ?? found.gradeShadow,
      highlightTint: look.grade.highlightTint ?? found.gradeHighlight,
      chromatic: look.grade.chromatic,
      dither: 1,
    });
  }

  public dispose(): void {
    this.tickWake = null;
    this.wake = null;
    this.maple = null;
    this.meadow = null;
    this.sky = null;
    this.shafts = null;
    this.fall = null;
    this.mist = null;
    this.sun = null;
    this.fill = null;
    this.context = null;
  }
}

export function createWindMapleEffect(): SceneModule {
  return new WindMapleEffect();
}
