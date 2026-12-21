import * as THREE from 'three';

/**
 * 水平面镜的离轴捕获。
 *
 * 移植 `mirror/planarMirror.js` 的核心：镜面矩形就是反射相机的近平面，
 * 相机始终沿镜面法线看，用 `setViewOffset()` 按视线落点偏移视锥，
 * 而不是把主相机方向取反后渲染一整张普通反射图。
 *
 * 捕获纹理的 UV 契约（消费者必须遵守）：
 * - 存储的是镜面局部 UV，未做参考实现里的 `repeat.x = -1`；
 * - `u = 1 - ((worldX - centerX) / width + 0.5)`；
 * - `v = (centerZ - worldZ) / height + 0.5`；
 * - 颜色空间为 NoColorSpace（线性），由消费者决定混色与编码。
 */
export interface PlanarMirrorOptions {
  /** 镜面世界高度 */
  waterY: number;
  /** 镜面宽（世界 x） */
  width: number;
  /** 镜面高（世界 z） */
  height: number;
  /** 镜面中心的世界 x / z，默认 [0, 0] */
  center?: readonly [number, number];
  /** 捕获分辨率，默认 1024 */
  resolution?: number;
}

export interface PlanarMirror {
  /** 线性空间的离轴捕获纹理，UV 契约见文件头 */
  readonly texture: THREE.Texture;
  /** (centerX, centerZ, width, height)，给采样方复用同一份镜面参数 */
  readonly rect: readonly [number, number, number, number];
  /**
   * 在主机渲染前捕获一帧。隐藏对象由调用方给出：镜面自身与已有镜像克隆
   * 必须排除，否则会递归或出现双重倒影。
   */
  capture(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hidden: readonly THREE.Object3D[],
  ): void;
  dispose(): void;
}

const _eye = new THREE.Vector3();
const _target = new THREE.Vector3();

export function createPlanarMirror(options: PlanarMirrorOptions): PlanarMirror {
  const resolution = options.resolution ?? 1024;
  const centerX = options.center?.[0] ?? 0;
  const centerZ = options.center?.[1] ?? 0;
  const rect: readonly [number, number, number, number] = [
    centerX,
    centerZ,
    options.width,
    options.height,
  ];

  const target = new THREE.WebGLRenderTarget(resolution, resolution, {
    depthBuffer: true,
    stencilBuffer: false,
  });
  target.texture.colorSpace = THREE.NoColorSpace;
  target.texture.generateMipmaps = false;
  target.texture.minFilter = THREE.LinearFilter;
  target.texture.magFilter = THREE.LinearFilter;

  const reflected = new THREE.PerspectiveCamera();

  return {
    texture: target.texture,
    rect,
    capture(renderer, scene, camera, hidden) {
      camera.getWorldPosition(_eye);
      const depth = _eye.y - options.waterY;
      // 相机在水面下或贴着水面时无法形成有效近平面，直接跳过。
      if (depth <= 0.05) return;

      // 镜面局部 y 由 R_x(-90°) 映射到世界 -z；局部 x 与世界 x 同向。
      const localX = _eye.x - centerX;
      const localY = centerZ - _eye.z;

      const wasVisible = hidden.map((object) => object.visible);
      const previousTarget = renderer.getRenderTarget();
      try {
        for (const object of hidden) object.visible = false;

        reflected.position.set(_eye.x, 2 * options.waterY - _eye.y, _eye.z);
        // 与 group.quaternion * rotateY(PI) 等价：相机 x 轴指向世界 -x，
        // 相机 y 轴指向世界 -z，相机视线沿世界 +y（镜面法线）。
        reflected.up.set(0, 0, -1);
        _target.set(_eye.x, 2 * options.waterY - _eye.y + 1, _eye.z);
        reflected.lookAt(_target);
        reflected.near = depth;
        reflected.far = depth + camera.far;
        reflected.fov = THREE.MathUtils.radToDeg(
          2 * Math.atan(options.height / (2 * depth)),
        );
        reflected.aspect = options.width / options.height;
        reflected.setViewOffset(
          options.width,
          options.height,
          localX,
          localY,
          options.width,
          options.height,
        );

        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, reflected);
      } finally {
        renderer.setRenderTarget(previousTarget);
        hidden.forEach((object, index) => {
          object.visible = wasVisible[index];
        });
      }
    },
    dispose() {
      target.dispose();
    },
  };
}
