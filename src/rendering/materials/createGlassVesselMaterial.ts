import * as THREE from 'three';

export interface GlassVesselMaterialOptions {
  tintColor: number | string;
  rimColor: number | string;
  isSoftwareGl: boolean;
  mode?: 'crystal-glass' | 'porcelain-ink';
  ior?: number;
}

export interface GlassVesselMaterialHandle {
  material: THREE.MeshPhysicalMaterial;
  setColors: (tintColor: number | string, rimColor: number | string) => void;
}

/**
 * 创建带 GLSL 菲涅尔边缘光边的容器物理材质：
 * - `crystal-glass`：半透明折射水晶瓶身（支持软件光栅零卡顿回退）
 * - `porcelain-ink`：东方暗夜玉瓷 + 白描光边
 */
export function createGlassVesselMaterial(
  options: GlassVesselMaterialOptions,
): GlassVesselMaterialHandle {
  const mode = options.mode ?? 'crystal-glass';
  const uniforms = {
    uRimColor: { value: new THREE.Color(options.rimColor) },
    uRimStrength: { value: mode === 'crystal-glass' ? 0.92 : 0.72 },
    uRimPower: { value: mode === 'crystal-glass' ? 2.2 : 2.6 },
  };

  const isCrystal = mode === 'crystal-glass';
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(options.tintColor),
    roughness: isCrystal ? 0.08 : 0.18,
    metalness: isCrystal ? 0.04 : 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: options.ior ?? 1.48,
    transmission: isCrystal && !options.isSoftwareGl ? 0.86 : 0.0,
    thickness: isCrystal ? 0.42 : 0.0,
    transparent: isCrystal ? options.isSoftwareGl : false,
    opacity: isCrystal && options.isSoftwareGl ? 0.34 : 1.0,
    envMapIntensity: isCrystal ? 1.15 : 0.85,
    side: isCrystal ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !isCrystal || !options.isSoftwareGl,
  });

  material.customProgramCacheKey = () => `vessel-fresnel-${mode}-v1`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader =
      `
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uRimPower;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      vec3 vDirVessel = normalize(vViewPosition);
      vec3 nDirVessel = normalize(normal);
      float fresnelVessel = pow(1.0 - clamp(abs(dot(nDirVessel, vDirVessel)), 0.0, 1.0), uRimPower);
      totalEmissiveRadiance += uRimColor * (fresnelVessel * uRimStrength + 0.04);
      `,
    );
  };

  return {
    material,
    setColors: (tintColor, rimColor) => {
      material.color.set(tintColor);
      uniforms.uRimColor.value.set(rimColor);
    },
  };
}
