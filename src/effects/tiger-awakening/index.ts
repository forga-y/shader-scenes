import * as THREE from 'three';
import { createPulseBeam, type PulseBeamHandle } from '../../rendering/beams/createBeam';
import {
  createParticleCloud,
  type ParticleCloudHandle,
} from '../../rendering/particles/createParticleCloud';
import { createStarField } from '../../rendering/particles/createStarField';
import { sampleImageToPoints } from '../../sources/image/sampleImageToPoints';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { TAU, easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { createSeededRandom } from '../../utils/random';
import { TIGER_CAMERA_PRESETS, TIGER_PALETTES, type TigerPaletteSpec } from './config';
import { TIGER_ENGRAVING_DATA_URI } from './tigerEngravingSource';

const TIGER_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'converge', label: '涡流聚合', start: 0.0, end: 0.26 },
    { id: 'awaken', label: '双眸觉醒', start: 0.26, end: 0.68 },
    { id: 'burst', label: '扫描爆发', start: 0.68, end: 0.86 },
    { id: 'disperse', label: '余烬回流', start: 0.86, end: 1.0 },
  ],
};

interface EyeRig {
  group: THREE.Group;
  irisMat: THREE.MeshBasicMaterial;
  haloUniforms: { uColor: { value: THREE.Color }; uOpacity: { value: number } };
  streakUniforms: { uColor: { value: THREE.Color }; uOpacity: { value: number } };
}

const _nodeDummy = new THREE.Object3D();

/**
 * 解剖学三维虎首深度投影器：
 * 将二维归一化图像坐标 (nx, ny ∈ [-1, 1]) 映射为拥有颅骨穹隆、突出鼻梁吻部、
 * 凹陷眼窝与后掠耳鬃的立体全息半身雕像（总纵深约 2.6 单位）。
 */
function projectTigerReliefDepth(nx: number, ny: number, luminance: number): number {
  const cranium = Math.max(0, 1 - (nx * nx * 1.65 + Math.pow(ny - 0.02, 2) * 1.25)) * 1.15;
  const muzzle =
    Math.exp(-(nx * nx) / 0.045 - Math.pow(ny + 0.16, 2) / 0.065) * 1.05;
  const cheek =
    Math.exp(-Math.pow(Math.abs(nx) - 0.36, 2) / 0.03) *
    Math.exp(-Math.pow(ny + 0.04, 2) / 0.05) *
    0.45;
  const brow =
    Math.exp(-Math.pow(Math.abs(nx) - 0.23, 2) / 0.025) *
    Math.exp(-Math.pow(ny - 0.16, 2) / 0.015) *
    0.32;
  const eyeRecess =
    Math.exp(-Math.pow(Math.abs(nx) - 0.2375, 2) / 0.008) *
    Math.exp(-Math.pow(ny - 0.05625, 2) / 0.005) *
    0.28;
  const radial = Math.hypot(nx, ny);
  const earSweep = Math.max(0, radial - 0.55) * 1.25;

  return cranium + muzzle + cheek + brow - eyeRecess - earSweep + (luminance - 0.5) * 0.12 - 0.15;
}

/**
 * 光之觉醒（The Awakening · 3D 全息虎首雕塑）：
 * 将图像点云采样与三维解剖浮雕投影、螺旋涡流聚散着色器、双眸立体光核、
 * 三维倾角星象陀螺环以及 GLSL 行进光脉冲丝带融合，呈现电影级三维全息觉醒效果。
 */
export class TigerAwakeningEffect implements EffectModule {
  public readonly id = 'tiger-awakening';

  private context: EffectContext | null = null;
  private group: THREE.Group | null = null;
  private gyroGroup: THREE.Group | null = null;
  private ringMeshes: THREE.Mesh[] = [];
  private sentinelMesh: THREE.InstancedMesh | null = null;
  private sentinelSpecs: { radius: number; tiltX: number; tiltY: number; phase: number; speed: number }[] = [];
  private pulseBeams: PulseBeamHandle[] = [];
  private auraUniforms = {
    uColor: { value: new THREE.Color(TIGER_PALETTES[0].glowTint) },
    uOpacity: { value: 0.45 },
  };
  private eyes: EyeRig[] = [];
  private cloud: ParticleCloudHandle | null = null;
  private ambientCloud: ParticleCloudHandle | null = null;

  private activePalette: TigerPaletteSpec = TIGER_PALETTES[0];
  private motionAmplitude = 0.72;
  private lightEnergy = 0.84;
  private scatterSpread = 0.03;
  private motionFactor = 1.0;

  public async init(context: EffectContext): Promise<void> {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.25 : 1.0;

    // 异步将雕版线稿采样并映射为拥有真实 Z 轴纵深的三维雕塑点云
    const sampled = await sampleImageToPoints(TIGER_ENGRAVING_DATA_URI, {
      width: 560,
      height: 560,
      step: 2,
      threshold: 28,
      scale: 8.2,
      depthProjection: projectTigerReliefDepth,
    });

    const group = new THREE.Group();
    group.name = 'the-awakening-hologram-tiger';
    this.group = group;

    group.add(createStarField(1250, 20, 14));

    // 1. 立体全息虎首点云（含螺旋涡流、扫描光浪与双色纵深配色）
    this.cloud = createParticleCloud(sampled.positions, sampled.colors, {
      size: 2.15,
      seed: 17,
      energy: this.lightEnergy,
      motion: this.motionAmplitude,
      primaryTint: this.activePalette.primaryParticle,
      secondaryTint: this.activePalette.secondaryParticle,
      tintMix: 0.85,
    });
    group.add(this.cloud.points);

    // 2. 嵌入式立体双眸光核（虹膜发光球 + 垂直猫科竖瞳 + 水平变形耀斑）
    const eyePositions: [number, number, number][] = [
      [-0.974, 0.231, 1.18],
      [0.974, 0.231, 1.18],
    ];
    this.eyes = eyePositions.map(([ex, ey, ez]) => {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(ex, ey, ez);

      const irisMat = new THREE.MeshBasicMaterial({
        color: this.activePalette.eyeCoreColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), irisMat);
      iris.scale.set(1.2, 0.82, 0.72);
      eyeGroup.add(iris);

      // 垂直猫科暗核竖瞳
      const slitMat = new THREE.MeshBasicMaterial({ color: 0x050308 });
      const slit = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.095, 4, 8), slitMat);
      slit.position.z = 0.068;
      eyeGroup.add(slit);

      // 高斯柔光外晕（完全消除圆形边缘）
      const haloUniforms = {
        uColor: { value: new THREE.Color(this.activePalette.eyeCoreColor) },
        uOpacity: { value: 0.45 },
      };
      const haloMat = new THREE.ShaderMaterial({
        uniforms: haloUniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float d = length(vUv - 0.5) * 2.0;
            float glow = exp(-d * d * 5.8);
            gl_FragColor = vec4(uColor * 1.08, glow * uOpacity);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), haloMat);
      halo.position.z = 0.04;
      eyeGroup.add(halo);

      // 水平光学变形耀斑（Anamorphic Flare）
      const streakUniforms = {
        uColor: { value: new THREE.Color(this.activePalette.eyeCoreColor) },
        uOpacity: { value: 0.38 },
      };
      const streakMat = new THREE.ShaderMaterial({
        uniforms: streakUniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 c = vUv - 0.5;
            float horiz = exp(-abs(c.x) * 7.2);
            float vert = exp(-c.y * c.y * 165.0);
            gl_FragColor = vec4(uColor * 1.25, horiz * vert * uOpacity);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.16), streakMat);
      streak.position.z = 0.05;
      eyeGroup.add(streak);

      group.add(eyeGroup);
      return { group: eyeGroup, irisMat, haloUniforms, streakUniforms };
    });

    // 3. 三维倾角星象陀螺轨道环 + 24 颗实例化轨道哨兵节点
    const gyroGroup = new THREE.Group();
    gyroGroup.position.set(0, 0.05, -0.25);
    this.gyroGroup = gyroGroup;
    group.add(gyroGroup);

    const ringConfigs = [
      { radius: 4.15, tiltX: 0.28, tiltY: -0.22, tube: 0.013, opacity: 0.45 },
      { radius: 4.55, tiltX: -0.38, tiltY: 0.31, tube: 0.009, opacity: 0.28 },
      { radius: 4.95, tiltX: 0.52, tiltY: 0.18, tube: 0.007, opacity: 0.22 },
    ];

    this.ringMeshes = ringConfigs.map((cfg, idx) => {
      const geo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 8, 128);
      const mat = new THREE.MeshBasicMaterial({
        color: this.activePalette.ringColors[idx],
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.set(cfg.tiltX, cfg.tiltY, 0);
      gyroGroup.add(ring);
      return ring;
    });

    const sentinelCount = 24;
    const sentinelGeo = new THREE.OctahedronGeometry(0.048, 0);
    const sentinelMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sentinelMesh = new THREE.InstancedMesh(sentinelGeo, sentinelMat, sentinelCount);
    sentinelMesh.frustumCulled = false;
    this.sentinelMesh = sentinelMesh;

    const sRng = createSeededRandom(307);
    this.sentinelSpecs = Array.from({ length: sentinelCount }, (_, i) => {
      const cfg = ringConfigs[i % ringConfigs.length];
      sentinelMesh.setColorAt(
        i,
        new THREE.Color(this.activePalette.ringColors[i % this.activePalette.ringColors.length]),
      );
      return {
        radius: cfg.radius,
        tiltX: cfg.tiltX,
        tiltY: cfg.tiltY,
        phase: (i / sentinelCount) * TAU + sRng() * 0.35,
        speed: (i % 2 === 0 ? 1 : -1) * (0.65 + sRng() * 0.5),
      };
    });
    if (sentinelMesh.instanceColor) sentinelMesh.instanceColor.needsUpdate = true;
    gyroGroup.add(sentinelMesh);

    // 4. 纵深环绕流光脉冲丝带（沿 3D 轮廓由前向后环抱）
    const beamPaths = [
      [
        new THREE.Vector3(-4.7, -1.85, -0.8),
        new THREE.Vector3(-3.75, -0.75, 0.35),
        new THREE.Vector3(-3.45, 0.65, 0.55),
        new THREE.Vector3(-4.05, 1.85, -0.45),
      ],
      [
        new THREE.Vector3(4.7, -1.85, -0.8),
        new THREE.Vector3(3.75, -0.75, 0.35),
        new THREE.Vector3(3.45, 0.65, 0.55),
        new THREE.Vector3(4.05, 1.85, -0.45),
      ],
      [
        new THREE.Vector3(-3.55, 2.55, -0.7),
        new THREE.Vector3(-1.95, 3.25, 0.15),
        new THREE.Vector3(0, 3.4, 0.45),
        new THREE.Vector3(1.95, 3.25, 0.15),
        new THREE.Vector3(3.55, 2.55, -0.7),
      ],
      [
        new THREE.Vector3(-2.6, -2.55, -0.3),
        new THREE.Vector3(-1.2, -3.05, 0.45),
        new THREE.Vector3(0, -3.18, 0.68),
        new THREE.Vector3(1.2, -3.05, 0.45),
        new THREE.Vector3(2.6, -2.55, -0.3),
      ],
    ];
    this.pulseBeams = beamPaths.map((path, index) => {
      const handle = createPulseBeam(path, {
        color:
          index % 2 === 1 ? this.activePalette.filamentColorB : this.activePalette.filamentColorA,
        radius: 0.011,
        opacity: 0.65,
        segments: 76,
        pulseSpeed: 0.32 + index * 0.06,
        pulseWidth: 0.18,
      });
      group.add(handle.mesh);
      return handle;
    });

    // 5. 高斯羽化背投影光晕着色器（无任何生硬圆形边缘）
    const auraGeo = new THREE.PlaneGeometry(11.5, 11.5);
    const auraMat = new THREE.ShaderMaterial({
      uniforms: this.auraUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float glow = exp(-d * d * 4.8);
          gl_FragColor = vec4(uColor * 0.85, glow * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.z = -1.35;
    group.add(auraMesh);

    // 6. 外围三维星尘云
    const ambientRandom = createSeededRandom(81);
    const ambientPositions = new Float32Array(1200 * 3);
    const ambientColors = new Float32Array(1200 * 3);
    for (let i = 0; i < 1200; i += 1) {
      const angle = ambientRandom() * Math.PI * 2;
      const radius = 3.5 + ambientRandom() * 3.6;
      ambientPositions[i * 3] = Math.cos(angle) * radius;
      ambientPositions[i * 3 + 1] = Math.sin(angle) * radius * 0.85;
      ambientPositions[i * 3 + 2] = -1.2 + ambientRandom() * 2.6;
      const warm = ambientRandom() > 0.72;
      ambientColors[i * 3] = warm ? 1 : 0.35;
      ambientColors[i * 3 + 1] = warm ? 0.72 : 0.82;
      ambientColors[i * 3 + 2] = warm ? 0.38 : 0.92;
    }
    this.ambientCloud = createParticleCloud(ambientPositions, ambientColors, {
      size: 1.55,
      seed: 81,
      primaryTint: this.activePalette.primaryParticle,
      secondaryTint: this.activePalette.secondaryParticle,
      tintMix: 0.7,
    });
    group.add(this.ambientCloud.points);

    context.scene.add(group);
    context.disposables.trackObject(group);

    context.setBloom({
      enabled: true,
      strength: 0.48,
      radius: 0.42,
      threshold: 0.82,
    });
    context.setExposure(1.0);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return TIGER_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.group || !this.gyroGroup || !this.cloud || !this.ambientCloud) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;
    const m = this.motionAmplitude * this.motionFactor;

    // 阶段 1：粒子呈 3D 螺旋涡流向虎首立体雕塑收敛；阶段 4（循环模式）：柔和散开回流
    let gatherOffset = 0;
    let energyEnvelope = 1.0;
    let eyeIgnition = 1.0;

    if (progress < 0.26) {
      const t = easeOutCubic(progress / 0.26);
      gatherOffset = (1 - t) * 1.15;
      energyEnvelope = lerp(0.28, 1.0, t);
      eyeIgnition = lerp(0.08, 1.0, easeInOutCubic(Math.max(0, (progress - 0.1) / 0.16)));
    } else if (isLoop && progress > 0.86) {
      const t = easeInOutCubic((progress - 0.86) / 0.14);
      gatherOffset = t * 1.15;
      energyEnvelope = lerp(1.0, 0.28, t);
      eyeIgnition = lerp(1.0, 0.08, t);
    }

    // 阶段 3：扫描爆发能量波（自下颌向上额扫掠）
    const burst = phaseBell(progress, 0.68, 0.86);
    const scanY =
      progress >= 0.66 && progress <= 0.88
        ? lerp(-3.8, 3.8, (progress - 0.66) / (0.88 - 0.66))
        : -20.0;

    const breathe = 0.5 + 0.5 * Math.sin(progress * TAU * 2);
    const cycleAngle = progress * TAU;

    this.group.rotation.y = Math.sin(cycleAngle) * 0.085 * m;
    this.group.rotation.x = Math.cos(cycleAngle) * 0.025 * m;
    this.gyroGroup.rotation.z = cycleAngle * 0.25 * Math.max(0.2, m);

    // 旋转三层倾角陀螺环并更新 24 颗轨道哨兵节点
    this.ringMeshes.forEach((ring, idx) => {
      ring.rotation.z = cycleAngle * (idx % 2 === 0 ? 0.35 : -0.25) * Math.max(0.2, m);
    });

    if (this.sentinelMesh) {
      for (let i = 0; i < this.sentinelSpecs.length; i++) {
        const s = this.sentinelSpecs[i];
        const a = s.phase + cycleAngle * s.speed * Math.max(0.25, m);
        const lx = Math.cos(a) * s.radius;
        const ly = Math.sin(a) * s.radius;
        _nodeDummy.position.set(lx, ly, 0);
        _nodeDummy.rotation.set(s.tiltX, s.tiltY, 0);
        // 用倾角欧拉旋转转换到陀螺环三维空间坐标
        _nodeDummy.position.applyEuler(_nodeDummy.rotation);
        _nodeDummy.rotation.set(a, a * 0.7, 0);
        _nodeDummy.scale.setScalar((0.75 + 0.45 * Math.sin(cycleAngle * 3 + s.phase)) * (1 + burst * 0.45));
        _nodeDummy.updateMatrix();
        this.sentinelMesh.setMatrixAt(i, _nodeDummy.matrix);
      }
      this.sentinelMesh.instanceMatrix.needsUpdate = true;
      this.sentinelMesh.computeBoundingSphere();
    }

    const scatter = this.scatterSpread + gatherOffset + (breathe * 0.05 + burst * 0.04) * m;
    const energy = this.lightEnergy * energyEnvelope * (1 + burst * 0.28);

    this.cloud.update(elapsed, energy, m, scatter, scanY);
    this.ambientCloud.update(
      elapsed * 0.72,
      energy * 0.7,
      m,
      0.06 + breathe * 0.12 + burst * 0.1,
    );

    // 双眸立体光核与变形光束脉冲
    const eyeGlow = eyeIgnition * (0.8 + 0.18 * Math.sin(cycleAngle * 3) + burst * 0.45) * this.lightEnergy;
    for (const eye of this.eyes) {
      eye.irisMat.opacity = Math.min(0.95, 0.88 * eyeIgnition);
      eye.haloUniforms.uOpacity.value = Math.min(0.65, 0.34 * eyeGlow);
      eye.streakUniforms.uOpacity.value = Math.min(0.68, 0.38 * eyeGlow);
      eye.group.scale.setScalar(0.92 + 0.12 * eyeIgnition + burst * 0.14);
    }

    this.pulseBeams.forEach((beam) => beam.update(elapsed, energy * 0.78));
    this.auraUniforms.uOpacity.value = (0.14 + breathe * 0.06 + burst * 0.12) * energy;
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'motionAmplitude':
        this.motionAmplitude = value;
        break;
      case 'lightEnergy':
        this.lightEnergy = value;
        break;
      case 'scatterSpread':
        this.scatterSpread = value;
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

    this.cloud?.setPaletteTint(found.primaryParticle, found.secondaryParticle, 0.88);
    this.ambientCloud?.setPaletteTint(found.primaryParticle, found.secondaryParticle, 0.75);

    this.ringMeshes.forEach((mesh, idx) => {
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(found.ringColors[idx]);
    });
    if (this.sentinelMesh) {
      this.sentinelSpecs.forEach((_, i) => {
        this.sentinelMesh!.setColorAt(
          i,
          new THREE.Color(found.ringColors[i % found.ringColors.length]),
        );
      });
      if (this.sentinelMesh.instanceColor) this.sentinelMesh.instanceColor.needsUpdate = true;
    }
    this.pulseBeams.forEach((beam, idx) => {
      beam.setColor(idx % 2 === 1 ? found.filamentColorB : found.filamentColorA);
    });
    this.eyes.forEach((eye) => {
      eye.irisMat.color.setHex(found.eyeCoreColor);
      eye.haloUniforms.uColor.value.setHex(found.eyeCoreColor);
      eye.streakUniforms.uColor.value.setHex(found.eyeCoreColor);
    });
    this.auraUniforms.uColor.value.setHex(found.glowTint);
  }

  public getCameraPresets() {
    return TIGER_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.group) {
      this.context.scene.remove(this.group);
    }
    this.group = null;
    this.gyroGroup = null;
    this.ringMeshes = [];
    this.sentinelMesh = null;
    this.sentinelSpecs = [];
    this.pulseBeams = [];
    this.eyes = [];
    this.cloud = null;
    this.ambientCloud = null;
    this.context = null;
  }
}

export function createTigerAwakeningEffect(): EffectModule {
  return new TigerAwakeningEffect();
}
