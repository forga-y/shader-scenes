import * as THREE from 'three';

/**
 * 记忆之树是「场主体」，不是物理主体。
 *
 * 它不该有树皮、木纹、兰伯特受光或实体根系。剪影在这里只定义粒子场与
 * 能量路径的外轮廓；着色要回答的是"光如何分布、何时点亮"，而不是
 * "这是什么材质"。
 *
 * 边界（docs/11 / docs/16）：
 * - 本文件只保留**属于这棵树本身**的场主体着色器：
 *     1. `Filament`   —— 能量丝，只携带 aFlow 拓扑与时间轴波前；
 *     2. `Canopy` / `CrownHaze` —— 沿丝的高频光点 + 由柳树包络约束的体积累积；
 *     3. `SeedGlow`   —— 根部火种。
 * - 与"这棵树是什么"无关的氛围层（水面、倒影、光束、薄雾、柔光晕、
 *   氛围雾、飘落光粒、萤火）已经迁到 `src/effects/`，别的场景可以直接复用。
 *
 * 但"场主体"不等于"没有体积"。第三轮方案（docs/15）明确指出：
 * 上一版枝干读成"玻璃纸带 / 塑料吸管"，冠层读成"撒了一把沙"，
 * 根因不是颜色不对，而是**明暗关系缺失**——同一枝段法线朝向不同，
 * 输出却完全一样；加法混合 + 双面渲染让整根枝条亮度均一。
 * 所以本版给能量丝补回三样东西（仍然是加法光，不是 PBR 材质）：
 *
 *   1. **圆管截面**：`core = pow(abs(dot(N, V)), 1.4)`，正对相机的中线最亮、
 *      两侧自然收暗——这是把"带子"读成"圆棒"的关键一步；
 *   2. **大气透视**：后枝比前枝暗 30–45%，纵深立刻出来；
 *   3. **持续电流**：沿 flow 方向流动的细亮纹，让枝干"一直在呼吸"。
 */

export interface FilamentUniforms extends Record<string, THREE.IUniform> {
  uVeinColor: THREE.IUniform<THREE.Color>;
  uRootColor: THREE.IUniform<THREE.Color>;
  uPulseColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  /** 波前在 flow 空间的位置（0 根尖 → 1 冠梢），由时间轴驱动 */
  uPulseHead: THREE.IUniform<number>;
  uPulseWidth: THREE.IUniform<number>;
  uPulseStrength: THREE.IUniform<number>;
  uIgnite: THREE.IUniform<number>;
  uFogDensity: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  /** 时间：驱动沿 flow 流动的电流纹 */
  uTime: THREE.IUniform<number>;
  /** 相机到主体中心的距离（每帧写入），用于大气透视 */
  uCenterDist: THREE.IUniform<number>;
  /** 大气透视强度：低机位压低，高机位放开 */
  uDepthFade: THREE.IUniform<number>;
  /** 镜像面世界高度；本体材质设为 -1e3 表示不参与倒影渐隐 */
  uMirrorY: THREE.IUniform<number>;
  /** 倒影能量倍率（本体为 1） */
  uMirrorEnergy: THREE.IUniform<number>;
  /** 根尖火种的强度（0..1）：火种亮时把周围一圈根与主干基部照成暖色 */
  uEmberGlow: THREE.IUniform<number>;
  /** 火种在**物体空间**的位置（倒影里自动落到镜像火种处） */
  uEmberPos: THREE.IUniform<THREE.Vector3>;
  /**
   * 沉睡霜络的可见度（0..1）。
   * v6 叙事要求开场"只能看到火种"，所以本场景传 0（树完全沉进黑暗）；
   * 其它需要冷色轮廓的复用场景可传 1。
   */
  uFrost: THREE.IUniform<number>;
}

const FILAMENT_VERTEX = /* glsl */ `
  attribute float aFlow;
  attribute float aHeight;
  attribute float aAngle;

  uniform float uMirrorY;

  varying float vFlow;
  varying float vHeight;
  varying float vAngle;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vWorldPos;
  varying vec3 vObjPos;

  void main() {
    vFlow = aFlow;
    vHeight = aHeight;
    vAngle = aAngle;
    // 物体空间坐标：火种照明用它算距离，镜像组翻转后倒影的暖光仍然落在镜像火种上
    vObjPos = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    // 视角空间法线：圆管截面靠它做"中线亮、两侧暗"。
    // 镜像组 scale.y = -1 会翻转手性，法线必须用 normalMatrix 而不是
    // 直接变换，否则倒影的亮芯会跑到错误的一侧。
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const FILAMENT_FRAGMENT = /* glsl */ `
  uniform vec3 uVeinColor;
  uniform vec3 uRootColor;
  uniform vec3 uPulseColor;
  uniform float uEnergy;
  uniform float uPulseHead;
  uniform float uPulseWidth;
  uniform float uPulseStrength;
  uniform float uIgnite;
  uniform float uFogDensity;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uCenterDist;
  uniform float uDepthFade;
  uniform float uMirrorY;
  uniform float uMirrorEnergy;
  uniform float uEmberGlow;
  uniform vec3 uEmberPos;
  uniform float uFrost;

  varying float vFlow;
  varying float vHeight;
  varying float vAngle;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vWorldPos;
  varying vec3 vObjPos;

  void main() {
    // 这不是树皮：没有纹理、没有兰伯特。它是能量行进的拓扑路径，
    // 但必须有**截面**——否则一根粗枝就是一条等宽的亮带（玻璃纸带）。
    float d = abs(vFlow - uPulseHead);
    float w = uPulseWidth * (1.0 + vFlow * 0.9);
    float band = exp(-pow(d / w, 2.0)) * uPulseStrength;

    // 有了岛之后，洲面在 y≈-0.10：地面以上的根（中心 y≈-0.08..0）必须**完全可见**，
    // 真正埋进土里的那一段（y < -0.25）才收暗——而且它本来就被不透明的岛体遮住。
    float rootGate = smoothstep(-0.48, 0.06, vHeight);
    // 细枝保持暗色骨架：只让主干与粗枝携带能量基色和上行光带。
    // 旧版只衰减了光带，基色仍铺满全部细枝——冠层被成百上千根亮线刷白，
    // 读成"冰丝/电弧"，金色火花完全被盖住。
    float twigDamp = 1.0 - 0.74 * smoothstep(0.45, 0.86, vFlow);

    // ---- 圆管截面 ----
    // 材质用 FrontSide 剔除了远侧壁：看到的只有靠近相机的半圈管壁，
    // 于是 N·V 在管子中线接近 1、到轮廓边缘降到 0，亮度自然收成圆棒。
    // （旧版 DoubleSide + 加法混合让前后壁一起叠加，abs(N·V) 又把背壁
    //  重新点亮，整根管子才读成均匀的半透明"玻璃纸带"。）
    float ndv = clamp(dot(normalize(vViewNormal), normalize(-vViewPos)), 0.0, 1.0);
    float core = pow(ndv, 2.4);
    // 亮芯 + 暗壁：拆成两个分量而不是整体一个亮度。
    // 粗枝因此读成"深色导管里流着光"，而不是一条发亮的胶管。
    // body 压到 0.08：轮廓边缘几乎全暗，管子才没有一条硬邦邦的剪影边。
    float body = 0.08;
    float coreMix = body + (1.0 - body) * core;

    // 方向高光：视空间里"光从右上来"，在圆管上形成一道偏心的亮脊。
    // 正对相机的圆管高光偏右上，这一道亮脊是圆截面最直接的读法，
    // 也呼应背景月光丝带的方向（docs/15 §4.1 / §4.5）。
    vec3 viewDir = normalize(-vViewPos);
    vec3 lightDir = normalize(vec3(0.5, 0.62, 0.6));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(clamp(dot(normalize(vViewNormal), halfVec), 0.0, 1.0), 16.0);

    // ---- 大气透视 ----
    // 后枝比前枝暗 30–45%：全场加法混合、不写深度时，
    // 没有这层就没有任何纵深，前枝与后枝一样亮 = 平面贴画。
    float depthFade = 1.0 - uDepthFade * clamp((length(vViewPos) - uCenterDist) / 4.0, -1.0, 1.0);
    depthFade = clamp(depthFade, 0.22, 1.0);

    // ---- 持续电流 ----
    // 沿 flow 方向流动的细亮纹。之前只有一道波前，其余时间是死的；
    // 有了电流，枝干"一直在呼吸"。只在粗枝上出现，
    // 细枝上闪成高频噪点反而脏。
    float flowPhase = fract(vFlow * 14.0 - uTime * 0.55);
    float current = pow(1.0 - abs(flowPhase * 2.0 - 1.0), 12.0);
    current *= (1.0 - smoothstep(0.30, 0.52, vFlow)) * twigDamp;

    // 沿程轻微起伏：避免长直段读成等亮度的直尺。
    float along = 0.88 + 0.12 * sin(vFlow * 41.0 - uTime * 0.7);

    // ---- 树皮 / 根的纵向纤维（v6.1） ----
    // 周向坐标 vAngle 与沿程 vFlow 构成长轴沿管轴的脊线：
    // 5 条主脊 + 13 条细纹（相位随 flow 缓慢游走，脊线会分叉、汇合），
    // 再加横向裂纹把长脊截断。所有周向项都是整数倍 2π，接缝处连续。
    // 只给根与主干（flow < 0.6）：细枝上这些高频纹理会闪成噪点。
    float barkGate = 1.0 - smoothstep(0.34, 0.60, vFlow);
    float ridge = sin(vAngle * 6.2831853 * 5.0 + sin(vFlow * 8.0 + vAngle * 6.2831853 * 2.0) * 1.25 + vFlow * 2.5);
    float fine = sin(vAngle * 6.2831853 * 13.0 + sin(vFlow * 17.0 + vAngle * 6.2831853 * 3.0) * 1.4);
    // 横向裂纹只在局部出现：整条根布满环状裂纹会读成"竹节 / 蚯蚓"
    float crackMask = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(vFlow * 23.0 + vAngle * 6.2831853 * 3.0 + 1.3));
    float crack = smoothstep(0.84, 1.0, sin(vFlow * 68.0 + vAngle * 6.2831853 * 2.0 + ridge * 1.6)) * crackMask;
    // 以 1 为均值：亮脊 +0.26、细纹 +0.12、裂纹 −0.09——加纹理但不改整体亮度
    float bark = 0.95 + 0.26 * ridge + 0.12 * fine - 0.09 * crack;
    float barkMod = mix(1.0, clamp(bark, 0.45, 1.40), barkGate);

    vec3 base = mix(uRootColor, uVeinColor, rootGate);
    // 骨架是"暗能量脉络"，不是黑线：受光基色随 ignite 亮起，
    // 波前（band）是沿主干上行的暖色光带——比基色亮一个量级。
    //
    // 波前的亮度必须克制：加法混合下，粗枝的几何片相互重叠，每层贡献
    // 0.09 就会叠到 1.0+ 直接 clip 成白色，金色脉冲读成"白带"。把强度
    // 压到约 1/2、并让脉冲色偏暖橙，叠加后仍是暖金而不是过曝白。
    // ---- 沉睡霜络（月光轮廓） ----
    // 树未醒时，能量丝不该完全消失：月光打在管壁**掠射**的边缘（ndv→0）上，
    // 给整棵树勾出一层冷色轮廓。1–2px 宽的细枝整根都落在轮廓带里，
    // 冠层于是读成一片霜络；主干只留一道边，仍是暗的。
    // 暖光上行（uIgnite 升高）时霜络退场，把轮廓让给金色。
    // 注意它不能乘 coreMix——coreMix 正是"只让管芯亮"的因子，
    // 乘上去霜络就只剩下主干中线一条细线，定场镜头里整棵树又消失了。
    float dormant = 1.0 - smoothstep(0.38, 0.90, uIgnite);
    float rim = pow(1.0 - ndv, 2.6);
    float rimGate = (0.45 + 0.55 * twigDamp) * (0.25 + 0.75 * rootGate);
    // 远景补偿：定场镜头里细枝在屏幕上不足 1px，抗锯齿与色度抽样会把它平均掉，
    // 霜络整片消失。按相机到主体的距离把能量补回来（近景几乎不变），
    // 就像真实镜头里远景细密结构靠泛光才留得住。
    float rimBoost = clamp(uCenterDist / 6.0, 0.85, 2.6);
    // 近景收手：霜络是"远景轮廓装置"。贴近时整棵树应当沉进暗部，只留火种一点暖光——
    // 否则一根发白的粗干会把火种压成"贴上去的球"，枝桠读成白铁丝。
    float wide = smoothstep(4.5, 11.0, uCenterDist);
    float frostBody = mix(0.10, 1.0, wide);
    float frostRim = mix(0.35, 1.0, wide);
    // 近景收手（v5 / v6 调整）：微距机位里骨架整体压暗，避免加法混合把并排的根叠成玻璃片。
    // v6 起近相机的压暗交给逐片元的 nearFade，这里只保留一档温和的全局收手（0.45→0.72），
    // 否则 S2 微距里沿主干上行的波前会被压得看不见。
    float closeDim = mix(0.72, 1.0, smoothstep(3.2, 7.0, uCenterDist));
    vec3 moonTint = mix(uVeinColor, vec3(0.40, 0.60, 0.84), 0.30);

    // ---- 火种照明 ----
    // 火种是画面里唯一的暖光源，它必须真的照亮周围：根弧、主干基部。
    // 距离在**物体空间**里算：镜像克隆共用同一份 attribute，倒影里的暖光自动落在镜像火种处。
    float emberDist = length(vObjPos - uEmberPos);
    float emberFall = exp(-emberDist * 3.0) * uEmberGlow;
    float emberMix = 0.35 + 0.65 * coreMix;
    vec3 emberTint = uPulseColor * vec3(1.0, 0.74, 0.44);

    vec3 pulse = mix(uPulseColor * vec3(1.0, 0.82, 0.6), vec3(1.0, 0.93, 0.80), 0.28);
    // 波前经过时把冷色基色与霜络一起压掉：加法混合里冷青基色（B 通道很高）
    // 与暖金波前叠加会直接去饱和成"粉白灰"，读不出"金色光带"。
    // 这不是物理衰减，而是调色上的"让位"——光带经过之处只留暖色。
    float wave = 1.0 - 0.78 * clamp(band, 0.0, 1.0);

    // ---- 波前扫过后的"已点亮"区域（v6 叙事） ----
    // uPulseHead 从 0 走到 1.16（超过 1.0 才能把冠梢也扫完）。
    // 头前 litGate = 0（树是黑的），头后 litGate = 1（留在身后的树干亮着），
    // 中间 0.08 的过渡带就是"光刚刚走过"的轨迹——整棵树因此是自下而上被点亮的，
    // 而不是像旧版那样靠一个全局 uIgnite 让所有枝干同时变亮。
    // 已点亮区域只从主干基部开始（flow ≥ 0.18）：根系不进入"常亮"状态——
    // 板根是 9 根粗管围着主干并行下地的重叠区，常亮会叠成一圈发白的玻璃笼；
    // 根只接受火种暖光与路过的波前，光过去之后根重新沉回暗处，亮的是主干与枝。
    float litGate = (1.0 - smoothstep(uPulseHead - 0.06, uPulseHead + 0.02, vFlow)) * smoothstep(0.18, 0.30, vFlow);
    float lit = litGate * uIgnite;
    // 波前不经过根系（rootCarry：flow 0.16→0.26 从 0 升到 1）：板根的上端是贴着主干
    // 并排下地的开口管段，波前贴着镜头经过根颈时必然叠成几片白纸。让能量从主干基部
    // 亮起——火种在脚下，光沿着树干冲上去——根只留火种暖光，光过去后重新沉回暗处。
    float rootCarry = smoothstep(0.16, 0.26, vFlow);
    // 近相机渐隐：微距机位离根、干只有 1.5–2.5 个单位，高亮粗管贴着镜头会整片 clip 成
    // 白纸片（开口管段 + 加法叠加在 1–2px 内从白热跳到硬边）。贴着镜头的丝压暗，
    // 3.2 单位外恢复全亮——微距里看到的是"能量从脚下一路亮着冲上去"，而不是堵在镜头前的白块。
    float nearFade = smoothstep(1.2, 3.2, length(vViewPos));
    // 根颈柔和收手：主干基部外扩处（vHeight < 0.8）略暗一点，避免与板根重叠处过曝。
    float crownDim = mix(0.60, 1.0, smoothstep(0.0, 0.8, vHeight));
    // 所有亮度项统一乘 coreMix：光只能从"正对相机的管芯"透出来，
    // 轮廓边缘自然收暗——这是把带子读成圆棒的物理依据。
    // v6：亮部要"非常亮"才有对比——点亮后的基色、波前、电流与高光整体抬到 HDR 量级，
    // 由 ACES 压出白热管芯 + 琥珀色边缘，再交给 Bloom 晕开。
    vec3 col = (base * (0.05 + 1.90 * lit * crownDim) * barkMod * wave * (0.35 + 0.65 * twigDamp) * along * closeDim * nearFade
             + pulse * band * twigDamp * 2.2 * rootCarry * mix(0.62, 1.0, crownDim) * nearFade
             + uPulseColor * current * (0.04 + 0.40 * lit * crownDim) * closeDim * nearFade) * coreMix
             + mix(uVeinColor, pulse, 0.55) * spec * (0.05 + 0.50 * lit * crownDim + 0.55 * band * rootCarry) * twigDamp * closeDim * nearFade
             // 霜络：管身（coreMix 收暗，仍是圆管）+ 掠射边缘（rim）；uFrost = 0 时整项关闭
             + moonTint * dormant * uFrost * wave * rimGate * (coreMix * 0.50 * frostBody + rim * rimBoost * 0.42 * frostRim)
             // 火种照明：近处暖光渗进根与干（同样带树皮纹理，根才读成木质而不是发光管）
             + emberTint * emberFall * emberMix * 0.80 * barkMod * nearFade;

    float dist = length(vViewPos);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);

    // ---- 镜像渐隐 ----
    // 倒影向深处渐隐：本体材质 uMirrorY = -1e3，smoothstep 恒为 1，行为不变。
    // 渐隐跨度必须覆盖整棵压缩后的镜像树（水面下 6.75*0.34 ≈ 2.30），否则冠层倒影会被整段裁掉，
    // 只剩根尖一点橙斑——画面里看起来就是"没有倒影"。
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldPos.y);

    // 加法混合是 SrcAlpha × SrcColor + Dst：亮度由 col 与 alpha 的乘积决定。
    // 点亮态 alpha 必须给足（旧版 0.17 的系数让乘积只有 0.02 量级，整棵树淡得发灰）。
    float alpha = uOpacity * ((0.02 + 0.54 * lit * crownDim) * wave * twigDamp * nearFade + band * 0.62 * twigDamp * rootCarry * nearFade) * mix(0.03, 1.0, rootGate) * closeDim;
    float fogGate = clamp(1.0 - fog, 0.0, 1.0);
    alpha *= fogGate;
    // alpha 也随截面收暗：否则轮廓边缘仍保持 8% 亮度，加法混合下
    // 会在黑底上留下一条清晰硬边，再圆的着色也读回"带子"。
    alpha *= coreMix * depthFade * mirror;
    // 霜络：管身乘 coreMix（保持圆管截面），掠射边缘不乘；近景按 wide 收手
    alpha += dormant * uFrost * wave * rimGate * (coreMix * 0.26 * frostBody + rim * rimBoost * 0.22 * frostRim) * fogGate * depthFade * mirror;
    // 火种照明：暖光渗进根与干（alpha 同样随距离衰减）
    alpha += emberFall * (0.10 + 0.16 * coreMix) * nearFade * fogGate * depthFade * mirror;
    if (alpha < 0.002) discard;

    gl_FragColor = vec4(col * uEnergy * uMirrorEnergy, alpha);
  }
`;

export function createFilamentMaterial(params: {
  veinColor: number;
  rootColor: number;
  pulseColor: number;
}): { material: THREE.ShaderMaterial; uniforms: FilamentUniforms } {
  const uniforms: FilamentUniforms = {
    uVeinColor: { value: new THREE.Color(params.veinColor) },
    uRootColor: { value: new THREE.Color(params.rootColor) },
    uPulseColor: { value: new THREE.Color(params.pulseColor) },
    uEnergy: { value: 1 },
    uPulseHead: { value: 0 },
    uPulseWidth: { value: 0.062 },
    uPulseStrength: { value: 0 },
    uIgnite: { value: 0 },
    uFogDensity: { value: 0.045 },
    uOpacity: { value: 0.36 },
    uTime: { value: 0 },
    uCenterDist: { value: 10 },
    uDepthFade: { value: 0.42 },
    uMirrorY: { value: -1e3 },
    uMirrorEnergy: { value: 1 },
    uEmberGlow: { value: 0 },
    uEmberPos: { value: new THREE.Vector3(0, 0.18, 0) },
    uFrost: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FILAMENT_VERTEX,
    fragmentShader: FILAMENT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // FrontSide：只渲染靠近相机的半圈管壁。DoubleSide 会让远侧壁一起叠加，
    // 截面的明暗关系被抹平，粗枝重新读成半透明玻璃纸带。
    side: THREE.FrontSide,
  });

  return { material, uniforms };
}

export interface SeedGlowUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uMirrorY: THREE.IUniform<number>;
  uMirrorEnergy: THREE.IUniform<number>;
}

const SEED_VERTEX = /* glsl */ `
  attribute float aPhase;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uPixelRatio;

  varying float vAlpha;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldY = world.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float breathe = 0.84 + 0.16 * sin(uTime * 1.8 + aPhase * 6.2831);
    // 火种是一块烧透的炭：单点很小（3–5px），靠核心密集叠加出白热，
    // 外面那圈柔和暖晕交给暖色 softGlow 面片（见 index.ts 的 emberGlow）。
    gl_PointSize = (3.6 + 1.8 * breathe) * uPixelRatio / max(0.55, -mv.z * 0.13);
    vAlpha = breathe;
  }
`;

const SEED_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uMirrorY;
  uniform float uMirrorEnergy;

  varying float vAlpha;
  varying float vWorldY;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // 核心白热、边缘转橙：中心几层点叠到过曝成暖白，外圈只剩柔和的橙晕。
    float falloff = pow(1.0 - d, 2.2);
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldY);
    gl_FragColor = vec4(uColor * (0.90 + 2.40 * falloff) * uEnergy * uMirrorEnergy, falloff * vAlpha * 0.72 * mirror);
  }
`;

export function createSeedGlowMaterial(params: {
  color: number;
}): { material: THREE.ShaderMaterial; uniforms: SeedGlowUniforms } {
  const uniforms: SeedGlowUniforms = {
    uColor: { value: new THREE.Color(params.color) },
    uTime: { value: 0 },
    uEnergy: { value: 1 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uMirrorY: { value: -1e3 },
    uMirrorEnergy: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SEED_VERTEX,
    fragmentShader: SEED_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return { material, uniforms };
}

export interface CanopyUniforms extends Record<string, THREE.IUniform> {
  uLeafColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uTime: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uIgnite: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  /** 大气透视强度 */
  uDepthFade: THREE.IUniform<number>;
  /** 相机到主体中心的距离 */
  uCenterDist: THREE.IUniform<number>;
  uMirrorY: THREE.IUniform<number>;
  uMirrorEnergy: THREE.IUniform<number>;
}

/**
 * 冠层点径公式：`base * dpr / max(0.55, -mv.z * 0.13)`。
 *
 * v2 的 `base` 是 3.4–8.8，配上 1144 个点 = 88 个 4–10px 的亮斑。
 * 现在点数上万，单点必须缩到 1.2–3.4px：光叶的**亮度感来自叠加层数**，
 * 而不是单点面积。这也是真实胶片上逆光树叶的样子——每一片都几乎不可见，
 * 一片片叠起来才是一团发光的雾。
 */
const CANOPY_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aFlow;
  attribute float aSize;
  attribute float aTier;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uIgnite;
  uniform float uPixelRatio;
  uniform float uDepthFade;
  uniform float uCenterDist;

  varying float vAlpha;
  varying float vBright;
  varying float vMix;
  varying float vFlow;
  varying float vTier;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldY = world.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    // 冠层自下而上依次点亮：光叶按自身的 flow 排队，而不是整片同时亮起
    float gate = smoothstep(aFlow - 0.10, aFlow + 0.02, uIgnite);
    // 呼吸闪烁：相位错开，避免整棵树同步脉动（那会像故障闪烁）。
    // 萤火档（tier 2）闪烁幅度最大，普通光叶只是轻微呼吸。
    float amp = mix(0.26, 0.52, step(1.5, aTier));
    float twinkle = (1.0 - amp) + amp * sin(uTime * 1.6 + aPhase * 6.2831);

    // 纵深：后方的点更小更暗（大气透视）。
    float depthFade = 1.0 - uDepthFade * clamp((length(mv.xyz) - uCenterDist) / 4.0, -1.0, 1.0);
    depthFade = clamp(depthFade, 0.3, 1.0);

    // 点径随机：aSize 已含"随机 + 萤火放大"，这里再乘纵深衰减，
    // 于是前排是大颗粒、后排是小颗粒，冠层不再是一张等大的沙粒。
    // ×2.4：原来在英雄机位下算出来只有 0.7–1.8px，等于撒了一层单像素
    // 噪点（JPEG 下甚至被色度抽样洗成白点）；放大到 2–5px 才是"光叶"。
    float size = aSize * (0.6 + 0.4 * twinkle) * (0.55 + 0.45 * depthFade);
    gl_PointSize = size * uPixelRatio * 2.4 / max(0.55, -mv.z * 0.13);

    vAlpha = gate * twinkle * depthFade;
    // 越高越亮：光从上方来，冠顶受光、冠底压暗——这一层明度差
    // 是"体积感"最省力的来源，比增加点数有效得多
    vBright = (0.65 + 0.35 * twinkle) * (0.6 + 0.6 * aFlow);
    vMix = aPhase;
    vFlow = aFlow;
    vTier = aTier;
  }
`;

const CANOPY_FRAGMENT = /* glsl */ `
  uniform vec3 uLeafColor;
  uniform vec3 uAccentColor;
  uniform float uEnergy;
  uniform float uMirrorY;
  uniform float uMirrorEnergy;

  varying float vAlpha;
  varying float vBright;
  varying float vMix;
  varying float vTier;
  varying float vWorldY;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // 软芯：点是有体积的发光体，不是硬边圆片
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    // 三级亮度：
    //   tier 0 普通光叶（约 80%）—— 琥珀金；
    //   tier 1 亮叶  （约 14%）—— 更暖更亮；
    //   tier 2 萤火  （约 6%） —— 暖白、点径 1.8 倍、闪烁幅度最大。
    // 萤火是"暖白"不是纯白：纯白点在加法叠加 + Bloom 下会立刻泛青发灰，
    // 整片冠层的金色被冲掉。
    vec3 col = uLeafColor;
    float gain = 1.0;
    if (vTier > 0.5 && vTier < 1.5) {
      col = mix(uLeafColor, vec3(1.0, 0.82, 0.50), 0.40);
      gain = 1.45;
    } else if (vTier >= 1.5) {
      col = mix(vec3(1.0, 0.88, 0.62), uAccentColor, 0.22);
      gain = 2.05;
    }
    // 银白点缀只给"亮叶"档（10%），避免整片发灰。
    float silver = step(0.9, vMix) * step(0.5, vTier) * step(vTier, 1.5);
    col = mix(col, uAccentColor, silver * 0.45);
    // 单点亮度必须**压到很低的线性值**。
    // 渲染链是 HDR → ACES → sRGB，且上万枚光叶在团块里大量重叠：
    // 叠几层 R 通道就饱和、G 跟上，琥珀金烧成白点；压得太低（0.07）
    // 又会在暗背景里变成稀疏的灰点。取 (0.15 + core*0.45)：团块内
    // 靠叠加出亮金色的体积，单点仍远低于泛光阈值。
    // 单点亮度：v6 要求"非常亮"才有对比——把线性增益与 alpha 一起抬高
    // （加法混合下乘积约 4 倍），团块叠出白热金芯，稀疏处仍是琥珀色点。
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldY);
    gl_FragColor = vec4(
      col * (0.24 + core * 0.80) * vBright * gain * uEnergy * uMirrorEnergy,
      core * vAlpha * 0.72 * mirror
    );
  }
`;

/* ------------------------------------------------------------------ */
/* 冠层雾：体积层                                                       */
/* ------------------------------------------------------------------ */

/**
 * 冠层的**体积层**。和上面对细节层的点共用同一份几何（按步长抽样）。
 *
 * 为什么必须分两层：
 *
 *   小硬点做不出体积，这是渲染上的常识。一个 2–4px、峰值亮度接近 1 的点，
 *   在黑色背景上就是一个"亮点"；无论叠多少个，只要彼此不重叠，眼睛读到的
 *   永远是"纸屑"而不是"叶团"。反过来，如果只放大点径不提数量，就会退回到
 *   v1 的"绒球"。
 *
 *   正确做法是 VFX 里的分层：**大而柔、极低透明度**的一层负责体积
 *   （几十个软斑叠在一起，自然形成有内部明度梯度的团块），
 *   **小而锐**的一层负责细节与闪烁。两层叠加，冠层才是"一团有结构的雾"。
 */
const CROWN_HAZE_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aFlow;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uIgnite;
  uniform float uPixelRatio;

  varying float vAlpha;
  varying float vBright;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldY = world.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    float gate = smoothstep(aFlow - 0.16, aFlow + 0.04, uIgnite);
    float breathe = 0.72 + 0.28 * sin(uTime * 0.9 + aPhase * 6.2831);

    // 点径比细节层大一个量级：这一层的职责是"填满"，不是"描点"。
    // 但也不能太大——单个软斑的边界一旦能看出来（>20px），冠层就变成
    // 一堆可以数清的圆点。宁可小一号、多一倍。
    gl_PointSize = (38.0 + 16.0 * breathe) * uPixelRatio / max(0.55, -mv.z * 0.13);

    vAlpha = gate * breathe;
    // 越高越亮，和细节层同一套明度逻辑，两层才融得进去
    vBright = (0.78 + 0.22 * aFlow) * breathe;
  }
`;

const CROWN_HAZE_FRAGMENT = /* glsl */ `
  uniform vec3 uLeafColor;
  uniform vec3 uAccentColor;
  uniform float uEnergy;
  uniform float uMirrorY;
  uniform float uMirrorEnergy;

  varying float vAlpha;
  varying float vBright;
  varying float vWorldY;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // 二次软衰减：边缘完全化进背景，看不到点径的边界
    float falloff = pow(1.0 - d, 3.2);
    // 体积层用**饱和**的主色，不掺点缀色。掺了之后叠加累积会迅速去饱和，
    // 冠层核心直接烧成白色 —— 发光就变成了过曝。
    // 体积层是冠层"发光雾团"的主体，亮度不能压太低，否则只剩细枝骨架。
    vec3 col = uLeafColor * 1.15;
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldY);
    gl_FragColor = vec4(col * 0.92 * vBright * uEnergy * uMirrorEnergy, falloff * vAlpha * 0.0048 * mirror);
  }
`;

export function createCrownHazeMaterial(params: {
  leafColor: number;
  accentColor: number;
}): { material: THREE.ShaderMaterial; uniforms: CanopyUniforms } {
  const uniforms: CanopyUniforms = {
    uLeafColor: { value: new THREE.Color(params.leafColor) },
    uAccentColor: { value: new THREE.Color(params.accentColor) },
    uTime: { value: 0 },
    uEnergy: { value: 1 },
    uIgnite: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uDepthFade: { value: 0.34 },
    uCenterDist: { value: 10 },
    uMirrorY: { value: -1e3 },
    uMirrorEnergy: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CROWN_HAZE_VERTEX,
    fragmentShader: CROWN_HAZE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return { material, uniforms };
}

export function createCanopyMaterial(params: {
  leafColor: number;
  accentColor: number;
}): { material: THREE.ShaderMaterial; uniforms: CanopyUniforms } {
  const uniforms: CanopyUniforms = {
    uLeafColor: { value: new THREE.Color(params.leafColor) },
    uAccentColor: { value: new THREE.Color(params.accentColor) },
    uTime: { value: 0 },
    uEnergy: { value: 1 },
    uIgnite: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uDepthFade: { value: 0.34 },
    uCenterDist: { value: 10 },
    uMirrorY: { value: -1e3 },
    uMirrorEnergy: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CANOPY_VERTEX,
    fragmentShader: CANOPY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return { material, uniforms };
}
