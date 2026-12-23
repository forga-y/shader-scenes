import * as THREE from 'three';
import type {
  BloomConfig,
  CameraPreset,
  SceneCueKind,
  SceneModule,
  SceneParamValue,
  TimelineSnapshot,
} from '../types/scene';
import type { GradeConfig } from '../rendering/post/createGradePass';
import { CameraController } from './CameraController';
import { detectSoftwareGl, scheduleAfterDraw } from './detectSoftwareGl';
import { DisposableRegistry } from './DisposableRegistry';
import { PostProcessingPipeline } from './PostProcessingPipeline';
import { RendererManager } from './RendererManager';
import { setupStudioLighting, type StudioRig } from './StudioLighting';
import { DEFAULT_TIMELINE_SPEC, TimelineController } from './TimelineController';

export interface EngineHostOptions {
  container: HTMLElement;
  effect: SceneModule;
  initialPresetId?: string;
  /** 注册表声明的默认参数，在 effect.init 完成后统一应用，确保 UI 与运行时一致 */
  initialParams?: Record<string, SceneParamValue>;
  /** 注册表声明的默认配色，在 effect.init 完成后统一应用 */
  initialPaletteId?: string;
  /**
   * 初始化后是否自动播放（默认 true）。滚轮叙事作品传 false：
   * 开场暂停在进度 0，由滚轮 / 触摸 / 方向键驱动时间轴；空格可切换自动播放。
   */
  autoplay?: boolean;
  onReady?: () => void;
  onError?: (err: Error) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  /** 场景发出的画面事件提示（露珠坠落 / 花瓣离枝），由上层决定交给谁发声 */
  onCue?: (kind: SceneCueKind, strength: number) => void;
}

/**
 * 共享渲染引擎宿主：负责托管任意遵循 SceneModule 契约的 3D 效果。
 * 统一调度 WebGLRenderer 生命周期、时间轴控制器、异步效果初始化、ResizeObserver、
 * 相机预设过渡、UnrealBloom 后处理管线以及场景切换时的 GPU 显存完整回收。
 */
export class EngineHost {
  private readonly container: HTMLElement;
  private readonly effect: SceneModule;
  private readonly isSoftwareGl: boolean;
  private readonly reducedMotion: boolean;
  private readonly scene: THREE.Scene;
  private readonly rendererManager: RendererManager;
  private readonly cameraController: CameraController;
  private readonly postProcessing: PostProcessingPipeline;
  private readonly studioRig: StudioRig;
  private readonly disposables: DisposableRegistry;
  private readonly timeline: TimelineController;
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver;

  private frameId = 0;
  private timerIds: number[] = [];
  private disposed = false;
  private initialized = false;

  constructor(options: EngineHostOptions) {
    this.container = options.container;
    this.effect = options.effect;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.disposables = new DisposableRegistry();
    this.timeline = new TimelineController(DEFAULT_TIMELINE_SPEC, this.reducedMotion);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050308);
    this.scene.fog = new THREE.FogExp2(0x050308, 0.032);

    this.rendererManager = new RendererManager({
      container: this.container,
      isSoftwareGl: this.isSoftwareGl,
      onContextLost: options.onContextLost,
      onContextRestored: options.onContextRestored,
    });

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.cameraController = new CameraController(
      this.rendererManager.renderer.domElement,
      width / height,
      this.isSoftwareGl,
    );

    this.studioRig = setupStudioLighting(
      this.scene,
      this.rendererManager.renderer,
      this.isSoftwareGl,
    );

    this.postProcessing = new PostProcessingPipeline(
      this.rendererManager.renderer,
      this.scene,
      this.cameraController.camera,
      width,
      height,
      this.isSoftwareGl,
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__host = this;
    }

    void this.bootstrapEffect(options);
  }

  private async bootstrapEffect(options: EngineHostOptions): Promise<void> {
    try {
      // 向效果模块注入隔离上下文（支持异步图片/SVG 点云采样初始化）
      await this.effect.init({
        scene: this.scene,
        camera: this.cameraController.camera,
        renderer: this.rendererManager.renderer,
        isSoftwareGl: this.isSoftwareGl,
        reducedMotion: this.reducedMotion,
        envMap: this.studioRig.envMap,
        disposables: {
          track: (res) => this.disposables.track(res),
          trackObject: (root) => this.disposables.trackObject(root),
          defer: (cleanup) => this.disposables.defer(cleanup),
        },
        setBloom: (cfg: Partial<BloomConfig>) => this.postProcessing.configureBloom(cfg),
        setExposure: (exp: number) => this.rendererManager.setExposure(exp),
        setGrade: (cfg: GradeConfig) => this.postProcessing.configureGrade(cfg),
        setBackground: (color: number | string) => {
          const bg = new THREE.Color(color);
          this.scene.background = bg;
          if (this.scene.fog instanceof THREE.FogExp2) {
            this.scene.fog.color.copy(bg);
          }
        },
        setFog: (color: number | string | null, density = 0.032) => {
          if (color === null) {
            this.scene.fog = null;
            return;
          }
          this.scene.fog = new THREE.FogExp2(color, density);
        },
        setLightingMood: (mood) => this.studioRig.setMood(mood),
        lighting: this.studioRig.getLights(),
        emitCue: (kind, strength = 1) => {
          options.onCue?.(kind, strength);
        },
      });

      if (this.disposed) return;

      // 配置该效果专属的时间轴时长与多幕阶段划分
      if (this.effect.getTimelineSpec) {
        this.timeline.configure(this.effect.getTimelineSpec());
      }

      // 以注册表为单一事实来源，覆盖效果内部的默认配色与参数初值
      if (options.initialPaletteId) {
        this.effect.applyPalette?.(options.initialPaletteId);
      }
      if (options.initialParams) {
        for (const [key, value] of Object.entries(options.initialParams)) {
          this.effect.setParam(key, value);
        }
      }

      const presets = this.effect.getCameraPresets();
      const initialPreset =
        presets.find((p) => p.id === options.initialPresetId) ?? presets[0];
      if (initialPreset) {
        this.cameraController.setSubjectFrame(this.effect.getSubjectFrame?.() ?? null);
        // 运镜必须在首次落位前注册，首帧即处于进度 0 对应的镜头姿态
        this.cameraController.setCameraMove(this.effect.getCameraMove?.() ?? null);
        this.cameraController.snapToPreset(initialPreset);
      }

      if (this.reducedMotion) {
        this.cameraController.setAutoDrift(false);
      }

      // 硬件 GPU 环境下提前预编译全部着色器，减少首帧交互卡顿
      if (!this.isSoftwareGl) {
        this.rendererManager.renderer.compile(this.scene, this.cameraController.camera);
      }

      this.initialized = true;
      this.clock.start();
      // 立即执行一次首帧时间轴求值，保证首帧画面与时间轴 0 时刻严格一致
      const initSnap = this.timeline.getSnapshot();
      this.effect.update(initSnap.currentTime, 0, initSnap);
      if (options.autoplay === false) {
        // 滚轮叙事：开场停在 0，由上层滚轮 / 键盘驱动；自动播放由空格开启
        this.timeline.pause();
        const pausedSnap = this.timeline.getSnapshot();
        this.effect.update(pausedSnap.currentTime, 0, pausedSnap);
      }

      options.onReady?.();
      this.startLoop();
    } catch (err) {
      if (!this.disposed) {
        options.onError?.(err instanceof Error ? err : new Error('Failed to initialize 3D effect.'));
      }
    }
  }

  public setParam(key: string, value: SceneParamValue): void {
    if (this.disposed || !this.initialized) return;
    this.effect.setParam(key, value);
    // 暂停状态下拖动滑块也立即刷新当前时间点画面
    const snap = this.timeline.getSnapshot();
    if (!snap.isPlaying) {
      this.effect.update(snap.currentTime, 0, snap);
    }
  }

  public applyPalette(paletteId: string): void {
    if (this.disposed || !this.initialized) return;
    this.effect.applyPalette?.(paletteId);
  }

  public goToCameraPreset(preset: CameraPreset): void {
    if (this.disposed) return;
    // 读取最新主体边界：如果效果调整了整体尺度，重新取景而不是让主体出画
    this.cameraController.setSubjectFrame(this.effect.getSubjectFrame?.() ?? null);
    this.cameraController.transitionToPreset(preset);
  }

  public setAutoDrift(enabled: boolean): void {
    this.cameraController.setAutoDrift(enabled);
  }

  public getCameraControlState(): { autoDrift: boolean; manualCamera: boolean } {
    return this.cameraController.getControlState();
  }

  public subscribeCameraControl(
    listener: (state: { autoDrift: boolean; manualCamera: boolean }) => void,
  ): () => void {
    return this.cameraController.subscribeControlState(listener);
  }

  /** 关闭 / 开启手动环绕（滚轮叙事关闭后滚轮与拖拽都不再接管机位） */
  public setCameraInteractive(enabled: boolean): void {
    if (this.disposed) return;
    this.cameraController.setInteractive(enabled);
  }

  // ---- 时间轴控制公开 API ----

  public subscribeTimeline(listener: (snapshot: TimelineSnapshot) => void): () => void {
    return this.timeline.subscribe(listener);
  }

  public togglePlay(): boolean {
    return this.timeline.togglePlay();
  }

  public restartTimeline(): void {
    this.timeline.restart();
    if (this.initialized) {
      const snap = this.timeline.getSnapshot();
      this.effect.update(snap.currentTime, 0, snap);
    }
  }

  public seekTimelineProgress(progress: number): void {
    this.timeline.seekByProgress(progress);
    if (this.initialized) {
      const snap = this.timeline.getSnapshot();
      this.effect.update(snap.currentTime, 0, snap);
    }
  }

  public setPlaybackRate(rate: number): void {
    this.timeline.setPlaybackRate(rate);
  }

  public setLoop(loop: boolean): void {
    this.timeline.setLoop(loop);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.cameraController.setSubjectFrame(this.effect.getSubjectFrame?.() ?? null);
    this.cameraController.setAspect(width, height);
    this.rendererManager.setSize(width, height);
    this.postProcessing.setSize(width, height);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      // 限制最大 delta，防止浏览器切后台后恢复瞬间动画突变
      const rawDelta = Math.min(this.clock.getDelta(), 0.05);
      const timelineDelta = this.timeline.advance(rawDelta);
      const snap = this.timeline.getSnapshot();

      this.effect.update(snap.currentTime, timelineDelta, snap);
      // 运镜按时间轴进度采样：播放时推进，暂停 / 拖拽进度条时定格到对应镜头姿态
      this.cameraController.update(snap.currentTime, rawDelta, snap.isPlaying, snap.progress);
      this.effect.beforeRender?.(
        this.rendererManager.renderer,
        this.scene,
        this.cameraController.camera,
      );
      this.postProcessing.render(snap.currentTime);

      // 软件光栅环境下等待 GPU 同步栅栏完成再安排下一帧，避免阻塞主线程 UI
      if (this.isSoftwareGl) {
        scheduleAfterDraw(this.rendererManager.renderer, tick, (id) => {
          this.timerIds.push(id);
        });
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  /** 按依赖逆序彻底销毁当前渲染循环、场景对象及全部 GPU 显存资源 */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.frameId);
    this.timerIds.forEach((id) => clearTimeout(id));
    this.timerIds = [];

    this.resizeObserver.disconnect();
    this.timeline.dispose();
    this.effect.dispose();
    this.disposables.disposeAll();
    this.studioRig.dispose();
    this.postProcessing.dispose();
    this.cameraController.dispose();
    this.rendererManager.dispose();
  }
}
