import * as THREE from 'three';
import type { Effect, EffectContext, EffectFrameState } from '../types';
import { createSeededRandom } from '../../utils/random';

/**
 * 光束雕刻（Beam Sculpture）。
 *
 * 把一份"表面数据"（位置 / 法线 / 特征）照成一件发光的雕塑。
 * 它是**效果**，不是作品：它不知道被照的是虎、是人是鹿，
 * 也不知道时间轴有几幕、镜头在哪。
 *
 * 三条设计原则（详见 docs/scenes/tiger-awakening/13-tiger-awakening-redesign.md）：
 *
 * 1. **主体先成立**：点径必须足够大、密度足够高，
 *    否则主体在画面上根本不存在（旧版点径 1–2px，整片点云不可见）。
 * 2. **亮度来自光束**：亮的地方必须能指认出是哪道光照的。
 *    光束被建模成空间中的**聚光轴线**（锚点 + 方向 + 锥形宽度），
 *    粒子按"到轴线的距离"受光（v2.1：取代旧版无限大的平板 `exp(-((p·n-d)/w)²)`，
 *    旧模型只要落在平面上整条都亮，光斑和可见光柱对不上）；
 *    同时有可见的柔边光柱 ribbon（fbm 丁达尔噪声 + 胶片颗粒）与沿光柱流动的粒子束，
 *    并给主体叠加一层菲涅尔轮廓光。
 * 3. **体积来自法线**：兰伯特项提供受光面与背光面；
 *    没有它，点云只是一张均匀发光的扁平剪影。
 *
 * 结构类型：效果层不 import 物体层。场景把物体产出的数据传进来即可。
 */

/** 被雕刻的表面：位置 / 法线 / 特征（x 条纹压暗，y 白毛增益，z 随机种子） */
export interface SculptableSurface {
  positions: Float32Array;
  normals: Float32Array;
  features: Float32Array;
  count: number;
  /**
   * 可选：正面壳体网格（世界单位）。提供时效果会叠一层平滑的"全息底光"，
   * 让加法混合的点云有连续体积托底，颗粒只负责纹理与闪烁，而不是整张脸。
   */
  skin?: {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
  };
}

export interface BeamSculptureColors {
  fur: string;
  furLight: string;
  stripe: string;
  beam: string;
}

export interface BeamSculptureOptions {
  surface: SculptableSurface;
  /** 光束汇聚的焦点（世界单位） */
  focus: [number, number, number];
  /** 主体特征半径（世界单位）：决定光束落点、扫描范围与底部渐隐 */
  radius: number;
  colors: BeamSculptureColors;
  /** 主光方向（世界空间，表面 → 光）；写死方向会在相机转动时失效 */
  keyDirection: THREE.Vector3;
  /** 基础点径（像素，DPR=1 时） */
  pointSize?: number;
  isSoftwareGl?: boolean;
}

export interface BeamSculpture extends Effect {
  /** 效果根节点；场景可以挂到自己的层级里做整体变换（光束与雕塑会一起转） */
  readonly root: THREE.Group;
  /** 扫描显形进度 0..1：0 = 全部未落位，1 = 全部成形 */
  setReveal: (progress: number) => void;
  /** 扫描光束强度 */
  setScanLevel: (level: number) => void;
  /** 聚光强度（照明 + 可见光柱 + 粒子束）：主光 + 辅光不对称双束 */
  setShaftLevel: (level: number) => void;
  /** 余烬回流 0..1：粒子向上飘散并逐颗熄灭（循环尾声） */
  setDissolve: (progress: number) => void;
  /** 整体能量 */
  setEnergy: (energy: number) => void;
  setColors: (colors: BeamSculptureColors) => void;
}

const SCULPTURE_VERTEX = /* glsl */ `
  attribute vec3 aNormal;
  attribute vec3 aFeature;

  uniform float uTime;
  uniform float uRevealY;
  uniform float uEnergy;
  uniform float uPointSize;
  uniform float uPixelRatio;
  uniform float uScanLevel;
  uniform float uShaftLevel;
  uniform float uScanWidth;
  uniform float uFloorY;
  uniform float uDissolve;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;
  uniform vec3 uFur;
  uniform vec3 uFurLight;
  uniform vec3 uStripe;
  uniform vec3 uBeam;
  /** 主/辅光束的轴线（锚点 + 行进方向 + 宽度 + 照明增益），v2.1 */
  uniform vec3 uBeamA[2];
  uniform vec3 uBeamDir[2];
  uniform float uBeamW[2];
  uniform float uBeamGain[2];
  uniform float uBeamReach;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    vec3 n = normalize(aNormal);

    // 1) 扫描显形：扫描线**以下**的点还没落位，被压扁到扫描线上。
    //    扫描线自上而下，所以"上方已成形、下方未成形"。
    float below = uRevealY - p.y;
    float unformed = smoothstep(0.0, 0.6, below);
    p.y = mix(p.y, uRevealY - below * 0.05, unformed);
    p.xz *= mix(1.0, 0.55, unformed);
    // 未成形的点必须**完全消失**：它们全部塌缩到扫描线上，
    // 即便只剩 5% alpha，十几万个点叠在一起也会烧成一条白带，
    // 把体积糊掉（这正是旧版扫描阶段只剩一个白色透镜的原因）。
    // 扫描线的辉光由独立的 scanLine ribbon 负责，不靠这些点。
    float formed = 1.0 - unformed;

    // 2) 低频呼吸：沿法线微微起伏，让表面有生命感
    p += n * sin(uTime * 0.7 + aFeature.z * 9.0) * 0.012;

    // 2.5) 余烬回流：粒子向上飘散、略微外扩，并按随机相位逐颗熄灭。
    //      用相位错开而不是整体淡出，读成"烧尽的灰烬被气流带走"，
    //      而不是一张被调低透明度的图片。
    float emberSeed = aFeature.z;
    p.y += uDissolve * (0.35 + emberSeed * 2.4);
    p.xz *= 1.0 + uDissolve * (0.12 + emberSeed * 0.55);
    // 熄灭窗口放宽到 1.15：旧版在 dissolve≈0.68（进度 0.93）时就全灭，
    // 尾声最后 0.07 只剩空背景，循环接缝处出现一段"黑场"。
    float emberFade = 1.0 - smoothstep(0.12, 1.15, uDissolve * (0.82 + emberSeed * 0.55));
    emberFade *= 1.0 - smoothstep(0.96, 1.0, uDissolve);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    vec3 V = normalize(-mv.xyz);
    vec3 Nv = normalize(normalMatrix * n);
    float ndv = dot(Nv, V);
    float facing = smoothstep(-0.05, 0.3, ndv);

    // 3) 光束照明（v2.1）：扫描线 + 两道不对称聚光。
    //    旧版把光束当成一张无限大的平板 exp(-((p·n - d)/w)²)：只要落在平面上，
    //    从头顶到脚下整条都亮，读成"贴在脸上的两条硬亮带"，和画面里的光柱对不上。
    //    现在按**到光束轴线的距离**算——粒子真的处在光束的圆柱体积里才被点亮，
    //    光斑随光束一起扫过虎首，亮区与可见光柱在同一处。
    float scan = exp(-pow((position.y - uRevealY) / uScanWidth, 2.0)) * uScanLevel;
    float beam = scan * 1.15;
    for (int i = 0; i < 2; i++) {
      vec3 rel = position - uBeamA[i];
      float t = dot(rel, uBeamDir[i]);
      vec3 off = rel - uBeamDir[i] * t;
      // 聚光锥：向下散开（t 越大越宽），与 ribbon 的锥形一致
      float w = uBeamW[i] * (0.78 + 0.5 * clamp(t / uBeamReach, 0.0, 1.0));
      float fall = exp(-dot(off, off) / (w * w));
      // 沿轴衰减：靠近源头更亮，越往下越弱
      fall *= mix(1.0, 0.42, clamp(t / (uBeamReach * 2.0), 0.0, 1.0));
      beam += fall * uBeamGain[i];
    }
    beam *= uShaftLevel;

    // 4) 兰伯特：主光给体积，光束给方向；右侧冷补光托住暗面
    float lam = max(0.0, dot(n, uKeyDir));
    float fill = max(0.0, dot(n, normalize(vec3(0.7, 0.12, 0.5))));
    // 轮廓光（v2.1）：掠射角 + 法线朝向主光/上方。耳朵外沿、脸颊两侧、肩线
    // 因此亮出一圈暖白边——"站在光里"而不是被平光贴上去。
    float rim = pow(1.0 - max(ndv, 0.0), 2.3);
    // 方向门收紧：只让朝向主光的边缘发亮。纯掠射角会在鼻头、眉骨的凸起上
    // 画出一圈"内轮廓环"（像给鼻子描边），那不是真正的边缘光。
    float rimKey = clamp(dot(n, uRimDir) * 1.05 + 0.22, 0.0, 1.0);
    float rimUp = clamp(n.y * 0.5 + 0.55, 0.0, 1.0);
    float rimLight = rim * rimKey * rimUp;

    float base = 0.028 + 0.66 * lam + 0.075 * fill + rim * 0.07 + rimLight * 0.34
               + beam * (0.16 + 0.55 * lam);
    // 软压缩（Reinhard）：光束落点处 base 能到 2.5 以上，
    // 直接乘色素会整片 clip 成纯白——形体会在**最重要的地方**塌掉
    // （鼻梁、眉心正好是两道光柱交叉处）。
    // 压到 0..1 区间后，受光面与背光面的相对明暗得以保留，体积才读得出来。
    base = 1.2 * base / (1.0 + base * 0.6);

    // 5) 色素：条纹压暗、白斑提亮
    //    白斑增益不能高：furLight 接近白色，乘上 base 很容易过曝，
    //    一过曝体积就塌成一块亮斑。0.5 是"读得出白毛、又不吃掉明暗"的位置。
    vec3 fur = mix(uFur, uFurLight, aFeature.y * 0.36);
    fur = mix(fur, uStripe, aFeature.x * 0.86);

    vec3 col = fur * base * uEnergy;
    // 轮廓光染色：暖白的光束色压在毛色之上（不是简单加白），
    // 耳朵/脸颊的外沿才读成"被光打透的毛"，而不是一圈灰边。
    col += uBeam * rimLight * (0.30 + 0.30 * (1.0 - aFeature.x)) * uEnergy;
    // 扫描线附近额外染上光束色，让"正在被扫描"读得出来。
    // 用 (1.0 - base*0.55) 抑制已经够亮的区域，避免扫描带 blow out 成纯白。
    col += uBeam * scan * 0.24 * (0.3 + 0.7 * facing) * (1.0 - base * 0.55);
    // 未成形 / 已烧尽的点不发光
    col *= formed * emberFade;

    // 6) 底部渐隐：半身像下缘融进黑暗，而不是被画框硬切
    float floorFade = smoothstep(uFloorY, uFloorY + 1.15, position.y);

    vColor = col;
    vAlpha = facing * formed * floorFade * emberFade;

    gl_PointSize = uPointSize * uPixelRatio * (0.86 + aFeature.z * 0.26) / max(0.6, -mv.z * 0.1);
  }
`;

const SCULPTURE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    // 软边：点是有体积的发光粒子，不是硬边圆片。
    // 点云是**加法混合**：单颗点必须很淡，靠大量重叠累积成面；
    // 单颗就接近满亮度时，重叠数稍微不均匀（点的随机分布必然如此）就会
    // 读成"盐粒噪声"——所以亮度压到约 1/3，重叠层数负责出亮度。
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    gl_FragColor = vec4(vColor * (0.45 + core * 0.75), core * vAlpha * 0.12);
  }
`;

const SKIN_VERTEX = /* glsl */ `
  attribute vec3 aNormal;
  varying vec3 vNormal;
  varying vec3 vLocalNormal;
  varying vec3 vLocal;
  varying float vNdv;

  void main() {
    vLocal = position;
    vLocalNormal = aNormal;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vNormal = normalize(normalMatrix * aNormal);
    vNdv = dot(vNormal, normalize(-mv.xyz));
  }
`;

const SKIN_FRAGMENT = /* glsl */ `
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;
  uniform vec3 uFur;
  uniform vec3 uBeam;
  uniform float uRevealY;
  uniform float uEnergy;
  uniform float uScanWidth;
  uniform float uScanLevel;
  uniform float uDissolve;
  uniform float uFloorY;
  uniform float uTime;

  varying vec3 vNormal;
  varying vec3 vLocalNormal;
  varying vec3 vLocal;
  varying float vNdv;

  void main() {
    // 扫描线以上还没成形：与粒子层用同一条扫描线（线以上已成形、以下未成形）
    float formed = smoothstep(0.0, 0.22, vLocal.y - uRevealY);
    if (formed < 0.002) discard;

    // 背面剔除改为逐片元、按当前视角判定（v2.4）：
    // 旧版在生成壳体时按 nz < -0.12 丢掉一整批四边形，侧面 / 近景下
    // 颊鬃与颈的交界会裂出锯齿状的洞，露出背后的靛蓝光池。
    // 这里用视空间法线与视线的夹角，边界随机位连续移动，不会沿网格锯齿。
    if (vNdv < 0.0) discard;

    // 法线取物体空间（与粒子层同一个 uKeyDir / uRimDir 坐标系）：
    // 旧版拿视空间法线点乘世界方向的主光，相机一转明暗就错位。
    vec3 n = normalize(vLocalNormal) * (vNdv < 0.0 ? -1.0 : 1.0);
    float lam = max(0.0, dot(n, uKeyDir));
    // clamp：abs(dot) 在浮点误差下可能略大于 1，pow(负数, 2.2) 会产生 NaN，
    // 而 NaN 会被 UnrealBloom 的模糊核扩散到整幅画面（整屏变黑）。
    float ndv = clamp(abs(vNdv), 0.0, 1.0);
    float rim = pow(max(0.0, 1.0 - ndv), 2.2);
    // 轮廓光（v2.1）：掠射角 × 朝向主光/上方 → 耳朵外沿与颊侧亮出暖边
    float rimKey = clamp(dot(n, uRimDir) * 1.05 + 0.22, 0.0, 1.0);
    float rimUp = clamp(n.y * 0.5 + 0.55, 0.0, 1.0);
    float rimLight = rim * rimKey * rimUp;

    float base = 0.035 + 0.54 * lam + rim * 0.05 + rimLight * 0.26;
    base = 1.08 * base / (1.0 + base * 0.55);
    vec3 col = uFur * base * uEnergy;
    col += uBeam * rimLight * 0.40 * uEnergy;

    // 扫描线在壳体上留下一道柔光
    float scan = exp(-pow((vLocal.y - uRevealY) / (uScanWidth * 2.4), 2.0)) * uScanLevel;
    col += uBeam * scan * 0.26;

    float floorFade = smoothstep(uFloorY, uFloorY + 1.15, vLocal.y);
    // 壳体先于粒子消失：先褪去"皮"，再让粒子作为余烬飘散，
    // 否则会看到一层半透明的壳轮廓包着上浮的粒子（像气球漏气）。
    float dissolveFade = 1.0 - smoothstep(0.0, 0.32, uDissolve);
    // 壳体是半透明的（加法点云不写深度），背景光池会透过来给金色毛色染色：
    // 光池是靛蓝的，透过来就变成紫灰。提高壳体不透明度到接近实心，
    // 让主体的颜色由自己的色素决定。
    float alpha = 0.88 * floorFade * formed * dissolveFade * (0.45 + 0.55 * ndv);
    gl_FragColor = vec4(col, alpha);
  }
`;

const RIBBON_VERTEX = /* glsl */ `
  attribute float aT;
  attribute float aSide;

  uniform vec3 uStart;
  uniform vec3 uEnd;
  uniform float uWidth;
  uniform float uTaper;
  uniform vec3 uFocus;
  uniform float uFadeNear;
  uniform float uFadeFar;

  varying float vT;
  varying float vSide;
  varying float vFade;
  varying float vLen;

  void main() {
    vec3 pos = mix(uStart, uEnd, aT);
    vec3 dir = normalize(uEnd - uStart);
    vec3 perp = normalize(cross(dir, vec3(0.0, 0.0, 1.0)));
    // 聚光锥（v2.1）：uTaper = 1 时源头（aT=0）窄、向下散开——
    // 旧版是远端宽、近端窄（从地面往上的"探照灯"），方向反了，读成两根对称的激光角。
    // uTaper = 0（扫描线）保持等宽。
    float spread = mix(1.0 - 0.54 * uTaper, 1.0, aT);
    pos += perp * aSide * uWidth * spread;

    // 距离衰减：光柱越远离主体越暗，尾端自然溶解在黑暗里。
    // 这是修掉"光柱在半空中硬切断"的关键——光束不该有可见的几何端点，
    // 只该有"离落点越远越弱"的衰减。几何本身也伸到画面外，双保险。
    vFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(pos, uFocus));

    vT = aT;
    vSide = aSide;
    vLen = length(uEnd - uStart);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uSeed;
  uniform float uDensity;
  uniform float uSpeed;
  uniform float uStreak;
  uniform float uGrain;
  /** 0 = 沿轴均匀（扫描线），1 = 源头亮、向下衰减（聚光柱） */
  uniform float uAlongFade;
  /** 边缘偏冷（空气散射）的混合量：0 = 纯光束色，1 = 暖芯冷边 */
  uniform float uCoolEdge;

  varying float vT;
  varying float vSide;
  varying float vFade;
  varying float vLen;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.1 + 3.3) * 0.15;
  }

  void main() {
    float s = abs(vSide);
    // 1) 软包络：中心略亮、边缘指数羽化——不是硬边圆锥，也不是实心塑料棒
    float env = exp(-pow(s * 1.55, 2.4));
    // 2) 丁达尔噪声（v2.1）：两套不同速度的 fbm 沿光束缓慢流动，
    //    模拟空气里灰尘的散射起伏；旧版只有沿轴的规则条纹，读成"光束里跑虚线"
    float n1 = fbm(vec2(vT * vLen * 0.95 - uTime * 0.12, vSide * 1.7 + uSeed * 13.0));
    float n2 = fbm(vec2(vT * vLen * 1.9 - uTime * 0.21 + 5.0, vSide * 3.1 + uSeed * 7.0));
    float dust = mix(0.50, 1.50, n1 * 0.65 + n2 * 0.35);
    // 3) 沿轴：源头最亮，向下衰减（聚光）；两端都软收，没有可见端点
    float along = mix(1.0, mix(1.0, 0.32, smoothstep(0.04, 0.96, vT)), uAlongFade);
    float ends = smoothstep(0.0, 0.12, vT) * smoothstep(1.0, 0.78, vT);
    // 4) 流动颗粒条纹（保留一点，弱化到只做"空气在流动"的暗示）
    float flow = fract(vT * uDensity - uTime * uSpeed + uSeed);
    float streak = smoothstep(0.0, 0.25, flow) * smoothstep(1.0, 0.55, flow);
    streak = mix(1.0, streak, uStreak);
    // 5) 细颗粒：与整幅后期同一套胶片颗粒语言，光束不再比背景"光滑"
    float grain = hash21(gl_FragCoord.xy * 0.73 + vec2(uSeed * 91.0, floor(uTime * 24.0) * 17.0)) - 0.5;
    float a = env * dust * along * ends * vFade * (0.80 + 0.20 * streak) * uOpacity;
    a *= 1.0 + grain * uGrain;
    // 6) 颜色：芯部取光束色（暖金），边缘混一点冷蓝（空气散射），不灰白
    float core = exp(-pow(s * 2.3, 2.0));
    vec3 cool = vec3(0.44, 0.63, 0.96);
    vec3 col = mix(mix(uColor, cool, 0.45 * uCoolEdge), uColor, core);
    col *= 0.72 + 0.58 * core;
    gl_FragColor = vec4(col, max(a, 0.0));
  }
`;

const STREAM_VERTEX = /* glsl */ `
  attribute float aT0;
  attribute float aLat;
  attribute float aSeed;

  uniform vec3 uStart;
  uniform vec3 uEnd;
  uniform float uWidth;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform vec3 uFocus;
  uniform float uFadeNear;
  uniform float uFadeFar;

  varying float vAlpha;

  void main() {
    float t = fract(aT0 + uTime * uSpeed * (0.75 + aSeed * 0.5));
    vec3 pos = mix(uStart, uEnd, t);
    vec3 dir = normalize(uEnd - uStart);
    vec3 perp = normalize(cross(dir, vec3(0.0, 0.0, 1.0)));
    // 与 ribbon 同一个锥形（源头窄、向下散开）+ 一点缓慢横向摆动：
    // 粒子读成被光带着走、在空气里晃的尘，而不是一条笔直的虚线
    float spread = mix(0.46, 1.0, t);
    float sway = sin(uTime * 0.65 + aSeed * 23.0 + t * 5.0) * 0.12;
    pos += perp * (aLat * uWidth * spread + sway * uWidth * spread);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (0.6 + aSeed * 0.9) / max(0.6, -mv.z * 0.1);
    // 与光柱同一条距离衰减：否则这些流动小点会变成一串悬在空中的虚线
    float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(pos, uFocus));
    float twinkle = 0.72 + 0.28 * sin(uTime * 2.1 + aSeed * 41.0);
    vAlpha = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.72, t) * fade * twinkle;
  }
`;

const STREAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.45, d);
    gl_FragColor = vec4(uColor * (0.6 + core), core * vAlpha * uOpacity);
  }
`;

/** 面向 +Z 的条带几何：位置在顶点着色器里由 uStart/uEnd 推出 */
function createRibbonGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setAttribute('aT', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 0]), 1));
  geometry.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 1]), 1));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/**
 * 一道聚光的配置（v2.1）。
 * 主光/辅光都用同一套描述：轴线锚点 + 行进方向 + 宽度 + 照明增益。
 * 照明（雕塑着色器）与可见光柱（ribbon / stream）读同一组轴线，
 * 保证"亮的地方就是光照到的地方"。
 */
interface ShaftSpec {
  /** 行进方向（源头 → 落点） */
  direction: THREE.Vector3;
  /** 光束轴线上一点（相对 focus 的偏移，单位 = radius） */
  anchor: [number, number, number];
  /** 源头方向（-direction）延伸长度（× radius） */
  back: number;
  /** 落点方向（+direction）延伸长度（× radius） */
  forward: number;
  /** 光束宽度（× radius） */
  width: number;
  opacity: number;
  streamCount: number;
  streamOpacity: number;
  streamWidth: number;
  /** 对雕塑粒子的照明增益 */
  gain: number;
  fadeNear: number;
  fadeFar: number;
  seed: number;
  phase: number;
  speed: number;
  /** 摆动幅度（× radius）：让光柱在空气里缓慢游移，不是钉死的几何图形 */
  sweep: number;
}

interface ShaftRig {
  ribbon: THREE.Mesh;
  stream: THREE.Points;
  ribbonUniforms: Record<string, THREE.IUniform>;
  streamUniforms: Record<string, THREE.IUniform>;
  spec: ShaftSpec;
  /** 行进方向（源头 → 落点） */
  direction: THREE.Vector3;
  /** 当前帧的轴线锚点（世界/舞台局部坐标） */
  anchor: THREE.Vector3;
  /** 与 direction 正交的两个单位向量：锚点在这两个方向上缓慢游移 */
  sideA: THREE.Vector3;
  sideB: THREE.Vector3;
  phase: number;
}

export function createBeamSculpture(options: BeamSculptureOptions): BeamSculpture {
  const { surface, focus, radius } = options;
  const colors = options.colors;
  const pointSize = options.pointSize ?? 2.7;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  const topY = focus[1] + radius * 1.08;
  const bottomY = focus[1] - radius * 1.3;
  const floorY = focus[1] - radius * 1.45;

  // 主体在每个高度上的半宽（从表面点统计）。
  // 扫描线据此贴合轮廓——固定宽度会在颈部两侧戳出一大截，
  // 读起来像一条 UI 进度条，而不是"正在扫描这个形体"的光。
  const PROFILE_BINS = 96;
  const widthProfile = new Float32Array(PROFILE_BINS);
  for (let i = 0; i < surface.count; i += 1) {
    const py = surface.positions[i * 3 + 1];
    const px = Math.abs(surface.positions[i * 3]);
    const t = (py - bottomY) / (topY - bottomY);
    if (t < 0 || t >= 1) continue;
    const bin = Math.floor(t * PROFILE_BINS);
    if (px > widthProfile[bin]) widthProfile[bin] = px;
  }
  const halfWidthAt = (y: number): number => {
    const t = (y - bottomY) / (topY - bottomY);
    if (t < 0 || t >= 1) return radius * 0.35;
    const bin = Math.min(PROFILE_BINS - 1, Math.max(0, Math.floor(t * PROFILE_BINS)));
    return Math.max(radius * 0.28, widthProfile[bin]);
  };

  // ---- 雕塑点云 ----
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(surface.positions, 3));
  geometry.setAttribute('aNormal', new THREE.BufferAttribute(surface.normals, 3));
  geometry.setAttribute('aFeature', new THREE.BufferAttribute(surface.features, 3));
  geometry.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uRevealY: { value: topY },
    uEnergy: { value: 1 },
    uPointSize: { value: pointSize },
    uPixelRatio: { value: pixelRatio },
    uScanLevel: { value: 0 },
    uShaftLevel: { value: 0 },
    uScanWidth: { value: radius * 0.075 },
    uFloorY: { value: floorY },
    uDissolve: { value: 0 },
    uKeyDir: { value: options.keyDirection.clone().normalize() },
    // 轮廓光方向（v2.1）：从主光的来向再抬高一点——耳朵外沿、颊侧与肩线朝它的一侧亮出暖边
    uRimDir: { value: new THREE.Vector3(options.keyDirection.x * 0.8, options.keyDirection.y + 0.25, options.keyDirection.z * 0.8).normalize() },
    uFur: { value: new THREE.Color(colors.fur) },
    uFurLight: { value: new THREE.Color(colors.furLight) },
    uStripe: { value: new THREE.Color(colors.stripe) },
    uBeam: { value: new THREE.Color(colors.beam) },
    // 主/辅光束的轴线（由 applyState 每帧写入）：粒子按到光束轴线的距离受光
    uBeamA: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    uBeamDir: { value: [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0)] },
    uBeamW: { value: [radius * 0.86, radius * 0.4] },
    uBeamGain: { value: [1.0, 0.32] },
    uBeamReach: { value: radius * 2.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SCULPTURE_VERTEX,
    fragmentShader: SCULPTURE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'BeamSculpturePoints';
  points.frustumCulled = false;

  // ---- 全息底光层：平滑壳体（可选） ----
  // 点云是离散采样，加法混合下必然有统计涨落（"盐粒"）。这层壳体提供连续的
  // 体积底光，让粒子读成"雕塑表面的光点"而不是"整张脸都是噪点"。
  let skinMesh: THREE.Mesh | null = null;
  let skinGeometry: THREE.BufferGeometry | null = null;
  let skinMaterial: THREE.ShaderMaterial | null = null;
  let skinUniforms: Record<string, THREE.IUniform> | null = null;
  if (surface.skin) {
    skinGeometry = new THREE.BufferGeometry();
    skinGeometry.setAttribute('position', new THREE.BufferAttribute(surface.skin.positions, 3));
    skinGeometry.setAttribute('aNormal', new THREE.BufferAttribute(surface.skin.normals, 3));
    skinGeometry.setIndex(new THREE.BufferAttribute(surface.skin.indices, 1));
    skinGeometry.computeBoundingSphere();
    skinUniforms = {
      uKeyDir: { value: options.keyDirection.clone().normalize() },
      uRimDir: { value: new THREE.Vector3(options.keyDirection.x * 0.8, options.keyDirection.y + 0.25, options.keyDirection.z * 0.8).normalize() },
      uFur: { value: new THREE.Color(colors.fur) },
      uBeam: { value: new THREE.Color(colors.beam) },
      uRevealY: { value: topY },
      uEnergy: { value: 1 },
      uScanWidth: { value: radius * 0.075 },
      uScanLevel: { value: 0 },
      uDissolve: { value: 0 },
      uFloorY: { value: floorY },
      uTime: { value: 0 },
    };
    // 壳体必须是**正常混合**（不是加法）：它是主体遮挡背景的底层。
    // 加法壳体无论 alpha 多高都遮不住背后的光池，靛蓝光池透上来会把金毛染成紫灰。
    // 发光由其上叠加的点云负责；壳体只提供连续的体色与明暗。
    skinMaterial = new THREE.ShaderMaterial({
      uniforms: skinUniforms,
      vertexShader: SKIN_VERTEX,
      fragmentShader: SKIN_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    skinMesh = new THREE.Mesh(skinGeometry, skinMaterial);
    skinMesh.name = 'BeamSculptureSkin';
    skinMesh.frustumCulled = false;
    // 先于点云绘制：加法点云叠在壳体之上，纹理才不会被壳体盖掉
    skinMesh.renderOrder = -1;
  }

  // ---- 聚光：一束主光 + 一束辅光（v2.1）----
  // 旧版是两道完全对称的斜光柱：从耳后向两侧"射出去"，读成两根长出来的激光角 / 触角，
  // 把背景硬切成一个对称的 V 字；而且它们退在主体之后，虎首上没有任何对应的受光。
  // 只留光柱 + 辅光两束（v2.1）：
  //   · 主光：从左上斜着打下来，**穿过**虎首左半（左耳、左颊）与空气里的尘埃，
  //     在主体前上方进入、向右下后方穿出——画面里既有光柱，也有它照到的地方；
  //   · 辅光：右上偏后的一束窄光，亮度不到主光一半、宽度不到一半，角度也不与主光镜像，
  //     只勾右肩 / 右耳的轮廓与纵深，避免又回到对称的 V 字。
  const shaftSpecs: ShaftSpec[] = [
    // v2.1b：主光从左上擦过左耳 / 左颊，而不是糊在脸中央。
    // 宽度、亮度都压到 v2.1 首版的一半——首版光柱像一大团雾把半张脸洗白了。
    {
      direction: new THREE.Vector3(0.46, -0.8, -0.38).normalize(),
      anchor: [-0.82, 0.36, 0.32],
      back: 3.4,
      forward: 1.8,
      width: 0.72,
      opacity: 0.22,
      streamCount: 520,
      streamOpacity: 0.44,
      streamWidth: 0.48,
      gain: 0.72,
      fadeNear: 2.4,
      fadeFar: 6.4,
      seed: 0.13,
      phase: 0.0,
      speed: 0.34,
      sweep: 0.07,
    },
    {
      direction: new THREE.Vector3(-0.14, -0.96, 0.24).normalize(),
      anchor: [0.95, 0.42, -0.55],
      back: 3.2,
      forward: 1.5,
      width: 0.42,
      opacity: 0.1,
      streamCount: 180,
      streamOpacity: 0.22,
      streamWidth: 0.34,
      gain: 0.26,
      fadeNear: 1.9,
      fadeFar: 4.4,
      seed: 0.57,
      phase: 2.1,
      speed: 0.26,
      sweep: 0.045,
    },
  ];

  const random = createSeededRandom(90210);
  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'BeamShafts';

  const shafts: ShaftRig[] = shaftSpecs.map((spec) => {
    const ribbonUniforms: Record<string, THREE.IUniform> = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uWidth: { value: radius * spec.width },
      uTaper: { value: 1 },
      uColor: { value: new THREE.Color(colors.beam) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: spec.seed },
      uStreak: { value: 0.55 },
      uDensity: { value: 5 },
      uSpeed: { value: spec.speed },
      uGrain: { value: 0.34 },
      uAlongFade: { value: 1 },
      uCoolEdge: { value: 0.6 },
      uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
      uFadeNear: { value: radius * spec.fadeNear },
      uFadeFar: { value: radius * spec.fadeFar },
    };
    const ribbon = new THREE.Mesh(
      createRibbonGeometry(),
      new THREE.ShaderMaterial({
        uniforms: ribbonUniforms,
        vertexShader: RIBBON_VERTEX,
        fragmentShader: RIBBON_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    ribbon.frustumCulled = false;

    const streamCount = spec.streamCount;
    const streamGeometry = new THREE.BufferGeometry();
    streamGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(streamCount * 3), 3));
    const t0 = new Float32Array(streamCount);
    const lat = new Float32Array(streamCount);
    const seed = new Float32Array(streamCount);
    for (let i = 0; i < streamCount; i += 1) {
      t0[i] = random();
      lat[i] = (random() * 2 - 1) * (0.22 + random() * 0.78);
      seed[i] = random();
    }
    streamGeometry.setAttribute('aT0', new THREE.BufferAttribute(t0, 1));
    streamGeometry.setAttribute('aLat', new THREE.BufferAttribute(lat, 1));
    streamGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    const streamUniforms: Record<string, THREE.IUniform> = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uWidth: { value: radius * spec.streamWidth },
      uTime: { value: 0 },
      uSpeed: { value: spec.speed * 0.62 },
      uSize: { value: 1.9 },
      uPixelRatio: { value: pixelRatio },
      uColor: { value: new THREE.Color(colors.beam) },
      uOpacity: { value: 0 },
      uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
      uFadeNear: { value: radius * spec.fadeNear },
      uFadeFar: { value: radius * spec.fadeFar },
    };
    const stream = new THREE.Points(
      streamGeometry,
      new THREE.ShaderMaterial({
        uniforms: streamUniforms,
        vertexShader: STREAM_VERTEX,
        fragmentShader: STREAM_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    stream.frustumCulled = false;

    shaftGroup.add(ribbon);
    shaftGroup.add(stream);

    // 与方向正交的两个单位向量：锚点游移用（让光柱在空气里缓慢摆，不钉死在几何上）
    const sideA = new THREE.Vector3().crossVectors(spec.direction, new THREE.Vector3(0, 0, 1));
    if (sideA.lengthSq() < 1e-4) sideA.set(1, 0, 0);
    sideA.normalize();
    const sideB = new THREE.Vector3().crossVectors(spec.direction, sideA).normalize();

    return {
      ribbon,
      stream,
      ribbonUniforms,
      streamUniforms,
      spec,
      direction: spec.direction,
      anchor: new THREE.Vector3(),
      sideA,
      sideB,
      phase: spec.phase,
    };
  });

  // ---- 扫描线 ----
    // 显形波前：只由粒子/壳体上那层贴着曲面的 scan 辉光来画。
    // 旧版另加一条横跨头部的独立 ribbon，读成"发光托盘 / 硬切边"（hard terminator），
    // 而且会越出轮廓、被 Bloom 烧成一条白带——v2.1b 把它压到几乎不可见，
    // 仅留一线空气散射暗示"有光扫过"，不让它再替主体画边。
    const scanUniforms: Record<string, THREE.IUniform> = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uWidth: { value: radius * 0.022 },
    uTaper: { value: 0 },
    uColor: { value: new THREE.Color(colors.beam) },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uSeed: { value: 0.31 },
    uStreak: { value: 0 },
    uDensity: { value: 14 },
    uSpeed: { value: 0.6 },
    uGrain: { value: 0.26 },
    uAlongFade: { value: 0 },
    uCoolEdge: { value: 0 },
    // 扫描线也用同一条距离衰减：两端自然收进黑暗，
    // 且当它已经扫到主体下方很远时自动消失——不会剩一条孤零零的横线飘在画外。
    uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
    uFadeNear: { value: radius * 0.65 },
    uFadeFar: { value: radius * 1.55 },
  };
  const scanLine = new THREE.Mesh(
    createRibbonGeometry(),
    new THREE.ShaderMaterial({
      uniforms: scanUniforms,
      vertexShader: RIBBON_VERTEX,
      fragmentShader: RIBBON_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  scanLine.frustumCulled = false;

  const group = new THREE.Group();
  group.name = 'BeamSculpture';
  if (skinMesh) group.add(skinMesh);
  group.add(points);
  group.add(shaftGroup);
  group.add(scanLine);

  let reveal = 0;
  let scanLevel = 0;
  let shaftLevel = 0;
  let dissolve = 0;
  let energy = 1;
  let attached: THREE.Scene | null = null;

  const focusVec = new THREE.Vector3(...focus);

  const applyState = (time: number): void => {
    const revealY = topY + (bottomY - topY) * reveal;
    uniforms.uTime.value = time;
    uniforms.uRevealY.value = revealY;
    uniforms.uEnergy.value = energy;
    uniforms.uScanLevel.value = scanLevel;
    uniforms.uShaftLevel.value = shaftLevel;
    uniforms.uDissolve.value = dissolve;
    if (skinUniforms) {
      skinUniforms.uTime.value = time;
      skinUniforms.uRevealY.value = revealY;
      skinUniforms.uEnergy.value = energy;
      skinUniforms.uScanLevel.value = scanLevel;
      skinUniforms.uDissolve.value = dissolve;
    }

    // 扫描线可见条带：宽度跟随该高度上的轮廓半宽
    const halfW = halfWidthAt(revealY) * 1.12;
    (scanUniforms.uStart.value as THREE.Vector3).set(focus[0] - halfW, revealY, focus[2] + 0.2);
    (scanUniforms.uEnd.value as THREE.Vector3).set(focus[0] + halfW, revealY, focus[2] + 0.2);
    scanUniforms.uOpacity.value = 0.1 * scanLevel;
    scanUniforms.uTime.value = time;

    shafts.forEach((shaft, index) => {
      const spec = shaft.spec;

      // 轴线锚点：围绕 focus 缓慢游移（空气里的光柱不是钉死的几何），
      // 幅度只有几厘米量级，读成"呼吸/气流"，不会让光斑离开虎首。
      const swayA = Math.sin(time * 0.3 + shaft.phase) * radius * spec.sweep;
      const swayB = Math.cos(time * 0.23 + shaft.phase * 1.7) * radius * spec.sweep * 0.6;
      shaft.anchor.copy(focusVec);
      shaft.anchor.x += spec.anchor[0] * radius;
      shaft.anchor.y += spec.anchor[1] * radius;
      shaft.anchor.z += spec.anchor[2] * radius;
      shaft.anchor.addScaledVector(shaft.sideA, swayA).addScaledVector(shaft.sideB, swayB);

      // 源头在锚点的 -direction 侧（高处画外），落点在 +direction 侧（穿过主体向下）
      const start = shaft.ribbonUniforms.uStart.value as THREE.Vector3;
      const end = shaft.ribbonUniforms.uEnd.value as THREE.Vector3;
      start.copy(shaft.anchor).addScaledVector(shaft.direction, -radius * spec.back);
      end.copy(shaft.anchor).addScaledVector(shaft.direction, radius * spec.forward);

      const streamStart = shaft.streamUniforms.uStart.value as THREE.Vector3;
      const streamEnd = shaft.streamUniforms.uEnd.value as THREE.Vector3;
      streamStart.copy(start);
      streamEnd.copy(end);

      shaft.ribbonUniforms.uOpacity.value = spec.opacity * shaftLevel;
      shaft.ribbonUniforms.uTime.value = time;
      shaft.streamUniforms.uOpacity.value = spec.streamOpacity * shaftLevel;
      shaft.streamUniforms.uTime.value = time;

      // 雕塑照明与可见光柱共用同一条轴线：
      // 主光的落点（锚点附近）就是虎首受光最亮的地方，光斑随光束一起游移。
      (uniforms.uBeamA.value[index] as THREE.Vector3).copy(shaft.anchor);
      (uniforms.uBeamDir.value[index] as THREE.Vector3).copy(shaft.direction);
      // 与 ribbon 在锚点处的半宽对齐（ribbon: uWidth × spread ≈ width × 0.65）
      uniforms.uBeamW.value[index] = radius * spec.width * 0.82;
      uniforms.uBeamGain.value[index] = spec.gain;
    });
  };

  return {
    id: 'beam-sculpture',
    root: group,
    attach(context: EffectContext): void {
      attached = context.scene;
      context.scene.add(group);
      applyState(0);
    },
    update(state: EffectFrameState): void {
      applyState(state.elapsed);
    },
    setParam(key: string, value: number | boolean | string): void {
      if (typeof value !== 'number') return;
      if (key === 'pointSize') uniforms.uPointSize.value = value;
    },
    setReveal(progress: number): void {
      reveal = Math.min(1, Math.max(0, progress));
    },
    setScanLevel(level: number): void {
      scanLevel = Math.max(0, level);
    },
    setShaftLevel(level: number): void {
      shaftLevel = Math.max(0, level);
    },
    setDissolve(progress: number): void {
      dissolve = Math.min(1, Math.max(0, progress));
    },
    setEnergy(value: number): void {
      energy = value;
    },
    setColors(next: BeamSculptureColors): void {
      uniforms.uFur.value.set(next.fur);
      uniforms.uFurLight.value.set(next.furLight);
      uniforms.uStripe.value.set(next.stripe);
      uniforms.uBeam.value.set(next.beam);
      if (skinUniforms) {
        (skinUniforms.uFur.value as THREE.Color).set(next.fur);
        (skinUniforms.uBeam.value as THREE.Color).set(next.beam);
      }
      (scanUniforms.uColor.value as THREE.Color).set(next.beam);
      shafts.forEach((shaft) => {
        (shaft.ribbonUniforms.uColor.value as THREE.Color).set(next.beam);
        (shaft.streamUniforms.uColor.value as THREE.Color).set(next.beam);
      });
    },
    dispose(): void {
      if (attached) attached.remove(group);
      attached = null;
      geometry.dispose();
      material.dispose();
      skinGeometry?.dispose();
      skinMaterial?.dispose();
      scanLine.geometry.dispose();
      (scanLine.material as THREE.Material).dispose();
      shafts.forEach((shaft) => {
        shaft.ribbon.geometry.dispose();
        (shaft.ribbon.material as THREE.Material).dispose();
        shaft.stream.geometry.dispose();
        (shaft.stream.material as THREE.Material).dispose();
      });
    },
  };
}
