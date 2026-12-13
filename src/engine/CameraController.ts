import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPreset, SubjectFrame } from '../types/effect';

const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const DEFAULT_MAX_DISTANCE = 16;

/**
 * Manages PerspectiveCamera, OrbitControls, gentle ambient camera breathing,
 * damped preset transitions, and subject-aware responsive framing.
 *
 * 关键原则：画布比例变化时调整相机距离，而不是缩放在世界中的物体。
 * 这样光照、景深、Bloom 与交互尺度都保持稳定。
 */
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
  private baseCameraPos = new THREE.Vector3(0, 3.6, 7.6);
  private readonly onControlStart: () => void;
  private readonly onControlEnd: () => void;

  constructor(domElement: HTMLElement, aspect: number, isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    this.camera = new THREE.PerspectiveCamera(42, Math.max(0.1, aspect), 0.1, 100);
    this.camera.position.copy(this.baseCameraPos);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
    this.controls.maxPolarAngle = Math.PI * 0.72;
    this.controls.minPolarAngle = 0.15;
    this.controls.target.set(0, 0.35, 0);

    // 用户开始拖拽或滚轮缩放时，立即中止预设镜头动画，并停止自动重新取景
    this.onControlStart = () => {
      this.isTransitioning = false;
      this.userInteracting = true;
      this.manualCamera = true;
    };
    this.onControlEnd = () => {
      this.userInteracting = false;
      this.baseCameraPos.copy(this.camera.position);
    };

    this.controls.addEventListener('start', this.onControlStart);
    this.controls.addEventListener('end', this.onControlEnd);
    this.controls.update();
  }

  /** 由效果声明主体边界；未声明时保持旧的固定机位行为 */
  public setSubjectFrame(frame: SubjectFrame | null): void {
    this.subjectFrame = frame;
  }

  public setAutoDrift(enabled: boolean): void {
    this.autoDrift = enabled;
    if (enabled) {
      this.baseCameraPos.copy(this.camera.position);
    }
  }

  public snapToPreset(preset: CameraPreset): void {
    const framed = this.resolvePreset(preset);
    this.isTransitioning = false;
    this.manualCamera = false;
    this.activePreset = preset;
    this.camera.position.copy(framed.position);
    this.controls.target.copy(framed.target);
    this.baseCameraPos.copy(framed.position);
    this.controls.update();
  }

  public transitionToPreset(preset: CameraPreset): void {
    const framed = this.resolvePreset(preset);
    _goalPos.copy(framed.position);
    _goalTarget.copy(framed.target);
    this.baseCameraPos.copy(_goalPos);
    this.activePreset = preset;
    this.manualCamera = false;
    this.isTransitioning = true;
  }

  public update(elapsed: number, delta: number, isPlaying = true): void {
    if (this.isTransitioning) {
      // 帧率无关的指数阻尼插值，使镜头切换丝滑自然
      const factor = 1 - Math.exp(-4.5 * delta);
      this.camera.position.lerp(_goalPos, factor);
      this.controls.target.lerp(_goalTarget, factor);

      if (
        this.camera.position.distanceToSquared(_goalPos) < 0.0004 &&
        this.controls.target.distanceToSquared(_goalTarget) < 0.0004
      ) {
        this.camera.position.copy(_goalPos);
        this.controls.target.copy(_goalTarget);
        this.isTransitioning = false;
      }
    } else if (isPlaying && this.autoDrift && !this.userInteracting && !this.isSoftwareGl) {
      // 播放状态下施加轻微正弦呼吸漂移；暂停时保持镜头静止便于拖拽检视细节
      const driftX = Math.sin(elapsed * 0.24) * 0.14;
      const driftY = Math.cos(elapsed * 0.19) * 0.08;
      this.camera.position.x = THREE.MathUtils.lerp(
        this.camera.position.x,
        this.baseCameraPos.x + driftX,
        0.04,
      );
      this.camera.position.y = THREE.MathUtils.lerp(
        this.camera.position.y,
        this.baseCameraPos.y + driftY,
        0.04,
      );
    }

    this.controls.update();
  }

  /**
   * 更新宽高比；若效果声明了主体边界，且用户尚未手动控制镜头，
   * 则沿预设观察方向重新计算距离，保证主体完整进入画面。
   */
  public setAspect(width: number, height: number): void {
    this.camera.aspect = Math.max(0.1, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();

    if (!this.subjectFrame || !this.activePreset || this.manualCamera) return;

    const framed = this.resolvePreset(this.activePreset);

    if (this.isTransitioning) {
      _goalPos.copy(framed.position);
      _goalTarget.copy(framed.target);
      this.baseCameraPos.copy(_goalPos);
      return;
    }

    this.camera.position.copy(framed.position);
    this.controls.target.copy(framed.target);
    this.baseCameraPos.copy(framed.position);
    this.controls.update();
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
      distance = Math.max(nominalDistance, fitDistance);
      this.controls.maxDistance = Math.max(DEFAULT_MAX_DISTANCE, distance * 1.35);
    } else if (!this.subjectFrame) {
      this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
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

  /** 以主体横纵半宽在对应 FOV 中计算相机距离，取更保守的一侧 */
  private computeFitDistance(frame: SubjectFrame): number {
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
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
  }
}
