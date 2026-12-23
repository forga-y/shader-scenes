import type * as THREE from 'three';
import type { GradeConfig } from '../rendering/post/createGradePass';

export type SceneCategory = 'botanical' | 'shader' | 'optics' | 'particles';

/** 视口内画布上的指针语言：与作品材质/运动气质同源，不喧宾夺主 */
export type SceneCursorVariant = 'ember' | 'petal' | 'ripple' | 'spark' | 'wave';

export interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  /**
   * 画布比例变化时的取景策略：
   * contain = 至少完整容纳主体（会拉远相机，不缩放物体）；
   * none = 保持预设机位，适合刻意的微距或局部裁切。
   */
  framing?: 'contain' | 'none';
  /** 可选的主体取景覆盖；用于同一作品的全株视图或局部视图 */
  subjectFrame?: SubjectFrame;
  /**
   * framing: 'none' 预设的相机距离范围（世界单位）；省略时沿用引擎默认值。
   * 微距预设可把 minDistance 降到 1.8 以下，全景预设可把 maxDistance 提到 16 以上。
   */
  minDistance?: number;
  maxDistance?: number;
}

/**
 * 手动环绕约束：用户拖拽旋转 / 滚轮缩放时，相机绕哪个点转、俯仰能到多低多高。
 * 滚轮只改变距离、保持当前观察角度；不随距离强行抬升俯仰，否则「拉远」会被误做成「切鸟瞰」。
 *
 * 取景注视点（`target`）是导演构图看向的地方，不一定在主体几何中心；
 * 大地景（如四面环海的孤岛）声明 `orbit` 后，手动操作会绕主体中心旋转，
 * 否则岛会绕着画面一侧公转、拉远时滑出画面。
 */
export interface OrbitFrame {
  /** 旋转中心（世界坐标）：通常是主体的几何中心 */
  target: [number, number, number];
  /** 俯仰下限（度）：负值允许镜头低于旋转中心；恒定，不随缩放距离变化 */
  minElevation: number;
  /** 俯仰上限（度）：90 为正顶视；竖直薄片主体（草叶）俯视会侧对镜头，应留出余量 */
  maxElevation: number;
}

/**
 * 效果主体取景框：由效果声明“观众应该看到什么”，
 * 相机据此按画布宽高比自适应距离，而不是缩放在世界中的物体。
 */
export interface SubjectFrame {
  target: [number, number, number];
  /** 主体横向半宽（世界单位） */
  halfWidth: number;
  /** 主体纵向半高；省略时使用 halfWidth */
  halfHeight?: number;
  /** 取景留白系数，1 为紧贴边界，建议 1.03–1.15 */
  padding?: number;
  /** 手动拉远上限 = 基准距离 × 该系数（默认 1.28）；大场景孤岛可调高以俯瞰全貌 */
  maxDistanceScale?: number;
  /** 手动环绕约束（仅横竖屏共用，不随 portrait 覆盖） */
  orbit?: OrbitFrame;
  /**
   * 竖屏（宽高比 < 1）专用取景；省略时与横屏共用同一框。
   *
   * 横屏受纵向限制、竖屏受横向限制，同一个框在两种比例下会得到完全不同的构图。
   * 竖屏往往值得把主体上移、让茎叶进入画面，而不是把主体缩在正中。
   */
  portrait?: Omit<SubjectFrame, 'portrait'>;
}

export interface ScenePalette {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch?: string;
}

export type SceneParamValue = number | string | boolean;

export interface SceneSliderParam {
  type: 'range';
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface SceneToggleParam {
  type: 'toggle';
  key: string;
  label: string;
  defaultValue: boolean;
}

export type SceneParamSchema = SceneSliderParam | SceneToggleParam;

export interface BloomConfig {
  enabled: boolean;
  strength: number;
  radius: number;
  threshold: number;
}

/** 时间轴分段幕次定义（区间使用 0..1 归一化进度） */
export interface TimelinePhase {
  id: string;
  label: string;
  start: number;
  end: number;
}

/** 单个效果声明的时间轴总时长与阶段划分 */
export interface SceneTimelineSpec {
  duration: number;
  phases: TimelinePhase[];
}

/** 每帧传递给效果模块及 UI 订阅器的只读时间轴快照 */
export interface TimelineSnapshot {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  progress: number;
  loop: boolean;
  playbackRate: number;
  activePhaseId: string;
  activePhaseLabel: string;
  phases: TimelinePhase[];
}

export type LightingMood =
  | 'studio-warm'
  | 'nocturnal-cool'
  | 'neutral-gallery'
  | 'abyssal-minimal'
  | 'velvet-nocturnal'
  | 'ink-dawn';

/**
 * 运镜关键帧：所有通道都是相对「预设基准机位」的偏移量，而不是绝对坐标。
 *
 * 这样同一个运镜可以叠加到任意机位预设上（经典视角 / 微距 / 俯视 / 剪影 / 植株），
 * 每个预设保留自己的取景与构图，只是多了专业摄影机的运动：
 * 推拉（dolly）、环绕（orbit）、升降（elevation）、变焦（zoom）、荷兰角（roll）、
 * 以及注视点偏移（target）。
 *
 * 约定：`keys` 按 `at` 升序；循环运镜应在 0 与 1 处给出相同通道值，
 * 插值器用周期三次 Hermite（Catmull-Rom 切线），首尾位置与速度都连续。
 */
export interface CameraMoveKey {
  /** 归一化时间轴进度 0..1 */
  at: number;
  /** 推拉：机位距离倍率（<1 推近，>1 拉远；同时改变透视与视差） */
  dolly?: number;
  /** 环绕：方位角偏移（度；正值绕主体向右转） */
  orbit?: number;
  /** 升降：俯仰角偏移（度；正值抬高机位、更俯视） */
  elevation?: number;
  /** 注视点偏移（世界单位，相对预设注视点） */
  target?: [number, number, number];
  /** 变焦：视场角倍率（<1 长焦收窄、背景压缩，>1 广角） */
  zoom?: number;
  /** 荷兰角：画面绕视轴旋转（度；±1–2° 的轻微倾斜） */
  roll?: number;
}

/**
 * 次级呼吸运动：整数周期的正弦叠加在关键帧之上，让画面始终有「手持稳定器」的微动，
 * 不会在关键帧附近出现完全静止的死区。`cycles` 必须为整数，循环才无缝。
 */
export interface CameraMoveBreathe {
  cycles?: number;
  phase?: number;
  /** 相对 dolly 的振幅（如 0.006 = ±0.6% 距离） */
  dolly?: number;
  /** 方位角振幅（度） */
  orbit?: number;
  /** 俯仰角振幅（度） */
  elevation?: number;
  /** 画面旋转振幅（度） */
  roll?: number;
}

/**
 * 镜头内时间缓动：在关键帧样条采样之前重映射镜头局部时间。
 * 样条两端切线已为零（镜头起停自然减速），缓动只用来改变镜头内部的节奏：
 * - linear 匀速推进；in 慢起快收（蓄力）；out 快起慢收（滑行）；inOut 更柔的起停。
 */
export type CameraShotEase = 'linear' | 'in' | 'out' | 'inOut';

/**
 * 一个镜头（分镜）：在归一化区间 [from, to) 内使用自己的一组关键帧。
 *
 * 与连续运镜（`CameraMove.keys`）的区别：
 * - 关键帧 `at` 是**镜头内局部进度** 0..1，而不是全片进度；
 * - 相邻镜头在边界处**硬切**（相机直接落位，不做阻尼），像剪辑台上的镜头切换；
 * - 每个镜头可以有自己的缓动与呼吸，因此可以在一段 30 秒的片子里组合
 *   大远景推近、微距滑轨、跟拍升降、环绕、俯视、变焦（推拉变焦）等不同镜头语言。
 */
export interface CameraShot {
  /** 镜头标识（调试 / 文档用） */
  id?: string;
  /** 归一化起点（含） */
  from: number;
  /** 归一化终点（不含；最后一个镜头含终点） */
  to: number;
  /** 镜头内关键帧，按 `at` 升序；缺 0 / 1 时由引擎用首尾帧补齐 */
  keys: CameraMoveKey[];
  /** 镜头内时间缓动，默认 linear（样条自身已含起停缓动） */
  ease?: CameraShotEase;
  /** 镜头专属呼吸；省略时沿用 CameraMove.breathe，传 null 关闭 */
  breathe?: CameraMoveBreathe | null;
}

/**
 * 一段循环运镜（导演的镜头设计）。
 *
 * 两种写法二选一：
 * - `keys`：一条连续的循环样条（周期三次 Hermite，首尾位置与速度连续）；
 * - `shots`：一组硬切的分镜镜头，每个镜头内部是一条起停柔和的样条。
 * 两者都存在时以 `shots` 为准。`breathe` 是叠加在所有镜头之上的手持稳定器微动。
 */
export interface CameraMove {
  keys?: CameraMoveKey[];
  shots?: CameraShot[];
  breathe?: CameraMoveBreathe;
  /**
   * 运镜是否随进度循环（默认 true）。
   * 单次叙事作品（如 60s 一次播完并定格）设为 false：进度按 [0,1] 钳制、
   * 关键帧按单程样条编译（两端零切线），progress = 1 采样末键而不是回绕到首键。
   */
  loop?: boolean;
}

/**
 * 画面事件向声音层发出的抽象提示。
 * 场景只描述「发生了什么」（露珠坠落 / 花瓣离枝 / 清音），
 * 由引擎宿主转交给音频层决定怎么发声——场景不 import 任何音频模块。
 */
export type SceneCueKind = 'dew' | 'petal' | 'chime';

/** 引擎注入给单个效果模块的隔离上下文，封装场景、相机、无障碍降噪与显存托管能力 */
export interface SceneContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** 是否处于无硬件加速的软件光栅环境（如 SwiftShader），用于决定是否关闭多通道开销 */
  isSoftwareGl: boolean;
  /**
   * 共享环境贴图（PMREM）。
   *
   * 注意 three.js 的规则：材质只写 `envMapIntensity`、不设 `material.envMap` 时，
   * 该值会被 `scene.environmentIntensity` 覆盖。需要独立控制反射强度的材质
   * （如水珠）必须显式拿到这张贴图并赋给 `material.envMap`。
   */
  envMap: THREE.Texture;
  /** 系统是否开启减弱动态效果偏好，效果模块应据此收束呼吸/旋转幅度 */
  reducedMotion: boolean;
  /** 显存与通用资源托管器：支持自动追踪 Object3D 与任意自定义 defer 清理栈 */
  disposables: {
    track<T extends { dispose: () => void }>(resource: T): T;
    trackObject(root: THREE.Object3D): void;
    defer(cleanup: () => void): void;
  };
  setBloom(config: Partial<BloomConfig>): void;
  setExposure(exposure: number): void;
  /** 调整最终调色（暗角 / 分离色调 / 抬黑 / 颗粒）；在显示空间执行 */
  setGrade(config: GradeConfig): void;
  /** 动态调整当前场景背景色（默认同步雾效基色） */
  setBackground(color: number | string): void;
  /** 动态调整或关闭当前场景指数雾效 */
  setFog(color: number | string | null, density?: number): void;
  /** 切换共享三点布光情绪基调，避免暖粉补光染色冷色调粒子特效 */
  setLightingMood(mood: LightingMood): void;
  /** 向声音层发出画面事件提示（露珠坠落、花瓣离枝等）；未接入音频时为空操作 */
  emitCue(kind: SceneCueKind, strength?: number): void;
  /**
   * 共享三点布光的只读快照。
   * 次表面散射、透光与边缘光需要真实的光向与光色；写死方向会在相机转动时失效。
   */
  lighting: {
    /** 表面 → 主光方向（世界空间，已归一化） */
    keyDirection: THREE.Vector3;
    /** 表面 → 轮廓光方向 */
    rimDirection: THREE.Vector3;
    keyColor: THREE.Color;
    rimColor: THREE.Color;
  };
}

/** 所有可插拔 3D / Shader 效果必须实现的标准生命周期接口（支持异步资源采样与时间轴编排） */
export interface SceneModule {
  readonly id: string;
  /** 初始化场景对象、异步采样点云、灯光增量与默认后处理参数 */
  init(context: SceneContext): Promise<void> | void;
  /** 声明该效果的时间轴时长与分镜阶段（可选，未声明时使用引擎默认 12s 周期） */
  getTimelineSpec?(): SceneTimelineSpec;
  /** 声明主体取景框（可选）；返回后由共享相机按画布比例自动取景 */
  getSubjectFrame?(): SubjectFrame;
  /** 声明本作品的循环运镜（可选）；省略时保持原有的轻微呼吸漂移 */
  getCameraMove?(): CameraMove | null;
  /** 每帧渲染回调（elapsed 为时间轴当前秒数，delta 为步进间隔，timeline 提供阶段与归一化进度） */
  update(elapsed: number, delta: number, timeline?: TimelineSnapshot): void;
  /**
   * 相机更新后、主渲染前的可选钩子。用于离轴镜像捕获等需要「本帧最终机位」的
   * 离屏渲染；禁止在这里改时间轴或场景结构。
   */
  beforeRender?(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /** 响应底部控制栏的实时参数变更 */
  setParam(key: string, value: SceneParamValue): void;
  /** 响应光影配色方案切换（可选） */
  applyPalette?(paletteId: string): void;
  getCameraPresets(): CameraPreset[];
  /** 从场景移除根节点并置空引用 */
  dispose(): void;
}

export interface ScenePromptSection {
  label: string;
  content: string;
}

/** 可复制的专业生成提示词：供后续 Skill / 生成式流程保持视觉与工程约束一致 */
export interface ScenePromptSpec {
  version: string;
  summary: string;
  sections: ScenePromptSection[];
  constraints: string[];
}

/** 作品详情页的深度内容：创作陈述与生成提示词由注册表统一托管 */
export interface SceneDetail {
  statement: string[];
  prompt: ScenePromptSpec;
}

/**
 * 滚轮叙事的节奏配置（可选）。省略时按作品时长自适应：
 * 滚轮 40px = 1s（100px ≈ 2.5s）、触摸全片像素为滚轮的 5/6、单次输入上限 5%、
 * 指数平滑收敛速率 7/s。仅在需要明显更快/更慢的阅读节奏时覆盖。
 */
export interface SceneScrollConfig {
  /** 走完全片所需的滚轮像素总数；省略时 = 时长(秒) × 40 */
  pixelsPerFilm?: number;
  /** 触摸拖动走完全片所需像素数；省略时 = pixelsPerFilm × 5/6 */
  touchPixelsPerFilm?: number;
  /** 单次滚轮/触摸事件最多推进的进度比例（默认 0.05） */
  maxStep?: number;
  /** 指数平滑收敛速率（1/s，默认 7；越大停得越快，越小越拖沓） */
  smoothRate?: number;
}

/** 通用入口注册条目：驱动画廊、详情页、控制栏生成与动态分包加载 */
export interface SceneRegistryEntry {
  id: string;
  indexLabel: string;
  title: string;
  subtitle: string;
  category: SceneCategory;
  categoryLabel: string;
  year: string;
  techStack: string[];
  coverImage: string;
  /** 画布上的专属指针效果；省略时使用 ember */
  cursor?: SceneCursorVariant;
  /** 首页精选大图上的效果规格短句（可选，仅用于门户展示） */
  coverCaption?: string;
  description: string;
  highlights: string[];
  detail: SceneDetail;
  palettes: ScenePalette[];
  defaultPaletteId: string;
  params: SceneParamSchema[];
  defaultCameraPresetId: string;
  /**
   * 叙事交互模式：
   * - 省略 = 播放条模式（时间轴自动播放，底部播放条可拖拽 / 倍速 / 循环）；
   * - 'scroll' = 滚轮叙事（开场暂停在 0，滚轮 / 触摸 / 方向键驱动时间轴进度，
   *   空格切换自动播放，底部只保留极简指示器）。
   */
  interaction?: 'scroll';
  /** 滚轮叙事指示器的作品标识（如 'FROSTBORN'），省略时使用标题 */
  scrollTitle?: string;
  /** 滚轮叙事节奏覆盖（可选；缺省按时长自适应，见 SceneScrollConfig） */
  scrollConfig?: SceneScrollConfig;
  load: () => Promise<SceneModule>;
}
