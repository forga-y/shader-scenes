import * as THREE from 'three';

export interface RendererOptions {
  container: HTMLElement;
  isSoftwareGl: boolean;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

/**
 * Manages the WebGLRenderer lifecycle, ACESFilmic tone mapping,
 * sRGB color pipeline, and resize synchronization.
 */
export class RendererManager {
  public readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly isSoftwareGl: boolean;
  private readonly handleLost: (e: Event) => void;
  private readonly handleRestored: () => void;

  constructor(options: RendererOptions) {
    this.container = options.container;
    this.isSoftwareGl = options.isSoftwareGl;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // 在高分屏上将 DPR 上限控制在 1.65，兼顾视网膜锐度与全屏 Bloom 帧率预算
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.65));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.container.appendChild(this.renderer.domElement);

    this.handleLost = (event: Event) => {
      event.preventDefault();
      options.onContextLost?.();
    };
    this.handleRestored = () => {
      options.onContextRestored?.();
    };

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleRestored);
  }

  public setSize(width: number, height: number): void {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.65));
    this.renderer.setSize(safeWidth, safeHeight);
  }

  public setExposure(exposure: number): void {
    this.renderer.toneMappingExposure = exposure;
  }

  public dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleRestored);
    this.renderer.dispose();
    // 主动释放 WebGL 上下文，避免频繁切换效果时耗尽浏览器上下文配额
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
