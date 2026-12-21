import * as THREE from 'three';

/**
 * 莲花花瓣材质：物理主体轨道（不是场主体）。
 *
 * 目标是「湿润、半透的薄蜡质花瓣」，而不是白瓷片或折纸。片元着色器分层实现：
 * - **双面法线**：单层薄壳 DoubleSide，背面翻转法线，内外表面都参与受光；
 * - **程序化微浮雕**：竖向纤维 + 叶脉的差分扰动世界法线，让光扫过时有细小的明暗起伏，
 *   打破程序化曲面「像塑料一样光滑」的第一印象；
 * - **宽漫反射 lobe**：wrap diffuse（(N·L + 0.42) / 1.42），读成蜡质散射而不是硬边；
 * - **半球环境光**：环境色按法线朝上程度加权（冷青天光从上方来）；
 * - **厚度透光 + 次表面散射**：越靠瓣尖越薄，天光从背后穿瓣；瓣缘薄处带一点透亮；
 * - **暖蜡内芯**：瓣根贴芯的蜡质透光 + 薄瓣透芯的琥珀（从内向外），只在近芯处出现；
 * - **水墨晕染**：爪部与瓣缘的色素沉积 + 低频墨云，边缘柔化（不是硬描边）；
 * - **湿蜡高光**：窄高光 + 宽软光两层，强度克制，不读成塑料镜面；
 * - **冷青菲涅尔**：只在朝向天光一侧的掠射角出现。
 *
 * 所有花瓣共享同一份灯光/配色 uniform 引用；每片只自带相位、层比与个体色差。
 * 光照状态由场景每帧写入（`LotusLightState`），材质本身不认识时间轴。
 */

export interface LotusPetalPalette {
  /** 花爪（基部）淡青 */
  claw: string;
  /** 瓣身素白 */
  body: string;
  /** 瓣尖薄透色 */
  tip: string;
  /** 瓣尖/瓣缘的淡绯色（白莲品种的色素沉积） */
  blush: string;
  /** 墨晕沉积色 */
  ink: string;
  /** 冷青菲涅尔边缘色 */
  rim: string;
  /** 暖蜡内芯透光色 */
  core: string;
}

export interface LotusLightState {
  /** 表面 → 天光光源方向（世界空间，已归一化） */
  beamDir: THREE.IUniform<THREE.Vector3>;
  beamColor: THREE.IUniform<THREE.Color>;
  /** 天光强度（叙事包络驱动） */
  beamEnergy: THREE.IUniform<number>;
  /** 光束在花体处的横向中心（世界 x，用于「光束扫过花瓣中轴」） */
  beamSweep: THREE.IUniform<number>;
  /** 光束横向半宽（世界单位） */
  beamWidth: THREE.IUniform<number>;
  /** 花托（暖蜡芯）位置 */
  corePos: THREE.IUniform<THREE.Vector3>;
  coreColor: THREE.IUniform<THREE.Color>;
  /** 暖蜡芯呼吸强度（叙事包络驱动） */
  coreEnergy: THREE.IUniform<number>;
  /** 极低冷环境色 */
  ambientColor: THREE.IUniform<THREE.Color>;
  /** 连续时间（秒），只用于极慢的纤维微闪 */
  time: THREE.IUniform<number>;
  /** 归一化进度（0..1），瓣尖轻颤用整数倍频保证循环无缝 */
  progress: THREE.IUniform<number>;
  /** 减弱动态时的运动系数（0..1） */
  motion: THREE.IUniform<number>;
}

export function createLotusLightState(): LotusLightState {
  return {
    beamDir: { value: new THREE.Vector3(-0.53, 0.848, -0.14).normalize() },
    beamColor: { value: new THREE.Color('#cfe9f2') },
    beamEnergy: { value: 0.2 },
    beamSweep: { value: 0 },
    beamWidth: { value: 0.9 },
    corePos: { value: new THREE.Vector3(0, 0.36, 0) },
    coreColor: { value: new THREE.Color('#ffb766') },
    coreEnergy: { value: 0.2 },
    ambientColor: { value: new THREE.Color('#0d1a20') },
    time: { value: 0 },
    progress: { value: 0 },
    motion: { value: 1 },
  };
}

export interface LotusPetalPaletteUniforms {
  claw: THREE.IUniform<THREE.Color>;
  body: THREE.IUniform<THREE.Color>;
  tip: THREE.IUniform<THREE.Color>;
  blush: THREE.IUniform<THREE.Color>;
  ink: THREE.IUniform<THREE.Color>;
  rim: THREE.IUniform<THREE.Color>;
  core: THREE.IUniform<THREE.Color>;
}

export function createLotusPetalPaletteUniforms(
  palette: LotusPetalPalette,
): LotusPetalPaletteUniforms {
  return {
    claw: { value: new THREE.Color(palette.claw) },
    body: { value: new THREE.Color(palette.body) },
    tip: { value: new THREE.Color(palette.tip) },
    blush: { value: new THREE.Color(palette.blush) },
    ink: { value: new THREE.Color(palette.ink) },
    rim: { value: new THREE.Color(palette.rim) },
    core: { value: new THREE.Color(palette.core) },
  };
}

export function applyLotusPetalPalette(
  uniforms: LotusPetalPaletteUniforms,
  palette: LotusPetalPalette,
): void {
  uniforms.claw.value.set(palette.claw);
  uniforms.body.value.set(palette.body);
  uniforms.tip.value.set(palette.tip);
  uniforms.blush.value.set(palette.blush);
  uniforms.ink.value.set(palette.ink);
  uniforms.rim.value.set(palette.rim);
  uniforms.core.value.set(palette.core);
}

export interface LotusPetalInstanceParams {
  /** 0 = 最内轮，1 = 最外轮 */
  layerRatio: number;
  /** 每片花瓣的相位（墨晕/纤维偏移 + 轻颤相位） */
  phase: number;
  /** 个体明度抖动（约 0.9–1.08） */
  valueJitter: number;
}

export function createLotusPetalMaterial(
  lights: LotusLightState,
  palette: LotusPetalPaletteUniforms,
  params: LotusPetalInstanceParams,
): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      // 共享引用：场景更新一次，全部花瓣同步
      uBeamDir: lights.beamDir,
      uBeamColor: lights.beamColor,
      uBeamEnergy: lights.beamEnergy,
      uBeamSweep: lights.beamSweep,
      uBeamWidth: lights.beamWidth,
      uCorePos: lights.corePos,
      uCoreColor: lights.coreColor,
      uCoreEnergy: lights.coreEnergy,
      uAmbientColor: lights.ambientColor,
      uTime: lights.time,
      uProgress: lights.progress,
      uMotion: lights.motion,
      uClawColor: palette.claw,
      uBodyColor: palette.body,
      uTipColor: palette.tip,
      uBlushColor: palette.blush,
      uInkColor: palette.ink,
      uRimColor: palette.rim,
      uCoreTint: palette.core,
      // 每片独立
      uLayerRatio: { value: params.layerRatio },
      uPhase: { value: params.phase },
      uValueJitter: { value: params.valueJitter },
    },
    vertexShader: /* glsl */ `
      uniform float uProgress;
      uniform float uPhase;
      uniform float uMotion;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec3 p = position;

        // 瓣尖轻颤：只动最薄的外缘，整数倍频让循环首尾连续
        float tipWeight = pow(uv.y, 1.9);
        float phase = uProgress * 6.2831853 * 3.0 + uPhase;
        float flutter = sin(phase + uv.x * 2.4) * 0.008
                      + sin(phase * 2.0 + uv.y * 4.2) * 0.003;
        p.z += flutter * tipWeight * uMotion;

        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBeamDir;
      uniform vec3 uBeamColor;
      uniform float uBeamEnergy;
      uniform float uBeamSweep;
      uniform float uBeamWidth;
      uniform vec3 uCorePos;
      uniform vec3 uCoreColor;
      uniform float uCoreEnergy;
      uniform vec3 uAmbientColor;
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uClawColor;
      uniform vec3 uBodyColor;
      uniform vec3 uTipColor;
      uniform vec3 uBlushColor;
      uniform vec3 uInkColor;
      uniform vec3 uRimColor;
      uniform vec3 uCoreTint;
      uniform float uLayerRatio;
      uniform float uPhase;
      uniform float uValueJitter;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash12(i);
        float b = hash12(i + vec2(1.0, 0.0));
        float c = hash12(i + vec2(0.0, 1.0));
        float d = hash12(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        return valueNoise(p) * 0.56
             + valueNoise(p * 2.07 + 3.1) * 0.28
             + valueNoise(p * 4.13 - 1.7) * 0.16;
      }

      // 竖向纤维：沿 v（爪→尖）拉伸的粗纤维 + 细丝 + 极细条纹。
      // 频率刻意压低：高频等距条纹在近景会读成折扇/贝壳的楞线，真实花瓣的纹理更软更稀。
      float fiberField(vec2 uv) {
        float coarse = valueNoise(vec2(uv.x * 11.0 + uPhase * 1.7, uv.y * 2.2 - uPhase));
        float fine = valueNoise(vec2(uv.x * 27.0 + uPhase * 4.1, uv.y * 5.0));
        float hair = valueNoise(vec2(uv.x * 58.0 + uPhase * 2.3, uv.y * 1.8));
        return coarse * 0.5 + fine * 0.32 + hair * 0.18;
      }

      // 叶脉：从瓣基向瓣尖辐射、被纤维扰动的细脉（0 = 无脉，1 = 脉心）。
      // 脉不是等距刻线：强度沿长度与宽度都被低频噪声断续调制，边缘处淡出。
      float veinField(vec2 uv, float fiber) {
        float phase = (uv.x + 0.07 * (fiber - 0.5)) * 34.0;
        float line = pow(1.0 - abs(sin(phase)), 3.0);
        float along = smoothstep(0.03, 0.34, uv.y);
        float vary = 0.35 + 0.65 * valueNoise(vec2(uv.x * 4.2 + uPhase * 2.1, uv.y * 2.3 - uPhase * 0.7));
        return line * along * vary;
      }

      void main() {
        vec2 uv = vUv;
        vec3 N = normalize(vWorldNormal);
        // 双面法线：薄瓣背面翻转法线，内外表面都受光
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float edge = abs(uv.x * 2.0 - 1.0);

        // ---- 程序化微浮雕：纤维 + 叶脉扰动法线 ----
        float fiber = fiberField(uv);
        float vein = veinField(uv, fiber);
        float fiberR = fiberField(uv + vec2(0.004, 0.0));
        float fiberU = fiberField(uv + vec2(0.0, 0.006));
        float veinR = veinField(uv + vec2(0.004, 0.0), fiberR);
        float veinU = veinField(uv + vec2(0.0, 0.006), fiberU);
        // 沿瓣宽方向的切线（世界空间近似）与沿瓣长的副切线
        vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-4));
        vec3 B = normalize(cross(N, T) + vec3(1e-4));
        float bumpX = (fiberR - fiber) * 2.4 + (veinR - vein) * 0.55;
        float bumpY = (fiberU - fiber) * 1.5 + (veinU - vein) * 0.32;
        vec3 Nb = normalize(N + T * bumpX * 0.42 + B * bumpY * 0.3);

        // ---- 基色：爪部淡青 → 瓣身素白 → 瓣尖薄透 ----
        vec3 base = mix(uClawColor, uBodyColor, smoothstep(0.0, 0.44, uv.y));
        base = mix(base, uTipColor, smoothstep(0.64, 1.0, uv.y));
        // 瓣身中段略偏暖（白莲的乳白感），只做极轻的色温偏移
        base = mix(base, base * vec3(1.04, 1.0, 0.95), smoothstep(0.26, 0.74, uv.y) * 0.7);
        // 低频色斑：同一片花瓣上也有极淡的冷暖/深浅斑驳（像手染的宣纸，不是纯色塑料）
        float mottle = fbm(vec2(uv.x * 3.1 - uPhase * 0.3, uv.y * 2.6 + uPhase * 0.5));
        base *= 0.955 + 0.09 * mottle;

        // ---- 水墨晕染：爪部沉积 + 瓣缘晕边（柔化，不是硬描边）+ 低频墨云 ----
        float inkNoise = fbm(vec2(uv.x * 2.4 + uPhase * 0.37, uv.y * 2.0 - uPhase * 0.21));
        float inkNoise2 = fbm(vec2(uv.x * 6.2 - uPhase * 0.2, uv.y * 4.4 + uPhase * 0.3));
        float clawInk = smoothstep(0.56, 0.0, uv.y) * (0.75 + 0.25 * inkNoise);
        float edgeInk = smoothstep(0.6, 1.0, edge) * (0.22 + 0.5 * uv.y) * (0.45 + 0.55 * inkNoise);
        float tipInk = smoothstep(0.9, 1.0, uv.y) * 0.14;
        float inkCloud = smoothstep(0.44, 0.86, fbm(vec2(uv.x * 1.4 + uPhase * 0.6, uv.y * 1.2 - uPhase * 0.4)));
        float wash = clamp(clawInk * 0.8 + edgeInk * 0.62 + tipInk + inkCloud * 0.3
                         + (inkNoise - 0.5) * 0.62 + (inkNoise2 - 0.5) * 0.26, 0.0, 1.0);
        base = mix(base, uInkColor, wash * (0.5 + 0.3 * inkNoise));
        base *= mix(1.0, 0.8, wash * 0.75);

        // 瓣尖/瓣缘的淡绯：白莲品种常见的色素沉积。天光熄灭的墨寂段，
        // 这点固有色是花瓣仍被读成「花」而不是青灰叶片的关键；外轮更重、内轮更淡。
        float blushNoise = fbm(vec2(uv.x * 2.2 + uPhase * 0.8, uv.y * 1.7 - uPhase * 0.4));
        float blush = smoothstep(0.52, 1.0, uv.y)
                    * (0.4 + 0.6 * smoothstep(0.15, 0.95, edge))
                    * (0.55 + 0.45 * uLayerRatio)
                    * (0.6 + 0.4 * blushNoise);
        base = mix(base, uBlushColor, blush * 0.62);

        // ---- 纤维与叶脉的明度调制（只留一点极淡的丝理，近景才读得出来）----
        base *= 0.93 + 0.14 * fiber;
        base *= 1.0 - 0.055 * vein;
        base *= uValueJitter;

        // ---- 假环境遮蔽：瓣根最暗，内轮（被外轮挡住）略暗 ----
        float ao = mix(0.52, 1.0, smoothstep(0.0, 0.36, uv.y));
        ao *= mix(0.84, 1.0, 1.0 - uLayerRatio * 0.6);

        // ---- 天光：宽漫反射 lobe + 光束横向扫掠遮罩 ----
        float sweep = exp(-pow((vWorldPos.x - uBeamSweep) / max(uBeamWidth, 0.05), 2.0));
        float beamGate = (0.14 + 0.86 * uBeamEnergy) * (0.24 + 0.76 * sweep);
        float ndl = dot(Nb, uBeamDir);
        float wrap = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);
        float diffuse = wrap * wrap;
        // 半球环境光：朝上的面多接一点冷青天光
        float hemi = 0.55 + 0.45 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

        // 冷青透射：越靠瓣尖越薄，天光从背后穿瓣。
        // 逆光下叶脉与纤维会挡住一部分透射光——所以背光面不是一块均匀发光的白瓷，
        // 而是能看到比正面更清楚的丝理（这是「薄瓣」最可信的线索）。
        float thin = smoothstep(0.12, 1.0, uv.y);
        float back = pow(clamp(dot(-Nb, uBeamDir), 0.0, 1.0), 1.25);
        float transWeave = (1.0 - 0.15 * vein) * (0.88 + 0.12 * fiber);
        float skyTrans = back * (0.25 + 0.75 * thin) * (0.35 + 0.65 * sweep) * uBeamEnergy * transWeave;

        // 暖蜡内芯：两层——瓣根贴芯的蜡质透光 + 瓣身薄处从内芯透出的琥珀
        vec3 toCore = uCorePos - vWorldPos;
        float coreDist = length(toCore);
        vec3 coreDir = toCore / max(coreDist, 1e-3);
        float coreFacing = clamp(dot(Nb, coreDir), 0.0, 1.0);
        float coreFall = exp(-coreDist * 1.15);
        float nearCore = 1.0 - smoothstep(0.16, 0.62, uv.y);
        // 只有真正朝向花心的那一面（内表面）才吃暖蜡光：外表面背对花心，不能整圈发亮，
        // 否则从低机位看花脚是一道发光灯带，而不是被花瓣包住的暖芯
        float wax = pow(coreFacing, 1.6) * coreFall * nearCore * uCoreEnergy;
        // 薄瓣透出内芯：光从花心穿过花瓣到达我们看见的这一面
        float coreThrough = pow(clamp(dot(-Nb, coreDir), 0.0, 1.0), 1.4) * coreFall
                          * smoothstep(0.16, 0.9, thin) * uCoreEnergy;

        // 冷青菲涅尔：只在朝向天光的一侧，掠射角才出现
        float fres = pow(1.0 - clamp(abs(dot(Nb, V)), 0.0, 1.0), 3.0);
        float rimFacing = clamp(ndl * 0.65 + 0.45, 0.0, 1.0);
        float rim = fres * rimFacing * (0.2 + 0.8 * uBeamEnergy) * (0.28 + 0.72 * sweep);

        // 湿蜡高光：窄高光 + 宽软光两层，克制
        vec3 H = normalize(uBeamDir + V);
        float nh = max(dot(Nb, H), 0.0);
        float sheen = (pow(nh, 46.0) * 0.22 + pow(nh, 9.0) * 0.05)
                    * uBeamEnergy * sweep * (0.3 + 0.7 * thin);

        // ---- 合成 ----
        // 环境光不能整片乘冷青：墨寂段天光接近熄灭，若只乘 uAmbientColor，
        // 乳白瓣会被染成青灰叶子。混一半中性底噪，保留花瓣自己的暖白/淡绯固有色。
        vec3 ambientTint = mix(vec3(0.085), uAmbientColor, 0.5);
        vec3 col = base * ambientTint * (0.8 + 0.3 * (1.0 - uLayerRatio)) * ao * hemi;
        // 极弱的固有色底噪：墨寂段天光≈0 时，花瓣仍保留一点自身色相（暖白 / 淡绯），
        // 不是只剩环境光把乳白染成青灰。随天光亮起后这一项相对可忽略。
        col += base * (0.04 + 0.02 * blush) * (0.4 + 0.6 * hemi);
        col += base * uBeamColor * diffuse * beamGate * 0.96 * ao;
        // 冷调补光：让背光面保留一点青灰层次而不是死黑
        col += base * uBeamColor * 0.14 * (0.4 + 0.6 * (1.0 - uLayerRatio)) * beamGate;
        col += mix(uBeamColor, uTipColor, 0.5) * (0.5 + 0.5 * base) * skyTrans * 0.82;
        // 暖蜡：贴芯蜡质 + 薄瓣透芯，只在瓣根与内轮可见
        col += mix(uCoreColor, uCoreTint, 0.5) * wax * (0.55 + 0.45 * base) * 1.25;
        col += mix(uCoreColor, uCoreTint, 0.35) * (0.35 + 0.65 * base) * coreThrough * 0.85;
        col += uRimColor * rim * 0.85;
        col += uBeamColor * sheen;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  return material;
}
