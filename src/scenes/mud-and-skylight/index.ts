import * as THREE from 'three';
import type {
  SceneContext,
  SceneModule,
  SceneParamValue,
  SceneTimelineSpec,
  TimelineSnapshot,
} from '../../types/scene';
import {
  createBeamDust,
  createInkSky,
  createInkWater,
  createTyndallShafts,
  createWaterMist,
  type BeamDustLayer,
  type InkSkyLayer,
  type InkWaterLayer,
  type InkWaterRippleEvent,
  type TyndallShaftsLayer,
  type WaterMistLayer,
} from '../../effects';
import {
  LOTUS_HEAD_LIFT,
  createLotusDewSystem,
  createLotusSubject,
  createWitheredGardenSubject,
  type LotusDewEventSpec,
  type LotusDewSystem,
  type LotusSubject,
  type WitheredGardenSubject,
} from '../../subjects/flora/lotus';
import {
  DEFAULT_SKYLIGHT_CONFIG,
  SKYLIGHT_BEAM,
  SKYLIGHT_CAMERA_PRESETS,
  SKYLIGHT_PALETTES,
  SKYLIGHT_TIMELINE,
  type SkylightPalette,
  type SkylightRuntimeConfig,
} from './config';
import { SKYLIGHT_CAMERA_MOVE } from './cameraMove';
import {
  beamEnergy,
  beamSweep,
  causticGrow,
  coreEnergy,
  dustDensity,
  dustWind,
  mistEnergy,
  mudPulse,
  mudWake,
  petalOpen,
  reflectionGain,
  silhouetteVisibility,
  slitEnergy,
  vaporRing,
  vignetteFor,
} from './choreography';

/**
 * 《淤泥与天光》时间轴：30 秒无缝闭环，八幕对应创作母本
 * `docs/creative/mud-and-skylight.md` 的故事结构（故事从泥里开始，高潮是「泥明」）：
 *
 * | 幕 | 进度 | 时间 | 幕名 | 画面 |
 * | :--- | :--- | :--- | :--- | :--- |
 * | 1 | 0.000–0.1333 | 0–4s | 泥中·未明 | 贴水低机位，近乎墨黑；先看见水下藕节的琥珀底暖，再隐约见莲的半开剪影 |
 * | 2 | 0.1333–0.2667 | 4–8s | 天光·落缝 | 云隙裂隙渐显，丁达尔薄纱斜切，剪影浮现，泥面焦散由散点聚成细丝 |
 * | 3 | 0.2667–0.4000 | 8–12s | 莲开·承光 | 光束扫过花轴，外层花瓣外张，右瓣尖露珠 A 凝出并映出冷青亮核 |
 * | 4 | 0.4000–0.5333 | 12–16s | 露成·初坠 | 主涟漪出生，露 A 坠落与主涟漪干涉，莲心第一轮呼吸峰值，波前扫过泥面 |
 * | 5 | 0.5333–0.6667 | 16–20s | 泥应·悬停 | 花瓣悬停，左瓣凝出露珠 B；泥醒：琥珀沿藕节与根扩散，泥雾被搅起 |
 * | 6 | 0.6667–0.8000 | 20–24s | 露落·泥明 | 侧逆低机位，露 B 坠落，白气环成形；泥醒达峰（F1405）——水底第一次比水面更亮 |
 * | 7 | 0.8000–0.9000 | 24–27s | 光收·花合 | 镜头回退，天光与暖芯收暗，花瓣回合，涟漪与泥醒衰减 |
 * | 8 | 0.9000–1.0000 | 27–30s | 归泥·待明 | 机位回到起幅，一切归零至初始底噪，只余泥的底暖 |
 */
const SKYLIGHT_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: SKYLIGHT_TIMELINE.duration,
  phases: [
    { id: 'ink-still', label: '泥中·未明', start: 0.0, end: 0.1333 },
    { id: 'slit-dawn', label: '天光·落缝', start: 0.1333, end: 0.2667 },
    { id: 'first-open', label: '莲开·承光', start: 0.2667, end: 0.4 },
    { id: 'dew-interference', label: '露成·初坠', start: 0.4, end: 0.5333 },
    { id: 'bloom-hover', label: '泥应·悬停', start: 0.5333, end: 0.6667 },
    { id: 'mist-push', label: '露落·泥明', start: 0.6667, end: 0.8 },
    { id: 'ebb', label: '光收·花合', start: 0.8, end: 0.9 },
    { id: 'return', label: '归泥·待明', start: 0.9, end: 1.0 },
  ],
};

/**
 * 《淤泥与天光》场景。
 *
 * 一件**物理主体**轨道的水墨夜景，讲「泥与天光之间的一次交换」：
 * - 物体：莲花主体（三层花瓣 + 莲蓬/雄蕊 + 暖芯点光）、两滴主露珠、4 层远景残荷枯苇剪影；
 * - 效果：墨色水面（含透过水面看见的淤泥床 / 藕节 / 根须）、沉雾天幕、丁达尔薄纱光束、
 *   贴水低雾、光束尘埃；
 * - 场景自身：八幕 30s 时间轴、叙事包络（含泥的底暖与泥醒）、8 分镜运镜、3 机位预设、
 *   6 个参数、4 套配色。
 *
 * 场景只做编排：不构造几何、不写着色器；所有光的方向都来自 `SKYLIGHT_BEAM` 一处。
 */
export class MudAndSkylightEffect implements SceneModule {
  public readonly id = 'mud-and-skylight';

  private context: SceneContext | null = null;
  private config: SkylightRuntimeConfig = { ...DEFAULT_SKYLIGHT_CONFIG };
  private activePalette: SkylightPalette = SKYLIGHT_PALETTES[0];

  private subject: LotusSubject | null = null;
  private dew: LotusDewSystem | null = null;
  private dewEvents: LotusDewEventSpec[] = [];
  private withered: WitheredGardenSubject | null = null;

  private water: InkWaterLayer | null = null;
  private sky: InkSkyLayer | null = null;
  private mist: WaterMistLayer | null = null;
  private shafts: TyndallShaftsLayer | null = null;
  private dust: BeamDustLayer | null = null;

  private readonly dewTip = new THREE.Vector3();
  private lastProgress = 0;

  public init(context: SceneContext): void {
    this.context = context;

    // 墨色天光布光：冷青主光从左后上方来，与丁达尔光束共用一条轴线
    context.setLightingMood('ink-dawn');

    // ---- 物体：莲花主体（先建主体，再按真实瓣尖位置求露珠落点） ----
    const subject = createLotusSubject({
      palette: this.activePalette,
      bloomOpen: this.config.bloomOpen,
      narrativeOpen: 0,
      isSoftwareGl: context.isSoftwareGl,
      envMap: context.envMap,
    });
    this.subject = subject;
    context.scene.add(subject.root);
    context.disposables.trackObject(subject.root);
    context.disposables.defer(() => subject.dispose());

    // ---- 两滴露珠：落点按脱离瞬间的瓣尖位置投影到水面 ----
    const rightImpact: [number, number] = [0, 0];
    const leftImpact: [number, number] = [0, 0];
    subject.setPose(this.config.bloomOpen, petalOpen(SKYLIGHT_TIMELINE.dew.right.detachAt));
    subject.getDewImpactXZ('right', rightImpact);
    subject.setPose(this.config.bloomOpen, petalOpen(SKYLIGHT_TIMELINE.dew.left.detachAt));
    subject.getDewImpactXZ('left', leftImpact);
    subject.setPose(this.config.bloomOpen, 0);

    const dewEvents: LotusDewEventSpec[] = [
      {
        id: 'right',
        ...SKYLIGHT_TIMELINE.dew.right,
        impactXZ: rightImpact,
      },
      {
        id: 'left',
        ...SKYLIGHT_TIMELINE.dew.left,
        impactXZ: leftImpact,
      },
    ];
    this.dewEvents = dewEvents;

    const dew = createLotusDewSystem({
      events: dewEvents,
      isSoftwareGl: context.isSoftwareGl,
      envMap: context.envMap,
    });
    this.dew = dew;
    context.scene.add(dew.group);
    context.disposables.trackObject(dew.group);
    context.disposables.defer(() => dew.dispose());

    // ---- 涟漪事件表：主涟漪（花脚）+ 两次露珠偏心微澜 + 回合时的轻推 ----
    const ripples: InkWaterRippleEvent[] = [
      { x: 0, z: 0, birth: SKYLIGHT_TIMELINE.ripples.main, amplitude: 0.8 },
      { x: rightImpact[0], z: rightImpact[1], birth: SKYLIGHT_TIMELINE.ripples.dewA, amplitude: 0.95 },
      { x: leftImpact[0], z: leftImpact[1], birth: SKYLIGHT_TIMELINE.ripples.dewB, amplitude: 1.0 },
      { x: 0, z: 0, birth: SKYLIGHT_TIMELINE.ripples.closing, amplitude: 0.35 },
    ];

    // ---- 效果：沉雾天幕（云隙落在这条光束轴线的延长线上，与丁达尔同源） ----
    const slitAlong = 26;
    const slitCenter: [number, number] = [
      SKYLIGHT_BEAM.target[0] + SKYLIGHT_BEAM.towardSource[0] * slitAlong,
      SKYLIGHT_BEAM.target[1] + SKYLIGHT_BEAM.towardSource[1] * slitAlong,
    ];
    const slitAngle = Math.atan2(-SKYLIGHT_BEAM.towardSource[0], SKYLIGHT_BEAM.towardSource[1]);
    const sky = createInkSky({
      topColor: this.activePalette.skyTop,
      horizonColor: this.activePalette.skyHorizon,
      slitColor: this.activePalette.beam,
      slitCenter,
      slitAngle,
    });
    this.sky = sky;
    context.scene.add(sky.object);
    context.disposables.trackObject(sky.object);
    context.disposables.defer(() => sky.dispose());

    // ---- 效果：墨色水面 ----
    const water = createInkWater({
      waterY: 0,
      deepColor: this.activePalette.waterDeep,
      shallowColor: this.activePalette.waterShallow,
      skyColor: this.activePalette.waterSky,
      causticColor: this.activePalette.caustic,
      beamColor: this.activePalette.beam,
      coreColor: this.activePalette.coreWater,
      lightDirection: [...SKYLIGHT_BEAM.towardSource],
      foot: { x: 0, z: 0, radius: 0.06 },
      lightPool: { x: 0.0, z: 0.3, halfWidth: 1.5 },
      ripples,
      duration: SKYLIGHT_TIMELINE.duration,
      // 水下淤泥世界：泥与藕的颜色随配色走；琥珀暖光与莲心同色
      mud: {
        mudDeepColor: this.activePalette.mudDeep,
        siltColor: this.activePalette.mudSilt,
        rhizomeColor: this.activePalette.rhizome,
        rootColor: this.activePalette.root,
        amberColor: this.activePalette.coreWater,
        stalkColor: this.activePalette.pod,
      },
    });
    this.water = water;
    context.scene.add(water.object);
    context.disposables.trackObject(water.object);
    context.disposables.defer(() => water.dispose());

    // ---- 效果：贴水低雾（与水面共用涟漪事件） ----
    const mist = createWaterMist({
      color: this.activePalette.mist,
      ringColor: this.activePalette.ring,
      ripples,
      duration: SKYLIGHT_TIMELINE.duration,
      density: 0.8,
    });
    this.mist = mist;
    context.scene.add(mist.object);
    context.disposables.trackObject(mist.object);
    context.disposables.defer(() => mist.dispose());

    // ---- 效果：丁达尔薄纱光束（挂在主体后方，几缕明暗相间的光带，不盖住莲花） ----
    const shafts = createTyndallShafts({
      color: this.activePalette.beam,
      coreColor: this.activePalette.beamCore,
      origin: [...SKYLIGHT_BEAM.target],
      towardSource: [...SKYLIGHT_BEAM.towardSource],
      width: 2.9,
      length: 16,
      ribbons: 4,
      opacity: 0.36,
      cap: 0.3,
      z: -1.6,
    });
    this.shafts = shafts;
    context.scene.add(shafts.object);
    context.disposables.trackObject(shafts.object);
    context.disposables.defer(() => shafts.dispose());

    // ---- 效果：光束尘埃 ----
    const dust = createBeamDust({
      color: this.activePalette.dust,
      beamOrigin: [...SKYLIGHT_BEAM.target],
      towardSource: [...SKYLIGHT_BEAM.towardSource],
      beamWidth: SKYLIGHT_BEAM.halfWidth,
    });
    this.dust = dust;
    context.scene.add(dust.object);
    context.disposables.trackObject(dust.object);
    context.disposables.defer(() => dust.dispose());

    // ---- 物体：远景残荷与枯苇剪影（4 层景深） ----
    const withered = createWitheredGardenSubject({
      ink: this.activePalette.silhouetteInk,
      mist: this.activePalette.silhouetteMist,
    });
    this.withered = withered;
    context.scene.add(withered.group);
    context.disposables.trackObject(withered.group);
    context.disposables.defer(() => withered.dispose());

    // ---- 主体灯光状态初值（方向来自唯一事实来源 SKYLIGHT_BEAM） ----
    subject.lights.beamDir.value.set(...SKYLIGHT_BEAM.towardSource).normalize();
    subject.lights.beamColor.value.set(this.activePalette.beam);
    subject.lights.coreColor.value.set(this.activePalette.core);
    subject.lights.corePos.value.set(0, 0.34 + LOTUS_HEAD_LIFT, 0);
    subject.lights.beamWidth.value = SKYLIGHT_BEAM.halfWidth;
    subject.lights.ambientColor.value.set('#2b4a5a');

    // ---- 后处理：高阈值柔光只抓最亮边缘与露珠；径向色差 + 抖动防色带 ----
    context.setBloom({
      enabled: true,
      strength: this.config.bloomStrength,
      radius: 0.55,
      threshold: 0.82,
    });
    context.setExposure(1.0);
    context.setGrade({
      vignette: 0.44,
      grain: 0.032,
      contrast: 0.2,
      lift: 0.05,
      saturation: 1.0,
      shadowTint: '#4d6478',
      highlightTint: '#e9f2ee',
      chromatic: 0.0012,
      dither: 1.0,
    });
    context.setBackground(this.activePalette.skyTop);
    context.setFog(this.activePalette.skyHorizon, 0.018);

    this.lastProgress = 0;
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return SKYLIGHT_TIMELINE_SPEC;
  }

  public getCameraMove() {
    return SKYLIGHT_CAMERA_MOVE;
  }

  public getCameraPresets() {
    return SKYLIGHT_CAMERA_PRESETS;
  }

  public update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    const subject = this.subject;
    if (!context || !subject) return;

    const duration = timeline ? timeline.duration : SKYLIGHT_TIMELINE_SPEC.duration;
    const progress = timeline ? timeline.progress : (elapsed % duration) / duration;
    const playing = timeline ? timeline.isPlaying : true;

    // ---- 叙事包络 ----
    const beamEnv = beamEnergy(progress);
    const coreEnv = coreEnergy(progress);
    const beam = beamEnv * this.config.beamIntensity;
    const core = coreEnv * this.config.coreGlow;
    const open = petalOpen(progress);
    const sweep = beamSweep(progress);

    // ---- 莲花主体 ----
    subject.setPose(this.config.bloomOpen, open);
    subject.setCoreLightEnergy(core);
    const lights = subject.lights;
    lights.beamEnergy.value = beam;
    lights.beamSweep.value = sweep;
    lights.coreEnergy.value = core;
    subject.update(elapsed, progress, context.reducedMotion);

    // ---- 两滴露珠（进度解析驱动） ----
    this.dew?.update(progress, (id) => subject.getDewTipWorld(id, this.dewTip));

    // 露珠落水瞬间向声音层报一声「嘀嗒」：只在连续正向播放跨过落水进度时触发
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      for (const ev of this.dewEvents) {
        if (this.lastProgress < ev.impactAt && progress >= ev.impactAt) {
          context.emitCue('dew', 0.9);
        }
      }
    }
    this.lastProgress = progress;

    // ---- 天幕 ----
    this.sky?.setSlitEnergy(slitEnergy(progress) * this.config.beamIntensity);
    this.sky?.update({ elapsed, progress, energy: 1 });

    // ---- 墨色水面 ----
    this.water?.setBeamEnergy(beam);
    this.water?.setCoreEnergy(core);
    this.water?.setRippleGain(this.config.rippleStrength);
    this.water?.setCausticGrow(causticGrow(progress));
    this.water?.setReflectionGain(reflectionGain(progress) * this.config.beamIntensity);
    // 水下淤泥世界：泥的底暖常驻呼吸，泥醒在露 B 落水后（0.78）达峰
    this.water?.setMudPulse(mudPulse(progress));
    this.water?.setMudWake(mudWake(progress));
    this.water?.update({ elapsed, progress });

    // ---- 贴水低雾 ----
    this.mist?.setBeamEnergy(beam);
    this.mist?.setVaporRing(vaporRing(progress));
    this.mist?.setDensity(mistEnergy(progress) * this.config.mistDensity);
    this.mist?.update({ elapsed, progress, energy: 1 });

    // ---- 丁达尔薄纱光束 ----
    this.shafts?.setEnergy(beam);
    this.shafts?.setSweep(sweep * 0.7);
    this.shafts?.update({ elapsed, progress });

    // ---- 光束尘埃 ----
    this.dust?.setBeamEnergy(beam);
    this.dust?.setWind(dustWind(progress));
    this.dust?.setDensity(dustDensity(progress));
    this.dust?.setSweep(sweep);
    this.dust?.update({ elapsed, progress });

    // ---- 远景剪影 ----
    this.withered?.setVisibility(silhouetteVisibility(progress));
    this.withered?.update(progress, context.reducedMotion);

    // ---- 呼吸暗角：光越强暗角略微收拢 ----
    context.setGrade({ vignette: vignetteFor(coreEnv, beamEnv) });
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;

    switch (key) {
      case 'bloomOpen':
        this.config.bloomOpen = value;
        this.subject?.setPose(value, 0);
        break;
      case 'beamIntensity':
        this.config.beamIntensity = value;
        break;
      case 'coreGlow':
        this.config.coreGlow = value;
        break;
      case 'mistDensity':
        this.config.mistDensity = value;
        break;
      case 'rippleStrength':
        this.config.rippleStrength = value;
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
    const found = SKYLIGHT_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.subject?.applyPalette(found);
    if (this.subject) {
      this.subject.lights.beamColor.value.set(found.beam);
      this.subject.lights.coreColor.value.set(found.core);
    }
    this.water?.setPalette({
      deepColor: found.waterDeep,
      shallowColor: found.waterShallow,
      skyColor: found.waterSky,
      causticColor: found.caustic,
      beamColor: found.beam,
      coreColor: found.coreWater,
      mudDeepColor: found.mudDeep,
      siltColor: found.mudSilt,
      rhizomeColor: found.rhizome,
      rootColor: found.root,
      amberColor: found.coreWater,
      stalkColor: found.pod,
    });
    this.sky?.setPalette({
      topColor: found.skyTop,
      horizonColor: found.skyHorizon,
      slitColor: found.beam,
    });
    this.shafts?.setPalette({ color: found.beam, coreColor: found.beamCore });
    this.dust?.setColor(found.dust);
    this.mist?.setPalette({ color: found.mist, ringColor: found.ring });
    this.withered?.setColors(found.silhouetteInk, found.silhouetteMist);

    this.context?.setBackground(found.skyTop);
    this.context?.setFog(found.skyHorizon, 0.018);
  }

  public dispose(): void {
    this.subject = null;
    this.dew = null;
    this.withered = null;
    this.water = null;
    this.sky = null;
    this.mist = null;
    this.shafts = null;
    this.dust = null;
    this.dewEvents = [];
    this.context = null;
  }
}

export function createMudAndSkylightEffect(): SceneModule {
  return new MudAndSkylightEffect();
}
