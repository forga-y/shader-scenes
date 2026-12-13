import * as THREE from 'three';

export interface StemBendUniforms {
  uStemBendX: { value: number };
  uStemBendZ: { value: number };
  uStemBaseY: { value: number };
  uStemHeight: { value: number };
}

export interface StemBendHandle {
  material: THREE.MeshPhysicalMaterial;
  uniforms: StemBendUniforms;
}

/**
 * 主茎专用的连续弯曲材质：
 * 在顶点着色器中按高度比例施加横向位移，使一根 TubeGeometry 也能像多段植物茎一样弯曲。
 * 叶柄/花托使用普通茎材质；它们的挂点由 JS 同步位移，避免与主茎脱节。
 */
export function createStemBendMaterial(
  isSoftwareGl: boolean,
  baseY: number,
  height: number,
): StemBendHandle {
  const uniforms: StemBendUniforms = {
    uStemBendX: { value: 0 },
    uStemBendZ: { value: 0 },
    uStemBaseY: { value: baseY },
    uStemHeight: { value: Math.max(0.001, height) },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#183a26'),
    roughness: isSoftwareGl ? 0.64 : 0.58,
    metalness: 0.01,
    sheen: 0.25,
    sheenColor: new THREE.Color('#3f7a53'),
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.28,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `
      uniform float uStemBendX;
      uniform float uStemBendZ;
      uniform float uStemBaseY;
      uniform float uStemHeight;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float stemHeight01 = clamp((position.y - uStemBaseY) / uStemHeight, 0.0, 1.0);
      float stemBendWeight = stemHeight01 * stemHeight01;
      transformed.x += uStemBendX * stemBendWeight;
      transformed.z += uStemBendZ * stemBendWeight;
      `,
    );
  };

  material.customProgramCacheKey = () => 'peony-stem-bend-v1';

  return { material, uniforms };
}
