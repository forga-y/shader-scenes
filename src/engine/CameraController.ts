import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraMove, CameraPreset, SubjectFrame } from '../types/scene';
import {
  createCameraMoveSample,
  createCameraMoveSampler,
  type CameraMoveSample,
  type CameraMoveSampler,
} from './cameraMove';

const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _posePos = new THREE.Vector3();
const _poseTarget = new THREE.Vector3();
const DEFAULT_MAX_DISTANCE = 16;
const DEFAULT_FOV = 42;
/** 推近时允许的最小机位距离：需要容纳微距预设 + 运镜 dolly 0.82 */
const MIN_DISTANCE = 1.8;
/** 未声明 orbit 时的全局俯仰范围（极角，自 +Y 轴起算）：约 -39.6° … +81.4° */
const DEFAULT_MIN_POLAR = 0.15;
const DEFAULT_MAX_POLAR = Math.PI * 0.72;
/** 手动环绕接管后注视点滑向主体中心的速率（1/s）与俯仰下限过渡时长（s） */
const ORBIT_TARGET_RATE = 5;
const ORBIT_FLOOR_RAMP = 2.6;

/**
 * Manages PerspectiveCamera, OrbitControls, cinematic camera choreography,
 * damped preset transitions, and subject-aware responsive framing.
 *
 * 三层运动，逐层叠加：
 * 1. **基准机位**：预设（经典 / 微距 / 俯视 / 剪影 / 植株）按画布比例解析出的构图；
 * 2. **导演运镜**：场景通过 `getCameraMove()` 声明的循环关键帧（推拉 / 环绕 / 升降 /
 *    变焦 / 荷兰角 / 注视点偏移），以相对基准的偏移量叠加，随播放进度推进；
 * 3. **次级呼吸**：运镜自带的整数周期微动，以及未声明运镜的场景沿用的轻微正弦漂移。
 *
 * 关键原则：画布比例变化时调整相机距离，而不是缩放在世界中的物体。
 * 这样光照、景深、Bloom 与交互尺度都保持稳定。
 *
 * 用户一旦拖拽或滚轮缩放，运镜立即让位给手动控制（`manualCamera`），同时关闭
 * `autoDrift` 并通知订阅者同步 UI 的「自动运镜」开关；再次打开开关即从当前位置
 * 平滑滑回导演运镜轨迹。暂停时运镜冻结在当前进度对应的姿态，便于检视。
 */
export interface CameraControlState {
  autoDrift: boolean;
  manualCamera: boolean;
}

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private readonly isSoftwareGl: boolean;
  private isTransitioning = false;
  private autoDrift = true;
  private userInteracting = false;
  private manualCamera = false;
  private subjectFrame: SubjectFrame | null = null;
  private activePreset: CameraPreset | null = null;

  // 手动环绕（subjectFrame.orbit）：绕主体中心旋转，俯仰只受固定上下限约束
  private readonly orbitTarget = new THREE.Vector3();
  private hasOrbit = false;
  /** 接管瞬间的镜头俯仰（度）：注视点收敛后从它平滑过渡到环绕俯仰下限，避免第一帧跳变 */
  private orbitEntryElevation = 0;
  private orbitFloorBlend = 0;
  /** 注视点是否已滑到主体中心；未收敛前沿用全局极角，避免缩放误抬相机 */
  private orbitLimitsActive = false;

  // 基准机位（预设解析结果）的球坐标缓存：运镜在它之上叠加偏移
  private readonly basePos = new THREE.Vector3(0, 3.6, 7.6);
  private readonly baseTarget = new THREE.Vector3(0, 0.35, 0);
  private baseDistance = 8;
  private baseAzimuth = 0;
  private baseElevation = 0.3;
  private baseFov = DEFAULT_FOV;
  /** contain 预设下主体完整入画所需的最短距离；运镜推近也不得越过它 */
  private containMinDistance = 0;

  // 运镜
  private moveSampler: CameraMoveSampler | null = null;
  private readonly moveSample: CameraMoveSample = createCameraMoveSample();
  private roll = 0;
  private lastAppliedFov = DEFAULT_FOV;
  /** 上一帧采样到的镜头编号；变化即一次分镜硬切（-1 表示尚未进入运镜） */
  private lastShotIndex = -1;

  private readonly onControlStart: () => void;
  private readonly onControlEnd: () => void;
  private readonly controlStateListeners = new Set<(state: CameraControlState) => void>();

  constructor(domElement: HTMLElement, aspect: number, isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    // 远裁面 400：夜景的"远天"（星壳 / 远岸 / 月亮）需要百米量级的纵深；
    // 近裁面保持 0.1，主体在 10–20 单位内，深度精度不受影响。
    this.camera = new THREE.PerspectiveCamera(DEFAULT_FOV, Math.max(0.1, aspect), 0.1, 400);
    this.camera.position.copy(this.basePos);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
    this.controls.maxPolarAngle = DEFAULT_MAX_POLAR;
    this.controls.minPolarAngle = DEFAULT_MIN_POLAR;
    this.controls.target.set(0, 0.35, 0);

    // 用户开始拖拽或滚轮缩放时，立即中止预设镜头动画，并停止自动运镜与重新取景
    this.onControlStart = () => {
      this.isTransitioning = false;
      this.userInteracting = true;
      // 自由旋转 / 缩放是通用规范：拖拽或滚轮一旦开始，导演运镜与自动漂移立即让位，
      // 开关状态同步变为「自动运镜 · 关」（旧版内部接管了但 UI 仍显示「开」，要点两次才回来）。
      this.autoDrift = false;
      if (!this.manualCamera && this.hasOrbit) {
        // 注视点滑向岛心期间不启用环绕俯仰约束：旧注视点算出的极角会被误判越界，
        // OrbitControls 第一帧就把相机抬升。收敛后再以当时的真实俯仰作为过渡起点。
        this.orbitLimitsActive = false;
        this.orbitFloorBlend = 0;
      }
      this.manualCamera = true;
      this.lastShotIndex = -1;
      this.emitControlState();
    };
    this.onControlEnd = () => {
      this.userInteracting = false;
    };

    this.controls.addEventListener('start', this.onControlStart);
    this.controls.addEventListener('end', this.onControlEnd);
    this.controls.update();
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__camCtl = this;
    }
  }

  /** 由效果声明主体边界；未声明时保持旧的固定机位行为 */
  public setSubjectFrame(frame: SubjectFrame | null): void {
    this.subjectFrame = frame;
    const orbit = frame?.orbit;
    this.hasOrbit = Boolean(orbit);
    if (orbit) this.orbitTarget.set(orbit.target[0], orbit.target[1], orbit.target[2]);
    else this.resetOrbitLimits();
  }

  /** 由效果声明循环运镜；传 null 恢复原有的轻微呼吸漂移 */
  public setCameraMove(move: CameraMove | null): void {
    const hasKeys = Boolean(move && ((move.shots && move.shots.length > 0) || (move.keys && move.keys.length > 0)));
    this.moveSampler = hasKeys && move ? createCameraMoveSampler(move) : null;
    this.roll = 0;
    this.isTransitioning = false;
    this.lastShotIndex = -1;
  }

  public setAutoDrift(enabled: boolean): void {
    // 手动滚轮 / 拖拽会让 manualCamera=true；即便 autoDrift 仍为 true，显式调用
    // setAutoDrift(true) 也要能退出手动接管并平滑滑回导演轨迹（旧版开了也回不来）。
    if (this.autoDrift === enabled && !(enabled && this.manualCamera)) return;
    this.autoDrift = enabled;
    // 重新开启运镜时从当前位置平滑滑回运镜轨迹，而不是瞬移。
    // 重置镜头编号：恢复运镜的第一帧不按"硬切"处理，交给阻尼过渡。
    this.lastShotIndex = -1;
    if (enabled) {
      this.manualCamera = false;
      this.isTransitioning = Boolean(this.moveSampler);
    } else {
      this.isTransitioning = false;
    }
    this.emitControlState();
  }

  public getControlState(): CameraControlState {
    return { autoDrift: this.autoDrift, manualCamera: this.manualCamera };
  }

  public subscribeControlState(listener: (state: CameraControlState) => void): () => void {
    this.controlStateListeners.add(listener);
    return () => {
      this.controlStateListeners.delete(listener);
    };
  }

  private emitControlState(): void {
    if (this.controlStateListeners.size === 0) return;
    const state = this.getControlState();
    for (const listener of this.controlStateListeners) listener(state);
  }

  /**
   * 手动环绕总开关。滚轮叙事等由导演机位完全驱动的作品关闭它：
   * 滚轮留给时间轴，拖拽不再抢走机位；重新开启后运镜从当前进度继续。
   */
  public setInteractive(enabled: boolean): void {
    this.controls.enabled = enabled;
    if (!enabled) {
      this.userInteracting = false;
      this.manualCamera = false;
      this.isTransitioning = false;
      this.lastShotIndex = -1;
      this.emitControlState();
    }
  }

  public snapToPreset(preset: CameraPreset): void {
    this.activePreset = preset;
    this.refreshBase();
    this.isTransitioning = false;
    this.manualCamera = false;
    this.orbitFloorBlend = 0;
    this.orbitLimitsActive = false;
    this.resetOrbitLimits();
    this.camera.position.copy(this.basePos);
    this.controls.target.copy(this.baseTarget);
    this.applyFov(this.baseFov);
    this.roll = 0;
    this.lastShotIndex = -1;
    this.controls.update();
    this.emitControlState();
  }

  public transitionToPreset(preset: CameraPreset): void {
    this.activePreset = preset;
    this.refreshBase();
    this.manualCamera = false;
    this.orbitFloorBlend = 0;
    this.orbitLimitsActive = false;
    this.resetOrbitLimits();
    this.isTransitioning = true;
    this.lastShotIndex = -1;
    this.emitControlState();
  }

  /**
   * 每帧推进相机。
   * @param elapsed 时间轴秒数（未声明运镜时的旧漂移使用）
   * @param delta 帧间隔
   * @param isPlaying 时间轴是否在播放
   * @param progress 时间轴归一化进度 0..1；运镜按进度采样，拖拽进度条即拖拽镜头
   */
  public update(elapsed: number, delta: number, isPlaying = true, progress = 0): void {
    const choreographyActive =
      this.moveSampler !== null && this.autoDrift && !this.manualCamera && this.activePreset !== null;
    if (!choreographyActive) {
      // 离开自动运镜（手动接管 / 关闭运镜 / 尚未就绪）后重新进入时，不把第一帧当硬切
      this.lastShotIndex = -1;
    }

    let poseFov = this.baseFov;
    let poseRoll = 0;
    if (choreographyActive && this.moveSampler) {
      const sample = this.moveSampler(progress, this.moveSample);
      // 分镜硬切：镜头编号变化时不做阻尼，直接落位。
      // 阻尼会把一次干净的剪辑切换抹成一段不可控的滑行（穿墙、扫过水面）。
      if (this.lastShotIndex >= 0 && sample.shotIndex !== this.lastShotIndex) {
        this.isTransitioning = false;
      }
      this.lastShotIndex = sample.shotIndex;
      this.samplePose(sample, _posePos, _poseTarget);
      poseFov = THREE.MathUtils.clamp(this.baseFov * sample.zoom, 18, 78);
      poseRoll = THREE.MathUtils.degToRad(sample.roll);
    }

    if (this.isTransitioning) {
      // 帧率无关的指数阻尼插值，使镜头切换丝滑自然；目标是「当前进度下的运镜姿态」
      const factor = 1 - Math.exp(-4.5 * delta);
      if (choreographyActive) {
        _goalPos.copy(_posePos);
        _goalTarget.copy(_poseTarget);
      } else {
        _goalPos.copy(this.basePos);
        _goalTarget.copy(this.baseTarget);
      }
      this.camera.position.lerp(_goalPos, factor);
      this.controls.target.lerp(_goalTarget, factor);
      this.applyFov(THREE.MathUtils.lerp(this.camera.fov, poseFov, factor));
      this.roll = THREE.MathUtils.lerp(this.roll, poseRoll, factor);

      if (
        this.camera.position.distanceToSquared(_goalPos) < 0.0004 &&
        this.controls.target.distanceToSquared(_goalTarget) < 0.0004 &&
        Math.abs(this.camera.fov - poseFov) < 0.02
      ) {
        this.camera.position.copy(_goalPos);
        this.controls.target.copy(_goalTarget);
        this.applyFov(poseFov);
        this.roll = poseRoll;
        this.isTransitioning = false;
      }
    } else if (choreographyActive) {
      // 运镜是进度的连续函数：直接落位即可（暂停时进度不变，镜头随之定格）
      this.camera.position.copy(_posePos);
      this.controls.target.copy(_poseTarget);
      this.applyFov(poseFov);
      this.roll = poseRoll;
    } else if (this.moveSampler && !this.autoDrift && !this.manualCamera && !this.userInteracting) {
      // 用户关闭运镜：平滑回到预设基准机位
      const factor = 1 - Math.exp(-3.2 * delta);
      this.camera.position.lerp(this.basePos, factor);
      this.controls.target.lerp(this.baseTarget, factor);
      this.applyFov(THREE.MathUtils.lerp(this.camera.fov, this.baseFov, factor));
      this.roll = THREE.MathUtils.lerp(this.roll, 0, factor);
    } else if (
      !this.moveSampler &&
      isPlaying &&
      this.autoDrift &&
      !this.userInteracting &&
      !this.manualCamera &&
      !this.isSoftwareGl
    ) {
      // 未声明运镜的场景：保留原有的轻微正弦呼吸漂移
      const driftX = Math.sin(elapsed * 0.24) * 0.14;
      const driftY = Math.cos(elapsed * 0.19) * 0.08;
      this.camera.position.x = THREE.MathUtils.lerp(
        this.camera.position.x,
        this.basePos.x + driftX,
        0.04,
      );
      this.camera.position.y = THREE.MathUtils.lerp(
        this.camera.position.y,
        this.basePos.y + driftY,
        0.04,
      );
    }

    if (this.manualCamera && this.hasOrbit) {
      this.applyOrbitConstraint(delta);
    } else {
      this.resetOrbitLimits();
    }
    this.controls.update();
    // 荷兰角：OrbitControls.update() 每帧会 lookAt 重置朝向，所以旋转必须在其后叠加
    if (Math.abs(this.roll) > 1e-5) {
      this.camera.rotateZ(this.roll);
    }
  }

  /**
   * 更新宽高比；若效果声明了主体边界，且用户尚未手动控制镜头，
   * 则沿预设观察方向重新计算距离，保证主体完整进入画面。
   */
  public setAspect(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();

    if (!this.subjectFrame || !this.activePreset) return;

    // 即使玩家已经手动接管镜头，缩放上下限也要按新画幅重算——
    // 否则从横屏拖到竖屏后，旧的 maxDistance 会把主体缩成贴纸。
    this.refreshBase();
    if (this.manualCamera) return;

    if (this.isTransitioning) return;
    if (this.moveSampler && this.autoDrift) {
      // 运镜激活时由下一帧 update 按新基准重新落位
      return;
    }

    this.camera.position.copy(this.basePos);
    this.controls.target.copy(this.baseTarget);
    this.applyFov(this.baseFov);
    this.controls.update();
  }

  // ---- 内部：基准机位与运镜姿态 ----

  /** 把当前进度采样的运镜偏移叠加到基准球坐标上，得到最终机位与注视点 */
  private samplePose(sample: CameraMoveSample, outPos: THREE.Vector3, outTarget: THREE.Vector3): void {
    // 上限必须用 controls.maxDistance 本身：旧版在这里又套了一层
    // Math.max(DEFAULT_MAX_DISTANCE=16, ...)，把缩放响应式的封顶悄悄架空了。
    const distance = THREE.MathUtils.clamp(
      this.baseDistance * sample.dolly,
      Math.max(this.controls.minDistance, this.containMinDistance),
      this.controls.maxDistance,
    );
    // 极角限制（OrbitControls 用极角约束）：俯仰偏移不能把机位翻到地下或越过天顶
    const minElevation = Math.PI / 2 - this.controls.maxPolarAngle;
    const maxElevation = Math.PI / 2 - this.controls.minPolarAngle;
    const elevation = THREE.MathUtils.clamp(
      this.baseElevation + THREE.MathUtils.degToRad(sample.elevation),
      minElevation,
      maxElevation,
    );
    const azimuth = this.baseAzimuth + THREE.MathUtils.degToRad(sample.orbit);

    outTarget.set(
      this.baseTarget.x + sample.targetX,
      this.baseTarget.y + sample.targetY,
      this.baseTarget.z + sample.targetZ,
    );
    const cosElevation = Math.cos(elevation);
    outPos.set(
      outTarget.x + Math.sin(azimuth) * cosElevation * distance,
      outTarget.y + Math.sin(elevation) * distance,
      outTarget.z + Math.cos(azimuth) * cosElevation * distance,
    );
  }

  private applyFov(fov: number): void {
    if (Math.abs(fov - this.lastAppliedFov) < 0.0005) return;
    this.camera.fov = fov;
    this.lastAppliedFov = fov;
    this.camera.updateProjectionMatrix();
  }

  /**
   * 手动环绕约束（每帧、在 OrbitControls.update() 之前调用）：
   * 1. 注视点平滑滑到主体中心，相机绕主体中心做球面运动，而不是绕导演构图的落点；
   * 2. 俯仰上下限恒定：滚轮缩放沿当前视线方向推拉，保持观察角度，不强行改成俯瞰；
   * 3. 只有注视点收敛后才启用约束，且从当时的真实俯仰平滑过渡到下限。
   */
  private applyOrbitConstraint(delta: number): void {
    const orbit = this.subjectFrame?.orbit;
    if (!orbit) return;
    const k = 1 - Math.exp(-ORBIT_TARGET_RATE * delta);
    this.controls.target.lerp(this.orbitTarget, k);
    const settled = this.controls.target.distanceToSquared(this.orbitTarget) < 0.04;
    if (settled) this.controls.target.copy(this.orbitTarget);
    if (!settled) {
      // 过渡期沿用全局极角：此时按 orbitTarget 算极角会把默认低机位误判越界而抬升相机
      this.resetOrbitLimits();
      return;
    }
    if (!this.orbitLimitsActive) {
      const dx = this.camera.position.x - this.orbitTarget.x;
      const dz = this.camera.position.z - this.orbitTarget.z;
      this.orbitEntryElevation = THREE.MathUtils.radToDeg(
        Math.atan2(this.camera.position.y - this.orbitTarget.y, Math.hypot(dx, dz)),
      );
      this.orbitLimitsActive = true;
    }
    this.orbitFloorBlend = Math.min(1, this.orbitFloorBlend + delta * ORBIT_FLOOR_RAMP);
    const blend = this.orbitFloorBlend * this.orbitFloorBlend * (3 - 2 * this.orbitFloorBlend);
    const minElevation = THREE.MathUtils.lerp(this.orbitEntryElevation, orbit.minElevation, blend);
    // OrbitControls 的极角自 +Y 轴起算：俯仰 e ↔ 极角 90° - e
    this.controls.minPolarAngle = Math.PI / 2 - THREE.MathUtils.degToRad(orbit.maxElevation);
    this.controls.maxPolarAngle = Math.PI / 2 - THREE.MathUtils.degToRad(minElevation);
  }

  private resetOrbitLimits(): void {
    this.controls.minPolarAngle = DEFAULT_MIN_POLAR;
    this.controls.maxPolarAngle = DEFAULT_MAX_POLAR;
  }

  /** 重新解析当前预设，刷新基准机位与球坐标缓存 */
  private refreshBase(): void {
    if (!this.activePreset) return;
    const framed = this.resolvePreset(this.activePreset);
    this.basePos.copy(framed.position);
    this.baseTarget.copy(framed.target);
    this.baseFov = DEFAULT_FOV;
    const direction = this.basePos.clone().sub(this.baseTarget);
    const distance = direction.length();
    if (distance > 1e-5) {
      this.baseDistance = distance;
      this.baseElevation = Math.asin(THREE.MathUtils.clamp(direction.y / distance, -1, 1));
      this.baseAzimuth = Math.atan2(direction.x, direction.z);
    }
  }

  private resolvePreset(preset: CameraPreset): {
    position: THREE.Vector3;
    target: THREE.Vector3;
  } {
    const presetTarget = new THREE.Vector3(...preset.target);
    const position = new THREE.Vector3(...preset.position);
    const direction = position.clone().sub(presetTarget);
    const nominalDistance = direction.length();

    let distance = nominalDistance;
    const framing = preset.framing ?? 'contain';
    const declared = preset.subjectFrame ?? this.subjectFrame;
    const frame = this.pickFrame(declared);
    const useSubjectFrame = Boolean(frame) && framing === 'contain';

    if (frame && useSubjectFrame) {
      const fitDistance = this.computeFitDistance(frame);
      this.containMinDistance = fitDistance;
      distance = Math.max(nominalDistance, fitDistance);
      // 缩放范围跟随主体在当前画幅下的取景距离，而不是写死 16：
      // 旧版 maxDistance=16 时，横屏拉到最远虎首只剩画面高度的 45%，
      // 竖屏又因为 fitDistance 更大而能拉到 21+，主体小得像一枚贴纸。
      // 1.28× 保留"退开看全景"的余量，又保证最远档主体仍占主体画面。
      // 大场景（如四面环海的孤岛）可声明更大的拉远系数，便于俯瞰整体边界；默认 1.28 不变
      this.controls.maxDistance = distance * (frame.maxDistanceScale ?? 1.28);
      this.controls.minDistance = Math.max(MIN_DISTANCE, distance * 0.3);
    } else {
      this.containMinDistance = 0;
      // framing: 'none' 预设可声明自己的缩放范围（微距推近 / 大场景拉远）；
      // 未声明时保持旧行为，不改变既有场景的取景。
      if (preset.minDistance !== undefined) {
        this.controls.minDistance = Math.max(0.1, preset.minDistance);
      }
      if (preset.maxDistance !== undefined) {
        this.controls.maxDistance = Math.max(1, preset.maxDistance);
      }
      if (!this.subjectFrame && preset.maxDistance === undefined) {
        this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
      }
    }

    if (nominalDistance > 0.0001) {
      direction.multiplyScalar(distance / nominalDistance);
    } else {
      direction.set(0, 0, distance || 1);
    }

    // contain 模式以主体声明的中心重新构图；none 保留预设原有的局部焦点
    const target =
      useSubjectFrame && frame
        ? new THREE.Vector3(...frame.target)
        : presetTarget;

    return {
      position: target.clone().add(direction),
      target,
    };
  }

  /** 竖屏优先使用效果声明的竖屏取景框；未声明时与横屏共用同一框 */
  private pickFrame(frame: SubjectFrame | null): SubjectFrame | null {
    if (!frame) return null;
    return this.camera.aspect < 1 && frame.portrait ? frame.portrait : frame;
  }

  /** 以主体横纵半宽在对应 FOV 中计算相机距离，取更保守的一侧（始终按基准 FOV 计算） */
  private computeFitDistance(frame: SubjectFrame): number {
    const verticalFov = THREE.MathUtils.degToRad(DEFAULT_FOV);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect);
    const padding = Math.max(1, frame.padding ?? 1.04);
    const halfHeight = frame.halfHeight ?? frame.halfWidth;

    const horizontalDistance =
      (frame.halfWidth * padding) / Math.max(0.0001, Math.tan(horizontalFov / 2));
    const verticalDistance =
      (halfHeight * padding) / Math.max(0.0001, Math.tan(verticalFov / 2));

    return Math.max(horizontalDistance, verticalDistance);
  }

  public dispose(): void {
    this.controls.removeEventListener('start', this.onControlStart);
    this.controls.removeEventListener('end', this.onControlEnd);
    this.controls.dispose();
    this.controlStateListeners.clear();
  }
}
