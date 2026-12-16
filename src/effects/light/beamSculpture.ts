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
 * 三条设计原则（详见 docs/13-tiger-awakening-redesign.md）：
 *
 * 1. **主体先成立**：点径必须足够大、密度足够高，
 *    否则主体在画面上根本不存在（旧版点径 1–2px，整片点云不可见）。
 * 2. **亮度来自光束**：亮的地方必须能指认出是哪道光照的。
 *    光束被建模成空间中的平板 `exp(-((dot(p,n)-d)/w)²)`，
 *    粒子落在光束里就被点亮；同时有可见的光柱 ribbon 与沿光柱流动的粒子束。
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
  /** 两道斜向光柱的强度（照明 + 可见光柱 + 粒子束） */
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
  uniform float uShaftWidth;
  uniform float uFloorY;
  uniform float uDissolve;
  uniform vec3 uKeyDir;
  uniform vec3 uFur;
  uniform vec3 uFurLight;
  uniform vec3 uStripe;
  uniform vec3 uBeam;
  uniform vec3 uShaftN[2];
  uniform float uShaftD[2];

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

    // 3) 光束平板照明：扫描线 + 两道斜向光柱
    //    光束位置用未位移的 position 计算：塌缩到扫描线 / 飘散的粒子
    //    仍然被同一道空间光束照亮，光与形体保持空间一致。
    float scan = exp(-pow((position.y - uRevealY) / uScanWidth, 2.0)) * uScanLevel;
    float shaft = 0.0;
    for (int i = 0; i < 2; i++) {
      shaft += exp(-pow((dot(position, uShaftN[i]) - uShaftD[i]) / uShaftWidth, 2.0));
    }
    shaft *= uShaftLevel;
    // 背景光柱对形体的照明是**宽而弱的顶部洗光**，不是两道打在脸上的硬光斑：
    // 光柱退到背景里之后，主体亮度主要由主光兰伯特 + 菲涅尔边缘决定，
    // 扫描带只在显形阶段短暂参与。这样"光从上方来"仍然成立，但脸上不会
    // 出现两条奇怪的亮带。
    float beam = scan * 1.15 + shaft * 0.42;

    // 4) 兰伯特：主光给体积，光束给方向；右侧冷补光托住暗面
    float lam = max(0.0, dot(n, uKeyDir));
    float fill = max(0.0, dot(n, normalize(vec3(0.7, 0.12, 0.5))));
    float lamBeam = max(0.0, dot(n, normalize(vec3(0.0, 0.45, 0.9))));
    float rim = pow(1.0 - max(0.0, ndv), 2.6);

    float base = 0.035 + 0.60 * lam + 0.11 * fill + rim * 0.36
               + beam * (0.17 + 0.66 * lamBeam);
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
    // 扫描线附近额外染上光束色，让"正在被扫描"读得出来。
    // 用 (1.0 - base*0.55) 抑制已经够亮的区域，避免扫描带 blow out 成纯白。
    col += uBeam * scan * 0.2 * (0.3 + 0.7 * facing) * (1.0 - base * 0.55);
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
  varying vec3 vLocal;
  varying float vNdv;

  void main() {
    vLocal = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vNormal = normalize(normalMatrix * aNormal);
    vNdv = dot(vNormal, normalize(-mv.xyz));
  }
`;

const SKIN_FRAGMENT = /* glsl */ `
  uniform vec3 uKeyDir;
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
  varying vec3 vLocal;
  varying float vNdv;

  void main() {
    // 扫描线以上还没成形：与粒子层用同一条扫描线（线以上已成形、以下未成形）
    float formed = smoothstep(0.0, 0.22, vLocal.y - uRevealY);
    if (formed < 0.002) discard;

    vec3 n = normalize(vNormal) * (vNdv < 0.0 ? -1.0 : 1.0);
    float lam = max(0.0, dot(n, uKeyDir));
    // clamp：abs(dot) 在浮点误差下可能略大于 1，pow(负数, 2.2) 会产生 NaN，
    // 而 NaN 会被 UnrealBloom 的模糊核扩散到整幅画面（整屏变黑）。
    float ndv = clamp(abs(vNdv), 0.0, 1.0);
    float rim = pow(max(0.0, 1.0 - ndv), 2.2);

    float base = 0.05 + 0.40 * lam + 0.22 * rim;
    base = 1.05 * base / (1.0 + base * 0.55);
    vec3 col = uFur * base * uEnergy;

    // 扫描线在壳体上留下一道柔光
    float scan = exp(-pow((vLocal.y - uRevealY) / (uScanWidth * 2.4), 2.0)) * uScanLevel;
    col += uBeam * scan * 0.22;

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

  void main() {
    vec3 pos = mix(uStart, uEnd, aT);
    vec3 dir = normalize(uEnd - uStart);
    vec3 perp = normalize(cross(dir, vec3(0.0, 0.0, 1.0)));
    // 远端发散、近端收窄：光束从远处射来（uTaper = 0 时等宽，用于扫描线）
    pos += perp * aSide * uWidth * mix(1.0, 0.32, aT * uTaper);

    // 距离衰减：光柱越远离主体越暗，尾端自然溶解在黑暗里。
    // 这是修掉"光柱在半空中硬切断"的关键——光束不该有可见的几何端点，
    // 只该有"离落点越远越弱"的衰减。几何本身也伸到画面外，双保险。
    vFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(pos, uFocus));

    vT = aT;
    vSide = aSide;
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

  varying float vT;
  varying float vSide;
  varying float vFade;

  uniform float uStreak;

  void main() {
    float across = 1.0 - abs(vSide);
    // 背景光柱是"空气里的一束薄光"：整条都是柔和的宽包络，没有亮芯。
    // 之前用窄芯 + 强条纹，读成一根根发光管/激光笔，抢了主体的戏。
    float core = exp(-pow((1.0 - across) * 1.7, 2.0));
    // 沿光束流动的粒子条纹（扫描线 uStreak=0，必须是连续的一条，不能读成进度条的虚线）
    float flow = fract(vT * uDensity - uTime * uSpeed + uSeed);
    float streak = smoothstep(0.0, 0.22, flow) * smoothstep(1.0, 0.5, flow);
    streak = mix(1.0, streak, uStreak);
    // 端部：远端由 vFade 溶解；近端在最后一段收掉，读成"光融进背景"
    float ends = smoothstep(0.0, 0.05, vT) * smoothstep(1.0, 0.86, vT);
    float a = core * ends * vFade * (0.72 + 0.28 * streak) * uOpacity;
    gl_FragColor = vec4(uColor * (0.55 + core * 0.5), a);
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
    pos += perp * aLat * uWidth * mix(1.0, 0.3, t);

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uPixelRatio * (0.6 + aSeed * 0.9) / max(0.6, -mv.z * 0.1);
    // 与光柱同一条距离衰减：否则这些流动小点会变成一串悬在空中的虚线
    float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(pos, uFocus));
    vAlpha = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.72, t) * fade;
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

interface ShaftRig {
  ribbon: THREE.Mesh;
  stream: THREE.Points;
  ribbonUniforms: Record<string, THREE.IUniform>;
  streamUniforms: Record<string, THREE.IUniform>;
  /** 光柱行进方向（远 → 近） */
  direction: THREE.Vector3;
  /** 平板法线（XY 平面内，与 direction 垂直） */
  slabNormal: THREE.Vector3;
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
    uShaftWidth: { value: radius * 0.5 },
    uFloorY: { value: floorY },
    uDissolve: { value: 0 },
    uKeyDir: { value: options.keyDirection.clone().normalize() },
    uFur: { value: new THREE.Color(colors.fur) },
    uFurLight: { value: new THREE.Color(colors.furLight) },
    uStripe: { value: new THREE.Color(colors.stripe) },
    uBeam: { value: new THREE.Color(colors.beam) },
    uShaftN: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    uShaftD: { value: [0, 0] },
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

  // ---- 两道斜向光柱 ----
  const random = createSeededRandom(90210);
  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'BeamShafts';

  // 两道斜向光柱：**各照一侧脸颊**，落点向两侧分开。
  // 如果两道光落在同一点，画面正中就必然出现一个"X"——
  // 那是一个抢戏的图形，会把虎脸切开，也是"这些线很奇怪"的主因。
  // 分开之后读成两盏从上方打下来的灯，形成一个向上的「V」，把脸框住而不是切开。
  const shaftSpecs = [
    { direction: new THREE.Vector3(0.62, -0.78, 0.16).normalize(), phase: 0.0, seed: 0.13 },
    { direction: new THREE.Vector3(-0.62, -0.78, 0.16).normalize(), phase: 2.1, seed: 0.57 },
  ];

  const shafts: ShaftRig[] = shaftSpecs.map((spec, index) => {
    // 平板法线：XY 平面内与光柱行进方向垂直
    const slabNormal = new THREE.Vector3(-spec.direction.y, spec.direction.x, 0).normalize();

    const ribbonUniforms: Record<string, THREE.IUniform> = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uWidth: { value: radius * 0.85 },
      uTaper: { value: 1 },
      uColor: { value: new THREE.Color(colors.beam) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: spec.seed },
      uStreak: { value: 1 },
      uDensity: { value: 6 },
      uSpeed: { value: 0.36 + index * 0.06 },
      uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
      uFadeNear: { value: radius * 1.5 },
      uFadeFar: { value: radius * 3.8 },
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

    const streamCount = 440;
    const streamGeometry = new THREE.BufferGeometry();
    streamGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(streamCount * 3), 3));
    const t0 = new Float32Array(streamCount);
    const lat = new Float32Array(streamCount);
    const seed = new Float32Array(streamCount);
    for (let i = 0; i < streamCount; i += 1) {
      t0[i] = random();
      lat[i] = (random() * 2 - 1) * (0.25 + random() * 0.75);
      seed[i] = random();
    }
    streamGeometry.setAttribute('aT0', new THREE.BufferAttribute(t0, 1));
    streamGeometry.setAttribute('aLat', new THREE.BufferAttribute(lat, 1));
    streamGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    const streamUniforms: Record<string, THREE.IUniform> = {
      uStart: { value: new THREE.Vector3() },
      uEnd: { value: new THREE.Vector3() },
      uWidth: { value: radius * 0.55 },
      uTime: { value: 0 },
      uSpeed: { value: 0.2 + index * 0.04 },
      uSize: { value: 1.9 },
      uPixelRatio: { value: pixelRatio },
      uColor: { value: new THREE.Color(colors.beam) },
      uOpacity: { value: 0 },
      uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
      uFadeNear: { value: radius * 1.5 },
      uFadeFar: { value: radius * 3.8 },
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

    return {
      ribbon,
      stream,
      ribbonUniforms,
      streamUniforms,
      direction: spec.direction,
      slabNormal,
      phase: spec.phase,
    };
  });

  // ---- 扫描线 ----
  const scanUniforms: Record<string, THREE.IUniform> = {
    uStart: { value: new THREE.Vector3() },
    uEnd: { value: new THREE.Vector3() },
    uWidth: { value: radius * 0.045 },
    uTaper: { value: 0 },
    uColor: { value: new THREE.Color(colors.beam) },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uSeed: { value: 0.31 },
    uStreak: { value: 0 },
    uDensity: { value: 14 },
    uSpeed: { value: 0.6 },
    // 扫描线也用同一条距离衰减：两端自然收进黑暗，
    // 且当它已经扫到主体下方很远时自动消失——不会剩一条孤零零的横线飘在画外。
    uFocus: { value: new THREE.Vector3(focus[0], focus[1], focus[2]) },
    uFadeNear: { value: radius * 1.05 },
    uFadeFar: { value: radius * 2.9 },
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
  const foot = new THREE.Vector3();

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
    scanUniforms.uOpacity.value = 0.6 * scanLevel;
    scanUniforms.uTime.value = time;

    shafts.forEach((shaft, index) => {
      // 光柱退到**主体身后的远景**：宽、淡、慢，读成空气里的散射光，
      // 而不是打在脸上的一根发光管。落点（平板照明中心）仍在脸侧，
      // 所以"光从上方来"的方向感还在，但不会有硬边光斑糊在虎脸上。
      const sweep = Math.sin(time * 0.3 + shaft.phase) * radius * 0.22;
      const side = shaft.direction.x > 0 ? -1 : 1;
      foot.copy(focusVec).addScaledVector(shaft.slabNormal, sweep);
      foot.x += side * radius * 0.34;

      const start = shaft.ribbonUniforms.uStart.value as THREE.Vector3;
      const end = shaft.ribbonUniforms.uEnd.value as THREE.Vector3;
      // 光柱远端伸到画面外很远，近端停在主体后方——永远不与脸相交。
      end.copy(foot).addScaledVector(shaft.direction, -radius * 0.35);
      end.z = focus[2] - radius * 1.05;
      start.copy(end).addScaledVector(shaft.direction, -radius * 6.0);
      start.z = focus[2] - radius * 2.0;

      const streamStart = shaft.streamUniforms.uStart.value as THREE.Vector3;
      const streamEnd = shaft.streamUniforms.uEnd.value as THREE.Vector3;
      streamStart.copy(start);
      streamEnd.copy(end);

      shaft.ribbonUniforms.uOpacity.value = 0.16 * shaftLevel;
      shaft.ribbonUniforms.uTime.value = time;
      shaft.streamUniforms.uOpacity.value = 0.38 * shaftLevel;
      shaft.streamUniforms.uTime.value = time;

      // 平板照明与可见光柱用同一组参数，保证"亮的地方就是光照到的地方"
      (uniforms.uShaftN.value[index] as THREE.Vector3).copy(shaft.slabNormal);
      uniforms.uShaftD.value[index] = foot.dot(shaft.slabNormal);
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
