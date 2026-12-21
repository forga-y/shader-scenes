import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';

/**
 * 星屑琉璃瓶 Subject（物理主体）：有壁厚的琉璃瓶 + 瓶内光海。
 *
 * 这只瓶子是「光出发与回来的地方」，所以它必须是一个**有内容的容器**：
 * - 瓶身：外 / 内两圈轮廓车削成前后两层，用真实光向的镜面高光、菲涅尔边、
 *   瓶肩竖向冷高光、口沿厚度环来读成玻璃，而不是一圈发白的描边；
 * - 光海：沿内腔的闭合液体壳，按高度和视线厚度给出体积感，3D 涡纹与
 *   内嵌暖光核取代"一块发光贴片"，液面做成带弯月面的软边圆盘；
 * - 悬浮星屑：约 180 颗，分布在液面以下，缓慢游动（整数倍频，循环无缝）。
 *
 * 坐标约定：object 原点在瓶底中心，瓶轴沿 +Y，瓶口在 `STAR_BOTTLE_MOUTH_Y`。
 * `level`（内腔高度比例）是本主体最重要的读数：瓶里还剩多少光。
 * 主体不认识任何时间轴或场景；它只接收 `progress / level / pressure / echo`。
 */

export const STAR_BOTTLE_HEIGHT = 1.62;
export const STAR_BOTTLE_MOUTH_Y = 1.62;
export const STAR_BOTTLE_MOUTH_RADIUS = 0.13;
export const STAR_BOTTLE_INNER_BOTTOM = 0.1;
export const STAR_BOTTLE_INNER_TOP = 1.62;

/** 外轮廓：自瓶底中心向上到口沿外侧 */
const OUTER_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.3, 0.0],
  [0.315, 0.03],
  [0.3, 0.08],
  [0.41, 0.3],
  [0.54, 0.62],
  [0.56, 0.86],
  [0.5, 1.1],
  [0.34, 1.3],
  [0.2, 1.42],
  [0.165, 1.54],
  [0.165, 1.6],
  [0.175, 1.62],
];

/** 内轮廓：自口沿内侧向下到内腔底（与外轮廓之间是壁厚） */
const INNER_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.14, 1.62],
  [0.13, 1.6],
  [0.13, 1.54],
  [0.165, 1.42],
  [0.305, 1.3],
  [0.465, 1.1],
  [0.525, 0.86],
  [0.505, 0.62],
  [0.375, 0.3],
  [0.265, 0.1],
  [0.0, 0.1],
];

/**
 * 把稀疏控制点插值成连续轮廓。直接拿控制点车削会在肩 / 腹 / 颈留下直线折面，
 * 近景里读成"有棱角的瓶子"；这里用 Catmull-Rom 平滑后再交给 LatheGeometry。
 */
function sampleProfile(
  points: ReadonlyArray<readonly [number, number]>,
  samples: number,
): THREE.Vector2[] {
  const curve = new THREE.SplineCurve(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
  );
  return curve.getPoints(samples).map(
    (p) => new THREE.Vector2(Math.max(0, p.x), Math.max(0, p.y)),
  );
}

const OUTER_SAMPLED = sampleProfile(OUTER_PROFILE, 96);
const INNER_SAMPLED = sampleProfile(INNER_PROFILE, 96);

/** 内腔在高度 y 处的半径（插值平滑后的内轮廓，与车削几何完全一致） */
export function starBottleInnerRadiusAt(y: number): number {
  const profile = INNER_SAMPLED;
  if (y >= profile[0].y) return profile[0].x;
  for (let i = 0; i < profile.length - 1; i += 1) {
    const p0 = profile[i];
    const p1 = profile[i + 1];
    if (y <= p0.y && y >= p1.y) {
      const u = (p0.y - y) / Math.max(1e-6, p0.y - p1.y);
      return p0.x + (p1.x - p0.x) * u;
    }
  }
  return profile[profile.length - 1].x;
}

export interface StarBottlePalette {
  glass: string;
  rim: string;
  seaDeep: string;
  seaSurface: string;
  core: string;
  mote: string;
}

export const DEFAULT_STAR_BOTTLE_PALETTE: StarBottlePalette = {
  glass: '#9fd6e8',
  rim: '#e8fbff',
  seaDeep: '#1c5fb8',
  seaSurface: '#7cc8ff',
  core: '#ffe9b8',
  mote: '#d8f2ff',
};

/** 与场景共享的三点光快照；高光 / 边缘光方向不能写死，否则相机转动后失效。 */
export interface StarBottleLighting {
  keyDirection: THREE.Vector3;
  rimDirection: THREE.Vector3;
  keyColor: THREE.Color;
  rimColor: THREE.Color;
}

export interface StarBottleSubjectOptions {
  palette?: Partial<StarBottlePalette>;
  seed?: number;
  /** 悬浮星屑数量 */
  moteCount?: number;
  /** 场景共享光向快照；缺省时使用冷夜色默认光 */
  lighting?: StarBottleLighting;
}

export interface StarBottleState {
  /** 归一化进度 0..1（涡纹 / 星屑游动按整数倍频解析求值，循环无缝） */
  progress: number;
  /** 液面高度：内腔高度比例 0..1 */
  level: number;
  /** 光核与液体的亮度 0..1 */
  pressure: number;
  /** 回响：瓶内超亮的一次外扩 0..1 */
  echo: number;
  /** 视口高度（像素），用于星屑点尺寸 */
  viewportHeight: number;
}

export interface StarBottleSubject {
  object: THREE.Group;
  mouthY: number;
  mouthRadius: number;
  height: number;
  update(state: StarBottleState): void;
  applyPalette(palette: Partial<StarBottlePalette>): void;
  dispose(): void;
}

const GLASS_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDirW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * 玻璃前 / 后壁共用。后壁只压暗背景并给一点内侧冷光；前壁负责镜面高光、
 * 菲涅尔边、竖向冷高光与口沿。用 NormalBlending，玻璃才有"遮住一部分背景"的重量。
 */
const GLASS_FRAGMENT = /* glsl */ `
  uniform vec3 uGlass;
  uniform vec3 uRim;
  uniform vec3 uSea;
  uniform vec3 uKeyColor;
  uniform vec3 uRimColor;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;
  uniform float uLevelY;
  uniform float uPressure;
  uniform float uEcho;
  uniform float uProgress;
  uniform float uBack;

  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;

  const float WM_PI = 3.14159265;

  // water-simulation/display.js rollOff：亮部软滚降，不硬截断
  vec3 wmRollOff(vec3 c) {
    vec3 over = max(c - 0.85, 0.0);
    return min(c, 0.85) + over / (over / 0.15 + 1.0);
  }

  // bubble-portals/bubble/filmColor.js thinFilm：
  // 膜厚向顶端减薄，双正弦涡旋携带色带；折射角用 n=1.33 修正。
  vec3 wmThinFilm(vec3 n, float facing, float age) {
    float swirl = sin(dot(n, vec3(2.1, 3.3, -1.7)) * 2.4 + age * 0.6) * 0.6
                + sin(dot(n, vec3(-3.1, 1.2, 2.6)) * 3.1 - age * 0.8) * 0.4;
    float thickness = n.y * -0.17 + 0.43 + swirl * 0.07;
    float cosine = sqrt(max(0.0, 1.0 - (1.0 - facing * facing) / 1.769));
    float path = thickness * cosine * 2.66;
    vec3 wave = sin(vec3(path) / vec3(0.65, 0.53, 0.45) * WM_PI);
    return wave * wave;
  }

  void main() {
    vec3 n = normalize(vNormalW);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vViewDirW);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.2);

    vec3 hk = normalize(uKeyDir + v);
    float specK = pow(max(dot(n, hk), 0.0), 64.0);
    vec3 hr = normalize(uRimDir + v);
    float specR = pow(max(dot(n, hr), 0.0), 48.0);

    // 瓶腹竖向冷高光：贴着法线走，但展宽压暗，避免近景里读成一颗白色药丸
    float streak = exp(-pow((n.x - 0.52) / 0.19, 2.0))
      * smoothstep(0.14, 0.42, vLocal.y) * (1.0 - smoothstep(0.95, 1.34, vLocal.y));
    float lip = smoothstep(1.548, 1.612, vLocal.y);

    // 液面以下的瓶壁被光海照亮：软过渡，不画一条硬水平线
    float below = 1.0 - smoothstep(uLevelY - 0.07, uLevelY + 0.02, vLocal.y);

    vec3 col = uGlass * 0.018;
    col += uKeyColor * specK * (0.62 - 0.32 * uBack);
    col += uRimColor * specR * (0.34 - 0.17 * uBack);
    col += uRim * fres * mix(0.30, 0.13, uBack);
    col += uRim * streak * 0.06 * (1.0 - uBack);
    col += uSea * below * (0.04 + 0.16 * uPressure) * (0.3 + 0.7 * fres);
    col += uRim * lip * (0.05 + 0.12 * uPressure + 0.25 * uEcho);

    // 只在前壁掠射边保留一层极淡的皂膜色；后壁不叠，避免把瓶身染成彩虹
    // 10π：*0.6 走 3 圈、*0.8 走 4 圈，p=0/p=1 逐项相等
    vec3 film = wmThinFilm(n, ndv, uProgress * 31.4159265);
    col += uRimColor * film * fres * (1.0 - uBack) * 0.1;
    col = wmRollOff(col);

    float a = clamp(
      0.025 + fres * mix(0.28, 0.16, uBack)
      + specK * 0.38 * (1.0 - uBack) + specR * 0.2 * (1.0 - uBack)
      + streak * 0.07 * (1.0 - uBack) + lip * 0.12 + below * 0.04,
      0.0, 0.9
    );
    gl_FragColor = vec4(col, a);
  }
`;

/** 液体：闭合内腔壳 + 视线厚度 + 3D 涡纹 + 内嵌光核，边缘在液面处软收。 */
const SEA_FRAGMENT = /* glsl */ `
  uniform vec3 uSeaDeep;
  uniform vec3 uSeaSurface;
  uniform vec3 uCore;
  uniform vec3 uKeyColor;
  uniform float uLevelY;
  uniform float uInnerBottom;
  uniform float uPressure;
  uniform float uEcho;
  uniform float uProgress;
  uniform vec3 uCorePos;

  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;

  void main() {
    if (vLocal.y > uLevelY + 0.012) discard;
    float h = clamp((vLocal.y - uInnerBottom) / max(1e-4, uLevelY - uInnerBottom), 0.0, 1.0);
    vec3 n = normalize(vNormalW);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vViewDirW);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);

    // 视线穿过液体的厚度代理：正对瓶身最厚（最亮），掠射边缘较薄
    float body = 0.42 + 0.58 * ndv;
    // 深蓝要真的深：压暗底色并抬高高度对比，避免近景里变成一杯淡牛奶
    vec3 col = mix(uSeaDeep * 0.45, uSeaSurface * 0.85, pow(h, 1.8));

    // 微弱体积涡纹：整数倍频，循环无缝；瓶底不画涡纹，否则像一朵花
    float swirl = sin(vLocal.x * 10.0 + vLocal.z * 8.0 + uProgress * 12.5663706)
      * sin(vLocal.y * 12.0 - uProgress * 6.2831853)
      * smoothstep(0.12, 0.42, vLocal.y);
    col *= 0.90 + 0.10 * swirl;

    // 暖光核真正长在液体里，而不是一张贴在瓶底的亮片
    vec3 d = vLocal - uCorePos;
    float core = exp(-dot(d, d) * 4.5);
    col += uCore * core * (0.25 + 0.6 * uPressure) * (0.8 + 0.4 * uEcho);
    col += uKeyColor * pow(1.0 - ndv, 3.0) * 0.03;
    col *= (0.12 + 0.45 * uPressure + 0.25 * uEcho) * body;

    float fade = 1.0 - smoothstep(uLevelY - 0.14, uLevelY + 0.012, vLocal.y);
    // 底盖那圈放射纹在近景里像一朵花，让液体在瓶底 0.08 高度内淡出即可
    float a = clamp((0.25 + 0.25 * ndv) * fade, 0.0, 0.6)
      * smoothstep(0.10, 0.18, vLocal.y);
    gl_FragColor = vec4(col, a);
  }
`;

const SURFACE_VERTEX = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    float r = length(position.xy);
    vec3 p = position;
    // 中心略凹的弯月面：旋转到水平后 z 的负偏移就是 y 的下沉
    p.z -= 0.025 * (1.0 - r * r);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const SURFACE_FRAGMENT = /* glsl */ `
  uniform vec3 uSeaSurface;
  uniform vec3 uRimColor;
  uniform float uPressure;
  uniform float uEcho;
  uniform float uProgress;

  varying vec2 vP;

  void main() {
    float r = length(vP);
    if (r > 1.0) discard;
    float ang = atan(vP.y, vP.x);
    // 缓慢涡纹：整数倍频，循环无缝
    float swirl = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 - uProgress * 25.1327412);
    float ripple = 0.5 + 0.5 * sin(r * 18.0 - uProgress * 12.5663706 + ang * 2.0);
    // 柔和的弯月面亮带，不做硬边靶环
    float meniscus = smoothstep(0.74, 0.94, r) * (1.0 - smoothstep(0.96, 1.0, r));

    vec3 col = uSeaSurface * (0.10 + 0.14 * swirl + 0.04 * ripple);
    col += uRimColor * meniscus * (0.05 + 0.10 * uPressure + 0.12 * uEcho);
    col *= 0.35 + 0.75 * uPressure;
    float a = (0.12 + 0.08 * meniscus) * (1.0 - smoothstep(0.90, 1.0, r));
    gl_FragColor = vec4(col, a);
  }
`;

const LIP_FRAGMENT = /* glsl */ `
  uniform vec3 uRim;
  uniform vec3 uKeyColor;
  uniform float uPressure;
  uniform float uEcho;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(vViewDirW);
    float f = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.5);
    vec3 col = uRim * (0.08 + 0.22 * f + 0.12 * uPressure + 0.20 * uEcho)
      + uKeyColor * 0.06;
    gl_FragColor = vec4(col, 0.42);
  }
`;

const MOTE_VERTEX = /* glsl */ `
  attribute vec4 aSeed;   // phase, cyclesX, cyclesY, size
  uniform float uProgress;
  uniform float uLevelY;
  uniform float uPressure;
  uniform float uEcho;
  uniform float uPixelScale;

  varying float vAlpha;

  void main() {
    vec3 p = position;
    float ph = aSeed.x * 6.2831853;
    p.x += sin(uProgress * 6.2831853 * aSeed.y + ph) * 0.035;
    p.z += cos(uProgress * 6.2831853 * aSeed.y + ph * 1.3) * 0.035;
    p.y += sin(uProgress * 6.2831853 * aSeed.z + ph * 0.7) * 0.03;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    // 液面以上的星屑不存在：液面涨落直接决定看得见几颗
    float vis = 1.0 - smoothstep(uLevelY - 0.05, uLevelY - 0.005, p.y);
    float twinkle = 0.7 + 0.3 * sin(uProgress * 6.2831853 * 9.0 + ph * 3.0);
    float dist = max(0.6, -mv.z);
    gl_PointSize = clamp(aSeed.w * uPixelScale * (5.0 / dist), 1.0, 5.0);
    vAlpha = vis * (0.10 + 0.45 * uPressure + 0.25 * uEcho) * twinkle;
  }
`;

const MOTE_FRAGMENT = /* glsl */ `
  uniform vec3 uMote;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float shape = exp(-d * d * 5.0);
    gl_FragColor = vec4(uMote, clamp(shape * vAlpha, 0.0, 1.0));
  }
`;

export function createStarBottleSubject(
  options: StarBottleSubjectOptions = {},
): StarBottleSubject {
  const palette: StarBottlePalette = { ...DEFAULT_STAR_BOTTLE_PALETTE, ...options.palette };
  const seed = options.seed ?? 20260808;
  const moteCount = options.moteCount ?? 180;
  const random = createSeededRandom(seed);
  const lighting: StarBottleLighting = options.lighting ?? {
    keyDirection: new THREE.Vector3(-0.55, 0.75, 0.9).normalize(),
    rimDirection: new THREE.Vector3(0.7, 0.4, -0.6).normalize(),
    keyColor: new THREE.Color('#cfe6ff'),
    rimColor: new THREE.Color('#e8fbff'),
  };

  const root = new THREE.Group();
  root.name = 'star-bottle-subject';

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const sharedUniforms = {
    uLevelY: { value: 0.8 },
    uPressure: { value: 0.35 },
    uEcho: { value: 0 },
    uProgress: { value: 0 },
    uCorePos: { value: new THREE.Vector3(0, 0.45, 0) },
  };
  const lightUniforms = {
    uKeyDir: { value: lighting.keyDirection.clone() },
    uRimDir: { value: lighting.rimDirection.clone() },
    uKeyColor: { value: lighting.keyColor.clone() },
    uRimColor: { value: lighting.rimColor.clone() },
  };

  // ---- 瓶身后壁：先画，给液体一层"隔着玻璃"的暗底 ----
  const glassProfile = [...OUTER_SAMPLED, ...INNER_SAMPLED];
  const glassGeometry = track(new THREE.LatheGeometry(glassProfile, 96));
  const glassUniforms = {
    uGlass: { value: new THREE.Color(palette.glass) },
    uRim: { value: new THREE.Color(palette.rim) },
    uSea: { value: new THREE.Color(palette.seaSurface) },
    ...sharedUniforms,
    ...lightUniforms,
    uBack: { value: 1 },
  };
  const glassMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: glassUniforms,
      vertexShader: GLASS_VERTEX,
      fragmentShader: GLASS_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  const glassBack = new THREE.Mesh(glassGeometry, glassMaterial);
  glassBack.name = 'star-bottle-glass-back';
  glassBack.renderOrder = 1;
  root.add(glassBack);

  // ---- 光海：沿内腔的闭合发光液体（只在液面以下可见） ----
  const seaGeometry = track(new THREE.LatheGeometry(INNER_SAMPLED, 96));
  const seaUniforms = {
    uSeaDeep: { value: new THREE.Color(palette.seaDeep) },
    uSeaSurface: { value: new THREE.Color(palette.seaSurface) },
    uCore: { value: new THREE.Color(palette.core) },
    ...sharedUniforms,
    uKeyColor: lightUniforms.uKeyColor,
  };
  const seaMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: seaUniforms,
      vertexShader: GLASS_VERTEX,
      fragmentShader: SEA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const seaMesh = new THREE.Mesh(seaGeometry, seaMaterial);
  seaMesh.name = 'star-bottle-sea';
  seaMesh.renderOrder = 2;
  root.add(seaMesh);

  // ---- 液面：中心略凹的弯月面 + 缓慢涡纹（软边） ----
  const surfaceGeometry = track(new THREE.CircleGeometry(1, 64));
  const surfaceUniforms = {
    uSeaSurface: seaUniforms.uSeaSurface,
    uRimColor: lightUniforms.uRimColor,
    uPressure: sharedUniforms.uPressure,
    uEcho: sharedUniforms.uEcho,
    uProgress: sharedUniforms.uProgress,
  };
  const surfaceMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: surfaceUniforms,
      vertexShader: SURFACE_VERTEX,
      fragmentShader: SURFACE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const surfaceMesh = new THREE.Mesh(surfaceGeometry, surfaceMaterial);
  surfaceMesh.name = 'star-bottle-surface';
  surfaceMesh.rotation.x = -Math.PI / 2;
  surfaceMesh.renderOrder = 3;
  root.add(surfaceMesh);

  // ---- 悬浮星屑：液面以下缓慢游动 ----
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 4);
  for (let i = 0; i < moteCount; i += 1) {
    const y = randRange(random, STAR_BOTTLE_INNER_BOTTOM + 0.04, STAR_BOTTLE_INNER_TOP - 0.1);
    const radius = starBottleInnerRadiusAt(y) * 0.8 * Math.sqrt(random());
    const angle = random() * TAU;
    motePositions[i * 3] = Math.cos(angle) * radius;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.sin(angle) * radius;
    moteSeeds[i * 4] = random();
    moteSeeds[i * 4 + 1] = 2 + Math.floor(random() * 3);
    moteSeeds[i * 4 + 2] = 1 + Math.floor(random() * 3);
    moteSeeds[i * 4 + 3] = randRange(random, 0.7, 1.7);
  }
  const moteGeometry = track(new THREE.BufferGeometry());
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeometry.setAttribute('aSeed', new THREE.BufferAttribute(moteSeeds, 4));
  moteGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.2);
  const moteUniforms = {
    uProgress: sharedUniforms.uProgress,
    uLevelY: sharedUniforms.uLevelY,
    uPressure: sharedUniforms.uPressure,
    uEcho: sharedUniforms.uEcho,
    uPixelScale: { value: 1 },
    uMote: { value: new THREE.Color(palette.mote) },
  };
  const moteMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const motePoints = new THREE.Points(moteGeometry, moteMaterial);
  motePoints.name = 'star-bottle-motes';
  motePoints.renderOrder = 3;
  root.add(motePoints);

  // ---- 瓶口厚度环：让口沿读成玻璃壁，而不是一条描边 ----
  const lipGeometry = track(new THREE.TorusGeometry(0.1575, 0.008, 10, 96));
  const lipUniforms = {
    uRim: { value: new THREE.Color(palette.rim) },
    uPressure: sharedUniforms.uPressure,
    uEcho: sharedUniforms.uEcho,
    ...lightUniforms,
  };
  const lipMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: lipUniforms,
      vertexShader: GLASS_VERTEX,
      fragmentShader: LIP_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const lipMesh = new THREE.Mesh(lipGeometry, lipMaterial);
  lipMesh.name = 'star-bottle-lip';
  lipMesh.rotation.x = Math.PI / 2;
  lipMesh.position.y = STAR_BOTTLE_MOUTH_Y - 0.004;
  lipMesh.renderOrder = 5;
  root.add(lipMesh);

  // ---- 瓶身前壁：最后画，高光与菲涅尔边压在液体之上 ----
  const glassFrontUniforms = { ...glassUniforms, uBack: { value: 0 } };
  const glassFrontMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: glassFrontUniforms,
      vertexShader: GLASS_VERTEX,
      fragmentShader: GLASS_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );
  const glassFront = new THREE.Mesh(glassGeometry, glassFrontMaterial);
  glassFront.name = 'star-bottle-glass-front';
  glassFront.renderOrder = 4;
  root.add(glassFront);

  const update = (state: StarBottleState): void => {
    const level = Math.max(0.02, Math.min(0.98, state.level));
    const pressure = Math.max(0, Math.min(1.3, state.pressure));
    const echo = Math.max(0, Math.min(1.2, state.echo));
    const levelY =
      STAR_BOTTLE_INNER_BOTTOM + level * (STAR_BOTTLE_INNER_TOP - STAR_BOTTLE_INNER_BOTTOM);

    sharedUniforms.uLevelY.value = levelY;
    sharedUniforms.uPressure.value = pressure;
    sharedUniforms.uEcho.value = echo;
    sharedUniforms.uProgress.value = state.progress;
    moteUniforms.uPixelScale.value = Math.max(0.4, state.viewportHeight / 1080);

    surfaceMesh.position.y = levelY;
    surfaceMesh.scale.setScalar(Math.max(0.02, starBottleInnerRadiusAt(levelY) - 0.004));

    // 光核跟着液面走：永远在液体中下部
    const coreY = STAR_BOTTLE_INNER_BOTTOM + (levelY - STAR_BOTTLE_INNER_BOTTOM) * 0.42;
    sharedUniforms.uCorePos.value.set(0, coreY, 0);
  };

  update({ progress: 0, level: 0.52, pressure: 0.35, echo: 0, viewportHeight: 1080 });

  return {
    object: root,
    mouthY: STAR_BOTTLE_MOUTH_Y,
    mouthRadius: STAR_BOTTLE_MOUTH_RADIUS,
    height: STAR_BOTTLE_HEIGHT,
    update,
    applyPalette(next) {
      Object.assign(palette, next);
      glassUniforms.uGlass.value.set(palette.glass);
      glassUniforms.uRim.value.set(palette.rim);
      glassUniforms.uSea.value.set(palette.seaSurface);
      glassFrontUniforms.uGlass.value.set(palette.glass);
      glassFrontUniforms.uRim.value.set(palette.rim);
      glassFrontUniforms.uSea.value.set(palette.seaSurface);
      seaUniforms.uSeaDeep.value.set(palette.seaDeep);
      seaUniforms.uSeaSurface.value.set(palette.seaSurface);
      seaUniforms.uCore.value.set(palette.core);
      moteUniforms.uMote.value.set(palette.mote);
      lipUniforms.uRim.value.set(palette.rim);
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
