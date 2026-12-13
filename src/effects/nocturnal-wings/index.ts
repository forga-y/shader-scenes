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
  WINGS_CAMERA_PRESETS,
  WINGS_PALETTES,
  type WingsPaletteSpec,
} from './config';
import {
  buildMechanicalButterfly,
  createButterflySwarm,
  type MechanicalButterflyAssembly,
  type SwarmSystem,
} from './objects/MechanicalButterfly';

const WINGS_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'structure', label: '黑暗结构', start: 0.0, end: 0.25 },
    { id: 'unfold', label: '骨架展开', start: 0.25, end: 0.5 },
    { id: 'swarm', label: '蝶群风暴', start: 0.5, end: 0.82 },
    { id: 'dissolve', label: '秩序解体', start: 0.82, end: 1.0 },
  ],
};

/**
 * 09 蝶影 · Nocturnal Wings：
 * 黑暗中的几何生命演变。暗黑冷峻极简美学，12s 完整演绎从极细银线、
 * 机械蝶翼展开、第一次振翅、180 只巨大球形蝶群风暴到最终解体归环。
 */
export class NocturnalWingsEffect implements EffectModule {
  public readonly id = 'nocturnal-wings';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private wireMesh: THREE.Mesh | null = null;
  private butterfly: MechanicalButterflyAssembly | null = null;
  private swarm: SwarmSystem | null = null;
  private rimLight: THREE.DirectionalLight | null = null;

  private activePalette: WingsPaletteSpec = WINGS_PALETTES[0];
  private flapFrequency = 1.2;
  private swarmScale = 1.0;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1.0;

    context.setLightingMood('nocturnal-cool');
    context.setBackground(this.activePalette.bgColor);
    context.setFog(this.activePalette.bgColor, 0.028);

    const root = new THREE.Group();
    root.name = 'nocturnal-wings-root';
    this.root = root;

    // 1. 深黑色极简空间星尘
    root.add(createStarField(600, 20, 77));

    // 2. 初始中心极细银色金属线 (F01)
    const wireGeo = new THREE.CylinderGeometry(0.004, 0.004, 3.2, 6);
    const wireMat = new THREE.MeshBasicMaterial({
      color: this.activePalette.rimColor,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    wireMesh.name = 'central-silver-wire';
    root.add(wireMesh);
    this.wireMesh = wireMesh;

    // 3. 主体机械蝴蝶 (F02 ~ F04)
    const butterfly = buildMechanicalButterfly(this.activePalette, 1.2);
    this.butterfly = butterfly;
    root.add(butterfly.group);

    // 4. 180 只球形群落蝴蝶群 (F05 ~ F07)
    const swarm = createButterflySwarm(this.activePalette);
    this.swarm = swarm;
    root.add(swarm.group);

    // 5. 狭长轮廓光与冷白高光
    const rimLight = new THREE.DirectionalLight(this.activePalette.rimColor, 2.2);
    rimLight.position.set(-3.5, 5.0, 4.0);
    this.rimLight = rimLight;
    root.add(rimLight);

    context.scene.add(root);
    context.disposables.trackObject(root);

    context.setBloom({
      enabled: true,
      strength: 0.45,
      radius: 0.4,
      threshold: 0.82,
    });
    context.setExposure(1.02);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return WINGS_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.wireMesh || !this.butterfly || !this.swarm) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;

    // F01 (0.0 - 0.25): 银线悬浮与几何结构弯曲
    const isStructurePhase = progress < 0.25;
    const structureT = progress / 0.25;

    if (isStructurePhase) {
      this.wireMesh.visible = true;
      this.wireMesh.scale.set(1, structureT, 1);
      this.wireMesh.rotation.y = elapsed * 0.5;
      this.butterfly.group.visible = false;
    } else {
      this.wireMesh.visible = false;
      this.butterfly.group.visible = true;
    }

    // F02 - F04 (0.25 - 0.5): 结构展开、蝶翼展开与第一次振翅
    const unfoldT = Math.min(1, Math.max(0, (progress - 0.25) / 0.25));
    const easeUnfold = Math.sin(unfoldT * Math.PI * 0.5);
    const flapAngle = easeUnfold * 0.85 + Math.sin(elapsed * 9.0 * this.flapFrequency * this.motionFactor) * 0.35 * easeUnfold;
    this.butterfly.setFlap(flapAngle);

    // 缓慢旋转机械蝴蝶主体
    this.butterfly.group.rotation.y = Math.sin(elapsed * 0.6) * 0.35;
    this.butterfly.group.rotation.x = Math.cos(elapsed * 0.4) * 0.15;

    // F05 - F08 (0.5 - 1.0): 复制分裂、蝶群风暴与秩序重构解体
    const swarmProgress = Math.max(0, (progress - 0.5) / 0.5);
    this.swarm.update(elapsed, swarmProgress, this.flapFrequency * this.motionFactor);

    if (progress > 0.5) {
      // 蝶群风暴期间缩小单体主体，让位于宏大群落
      const fadeOutMain = progress > 0.85 ? (1.0 - progress) / 0.15 : 1.0;
      this.butterfly.group.scale.setScalar(Math.max(0.01, fadeOutMain));
    } else {
      this.butterfly.group.scale.setScalar(1.0);
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'flapFrequency':
        this.flapFrequency = value;
        break;
      case 'swarmScale':
        this.swarmScale = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = WINGS_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.context?.setBackground(found.bgColor);
    this.context?.setFog(found.bgColor, 0.028);
    this.butterfly?.applyPalette(found);
    this.swarm?.applyPalette(found);
    if (this.wireMesh) {
      (this.wireMesh.material as THREE.MeshBasicMaterial).color.setHex(found.rimColor);
    }
    this.rimLight?.color.setHex(found.rimColor);
  }

  public getCameraPresets() {
    return WINGS_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.wireMesh = null;
    this.butterfly = null;
    this.swarm = null;
    this.rimLight = null;
    this.context = null;
  }
}

export function createNocturnalWingsEffect(): EffectModule {
  return new NocturnalWingsEffect();
}
