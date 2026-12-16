import * as THREE from 'three';

/**
 * 真实光学水珠材质（IOR 1.333）。
 *
 * 配合不透明花瓣材质，在硬件 GPU 上关闭 alpha 混色而纯靠 transmission 折射通道
 * 实时扭曲、放大花瓣下方的色泽与叶脉；在软件光栅模式下回退为高光亮透微粒。
 *
 * 关键校准（三次踩坑记录）：
 *
 * 1. `envMapIntensity 2.2` + `clearcoat 1.0` 会在水珠边缘形成一圈明亮白环，
 *    读成肥皂泡而不是水 → 压低环境反射，让水珠靠折射而不是反光成立。
 * 2. 只压 envMap 还不够：`RoomEnvironment` 是一间**明亮的摄影棚**，
 *    水珠几乎整个半球都在反射它，于是整颗水珠变成均匀的白色药片。
 *    夜景里的水珠应该**反射夜色**——大部分是暗的，只在主光方向有一枚锐利高光。
 *    因此 envMapIntensity 进一步降到 0.32，并去掉自发光。
 * 3. 压完环境反射，水珠依然是白色药片。用纯红基色做过对照实验，
 *    水珠整颗变红 → 说明白色来自**基色反照率**，不是折射，也不是环境反射。
 *    真实水珠的光学结构是「暗珠体 + 亮边缘 + 一枚锐利高光」：
 *    珠体因为全内反射与折射把背后的暗色吞进去，只有掠射角（菲涅尔）才反光。
 *    因此在片元阶段按视角压暗 diffuseColor：正对相机的部分压到 0.08，
 *    掠射边缘保留 1.0，亮度全部交给 specular / clearcoat 的高光与边缘。
 *
 * 结论：水珠的亮度必须来自那一点高光，而不是整体反照率。
 */
export function createDewMaterial(
  isSoftwareGl: boolean,
  envMap?: THREE.Texture,
): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    metalness: 0.0,
    roughness: 0.012,
    ior: 1.333,
    transmission: isSoftwareGl ? 0.0 : 0.96,
    transparent: isSoftwareGl,
    opacity: isSoftwareGl ? 0.5 : 1.0,
    thickness: 0.12,
    // 冷色衰减：水珠内部透出的是夜空与花瓣的冷调，而不是乳白
    attenuationColor: new THREE.Color('#dce6ff'),
    attenuationDistance: 1.4,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    // 反射的是暗夜，不是摄影棚：这是水珠不再泛白的第一个前提。
    // 显式赋 material.envMap 才能让这个值真正生效——否则会被
    // scene.environmentIntensity（暗调 mood 下只有 0.16）覆盖，
    // 水珠会失去全部反射变成黑点。
    envMap: envMap ?? null,
    envMapIntensity: 0.34,
    // 不再自发光：暗背景下水珠靠主光的锐利高光点被读到
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
    specularIntensity: 1.0,
    specularColor: new THREE.Color('#ffffff'),
  });

  // 菲涅尔压暗珠体：这是水珠不再泛白的第二个前提
  material.customProgramCacheKey = () => 'botanical-dew-fresnel-v1';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      // 视角与法线的夹角：0 = 正对相机，1 = 掠射边缘
      vec3 dewViewDir = normalize( vViewPosition );
      float dewFacing = clamp( dot( normalize( vNormal ), dewViewDir ), 0.0, 1.0 );
      // 指数 2.1 让「暗」的区域覆盖珠体正面约 80%，只把窄边留给菲涅尔
      float dewFresnel = pow( 1.0 - dewFacing, 2.1 );
      diffuseColor.rgb *= mix( 0.08, 1.0, dewFresnel );
      `,
    );
  };

  return material;
}
