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
  PLUM_CAMERA_PRESETS,
  PLUM_PALETTES,
  type PlumPaletteSpec,
} from './config';
import { createPlumRainSystem, type PlumRainSystem } from './objects/PlumRainSystem';
import {
  buildPlumVaseAndBranches,
  type PlumVaseAssembly,
} from './objects/PlumVaseAndBranches';
import {
  createWaterRippleSurface,
  type WaterRippleSurface,
} from './objects/WaterRippleSurface';

const PLUM_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'bud', label: '幽枝初蕾', start: 0.0, end: 0.26 },
    { id: 'plum-rain', label: '微雨星落', start: 0.26, end: 0.66 },
    { id: 'ripple', label: '漪澜共鸣', start: 0.66, end: 0.88 },
    { id: 'calm', label: '夜静归环', start: 0.88, end: 1.0 },
  ],
};

/**
 * 07 夜梅微雨 · 落花星雨（Nocturnal Plum & Starry Rain）：
 * 吸收《夜梅微雨》与《东方静谧 - 落花星雨》两份 2D 作品的东方留白美学、
 * “初蕾 → 落花星雨 → 触水生漪 → 交互惊澜”四重动态意境，在三维空间中以
 * 玉瓷 Fresnel 花瓶、弯曲梅枝、108 朵 InstancedMesh 梅花与 GLSL 涟漪水镜实现。
 */
export class PlumRainEffect implements EffectModule {
  public readonly id = 'plum-rain';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private vaseBranches: PlumVaseAssembly | null = null;
  private rainSystem: PlumRainSystem | null = null;
  private waterSurface: WaterRippleSurface | null = null;
  private canopyLight: THREE.PointLight | null = null;
  private backdropUniforms: { uGlowColor: { value: THREE.Color } } | null = null;

  private activePalette: PlumPaletteSpec = PLUM_PALETTES[0];
  private rainIntensity = 0.85;
  private fallSpeed = 0.9;
  private rippleEnergy = 0.95;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.3 : 1.0;

    const root = new THREE.Group();
    root.name = 'plum-rain-nocturnal-scene';
    this.root = root;

    // 1. 深空星尘远景 + 东方藏青夜晕背景光幕
    const starField = createStarField(920, 18, 53);
    root.add(starField);

    this.backdropUniforms = {
      uGlowColor: { value: new THREE.Color(this.activePalette.bgGlowColor) },
    };
    const backdropMat = new THREE.ShaderMaterial({
      uniforms: this.backdropUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uGlowColor;
        varying vec2 vUv;
        void main() {
          vec2 d = vUv - vec2(0.52, 0.45);
          float r = length(d * vec2(0.85, 1.05));
          float aura = exp(-r * r * 5.2);
          gl_FragColor = vec4(uGlowColor * 1.15, aura * 0.58);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), backdropMat);
    backdrop.position.set(0, 0.3, -4.6);
    root.add(backdrop);

    // 2. 玉瓷花瓶、6 支弯曲梅枝与 108 朵微光五瓣梅花
    const vaseBranches = buildPlumVaseAndBranches(
      this.activePalette,
      context.isSoftwareGl,
    );
    this.vaseBranches = vaseBranches;
    root.add(vaseBranches.group);

    // 3. 确定性三维落花星雨与发光尾迹
    const rainSystem = createPlumRainSystem(
      vaseBranches.blossomAnchors,
      this.activePalette,
    );
    this.rainSystem = rainSystem;
    root.add(rainSystem.group);

    // 4. 夜间镜面水池（同时支持自动落花涟漪与指针点击/轻拂互动涟漪）
    const waterSurface = createWaterRippleSurface(this.activePalette);
    this.waterSurface = waterSurface;
    root.add(waterSurface.mesh);

    // 5. 梅冠柔和夜光点光源，为玉瓷瓶身提供细腻高光呼应
    const canopyLight = new THREE.PointLight(this.activePalette.blossomColorB, 1.45, 9, 2);
    canopyLight.position.set(-0.3, 1.6, 1.6);
    this.canopyLight = canopyLight;
    root.add(canopyLight);

    context.scene.add(root);
    context.disposables.trackObject(root);

    // 6. 注册画布指针交互：点击水面即刻激起清脆波纹，光标轻拂产生细微涟漪（OrbitControls 拖拽旋转时不误触）
    const dom = context.renderer.domElement;
    let lastHoverTime = 0;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      waterSurface.raycastAndSpawnRipple(
        e.clientX,
        e.clientY,
        context.camera,
        dom,
        1.25,
      );
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (context.reducedMotion || e.buttons !== 0) return;
      const now = performance.now();
      if (now - lastHoverTime < 150) return;
      lastHoverTime = now;
      waterSurface.raycastAndSpawnRipple(
        e.clientX,
        e.clientY,
        context.camera,
        dom,
        0.52,
      );
    };

    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    context.disposables.defer(() => {
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointermove', handlePointerMove);
    });

    context.setBloom({
      enabled: true,
      strength: 0.46,
      radius: 0.44,
      threshold: 0.84,
    });
    context.setExposure(1.0);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return PLUM_TIMELINE_SPEC;
  }

  public update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void {
    if (!this.vaseBranches || !this.rainSystem || !this.waterSurface) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;

    // 第二幕与第三幕之间叠加柔和星雨与水漪共振高潮
    const rainBell = phaseBell(progress, 0.24, 0.72);
    const rippleSurge = phaseBell(progress, 0.62, 0.9);
    const effectiveIntensity =
      this.rainIntensity * lerp(0.58, 1.0, rainBell * 0.75 + 0.25);

    this.vaseBranches.update(elapsed * this.motionFactor, progress, isLoop);

    const autoImpulses = this.rainSystem.update(
      elapsed,
      effectiveIntensity,
      this.fallSpeed * (0.65 + 0.35 * this.motionFactor),
      this.rippleEnergy,
      rippleSurge,
    );

    this.waterSurface.update(elapsed, delta, autoImpulses, this.rippleEnergy);

    if (this.canopyLight) {
      this.canopyLight.intensity = 1.25 + rippleSurge * 0.55 + Math.sin(elapsed * 1.8) * 0.15;
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'rainIntensity':
        this.rainIntensity = value;
        break;
      case 'fallSpeed':
        this.fallSpeed = value;
        break;
      case 'rippleEnergy':
        this.rippleEnergy = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = PLUM_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.vaseBranches?.applyPalette(found);
    this.rainSystem?.applyPalette(found);
    this.waterSurface?.applyPalette(found);
    this.canopyLight?.color.setHex(found.blossomColorB);
    this.backdropUniforms?.uGlowColor.value.setHex(found.bgGlowColor);
  }

  public getCameraPresets() {
    return PLUM_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.vaseBranches = null;
    this.rainSystem = null;
    this.waterSurface = null;
    this.canopyLight = null;
    this.backdropUniforms = null;
    this.context = null;
  }
}

export function createPlumRainEffect(): EffectModule {
  return new PlumRainEffect();
}
