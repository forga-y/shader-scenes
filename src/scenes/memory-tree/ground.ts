import * as THREE from 'three';

/**
 * 记忆之树的落脚点：一座从水面升起的低矮小洲。
 *
 * 为什么需要它（v5 的结论）：
 * - 没有地面时，根系只能悬在水面之上，从任何角度看都是一把"章鱼腿"；
 * - 火种悬在半空，没有任何东西被它照亮，光源显得突兀；
 * - 有了洲：根贴着坡面走、末段埋进土里（洲体是不透明体，埋入部分自然被遮住），
 *   火种落在地面上，暖光有东西可照——树"长在地上"而不是"浮在水上"。
 *
 * 洲是**剪影体**，不是 PBR 地形：通体近黑，只留四层光——
 * 月光掠射的冷岸线、水线上一圈湿边反光、火种在坡面上铺开的一片暖光，
 * 以及树亮起后冠层落在台面上的一片柔光（v7；在此之前树亮着而地面全黑，岛读成黑洞）。
 *
 * v5 后续修正（最终形态）：
 * - 第一版是一个高 0.6、半径 1.9 的圆丘：S2 火种微距机位只有离水 0.4，
 *   相机落在丘顶之下，整个画面下半部被一片无光的坡面占满，读成"山包挡路"；
 * - 第二版压低成圆缓土坡（顶面 −0.16，水线 −0.5），低机位仍读成"沙丘"；
 * - 现在改为**平顶岩台**：顶面 −0.10、水线 −0.38、半径 2.0，`u < 0.55` 是几乎
 *   水平的台面，之后才向水面跌落（`drop = smoothstep(0.55, 1.0, u)`，再取 1.5 次幂）。
 *   侧视里它是一条低矮的暗色岩板，树像长在湖心礁上，而不是长在沙丘顶。
 * - 根颈土包收到 0.115（`exp(-r²·1.6)`），只把主干基部（y=0）包住，不再堆出第二个丘。
 * - 暖光用紧支撑的径向衰减 `pow(1 − d/1.4, 2.4)`（1.4 单位外归零），软兰伯特
 *   `0.7·N·L + 0.3`；颗粒只做 ±22% 的细高频明暗，噪声法线幅度 0.04——只给暖光
 *   一点土石质感，不再把台面打成迷彩 / 豹纹。
 */

export interface IslandSpec {
  /** 洲顶高度（主干基部略微入土，由根颈土包衔接） */
  topY: number;
  /** 水面高度：洲体在此被水截断，水线即洲岸 */
  waterY: number;
  /** 洲岸半径（世界单位，轮廓带起伏） */
  radius: number;
}

export const MEMORY_TREE_ISLAND: IslandSpec = {
  topY: -0.1,
  waterY: -0.38,
  radius: 2.0,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 洲岸轮廓：三个不同频率的起伏叠在一起，保证没有对称轴、也没有"三叶草"感。
 * 注意：`effects/atmosphere/waterSurface.ts` 的环岸光晕用同一组系数算岸线半径，
 * 改这里要同步改那边（`SHORE_WOBBLE`）。
 */
function shoreline(a: number, radius: number): number {
  return (
    radius *
    (1 + 0.13 * Math.sin(a * 3 + 0.7) + 0.08 * Math.sin(a * 5 + 2.1) + 0.05 * Math.sin(a * 9 + 4.0))
  );
}

/**
 * 洲面高度函数。`u = r / 岸线半径`：
 * u < 1 在水面之上（中心平缓、近岸变陡），u = 1 是水线，u > 1 继续向水下延伸。
 * 根系生成与洲体网格共用这一个函数——根才能真正"贴着地面"。
 */
export function islandHeight(x: number, z: number, spec: IslandSpec = MEMORY_TREE_ISLAND): number {
  const r = Math.hypot(x, z);
  const u = r / shoreline(Math.atan2(z, x), spec.radius);
  const rise = spec.topY - spec.waterY;
  if (u >= 1) {
    return spec.waterY - (u - 1) * 1.2 * rise - 0.02;
  }
  // 平顶岩台 + 岸缘跌落：u < 0.55 是几乎水平的台面，之后才向水面落下。
  // 从中心就开始下降的圆丘（pow(u, 1.45)）在低机位下读成"沙丘 / 山包"；
  // 平顶台地在侧视里是一条低矮的暗色岩板，树才像长在湖心礁上。
  const drop = smoothstep(0.55, 1.0, u);
  // 根颈土包：把主干基部（y=0）稳稳包住，向外很快衰减
  const collar = 0.115 * Math.exp(-r * r * 1.6);
  // 土石起伏：幅度很小（根仍然贴着地面），只让轮廓不是一条光滑曲线
  const rough =
    (0.02 * Math.sin(x * 3.7 + 1.3) * Math.sin(z * 4.1 + 0.7) +
      0.01 * Math.sin(x * 7.3 + z * 2.1 + 0.5) * Math.sin(z * 6.7 - x * 1.3)) *
    (1 - 0.6 * u);
  return spec.topY - rise * Math.pow(drop, 1.5) + collar + rough;
}

export interface IslandUniforms extends Record<string, THREE.IUniform> {
  uBase: THREE.IUniform<THREE.Color>;
  uRim: THREE.IUniform<THREE.Color>;
  uEmberColor: THREE.IUniform<THREE.Color>;
  uEmberPos: THREE.IUniform<THREE.Vector3>;
  uEmberGlow: THREE.IUniform<number>;
  /** 冠层落在台面上的光（v7）：树亮起后地面必须接住，否则岛读成黑洞 */
  uCanopyColor: THREE.IUniform<THREE.Color>;
  uCanopyGlow: THREE.IUniform<number>;
  uWaterY: THREE.IUniform<number>;
}

const ISLAND_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const ISLAND_FRAGMENT = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uRim;
  uniform vec3 uEmberColor;
  uniform vec3 uEmberPos;
  uniform float uEmberGlow;
  uniform vec3 uCanopyColor;
  uniform float uCanopyGlow;
  uniform float uWaterY;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;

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

  // 细粒土石：多尺度噪声。v6.1 加入 92 倍频微颗粒——
  // 旧版只有 6.3/15.7/38 三层平滑值噪声，微距下读成"糊成一片的云纹"，
  // 近看能分辨土粒与碎石，远看仍是均匀的暗色岩台。
  float grain(vec2 p) {
    return valueNoise(p * 6.3) * 0.36 +
      valueNoise(p * 15.7 + 3.1) * 0.28 +
      valueNoise(p * 38.0 + 7.7) * 0.22 +
      valueNoise(p * 92.0 + 1.9) * 0.14;
  }

  // 小石子：每个格子至多一粒、半径随机，只在部分格子出现（不是满铺）。
  // 微距下火种暖光落在石子上，地面才不是一片均匀的棕色。
  float pebbles(vec2 p) {
    vec2 g = p * 9.5;
    vec2 i = floor(g);
    vec2 f = fract(g);
    float acc = 0.0;
    for (int oy = -1; oy <= 1; oy++) {
      for (int ox = -1; ox <= 1; ox++) {
        vec2 cell = i + vec2(float(ox), float(oy));
        float rnd = hash12(cell + 17.3);
        if (rnd < 0.58) continue;
        vec2 c = vec2(hash12(cell + 3.7), hash12(cell + 9.1)) * 0.62 + 0.19;
        float rad = 0.10 + 0.13 * hash12(cell + 5.3);
        float d = length(f - vec2(float(ox), float(oy)) - c);
        acc = max(acc, smoothstep(rad, rad * 0.5, d));
      }
    }
    return acc;
  }

  // 干裂纹：两层低频噪声的等值线，压出细细的裂缝（越靠近岸线湿土越不明显）
  float cracks(vec2 p) {
    float n = valueNoise(p * 2.3 + 11.0) * 0.65 + valueNoise(p * 5.1 + 4.0) * 0.35;
    return 1.0 - smoothstep(0.0, 0.045, abs(n - 0.5));
  }

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec2 p = vWorldPos.xz;

    // 极轻的噪声法线：只让暖光的落点有颗粒起伏，不改变明暗的大形。
    // v6.1：e 不能太小、也不能带 92 倍频微颗粒——否则梯度被放大成
    // 一圈圈"沙纹 / 指纹"，暖光池会变成磨砂金属。只用中频两层、温和幅度。
    float e = 0.04;
    float h0 = grain(p);
    float b0 = valueNoise(p * 15.7 + 3.1) * 0.6 + valueNoise(p * 38.0 + 7.7) * 0.4;
    vec2 px = p + vec2(e, 0.0);
    vec2 pz = p + vec2(0.0, e);
    float bx = valueNoise(px * 15.7 + 3.1) * 0.6 + valueNoise(px * 38.0 + 7.7) * 0.4;
    float bz = valueNoise(pz * 15.7 + 3.1) * 0.6 + valueNoise(pz * 38.0 + 7.7) * 0.4;
    vec3 bump = vec3((b0 - bx) / e, 0.0, (b0 - bz) / e);
    vec3 Nb = normalize(N + bump * 0.012);
    float peb = pebbles(p);
    float crk = cracks(p);

    float ndv = clamp(dot(N, V), 0.0, 1.0);

    // 火种暖光：一盏落在岸上的灯，只在火种周围一小圈铺开（紧支撑，1.5 单位外归零）。
    // 指数衰减的尾巴会顺着台地一路亮到岸边，整块洲读成"被照亮的沙丘"；
    // 软兰伯特（0.7·N·L + 0.3）让平缓台面也能接住光，明暗交界不是硬边。
    // 颗粒只做 ±16% 的明暗起伏——低频噪声法线会把洲面打成迷彩。
    vec3 L = uEmberPos - vWorldPos;
    float d = length(L);
    L /= max(d, 1e-4);
    float lam = clamp(dot(Nb, L) * 0.7 + 0.3, 0.0, 1.0);
    float lit = lam * pow(max(0.0, 1.0 - d / 1.4), 2.4) * uEmberGlow;
    float grainMod = 0.86 + 0.26 * h0;

    // 月光岸线：月光来自右后上方（lightShafts 在 [7, 5, −13]），
    // 只照亮朝月亮那一侧（+x / −z）的坡面，背侧只留极淡一圈轮廓
    float moonSide = smoothstep(0.05, 0.85, N.x * 0.50 - N.z * 0.86);
    float moon = pow(1.0 - ndv, 3.2) * (0.30 + 0.70 * moonSide);

    // 水线湿边：岸脚被水面反光打亮的一圈细边（冷色月光，近火种处转暖）
    float shoreLine = exp(-pow((vWorldPos.y - uWaterY) / 0.035, 2.0));
    float emberNear = clamp(exp(-d * 1.1) * uEmberGlow, 0.0, 1.0);

    // 冠层光（v7）：树亮起后从上方落在台面上的一片柔光。
    // 在此之前洲面只有月光岸线、水线湿边与火种暖光池三层光——树亮着、地面全黑，
    // 英雄帧里岛读成"黑洞"。光既然是树发出的，地面就必须接住它。
    // 顶面受光（canopyLam），中心最亮、到岸线前衰减到 0；火种熄灭后由它承担台面的明暗。
    float canopyFall = pow(max(0.0, 1.0 - length(p) / 2.7), 1.5);
    float canopyLam = clamp(N.y * 0.8 + 0.2, 0.0, 1.0);
    float canopy = canopyFall * canopyLam * uCanopyGlow;
    float canopyNear = clamp(canopyFall * uCanopyGlow * 4.0, 0.0, 1.0);
    vec3 shoreTint = mix(mix(uRim, uCanopyColor, canopyNear), uEmberColor, emberNear);

    vec3 col = uBase * (0.5 + 0.5 * h0);
    // 干裂纹：细缝压暗（近水线湿土处减弱，湿土裂缝不明显）
    col *= 1.0 - 0.16 * crk * (1.0 - 0.5 * smoothstep(uWaterY + 0.10, uWaterY + 0.005, vWorldPos.y));
    // 极淡的冷色天光：俯视机位下洲面不至于是一块纯黑的洞，能看出土石的起伏
    col += uRim * (0.026 + 0.050 * h0) * (0.45 + 0.55 * moonSide);
    col += uRim * moon * 0.14;
    // v6：火种是开场唯一的亮源，洲面暖光池要读得清（但仍限制在 1.4 单位内）；
    // v6.1：小石子受光略亮、边缘有细粒起伏，微距下地面不再是一块糊开的色斑
    col += uEmberColor * lit * 1.05 * grainMod * (1.0 + 0.32 * peb);
    // 冠层光与火种光同一套颗粒响应（石子略亮），台面才读成同一块岩面
    col += uCanopyColor * canopy * grainMod * (1.0 + 0.32 * peb);

    // 近水线压暗：湿土比干土暗，岸线才收得干净
    float wet = smoothstep(uWaterY + 0.10, uWaterY + 0.005, vWorldPos.y);
    col *= mix(1.0, 0.45, wet);
    // 湿边反光压在压暗之后，岸脚才有一圈可读的水线
    col += shoreTint * shoreLine * (0.05 + 0.27 * max(moonSide, emberNear));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface IslandResult {
  mesh: THREE.Mesh;
  uniforms: IslandUniforms;
}

/**
 * 洲体网格：极坐标栅格，按 `islandHeight` 取高度。
 * 径向到 1.04 倍岸线半径就停（水下只留极短的一圈）：
 * 水面是加法混合、不遮挡下方几何——水下裙边留长了会整片透出来，
 * 读成"洲下面还有一个洲"。
 */
export function createIsland(spec: IslandSpec = MEMORY_TREE_ISLAND): IslandResult {
  const rings = 30;
  const sectors = 96;
  const positions: number[] = [];
  const indices: number[] = [];

  // 中心点
  positions.push(0, islandHeight(0, 0, spec), 0);
  for (let i = 1; i <= rings + 1; i += 1) {
    // 最后一圈略微入水（u = 1.04），与水面交接处不留缝
    const u = i <= rings ? i / rings : 1.04;
    for (let j = 0; j < sectors; j += 1) {
      const a = (j / sectors) * Math.PI * 2;
      const r = shoreline(a, spec.radius) * u;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      positions.push(x, islandHeight(x, z, spec), z);
    }
  }

  // 中心扇形
  for (let j = 0; j < sectors; j += 1) {
    const j1 = (j + 1) % sectors;
    indices.push(0, 1 + j1, 1 + j);
  }
  // 环带
  for (let i = 1; i <= rings; i += 1) {
    const row0 = 1 + (i - 1) * sectors;
    const row1 = row0 + sectors;
    for (let j = 0; j < sectors; j += 1) {
      const j1 = (j + 1) % sectors;
      indices.push(row0 + j, row0 + j1, row1 + j);
      indices.push(row0 + j1, row1 + j1, row1 + j);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const uniforms: IslandUniforms = {
    uBase: { value: new THREE.Color(0x070d11) },
    uRim: { value: new THREE.Color(0x8fd0e6) },
    uEmberColor: { value: new THREE.Color(0xffb23a) },
    uEmberPos: { value: new THREE.Vector3(0, 0.1, 0) },
    uEmberGlow: { value: 0 },
    uCanopyColor: { value: new THREE.Color(0xffb23a) },
    uCanopyGlow: { value: 0 },
    uWaterY: { value: spec.waterY },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ISLAND_VERTEX,
    fragmentShader: ISLAND_FRAGMENT,
    // 不透明 + 写深度：埋进土里的根、水面在洲体下方的部分都被它自然遮住
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'memory-tree-island';
  mesh.renderOrder = -3;

  return { mesh, uniforms };
}
