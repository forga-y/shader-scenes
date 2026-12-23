import * as THREE from 'three';
import { degToRad } from '../../utils/math';
import { createSeededRandom, randRange } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 星图层（Star Map）：同一批 320 颗星点的三种状态——翅上霜晶 → 夜空星图 → 回脉暖线。
 *
 * 这个层只接收翅脉世界坐标（`sources`）、成形度、累计自转角、回收度与包络；
 * 它不认识蝴蝶，也不认识场景时间轴。星点槽位由翅脉拓扑映射而来（可传 `slots` 与
 * `segments` 指定真实翅脉拓扑与平滑连线），所以星图不是另一张图，而是翅纹被放大之后的样子。
 *
 * 全部位置在顶点着色器里按归一化进度解析求值：seek / 暂停 / 循环都落在同一帧。
 */
export interface StarMapPalette {
  cool: string;
  warm: string;
  core: string;
}

/** 星图槽位契约：由场景从主体真实翅脉采样后传入，让星图成为翅纹的放大读数 */
export interface StarMapSlot {
  position: [number, number, number];
  branch: number;
  branchIndex: number;
  t: number;
  core: number;
  returnOrder: number;
  size: number;
  /** 沿外部点亮路径的弧长顺序（0..1；大于 1 表示不在点亮路径上） */
  igniteOrder?: number;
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
  /** 由主体真实翅脉生成的槽位；传入后替代内置的抽象放射脉槽位 */
  slots?: StarMapSlot[];
  /** 星图脉络连线的世界坐标折线（每条折线一串点）；未传时按槽位 branchIndex 相邻点连线 */
  segments?: [number, number, number][][];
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
  /** 路径点亮进度 0..1（大于槽位 igniteOrder 的星与连线被点亮为暖色） */
  igniteProgress?: number;
  /** 路径点亮整体能量 0..1（默认 0，不影响未启用场景） */
  igniteEnergy?: number;
  /** 画布绘制缓冲高度（像素） */
  viewportHeight: number;
  /** 对焦距离（世界单位） */
  focusDistance: number;
  /** 散景强度 0..1 */
  aperture?: number;
  /** 脉络连线基础不透明度（内部再乘成形 / 回收包络），默认 0.065 */
  lineOpacity?: number;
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
  attribute float aIgniteOrder;

  uniform vec3 uCenter;
  uniform float uTilt;
  uniform float uForm;
  uniform float uReturn;
  uniform float uSpin;
  uniform float uEnergy;
  uniform float uDensity;
  uniform float uViewportHeight;
  uniform float uFocus;
  uniform float uAperture;
  uniform float uIgnite;
  uniform float uIgniteEnergy;
  uniform vec3 uCool;
  uniform vec3 uWarm;
  uniform vec3 uCore;

  varying float vAlpha;
  varying float vSoft;
  varying vec3 vColor;

  // 星图自转在「盘面自身平面」内进行：先逆绕 X 倾角回盘面局部 XY，自转后再倾回世界。
  // 星点与脉络连线共用这同一个函数，任何 spin / tilt 下星都钉在脉线上。
  vec3 starSlot(vec3 target) {
    vec3 rel = target - uCenter;
    float ct = cos(uTilt);
    float st = sin(uTilt);
    float lx = rel.x;
    float ly = rel.y * ct + rel.z * st;
    float lz = -rel.y * st + rel.z * ct;
    float r = length(vec2(lx, ly));
    float ang = uSpin / sqrt(max(0.85, r));
    float c = cos(ang);
    float s = sin(ang);
    float rx = lx * c - ly * s;
    float ry = lx * s + ly * c;
    return uCenter + vec3(rx, ry * ct - lz * st, ry * st + lz * ct);
  }

  void main() {
    vec3 slot = starSlot(aTarget);

    // 回收按离脉距离倒序：远的先走，近的最后回到翅心
    float ret = smoothstep(aReturnOrder, aReturnOrder + 0.18, uReturn);
    float blend = uForm * (1.0 - ret);
    vec3 world = mix(position, slot, blend);

    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    float dist = max(0.6, -mv.z);
    float lit = smoothstep(aIgniteOrder, aIgniteOrder + 0.05, uIgnite) * uIgniteEnergy * blend * step(aIgniteOrder, 1.2);
    float sizePx = aSize * (1.0 + 0.85 * lit) * uViewportHeight / dist;
    float coc = abs(1.0 / uFocus - 1.0 / dist) * uAperture * 700.0;
    float size = sizePx + coc;
    gl_PointSize = clamp(size, 1.0, 28.0);
    gl_Position = projectionMatrix * mv;

    // 能量守恒：虚化的光斑越大越暗
    float conserve = clamp(pow(sizePx / max(size, 1e-3), 1.25), 0.05, 1.0);
    float branchLift = aBranch < 0.5 ? 1.0 : 0.78;
    float bright = mix(0.34, branchLift, blend);
    bright *= 1.0 + 0.35 * aCore * blend;
    float inten = bright * uEnergy * (1.0 + 1.5 * lit);
    inten = 1.25 * inten / (1.0 + 0.62 * inten);

    float visible = step(aSeed, uDensity);
    vAlpha = inten * conserve * visible;
    vSoft = clamp(coc / max(size, 1e-3), 0.0, 1.0);
    // 火 → 星的颜色连续性：blend=0（还在灯焰里）时是火色，升上盘面冷却成冰银；被蝶点亮再转暖金
    vec3 fireTint = mix(uWarm, uCore, 0.3);
    vec3 starTint = mix(uCool, uCore, aCore * 0.28);
    vec3 baseTint = mix(fireTint, starTint, smoothstep(0.15, 0.88, blend));
    vColor = mix(baseTint, mix(uWarm, uCore, 0.35), clamp(lit, 0.0, 1.0) * 0.92);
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

const LINE_VERTEX = /* glsl */ `
  uniform vec3 uCenter;
  uniform float uTilt;
  uniform float uForm;
  uniform float uReturn;
  uniform float uSpin;
  uniform float uDensity;
  uniform float uLineOpacity;
  uniform float uIgnite;
  uniform float uIgniteEnergy;
  attribute float aIgniteOrder;
  varying float vAlpha;
  varying float vLit;

  vec3 starSlot(vec3 target) {
    vec3 rel = target - uCenter;
    float ct = cos(uTilt);
    float st = sin(uTilt);
    float lx = rel.x;
    float ly = rel.y * ct + rel.z * st;
    float lz = -rel.y * st + rel.z * ct;
    float r = length(vec2(lx, ly));
    float ang = uSpin / sqrt(max(0.85, r));
    float c = cos(ang);
    float s = sin(ang);
    float rx = lx * c - ly * s;
    float ry = lx * s + ly * c;
    return uCenter + vec3(rx, ry * ct - lz * st, ry * st + lz * ct);
  }

  void main() {
    vec3 world = starSlot(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    vLit = smoothstep(aIgniteOrder, aIgniteOrder + 0.05, uIgnite) * uIgniteEnergy * step(aIgniteOrder, 1.2);
    float baseAlpha = smoothstep(0.18, 0.96, uForm) * (1.0 - smoothstep(0.0, 0.72, uReturn)) * uDensity;
    // 星座语法：未点亮时只留极淡连线（星点自己连成脉），被蝶点亮的路段才亮起金线（路被点亮）
    vAlpha = baseAlpha * uLineOpacity + baseAlpha * vLit * 0.34 * uIgniteEnergy;
  }
`;

const LINE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uWarm;
  varying float vAlpha;
  varying float vLit;
  void main() {
    vec3 col = mix(uColor, uWarm, clamp(vLit, 0.0, 1.0));
    gl_FragColor = vec4(col, vAlpha);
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
  igniteOrder: number;
}

/**
 * 未传 `slots` 时的回退抽象槽位：8 条放射脉，整体倾斜 18°。
 * 正式场景应传入主体真实翅脉生成的 `slots` 与 `segments`。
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
      igniteOrder: 2,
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
  const targets: TargetPoint[] = options.slots && options.slots.length === count
    ? options.slots.map((slot) => ({
        position: new THREE.Vector3(...slot.position),
        branch: slot.branch,
        branchIndex: slot.branchIndex,
        t: slot.t,
        core: slot.core,
        returnOrder: slot.returnOrder,
        size: slot.size,
        igniteOrder: slot.igniteOrder ?? 2,
      }))
    : buildTargets(count, center, radius, tilt, options.seed ?? 20261221);

  const positions = new Float32Array(count * 3);
  const targetPositions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const branches = new Float32Array(count);
  const cores = new Float32Array(count);
  const returnOrders = new Float32Array(count);
  const igniteOrders = new Float32Array(count);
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
    igniteOrders[i] = target.igniteOrder;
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
  geometry.setAttribute('aIgniteOrder', new THREE.BufferAttribute(igniteOrders, 1));
  geometry.computeBoundingSphere();

  const uniforms = {
    uCenter: { value: center.clone() },
    uTilt: { value: degToRad(options.tilt ?? 18) },
    uForm: { value: 0 },
    uReturn: { value: 0 },
    uSpin: { value: 0 },
    uEnergy: { value: 1 },
    uDensity: { value: 1 },
    uViewportHeight: { value: 1080 },
    uFocus: { value: 8 },
    uAperture: { value: 0.35 },
    uIgnite: { value: 0 },
    uIgniteEnergy: { value: 0 },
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

  // 极淡的脉络连线：优先使用外部给定的平滑脉折线；线段与星点共用同一自转与成形/回收包络
  const linePositions: number[] = [];
  if (options.segments && options.segments.length > 0) {
    for (const polyline of options.segments) {
      for (let i = 0; i < polyline.length - 1; i += 1) {
        const a = polyline[i];
        const b = polyline[i + 1];
        linePositions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
  } else {
    const branchIndices = Array.from(new Set(targets.map((target) => target.branchIndex)));
    for (const branchIndex of branchIndices) {
      const chain = targets
        .filter((target) => target.branchIndex === branchIndex)
        .sort((a, b) => a.t - b.t);
      for (let i = 0; i < chain.length - 1; i += 1) {
        const a = chain[i].position;
        const b = chain[i + 1].position;
        linePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const lineIgnite = new Float32Array(linePositions.length / 3);
  for (let i = 0; i < lineIgnite.length; i += 1) {
    const x = linePositions[i * 3];
    const y = linePositions[i * 3 + 1];
    const z = linePositions[i * 3 + 2];
    let best = Infinity;
    let ord = 2;
    for (const tg of targets) {
      const dx = tg.position.x - x;
      const dy = tg.position.y - y;
      const dz = tg.position.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) { best = d2; ord = tg.igniteOrder; }
    }
    lineIgnite[i] = ord;
  }
  lineGeometry.setAttribute('aIgniteOrder', new THREE.BufferAttribute(lineIgnite, 1));
  const lineUniforms = {
    uCenter: uniforms.uCenter,
    uTilt: uniforms.uTilt,
    uForm: uniforms.uForm,
    uReturn: uniforms.uReturn,
    uSpin: uniforms.uSpin,
    uDensity: uniforms.uDensity,
    uLineOpacity: { value: 0.065 },
    uIgnite: uniforms.uIgnite,
    uIgniteEnergy: uniforms.uIgniteEnergy,
    uColor: { value: new THREE.Color(palette.cool) },
    uWarm: uniforms.uWarm,
  };
  const lineMaterial = new THREE.ShaderMaterial({
    uniforms: lineUniforms,
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.name = 'star-map-veins';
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
      lineUniforms.uLineOpacity.value = frame.lineOpacity ?? 0.065;
      uniforms.uIgnite.value = frame.igniteProgress ?? 0;
      uniforms.uIgniteEnergy.value = frame.igniteEnergy ?? 0;
    },

    setPalette(next: Partial<StarMapPalette>): void {
      Object.assign(palette, next);
      uniforms.uCool.value.set(palette.cool);
      uniforms.uWarm.value.set(palette.warm);
      uniforms.uCore.value.set(palette.core);
      lineUniforms.uColor.value.set(palette.cool);
    },

    dispose(): void {
      geometry.dispose();
      material.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
    },
  };
}
