import * as THREE from 'three';

/**
 * 真实光学水珠材质（IOR 1.333）：
 * 配合不透明花瓣材质，在硬件 GPU 上关闭 alpha transparent 混色而纯靠 MeshPhysicalMaterial
 * 的 transmission 折射通道实时扭曲、放大花瓣下方的玫瑰色泽与植物叶脉，消除暗灰黑球伪影；
 * 在软件光栅模式下自动回退为高光亮透微粒，避免额外多通道渲染开销。
 */
export function createDewMaterial(isSoftwareGl: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    metalness: 0.0,
    roughness: 0.015,
    ior: 1.333,
    transmission: isSoftwareGl ? 0.0 : 0.98,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.52 : 1.0,
    thickness: 0.16,
    attenuationColor: new THREE.Color('#fff1f5'),
    attenuationDistance: 2.4,
    clearcoat: 1.0,
    clearcoatRoughness: 0.01,
    envMapIntensity: 2.2,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#ffffff'),
  });
}
