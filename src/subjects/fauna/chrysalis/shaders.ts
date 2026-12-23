/**
 * 《化蛹》主体着色器：蛹壳（半透琥珀 / 裂壳 / 内壁透光）、虫影（尾→头溶解 + 硬化）、
 * 翅原基、旧斑、成蝶翅面（折拢→皱缩→展开三态 + 翅脉 + 眼斑 + 湿干）、蝶身、叶背与丝。
 *
 * 颜色一律以线性空间写入（THREE.Color 由 sRGB 转线性），色调映射交给后处理 OutputPass。
 */

export const SHELL_VERT = /* glsl */ `
  uniform float uCrack;
  uniform float uCrackFront;
  uniform float uSeamBase;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vLocal;

  void main() {
    vLocal = position;
    vec3 p = position;
    // 裂壳：背缝自下向上张开（前沿由亮缝推进决定），缝边外翻
    float prof = smoothstep(uSeamBase - 0.02, uSeamBase + 0.5, p.y);
    float arc = clamp((p.y - uSeamBase) / 0.6, 0.0, 1.0);
    float front = smoothstep(uCrackFront + 0.03, uCrackFront - 0.05, arc);
    float gap = uCrack * 0.085 * prof * front;
    float side = sign(p.x);
    float edge = smoothstep(gap, gap + 0.1, abs(p.x));
    p.x += side * (1.0 - edge) * uCrack * 0.1 * prof * front;
    p.z += uCrack * 0.035 * prof * edge * front;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const SHELL_FRAG = /* glsl */ `
  uniform vec3 uShell;
  uniform vec3 uRim;
  uniform vec3 uDark;
  uniform vec3 uInner;
  uniform vec3 uLightDir;
  uniform float uOpacity;
  uniform float uCrack;
  uniform float uCrackFront;
  uniform float uLowerFade;
  uniform float uInterior;
  uniform float uSeamBase;
  uniform float uGrow;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vLocal;

  float shellHash(vec3 p) {
    return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }

  void main() {
    // 新蛹成形：自尾向头显形（默认 1 = 完整壳）
    if (uGrow < 0.999 && vLocal.y > mix(-0.62, 0.64, uGrow)) discard;
    // 裂口：沿背缝（+z 面）切掉一条随高度变宽的缝
    if (uCrack > 0.001 && vLocal.z > 0.0) {
      float prof = smoothstep(uSeamBase - 0.02, uSeamBase + 0.5, vLocal.y);
      float arc = clamp((vLocal.y - uSeamBase) / 0.6, 0.0, 1.0);
      float front = smoothstep(uCrackFront + 0.03, uCrackFront - 0.05, arc);
      float gap = (uCrack * 0.085 * prof + 0.002) * front;
      if (abs(vLocal.x) < gap) discard;
    }
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float fres = pow(1.0 - ndv, 2.0);
    float back = pow(max(dot(-N, normalize(uLightDir)), 0.0), 1.4);
    // 腹节环（5 节）+ 背脊厚、节间膜薄
    float seg = 0.5 + 0.5 * sin(vLocal.y * 44.0);
    float body = smoothstep(0.0, 0.5, 0.6 - abs(vLocal.y));
    // 几丁质表面：细颗粒 + 纵向浅纹（避免读成均匀色块）
    float grain = shellHash(floor(vLocal * 130.0)) * 0.6 + shellHash(floor(vLocal * 42.0)) * 0.4;
    float streak = 0.5 + 0.5 * sin(vLocal.x * 58.0 + vLocal.y * 7.0);
    // 明暗跨度：暗侧深褐 → 迎光面琥珀，腹节沟略暗、节间膜略亮
    float lit = clamp(0.08 + back * 0.55 + body * 0.18 + seg * 0.06, 0.0, 1.0);
    vec3 col = mix(uDark * 1.05, uShell * 0.78, lit);
    col *= 0.88 + 0.16 * grain + 0.06 * streak;
    col += uRim * fres * 0.9;
    // 壳内暖光：透在壳壁中段，由内向外染亮（不外溢成光柱）
    float innerMask = smoothstep(0.62, 0.18, abs(vLocal.y));
    col += uInner * uInterior * innerMask * (0.06 + 0.14 * back + 0.06 * seg);
    // 背光透射：壳壁在逆光里透出的暖金（与 fres 叠成金边）
    col += uShell * pow(back, 2.2) * 0.12;
    float alpha = clamp(uOpacity * (0.28 + 0.44 * fres + 0.24 * back), 0.0, 0.9);
    // 裂后下半壳淡出，只留上半壳挂丝
    alpha *= mix(1.0, smoothstep(-0.02, 0.16, vLocal.y), uLowerFade);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const GRUB_VERT = /* glsl */ `
  attribute float aArc;
  varying float vArc;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vLocal;

  void main() {
    vArc = aArc;
    vLocal = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const GRUB_FRAG = /* glsl */ `
  uniform vec3 uGrub;
  uniform vec3 uEdge;
  uniform vec3 uAmber;
  uniform float uDissolve;
  uniform float uHarden;
  uniform float uOpacity;
  varying float vArc;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vLocal;

  float hash31(vec3 p) {
    return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }

  void main() {
    // 颗粒噪声：波前经过时从节段边缘向内崩散，不是整条淡出；溶解未开始时整条完好（开场不毛边）
    float grain = hash31(floor(vLocal * 88.0)) * 0.55 + hash31(floor(vLocal * 187.0)) * 0.45;
    float keep = uDissolve <= 0.0 ? 1.0 : smoothstep(uDissolve - 0.03, uDissolve + 0.03, vArc + (grain - 0.5) * 0.1);
    if (keep < 0.03) discard;
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float rim = pow(1.0 - ndv, 4.0);
    float seg = 0.5 + 0.5 * sin(vArc * 6.2831 * 16.0);
    vec3 col = uGrub * (0.72 + 0.4 * seg) + uEdge * rim * 0.12;
    // 硬化（新幼虫化蛹）：自尾向头转为琥珀壳
    float shellized = 1.0 - smoothstep(uHarden - 0.06, uHarden + 0.02, vArc);
    col = mix(col, uAmber, shellized * 0.88);
    col += uEdge * rim * (0.10 + 0.5 * shellized);
    // 溶解前沿的暖边：只在真正溶解时出现，开场 / 闭环端点不亮边
    float edgeGlow = keep * (1.0 - keep) * 4.0 * smoothstep(0.0, 0.05, uDissolve);
    col += uEdge * edgeGlow * 1.0;
    gl_FragColor = vec4(col, clamp(uOpacity * keep, 0.0, 1.0));
  }
`;

export const RIM_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const PRIMORDIA_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uReveal;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float fres = pow(1.0 - ndv, 1.6);
    vec3 col = uColor * (0.15 + 0.1 * fres);
    gl_FragColor = vec4(col, uReveal * (0.28 + 0.1 * fres));
  }
`;

export const SPECK_FRAG = /* glsl */ `
  uniform vec3 uCore;
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(1.0 - ndv, 2.0);
    vec3 col = mix(uCore, uRim, rim * 0.85) * (0.7 + 1.0 * uGlow) + uRim * uGlow * 0.45 * rim;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WING_VERT = /* glsl */ `
  attribute vec3 aCrumple;
  attribute vec3 aFolded;
  attribute vec2 aLocal;
  uniform float uUnfold;
  uniform float uExpand;
  uniform float uFlap;
  varying vec2 vLocal;
  varying float vCrumple;
  varying vec3 vN;
  varying vec3 vV;

  void main() {
    float e = clamp(uExpand, 0.0, 1.0);
    e = e * e * (3.0 - 2.0 * e);
    float u = clamp(uUnfold, 0.0, 1.0);
    vec3 p = mix(mix(aFolded, aCrumple, u), position, e);
    // 振翅：绕翅根抬起
    float c = cos(uFlap);
    float s = sin(uFlap);
    vec2 q = vec2(p.x - 0.045, p.z);
    p.x = 0.045 + q.x * c - q.y * s;
    p.z = q.x * s + q.y * c;
    vLocal = aLocal;
    vCrumple = (1.0 - e) * (1.0 - u * 0.55);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const WING_FRAG = /* glsl */ `
  uniform vec3 uMembrane;
  uniform vec3 uMembraneShade;
  uniform vec3 uVein;
  uniform vec3 uVeinYoung;
  uniform vec3 uPupil;
  uniform vec3 uIris;
  uniform vec3 uRing;
  uniform vec3 uCream;
  uniform float uDry;
  uniform float uEyespot;
  uniform float uVeinReveal;
  uniform float uMembraneReveal;
  uniform float uFade;
  varying vec2 vLocal;
  varying float vCrumple;
  varying vec3 vN;
  varying vec3 vV;

  float segDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(1e-6, dot(ba, ba)), 0.0, 1.0);
    return length(pa - ba * h);
  }
  float qbez(vec2 p, vec2 a, vec2 b, vec2 c) {
    vec2 q0 = mix(a, b, 0.5);
    vec2 q1 = mix(b, c, 0.5);
    return min(min(segDist(p, a, q0), segDist(p, q0, q1)), segDist(p, q1, c));
  }
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec2 p = vLocal;
    float d = 1e3;
    // 脉序由 wings.ts 的同一份数据注入，保证光尘槽位与翅脉一致
    // __VEIN_GLSL__
    float vein = smoothstep(0.0065, 0.0018, d);
    float veinSoft = smoothstep(0.022, 0.004, d) * 0.22;
    float dry = clamp(uDry, 0.0, 1.0);

    // 翅膜：湿时偏灰暗，干后提亮；翅根略深
    vec3 membrane = mix(uMembraneShade, uMembrane, 0.3 + 0.7 * dry) * 0.86;
    membrane *= 0.82 + 0.18 * smoothstep(0.02, 0.4, p.x);
    // 鳞粉点阵：干后显色
    float sp = hash21(floor(p * 320.0));
    float sp2 = hash21(floor(p * 110.0) + 7.3);
    membrane *= 0.9 + (0.14 * sp + 0.08 * sp2) * (0.3 + 0.7 * dry);

    float veinVis = clamp((vein + veinSoft) * uVeinReveal, 0.0, 1.0);
    // 湿翅脉是未硬化的软脉：冷白向膜色拉暖，干后过渡到深褐脉
    vec3 veinCol = mix(mix(uVeinYoung, uMembraneShade, 0.6), uVein, dry);
    vec3 col = mix(membrane * (0.4 + 0.6 * uMembraneReveal), veinCol, veinVis);

    // 蛱蝶眼斑（SpringPlus 2016 真实结构）：中心白焦点 → 内黑盘 → 黄环 → 外黑环 → 淡奶油外晕。
    // 旧斑即瞳核，落在白焦点上；各环带带角向扰动与鳞粉齿边，避免死板的同心圆。
    if (uEyespot > 0.5) {
      vec2 q = p - vec2(0.30, -0.26);
      // 眼斑略沿翅的外缘方向拉椭圆，不强制正圆
      vec2 qe = vec2(q.x * 0.92, q.y * 1.06);
      float r = length(qe);
      float ang = atan(qe.y, qe.x);
      r += 0.0016 * sin(ang * 7.0 + 0.7) + 0.0009 * sin(ang * 17.0)
        + 0.0005 * sin(ang * 31.0) + (sp - 0.5) * 0.0014;
      // 由内到外四层：白焦点 / 内黑盘 / 黄环 / 外黑环 + 奶油外晕
      float focus = smoothstep(0.030, 0.023, r);
      float innerDisk = smoothstep(0.052, 0.044, r) * smoothstep(0.026, 0.034, r);
      float yellowRing = smoothstep(0.086, 0.078, r) * smoothstep(0.048, 0.056, r);
      float outerRing = smoothstep(0.114, 0.105, r) * smoothstep(0.082, 0.091, r);
      float creamHalo = smoothstep(0.128, 0.116, r) * smoothstep(0.106, 0.116, r);
      col = mix(col, uCream, creamHalo * 0.55 * dry);
      col = mix(col, uRing, outerRing * 0.92 * dry);
      col = mix(col, uIris, yellowRing * 0.94 * dry);
      col = mix(col, uRing, innerDisk * 0.95 * dry);
      // 白焦点：结构色偏暖白，旧斑（uPupil）作为瞳核叠在中心
      vec3 focusCol = mix(uCream, vec3(1.0), 0.35);
      col = mix(col, focusCol, focus * 0.9 * dry);
      col = mix(col, uPupil, smoothstep(0.019, 0.013, r) * 0.95 * dry);
      // 焦点上缘一弯月牙高光，模拟眼斑中央鳞片的结构反光
      float crescent = smoothstep(0.026, 0.020, length(qe - vec2(-0.004, 0.006)))
        * smoothstep(0.010, 0.016, length(qe - vec2(-0.009, 0.010)));
      col += vec3(0.28, 0.30, 0.26) * crescent * dry;
    }

    // 湿亮高光 + 折痕阴影
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float fres = pow(1.0 - abs(dot(N, V)), 2.2);
    float wet = 1.0 - dry;
    col += vec3(0.5, 0.5, 0.44) * wet * (0.16 + 0.34 * fres) * smoothstep(0.05, 0.5, p.x);
    col *= 1.0 - 0.2 * vCrumple;

    float memA = mix(0.6, 0.96, dry) * uMembraneReveal;
    float alpha = max(veinVis * 0.92, memA) * uFade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const BODY_VERT = /* glsl */ `
  attribute float aPart;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPart;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - w.xyz);
    vPart = aPart;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const BODY_FRAG = /* glsl */ `
  uniform vec3 uBody;
  uniform vec3 uRim;
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPart;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float rim = pow(1.0 - ndv, 2.0);
    // 头/胸/腹分明：胸带绒毛、腹分节、复眼带光泽、触角与足略深
    float part = floor(vPart + 0.5);
    float shade = 1.0;
    float gloss = 0.0;
    if (part < 0.5) {        // 胸：绒毛感
      shade = 0.82 + 0.18 * ndv;
    } else if (part < 1.5) { // 头
      shade = 0.72 + 0.28 * ndv;
    } else if (part < 2.5) { // 腹：分节明暗
      shade = 0.9 + 0.1 * sin(N.y * 40.0) * 0.2;
    } else if (part < 3.5) { // 复眼：深琥珀湿润光泽，高光收紧为柔反光而非白点
      shade = 0.62 + 0.38 * ndv;
      gloss = pow(max(dot(reflect(-V, N), normalize(vec3(0.3, 0.7, 0.6))), 0.0), 34.0);
    } else if (part < 4.5) { // 触角
      shade = 0.95;
    } else if (part < 5.5) { // 足
      shade = 0.7;
    } else {                 // 翅基关节 / 口器
      shade = 0.85;
    }
    // 复眼底色掺一点暖褐，避免「黑球 + 白点」；高光系数压低，读作湿润小反光
    vec3 base = part > 2.5 && part < 3.5 ? mix(uBody, uRim, 0.18) : uBody;
    vec3 col = base * shade * (0.55 + 0.45 * ndv) + uRim * rim * 0.3 + uRim * gloss * 0.2;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

export const LEAF_VERT = /* glsl */ `
  attribute float aMargin;
  varying vec2 vLeaf;
  varying float vMargin;
  void main() {
    vLeaf = position.xy;
    vMargin = aMargin;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const LEAF_FRAG = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uVein;
  uniform vec3 uEdge;
  uniform vec3 uWarm;
  uniform vec2 uBackPos;
  uniform float uBacklight;
  uniform float uSweep;
  uniform float uSweepAmt;
  uniform float uCold;
  varying vec2 vLeaf;
  varying float vMargin;

  float leafHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 p = vLeaf;
    vec2 dir = normalize(vec2(0.86, 0.5));
    vec2 nrm = vec2(-dir.y, dir.x);
    float along = dot(p, dir);
    // 主脉带轻微自然弯曲，不做笔直激光线
    float curve = 0.11 * sin(along * 1.25 + 0.4) + 0.04 * sin(along * 3.1);
    float across = dot(p, nrm) - curve;
    float aa = max(fwidth(across), 0.008);
    // 逆光受光场：沿叶的长轴 / 短轴铺开（而非圆形光池），让整片叶廓可读
    float reach = exp(-pow(along / 3.3, 2.0) - pow(across / 2.0, 2.0));
    float alongN = along / 4.2;
    // 主脉 + 有机羽状侧脉（从主脉分出、向外收短、带弯曲与粗细变化）
    float midrib = exp(-pow(across / max(0.014, aa * 1.4), 2.0));
    float branch = along * 3.6 - abs(across) * 2.7 + 0.55 * sin(across * 2.3 + along * 0.9);
    float sidePhase = abs(sin(branch));
    float sideWidth = 0.08 + 0.05 * exp(-abs(across));
    float side = smoothstep(sideWidth, 0.0, sidePhase)
      * exp(-pow(abs(across) / 1.15, 2.0)) * smoothstep(1.75, 0.25, abs(across));
    // 叶肉：大块受光不均 + 细胞颗粒（逆光下透光厚薄不一）
    float mottle = 0.5 + 0.5 * sin(along * 1.7 + across * 1.5) * sin(along * 0.55 - across * 2.4);
    float fine = leafHash(floor(p * 46.0)) * 0.6 + leafHash(floor(p * 130.0)) * 0.4;
    // 叶片底值：整片叶有极淡的逆光青绿，让叶肉在叶缘与光池之间连续可读，不是空心描边
    float blade = (0.2 + 0.22 * vMargin) * (0.55 + 0.45 * smoothstep(1.0, 0.45, abs(alongN)));
    vec3 col = mix(uMid, uDeep, smoothstep(0.4, 2.4, abs(across)));
    col = mix(col, uEdge, 0.25 * reach);
    col *= (blade + 0.42 * reach) * (0.7 + 0.42 * mottle) * (0.9 + 0.2 * fine * reach);
    // 叶脉透光：主脉与侧脉沿整叶 faint 可读，逆光区加亮、向叶缘淡出
    col += uVein * (midrib * 0.24 + side * 0.1) * (0.2 + 0.8 * reach) * (0.4 + 0.6 * uBacklight);
    // 壳后逆光：叶背透光而非盖一层白雾——保留叶脉 / 叶肉纹理，只压青绿、叠暖白增益，
    // 避开「暖加法叠青绿底经 ACES 推成橄榄绿」与「mix 成灰白团」两端。
    // 光池沿叶长轴略拉长，读作「光透过叶肉」而非中心圆斑
    float glow = exp(-pow(length((p - uBackPos) * vec2(0.9, 1.0)) / 0.95, 2.0));
    vec3 warmWhite = mix(uWarm, vec3(1.0), 0.72);
    col *= mix(vec3(1.0), vec3(0.62, 0.72, 0.56), glow * 0.6);
    col += warmWhite * glow * (0.045 + 0.075 * uBacklight);
    // 延时摄影：叶影快速扫过 + 光转冷
    float bandPos = fract(uSweep) * 3.6 - 1.8;
    float band = exp(-pow((p.x * 0.8 + p.y * 0.32 - bandPos) / 0.42, 2.0));
    col *= 1.0 - 0.5 * band * clamp(uSweepAmt, 0.0, 1.0);
    col = mix(col, col * vec3(0.7, 0.9, 1.04), uCold);
    // 叶缘渐隐：沿真实叶廓（vMargin=0）溶入暗部，叶尖 / 叶基一并淡出，杜绝矩形硬边
    float endFade = smoothstep(1.0, 0.86, abs(alongN));
    float edgeFade = smoothstep(0.0, 0.16, vMargin) * endFade;
    col = mix(uDeep * 0.75, col, edgeFade);
    // 叶缘逆光细边：沿整片叶缘透出一圈暖绿，托出完整卵状叶廓（不是只有中心亮）
    float rimBand = smoothstep(0.26, 0.02, vMargin) * smoothstep(0.0, 0.05, vMargin) * endFade;
    col += mix(uVein, uWarm, 0.3) * rimBand * (0.45 + 0.55 * reach) * uBacklight * 0.24;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const SILK_FRAG = /* glsl */ `
  uniform vec3 uSilk;
  uniform float uEnergy;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float ndv = abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(1.0 - ndv, 1.5);
    vec3 col = uSilk * (0.42 + 1.0 * rim) * uEnergy;
    gl_FragColor = vec4(col, 0.95);
  }
`;
