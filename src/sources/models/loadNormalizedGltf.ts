import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface NormalizedGltfResult {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
}

export interface LoadGltfOptions {
  /** 归一化后的最大边界尺寸（默认 2.5 米，便于直接置入标准视口） */
  targetSize?: number;
  /** true 时将模型底面贴齐 y = 0；false 时居中到原点 (0, 0, 0) */
  centerBottom?: boolean;
  /** 可选 Draco 解码器路径（支持压缩模型） */
  dracoDecoderPath?: string;
}

/**
 * 标准 GLTF / GLB 异步加载与尺寸归一化工具：
 * 自动执行包围盒测算、比例缩放与枢轴对齐，可直接配合 context.disposables.trackObject() 托管显存。
 */
export async function loadNormalizedGltf(
  url: string,
  options: LoadGltfOptions = {},
): Promise<NormalizedGltfResult> {
  const loader = new GLTFLoader();
  let dracoLoader: DRACOLoader | null = null;

  if (options.dracoDecoderPath) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(options.dracoDecoderPath);
    loader.setDRACOLoader(dracoLoader);
  }

  try {
    const gltf = await loader.loadAsync(url);
    const wrapper = new THREE.Group();
    wrapper.name = 'normalized-gltf-root';
    wrapper.add(gltf.scene);

    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const scale = (options.targetSize ?? 2.5) / maxDim;
    gltf.scene.scale.multiplyScalar(scale);

    gltf.scene.position.x = -center.x * scale;
    gltf.scene.position.z = -center.z * scale;
    gltf.scene.position.y = options.centerBottom
      ? -box.min.y * scale
      : -center.y * scale;

    size.multiplyScalar(scale);
    return {
      root: wrapper,
      animations: gltf.animations,
      size,
    };
  } finally {
    dracoLoader?.dispose();
  }
}
