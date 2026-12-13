import * as THREE from 'three';
import type { BotanicalPetalTextures } from './PetalTextureGenerator';

export interface PetalUniforms {
  uTime: { value: number };
  uSwaySpeed: { value: number };
  uGlowIntensity: { value: number };
  uSurgeWave: { value: number };
  uLayerRatio: { value: number };
  uBaseColor: { value: THREE.Color };
  uMidColor: { value: THREE.Color };
  uTipColor: { value: THREE.Color };
  uGlowColor: { value: THREE.Color };
  uCoreColor: { value: THREE.Color };
  uHeartPos: { value: THREE.Vector3 };
  uThicknessMap: { value: THREE.Texture };
}

export interface PetalMaterialHandle {
  material: THREE.MeshPhysicalMaterial;
  uniforms: PetalUniforms;
  /** 同一层内的瓣间色差，避免整层完全同色 */
  tint: THREE.Color;
}

/**
 * 植物学次表面散射丝绒花瓣材质：
 * 1. 使用透明关闭 (transparent: false) 保证 52 片重叠花瓣零深度排序闪烁，
 *    同时使 Three.js 水珠 Transmission 折射通道能够真实捕捉并折射花瓣色彩与叶脉。
 * 2. 结合 512x512 分支维管法线贴图与透光厚度图，在 GLSL 中计算基于花心暖光源与
 *    背光方向的双路物理近似次表面散射（Backlit SSS）与暗夜重瓣明暗反差。
 */
export function createPetalMaterial(
  layerRatio: number,
  textures: BotanicalPetalTextures,
): PetalMaterialHandle {
  const uniforms: PetalUniforms = {
    uTime: { value: 0 },
    uSwaySpeed: { value: 0.85 },
    uGlowIntensity: { value: 0.72 },
    uSurgeWave: { value: 0 },
    uLayerRatio: { value: layerRatio },
    uBaseColor: { value: new THREE.Color('#24030e') },
    uMidColor: { value: new THREE.Color('#881337') },
    uTipColor: { value: new THREE.Color('#f43f7d') },
    uGlowColor: { value: new THREE.Color('#fb7185') },
    uCoreColor: { value: new THREE.Color('#ff9d2e') },
    uHeartPos: { value: new THREE.Vector3(0, 0.42, 0) },
    uThicknessMap: { value: textures.thicknessMap },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.veinDetailMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.62 + layerRatio * 0.1,
    metalness: 0.0,
    sheen: 0.38,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#fb7185'),
    clearcoat: 0.04,
    clearcoatRoughness: 0.48,
    envMapIntensity: 0.15,
    side: THREE.DoubleSide,
    transparent: false,
  });

  material.customProgramCacheKey = () => `peony-botanical-sss-v4-${layerRatio.toFixed(2)}`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `
      uniform float uTime;
      uniform float uSwaySpeed;
      uniform float uLayerRatio;
      varying vec2 vPetalUv;
      varying vec3 vPetalWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vPetalUv = uv;
      float tipWeight = pow(uv.y, 1.55);
      float cycleTime = (uTime / 12.0) * 6.2831853 * max(0.35, uSwaySpeed);
      float swayPhase = cycleTime + uLayerRatio * 2.2 + position.x * 1.65;
      float flutter = sin(swayPhase) * 0.032 + cos(swayPhase * 2.0) * 0.011;
      transformed.z += flutter * tipWeight * (0.4 + uLayerRatio * 0.6);
      transformed.y += cos(swayPhase) * 0.01 * tipWeight;
      vec4 petalWorld = modelMatrix * vec4(transformed, 1.0);
      vPetalWorldPos = petalWorld.xyz;
      `,
    );

    shader.fragmentShader =
      `
      uniform float uTime;
      uniform float uGlowIntensity;
      uniform float uSurgeWave;
      uniform float uLayerRatio;
      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uGlowColor;
      uniform vec3 uCoreColor;
      uniform vec3 uHeartPos;
      uniform sampler2D uThicknessMap;
      varying vec2 vPetalUv;
      varying vec3 vPetalWorldPos;

      float petalHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float v = clamp(vPetalUv.y, 0.0, 1.0);
      float uCentered = abs(vPetalUv.x * 2.0 - 1.0);

      // 非均匀有机植物色素渐变：花爪暗绒深红 -> 花腹饱和玫瑰 -> 薄缘柔亮渐层
      float organicWarp = sin(vPetalUv.x * 9.0 + v * 5.0) * 0.035;
      float vOrganic = clamp(v + organicWarp, 0.0, 1.0);
      vec3 lowerGrad = mix(uBaseColor, uMidColor, smoothstep(0.06, 0.58, vOrganic));
      vec3 petalAlbedo = mix(lowerGrad, uTipColor, smoothstep(0.54, 1.0, vOrganic));
      petalAlbedo = mix(petalAlbedo, uTipColor, smoothstep(0.7, 1.0, uCentered) * 0.22 * vOrganic);

      // 重瓣遮蔽压暗，形成真实的明暗对照摄影立体感
      float cavityOcclusion = mix(0.32, 1.0, smoothstep(0.0, 0.5, v)) * (0.68 + 0.32 * uLayerRatio);
      diffuseColor.rgb *= petalAlbedo * cavityOcclusion;
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      vec3 viewVec = normalize(vViewPosition);
      vec3 surfNorm = normalize(normal);
      float vGrad = clamp(vPetalUv.y, 0.0, 1.0);
      float thickness = texture2D(uThicknessMap, vPetalUv).r;

      // 1. 内层花心暖金光源次表面散射（SSS）：越靠近花心杯底、视角越迎向花心透光越明显
      vec3 heartVec = vPetalWorldPos - uHeartPos;
      float distFromHeart = length(heartVec);
      vec3 toHeartDir = normalize(heartVec + vec3(0.0001));
      // 视角沿透射光出射方向增强（Wrap Backlit SSS）
      float viewWorldBack = pow(clamp(dot(-viewVec, toHeartDir) * 0.5 + 0.5, 0.0, 1.0), 1.65);
      float innerBowlGlow = exp(-distFromHeart * 2.05) * (1.0 - uLayerRatio * 0.62) * (0.35 + 0.65 * thickness);

      // 2. 侧后逆光穿透薄瓣边缘（Thin-Walled Translucency）
      vec3 studioBackLight = normalize(vec3(-0.35, 0.42, -0.84));
      float backWrap = pow(clamp(dot(viewVec, -studioBackLight + surfNorm * 0.42), 0.0, 1.0), 2.8);
      float rimFresnel = pow(1.0 - clamp(abs(dot(surfNorm, viewVec)), 0.0, 1.0), 3.4);
      float thinEdgeSSS = (backWrap * 0.24 + rimFresnel * 0.14) * smoothstep(0.3, 0.96, thickness);

      // 3. 时间轴极光光浪：沿分支维管厚度图柔和流动
      float pulseBand = exp(-pow((vGrad - uSurgeWave) * 4.0, 2.0)) * smoothstep(0.01, 0.22, uSurgeWave);
      float vascularGlow = smoothstep(0.42, 0.88, thickness) * pulseBand * 0.28;

      // 4. 极细丝绒细胞星点高光（仅在薄缘与受光面稀疏闪烁）
      float cellNoise = petalHash(floor(vPetalUv * vec2(110.0, 140.0)));
      float sparkle = smoothstep(0.992, 0.9998, cellNoise)
        * (0.3 + 0.7 * sin(uTime * 2.2 + cellNoise * 31.4))
        * (0.25 + rimFresnel * 0.75)
        * smoothstep(0.35, 0.95, vGrad);

      vec3 coreTint = mix(uGlowColor, uCoreColor, 0.68);
      vec3 edgeTint = mix(uGlowColor, uTipColor, 0.45);
      vec3 sssEmission =
        coreTint * (innerBowlGlow * (0.34 + 0.24 * viewWorldBack)) +
        edgeTint * (thinEdgeSSS + vascularGlow) +
        uTipColor * (sparkle * 0.35);

      totalEmissiveRadiance += sssEmission * uGlowIntensity;
      `,
    );
  };

  return { material, uniforms, tint: new THREE.Color(1, 1, 1) };
}
