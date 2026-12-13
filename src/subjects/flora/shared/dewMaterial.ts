import * as THREE from 'three';

/**
 * 真实光学水珠材质（IOR 1.333）。
 *
 * 配合不透明花瓣材质，在硬件 GPU 上关闭 alpha 混色而纯靠 transmission 折射通道
 * 实时扭曲、放大花瓣下方的色泽与叶脉；在软件光栅模式下回退为高光亮透微粒。
 *
 * 关键校准：上一版 envMapIntensity 2.2 + clearcoat 1.0 会在水珠边缘形成一圈
 * 明亮白环，读成肥皂泡而不是水。这里压低环境反射，让水珠靠折射而不是反光成立。
 */
export function createDewMaterial(isSoftwareGl: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    metalness: 0.0,
    roughness: 0.012,
    ior: 1.333,
    transmission: isSoftwareGl ? 0.0 : 0.96,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.5 : 1.0,
    thickness: 0.12,
    attenuationColor: new THREE.Color('#fff1f5'),
    attenuationDistance: 2.8,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.2,
    // 在暗夜背景下，水珠必须靠锐利高光和菲涅尔边缘才能被读到。
    // 极微弱的冷色自发光模拟月光/主光在菲涅尔边缘的凝聚，强度很低不会变成灯泡。
    emissive: new THREE.Color('#e8f0ff'),
    emissiveIntensity: isSoftwareGl ? 0.0 : 0.08,
    specularIntensity: 1.45,
    specularColor: new THREE.Color('#ffffff'),
  });
}
