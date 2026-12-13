import * as THREE from 'three';
import {
  createSparkleParticleSystem,
  type SparkleParticleHandle,
} from '../../rendering/particles/createSparkleParticleSystem';
import { createStarField } from '../../rendering/particles/createStarField';
import {
  createParticleRibbonTrails,
  type RibbonTrailsHandle,
} from '../../rendering/trails/createParticleRibbonTrails';
import {
  createGlassVesselMaterial,
  type GlassVesselMaterialHandle,
} from '../../rendering/materials';
import { buildVesselLatheGeometry } from '../../sources/procedural/createVesselGeometry';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { TAU, lerp, phaseBell } from '../../utils/math';
import { createSeededRandom, randRange } from '../../utils/random';
import {
  FOUNTAIN_CAMERA_PRESETS,
  FOUNTAIN_PALETTES,
  type FountainPaletteSpec,
} from './config';

const FOUNTAIN_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'gather', label: '瓶底聚能', start: 0.0, end: 0.22 },
    { id: 'erupt', label: '喷泉涌升', start: 0.22, end: 0.58 },
    { id: 'sparkle-canopy', label: '星芒绽放', start: 0.58, end: 0.85 },
    { id: 'cascade-calm', label: '垂落回环', start: 0.85, end: 1.0 },
  ],
};

interface StreamSpec {
  azimuth: number;
  radialSpread: number;
  upwardVel: number;
  phaseOffset: number;
  cyclesPerLoop: number;
  swirlRate: number;
}

const VESSEL_BASE_Y = -2.05;
const VESSEL_NECK_Y = -0.58;

/**
 * 08 闪耀粒子喷泉 · 星屑琉璃瓶（Sparkling Particle Fountain）：
 * 完整验证升级后渲染底座的旗舰 VFX 示例，集成：
 * 1. `createVesselGeometry` + `createGlassVesselMaterial` 透明折射琉璃瓶 + GLSL 菲涅尔边缘高光；
 * 2. `createParticleRibbonTrails` 76 束体积丝带拖尾（支持曲线弧度与头尾渐变）；
 * 3. `createSparkleParticleSystem` 2,200 喷泉星芒火花 + 360 前后景深度散景（Depth Bokeh）微粒；
 * 4. `setLightingMood('nocturnal-cool')` 与独立背景/雾效隔离。
 */
export class ParticleFountainEffect implements EffectModule {
  public readonly id = 'particle-fountain';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private vesselMaterial: GlassVesselMaterialHandle | null = null;
  private lipMat: THREE.MeshBasicMaterial | null = null;
  private baseRingMat: THREE.MeshBasicMaterial | null = null;
  private coreLight: THREE.PointLight | null = null;
  private fountainSparks: SparkleParticleHandle | null = null;
  private bokehMotes: SparkleParticleHandle | null = null;
  private ribbonTrails: RibbonTrailsHandle | null = null;
  private streamSpecs: StreamSpec[] = [];

  private activePalette: FountainPaletteSpec = FOUNTAIN_PALETTES[0];
  private fountainPower = 1.0;
  private sparkleDensity = 1.05;
  private trailLength = 1.0;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1.0;

    // 隔离场景灯光、背景与指数雾，确保冷色调粒子不被默认暖粉光污染
    context.setLightingMood('nocturnal-cool');
    context.setBackground(this.activePalette.bgColor);
    context.setFog(this.activePalette.bgColor, 0.036);

    const root = new THREE.Group();
    root.name = 'sparkling-particle-fountain';
    this.root = root;

    const rng = createSeededRandom(202608);

    // 1. 远景深空星尘参照
    root.add(createStarField(900, 19, 88));

    // 2. 透明琉璃瓶身（共享车削几何 + 菲涅尔玻璃材质）
    const profile: Array<[number, number]> = [
      [0.0, 0.0],
      [0.36, 0.0],
      [0.44, 0.08],
      [0.58, 0.45],
      [0.54, 0.85],
      [0.24, 1.22],
      [0.19, 1.4],
      [0.26, 1.48],
      [0.22, 1.49],
      [0.16, 1.36],
    ];
    const vesselGeo = buildVesselLatheGeometry(profile, 56);
    this.vesselMaterial = createGlassVesselMaterial({
      tintColor: this.activePalette.vesselTint,
      rimColor: this.activePalette.vesselRim,
      isSoftwareGl: context.isSoftwareGl,
      mode: 'crystal-glass',
      ior: 1.48,
    });
    const vesselMesh = new THREE.Mesh(vesselGeo, this.vesselMaterial.material);
    vesselMesh.position.set(0, VESSEL_BASE_Y, 0);
    root.add(vesselMesh);

    this.lipMat = new THREE.MeshBasicMaterial({
      color: this.activePalette.vesselRim,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lipRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.01, 8, 48), this.lipMat);
    lipRing.rotation.x = Math.PI / 2;
    lipRing.position.set(0, VESSEL_NECK_Y, 0);
    root.add(lipRing);

    // 底部微弱星光扩散地面光环
    this.baseRingMat = new THREE.MeshBasicMaterial({
      color: this.activePalette.trailTail,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const baseDisc = new THREE.Mesh(new THREE.RingGeometry(0.45, 2.35, 64), this.baseRingMat);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.set(0, VESSEL_BASE_Y - 0.01, 0);
    root.add(baseDisc);

    // 瓶芯聚能光源
    this.coreLight = new THREE.PointLight(this.activePalette.coreLight, 2.8, 9, 2);
    this.coreLight.position.set(0, VESSEL_NECK_Y + 0.35, 0.2);
    root.add(this.coreLight);

    // 3. GPU 喷泉星芒与火花主粒子层（2,200 颗）
    const fountainCount = 2200;
    const fPos = new Float32Array(fountainCount * 3);
    const fVel = new Float32Array(fountainCount * 3);
    const fCol = new Float32Array(fountainCount * 3);
    const fMeta = new Float32Array(fountainCount * 4);
    const cPrim = new THREE.Color(this.activePalette.sparklePrimary);
    const cSec = new THREE.Color(this.activePalette.sparkleSecondary);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < fountainCount; i++) {
      const r0 = randRange(rng, 0.0, 0.14);
      const a0 = randRange(rng, 0, TAU);
      fPos[i * 3] = Math.cos(a0) * r0;
      fPos[i * 3 + 1] = VESSEL_NECK_Y - randRange(rng, 0.05, 0.55);
      fPos[i * 3 + 2] = Math.sin(a0) * r0;

      // 85% 呈向斜上方喷洒的喷泉冠层，15% 贴近中心高喷柱
      const isCoreJet = rng() < 0.16;
      const spread = isCoreJet ? randRange(rng, 0.08, 0.45) : randRange(rng, 0.65, 2.35);
      const az = randRange(rng, 0, TAU);
      const vy = isCoreJet ? randRange(rng, 4.4, 5.6) : randRange(rng, 3.2, 4.7);

      fVel[i * 3] = Math.cos(az) * spread;
      fVel[i * 3 + 1] = vy;
      fVel[i * 3 + 2] = Math.sin(az) * spread;

      tmpCol.copy(cPrim).lerp(cSec, rng());
      fCol[i * 3] = tmpCol.r;
      fCol[i * 3 + 1] = tmpCol.g;
      fCol[i * 3 + 2] = tmpCol.b;

      const cycles = rng() < 0.45 ? 4 : rng() < 0.78 ? 3 : 2;
      fMeta[i * 4] = rng();
      fMeta[i * 4 + 1] = cycles;
      fMeta[i * 4 + 2] = rng();
      fMeta[i * 4 + 3] = randRange(rng, 0.55, 1.45);
    }

    this.fountainSparks = createSparkleParticleSystem(
      { positions: fPos, velocities: fVel, colors: fCol, meta: fMeta },
      {
        baseSize: 13.5,
        gravity: 3.15,
        turbulence: 0.34,
        focalDistance: 7.4,
        dofRange: 3.6,
        dofStrength: 0.85,
        primaryTint: this.activePalette.sparklePrimary,
        secondaryTint: this.activePalette.sparkleSecondary,
      },
    );
    root.add(this.fountainSparks.points);

    // 4. 前后景深度散景微粒层（360 颗大光斑漂浮微粒，建立强景深纵深感）
    const bokehCount = 360;
    const bPos = new Float32Array(bokehCount * 3);
    const bVel = new Float32Array(bokehCount * 3);
    const bCol = new Float32Array(bokehCount * 3);
    const bMeta = new Float32Array(bokehCount * 4);

    for (let i = 0; i < bokehCount; i++) {
      bPos[i * 3] = randRange(rng, -4.6, 4.6);
      bPos[i * 3 + 1] = randRange(rng, -2.0, 3.2);
      bPos[i * 3 + 2] = randRange(rng, -3.8, 3.6);

      bVel[i * 3] = randRange(rng, -0.25, 0.25);
      bVel[i * 3 + 1] = randRange(rng, 0.2, 0.65);
      bVel[i * 3 + 2] = randRange(rng, -0.25, 0.25);

      tmpCol.copy(cPrim).lerp(cSec, rng());
      bCol[i * 3] = tmpCol.r;
      bCol[i * 3 + 1] = tmpCol.g;
      bCol[i * 3 + 2] = tmpCol.b;

      bMeta[i * 4] = rng();
      bMeta[i * 4 + 1] = 2;
      bMeta[i * 4 + 2] = rng();
      bMeta[i * 4 + 3] = randRange(rng, 0.8, 1.7);
    }

    this.bokehMotes = createSparkleParticleSystem(
      { positions: bPos, velocities: bVel, colors: bCol, meta: bMeta },
      {
        baseSize: 22.0,
        gravity: 0.12,
        turbulence: 0.42,
        focalDistance: 7.4,
        dofRange: 2.2,
        dofStrength: 1.0,
        primaryTint: this.activePalette.sparklePrimary,
        secondaryTint: this.activePalette.sparkleSecondary,
      },
    );
    root.add(this.bokehMotes.points);

    // 5. 体积丝带粒子拖尾层（76 条拱形喷泉流光带）
    const trailCount = 76;
    this.streamSpecs = Array.from({ length: trailCount }, (_, i) => ({
      azimuth: (i / trailCount) * TAU + randRange(rng, -0.08, 0.08),
      radialSpread: randRange(rng, 0.85, 2.35),
      upwardVel: randRange(rng, 3.3, 4.85),
      phaseOffset: (i / trailCount + randRange(rng, -0.02, 0.02) + 1) % 1,
      cyclesPerLoop: rng() < 0.55 ? 4 : 3,
      swirlRate: randRange(rng, -0.55, 0.55),
    }));

    this.ribbonTrails = createParticleRibbonTrails({
      trailCount,
      segmentsPerTrail: 16,
      width: 0.03,
      headColor: this.activePalette.trailHead,
      tailColor: this.activePalette.trailTail,
      opacity: 0.88,
    });
    root.add(this.ribbonTrails.mesh);

    context.scene.add(root);
    context.disposables.trackObject(root);

    context.setBloom({
      enabled: true,
      strength: 0.62,
      radius: 0.54,
      threshold: 0.78,
    });
    context.setExposure(1.04);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return FOUNTAIN_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.fountainSparks || !this.bokehMotes || !this.ribbonTrails) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const eruptSurge = phaseBell(progress, 0.2, 0.65);
    const sparkleSurge = phaseBell(progress, 0.52, 0.88);
    const burstFactor = eruptSurge * 0.85 + sparkleSurge * 0.4;

    // 根据实时相机到原点距离动态调节焦点距离，使拉近看瓶口或看远景散景都能自动清晰对焦
    const camDist = this.context ? this.context.camera.position.length() : 7.5;

    this.fountainSparks.update({
      elapsed,
      power: this.fountainPower,
      turbulence: 0.34,
      sparkleIntensity: this.sparkleDensity * (0.9 + sparkleSurge * 0.65),
      energy: 0.92 + eruptSurge * 0.32,
      focalDistance: camDist,
      burst: burstFactor,
      motion: this.motionFactor,
    });

    this.bokehMotes.update({
      elapsed,
      power: 0.85,
      turbulence: 0.45,
      sparkleIntensity: this.sparkleDensity * 0.8,
      energy: 0.72 + sparkleSurge * 0.28,
      focalDistance: camDist,
      burst: 0.0,
      motion: this.motionFactor,
    });

    // 更新 76 束体积丝带喷泉轨迹（无状态确定性曲线求值，完美适配时间轴拖拽）
    const gravity = 3.15;
    const trailSpan = 0.22 * this.trailLength;
    const powerScale = this.fountainPower * (1.0 + burstFactor * 0.28);

    this.ribbonTrails.updateTrails((idx, segRatio, outPos) => {
      const spec = this.streamSpecs[idx];
      const rate = spec.cyclesPerLoop / 12.0;
      const headLife = (elapsed * rate + spec.phaseOffset) % 1;
      const safeHead = headLife < 0 ? headLife + 1 : headLife;

      // segRatio=1 为流光头部，segRatio=0 为拖尾末端
      const t = Math.max(0.0, safeHead - (1.0 - segRatio) * trailSpan);
      const angle = spec.azimuth + t * spec.swirlRate * this.motionFactor;
      const radial = spec.radialSpread * powerScale * t;
      const x = Math.cos(angle) * radial;
      const z = Math.sin(angle) * radial;
      const y =
        VESSEL_NECK_Y -
        0.15 +
        spec.upwardVel * powerScale * t -
        0.5 * gravity * t * t;

      outPos.set(x, y, z);

      // 头部刚离开瓶口及末尾落地时的柔和隐现包络
      const fadeIn = Math.min(1, safeHead / 0.1);
      const fadeOut = safeHead > 0.76 ? 1 - (safeHead - 0.76) / 0.24 : 1;
      return Math.max(0, fadeIn * fadeOut);
    });

    if (this.coreLight) {
      this.coreLight.intensity =
        2.3 + Math.sin(elapsed * 2.6) * 0.45 + eruptSurge * 1.4;
    }
    if (this.baseRingMat) {
      this.baseRingMat.opacity = lerp(0.18, 0.34, eruptSurge * 0.7 + sparkleSurge * 0.3);
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'fountainPower':
        this.fountainPower = value;
        break;
      case 'sparkleDensity':
        this.sparkleDensity = value;
        break;
      case 'trailLength':
        this.trailLength = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = FOUNTAIN_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    this.context?.setBackground(found.bgColor);
    this.context?.setFog(found.bgColor, 0.036);
    this.vesselMaterial?.setColors(found.vesselTint, found.vesselRim);
    this.lipMat?.color.setHex(found.vesselRim);
    this.baseRingMat?.color.setHex(found.trailTail);
    this.coreLight?.color.setHex(found.coreLight);
    this.ribbonTrails?.setColors(found.trailHead, found.trailTail);
    this.fountainSparks?.setPaletteTint(found.sparklePrimary, found.sparkleSecondary, 0.85);
    this.bokehMotes?.setPaletteTint(found.sparklePrimary, found.sparkleSecondary, 0.85);
  }

  public getCameraPresets() {
    return FOUNTAIN_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.vesselMaterial = null;
    this.lipMat = null;
    this.baseRingMat = null;
    this.coreLight = null;
    this.fountainSparks = null;
    this.bokehMotes = null;
    this.ribbonTrails = null;
    this.streamSpecs = [];
    this.context = null;
  }
}

export function createParticleFountainEffect(): EffectModule {
  return new ParticleFountainEffect();
}
