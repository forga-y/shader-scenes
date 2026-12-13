import * as THREE from 'three';

export interface Disposable {
  dispose: () => void;
}

/**
 * 确定性 GPU 显存与通用资源追踪器：
 * 结合递归 Object3D 回收与栈式 defer() 回调（借鉴 ResourceScope 逆序清理模式），
 * 确保切换效果时 Geometry、Material、Texture、定时器与离屏缓冲彻底释放。
 */
export class DisposableRegistry {
  private readonly resources = new Set<Disposable>();
  private readonly deferredCleanups: Array<() => void> = [];
  private disposed = false;

  public track<T extends Disposable>(resource: T): T {
    if (this.disposed) {
      resource.dispose();
      return resource;
    }
    this.resources.add(resource);
    return resource;
  }

  /** 注册任意自定义清理闭包（如事件监听、定时器、离屏画布等），卸载时按逆序执行 */
  public defer(cleanup: () => void): void {
    if (this.disposed) {
      cleanup();
      return;
    }
    this.deferredCleanups.push(cleanup);
  }

  /** 递归遍历 Object3D 子树，自动收集全部 Geometry、Material 与挂载的 Texture */
  public trackObject(root: THREE.Object3D): void {
    root.traverse((child) => {
      if (
        (child as THREE.Mesh).isMesh ||
        (child as THREE.Points).isPoints ||
        (child as THREE.Line).isLine
      ) {
        const renderable = child as THREE.Mesh;
        if (renderable.geometry) {
          this.track(renderable.geometry);
        }
        if (Array.isArray(renderable.material)) {
          renderable.material.forEach((mat) => this.trackMaterial(mat));
        } else if (renderable.material) {
          this.trackMaterial(renderable.material);
        }
      }
    });
  }

  private trackMaterial(material: THREE.Material): void {
    this.track(material);
    const matRecord = material as unknown as Record<string, unknown>;
    for (const value of Object.values(matRecord)) {
      if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
        this.track(value as THREE.Texture);
      }
    }

    // ShaderMaterial 的纹理通常挂在 uniforms.<name>.value 上，普通属性扫描无法覆盖
    const uniforms = (material as THREE.ShaderMaterial).uniforms;
    if (!uniforms) return;
    for (const uniform of Object.values(uniforms)) {
      const value = (uniform as { value?: unknown } | undefined)?.value;
      if (!value) continue;
      if ((value as THREE.Texture).isTexture) {
        this.track(value as THREE.Texture);
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (item && (item as THREE.Texture).isTexture) {
            this.track(item as THREE.Texture);
          }
        }
      }
    }
  }

  /** 按逆序执行自定义 defer 清理并释放全部已登记 GPU 句柄 */
  public disposeAll(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = this.deferredCleanups.length - 1; i >= 0; i--) {
      try {
        this.deferredCleanups[i]?.();
      } catch {
        // 忽略重复清理异常
      }
    }
    this.deferredCleanups.length = 0;

    for (const resource of this.resources) {
      try {
        resource.dispose();
      } catch {
        // 忽略已销毁的 GPU 句柄
      }
    }
    this.resources.clear();
  }
}
