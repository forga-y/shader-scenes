import * as THREE from 'three';
import type {
  FlowerColorSet,
  FlowerFrameState,
  PetalInstanceContext,
  PetalMaterialHandle,
} from '../../../../sources/procedural/botanical';
import type { FlowerLightRig } from '../../shared/lightRig';
import type { BotanicalPetalTextures } from './petalTextures';

interface PetalUniforms {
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
  uKeyLightDir: { value: THREE.Vector3 };
  uRimLightDir: { value: THREE.Vector3 };
  uKeyLightColor: { value: THREE.Color };
  uRimLightColor: { value: THREE.Color };
}

/**
 * 植物学次表面散射花瓣材质。
 *
 * 这一版相对上一版修了三个“视觉逻辑”问题：
 *
 * 1. **空间一致性**：上一版把视图空间的 `viewVec` 与世界空间的 `toHeartDir`、
 *    硬编码的 `studioBackLight` 直接点乘，两者根本不在同一个坐标系里，
 *    所谓“背光透射”既不随相机变化也不随灯光变化。这里统一到世界空间，
 *    并改用引擎提供的真实灯向。
 *
 * 2. **透射光必须被色素染色**：上一版的自发光是直接叠加的纯色，
 *    花瓣基部再暗也会被整片染亮，结果整朵花读成一种亮粉色。
 *    这里让透射项乘上色素，基部保持深色，色彩层次才出得来。
 *
 * 3. **薄壳自阴影**：封闭薄壳配合 `shadowSide = BackSide` 可以在不产生条纹 acne
 *    的前提下得到真实的层间遮挡——这是花瓣层次感的主要来源。
 */
export function createPetalMaterial(
  ctx: PetalInstanceContext,
  textures: BotanicalPetalTextures,
  lights: FlowerLightRig,
): PetalMaterialHandle {
  const uniforms: PetalUniforms = {
    uTime: { value: 0 },
    uSwaySpeed: { value: 0.85 },
    uGlowIntensity: { value: 0.82 },
    uSurgeWave: { value: 0 },
    uLayerRatio: { value: ctx.layerRatio },
    uBaseColor: { value: new THREE.Color('#24030e') },
    uMidColor: { value: new THREE.Color('#881337') },
    uTipColor: { value: new THREE.Color('#f43f7d') },
    uGlowColor: { value: new THREE.Color('#fb7185') },
    uCoreColor: { value: new THREE.Color('#ff9d6e') },
    uHeartPos: { value: new THREE.Vector3(0, 0.42, 0) },
    uThicknessMap: { value: textures.thicknessMap },
    uKeyLightDir: { value: lights.keyDirection },
    uRimLightDir: { value: lights.rimDirection },
    uKeyLightColor: { value: lights.keyColor },
    uRimLightColor: { value: lights.rimColor },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.veinDetailMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: ctx.roughness,
    metalness: 0.0,
    // 丝绒高光压低：sheen 过强会在整朵花上盖一层粉，抹掉色素层次
    sheen: 0.08,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#fb7185'),
    // 丝绒花瓣的镜面反射很弱：默认 specular 强度在强背光下会把
    // 背光侧的花瓣打成灰粉色，失去色素饱和度
    specularIntensity: 0.5,
    clearcoat: 0.03,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.12,
    side: THREE.DoubleSide,
    transparent: false,
    // 封闭薄壳只把背面写入阴影贴图：正面永远不会被自己的背面遮挡，
    // 因此既能得到层间投影，又不会在花瓣表面产生条纹 acne。
    shadowSide: THREE.BackSide,
  });

  // 所有花瓣共用同一个着色器程序；每片花瓣的差异全部走 uniform
  material.customProgramCacheKey = () => 'botanical-petal-sss-v8';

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
      float flutter = sin(swayPhase) * 0.028 + cos(swayPhase * 2.0) * 0.009;
      transformed.z += flutter * tipWeight * (0.4 + uLayerRatio * 0.6);
      transformed.y += cos(swayPhase) * 0.008 * tipWeight;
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
      uniform vec3 uKeyLightDir;
      uniform vec3 uRimLightDir;
      uniform vec3 uKeyLightColor;
      uniform vec3 uRimLightColor;
      varying vec2 vPetalUv;
      varying vec3 vPetalWorldPos;

      float petalHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      // Barré-Brisebois 薄壁透光：光从背面穿过花瓣到达眼睛
      float petalTranslucency(vec3 lightDir, vec3 normal, vec3 viewDir, float distortion, float power) {
        vec3 h = normalize(lightDir + normal * distortion);
        return pow(clamp(dot(viewDir, -h), 0.0, 1.0), power);
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float v = clamp(vPetalUv.y, 0.0, 1.0);
      float uCentered = abs(vPetalUv.x * 2.0 - 1.0);

      // 非均匀有机植物色素渐变。
      // 关键：主色必须占据花瓣的大部分面积，亮色只出现在薄缘。
      // 上一版从 v = 0.54 就开始过渡到亮色，结果整朵花只剩一种亮粉。
      float organicWarp = sin(vPetalUv.x * 9.0 + v * 5.0) * 0.035;
      float vOrganic = clamp(v + organicWarp, 0.0, 1.0);
      vec3 lowerGrad = mix(uBaseColor, uMidColor, smoothstep(0.02, 0.5, vOrganic));
      vec3 petalAlbedo = mix(lowerGrad, uTipColor, smoothstep(0.84, 1.0, vOrganic) * 0.62);
      // 侧缘略微提亮，模拟薄边色素沉积更少
      petalAlbedo = mix(petalAlbedo, uTipColor, smoothstep(0.8, 1.0, uCentered) * 0.12 * vOrganic);

      // 维管束处色素更浓：让受光面也有明度起伏，而不是一整片平涂
      float veinShade = texture2D(uThicknessMap, vPetalUv).r;
      petalAlbedo *= 0.86 + 0.2 * (1.0 - veinShade);

      // 花瓣基部深埋在其他花瓣之下，接收不到环境光。
      // 遮蔽强度随轮层变化：内轮几乎完全被包住，外轮基部仍然受光。
      // 参考图的暗部仍有微弱环境反光，因此最低遮蔽值适度提高，避免死黑。
      float baseShade = mix(0.24, 0.46, uLayerRatio);
      float cavityOcclusion = mix(baseShade, 1.0, smoothstep(0.0, 0.58, v));
      diffuseColor.rgb *= petalAlbedo * cavityOcclusion;
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      // 统一到世界空间：视图向量、法线、灯向必须同属一个坐标系
      vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
      vec3 worldViewDir = normalize(cameraPosition - vPetalWorldPos);
      float vGrad = clamp(vPetalUv.y, 0.0, 1.0);
      float thickness = texture2D(uThicknessMap, vPetalUv).r;
      vec3 pigment = diffuseColor.rgb;

      // 1. 花心暖光在花杯内壁的多次散射：越靠近花心、越薄越明显
      vec3 heartVec = vPetalWorldPos - uHeartPos;
      float distFromHeart = length(heartVec);
      float innerBowl = exp(-distFromHeart * 2.4) * (1.0 - uLayerRatio * 0.6) * (0.3 + 0.7 * thickness);

      // 2. 真实灯向的薄壁透光：主光与轮廓光都可能从背面穿过花瓣。
      //    透射必须由两部分相乘：
      //    - backface：光确实打在花瓣背面（法线与灯向反向），否则没有可透的光；
      //    - forward：透出的光朝观察者方向散射（视角相关的前向散射瓣）。
      //    只用前向瓣时，灯在侧后方（不是正后方）就会得到接近 0 的结果，
      //    逆光预设下花瓣永远亮不起来。系数不能太小：透射项还要乘被色素压暗的 tint。
      float keyBack = clamp(dot(-worldNormal, uKeyLightDir), 0.0, 1.0);
      float rimBack = clamp(dot(-worldNormal, uRimLightDir), 0.0, 1.0);
      float keyForward = petalTranslucency(uKeyLightDir, worldNormal, worldViewDir, 0.45, 2.6);
      float rimForward = petalTranslucency(uRimLightDir, worldNormal, worldViewDir, 0.35, 2.2);
      float keyTrans = keyBack * (0.5 + 0.5 * keyForward);
      float rimTrans = rimBack * (0.5 + 0.5 * rimForward);
      float thinMask = smoothstep(0.25, 0.92, thickness);
      vec3 transmitted =
        uKeyLightColor * keyTrans * 0.55 + uRimLightColor * rimTrans * 0.5;

      // 3. 掠射角边缘透光
      float rimFresnel = pow(1.0 - clamp(abs(dot(worldNormal, worldViewDir)), 0.0, 1.0), 3.6);

      // 4. 时间轴极光光浪：沿分支维管厚度图柔和流动
      float pulseBand = exp(-pow((vGrad - uSurgeWave) * 4.0, 2.0)) * smoothstep(0.01, 0.22, uSurgeWave);
      float vascularGlow = smoothstep(0.42, 0.88, thickness) * pulseBand * 0.3;

      // 5. 极细丝绒细胞星点高光
      float cellNoise = petalHash(floor(vPetalUv * vec2(110.0, 140.0)));
      float sparkle = smoothstep(0.992, 0.9998, cellNoise)
        * (0.3 + 0.7 * sin(uTime * 2.2 + cellNoise * 31.4))
        * (0.25 + rimFresnel * 0.75)
        * smoothstep(0.35, 0.95, vGrad);

      // 透射光被色素染色：这是“色彩深度”能成立的前提。
      // 主题色只占很小的比例，否则深色花瓣会被整体染亮。
      vec3 tint = mix(pigment, uGlowColor, 0.08);
      vec3 coreTint = mix(tint, uCoreColor * tint, 0.5);
      vec3 edgeTint = mix(tint, uTipColor * tint, 0.3);

      vec3 sssEmission =
        coreTint * innerBowl * 0.45 +
        edgeTint * (transmitted * thinMask + rimFresnel * 0.035 * thinMask + vascularGlow) +
        uTipColor * (sparkle * 0.16);

      totalEmissiveRadiance += sssEmission * uGlowIntensity;
      `,
    );
  };

  return {
    material,
    update: (frame: FlowerFrameState) => {
      uniforms.uTime.value = frame.elapsed;
      uniforms.uSwaySpeed.value = frame.swaySpeed;
      uniforms.uGlowIntensity.value = frame.glowIntensity;
      uniforms.uSurgeWave.value = frame.surgeWave;
      uniforms.uHeartPos.value.copy(frame.heartWorldPos);
    },
    applyColors: (colors: FlowerColorSet) => {
      const tint = ctx.tint;
      uniforms.uBaseColor.value.set(colors.base).multiply(tint);
      uniforms.uMidColor.value.set(colors.mid).multiply(tint);
      uniforms.uTipColor.value.set(colors.tip).multiply(tint);
      uniforms.uGlowColor.value.set(colors.glow).multiply(tint);
      uniforms.uCoreColor.value.set(colors.core).multiply(tint);
      material.sheenColor.set(colors.glow).multiply(tint);
    },
  };
}
