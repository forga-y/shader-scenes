import * as THREE from 'three';
import { TAU, degToRad } from '../../utils/math';
import { createSeededRandom, randRange } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 光羽层（Light Plume）：**同一批粒子**的三种形态——涌泉 → 星海 → 漏斗。
 *
 * 这是一个「场主体」式的粒子层：它不认识瓶子、不知道有几幕，只接收
 * `progress` 与几条包络（`form` 成形度 / `spin` 自转角 / `coreGlow` 核球亮度 /
 * `power` 初速倍率 / `density` 可见比例 / `aperture` 散景强度），全部在顶点着色器里
 * 按归一化进度**解析求值**——不存任何状态，seek / 暂停 / 循环落在同一帧画面。
 *
 * 三种形态的因果：
 * 1. **涌泉**：每颗粒子有固定发射时刻 `launchAt`，从瓶口圆内出发，指数阻力下升腾
 *    （越往上越慢），到顶悬停；同一束流的粒子在方位角 / 锥角 / 初速上高度相关，
 *    因此读成几十束丝状的光，而不是均匀的雾。
 * 2. **星海**：每颗粒子有一个固定槽位（半径 / 方位角 / 高度 / 类别）。上升末段按
 *    `smoothstep * uForm` 混入槽位，于是雾团连续展开成倾斜盘面——没有粒子被替换。
 *    盘面内快外慢地自转（角速度 ∝ 1/√r）。
 * 3. **漏斗**：每颗粒子有固定归潮时刻 `returnAt`（外缘先收），沿内旋螺线收向瓶口，
 *    末段落入瓶颈并淡出。
 *
 * 粒子是软边光点：聚焦处锐利，离焦处扩成柔边圆斑并按能量守恒变暗。
 */

export interface LightPlumePalette {
  /** 暖白（粒子相位的一端；核球偏暖） */
  warm: string;
  /** 冷青（粒子相位的另一端） */
  cool: string;
  /** 核球色 */
  core: string;
}

export interface LightPlumeOptions {
  /** 粒子总数，默认 26000 */
  count?: number;
  /** 束流数量，默认 44 */
  streams?: number;
  seed?: number;
  /** 时间轴总时长（秒）；发射 / 上升 / 归潮都以进度 × 时长换算成秒 */
  duration: number;
  /** 发射窗口（归一化进度），默认 [0.2333, 0.5333] */
  launchWindow?: [number, number];
  /** 归潮窗口（归一化进度），默认 [0.6833, 0.8] */
  returnWindow?: [number, number];
  /** 瓶口中心（世界坐标） */
  mouth: [number, number, number];
  /** 发射圆半径，默认 0.1 */
  mouthRadius?: number;
  /** 星海中心（世界坐标） */
  galaxyCenter: [number, number, number];
  /** 星海半径，默认 2.3 */
  galaxyRadius?: number;
  /** 星海倾角（度，正值 = 朝相机一侧下倾），默认 24 */
  galaxyTilt?: number;
  /** 指数阻力系数，默认 2.4（升腾高度 = 初速 / 阻力系数） */
  drag?: number;
  palette?: Partial<LightPlumePalette>;
}

export interface LightPlumeFrame extends EffectLayerFrame {
  /** 星海成形度 0..1：雾团 → 盘面 */
  form: number;
  /** 星海累计自转角（弧度） */
  spin: number;
  /** 核球亮度 0..1 */
  coreGlow: number;
  /** 初速倍率（涌泉高度） */
  power: number;
  /** 可见比例 0..1（按粒子固定序号阈值裁剪，不闪烁） */
  density: number;
  /** 画布绘制缓冲高度（像素） */
  viewportHeight: number;
  /** 对焦距离（世界单位） */
  focusDistance: number;
  /** 散景强度 0..1 */
  aperture: number;
}

export interface LightPlumeLayer extends EffectLayer<THREE.Points> {
  update(frame: LightPlumeFrame): void;
  setPalette(palette: Partial<LightPlumePalette>): void;
  readonly count: number;
}

const DEFAULT_PALETTE: LightPlumePalette = {
  warm: '#fff4e0',
  cool: '#8fd3ff',
  core: '#ffe9b8',
};

const VERTEX = /* glsl */ `
  attribute vec3 aVel;      // 初速
  attribute vec3 aScatter;  // 到顶悬停时的雾团散布
  attribute vec4 aTiming;   // launchAt, riseDur, returnAt, fallDur
  attribute vec4 aSlot;     // r(0..1), theta, h, kind(0 旋臂 / 1 盘面 / 2 核球)
  attribute vec4 aSeed;     // phase, size, tint, rank

  uniform float uProgress;
  uniform float uDuration;
  uniform float uForm;
  uniform float uSpin;
  uniform float uEnergy;
  uniform float uDensity;
  uniform float uPower;
  uniform float uCoreGlow;
  uniform float uDrag;
  uniform vec3 uMouth;
  uniform float uMouthRadius;
  uniform vec3 uGalaxyCenter;
  uniform float uTilt;
  uniform float uGalaxyRadius;
  uniform float uPxPerUnit;
  uniform float uFocus;
  uniform float uAperture;
  uniform vec3 uWarm;
  uniform vec3 uCool;
  uniform vec3 uCore;

  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  void main() {
    float age = (uProgress - aTiming.x) * uDuration;
    float alive = step(0.0, age);
    float riseDur = max(1e-4, aTiming.y * uDuration);
    float riseU = clamp(age / riseDur, 0.0, 1.0);

    // 归潮进度：外缘先收（aTiming.z 由槽位半径决定）
    float retU = clamp((uProgress - aTiming.z) / max(1e-5, aTiming.w), 0.0, 1.0);

    if (alive < 0.5 || retU >= 1.0) {
      vAlpha = 0.0;
      vSoft = 0.0;
      vColor = vec3(0.0);
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    // ---- 涌泉：指数阻力下的升腾——越往上越慢，到顶自然悬停 ----
    float travel = (1.0 - exp(-uDrag * age)) / uDrag;
    vec3 jet = position + aVel * (uPower * travel);
    float hover = smoothstep(0.7, 1.0, riseU);
    jet += aScatter * hover;
    float ph = aSeed.x * 6.2831853;
    jet.x += sin(uProgress * 6.2831853 * 6.0 + ph) * 0.05 * hover;
    jet.z += cos(uProgress * 6.2831853 * 5.0 + ph * 1.3) * 0.05 * hover;

    // ---- 星海槽位：倾斜盘面 + 内快外慢的自转 ----
    float r = aSlot.x * uGalaxyRadius * mix(0.5, 1.0, uForm);
    float ang = aSlot.y + uSpin / sqrt(max(0.12, aSlot.x));
    float h = aSlot.z * mix(1.7, 1.0, uForm);
    vec3 local = vec3(cos(ang) * r, h, sin(ang) * r);
    float ct = cos(uTilt);
    float st = sin(uTilt);
    vec3 slot = vec3(
      local.x,
      local.y * ct - local.z * st,
      local.y * st + local.z * ct
    ) + uGalaxyCenter;

    // 上升末段混入槽位：雾团连续展开成盘面，没有粒子被替换
    float blend = smoothstep(0.35, 1.0, riseU) * uForm;
    vec3 p = mix(jet, slot, blend);

    // ---- 漏斗：沿内旋螺线收向瓶口，末段落入瓶颈 ----
    if (retU > 0.0) {
      // 高度先降、半径后收：上半段保持宽度，靠近瓶口才收成细尖，读成「上宽下细」
      float ey = pow(retU, 1.15);
      float er = smoothstep(0.25, 1.0, retU);
      vec2 rel = p.xz - uMouth.xz;
      float rad = length(rel);
      float a = atan(rel.y, rel.x) + (1.2 + 0.8 * aSeed.x) * 6.2831853 * er;
      float rad2 = mix(rad, uMouthRadius * (0.15 + 0.5 * aSeed.x), er);
      float y2 = mix(p.y, uMouth.y - 0.16, ey);
      p = vec3(uMouth.x + cos(a) * rad2, y2, uMouth.z + sin(a) * rad2);
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.5, -mv.z);
    float sizePx = aSeed.y * uPxPerUnit / dist;
    float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture * 700.0;
    float size = sizePx + coc;
    gl_PointSize = clamp(size, 1.0, 72.0);
    gl_Position = projectionMatrix * mv;

    // 能量守恒：虚化的光斑越大越暗
    float conserve = clamp(pow(sizePx / max(size, 1e-3), 1.25), 0.05, 1.0);

    float kind = aSlot.w;
    float kindBright = kind < 0.5 ? 0.36 : (kind < 1.5 ? 0.2 : 0.85);
    float bright = mix(0.28, kindBright, blend);
    // 上升中的光柱最亮；停在顶上的雾团收暗一档，柱与雾才分得开
    bright *= mix(1.0, 0.6, hover * (1.0 - blend));
    // 核球最亮时把内盘一起照亮
    bright *= 1.0 + uCoreGlow * (kind > 1.5 ? 1.1 : 0.5 * (1.0 - smoothstep(0.0, 0.9, aSlot.x)));
    // 归潮途中被瓶口的光晕照亮
    bright *= 1.0 + 0.35 * sin(retU * 3.14159265);

    float inten = bright * uEnergy;
    inten = 1.25 * inten / (1.0 + 0.62 * inten);

    float fadeIn = smoothstep(0.0, 0.1, riseU);
    float fadeOut = 1.0 - smoothstep(0.86, 1.0, retU);
    float visible = step(aSeed.w, uDensity);

    vAlpha = fadeIn * fadeOut * visible * inten * conserve;
    vSoft = clamp(coc / max(size, 1e-3), 0.0, 1.0);
    vColor = mix(mix(uCool, uWarm, aSeed.z), uCore, kind > 1.5 ? 0.75 : 0.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.0005) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // 聚焦处锐利；离焦处扩成柔边圆斑（边缘略亮，像真实弥散圆）
    float sharp = exp(-d * d * 4.5);
    float disc = smoothstep(1.0, 0.82, d) * (0.5 + 0.5 * smoothstep(0.45, 0.95, d));
    float shape = mix(sharp, disc * 0.75, vSoft);
    gl_FragColor = vec4(vColor, shape * vAlpha);
  }
`;

interface StreamSpec {
  azimuth: number;
  cone: number;
  speed: number;
  /** 束的悬停落点：同一束的粒子停在同一处，雾团里才留得住丝状结构的余韵 */
  scatter: [number, number, number];
}

export function createLightPlume(options: LightPlumeOptions): LightPlumeLayer {
  const count = options.count ?? 26000;
  const streamCount = options.streams ?? 44;
  const random = createSeededRandom(options.seed ?? 20260808);
  const [launchStart, launchEnd] = options.launchWindow ?? [0.2333, 0.5333];
  const [returnStart, returnEnd] = options.returnWindow ?? [0.6833, 0.8];
  const mouth = new THREE.Vector3(...options.mouth);
  const mouthRadius = options.mouthRadius ?? 0.1;
  const palette: LightPlumePalette = { ...DEFAULT_PALETTE, ...options.palette };

  const gaussian = (): number => (random() + random() + random() - 1.5) * 1.15;

  const streams: StreamSpec[] = Array.from({ length: streamCount }, (_, i) => {
    const reach = randRange(random, 0.18, 0.55);
    const angle = random() * TAU;
    return {
      azimuth: (i / streamCount) * TAU + randRange(random, -0.14, 0.14),
      cone: degToRad(randRange(random, 3, 19)),
      speed: randRange(random, 2.4, 3.8),
      scatter: [
        Math.cos(angle) * reach,
        randRange(random, -0.3, 0.45) * reach * 1.6,
        Math.sin(angle) * reach,
      ],
    };
  });

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const scatters = new Float32Array(count * 3);
  const timings = new Float32Array(count * 4);
  const slots = new Float32Array(count * 4);
  const seeds = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    const stream = streams[Math.floor(random() * streamCount)];

    // 发射时刻：余弦分布——前疏、中密、后疏
    const launchAt = launchStart + (launchEnd - launchStart) * (0.5 - 0.5 * Math.cos(Math.PI * random()));

    // 束内高度相关：锥角 / 方位角 / 初速只做小抖动
    const cone = stream.cone + randRange(random, -0.03, 0.03);
    const azimuth = stream.azimuth + randRange(random, -0.08, 0.08);
    const speed = stream.speed * randRange(random, 0.9, 1.1);
    const speedNorm = (stream.speed - 2.4) / 1.4;
    const riseDur = 0.05 + 0.025 * (0.5 * speedNorm + 0.5 * random());

    const r0 = mouthRadius * 0.9 * Math.sqrt(random());
    const a0 = stream.azimuth + randRange(random, -0.9, 0.9);
    positions[i * 3] = mouth.x + Math.cos(a0) * r0;
    positions[i * 3 + 1] = mouth.y - randRange(random, 0.0, 0.05);
    positions[i * 3 + 2] = mouth.z + Math.sin(a0) * r0;

    velocities[i * 3] = Math.sin(cone) * Math.cos(azimuth) * speed;
    velocities[i * 3 + 1] = Math.cos(cone) * speed;
    velocities[i * 3 + 2] = Math.sin(cone) * Math.sin(azimuth) * speed;

    // 悬停落点 = 束的落点 + 少量个体抖动
    scatters[i * 3] = stream.scatter[0] + randRange(random, -0.11, 0.11);
    scatters[i * 3 + 1] = stream.scatter[1] + randRange(random, -0.11, 0.11);
    scatters[i * 3 + 2] = stream.scatter[2] + randRange(random, -0.11, 0.11);

    // 槽位：72% 两条对数旋臂 / 18% 盘面散点 / 10% 核球
    const kindRoll = random();
    let kind = 0;
    let r = 0;
    let theta = 0;
    let h = 0;
    let tint = 0;
    if (kindRoll < 0.72) {
      kind = 0;
      const arm = random() < 0.5 ? 0 : Math.PI;
      r = 0.25 + 0.75 * Math.pow(random(), 0.85);
      // 拖臂式对数螺线：外缘落后于内核，自转时越转越紧
      const winding = 0.9 * TAU;
      theta = arm - (winding * Math.log(r / 0.25)) / Math.log(4) + gaussian() * (0.09 + 0.14 * r);
      h = gaussian() * 0.05 * (0.6 + r);
      tint = Math.pow(random(), 1.8) * 0.55;
    } else if (kindRoll < 0.9) {
      kind = 1;
      r = Math.sqrt(randRange(random, 0.04, 1.0));
      theta = random() * TAU;
      h = gaussian() * 0.09;
      tint = Math.pow(random(), 1.8) * 0.55;
    } else {
      kind = 2;
      r = 0.2 * Math.pow(random(), 0.6);
      theta = random() * TAU;
      h = gaussian() * 0.14;
      tint = 0.7 + 0.3 * random();
    }

    // 归潮：外缘先收（r 越大越早），末段落入瓶颈
    const returnAt =
      returnStart +
      (1 - Math.min(1, r)) * (returnEnd - returnStart) +
      randRange(random, -0.004, 0.004);
    const fallDur = randRange(random, 0.06, 0.08);

    timings[i * 4] = launchAt;
    timings[i * 4 + 1] = riseDur;
    timings[i * 4 + 2] = returnAt;
    timings[i * 4 + 3] = fallDur;

    slots[i * 4] = r;
    slots[i * 4 + 1] = theta;
    slots[i * 4 + 2] = h;
    slots[i * 4 + 3] = kind;

    const big = random() < 0.06;
    seeds[i * 4] = random();
    seeds[i * 4 + 1] = big ? randRange(random, 0.045, 0.07) : randRange(random, 0.014, 0.036);
    seeds[i * 4 + 2] = tint;
    seeds[i * 4 + 3] = random();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aVel', new THREE.BufferAttribute(velocities, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatters, 3));
  geometry.setAttribute('aTiming', new THREE.BufferAttribute(timings, 4));
  geometry.setAttribute('aSlot', new THREE.BufferAttribute(slots, 4));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.6, 0), 6);

  const uniforms = {
    uProgress: { value: 0 },
    uDuration: { value: options.duration },
    uForm: { value: 0 },
    uSpin: { value: 0 },
    uEnergy: { value: 1 },
    uDensity: { value: 1 },
    uPower: { value: 1 },
    uCoreGlow: { value: 0 },
    uDrag: { value: options.drag ?? 2.4 },
    uMouth: { value: mouth.clone() },
    uMouthRadius: { value: mouthRadius },
    uGalaxyCenter: { value: new THREE.Vector3(...options.galaxyCenter) },
    uTilt: { value: degToRad(options.galaxyTilt ?? 24) },
    uGalaxyRadius: { value: options.galaxyRadius ?? 2.3 },
    uPxPerUnit: { value: 140 },
    uFocus: { value: 9 },
    uAperture: { value: 0.5 },
    uWarm: { value: new THREE.Color(palette.warm) },
    uCool: { value: new THREE.Color(palette.cool) },
    uCore: { value: new THREE.Color(palette.core) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'light-plume';
  points.frustumCulled = false;
  points.renderOrder = 4;

  return {
    object: points,
    count,
    update(frame: LightPlumeFrame) {
      uniforms.uProgress.value = frame.progress;
      uniforms.uForm.value = frame.form;
      uniforms.uSpin.value = frame.spin;
      uniforms.uCoreGlow.value = frame.coreGlow;
      uniforms.uPower.value = frame.power;
      uniforms.uDensity.value = frame.density;
      uniforms.uEnergy.value = frame.energy ?? 1;
      uniforms.uAperture.value = frame.aperture;
      uniforms.uFocus.value = Math.max(0.5, frame.focusDistance);
      const camera = frame.camera as THREE.PerspectiveCamera | undefined;
      const fov = camera && 'fov' in camera ? camera.fov : 42;
      uniforms.uPxPerUnit.value =
        frame.viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    },
    setPalette(next) {
      Object.assign(palette, next);
      uniforms.uWarm.value.set(palette.warm);
      uniforms.uCool.value.set(palette.cool);
      uniforms.uCore.value.set(palette.core);
    },
    setColor(color) {
      uniforms.uCool.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
