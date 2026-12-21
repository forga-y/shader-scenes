import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 镜像倒影层：把一组"发光体"克隆一份，沿水面翻转，得到低成本的静水倒影。
 *
 * 为什么不做真实平面反射（`Reflector`）：加法混合的点云与能量丝不写深度、
 * 不参与光照，真实反射会得到一个空壳或把后处理链拖垮。
 * 夜景里"压缩并渐隐的镜像"与真实反射在观感上难以区分，成本却低一个量级。
 *
 * 三个必须记住的实现细节（都是踩过的坑）：
 *
 * 1. **uniform 必须从本体材质共享**：`material.clone()` 会把 uniforms 深拷贝一份，
 *    从克隆体上展开拿到的是初始化死值（`uIgnite = 0`），镜像永远不亮。
 *    正确写法是 `{ ...source.uniforms, uMirrorY, uMirrorEnergy, uDepthFade }`。
 * 2. **镜像不是"更远的物体"**：`uDepthFade` 必须归零，否则大气透视会把倒影再压暗一次。
 * 3. **纵深压缩**：1:1 镜像在俯角机位下会把冠层倒影甩到画幅之外；
 *    用 `compress`（如 0.34）把倒影压进水面下方约 1/5–1/4 画幅。
 *    镜像组 `scale.y = -compress`、`position.y = waterY * (1 + compress)`，
 *    即 `y' = waterY - compress * (y - waterY)`。
 *
 * 支持镜像的材质需在片元里声明 `uMirrorY / uMirrorEnergy`（以及可选的 `uDepthFade`）
 * 并按世界 y 做渐隐——`effects/` 里的水面 / 光点 / 薄雾图层都遵守这个约定。
 *
 * 可选的水纹扰动（v7）：材质在**顶点着色器**里声明 `uMirrorY / uMirrorWobble / uMirrorTime`
 * 并对世界坐标做水平位移（越深越宽），倒影才会读成"水里的影子"而不是一张贴图。
 * 本体材质 `uMirrorWobble = 0` 时位移为零，行为不变。
 */

export interface WaterMirrorSource {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  kind: 'mesh' | 'points';
  /**
   * 翻转绕序：镜像组 scale.y 为负会翻转三角形绕序。
   * 只渲染近侧管壁的实体网格（如 `FrontSide` 能量丝）需要改成 `BackSide`，
   * 否则亮芯会跑到背面。
   */
  flipSide?: boolean;
  frustumCulled?: boolean;
  renderOrder?: number;
}

export interface WaterMirrorOptions {
  waterY: number;
  sources: WaterMirrorSource[];
  /** 倒影能量倍率（相对本体），默认 0.42 */
  energy?: number;
  /** 纵深压缩系数，1 = 物理正确；0.3–0.5 用于把倒影收进画幅，默认 1 */
  compress?: number;
  /** 水纹扰动幅度（世界单位），默认 0 = 不扰动；需要材质支持 uMirrorWobble */
  wobble?: number;
  name?: string;
}

export interface WaterMirrorLayer extends EffectLayer<THREE.Group> {
  /** 运行时调节倒影能量（0 = 关闭倒影） */
  setEnergy(energy: number): void;
}

export function createWaterMirror(options: WaterMirrorOptions): WaterMirrorLayer {
  const waterY = options.waterY;
  const compress = options.compress ?? 1;
  const energy = options.energy ?? 0.42;
  const wobble = options.wobble ?? 0;

  const group = new THREE.Group();
  group.name = options.name ?? 'water-mirror';
  group.scale.set(1, -compress, 1);
  group.position.y = waterY * (1 + compress);

  const ownedMaterials: THREE.Material[] = [];
  const energyUniforms: THREE.IUniform<number>[] = [];
  // 所有克隆体共用同一个时间 uniform：update 只写一次
  const wobbleTime: THREE.IUniform<number> = { value: 0 };

  for (const source of options.sources) {
    const cloned = source.material.clone();
    if (cloned instanceof THREE.ShaderMaterial && source.material instanceof THREE.ShaderMaterial) {
      const shared = source.material.uniforms;
      cloned.uniforms = {
        ...shared,
        uMirrorY: { value: waterY },
        uMirrorEnergy: { value: energy },
        // 倒影不是"更远的物体"：关闭大气透视，否则镜像会被 depthFade 再压暗一次
        uDepthFade: { value: 0 },
        // 只有当本体材质声明了这两个 uniform 时才覆盖（没声明的材质不受影响）
        ...(shared.uMirrorWobble ? { uMirrorWobble: { value: wobble } } : {}),
        ...(shared.uMirrorTime ? { uMirrorTime: wobbleTime } : {}),
      };
      const energyUniform = cloned.uniforms.uMirrorEnergy as THREE.IUniform<number> | undefined;
      if (energyUniform) energyUniforms.push(energyUniform);
    }
    if (source.flipSide) {
      (cloned as THREE.Material & { side: THREE.Side }).side = THREE.BackSide;
    }
    ownedMaterials.push(cloned);

    const object: THREE.Object3D =
      source.kind === 'points'
        ? new THREE.Points(source.geometry, cloned)
        : new THREE.Mesh(source.geometry, cloned);
    object.frustumCulled = source.frustumCulled ?? false;
    if (source.renderOrder !== undefined) object.renderOrder = source.renderOrder;
    group.add(object);
  }

  return {
    object: group,
    update({ elapsed }) {
      // 能量 / 波前 / 配色都通过共享 uniform 引用自动同步，无需逐帧写入；
      // 只有水纹扰动的时间是图层自己推进的（自由时间，不参与循环相位）
      wobbleTime.value = elapsed;
    },
    setEnergy(value: number) {
      for (const uniform of energyUniforms) uniform.value = value;
    },
    dispose() {
      // 几何体与本体共享，由场景释放；这里只释放克隆出来的材质
      for (const material of ownedMaterials) material.dispose();
    },
  };
}
