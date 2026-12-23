import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 细胞光尘：同一批固定数量的粒子，按归一化进度解析走完
 * 「贴附源分布 → 漩涡 → 沿槽位归位 → 随能量衰减」四段。
 *
 * 每粒带固定槽位（位置 + 种类 + 到达顺序）、源位置、释放阈值与种子；
 * 顶点着色器一次插值到位，没有状态、没有实时随机，暂停 / 回帧 / 循环必得同一帧。
 * 不回收：本作里材料变成了蝶，随 `energy` 衰减离场；加法混合、不写深度、按投影面积定尺寸。
 */
export interface CellDustSlot {
  /** 槽位世界 / 局部坐标（由调用方决定坐标空间） */
  position: [number, number, number];
  /** 0 脉槽（冷银）/ 1 鳞槽（暖乳白）/ 2 身体槽 */
  kind: 0 | 1 | 2;
  /** 到达顺序 0..1（先脉后鳞，再身体） */
  order: number;
}

export interface CellDustSwirl {
  /** 漩涡中心（与槽位同一坐标空间） */
  center: [number, number, number];
  /** 内半径 / 外半径（内快外慢：半径由种子决定，角速度随半径略减） */
  radius: [number, number];
  /** 沿 y 的抬升范围 */
  rise: number;
  /** 基础角速度（rad / 进度单位） */
  spin: number;
}

export interface CellDustPalette {
  vein: string;
  scale: string;
  body: string;
}

export interface CellDustOptions {
  slots: CellDustSlot[];
  /** 源分布（粒子释放前贴附的位置），长度 = slots.length * 3 */
  source: Float32Array;
  /** 每粒释放阈值（进度 0..1） */
  release: Float32Array;
  swirl: CellDustSwirl;
  palette: CellDustPalette;
  /** 粒子世界尺寸（默认 0.0062） */
  size?: number;
  /** 漩涡转速倍率（reduced-motion 传 0.4） */
  swirlRate?: number;
  seed?: number;
  name?: string;
}

export interface CellDustFrame {
  progress: number;
  /** 整体亮度倍率（离场时衰减到 0） */
  energy?: number;
  /** 绘制缓冲高度（像素），用于世界尺寸 → 像素尺寸 */
  pixelHeight: number;
  /** 当前相机（取 fov 计算像素 / 世界单位） */
  camera?: THREE.PerspectiveCamera;
}

export interface CellDustLayer extends Omit<EffectLayer<THREE.Points>, 'update'> {
  update(frame: CellDustFrame): void;
  setPalette(palette: CellDustPalette): void;
  /** 按固定序号裁剪粒子数（不闪烁）：1 = 全量 */
  setDensity(density: number): void;
  /**
   * 指针轻拂（与槽位同一坐标空间）：已释放的粒子被轻轻拢向该点并略提亮。
   * `point = null` 或 `amount = 0` 关闭；只叠加位移 / 亮度，不改变任何时间轴量。
   */
  setPointer(point: THREE.Vector3 | null, amount: number): void;
  readonly count: number;
}

const CELL_DUST_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aSlot;
  attribute float aRelease;
  attribute float aOrder;
  attribute float aKind;
  attribute float aSeed;
  attribute float aSize;
  attribute float aRank;
  uniform float uP;
  uniform float uEnergy;
  uniform float uDensity;
  uniform float uPxPerUnit;
  uniform float uSize;
  uniform float uSwirlRate;
  uniform float uSpin;
  uniform vec3 uCenter;
  uniform vec2 uRadius;
  uniform float uRise;
  uniform vec3 uVein;
  uniform vec3 uScale;
  uniform vec3 uBody;
  uniform vec3 uPointer;
  uniform float uPointerAmt;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (aRank > uDensity) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }
    float rel = smoothstep(aRelease, aRelease + 0.06, uP);
    float arr = smoothstep(aOrder, aOrder + 0.07, uP);
    float r = mix(uRadius.x, uRadius.y, fract(aSeed * 7.31));
    float a = aSeed * 6.2831 + uP * uSpin * uSwirlRate * (0.4 + 0.6 * fract(aSeed * 3.7));
    vec3 swirl = vec3(
      uCenter.x + cos(a) * r,
      uCenter.y + 0.05 + uRise * fract(aSeed * 13.7) + 0.02 * sin(uP * 40.0 + aSeed * 20.0),
      uCenter.z + sin(a) * r
    );
    vec3 p = mix(aStart, swirl, rel);
    p = mix(p, aSlot, arr);
    // 指针轻拂：只拢「已成形」的粒子，归位后（arr→1）的鳞槽基本不动，像被指尖拨了一下
    float formed = smoothstep(0.02, 0.10, rel);
    vec3 toPointer = uPointer - p;
    float pd = length(toPointer);
    float gather = uPointerAmt * formed * (1.0 - 0.7 * arr) * smoothstep(0.42, 0.05, pd);
    p += toPointer * gather * 0.55;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // 未成形粒：颜色与 alpha 同乘 formed，释放前不可见
    float worldSize = uSize * aSize * (1.0 + 0.45 * (1.0 - arr)) * (1.0 + 0.35 * gather);
    gl_PointSize = max(1.6, worldSize * uPxPerUnit / max(0.1, -mv.z));
    vAlpha = formed * (0.34 + 0.62 * arr) * uEnergy * (1.0 + 0.5 * gather);
    vec3 c = aKind < 0.5 ? uVein : (aKind < 1.5 ? uScale : uBody);
    vColor = c * formed;
  }
`;

const CELL_DUST_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.08, d);
    gl_FragColor = vec4(vColor * a * vAlpha * 1.45, a * vAlpha * 0.5);
  }
`;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCellDust(options: CellDustOptions): CellDustLayer {
  const slots = options.slots;
  const count = slots.length;
  const rnd = seeded(options.seed ?? 20261223);
  const aSlot = new Float32Array(count * 3);
  const aOrder = new Float32Array(count);
  const aKind = new Float32Array(count);
  const aSeed = new Float32Array(count);
  const aSize = new Float32Array(count);
  const aRank = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    aSlot[i * 3] = slot.position[0];
    aSlot[i * 3 + 1] = slot.position[1];
    aSlot[i * 3 + 2] = slot.position[2];
    aOrder[i] = slot.order;
    aKind[i] = slot.kind;
    aSeed[i] = rnd();
    aSize[i] = 1.0 + rnd() * 1.4;
    aRank[i] = i / count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(options.source, 3));
  geo.setAttribute('aRelease', new THREE.BufferAttribute(options.release, 1));
  geo.setAttribute('aSlot', new THREE.BufferAttribute(aSlot, 3));
  geo.setAttribute('aOrder', new THREE.BufferAttribute(aOrder, 1));
  geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aRank', new THREE.BufferAttribute(aRank, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.5);

  const mat = new THREE.ShaderMaterial({
    vertexShader: CELL_DUST_VERT,
    fragmentShader: CELL_DUST_FRAG,
    uniforms: {
      uP: { value: 0 },
      uEnergy: { value: 1 },
      uDensity: { value: 1 },
      uPxPerUnit: { value: 1000 },
      uSize: { value: options.size ?? 0.0062 },
      uSwirlRate: { value: options.swirlRate ?? 1 },
      uSpin: { value: options.swirl.spin },
      uCenter: { value: new THREE.Vector3(...options.swirl.center) },
      uRadius: { value: new THREE.Vector2(...options.swirl.radius) },
      uRise: { value: options.swirl.rise },
      uVein: { value: new THREE.Color(options.palette.vein) },
      uScale: { value: new THREE.Color(options.palette.scale) },
      uBody: { value: new THREE.Color(options.palette.body) },
      uPointer: { value: new THREE.Vector3() },
      uPointerAmt: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;

  return {
    object: points,
    count,
    update(frame) {
      const u = mat.uniforms;
      u.uP.value = frame.progress;
      u.uEnergy.value = frame.energy ?? 1;
      const fov = frame.camera ? frame.camera.fov : 35;
      u.uPxPerUnit.value = frame.pixelHeight / (2 * Math.tan((fov * Math.PI) / 360));
    },
    setPalette(palette) {
      mat.uniforms.uVein.value.set(palette.vein);
      mat.uniforms.uScale.value.set(palette.scale);
      mat.uniforms.uBody.value.set(palette.body);
    },
    setDensity(density) {
      mat.uniforms.uDensity.value = Math.max(0, Math.min(1, density));
    },
    setPointer(point, amount) {
      const amt = point ? Math.max(0, Math.min(1, amount)) : 0;
      mat.uniforms.uPointerAmt.value = amt;
      if (point && amt > 0) mat.uniforms.uPointer.value.copy(point);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
