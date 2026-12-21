import * as THREE from 'three';
import { degToRad } from '../../utils/math';
import { createSeededRandom, randRange } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 星图层（Star Map）：同一批 320 颗星点的三种状态——翅上霜晶 → 夜空星图 → 回脉暖线。
 *
 * 这个层只接收翅脉世界坐标（`sources`）、成形度、累计自转角、回收度与包络；
 * 它不认识蝴蝶，也不认识场景时间轴。星点槽位由「2 主干 + 6 侧支」的翅脉拓扑映射而来，
 * 所以星图不是另一张图，而是翅纹被放大之后的样子。
 *
 * 全部位置在顶点着色器里按归一化进度解析求值：seek / 暂停 / 循环都落在同一帧。
 */
export interface StarMapPalette {
  cool: string;
  warm: string;
  core: string;
}

export interface StarMapOptions {
  count?: number;
  seed?: number;
  /** 星图中心，默认 [0, 2.6, 0] */
  center?: [number, number, number];
  /** 星图半径，默认 1.5 */
  radius?: number;
  /** 星图倾角（度），默认 18 */
  tilt?: number;
  palette?: Partial<StarMapPalette>;
}

export interface StarMapFrame extends EffectLayerFrame {
  /** 翅脉世界坐标（长度至少 count * 3），由场景每帧从霜蝶主体采样 */
  sources: Float32Array;
  /** 星图成形度 0..1；0 时所有星点贴在翅脉上 */
  form: number;
  /** 星图回收度 0..1；按离脉距离倒序归位 */
  return: number;
  /** 累计自转角（弧度） */
  spin: number;
  /** 整体亮度 */
  energy?: number;
  /** 可见比例 0..1（按固定序号裁剪，不闪烁） */
  density?: number;
  /** 画布绘制缓冲高度（像素） */
  viewportHeight: number;
  /** 对焦距离（世界单位） */
  focusDistance: number;
  /** 散景强度 0..1 */
  aperture?: number;
}

export interface StarMapLayer extends EffectLayer<THREE.Points> {
  update(frame: StarMapFrame): void;
  setPalette(palette: Partial<StarMapPalette>): void;
  readonly count: number;
}

const DEFAULT_PALETTE: StarMapPalette = {
  cool: '#d8f2ff',
  warm: '#ffe9c4',
  core: '#fff5dc',
};

const VERTEX = /* glsl */ `
  attribute vec3 aTarget;
  attribute float aSeed;
  attribute float aSize;
  attribute float aBranch;
  attribute float aCore;
  attribute float aReturnOrder;

  uniform vec3 uCenter;
  uniform float uForm;
  uniform float uReturn;
  uniform float uSpin;
  uniform float uEnergy;
  uniform float uDensity;
  uniform float uViewportHeight;
  uniform float uFocus;
  uniform float uAperture;
  uniform vec3 uCool;
  uniform vec3 uWarm;
  uniform vec3 uCore;

  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  void main() {
    // 星图槽位：内快外慢地自转（角速度 ∝ 1/√r）
    vec3 rel = aTarget - uCenter;
    float r = length(rel);
    float ang = uSpin / sqrt(max(0.16, r));
    float c = cos(ang);
    float s = sin(ang);
    rel.xz = vec2(rel.x * c - rel.z * s, rel.x * s + rel.z * c);
    vec3 slot = uCenter + rel;

    // 回收按离脉距离倒序：远的先走，近的最后回到翅心
    float ret = smoothstep(aReturnOrder, aReturnOrder + 0.18, uReturn);
    float blend = uForm * (1.0 - ret);
    vec3 world = mix(position, slot, blend);

    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    float dist = max(0.6, -mv.z);
    float sizePx = aSize * uViewportHeight / dist;
    float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture * 700.0;
    float size = sizePx + coc;
    gl_PointSize = clamp(size, 1.0, 28.0);
    gl_Position = projectionMatrix * mv;

    // 能量守恒：虚化的光斑越大越暗
    float conserve = clamp(pow(sizePx / max(size, 1e-3), 1.25), 0.05, 1.0);
    float branchLift = aBranch < 0.5 ? 0.82 : 0.56;
    float bright = mix(0.34, branchLift, blend);
    bright *= 1.0 + 0.5 * aCore * blend;
    float inten = bright * uEnergy;
    inten = 1.25 * inten / (1.0 + 0.62 * inten);

    float visible = step(aSeed, uDensity);
    vAlpha = inten * conserve * visible;
    vSoft = clamp(coc / max(size, 1e-3), 0.0, 1.0);
    vColor = mix(mix(uCool, uWarm, aSeed * 0.35), uCore, aCore * 0.72);
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float sharp = pow(1.0 - d, 2.8);
    float disc = smoothstep(1.0, 0.74, d);
    float rim = smoothstep(0.52, 0.94, d) * disc;
    float bokeh = disc * (0.38 + 0.62 * rim);
    float shape = mix(sharp, bokeh, vSoft);
    gl_FragColor = vec4(vColor, shape * vAlpha * 0.72);
  }
`;

interface TargetPoint {
  position: THREE.Vector3;
  branch: number;
  branchIndex: number;
  t: number;
  core: number;
  returnOrder: number;
  size: number;
}

/**
 * 由翅脉拓扑生成星图槽位：2 条主干 + 6 条侧支，整体倾斜 18°。
 * 主干上的点更亮，分叉处给暖核；returnOrder 由半径决定，回收时外圈先走。
 */
function buildTargets(count: number, center: THREE.Vector3, radius: number, tilt: number, seed: number): TargetPoint[] {
  const random = createSeededRandom(seed);
  const result: TargetPoint[] = [];
  const tiltRad = degToRad(tilt);
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);

  // 八条脉：左/右前翅各一条主干与一条侧支，左/右后翅各一条主干与一条侧支。
  // 方向按四翅展开，而不是一个扇形，星图才会读成蝶翅被放大。
  const veins = [
    { angle: 2.42, spread: 0.0, reach: 1.0, main: true },
    { angle: 0.72, spread: 0.0, reach: 1.0, main: true },
    { angle: 2.42, spread: -0.42, reach: 0.92, main: false },
    { angle: 0.72, spread: 0.42, reach: 0.92, main: false },
    { angle: 3.72, spread: 0.0, reach: 0.76, main: false },
    { angle: 5.68, spread: 0.0, reach: 0.76, main: false },
    { angle: 3.72, spread: -0.36, reach: 0.7, main: false },
    { angle: 5.68, spread: 0.36, reach: 0.7, main: false },
  ];

  for (let i = 0; i < count; i += 1) {
    const branchIndex = i % 8;
    const vein = veins[branchIndex];
    const t = (Math.floor(i / 8) + random() * 0.7) / Math.ceil(count / 8);
    const r = radius * vein.reach * (0.06 + 0.94 * Math.min(0.98, t));
    const angle = vein.angle + vein.spread * Math.pow(t, 0.9) + Math.sin(t * Math.PI) * 0.06;
    const local = new THREE.Vector3(
      Math.cos(angle) * r,
      Math.sin(angle) * r * 0.82,
      randRange(random, -0.028, 0.028),
    );
    const position = new THREE.Vector3(
      local.x,
      local.y * ct - local.z * st,
      local.y * st + local.z * ct,
    ).add(center);

    const core = vein.main && t < 0.16 ? 1 : (!vein.main && t < 0.1 ? 0.45 : 0);
    const returnOrder = Math.max(0, Math.min(0.82, r / (radius * 1.3)));
    result.push({
      position,
      branch: vein.main ? 0 : 1,
      branchIndex,
      t,
      core,
      returnOrder,
      size: randRange(random, 0.02, 0.046) * (core > 0.5 ? 1.15 : 1),
    });
  }
  return result;
}

export function createStarMap(options: StarMapOptions = {}): StarMapLayer {
  const count = options.count ?? 320;
  const center = new THREE.Vector3(...(options.center ?? [0, 2.6, 0]));
  const radius = options.radius ?? 1.5;
  const tilt = options.tilt ?? 18;
  const palette: StarMapPalette = { ...DEFAULT_PALETTE, ...options.palette };
  const targets = buildTargets(count, center, radius, tilt, options.seed ?? 20261221);

  const positions = new Float32Array(count * 3);
  const targetPositions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const branches = new Float32Array(count);
  const cores = new Float32Array(count);
  const returnOrders = new Float32Array(count);
  const random = createSeededRandom((options.seed ?? 20261221) + 1);

  for (let i = 0; i < count; i += 1) {
    const target = targets[i];
    targetPositions[i * 3] = target.position.x;
    targetPositions[i * 3 + 1] = target.position.y;
    targetPositions[i * 3 + 2] = target.position.z;
    seeds[i] = random();
    sizes[i] = target.size;
    branches[i] = target.branch;
    cores[i] = target.core;
    returnOrders[i] = target.returnOrder;
  }

  const geometry = new THREE.BufferGeometry();
  const sourceAttribute = new THREE.BufferAttribute(positions, 3);
  sourceAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', sourceAttribute);
  geometry.setAttribute('aTarget', new THREE.BufferAttribute(targetPositions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aBranch', new THREE.BufferAttribute(branches, 1));
  geometry.setAttribute('aCore', new THREE.BufferAttribute(cores, 1));
  geometry.setAttribute('aReturnOrder', new THREE.BufferAttribute(returnOrders, 1));
  geometry.computeBoundingSphere();

  const uniforms = {
    uCenter: { value: center.clone() },
    uForm: { value: 0 },
    uReturn: { value: 0 },
    uSpin: { value: 0 },
    uEnergy: { value: 1 },
    uDensity: { value: 1 },
    uViewportHeight: { value: 1080 },
    uFocus: { value: 8 },
    uAperture: { value: 0.35 },
    uCool: { value: new THREE.Color(palette.cool) },
    uWarm: { value: new THREE.Color(palette.warm) },
    uCore: { value: new THREE.Color(palette.core) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'star-map';
  points.frustumCulled = false;
  points.renderOrder = 6;

  // 极淡的脉络连线：把 320 颗星点读成一张图，而不只是几串亮点
  const linePositions: number[] = [];
  for (let branchIndex = 0; branchIndex < 8; branchIndex += 1) {
    const chain = targets
      .filter((target) => target.branchIndex === branchIndex)
      .sort((a, b) => a.t - b.t);
    for (let i = 0; i < chain.length - 1; i += 1) {
      const a = chain[i].position;
      const b = chain[i + 1].position;
      linePositions.push(
        a.x - center.x, a.y - center.y, a.z - center.z,
        b.x - center.x, b.y - center.y, b.z - center.z,
      );
    }
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const lineMaterial = new THREE.LineBasicMaterial({
    color: palette.cool,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.name = 'star-map-veins';
  lines.position.copy(center);
  lines.frustumCulled = false;
  lines.renderOrder = 5;
  points.add(lines);

  return {
    object: points,
    count,

    update(frame: StarMapFrame): void {
      const source = frame.sources;
      if (source && source.length >= count * 3) {
        positions.set(source.subarray(0, count * 3));
        sourceAttribute.needsUpdate = true;
      }
      uniforms.uForm.value = Math.max(0, Math.min(1, frame.form));
      uniforms.uReturn.value = Math.max(0, Math.min(1, frame.return));
      uniforms.uSpin.value = frame.spin;
      uniforms.uEnergy.value = frame.energy ?? 1;
      uniforms.uDensity.value = frame.density ?? 1;
      uniforms.uViewportHeight.value = frame.viewportHeight || 1080;
      uniforms.uFocus.value = Math.max(0.5, frame.focusDistance || 8);
      uniforms.uAperture.value = frame.aperture ?? 0.35;
      lineMaterial.opacity = 0.05 * uniforms.uForm.value;
      lines.rotation.y = -uniforms.uSpin.value * 0.6;
    },

    setPalette(next: Partial<StarMapPalette>): void {
      Object.assign(palette, next);
      uniforms.uCool.value.set(palette.cool);
      uniforms.uWarm.value.set(palette.warm);
      uniforms.uCore.value.set(palette.core);
      lineMaterial.color.set(palette.cool);
    },

    dispose(): void {
      geometry.dispose();
      material.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
    },
  };
}
