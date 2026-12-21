import * as THREE from 'three';

/**
 * 倒影水纹扰动（v7）：镜像克隆体在水面下的世界坐标按深度做水平位移，
 * 倒影才会读成"水里的影子"而不是一张贴图。
 * 本体材质 `uMirrorWobble = 0`，函数直接返回零向量，行为不变；
 * 镜像克隆体由 `effects/atmosphere/waterMirror` 覆盖这三个 uniform。
 * （与 effects/particles/fireflies.ts 里的同一段保持一致——约定见 docs/16 §4.3。）
 */
const MIRROR_WOBBLE_GLSL = /* glsl */ `
  uniform float uMirrorWobble;
  uniform float uMirrorTime;

  vec2 mirrorWobble(vec3 worldPos) {
    if (uMirrorWobble <= 0.0) return vec2(0.0);
    float depth = max(0.0, uMirrorY - worldPos.y);
    float w = sin(worldPos.y * 9.0 + uMirrorTime * 1.3)
            + 0.6 * sin(worldPos.y * 23.0 - uMirrorTime * 2.1 + worldPos.x * 3.0);
    return vec2(w * uMirrorWobble * (0.25 + depth), 0.0);
  }
`;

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

/**
 * 树皮噪声（v8.10：轴向各向异性）。
 *
 * v8.6 / v8.7 的版本是物体空间的各向同性正弦：在竖直主干上碰巧读成竖向条纹，
 * 但在**横向枝**上相位沿 x / z 变化很快，直接读成一圈圈等距横纹——近景里像
 * 波纹软管 / 螺纹钢筋，而且主干上的高对比条纹读成斑马纹。
 *
 * 现在用每个顶点携带的管轴切向 `axis`（几何侧 `aAxis`）：
 *   - `s = p·axis`：沿轴坐标，变化慢 → 纹理沿轴向拉长成纤维 / 棱沟；
 *   - `θ = atan(q.z, q.x)`（q = p − axis·s）：绕管一周的角坐标。
 * 所有绕周项都是 θ 的**整数倍**（5 / 9 / 17 / 4），首尾天然闭合、没有 aAngle 接缝；
 * 相位里带 `s` 与低频扭曲，棱沟会随高度缓慢扭转、分叉，而不是笔直等距的条纹。
 * 横裂项只作用在凸棱上（把长棱切成鳞片状短棱），靠近根颈与主干才明显。
 */
const TREE_WOOD_GLSL = /* glsl */ `
  // 树皮坐标（v8.10）：s = 沿管弧长（aArc），th = 周向角（aAngle × TAU，建管时的平行输运标架）。
  // 旧版想从世界坐标反推柱坐标：s = p·axis、q = p − axis·s、th = atan(q.z, q.x)。
  // 但 aAxis 只有方向、没有轴心点——q 是相对「过原点的平行线」的垂直分量，被管自身的位置
  // （如 (0.2, 1.5, 0.05)）主导，绕管一周 q 只在一个小弧里变化，th 几乎不变；
  // 纹理于是退化成只随 s 变化的横箍（横向枝上像螺纹软管、主干上是斑马纹）。
  // 现在 θ 直接取建管时的周向角、s 取弧长：所有绕周项都是 th 的整数倍，绕管一周严格闭合，
  // 棱沟严格沿管身（生成线）延伸，随管弯曲自然扭转，不需要额外的世界标架。
  float treeBark(float s, float th) {
    // 低频扭曲：沿轴缓慢变化，棱沟不是笔直的
    float w1 = sin(s * 2.1 + th * 2.0);
    float w2 = sin(s * 0.9 + 1.7 + th * 3.0);
    // 棱：绕周 9 条主棱 + 17 条细棱 + 5 条宽棱；相位沿轴缓慢扭转
    float a1 = sin(th * 9.0 + s * 0.85 + w1 * 1.25);
    float a2 = sin(th * 17.0 - s * 1.15 + w2 * 1.5 + w1 * 0.9);
    float a3 = sin(th * 5.0 + s * 0.42 + w1 * 0.7);
    // 纵沟（v8.10）：棱与棱之间的窄深沟。正弦的过零处最陡，用 |sin| 做窄槽——
    // 凸棱宽而平、沟窄而深，读成树皮；纯正弦叠加只是"起伏的软缎"。
    float g1 = 1.0 - smoothstep(0.0, 0.40, abs(a1));
    float g2 = 1.0 - smoothstep(0.0, 0.34, abs(a2));
    // 细纤维：绕周 31 条，把主棱表面切成纵向纤维束
    float fine = sin(th * 31.0 + s * 1.9 + a1 * 1.8 + w2 * 1.1);
    // 横裂：沿轴的短裂纹，只在主棱的凸处出现（把长棱切成鳞片）
    float crack = smoothstep(0.55, 0.95, sin(s * 19.0 + th * 4.0 + w1 * 2.2)) * smoothstep(0.30, 0.85, a1);
    float f = 0.56 + 0.20 * a1 + 0.10 * a2 + 0.13 * a3 + 0.055 * fine - 0.30 * g1 - 0.15 * g2 - 0.20 * crack;
    return clamp(f, 0.0, 1.0);
  }
  float treeWood(float s, float th) {
    float ridge1 = sin(th * 9.0 + s * 0.85 + sin(s * 2.1 + th * 2.0) * 1.25);
    float ridge3 = sin(th * 5.0 + s * 0.42);
    return clamp(0.5 + 0.30 * ridge1 + 0.22 * ridge3, 0.0, 1.0);
  }
  // 浮雕法线：把 (∂/∂s, ∂/∂θ) 换回三维——沿轴方向 axis，绕周方向 axis × n（单位化），
  // 周向梯度除以管半径 r 得到每单位长度的斜率。只保留切向分量，避免把法线拉离表面。
  vec3 treeBarkNormal(float s, float th, float r, vec3 axis, vec3 n, float strength) {
    float e = 0.004;
    float b0 = treeBark(s, th);
    float ds = (treeBark(s + e, th) - b0) / e;
    float dth = (treeBark(s, th + 0.03) - b0) / 0.03;
    vec3 circ = cross(axis, n);
    float cl = length(circ);
    if (cl > 1e-5) circ /= cl;
    vec3 g = axis * ds + circ * (dth / max(r, 0.012));
    g -= n * dot(g, n);
    return normalize(n - g * strength);
  }
`;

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
  /** 倒影水纹扰动幅度（本体为 0；由 waterMirror 图层在克隆材质上覆盖） */
  uMirrorWobble: THREE.IUniform<number>;
  /** 倒影水纹扰动的时间（由 waterMirror 图层写入） */
  uMirrorTime: THREE.IUniform<number>;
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
  attribute float aRadius;
  attribute vec3 aAxis;
  attribute float aArc;

  uniform float uMirrorY;
  uniform vec3 uEmberPos;
  ${MIRROR_WOBBLE_GLSL}

  varying float vFlow;
  varying float vHeight;
  varying float vAngle;
  varying float vRadius;
  varying float vArc;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vWorldPos;
  varying vec3 vObjPos;
  varying vec3 vObjAxis;
  /** 指向火种的方向（视角空间）：火种是点光源，受光面朝它 */
  varying vec3 vEmberDir;

  void main() {
    vFlow = aFlow;
    vHeight = aHeight;
    vAngle = aAngle;
    vRadius = aRadius;
    vArc = aArc;
    // 物体空间坐标：火种照明用它算距离，镜像组翻转后倒影的暖光仍然落在镜像火种上
    vObjPos = position;
    vObjAxis = aAxis;
    vEmberDir = normalMatrix * (uEmberPos - position);
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.xz += mirrorWobble(world.xyz);
    vWorldPos = world.xyz;
    vec4 mv = viewMatrix * world;
    vViewPos = mv.xyz;
    // 视角空间法线：圆管截面靠它做"中线亮、两侧暗"。
    // 镜像组 scale.y = -1 会翻转手性，法线必须用 normalMatrix 而不是
    // 直接变换，否则倒影的亮芯会跑到错误的一侧。
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const FILAMENT_FRAGMENT = /* glsl */ `
  ${TREE_WOOD_GLSL}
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
  varying float vRadius;
  varying float vArc;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;
  varying vec3 vWorldPos;
  varying vec3 vObjPos;
  varying vec3 vObjAxis;
  varying vec3 vEmberDir;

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

    // ---- 管径门（v7.4）----
    // 细枝 / 细根在屏幕上只有 1–2px 宽。整根被波前扫亮（band）或沿管拉出高光脊（spec）时，
    // 它们读成一根根笔直的"亮划痕 / 铁丝"——S3 里横穿画面的细亮线就是这么来的：
    // 细枝的 flow 跨度小于波前宽度，波前到达时整根同时亮起，1px 宽的管身就是一条激光线。
    // 波前、电流与高光主要由有粗细的枝干承载（半径 ≥ 0.032 全额），细管只保留一点余味。
    float girth = smoothstep(0.008, 0.032, vRadius);
    float bandGate = mix(0.08, 1.0, girth);
    float specGate = mix(0.15, 1.0, girth);
    float currentGate = mix(0.10, 1.0, girth);
    // 门控直接作用在 band 上：col / alpha / wave（冷色让位）三处同步生效
    band *= bandGate;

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

    // ---- 粗干木纹（v8.6 / v8.10）----
    // 只调制基色：沿树干纵向的发光纤维与暗沟交替，主干读成「有木纹走向的能量木」
    // 而不是均匀发光的塑料管。v8.10 起纹理由顶点携带的管轴 aAxis 定向——
    // 用物体空间坐标 + 轴切向算连续条纹，横向枝上纤维也沿枝走，不会读成螺纹软管。
    float woodTh = vAngle * 6.28318530718;
    float wood = treeWood(vArc, woodTh);
    float woodMask = smoothstep(0.045, 0.11, vRadius);
    float grain = mix(wood, treeBark(vArc, woodTh), 0.5);
    float barkMod = mix(1.0, 0.56 + 0.92 * smoothstep(0.26, 0.80, grain), woodMask);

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
    float closeDim = mix(0.82, 1.0, smoothstep(3.2, 7.0, uCenterDist));
    vec3 moonTint = mix(uVeinColor, vec3(0.40, 0.60, 0.84), 0.30);

    // ---- 火种照明 ----
    // 火种是画面里唯一的暖光源，它必须真的照亮周围：根弧、主干基部。
    // 距离在**物体空间**里算：镜像克隆共用同一份 attribute，倒影里的暖光自动落在镜像火种处。
    // v7.1：火种是点光源，受光面必须朝它——之前只有 N·V 的 coreMix，没有方向，
    // 微距里主干基部读成一片半透明的"布条"；加半兰伯特后它才是一块被火光照着的实体。
    float emberDist = length(vObjPos - uEmberPos);
    float emberFall = exp(-emberDist * 3.0) * uEmberGlow;
    float emberLam = clamp(dot(normalize(vViewNormal), normalize(vEmberDir)) * 0.6 + 0.4, 0.0, 1.0);
    float emberMix = emberLam * (0.35 + 0.65 * coreMix);
    vec3 emberTint = uPulseColor * vec3(1.0, 0.74, 0.44);

    vec3 pulse = mix(uPulseColor * vec3(1.0, 0.82, 0.6), vec3(1.0, 0.93, 0.80), 0.08);
    // 波前经过时把冷色基色与霜络一起压掉：加法混合里冷青基色（B 通道很高）
    // 与暖金波前叠加会直接去饱和成"粉白灰"，读不出"金色光带"。
    // 这不是物理衰减，而是调色上的"让位"——光带经过之处只留暖色。
    float wave = 1.0 - 0.78 * clamp(band, 0.0, 1.0);

    // ---- 波前扫过后的"已点亮"区域（v6 叙事） ----
    // uPulseHead 从 0 走到 1.16（超过 1.0 才能把冠梢也扫完）。
    // 头前 litGate = 0（树是黑的），头后 litGate = 1（留在身后的树干亮着），
    // 中间 0.08 的过渡带就是"光刚刚走过"的轨迹——整棵树因此是自下而上被点亮的，
    // 而不是像旧版那样靠一个全局 uIgnite 让所有枝干同时变亮。
    // 已点亮区域从主干基部开始（flow ≥ 0；剪影树没有独立根系区段，
    // flow 由采集脚本从树根 0 映射到冠梢 1）。
    float litGate = (1.0 - smoothstep(uPulseHead - 0.06, uPulseHead + 0.02, vFlow)) * smoothstep(0.0, 0.04, vFlow);
    float lit = litGate * uIgnite;
    // 波前从主干基部出发（flow 0 处也被承载），沿主干一路向上。
    float rootCarry = smoothstep(0.0, 0.03, vFlow);
    // 近相机渐隐：微距机位离根、干只有 1.5–2.5 个单位，高亮粗管贴着镜头会整片 clip 成
    // 白纸片（开口管段 + 加法叠加在 1–2px 内从白热跳到硬边）。贴着镜头的丝压暗，
    // 3.2 单位外恢复全亮——微距里看到的是"能量从脚下一路亮着冲上去"，而不是堵在镜头前的白块。
    float nearFade = smoothstep(1.2, 3.2, length(vViewPos));
    // 火种照明用更近的渐隐：S2 微距里根就在镜头前 1.5–2 个单位，
    // 用 1.2–3.2 的 nearFade 会把"火种照亮根脉"整个压没（v6.1 的"根在暗处"就是这个原因）。
    float emberNear = smoothstep(0.35, 1.4, length(vViewPos));
    // 根颈柔和收手：主干基部外扩处（vHeight < 0.8）略暗一点，避免与板根重叠处过曝。
    float crownDim = mix(0.60, 1.0, smoothstep(0.0, 0.8, vHeight));
    // 根脉余辉（v7.1）：波前离开后根保持一层很淡的冷光，只在远景给。
    // 微距里根系只接受火种暖光——重叠的管群带光会叠成白纸片 / 玻璃笼（docs/16 §9.4）。
    // 门限按机位距主体 3.4–6.0：S2 微距（≈3.2）关掉，S3 起（≥5.9）打开。
    float isRoot = 1.0 - smoothstep(-0.02, 0.02, vFlow);
    // 根须太细时整根管在屏幕上不足 1px，被渲染成一根根笔直的亮发丝（S3 里的"划痕"）。
    // 余辉只给有粗细的根脉；细根须（vRadius 小）不发光，沉回暗处。
    float rootGirth = smoothstep(0.006, 0.022, vRadius);
    float rootAfterglow = isRoot * uIgnite * smoothstep(3.4, 6.0, uCenterDist) * rootGate * rootGirth;
    // 根脉被火种点亮（v7.1）：根是贴地的细管，加法混合下必须明显亮过被照亮的洲面才读得出来
    // （按普通枝干的火种照明系数实测，根比洲面还暗，微距里完全看不见）。
    // 亮度随火种距离指数衰减：近处是炽亮的脉，远处沉回暗处；软压缩避免贴着火种的根烧成白条。
    float rootGlow = isRoot * exp(-emberDist * 2.6) * uEmberGlow * emberLam * emberNear * rootGate;
    rootGlow = rootGlow / (1.0 + rootGlow);
    // 所有亮度项统一乘 coreMix：光只能从"正对相机的管芯"透出来，
    // 轮廓边缘自然收暗——这是把带子读成圆棒的物理依据。
    // v6：亮部要"非常亮"才有对比——点亮后的基色、波前、电流与高光整体抬到 HDR 量级，
    // 由 ACES 压出白热管芯 + 琥珀色边缘，再交给 Bloom 晕开。
    // v7：已点亮基色从 1.90 降到 1.10、alpha 从 0.54 降到 0.42。实测点亮后的枝干与光叶
    // 一样亮，"暗骨架 + 亮光叶"的层次在 S5–S7 里塌掉，整棵树读成霓虹线框；
    // 骨架退到光叶的一半亮度以下，光叶才是主角，枝干是"深色导管里流着光"。
    // 近景曝光：贴进冠层时（S4 / S5，机位距主体 5–8）枝干是画面主体，要读得出圆管截面，
    // 所以增益随相机中心距从 1.75 过渡到 1.10——远景里骨架退后，近景里不压成黑线。
    float litGain = mix(1.95, 1.36, smoothstep(5.0, 9.5, uCenterDist));
    vec3 col = (base * (0.06 + litGain * lit * crownDim) * barkMod * wave * (0.35 + 0.65 * twigDamp) * along * closeDim * nearFade
             + pulse * band * twigDamp * 1.7 * rootCarry * mix(0.62, 1.0, crownDim) * nearFade
             + uPulseColor * current * currentGate * (0.04 + 0.40 * lit * crownDim) * closeDim * nearFade
             + uVeinColor * rootAfterglow * 1.0 * along * closeDim * nearFade) * coreMix
             + mix(uVeinColor, pulse, 0.55) * spec * specGate * (0.06 + 0.32 * lit * crownDim + 0.46 * band * rootCarry) * twigDamp * closeDim * nearFade
             // 霜络：管身（coreMix 收暗，仍是圆管）+ 掠射边缘（rim）；uFrost = 0 时整项关闭
             + moonTint * dormant * uFrost * wave * rimGate * (coreMix * 0.50 * frostBody + rim * rimBoost * 0.42 * frostRim)
             // 火种照明：近处暖光渗进根与干（带方向，受光面朝火种）
             + emberTint * emberFall * emberMix * 1.25 * barkMod * emberNear
             + uPulseColor * vec3(1.0, 0.80, 0.50) * rootGlow * 2.2 * coreMix;

    float dist = length(vViewPos);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);

    // ---- 镜像渐隐 ----
    // 倒影向深处渐隐：本体材质 uMirrorY = -1e3，smoothstep 恒为 1，行为不变。
    // 渐隐跨度必须覆盖整棵压缩后的镜像树（水面下 6.75*0.34 ≈ 2.30），否则冠层倒影会被整段裁掉，
    // 只剩根尖一点橙斑——画面里看起来就是"没有倒影"。
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldPos.y);

    // 加法混合是 SrcAlpha × SrcColor + Dst：亮度由 col 与 alpha 的乘积决定。
    // 点亮态 alpha 必须给足（旧版 0.17 的系数让乘积只有 0.02 量级，整棵树淡得发灰）。
    float alpha = uOpacity * ((0.02 + 0.50 * lit * crownDim) * wave * twigDamp * nearFade + band * 0.62 * twigDamp * rootCarry * nearFade + rootAfterglow * 0.34 * nearFade) * mix(0.03, 1.0, rootGate) * closeDim;
    float fogGate = clamp(1.0 - fog, 0.0, 1.0);
    alpha *= fogGate;
    // alpha 也随截面收暗：否则轮廓边缘仍保持 8% 亮度，加法混合下
    // 会在黑底上留下一条清晰硬边，再圆的着色也读回"带子"。
    alpha *= coreMix * depthFade * mirror;
    // 霜络：管身乘 coreMix（保持圆管截面），掠射边缘不乘；近景按 wide 收手
    alpha += dormant * uFrost * wave * rimGate * (coreMix * 0.26 * frostBody + rim * rimBoost * 0.22 * frostRim) * fogGate * depthFade * mirror;
    // 火种照明：暖光渗进根与干（alpha 同样随距离衰减）
    alpha += emberFall * (0.22 + 0.34 * coreMix) * emberNear * fogGate * depthFade * mirror;
    // 根脉辉光：alpha 直接给足（不随火种距离二次衰减），否则 col×alpha 追不上被照亮的洲面
    alpha = max(alpha, min(1.0, rootGlow * 3.5) * coreMix * mirror);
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
    uMirrorWobble: { value: 0 },
    uMirrorTime: { value: 0 },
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

/* ------------------------------------------------------------------ */
/* 实体遮挡体：主干与粗枝的"近黑实体"（v7.3）                          */
/* ------------------------------------------------------------------ */

/**
 * 主干 / 粗枝的**近黑不透明遮挡体**（docs/19 §5 的第一条待办）。
 *
 * 能量丝是加法混合 + 不写深度的发光体：在 S2 火种微距里，主干离镜头只有 1.5–2
 * 个单位，10 边形管壁的每个面片都叠在画面上，背景与远枝从管壁里透出来——
 * 主干读成一张半透明的橙色"布条"。加半兰伯特（v7.1）只解决了受光方向，
 * 没有解决"看得穿"。
 *
 * 这个材质与能量丝**共用同一份几何**（同一份 position/normal/aFlow/aRadius），
 * 但不透明、写深度、在加法层之前渲染，于是：
 *   - 主干正面的半圈管壁挡住后面的背景、远枝与背面的管，主干第一次读成实体；
 *   - 正面的能量丝（加法层，depthWrite=false）仍然叠在它上面，保留"导管里流着光"；
 *   - 只渲染 `aCore = 1` 的实体木（v8.6：主干脊柱 + 半径 ≥ CORE_RADIUS 的粗枝，
 *     主干由几何侧合成一条连续管、粗枝末端收细并圆顶封口）；其余枝、扩展枝、细枝
 *     仍是纯加法能量丝；
 *   - 可见性与能量丝的 `litGate × uIgnite` 同源：波前没到的地方不可见，
 *     S1「只有火种」时这棵树仍然完全不存在；
 *   - 材质是**暗木**（v8.6 / v8.7）：树皮浮雕 treeBark 同时驱动法线扰动（有限差分）
 *     与沟/棱明暗，火种暖光只染近处受光面，月光给冷体积与朝月一侧的冷边光——
 *     不再有距离门限，S2 微距与 S3–S7 中远景里的主干是同一块木头；
 *   - `polygonOffset` 把遮挡体沿深度推后一点点，避免与同一位置的正面能量丝 z-fighting。
 */
export interface TreeOccluderUniforms extends Record<string, THREE.IUniform> {
  uVeinColor: THREE.IUniform<THREE.Color>;
  uRootColor: THREE.IUniform<THREE.Color>;
  uPulseColor: THREE.IUniform<THREE.Color>;
  /** 以下与 FilamentUniforms **共享同一对象引用**（叙事 uniform 只写一处） */
  uEnergy: THREE.IUniform<number>;
  uPulseHead: THREE.IUniform<number>;
  uPulseWidth: THREE.IUniform<number>;
  uIgnite: THREE.IUniform<number>;
  uEmberGlow: THREE.IUniform<number>;
  uEmberPos: THREE.IUniform<THREE.Vector3>;
  uCenterDist: THREE.IUniform<number>;
}

const OCCLUDER_VERTEX = /* glsl */ `
  attribute float aFlow;
  attribute float aHeight;
  attribute float aCore;
  attribute float aRadius;
  attribute vec3 aAxis;
  attribute float aAngle;
  attribute float aArc;

  uniform vec3 uEmberPos;

  varying float vFlow;
  varying float vHeight;
  varying float vCore;
  varying float vRadius;
  varying float vAngle;
  varying float vArc;
  varying vec3 vObjPos;
  varying vec3 vObjNormal;
  varying vec3 vObjAxis;
  varying mat3 vObjToView;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vEmberDir;
  varying float vEmberDist;

  void main() {
    vFlow = aFlow;
    vHeight = aHeight;
    vCore = aCore;
    vRadius = aRadius;
    vAngle = aAngle;
    vArc = aArc;
    vObjPos = position;
    vObjNormal = normal;
    vObjAxis = aAxis;
    vObjToView = normalMatrix;
    vEmberDir = normalMatrix * (uEmberPos - position);
    vEmberDist = length(uEmberPos - position);
    vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const OCCLUDER_FRAGMENT = /* glsl */ `
  ${TREE_WOOD_GLSL}
  uniform vec3 uVeinColor;
  uniform vec3 uRootColor;
  uniform vec3 uPulseColor;
  uniform float uEnergy;
  uniform float uPulseHead;
  uniform float uPulseWidth;
  uniform float uIgnite;
  uniform float uEmberGlow;
  uniform float uCenterDist;

  varying float vFlow;
  varying float vHeight;
  varying float vCore;
  varying float vRadius;
  varying float vAngle;
  varying float vArc;
  varying vec3 vObjPos;
  varying vec3 vObjNormal;
  varying vec3 vObjAxis;
  varying mat3 vObjToView;
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 vEmberDir;
  varying float vEmberDist;

  void main() {
    // 只有实体木（主干脊柱 + 同量级粗枝，aCore = 1）进遮挡体；细枝 / 根仍是加法能量丝
    if (vCore < 0.5) discard;

    float rootGate = smoothstep(-0.48, 0.06, vHeight);
    // 落脚接触暗部（v8.10）：越靠近洲面越暗——树干像从土里长出来，
    // 而不是一截被锯断的管子摆在地上（底缘与暗洲面之间没有明暗过渡时就是"切口"）。
    float footAO = mix(0.36, 1.0, smoothstep(-0.08, 0.36, vHeight));
    // 与能量丝同源的可见性：波前没扫到的地方不可见（S1 整棵树都不存在）
    float litGate = (1.0 - smoothstep(uPulseHead - 0.06, uPulseHead + 0.02, vFlow)) * smoothstep(0.0, 0.04, vFlow);
    float lit = litGate * uIgnite;
    if (lit < 0.02) discard;

    // 树皮浮雕扰动法线（v8.7 / v8.10）：沿管轴定向的棱沟（aAxis）→ 物体空间求梯度 →
    // 转回视角空间；只给粗干（细枝不值当，且薄枝上棱距过密会变噪点）
    vec3 axis = normalize(vObjAxis + vec3(1e-5));
    float thick = smoothstep(0.04, 0.09, vRadius);
    float th = vAngle * 6.28318530718;
    vec3 Nobj = treeBarkNormal(vArc, th, vRadius, axis, normalize(vObjNormal), 0.026 * (0.3 + 0.7 * thick));
    vec3 N = normalize(vObjToView * Nobj);
    vec3 V = normalize(-vViewPos);

    // 火种点光：受光面朝火种（方向在物体空间，随模型一起转）；衰减要快，
    // 暖光只染红靠近火种的根颈一段，往上沉回暗木——否则整根主干是一块均匀的棕色纸板
    vec3 L = normalize(vEmberDir);
    float ndl = clamp(dot(N, L), 0.0, 1.0);
    float emberFall = exp(-vEmberDist * 2.3) * uEmberGlow;

    // 月光环境：冷色，从左上前方来；只给近黑的管身一点体积，不抢火种
    float moon = clamp(dot(N, normalize(vec3(-0.45, 0.72, 0.52))) * 0.5 + 0.5, 0.0, 1.0);
    // 与能量丝同一道偏右上的高光脊：实体才读得出圆管截面
    vec3 H = normalize(normalize(vec3(0.5, 0.62, 0.6)) + V);
    float spec = pow(clamp(dot(N, H), 0.0, 1.0), 22.0);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 3.0);

    // 木纹（v8.7 / v8.10）：与能量丝共用轴向树皮函数，再叠一层更细的浮雕 treeBark
    // —— 暗沟 / 凸棱沿管轴走向，沟底压暗，近景里读成有沟有棱的树皮
    float wood = treeWood(vArc, th);
    float relief = treeBark(vArc, th);
    float grain = mix(wood, relief, 0.55);
    float bark = mix(1.0, 0.36 + 1.22 * smoothstep(0.26, 0.78, grain), thick);
    float crevice = mix(1.0, 0.46 + 0.54 * smoothstep(0.14, 0.60, relief), thick);
    float barkShade = bark * crevice;
    // 沟底苔色（v8.10）：深沟里偏冷绿灰，凸棱保持木色——给暗木一点色相层次
    vec3 mossTint = mix(vec3(0.72, 0.86, 0.76), vec3(1.0), smoothstep(0.10, 0.62, relief));
    mossTint = mix(vec3(1.0), mossTint, thick);
    // 冷边光只给朝月的一侧（纯菲涅尔会把整条背光面刷成一块亮蓝布）
    float rimDir = clamp(dot(N, normalize(vec3(-0.55, 0.35, 0.35))), 0.0, 1.0);
    float coolRim = pow(1.0 - ndv, 3.0) * rimDir;

    vec3 body = mix(uRootColor, uVeinColor, rootGate);
    vec3 emberTint = uPulseColor * vec3(1.0, 0.68, 0.38);
    vec3 moonTint = mix(uVeinColor, vec3(0.40, 0.60, 0.84), 0.30);

    // 暗木实体：月光勾出体积 + 火种暖光（近处 / 受光面，木纹凸处更亮）+ 冷边光 + 细高光
    vec3 col = body * (0.022 + 0.070 * moon * (0.35 + 0.65 * lit)) * barkShade * mossTint * footAO
             + emberTint * emberFall * (0.015 + 0.38 * ndl) * (0.40 + 0.80 * barkShade)
             + moonTint * coolRim * (0.05 + 0.12 * lit) * barkShade * mossTint * footAO
             + mix(uVeinColor, uPulseColor, 0.45) * spec * (0.015 + 0.08 * lit) * (0.4 + 0.7 * thick * grain) * footAO;

    gl_FragColor = vec4(col * uEnergy, 1.0);
  }
`;

export function createTreeOccluderMaterial(params: {
  veinColor: number;
  rootColor: number;
  pulseColor: number;
  /** 能量丝 uniform：共享叙事量（能量 / 波前 / 点亮 / 火种）与中心距 */
  filament: FilamentUniforms;
}): { material: THREE.ShaderMaterial; uniforms: TreeOccluderUniforms } {
  const f = params.filament;
  const uniforms: TreeOccluderUniforms = {
    uVeinColor: { value: new THREE.Color(params.veinColor) },
    uRootColor: { value: new THREE.Color(params.rootColor) },
    uPulseColor: { value: new THREE.Color(params.pulseColor) },
    uEnergy: f.uEnergy,
    uPulseHead: f.uPulseHead,
    uPulseWidth: f.uPulseWidth,
    uIgnite: f.uIgnite,
    uEmberGlow: f.uEmberGlow,
    uEmberPos: f.uEmberPos,
    uCenterDist: f.uCenterDist,
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: OCCLUDER_VERTEX,
    fragmentShader: OCCLUDER_FRAGMENT,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
    // 与正面能量丝共用同一份几何：把遮挡体沿深度推后一点，避免 z-fighting
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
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
  /** 倒影水纹扰动幅度（本体为 0；由 waterMirror 图层在克隆材质上覆盖） */
  uMirrorWobble: THREE.IUniform<number>;
  /** 倒影水纹扰动的时间（由 waterMirror 图层写入） */
  uMirrorTime: THREE.IUniform<number>;
}

const SEED_VERTEX = /* glsl */ `
  attribute float aPhase;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uPixelRatio;
  uniform float uMirrorY;
  ${MIRROR_WOBBLE_GLSL}

  varying float vAlpha;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.xz += mirrorWobble(world.xyz);
    vWorldY = world.y;
    vec4 mv = viewMatrix * world;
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
    uMirrorWobble: { value: 0 },
    uMirrorTime: { value: 0 },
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
  /** 倒影水纹扰动幅度（本体为 0；由 waterMirror 图层在克隆材质上覆盖） */
  uMirrorWobble: THREE.IUniform<number>;
  /** 倒影水纹扰动的时间（由 waterMirror 图层写入） */
  uMirrorTime: THREE.IUniform<number>;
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
  uniform float uMirrorY;
  ${MIRROR_WOBBLE_GLSL}

  varying float vAlpha;
  varying float vBright;
  varying float vMix;
  varying float vFlow;
  varying float vTier;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.xz += mirrorWobble(world.xyz);
    vWorldY = world.y;
    vec4 mv = viewMatrix * world;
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
    // 近景点径封顶：点径公式在近处会放大到 20px 以上，S4 / S5 里满屏白色软斑读成雪。
    gl_PointSize = min(size * uPixelRatio * 2.4 / max(0.55, -mv.z * 0.13), 7.5 * uPixelRatio);

    vAlpha = gate * twinkle * depthFade;
    // 越高越亮：光从上方来，冠顶受光、冠底压暗——这一层明度差
    // 是"体积感"最省力的来源，比增加点数有效得多。
    // v7：高度偏置从 0.6+0.6·flow 收到 0.82+0.18·flow——冠顶已经因为细枝最密而最亮，
    // 再叠两倍亮度差就是顶部白球、下部裸枝。
    vBright = (0.65 + 0.35 * twinkle) * (0.82 + 0.18 * aFlow);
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
  uniform float uMirrorY;
  ${MIRROR_WOBBLE_GLSL}

  varying float vAlpha;
  varying float vBright;
  varying float vWorldY;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.xz += mirrorWobble(world.xyz);
    vWorldY = world.y;
    vec4 mv = viewMatrix * world;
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
    uMirrorWobble: { value: 0 },
    uMirrorTime: { value: 0 },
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
    uMirrorWobble: { value: 0 },
    uMirrorTime: { value: 0 },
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
