import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 夜的纵深图层（v7.2）：把"树在虚空里"变成"树在夜里"。
 *
 * 记忆之树此前只有近景：水面圆盘半径 16，再往外是屏幕空间背景 + 满天星——
 * 没有地平线、没有远岸、没有月亮，星点一直铺到水面以下。这一层补上四件事，
 * 全部**世界锚定**（随相机环绕产生视差，不是屏幕空间贴图）：
 *
 * 1. **天幕地平辉光**（`sky`）：一圈开口圆筒，贴着地平线最亮、向上指数衰减，
 *    朝月亮方位更亮。远岸剪影靠它才读得出来——没有亮的天，就没有暗的山。
 * 2. **远岸剪影**（`ridges`）：一或两层环形山脊，不透明写深度，山脚被雾抬亮
 *    （远层更灰 = 空气透视）。它同时挡住水面圆盘的远端边缘，地平线由透视自然给出。
 * 3. **远水**（`farWater`）：加法混合的水平面片，接住掠射光泽与**月光碎光路**
 *    （沿月亮方位的碎光带，近宽远窄、随 progress 圆周相位漂移）。
 * 4. **月亮**（`moon`）：面向相机的圆盘 + 月晕 + 低频月海，临边昏暗。
 *
 * 另外一张**暗色水平遮挡面**（`ground`）：从 `groundFade` 起不透明，把地平线以下的
 * 屏幕空间背景压成水面——否则背景光池会从水里透出来，地平线仍然不成立。
 *
 * 所有随时间变化的量都由 `progress` 的整数倍频 / 圆周相位解析求值：循环首尾相接，
 * 拖动时间轴不跳。场景只给参数（月亮方位 / 远岸 / 强度）与挂载位置。
 */

export interface NightHorizonRidge {
  /** 山脊环半径（世界单位） */
  radius: number;
  /** 峰高（相对水面，世界单位） */
  height: number;
  /** 起伏种子：不同种子给出不同山脊线 */
  seed: number;
  /** 山体基色（近黑）；缺省取 `groundColor` */
  color?: number | string;
  /** 贴地雾强度 0..1：山脚被雾抬亮，远层应比近层大 */
  haze?: number;
  /** 贴地雾厚度（世界单位），默认 2.4 */
  hazeHeight?: number;
  /** 整体空气透视 0..1：远层略灰，默认 0 */
  aerial?: number;
}

export interface NightHorizonMoon {
  /** 方位角（度）：0 = +z，90 = +x；180 即"从 +z 机位看过去正对着的远方" */
  azimuth: number;
  /** 仰角（度）：从原点看月亮高出水平面的角度 */
  elevation: number;
  /** 到原点的距离（世界单位），默认 170 */
  distance?: number;
  /** 视直径（度），默认 2.1（比真实月亮的 0.5° 大，取"月亮错觉"） */
  angularSize?: number;
  /** 圆盘亮度（HDR 量级，交给 Bloom），默认 1.5 */
  energy?: number;
  /** 月晕强度，默认 0.34 */
  halo?: number;
}

export interface NightHorizonOptions {
  /** 夜的颜色：月光 / 天幕辉光 / 雾 / 远水的冷色（不要跟主体配色走） */
  color: number | string;
  /** 水面高度（世界 y） */
  waterY: number;
  moon: NightHorizonMoon;
  /** 远水与遮挡面的半径（应略大于最远一层山脊），默认 82 */
  farRadius?: number;
  /** 天幕圆筒高度，默认 120 */
  skyHeight?: number;
  /** 地平辉光强度，默认 0.42 */
  skyGlow?: number;
  /** 远岸层（由远到近），默认两层 */
  ridges?: NightHorizonRidge[];
  /** 地平线以下的遮挡面色，默认 0x020608 */
  groundColor?: number | string;
  /** 遮挡面从该半径开始渐显到不透明 [内, 外]，默认 [10, 26] */
  groundFade?: [number, number];
  /** 远水掠射光泽 0..1，默认 0.8 */
  sheen?: number;
  /** 月光碎光路强度 0..1，默认 1 */
  glitter?: number;
  /** 远水从该半径开始淡入 [内, 外]（近景水面由场景自己的水面层负责），默认 [6, 16] */
  nearFade?: [number, number];
  name?: string;
}

export interface NightHorizonUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uWaterY: THREE.IUniform<number>;
  uMoonDir: THREE.IUniform<THREE.Vector3>;
}

const DEG = Math.PI / 180;

/** 月亮方向（单位向量）。方位 0 = +z、90 = +x，与相机 orbit 同一套角度 */
export function moonDirection(azimuthDeg: number, elevationDeg: number): THREE.Vector3 {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
}

/**
 * 山脊线：整数倍频正弦叠加（环首尾严格相接），归一化到 0..1 后映射到
 * `0.26·height … height`；月亮方位留一个垭口，让月亮从山坳里升起来。
 */
function ridgeHeight(angle: number, spec: NightHorizonRidge, moonAz: number): number {
  const s = spec.seed;
  const f =
    0.30 * Math.sin(angle * 3 + s * 1.7) +
    0.24 * Math.sin(angle * 5 + s * 2.9) +
    0.18 * Math.sin(angle * 8 + s * 4.3) +
    0.13 * Math.sin(angle * 13 + s * 6.1) +
    0.09 * Math.sin(angle * 21 + s * 8.7) +
    0.06 * Math.sin(angle * 34 + s * 11.3) +
    0.04 * Math.sin(angle * 55 + s * 13.9);
  const n = 0.5 + 0.5 * Math.max(-1, Math.min(1, f / 1.04));
  let h = spec.height * (0.26 + 0.74 * n);
  // 垭口：与月亮方位的角差（折回 ±π）
  let d = angle - moonAz;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  h *= 1 - 0.5 * Math.exp(-(d * d) / (0.32 * 0.32));
  return h;
}

const NOISE_GLSL = /* glsl */ `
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
`;

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uWaterY;
  uniform float uSkyHeight;
  uniform float uSkyGlow;
  uniform vec3 uMoonDir;
  varying vec3 vWorld;

  void main() {
    float h = max(vWorld.y - uWaterY, 0.0);
    // 地平辉光 = 贴地的窄带（远岸剪影靠它托出来）+ 一层很淡的宽晕（夜空不至于死黑）。
    // 顶端必须归零，否则圆筒上沿会切出一条边。
    float tight = exp(-h / 4.2);
    float broad = exp(-h / 26.0) * 0.22;
    float band = (tight + broad) * smoothstep(uSkyHeight, uSkyHeight * 0.55, h);
    vec2 dirXZ = normalize(vWorld.xz + vec2(1e-5));
    float toward = max(dot(dirXZ, normalize(uMoonDir.xz)), 0.0);
    // 朝月亮一侧更亮：光有来处，天幕才不是一张均匀的幕布
    float az = 0.26 + 0.74 * pow(toward, 2.2);
    float a = band * az * uSkyGlow * uEnergy;
    gl_FragColor = vec4(uColor * (0.75 + 0.35 * toward), a);
  }
`;

const RIDGE_VERTEX = /* glsl */ `
  attribute float aH;
  attribute float aTop;
  varying float vH;
  varying float vTop;
  void main() {
    vH = aH;
    vTop = aTop;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIDGE_FRAGMENT = /* glsl */ `
  uniform vec3 uDark;
  uniform vec3 uHazeColor;
  uniform float uHaze;
  uniform float uHazeHeight;
  uniform float uAerial;
  varying float vH;
  varying float vTop;

  void main() {
    // 贴地雾：山脚被雾抬亮，山脊线保持剪影——雾层就是靠"山脚比山腰亮"读出来的
    float base = exp(-max(vH, 0.0) / max(uHazeHeight, 0.001));
    float k = clamp(base * uHaze + uAerial, 0.0, 1.0);
    // 山脊线以上不做任何处理（几何在那里结束），顶部留一条极窄的柔化避免锯齿
    vec3 col = mix(uDark, uHazeColor, k);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATER_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uProgress;
  uniform vec3 uMoonDir;
  uniform float uSheen;
  uniform float uGlitter;
  uniform vec2 uNearFade;
  varying vec3 vWorld;
  ${NOISE_GLSL}

  void main() {
    vec2 p = vWorld.xz;
    float r = length(p);
    vec3 toCam = cameraPosition - vWorld;
    float dist = distance(cameraPosition, vWorld);
    vec3 V = toCam / max(dist, 1e-4);

    // 圆周相位：progress 走完一圈，噪声采样点正好绕回起点（循环无缝、seek 不跳）
    float phase = uProgress * 6.2831;
    vec2 drift = vec2(cos(phase), sin(phase)) * 0.55;

    // 低频水纹：与近景水面层同构（两层值噪声），远水才和近水是同一片水
    float n1 = valueNoise(vec2(p.x * 0.32, p.y * 0.9) + drift);
    float n2 = valueNoise(vec2(p.x * 0.85 + 11.3, p.y * 2.3) - drift * 1.3);
    float ripple = n1 * 0.6 + n2 * 0.4;
    float waveMod = smoothstep(0.30, 0.85, ripple);

    // 掠射光泽：视线越贴近水面越亮，远处水面像镜子一样接住夜色
    float grazing = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.5);
    float sheen = grazing * uSheen * (0.35 + 0.65 * waveMod);

    // 月光碎光路：沿月亮方位（从相机看过去）的一条碎光带。
    // across = 视线方向与月亮方位的横向夹角正弦；带宽带近处略宽、远处收窄。
    vec2 toP = normalize(p - cameraPosition.xz + vec2(1e-5));
    vec2 mdir = normalize(uMoonDir.xz);
    float along = dot(toP, mdir);
    float across = dot(toP, vec2(-mdir.y, mdir.x));
    float width = 0.050 + 0.075 * (1.0 - clamp(along, 0.0, 1.0));
    float column = exp(-pow(across / width, 2.0)) * smoothstep(0.2, 0.6, along);
    // 碎光：沿光路方向高频、横向低频 → 一片片横向的碎光（真实水面波纹的读法）
    vec2 u = vec2(dot(p, mdir), dot(p, vec2(-mdir.y, mdir.x)));
    float sparkle = valueNoise(vec2(u.x * 1.9 + drift.x * 2.0, u.y * 0.5 + drift.y));
    sparkle = smoothstep(0.40, 0.78, sparkle) * (0.45 + 0.55 * waveMod);
    // 越远越亮：远处波面把月光整片接住，近处只剩零星碎光
    float farGain = mix(0.30, 1.0, smoothstep(8.0, 55.0, r));
    float glitter = column * sparkle * farGain * uGlitter;

    float nearFade = smoothstep(uNearFade.x, uNearFade.y, r);
    float a = (sheen * 0.20 + glitter * 0.55) * nearFade * uEnergy;
    vec3 col = uColor * (0.42 + 0.30 * sheen) + mix(uColor, vec3(0.86, 0.94, 1.0), 0.55) * glitter;
    gl_FragColor = vec4(col, a);
  }
`;

const GROUND_FRAGMENT = /* glsl */ `
  uniform vec3 uGround;
  uniform vec2 uGroundFade;
  uniform float uOpacity;
  varying vec3 vWorld;
  void main() {
    float r = length(vWorld.xz);
    // 从近处（保留场景自己的水面与背景光池）渐显到远处（不透明暗水面）
    float a = smoothstep(uGroundFade.x, uGroundFade.y, r) * uOpacity;
    gl_FragColor = vec4(uGround, a);
  }
`;

const MOON_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MOON_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uDisc;
  uniform float uMoonEnergy;
  uniform float uHalo;
  varying vec2 vUv;
  ${NOISE_GLSL}

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float d = length(p) / uDisc; // 1.0 = 圆盘边缘
    // 圆盘：边缘柔化 + 临边昏暗（球面投影的余弦）
    float disc = smoothstep(1.0, 0.93, d);
    float limb = 0.70 + 0.30 * sqrt(max(1.0 - d * d, 0.0));
    // 月海：低频噪声压暗，不让它读成一枚纯色圆片
    float mare = valueNoise(p * 5.5 + 3.7) * 0.6 + valueNoise(p * 11.0 - 1.9) * 0.4;
    float body = disc * limb * (0.78 + 0.22 * smoothstep(0.25, 0.75, mare));
    // 月晕：紧一圈 + 宽一圈薄云散射。必须在面片边缘归零——否则面片的四条边会在
    // 夜空里切出一个矩形（第一版就是这么露馅的）。
    float halo = exp(-d * d / 4.0) * 0.62 + exp(-d * d / 20.0) * 0.38;
    float window = 1.0 - smoothstep(0.55, 1.0, length(p));
    float a = (body * uMoonEnergy + halo * uHalo * window) * uEnergy;
    vec3 col = mix(uColor, vec3(1.0, 0.98, 0.94), clamp(body * 0.75, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
  }
`;

function buildRidgeGeometry(
  spec: NightHorizonRidge,
  waterY: number,
  moonAz: number,
): THREE.BufferGeometry {
  const segments = 360;
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const heights = new Float32Array((segments + 1) * 2);
  const tops = new Float32Array((segments + 1) * 2);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const top = ridgeHeight(angle, spec, moonAz);
    const x = Math.sin(angle) * spec.radius;
    const z = Math.cos(angle) * spec.radius;
    const base = i * 2;
    // 山脚伸到水面以下一点：远岸与水面之间不留缝
    positions.set([x, waterY - 0.6, z], base * 3);
    positions.set([x, waterY + top, z], (base + 1) * 3);
    heights[base] = -0.6;
    heights[base + 1] = top;
    tops[base] = top;
    tops[base + 1] = top;
    if (i < segments) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aH', new THREE.BufferAttribute(heights, 1));
  geometry.setAttribute('aTop', new THREE.BufferAttribute(tops, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createNightHorizon(options: NightHorizonOptions): EffectLayer<THREE.Group> {
  const waterY = options.waterY;
  const farRadius = options.farRadius ?? 82;
  const skyHeight = options.skyHeight ?? 120;
  const skyGlow = options.skyGlow ?? 0.42;
  const nearFade = options.nearFade ?? [6, 16];
  const groundFade = options.groundFade ?? [10, 26];
  const moon = options.moon;
  const moonAz = moon.azimuth * DEG;
  const moonDir = moonDirection(moon.azimuth, moon.elevation);
  const moonDistance = moon.distance ?? 170;
  const angularSize = moon.angularSize ?? 2.1;
  const ridges: NightHorizonRidge[] = options.ridges ?? [
    { radius: 74, height: 9, seed: 3.1, haze: 0.55, hazeHeight: 3.2, aerial: 0.10 },
    { radius: 58, height: 5, seed: 8.7, haze: 0.30, hazeHeight: 1.8, aerial: 0.02 },
  ];

  const group = new THREE.Group();
  group.name = options.name ?? 'night-horizon';

  const shared: NightHorizonUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 1 },
    uProgress: { value: 0 },
    uWaterY: { value: waterY },
    uMoonDir: { value: moonDir },
  };

  const disposables: Array<{ dispose(): void }> = [];
  const colorTargets: Array<THREE.Color> = [shared.uColor.value];

  // ---- 1. 天幕地平辉光 ----
  const skyGeometry = new THREE.CylinderGeometry(farRadius + 18, farRadius + 18, skyHeight, 96, 1, true);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: shared.uColor,
      uEnergy: shared.uEnergy,
      uWaterY: shared.uWaterY,
      uSkyHeight: { value: skyHeight },
      uSkyGlow: { value: skyGlow },
      uMoonDir: shared.uMoonDir,
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    // 必须测深度（v7.3）：天幕是加法层、在透明通道里渲染，若不测深度，
    // 地平线以上的辉光会**叠在不透明主体上**——S2 微距里的主干被洗成一片灰白。
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.name = `${group.name}-sky`;
  sky.position.y = waterY + skyHeight / 2;
  sky.renderOrder = -950;
  sky.frustumCulled = false;
  group.add(sky);
  disposables.push(skyGeometry, skyMaterial);

  // ---- 2. 暗色水平遮挡面：把地平线以下的屏幕空间背景压成水面 ----
  const groundGeometry = new THREE.CircleGeometry(farRadius, 96);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uGround: { value: new THREE.Color(options.groundColor ?? 0x020608) },
      uGroundFade: { value: new THREE.Vector2(groundFade[0], groundFade[1]) },
      uOpacity: { value: 1 },
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: GROUND_FRAGMENT,
    transparent: true,
    depthWrite: false,
    // 必须测深度（v7.3）：遮挡面是普通混合（会把颜色盖掉），不测深度时它会在
    // 透明通道里把地平线以下的不透明主体（主干遮挡体、岛体）整段涂黑，切出一条水平直线。
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.name = `${group.name}-ground`;
  ground.position.y = waterY - 0.03;
  ground.renderOrder = -960;
  ground.frustumCulled = false;
  group.add(ground);
  disposables.push(groundGeometry, groundMaterial);

  // ---- 3. 远岸剪影（由远到近）----
  const hazeColor = new THREE.Color();
  const syncHaze = () => {
    hazeColor.copy(shared.uColor.value).multiplyScalar(0.34);
  };
  syncHaze();
  ridges.forEach((spec, index) => {
    const geometry = buildRidgeGeometry(spec, waterY, moonAz);
    const dark = new THREE.Color(spec.color ?? options.groundColor ?? 0x020608);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uDark: { value: dark },
        uHazeColor: { value: hazeColor },
        uHaze: { value: spec.haze ?? 0.4 },
        uHazeHeight: { value: spec.hazeHeight ?? 2.4 },
        uAerial: { value: spec.aerial ?? 0 },
      },
      vertexShader: RIDGE_VERTEX,
      fragmentShader: RIDGE_FRAGMENT,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${group.name}-ridge-${index}`;
    // 远层先画、近层后画；两层都写深度，星星与远水会被山体正确遮挡
    mesh.renderOrder = -940 + index;
    mesh.frustumCulled = false;
    group.add(mesh);
    disposables.push(geometry, material);
  });

  // ---- 4. 远水：掠射光泽 + 月光碎光路 ----
  const waterGeometry = new THREE.CircleGeometry(farRadius, 96);
  waterGeometry.rotateX(-Math.PI / 2);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: shared.uColor,
      uEnergy: shared.uEnergy,
      uProgress: shared.uProgress,
      uMoonDir: shared.uMoonDir,
      uSheen: { value: options.sheen ?? 0.8 },
      uGlitter: { value: options.glitter ?? 1 },
      uNearFade: { value: new THREE.Vector2(nearFade[0], nearFade[1]) },
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const farWater = new THREE.Mesh(waterGeometry, waterMaterial);
  farWater.name = `${group.name}-far-water`;
  farWater.position.y = waterY - 0.01;
  farWater.renderOrder = -955;
  farWater.frustumCulled = false;
  group.add(farWater);
  disposables.push(waterGeometry, waterMaterial);

  // ---- 5. 月亮：圆盘 + 月晕（始终面向相机）----
  const discRadius = Math.tan((angularSize * DEG) / 2) * moonDistance;
  const quadSize = (discRadius / 0.12) * 2;
  const moonGeometry = new THREE.PlaneGeometry(1, 1);
  const moonMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: shared.uColor,
      uEnergy: shared.uEnergy,
      uDisc: { value: 0.12 },
      uMoonEnergy: { value: moon.energy ?? 1.5 },
      uHalo: { value: moon.halo ?? 0.34 },
    },
    vertexShader: MOON_VERTEX,
    fragmentShader: MOON_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const moonMesh = new THREE.Mesh(moonGeometry, moonMaterial);
  moonMesh.name = `${group.name}-moon`;
  moonMesh.position.copy(moonDir).multiplyScalar(moonDistance);
  moonMesh.scale.set(quadSize, quadSize, 1);
  moonMesh.renderOrder = -930;
  moonMesh.frustumCulled = false;
  group.add(moonMesh);
  disposables.push(moonGeometry, moonMaterial);

  const lookTarget = new THREE.Vector3();
  const origin = new THREE.Vector3();

  return {
    object: group,
    update({ progress, energy, camera }) {
      shared.uProgress.value = progress;
      shared.uEnergy.value = energy ?? 1;
      // 月亮是远处的面片：必须面向相机，否则环绕时圆盘会被压成椭圆
      lookTarget.copy(camera ? camera.position : origin);
      moonMesh.lookAt(lookTarget);
    },
    setColor(color) {
      const value = new THREE.Color(color as THREE.ColorRepresentation);
      for (const target of colorTargets) target.copy(value);
      syncHaze();
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
