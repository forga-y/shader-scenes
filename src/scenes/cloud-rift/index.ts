import * as THREE from 'three';
import {
  createCoastMist,
  createCoastSea,
  createRiftBeam,
  createStormSky,
  createWakeField,
  type CoastMistLayer,
  type CoastSeaLayer,
  type RiftBeamLayer,
  type StormSkyLayer,
  type WakeField,
} from '../../effects';
import { createCoastMeadowSubject, type CoastMeadowSubject } from '../../subjects';
import type {
  CameraMove,
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  SubjectFrame,
  TimelineSnapshot,
} from '../../types/scene';
import { createCloudRiftCameraMove } from './cameraMove';
import { evaluateCloudRift, RIFT_DIRECTION } from './choreography';
import { CLOUD_RIFT_LOOKS, transformPalette, type CloudRiftLook } from './look';
import {
  CLOUD_RIFT_CAMERA_PRESETS,
  CLOUD_RIFT_ORBIT,
  CLOUD_RIFT_PALETTES,
  CLOUD_RIFT_SUBJECT_FRAME,
  DEFAULT_CLOUD_RIFT_CONFIG,
  type CloudRiftPaletteSpec,
  type CloudRiftRuntimeConfig,
} from './config';

const DURATION = 30;
const WAVE_AT = 0.2333;
const RIFT_AT = 0.3333;
const SEA_AT = 0.6;

const TIMELINE: SceneTimelineSpec = {
  duration: DURATION,
  phases: [
    { id: 'before-silence', label: '寂静之前', start: 0, end: 0.1333 },
    { id: 'wind-letter', label: '风的来信', start: 0.1333, end: 0.2333 },
    { id: 'low-sky', label: '天幕低垂', start: 0.2333, end: 0.3333 },
    { id: 'rift-opens', label: '云隙初现', start: 0.3333, end: 0.4667 },
    { id: 'light-over-land', label: '光经过大地', start: 0.4667, end: 0.6 },
    { id: 'sea-answers', label: '海的回应', start: 0.6, end: 0.7333 },
    { id: 'light-leaves', label: '光的离去', start: 0.7333, end: 0.8667 },
    { id: 'wind-remembers', label: '风仍记得', start: 0.8667, end: 1 },
  ],
};

/**
 * 《云隙 · WHERE THE SKY BREATHES》场景编排。
 *
 * 物理主体（海岸草甸 / 沙丘 / 浅海）与场层（风暴天幕 / 云隙体积光 / 远海 /
 * 低空雾）由本类组合；所有通道按归一化进度解析求值，暂停、回帧与循环落在
 * 同一帧；指针只在草面留下真实时钟驱动的轻拂尾迹，不改全局风相位。
 */
export class CloudRiftEffect implements SceneModule {
  public readonly id = 'cloud-rift';

  private context: SceneContext | null = null;
  private config: CloudRiftRuntimeConfig = { ...DEFAULT_CLOUD_RIFT_CONFIG };
  /** 基础配色（母本色槽）与按 look 变换后的实际色板 */
  private palette: CloudRiftPaletteSpec = CLOUD_RIFT_PALETTES[0];
  private activePalette: CloudRiftPaletteSpec = CLOUD_RIFT_PALETTES[0];
  private look: CloudRiftLook = CLOUD_RIFT_LOOKS.cinematic;
  private cameraMove: CameraMove = createCloudRiftCameraMove(4 / 3);
  private lastProgress = 0;
  private pointerBoostAt = -1e9;
  private wake: WakeField | null = null;
  private tickWake: ((now: number) => void) | null = null;

  private meadow: CoastMeadowSubject | null = null;
  private sky: StormSkyLayer | null = null;
  private sea: CoastSeaLayer | null = null;
  private beam: RiftBeamLayer | null = null;
  private mist: CoastMistLayer | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private fill: THREE.DirectionalLight | null = null;
  /** 天边余辉：从云隙方位掠射到岛上的常驻暖补光，让海面光廊真正接到草甸 */
  private afterglowFill: THREE.DirectionalLight | null = null;
  private spot: THREE.SpotLight | null = null;
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpSize = new THREE.Vector2();

  public async init(context: SceneContext): Promise<void> {
    this.context = context;
    this.look = CLOUD_RIFT_LOOKS[this.config.look ? 'cinematic' : 'natural'];
    const palette = transformPalette(this.palette, this.look);
    this.activePalette = palette;
    const lowPower = context.isSoftwareGl;
    this.cameraMove = createCloudRiftCameraMove(context.camera.aspect);

    context.setLightingMood('abyssal-minimal');

    // ---- 主体：海岸草甸（地形 + 约 11 万片草叶；软件 GL 按 0.4 细节降采样） ----
    const meadow = createCoastMeadowSubject({
      palette: palette.meadow,
      detail: lowPower ? 0.4 : 1,
      envMap: context.envMap,
    });
    this.meadow = meadow;
    context.scene.add(meadow.object);
    context.disposables.trackObject(meadow.object);
    context.disposables.defer(() => meadow.dispose());

    // ---- 场层：风暴天幕、远海、云隙体积光、低空海雾 ----
    // 天幕球半径 290：手动拉远最远 ~84m（竖屏 ~92m）时远侧仍在 far=400 内，不会被裁出灰盘
    const sky = createStormSky({ ...palette.sky, radius: 290, riftDirection: RIFT_DIRECTION });
    this.sky = sky;
    context.scene.add(sky.object);
    context.disposables.trackObject(sky.object);
    context.disposables.defer(() => sky.dispose());

    const sea = createCoastSea({ ...palette.sea, wetSand: palette.meadow.wetSand });
    sea.object.position.y = meadow.seaLevel;
    this.sea = sea;
    context.scene.add(sea.object);
    context.disposables.trackObject(sea.object);
    context.disposables.defer(() => sea.dispose());

    const beam = createRiftBeam({
      color: palette.beam,
      ribbons: lowPower ? 3 : 5,
      opacity: lowPower ? 0.2 : 0.17,
    });
    this.beam = beam;
    context.scene.add(beam.object);
    context.disposables.trackObject(beam.object);
    context.disposables.defer(() => beam.dispose());

    const mist = createCoastMist({
      color: palette.mist,
      lightColor: palette.beam,
      density: 0.26,
      y: meadow.seaLevel + 0.45,
    });
    this.mist = mist;
    context.scene.add(mist.object);
    context.disposables.trackObject(mist.object);
    context.disposables.defer(() => mist.dispose());

    // ---- 灯光：冷天光 + 弱方向补光 + 云隙暖色聚光（随光束落点扫过沙丘） ----
    const look = this.look;
    const hemi = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      (lowPower ? 0.8 : 0.9) * look.hemiScale,
    );
    hemi.name = 'coast-overcast-sky';
    this.hemi = hemi;
    context.scene.add(hemi);
    context.disposables.trackObject(hemi);

    const fill = new THREE.DirectionalLight(palette.fill, (lowPower ? 0.3 : 0.35) * look.fillScale);
    fill.name = 'coast-cold-fill';
    fill.position.set(-9, 16, 8);
    this.fill = fill;
    context.scene.add(fill);
    context.disposables.trackObject(fill);

    // 常驻暖补光：从云隙所在的远海方位低角度掠射到岛心，把海面光廊接到草甸上。
    // 主光退场后它仍按 afterglow 保留低强度，是「光离去后空气还亮着」的载体。
    const afterglowFill = new THREE.DirectionalLight(palette.meadow.sun, 0);
    afterglowFill.name = 'coast-afterglow-fill';
    afterglowFill.position.copy(RIFT_DIRECTION).multiplyScalar(120);
    afterglowFill.target.position.set(0, 0.5, 4.5);
    this.afterglowFill = afterglowFill;
    context.scene.add(afterglowFill);
    context.scene.add(afterglowFill.target);
    context.disposables.trackObject(afterglowFill);

    const spot = new THREE.SpotLight(palette.meadow.sun, 0, 0, 0.115, 1.0, 0);
    spot.name = 'rift-warm-spot';
    spot.position.set(12.6, 51.7, -189.7);
    spot.target.position.set(0, 0, -20);
    this.spot = spot;
    context.scene.add(spot);
    context.scene.add(spot.target);
    context.disposables.trackObject(spot);

    // ---- 指针：草面阻尼尾迹（真实时钟驱动，不改全局风相位） ----
    const wake = createWakeField({ pivot: [0, 6], shore: 9 });
    this.wake = wake;
    context.disposables.defer(() => wake.dispose());

    const dom = context.renderer.domElement;
    const ray = new THREE.Vector3();
    type StrokeHit = { x: number; z: number; distance: number; u: number; v: number };
    let lastHoverAt = 0;
    let lastHit: StrokeHit | null = null;
    let lastWakeAt = performance.now();

    const groundAt = (u: number, v: number): { x: number; z: number; distance: number } | null => {
      ray.set(2 * u - 1, 1 - 2 * v, 0.5).unproject(context.camera).sub(context.camera.position).normalize();
      const origin = context.camera.position;
      let t0 = 0;
      for (let t = 0.5; t < 46; t += Math.max(0.2, t * 0.012)) {
        const below = (s: number): boolean =>
          origin.y + ray.y * s < Math.max(meadow.seaLevel, meadow.heightAt(origin.x + ray.x * s, origin.z + ray.z * s)) + 0.22;
        if (below(t)) {
          let t1 = t;
          for (let k = 0; k < 8; k += 1) {
            const mid = (t0 + t1) / 2;
            if (below(mid)) t1 = mid;
            else t0 = mid;
          }
          const hx = origin.x + ray.x * t1;
          const hz = origin.z + ray.z * t1;
          if (hz < -23) return null;
          return { x: hx, z: hz, distance: Math.hypot(ray.x * t1, ray.z * t1) };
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
      lastHit = hit ? { ...hit, u, v } : null;
      lastHoverAt = now;
      this.pointerBoostAt = now;
    };
    const handleLeave = (): void => {
      lastHit = null;
    };
    dom.addEventListener('pointermove', handlePointer, { passive: true });
    dom.addEventListener('pointerleave', handleLeave);
    context.disposables.defer(() => {
      dom.removeEventListener('pointermove', handlePointer);
      dom.removeEventListener('pointerleave', handleLeave);
    });
    this.tickWake = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastWakeAt) / 1000));
      lastWakeAt = now;
      wake.update(dt);
    };

    context.setBloom({
      enabled: true,
      strength: this.config.bloom * look.bloom.strengthScale,
      radius: look.bloom.radius,
      threshold: look.bloom.threshold,
    });
    context.setExposure(look.exposure);
    context.setGrade({
      vignette: look.grade.vignette,
      grain: look.grade.grain,
      contrast: look.grade.contrast,
      lift: look.grade.lift,
      saturation: look.grade.saturation,
      shadowTint: look.grade.shadowTint,
      highlightTint: look.grade.highlightTint,
      chromatic: look.grade.chromatic,
      dither: 1,
    });
    context.setBackground(palette.sky.horizon);
    context.setFog(palette.sky.haze, 0.0044 * look.fogScale);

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
    return CLOUD_RIFT_SUBJECT_FRAME;
  }

  public getCameraPresets() {
    return CLOUD_RIFT_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    if (!context || !this.meadow) return;

    const progress = timeline ? timeline.progress : (elapsed % DURATION) / DURATION;
    const playing = timeline ? timeline.isPlaying : true;
    const now = performance.now();
    const boost = Math.max(0, 1 - (now - this.pointerBoostAt) / 900);
    this.tickWake?.(now);

    const frame = evaluateCloudRift(progress, this.config.wind);
    const wind = frame.wind + 0.08 * boost;
    const lightEnergy = frame.light * this.config.light;
    const glintEnergy = frame.glint * this.config.light;
    // 常驻光廊：天幕地平线余辉 / 海面碎金 / 雾中散射共用同一条从远海到小岛的光路。
    // 0.35 底值保证「光离去」后仍有可读的暖光，1.0 峰值对齐主光高潮。
    const corridor = 0.35 + 0.65 * frame.afterglow;
    this.sky?.setAfterglow(corridor);
    this.sea?.setCorridor(corridor);
    this.mist?.setCorridor(corridor);
    if (this.afterglowFill) {
      this.afterglowFill.intensity = 0.42 * corridor * this.look.lightScale;
      this.afterglowFill.target.updateMatrixWorld();
    }
    const [tx, tz] = frame.lightTarget;
    const ty = Math.max(this.meadow.seaLevel, this.meadow.heightAt(tx, tz)) + 0.25;

    // 主体草甸：风前沿由远及近，云隙光池扫过草尖与露珠
    const wake = this.wake;
    context.renderer.getDrawingBufferSize(this.tmpSize);
    this.meadow.update({
      phase: frame.phase,
      wind,
      frontZ: frame.frontZ,
      lightTarget: frame.lightTarget,
      // 草甸光池比海面光池收得紧：前景草留在暗部，中景被光扫过才有明暗对比
      lightRadius: frame.lightRadius * 0.5,
      lightEnergy,
      afterglow: corridor * 0.55,
      reducedMotion: context.reducedMotion,
      // 亚像素叶宽 + alphaToCoverage：软件 GL 无 MSAA，关闭以免细草被单纯加粗
      viewportHeight: context.isSoftwareGl ? 0 : this.tmpSize.y,
      wake:
        wake && wake.active
          ? { texture: wake.texture, origin: wake.origin, span: wake.span }
          : undefined,
    });

    // 灯光：云隙暖光聚光跟随落点，照亮沙丘与近岸
    if (this.spot) {
      this.spot.position.copy(frame.lightOrigin);
      this.spot.target.position.set(tx, ty, tz);
      this.spot.target.updateMatrixWorld();
      this.spot.intensity = (context.isSoftwareGl ? 2.0 : 2.4) * this.look.lightScale * lightEnergy;
    }

    // 天幕：云隙张开 + 云后暖光
    this.sky?.setRift(
      frame.rift,
      frame.warm * (0.42 + 0.58 * frame.rift) * Math.min(1.15, this.config.light),
    );
    this.sky?.update({ elapsed, progress, energy: 1, camera: context.camera });

    // 远海：波浪随风增强，浪尖高光跟随光池
    this.sea?.setLight(frame.lightTarget, glintEnergy, frame.lightRadius * 1.2);
    this.sea?.setLightDirection(this.tmpDir.copy(frame.lightOrigin).normalize());
    this.sea?.setWave(this.config.wave * (0.62 + 0.5 * Math.min(1.3, frame.wind)));
    this.sea?.update({ elapsed, progress, energy: 1, camera: context.camera });

    // 体积光：能量随光包络，宽度随云隙收窄
    this.beam?.setOrigin(frame.lightOrigin);
    this.beam?.setTarget(this.tmpTarget.set(tx, ty, tz));
    this.beam?.setEnergy(lightEnergy * (0.55 + 0.45 * frame.rift) * this.look.beamScale);
    this.beam?.setNarrow(frame.beamNarrow);
    this.beam?.update({ elapsed, progress, energy: 1, camera: context.camera });

    // 低空雾：受风偏移，光束穿过时被照亮
    this.mist?.setWindShift(frame.windShift[0], frame.windShift[1]);
    this.mist?.setLight(frame.lightTarget, lightEnergy, frame.lightRadius);
    this.mist?.update({
      elapsed,
      progress,
      energy: frame.mist * this.config.mist * 1.2 * this.look.mistScale,
      camera: context.camera,
    });

    context.setFog(
      this.activePalette.sky.haze,
      (0.0042 + frame.mist * this.config.mist * 0.0016) * this.look.fogScale * this.overviewFogScale(),
    );
    context.setGrade({ vignette: this.look.grade.vignette + 0.05 * (1 - frame.light) });

    // 画面事件：只在连续正向播放跨锚点时触发一次
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      if (this.lastProgress < WAVE_AT && progress >= WAVE_AT) {
        context.emitCue('petal', 0.6);
      }
      if (this.lastProgress < RIFT_AT && progress >= RIFT_AT) {
        context.emitCue('chime', 0.55);
      }
      if (this.lastProgress < SEA_AT && progress >= SEA_AT) {
        context.emitCue('dew', 0.65);
      }
    }
    this.lastProgress = progress;
  }

  /**
   * 俯瞰减雾：机位离孤岛中心越远，大气雾越薄。
   * 雾密度是按 1.3m 视高的海面视角调的（60m 外 34% 雾），拉远俯瞰时会把整座岛洗成灰白；
   * 24m 内（所有导演机位与预设）为 1×，62m 外降到 0.34×。
   */
  private overviewFogScale(): number {
    const camera = this.context?.camera;
    if (!camera) return 1;
    const [ox, , oz] = CLOUD_RIFT_ORBIT.target;
    const distance = Math.hypot(camera.position.x - ox, camera.position.z - oz);
    return THREE.MathUtils.lerp(1, 0.34, THREE.MathUtils.smoothstep(distance, 24, 62));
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
      case 'light':
        this.config.light = value;
        break;
      case 'mist':
        this.config.mist = value;
        break;
      case 'wave':
        this.config.wave = value;
        break;
      case 'bloom':
        this.config.bloom = value;
        this.context?.setBloom({ strength: value * this.look.bloom.strengthScale });
        break;
      default:
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = CLOUD_RIFT_PALETTES.find((item) => item.id === paletteId);
    if (!found) return;
    this.palette = found;
    this.applyLook();
  }

  /** 把当前配色按 look 变换后写进所有图层、灯光与后处理；时间轴 / 运镜 / 风不受影响 */
  private applyLook(): void {
    this.look = CLOUD_RIFT_LOOKS[this.config.look ? 'cinematic' : 'natural'];
    const look = this.look;
    const found = transformPalette(this.palette, look);
    this.activePalette = found;
    this.meadow?.applyPalette(found.meadow);
    this.sky?.setPalette(found.sky);
    this.sea?.setPalette({ ...found.sea, wetSand: found.meadow.wetSand });
    this.beam?.setColor(found.beam);
    this.mist?.setPalette(found.mist, found.beam);
    if (this.hemi) {
      this.hemi.color.set(found.hemiSky);
      this.hemi.groundColor.set(found.hemiGround);
      this.hemi.intensity = (this.context?.isSoftwareGl ? 0.8 : 0.9) * look.hemiScale;
    }
    if (this.fill) {
      this.fill.color.set(found.fill);
      this.fill.intensity = (this.context?.isSoftwareGl ? 0.3 : 0.35) * look.fillScale;
    }
    if (this.afterglowFill) this.afterglowFill.color.set(found.meadow.sun);
    if (this.spot) this.spot.color.set(found.meadow.sun);
    this.context?.setBackground(found.sky.horizon);
    this.context?.setFog(found.sky.haze, 0.0044 * look.fogScale);
    this.context?.setExposure(look.exposure);
    this.context?.setBloom({
      strength: this.config.bloom * look.bloom.strengthScale,
      radius: look.bloom.radius,
      threshold: look.bloom.threshold,
    });
    this.context?.setGrade({
      vignette: look.grade.vignette,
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

  public dispose(): void {
    this.tickWake = null;
    this.wake = null;
    this.meadow = null;
    this.sky = null;
    this.sea = null;
    this.beam = null;
    this.mist = null;
    this.hemi = null;
    this.fill = null;
    this.afterglowFill = null;
    this.spot = null;
    this.context = null;
  }
}

export function createCloudRiftEffect(): SceneModule {
  return new CloudRiftEffect();
}
