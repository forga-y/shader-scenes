import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { applyGradeConfig, createGradePass, type GradeConfig } from '../rendering/post/createGradePass';
import type { BloomConfig } from '../types/scene';

/**
 * 封装 EffectComposer + UnrealBloomPass + OutputPass + GradePass 后处理管线。
 * 在软件光栅（SwiftShader 等）环境下自动跳过多通道后处理，回退为直接渲染，保证交互流畅。
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private enabled = true;
  /** 场景侧（旧版 three 语义）的泛光强度；写入 pass 时按 r187 合成公式换算。 */
  private legacyBloomStrength = 0.78;

  /**
   * three r187 重写了 UnrealBloomPass 的合成：旧版是 alpha 调制的加色叠加，
   * 实际增益约为 `3·strength²`（与 radius 无关）；新版改为预乘加色并乘 3 做“兼容”，
   * 增益变成 `3·strength`，只有 strength=1 时与旧版相等，低强度时明显更亮更晕。
   * 各场景的泛光参数都按旧版观感调过，这里保持场景侧接口不变，写入时换算成等价强度
   * `strength²`（实测 0.5→0.25、0.68→0.4624、0.78→0.6084 的亮度与旧版误差 <3%）。
   */
  private static toR187BloomStrength(legacyStrength: number): number {
    return legacyStrength * legacyStrength;
  }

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
        PostProcessingPipeline.toR187BloomStrength(this.legacyBloomStrength),
        0.62,
        0.72,
      );
      this.composer.addPass(this.bloomPass);

      // OutputPass 统一执行 ACESFilmic 色调映射与 sRGB 色彩空间转换
      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);

      // 最终调色在显示空间执行：暗角 / 分离色调 / 抬黑 / 颗粒
      this.gradePass = createGradePass();
      this.composer.addPass(this.gradePass);
    }
  }

  public configureBloom(config: Partial<BloomConfig>): void {
    if (config.enabled !== undefined) {
      this.enabled = config.enabled;
    }
    if (!this.bloomPass) return;
    if (config.strength !== undefined) {
      this.legacyBloomStrength = config.strength;
      this.bloomPass.strength = PostProcessingPipeline.toR187BloomStrength(config.strength);
    }
    if (config.radius !== undefined) this.bloomPass.radius = config.radius;
    if (config.threshold !== undefined) this.bloomPass.threshold = config.threshold;
    this.bloomPass.enabled = this.enabled;
  }

  public configureGrade(config: GradeConfig): void {
    if (!this.gradePass) return;
    applyGradeConfig(this.gradePass, config);
  }

  public setSize(width: number, height: number): void {
    if (!this.composer || !this.bloomPass) return;
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(safeW, safeH);
    if (this.gradePass) {
      this.gradePass.uniforms.uAspect.value = safeW / safeH;
    }
  }

  public render(elapsed = 0): void {
    if (this.isSoftwareGl || !this.composer || !this.enabled) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = elapsed;
    }
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.gradePass?.dispose();
    this.composer?.dispose();
  }
}
