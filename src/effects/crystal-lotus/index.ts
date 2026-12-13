import * as THREE from 'three';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import {
  GOLDEN_ANGLE,
  TAU,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  phaseBell,
} from '../../utils/math';
import { createPetalGeometry } from '../../sources/procedural/createPetalGeometry';
import { LOTUS_CAMERA_PRESETS, LOTUS_PALETTES, type LotusPaletteSpec } from './config';

interface LotusPetalRef {
  mesh: THREE.Mesh;
  baseTilt: number;
  tiltRange: number;
}

const LOTUS_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'open', label: '晶瓣初启', start: 0.0, end: 0.28 },
    { id: 'refract', label: '聚能折射', start: 0.28, end: 0.7 },
    { id: 'flare', label: '星核跃迁', start: 0.7, end: 0.88 },
    { id: 'return', label: '敛光回位', start: 0.88, end: 1.0 },
  ],
};

export class CrystalLotusEffect implements EffectModule {
  public readonly id = 'crystal-lotus';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private crystalMat: THREE.MeshPhysicalMaterial | null = null;
  private coreMat: THREE.MeshStandardMaterial | null = null;
  private coreLight: THREE.PointLight | null = null;
  private ringMat: THREE.MeshStandardMaterial | null = null;
  private petals: LotusPetalRef[] = [];

  private activePalette: LotusPaletteSpec = LOTUS_PALETTES[0];
  private baseBloomAngle = 0.72;
  private corePulse = 1.45;
  private rotationSpeed = 0.35;

  public init(context: EffectContext): void {
    this.context = context;
    this.root = new THREE.Group();

    // Optical refractive crystal material (graceful fallback on software WebGL)
    this.crystalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.activePalette.crystalTint),
      metalness: 0.0,
      roughness: 0.06,
      ior: 1.54,
      transmission: context.isSoftwareGl ? 0 : 0.94,
      transparent: true,
      opacity: context.isSoftwareGl ? 0.52 : 1.0,
      thickness: 0.65,
      attenuationColor: new THREE.Color(this.activePalette.ringColor),
      attenuationDistance: 1.6,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.2,
      side: THREE.DoubleSide,
    });

    // Dark obsidian pedestal disc beneath lotus
    const plinthGeo = new THREE.CylinderGeometry(1.85, 2.05, 0.24, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b12,
      roughness: 0.2,
      metalness: 0.85,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.22;
    this.root.add(plinth);

    // Subtle glowing ring inset on pedestal
    const ringGeo = new THREE.TorusGeometry(1.52, 0.018, 12, 72);
    this.ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.activePalette.ringColor),
      emissive: new THREE.Color(this.activePalette.ringColor),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.095;
    this.root.add(ring);

    // Bioluminescent central orb
    const orbGeo = new THREE.IcosahedronGeometry(0.32, 3);
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(this.activePalette.coreColor),
      emissiveIntensity: 2.6,
      roughness: 0.15,
    });
    const orb = new THREE.Mesh(orbGeo, this.coreMat);
    orb.position.y = 0.52;
    this.root.add(orb);

    this.coreLight = new THREE.PointLight(this.activePalette.coreColor, 4.5, 8, 1.5);
    this.coreLight.position.set(0, 0.6, 0);
    this.root.add(this.coreLight);

    // 3 concentric pointed crystal petal tiers
    const tiers = [
      { count: 8, radius: 0.38, width: 0.52, length: 1.15, baseTilt: 0.18, tiltRange: 0.35 },
      { count: 12, radius: 0.54, width: 0.72, length: 1.48, baseTilt: 0.36, tiltRange: 0.48 },
      { count: 14, radius: 0.68, width: 0.88, length: 1.72, baseTilt: 0.62, tiltRange: 0.55 },
    ];

    this.petals = [];
    let idx = 0;

    tiers.forEach((tier) => {
      const geo = createPetalGeometry(
        {
          width: tier.width,
          length: tier.length,
          cupDepth: 0.22,
          edgeCurl: 0.18,
          tipRecurve: -0.08,
          ruffleFreq: 1.0,
          ruffleAmp: 0.0,
          phaseOffset: 0,
        },
        16,
        22,
      );

      for (let i = 0; i < tier.count; i++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (i / tier.count) * Math.PI * 2 + idx * GOLDEN_ANGLE * 0.25;

        const mesh = new THREE.Mesh(geo, this.crystalMat!);
        mesh.position.set(0, -0.02, tier.radius);
        pivot.add(mesh);
        this.root!.add(pivot);

        this.petals.push({
          mesh,
          baseTilt: tier.baseTilt,
          tiltRange: tier.tiltRange,
        });
        idx++;
      }
    });

    this.setBloomAngle(0.72);
    context.scene.add(this.root);
    context.disposables.trackObject(this.root);

    context.setBloom({
      enabled: true,
      strength: 0.82,
      radius: 0.6,
      threshold: 0.7,
    });
    context.setExposure(1.12);
  }

  private setBloomAngle(angle: number): void {
    for (const p of this.petals) {
      p.mesh.rotation.x = p.baseTilt + angle * p.tiltRange;
    }
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return LOTUS_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.root || !this.coreMat || !this.coreLight) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;

    let openFactor = 1.0;
    if (progress < 0.28) {
      openFactor = lerp(0.18, 1.0, easeOutCubic(progress / 0.28));
    } else if (isLoop && progress > 0.88) {
      openFactor = lerp(1.0, 0.18, easeInOutCubic((progress - 0.88) / 0.12));
    }
    this.setBloomAngle(this.baseBloomAngle * openFactor);

    const surge = phaseBell(progress, 0.7, 0.88);
    this.root.rotation.y = progress * TAU * Math.max(0.2, this.rotationSpeed * 2);

    const pulse = 1 + Math.sin(progress * TAU * 4) * 0.16 + surge * 0.48;
    this.coreMat.emissiveIntensity = 2.1 * this.corePulse * pulse;
    this.coreLight.intensity = 3.8 * this.corePulse * pulse;
    if (this.ringMat) {
      this.ringMat.emissiveIntensity = 1.6 + surge * 1.1;
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'bloomAngle':
        this.baseBloomAngle = value;
        this.setBloomAngle(value);
        break;
      case 'corePulse':
        this.corePulse = value;
        break;
      case 'rotationSpeed':
        this.rotationSpeed = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = LOTUS_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.crystalMat?.color.set(found.crystalTint);
    this.crystalMat?.attenuationColor.set(found.ringColor);
    this.coreMat?.emissive.set(found.coreColor);
    this.coreLight?.color.set(found.coreColor);
    this.ringMat?.color.set(found.ringColor);
    this.ringMat?.emissive.set(found.ringColor);
  }

  public getCameraPresets() {
    return LOTUS_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.crystalMat = null;
    this.coreMat = null;
    this.coreLight = null;
    this.ringMat = null;
    this.petals = [];
    this.context = null;
  }
}

export function createCrystalLotusEffect(): EffectModule {
  return new CrystalLotusEffect();
}
