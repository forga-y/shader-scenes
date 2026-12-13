import * as THREE from 'three';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { TAU, easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { SILK_CAMERA_PRESETS, SILK_PALETTES, type SilkPaletteSpec } from './config';

const SILK_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 10,
  phases: [
    { id: 'unfold', label: '织光舒展', start: 0.0, end: 0.22 },
    { id: 'tide', label: '潮汐行波', start: 0.22, end: 0.68 },
    { id: 'crest', label: '虹彩共振', start: 0.68, end: 0.88 },
    { id: 'calm', label: '抚平回环', start: 0.88, end: 1.0 },
  ],
};

export class SilkWaveEffect implements EffectModule {
  public readonly id = 'silk-wave';

  private context: EffectContext | null = null;
  private ribbonGroup: THREE.Group | null = null;
  private material: THREE.MeshPhysicalMaterial | null = null;
  private activePalette: SilkPaletteSpec = SILK_PALETTES[0];
  private baseWaveAmp = 0.72;
  private uniforms = {
    uTime: { value: 0 },
    uWaveAmp: { value: 0.72 },
    uFlowSpeed: { value: 0.9 },
    uGlowColor: { value: new THREE.Color(SILK_PALETTES[0].emissiveColor) },
  };

  public init(context: EffectContext): void {
    this.context = context;
    this.ribbonGroup = new THREE.Group();

    const geo = new THREE.PlaneGeometry(7.2, 3.0, 140, 64);

    this.material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.activePalette.primaryColor),
      roughness: 0.24,
      metalness: 0.15,
      iridescence: 1.0,
      iridescenceIOR: 1.42,
      iridescenceThicknessRange: [180, 620],
      sheen: 1.0,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color(this.activePalette.sheenColor),
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
      side: THREE.DoubleSide,
    });

    this.material.customProgramCacheKey = () => 'silk-wave-v1';
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);

      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uWaveAmp;
        uniform float uFlowSpeed;
        varying vec2 vSilkUv;
        ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vSilkUv = uv;
        float t = uTime * uFlowSpeed;
        float wave1 = sin(transformed.x * 1.15 + t * 1.2) * cos(transformed.y * 1.6 - t * 0.7);
        float wave2 = sin(transformed.x * 2.4 - t * 1.6 + transformed.y * 1.3) * 0.42;
        float twist = sin(transformed.x * 0.65 + t * 0.5) * 0.85;
        transformed.z += (wave1 + wave2) * uWaveAmp;
        transformed.y += sin(transformed.x * 0.8 + t) * 0.35 * uWaveAmp + twist * uv.y * 0.25;
        `,
      );

      shader.fragmentShader =
        `
        uniform vec3 uGlowColor;
        varying vec2 vSilkUv;
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        vec3 vDir = normalize(vViewPosition);
        float rim = pow(1.0 - abs(dot(normalize(normal), vDir)), 2.5);
        float edgeMask = smoothstep(0.32, 0.5, abs(vSilkUv.y - 0.5));
        totalEmissiveRadiance += uGlowColor * (rim * 0.95 + edgeMask * 0.38);
        `,
      );
    };

    const ribbonA = new THREE.Mesh(geo, this.material);
    ribbonA.rotation.x = -0.38;
    ribbonA.rotation.z = 0.12;
    this.ribbonGroup.add(ribbonA);

    const ribbonB = new THREE.Mesh(geo, this.material);
    ribbonB.scale.set(0.84, 0.7, 0.84);
    ribbonB.position.set(0, -0.35, -0.65);
    ribbonB.rotation.set(0.32, 0.25, -0.18);
    this.ribbonGroup.add(ribbonB);

    context.scene.add(this.ribbonGroup);
    context.disposables.trackObject(this.ribbonGroup);

    context.setBloom({
      enabled: true,
      strength: 0.68,
      radius: 0.65,
      threshold: 0.75,
    });
    context.setExposure(1.08);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return SILK_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    const progress = timeline ? timeline.progress : (elapsed % 10) / 10;
    const isLoop = timeline ? timeline.loop : true;

    let ampEnvelope = 1.0;
    if (progress < 0.22) {
      ampEnvelope = lerp(0.25, 1.0, easeOutCubic(progress / 0.22));
    } else if (isLoop && progress > 0.88) {
      ampEnvelope = lerp(1.0, 0.25, easeInOutCubic((progress - 0.88) / 0.12));
    }
    const surge = phaseBell(progress, 0.68, 0.88);

    this.uniforms.uTime.value = elapsed;
    this.uniforms.uWaveAmp.value = this.baseWaveAmp * (ampEnvelope + surge * 0.28);

    if (this.ribbonGroup) {
      this.ribbonGroup.rotation.y = Math.sin(progress * TAU) * 0.24;
      this.ribbonGroup.rotation.x = Math.cos(progress * TAU) * 0.05;
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'waveAmplitude':
        this.baseWaveAmp = value;
        this.uniforms.uWaveAmp.value = value;
        break;
      case 'flowSpeed':
        this.uniforms.uFlowSpeed.value = value;
        break;
      case 'iridescence':
        if (this.material) this.material.iridescence = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = SILK_PALETTES.find((p) => p.id === paletteId);
    if (!found || !this.material) return;
    this.activePalette = found;
    this.material.color.set(found.primaryColor);
    this.material.sheenColor.set(found.sheenColor);
    this.uniforms.uGlowColor.value.set(found.emissiveColor);
  }

  public getCameraPresets() {
    return SILK_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.ribbonGroup) {
      this.context.scene.remove(this.ribbonGroup);
    }
    this.ribbonGroup = null;
    this.material = null;
    this.context = null;
  }
}

export function createSilkWaveEffect(): EffectModule {
  return new SilkWaveEffect();
}
