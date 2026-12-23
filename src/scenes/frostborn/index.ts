import * as THREE from 'three';
import {
  createFrostDust,
  createFrostMist,
  createFrostSky,
  type FrostDustLayer,
  type FrostMistLayer,
  type FrostSkyLayer,
} from '../../effects';
import {
  createFrostCrystalSubject,
  createFrostPaneSubject,
  type FrostCrystalSubject,
  type FrostPaneSubject,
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
import { smoothstep } from '../../utils/math';
import { createFrostbornCameraMove } from './cameraMove';
import { CUE_ANCHORS, evaluateFrostborn, FROSTBORN_DURATION } from './choreography';
import { buildCrystalSpecs, HERO_CENTER, PANE_FRONT_Z, PANE_GROWTH_SEEDS } from './specs';
import {
  DEFAULT_FROSTBORN_CONFIG,
  FROSTBORN_CAMERA_PRESETS,
  FROSTBORN_PALETTES,
  FROSTBORN_PARAMS,
  FROSTBORN_SCENE_PALETTES,
  FROSTBORN_SUBJECT_FRAME,
  type FrostbornPaletteSpec,
  type FrostbornRuntimeConfig,
} from './config';

const TIMELINE: SceneTimelineSpec = {
  duration: FROSTBORN_DURATION,
  phases: [
    { id: 'silence', label: '静默', start: 0, end: 0.1333 },
    { id: 'birth', label: '诞生', start: 0.1333, end: 0.2667 },
    { id: 'dendrite', label: '枝晶生长', start: 0.2667, end: 0.45 },
    { id: 'spread', label: '蔓延', start: 0.45, end: 0.65 },
    { id: 'ice-realm', label: '冰境', start: 0.65, end: 0.8167 },
    { id: 'dawn', label: '破晓', start: 0.8167, end: 0.9333 },
    { id: 'stillness', label: '凝定', start: 0.9333, end: 1 },
  ],
};

const KEY_DIRECTION = new THREE.Vector3(-0.55, 0.48, -0.42).normalize();
// 破晓暖光来自画面右上方远处，掠过霜枝迎光棱缘，不走正中，避免整屏洗成暖黄
const WARM_DIRECTION = new THREE.Vector3(0.58, 0.2, -0.79).normalize();

const CUE_LIST: [number, SceneCueKind, number][] = [
  [CUE_ANCHORS.birth, 'chime', 0.6],
  [CUE_ANCHORS.heroFull, 'dew', 0.65],
  [CUE_ANCHORS.spread, 'chime', 0.55],
  [CUE_ANCHORS.group, 'dew', 0.6],
  [CUE_ANCHORS.forest, 'chime', 0.65],
  [CUE_ANCHORS.dawn, 'chime', 0.7],
  [CUE_ANCHORS.settle, 'dew', 0.55],
];

/**
 * 《霜脉 · FROSTBORN》场景编排（180s 七幕单次叙事，终帧定格）。
 *
 * 主体：冻面（带多核凝华场）+ 贴面枝晶群落（板 / 针 / 星状 / 蕨叶 / 雾凇多晶型）。
 * 场层：冷蓝灰天幕（含冷侧逆光晕与破晓淡金辉光）+ 多层逆光散射冷雾 + 悬浮霜尘。
 * 所有通道由进度 p 解析求值：生长、镜头、光、雾、后处理共用同一时间源，
 * 滚动回退与任意 seek 必得同一帧。
 */
export class FrostbornEffect implements SceneModule {
  public readonly id = 'frostborn';

  private context: SceneContext | null = null;
  private config: FrostbornRuntimeConfig = { ...DEFAULT_FROSTBORN_CONFIG };
  private palette: FrostbornPaletteSpec = FROSTBORN_PALETTES[0];
  private cameraMove: CameraMove = createFrostbornCameraMove();
  private crystals: FrostCrystalSubject | null = null;
  private pane: FrostPaneSubject | null = null;
  private sky: FrostSkyLayer | null = null;
  private mist: FrostMistLayer | null = null;
  private dust: FrostDustLayer | null = null;
  private lastProgress = 0;
  private readonly bufferSize = new THREE.Vector2();

  public init(context: SceneContext): void {
    this.context = context;
    const palette = this.palette;
    const lowPower = context.isSoftwareGl;

    context.setLightingMood('abyssal-minimal');

    // ---- 主体：冻面 ----
    const pane = createFrostPaneSubject({
      palette: palette.crystal,
      radius: 6.5,
      thickness: 0.5,
      position: [0, 0, PANE_FRONT_Z - 0.25],
      fogDensity: 0.007,
      keyDirection: KEY_DIRECTION.toArray() as [number, number, number],
      warmDirection: WARM_DIRECTION.toArray() as [number, number, number],
      focus: [HERO_CENTER[0], HERO_CENTER[1]],
      seeds: PANE_GROWTH_SEEDS,
    });
    this.pane = pane;
    context.scene.add(pane.object);
    context.disposables.trackObject(pane.object);
    context.disposables.defer(() => pane.dispose());

    // ---- 主体：冰晶群落（一次生成，进度揭示生长） ----
    const crystals = createFrostCrystalSubject({
      specs: buildCrystalSpecs(lowPower),
      palette: palette.crystal,
      fogDensity: 0.007,
      keyDirection: KEY_DIRECTION.toArray() as [number, number, number],
      warmDirection: WARM_DIRECTION.toArray() as [number, number, number],
      focusCenter: [HERO_CENTER[0], HERO_CENTER[1]],
      focusRadius: 4.2,
      renderOrder: 1,
    });
    this.crystals = crystals;
    context.scene.add(crystals.object);
    context.disposables.trackObject(crystals.object);
    context.disposables.defer(() => crystals.dispose());

    // ---- 场层：天幕与冷雾 ----
    const sky = createFrostSky({
      ...palette.sky,
      radius: 80,
      keyDirection: KEY_DIRECTION.toArray() as [number, number, number],
      warmDirection: WARM_DIRECTION.toArray() as [number, number, number],
    });
    this.sky = sky;
    context.scene.add(sky.object);
    context.disposables.trackObject(sky.object);
    context.disposables.defer(() => sky.dispose());

    const mist = createFrostMist({
      color: palette.mist,
      warm: palette.crystal.warm,
      glow: palette.sky.coldGlow,
      keyDirection: KEY_DIRECTION.toArray() as [number, number, number],
      layers: lowPower ? 6 : 12,
      density: 1,
      seed: 0x51f7,
    });
    this.mist = mist;
    context.scene.add(mist.object);
    context.disposables.trackObject(mist.object);
    context.disposables.defer(() => mist.dispose());

    const dust = createFrostDust({
      count: lowPower ? 240 : 620,
      bokeh: lowPower ? 3 : 7,
      color: palette.crystal.ice,
      silver: palette.crystal.silver,
      warm: palette.crystal.warm,
      seed: 0x2f0d,
    });
    this.dust = dust;
    context.scene.add(dust.object);
    context.disposables.trackObject(dust.object);
    context.disposables.defer(() => dust.dispose());

    context.setBackground(palette.sky.top);
    context.setFog(palette.mist, 0.004);

    this.lastProgress = 0;
    // 以进度 0 写一遍初始画面与后处理
    this.update(0, 0, undefined);
  }

  public getTimelineSpec(): SceneTimelineSpec {
    return TIMELINE;
  }

  public getCameraMove(): CameraMove {
    return this.cameraMove;
  }

  public getSubjectFrame(): SubjectFrame {
    return FROSTBORN_SUBJECT_FRAME;
  }

  public getCameraPresets(): CameraPreset[] {
    return FROSTBORN_CAMERA_PRESETS;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const context = this.context;
    if (!context) return;

    const progress = timeline
      ? timeline.progress
      : Math.min(1, Math.max(0, elapsed / FROSTBORN_DURATION));
    const frame = evaluateFrostborn(progress, this.config);
    const palette = this.palette;

    this.sky?.setDawn(frame.dawn);
    this.sky?.update({
      elapsed: frame.seconds,
      progress,
      energy: frame.keyEnergy,
      camera: context.camera,
    });
    this.pane?.update({ progress, dawn: frame.dawn, frost: frame.paneFrost });
    this.pane?.setFogDensity(frame.fogDensity);
    this.crystals?.update({ progress, dawn: frame.dawn, frost: frame.crystalFrost });
    this.crystals?.setFogDensity(frame.fogDensity);
    // 微距浅景深：开场焦平面收得很窄（只实焦主霜枝），拉远后逐渐放宽，
    // 让冰境里主枝与近邻清晰、前景与远晶柔化入焦外
    const focusRadius = 1.9 + 3.4 * smoothstep(0.12, 0.72, progress);
    this.crystals?.setFocus([HERO_CENTER[0], HERO_CENTER[1]], focusRadius);
    this.mist?.update({
      elapsed: frame.seconds,
      progress,
      energy: frame.mist,
      dawn: frame.dawn,
      camera: context.camera,
    });
    if (this.dust) {
      // 霜尘随生长铺开：静默段几乎看不见，枝晶成林后悬浮颗粒可读
      const dustEnergy =
        0.3 + 0.45 * smoothstep(0.08, 0.45, progress) + 0.2 * smoothstep(0.6, 0.85, progress);
      context.renderer.getDrawingBufferSize(this.bufferSize);
      this.dust.setPixelHeight(this.bufferSize.y);
      this.dust.update({ progress, dawn: frame.dawn, energy: dustEnergy });
    }

    context.setExposure(frame.exposure);
    context.setBloom({
      enabled: true,
      strength: frame.bloom,
      radius: 0.72,
      threshold: 0.5,
    });
    context.setGrade({
      vignette: 0.5 - 0.08 * frame.dawn,
      grain: 0.024,
      contrast: 0.24,
      lift: 0.015,
      saturation: 1.06,
      shadowTint: palette.gradeShadow,
      highlightTint: palette.gradeHighlight,
      chromatic: 0,
      dither: 1,
    });

    // 画面事件：只在连续正向播放跨过锚点时触发一次，回滚不触发
    const playing = timeline ? timeline.isPlaying : true;
    const step = progress - this.lastProgress;
    if (playing && step > 0 && step < 0.02) {
      for (const [at, kind, strength] of CUE_LIST) {
        if (this.lastProgress < at && progress >= at) {
          context.emitCue(kind, strength);
        }
      }
    }
    this.lastProgress = progress;
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (typeof value !== 'number') return;
    if (key === 'bloom') this.config.bloom = value;
    else if (key === 'mist') this.config.mist = value;
    else if (key === 'warmth') this.config.warmth = value;
    else if (key === 'frost') this.config.frost = value;
  }

  public applyPalette(paletteId: string): void {
    const found = FROSTBORN_PALETTES.find((item) => item.id === paletteId);
    if (!found) return;
    this.palette = found;
    this.crystals?.setPalette(found.crystal);
    this.pane?.setPalette(found.crystal);
    this.sky?.setPalette(found.sky);
    this.mist?.setPalette(found.mist, found.crystal.warm, found.sky.coldGlow);
    this.dust?.setPalette(found.crystal.ice, found.crystal.silver, found.crystal.warm);
    this.context?.setBackground(found.sky.top);
    this.context?.setFog(found.mist, 0.004);
  }

  public dispose(): void {
    this.crystals = null;
    this.pane = null;
    this.sky = null;
    this.mist = null;
    this.dust = null;
    this.context = null;
  }
}

export function createFrostbornEffect(): SceneModule {
  return new FrostbornEffect();
}

export { FROSTBORN_PARAMS, FROSTBORN_SCENE_PALETTES };
