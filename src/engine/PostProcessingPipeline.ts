import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { BloomConfig } from '../types/effect';

/**
 * 封装 EffectComposer + UnrealBloomPass + OutputPass 后处理管线。
 * 在软件光栅（SwiftShader 等）环境下自动跳过多通道后处理，回退为直接渲染，保证交互流畅。
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private enabled = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    if (!this.isSoftwareGl) {
      // 使用 HalfFloatType 保留 HDR 高动态范围亮度，避免花瓣发光高光过曝死白
      const renderTarget = new THREE.WebGLRenderTarget(
        Math.max(1, width),
        Math.max(1, height),
        {
          type: THREE.HalfFloatType,
          samples: 4,
        },
      );

      this.composer = new EffectComposer(renderer, renderTarget);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
      this.composer.setSize(Math.max(1, width), Math.max(1, height));

      const renderPass = new RenderPass(scene, camera);
      this.composer.addPass(renderPass);

      // 高亮度阈值 (0.72) 确保仅花蕊、边缘散射与水珠高光触发柔和光晕
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
        0.78,
        0.62,
        0.72,
      );
      this.composer.addPass(this.bloomPass);

      // OutputPass 统一执行 ACESFilmic 色调映射与 sRGB 色彩空间转换
      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    }
  }

  public configureBloom(config: Partial<BloomConfig>): void {
    if (config.enabled !== undefined) {
      this.enabled = config.enabled;
    }
    if (!this.bloomPass) return;
    if (config.strength !== undefined) this.bloomPass.strength = config.strength;
    if (config.radius !== undefined) this.bloomPass.radius = config.radius;
    if (config.threshold !== undefined) this.bloomPass.threshold = config.threshold;
    this.bloomPass.enabled = this.enabled;
  }

  public setSize(width: number, height: number): void {
    if (!this.composer || !this.bloomPass) return;
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(safeW, safeH);
  }

  public render(): void {
    if (this.isSoftwareGl || !this.composer || !this.enabled) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.composer?.dispose();
  }
}
