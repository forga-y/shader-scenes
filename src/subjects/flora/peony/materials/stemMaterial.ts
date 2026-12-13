import * as THREE from 'three';
import type { StemBendHandle, StemGeometryInfo } from '../../../../sources/procedural/botanical';

export interface StemBendUniforms {
  uStemBendX: { value: number };
  uStemBendZ: { value: number };
  uStemBaseY: { value: number };
  uStemHeight: { value: number };
  uStemVisibleBottomY: { value: number };
  uStemLowColor: { value: THREE.Color };
  uStemHighColor: { value: THREE.Color };
}

/**
 * 蜡质茎材质：主茎在顶点着色器中按高度比例施加横向位移，
 * 使一根 TubeGeometry 也能像多段植物茎一样连续弯曲。
 *
 * 同时沿高度做色素渐变：牡丹茎下部青绿、靠近花托处泛紫红，
 * 整根同色是“塑料棒”观感的主要来源。
 *
 * 渐变区间取自 `visibleBottomY`（叶序区间下沿）而不是茎的几何底端，
 * 因此把茎向画外延长时，可见部分的色彩分布保持不变。
 *
 * 叶柄、叶轴与花托使用同色但**不参与弯曲**的普通材质；
 * 它们的挂点由装配器同步位移，避免与主茎脱节。
 */
export function createStemBendMaterial(
  isSoftwareGl: boolean,
  geometry: StemGeometryInfo,
): StemBendHandle {
  const { baseY, topY, visibleBottomY } = geometry;

  const uniforms: StemBendUniforms = {
    uStemBendX: { value: 0 },
    uStemBendZ: { value: 0 },
    uStemBaseY: { value: baseY },
    uStemHeight: { value: Math.max(0.001, topY - baseY) },
    uStemVisibleBottomY: { value: visibleBottomY },
    // 冷夜色：茎下段由青绿压成暗青，上段的花青素泛色向紫蓝偏移，
    // 与背景蓝紫光池同源，避免绿色茎在冷调画面里“跳出来”。
    uStemLowColor: { value: new THREE.Color('#12322a') },
    uStemHighColor: { value: new THREE.Color('#38273c') },
  };

  const shared = {
    color: new THREE.Color('#ffffff'),
    roughness: isSoftwareGl ? 0.62 : 0.52,
    metalness: 0.01,
    sheen: 0.2,
    sheenColor: new THREE.Color('#2f6a5c'),
    clearcoat: 0.16,
    clearcoatRoughness: 0.4,
    envMapIntensity: 0.3,
  } as const;

  // 叶柄 / 叶轴 / 花托：取茎的中段色
  const plainMaterial = new THREE.MeshPhysicalMaterial({
    ...shared,
    color: new THREE.Color('#1c4235'),
  });

  const material = new THREE.MeshPhysicalMaterial({ ...shared });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `
      uniform float uStemBendX;
      uniform float uStemBendZ;
      uniform float uStemBaseY;
      uniform float uStemHeight;
      varying float vStemWorldY;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float stemHeight01 = clamp((position.y - uStemBaseY) / uStemHeight, 0.0, 1.0);
      float stemBendWeight = stemHeight01 * stemHeight01;
      transformed.x += uStemBendX * stemBendWeight;
      transformed.z += uStemBendZ * stemBendWeight;
      vStemWorldY = position.y;
      `,
    );

    shader.fragmentShader =
      `
      uniform vec3 uStemLowColor;
      uniform vec3 uStemHighColor;
      uniform float uStemVisibleBottomY;
      varying float vStemWorldY;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      // 自下而上由青绿过渡到泛紫红：只在可见区间的上段过渡，下段保持稳定的绿
      float stemFlush = smoothstep(uStemVisibleBottomY, -0.02, vStemWorldY);
      stemFlush = smoothstep(0.5, 1.0, stemFlush);
      diffuseColor.rgb *= mix(uStemLowColor, uStemHighColor, stemFlush);
      `,
    );
  };

  material.customProgramCacheKey = () => 'botanical-stem-bend-v4';

  return {
    material,
    plainMaterial,
    setBend: (x: number, z: number) => {
      uniforms.uStemBendX.value = x;
      uniforms.uStemBendZ.value = z;
    },
  };
}
