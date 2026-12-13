import * as THREE from 'three';
import { createStarField } from '../../rendering/particles/createStarField';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { lerp, phaseBell } from '../../utils/math';
import {
  GARDEN_CAMERA_PRESETS,
  GARDEN_PALETTES,
  type GardenPaletteSpec,
} from './config';
import {
  buildGardenFlower,
  createGardenButterflySwarm,
  type GardenFlowerAssembly,
  type ButterflySwarmSystem,
} from './objects/GardenFlora';

const GARDEN_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 15,
  phases: [
    { id: 'sleep', label: '沉睡花园', start: 0.0, end: 0.2 },
    { id: 'light', label: '第一束光', start: 0.2, end: 0.38 },
    { id: 'bloom', label: '花朵绽放', start: 0.38, end: 0.6 },
    { id: 'swarm', label: '万蝶花园', start: 0.6, end: 0.88 },
    { id: 'eternal', label: '永恒花园', start: 0.88, end: 1.0 },
  ],
};

/**
 * 10 万物生蝶 · The Garden of Light：
 * 超现实自然主义微观梦境。15 秒完整演绎沉睡花园、清晨逆光穿透、
 * 半透明白色花瓣逐层绽放、300 只珍珠粉紫微观蝴蝶苏醒共舞到永恒花园的循环。
 */
export class GardenOfLightEffect implements EffectModule {
  public readonly id = 'garden-of-light';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private flower: GardenFlowerAssembly | null = null;
  private butterflySwarm: ButterflySwarmSystem | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private fogColorObj = new THREE.Color();

  private activePalette: GardenPaletteSpec = GARDEN_PALETTES[0];
  private bloomSpeed = 1.0;
  private pollenDensity = 1.0;
  private butterflyCountFactor = 1.0;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1.0;

    context.setLightingMood('studio-warm');
    context.setBackground(this.activePalette.bgColor);
    context.setFog(this.activePalette.fogColor, 0.032);
    this.fogColorObj.setHex(this.activePalette.fogColor);

    const root = new THREE.Group();
    root.name = 'garden-of-light-root';
    this.root = root;

    // 1. 远景微观星尘与空间水汽颗粒
    root.add(createStarField(800, 22, 119));

    // 2. 参数化半透明白色花朵（含多层花瓣与花蕊）
    const flower = buildGardenFlower(this.activePalette);
    this.flower = flower;
    root.add(flower.group);

    // 3. 300 只微观蝴蝶群（珍珠白、淡粉、浅紫）
    const butterflySwarm = createGardenButterflySwarm(this.activePalette);
    this.butterflySwarm = butterflySwarm;
    root.add(butterflySwarm.group);

    // 4. 柔和清晨逆光与体积光方向光源
    const sunLight = new THREE.DirectionalLight(this.activePalette.sunColor, 1.85);
    sunLight.position.set(4.5, 6.0, 3.5);
    this.sunLight = sunLight;
    root.add(sunLight);

    context.scene.add(root);
    context.disposables.trackObject(root);

    context.setBloom({
      enabled: true,
      strength: 0.52,
      radius: 0.58,
      threshold: 0.65,
    });
    context.setExposure(1.08);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return GARDEN_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.flower || !this.butterflySwarm) return;

    const progress = timeline ? timeline.progress : (elapsed % 15) / 15;

    // 花朵绽放逻辑
    this.flower.update(progress, this.bloomSpeed);

    // 蝴蝶苏醒与飞舞逻辑
    this.butterflySwarm.update(elapsed, progress, this.butterflyCountFactor * this.motionFactor);

    // 花朵伴随微风轻微摇曳
    this.flower.group.rotation.y = Math.sin(elapsed * 0.5) * 0.08;
    this.flower.group.rotation.x = Math.cos(elapsed * 0.38) * 0.05;
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'bloomSpeed':
        this.bloomSpeed = value;
        break;
      case 'butterflyCount':
        this.butterflyCountFactor = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = GARDEN_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.context?.setBackground(found.bgColor);
    this.context?.setFog(found.fogColor, 0.032);
    this.fogColorObj.setHex(found.fogColor);
    this.flower?.applyPalette(found);
    this.butterflySwarm?.applyPalette(found);
    this.sunLight?.color.setHex(found.sunColor);
  }

  public getCameraPresets() {
    return GARDEN_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.flower = null;
    this.butterflySwarm = null;
    this.sunLight = null;
    this.context = null;
  }
}

export function createGardenOfLightEffect(): EffectModule {
  return new GardenOfLightEffect();
}
