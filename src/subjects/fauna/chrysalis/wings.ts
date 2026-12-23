import * as THREE from 'three';
import { createSeededRandom } from '../../../utils/random';
import { SHELL_HALF_LENGTH, THORAX_LOCAL, shellRadius } from './geometry';

/**
 * 《化蛹》四翅：参数化翅形、翅脉网络、折拢贴壁映射与光尘槽位采样。
 *
 * 三套坐标：
 * - 成蝶局部（胸节为原点，+x 向外、+y 向上）：`position` 是展开态翅面；
 * - 湿翅皱缩态：`aCrumple`，向翅根压到 34%，带放射折痕；
 * - 壳内折拢态：`aFolded`，翅面卷贴在壳内壁（翼展沿 Y 折拢、弦向压褶 1.1 rad/单位）。
 * 光尘槽位与折拢翅面用同一个 `foldWingPoint()`，所以粒子落在哪，翅脉就长在哪。
 */

export type WingKind = 'fore' | 'hind';

export interface WingSpec {
  root: [number, number];
  /** 闭合轮廓锚点（成蝶局部坐标），经 Catmull-Rom 闭样条加密 */
  anchors: [number, number][];
  /** 主脉与分叉：二次贝塞尔 [起点, 控制点, 终点] */
  veins: [number, number][][];
  branches: [number, number][][];
  /** 折拢时沿 Y 的展布：fore 向上、hind 向下 */
  foldDir: 1 | -1;
  foldScale: number;
  /** 弦向坐标基准（翅根在弦向上的位置） */
  chordRoot: number;
  outline: [number, number][];
}

/**
 * 脉序：按修改版 Comstock-Needham 系统（鳞翅目蛱蝶科）重建，而非从翅根放射的直线。
 * 前/后翅都先由 R 与 M/Cu 主干围出长而无脉的「盘室（discal cell）」，
 * 再由盘室远端的 discocellular 横脉向外分出 R1–5 / M1–3 / CuA1–2 / 臀脉，
 * 后翅脉退化、更短更圆（heteroneurous）。同一份数据同时驱动光尘槽位与翅面着色器。
 */
const FORE_VEINS: [number, number][][] = [
  // 前缘脉 C / 亚前缘脉 Sc（沿加厚前缘）
  [[0.05, 0.105], [0.30, 0.245], [0.55, 0.295]],
  // 盘室上壁：径脉 R 主干（近翅根与下壁靠拢，向远端渐开成梭形盘室）
  [[0.05, 0.098], [0.20, 0.16], [0.33, 0.20]],
  // 盘室下壁：中脉 / 肘脉主干
  [[0.05, 0.088], [0.20, 0.105], [0.33, 0.13]],
  // 臀脉 1A+2A（沿内缘）
  [[0.05, 0.078], [0.18, 0.078], [0.30, 0.082]],
];
const FORE_BRANCHES: [number, number][][] = [
  // discocellular 横脉：略斜闭合盘室（梭形，不是方框）
  [[0.33, 0.20], [0.335, 0.165], [0.33, 0.13]],
  // R3 提前自上壁分出 → 外缘上段
  [[0.23, 0.172], [0.40, 0.205], [0.57, 0.228]],
  // R4 自上壁中段分出 → 顶角
  [[0.28, 0.186], [0.44, 0.242], [0.59, 0.272]],
  // R5 自盘室远端 → 顶角前
  [[0.33, 0.20], [0.47, 0.268], [0.57, 0.295]],
  // M1 → 外缘中上
  [[0.33, 0.18], [0.44, 0.178], [0.53, 0.185]],
  // M2 → 外缘中
  [[0.33, 0.155], [0.42, 0.138], [0.48, 0.14]],
  // M3 → 外缘下 / 臀角
  [[0.33, 0.13], [0.39, 0.085], [0.45, 0.088]],
  // CuA1 → 臀角（内缘下端）
  [[0.30, 0.118], [0.36, 0.06], [0.41, 0.052]],
];

const HIND_VEINS: [number, number][][] = [
  // 亚前缘+径脉 Sc+R1（沿前缘）
  [[0.05, -0.055], [0.22, -0.055], [0.405, -0.088]],
  // 盘室上壁：Rs 主干
  [[0.05, -0.062], [0.19, -0.085], [0.33, -0.115]],
  // 盘室下壁：M/Cu 主干
  [[0.05, -0.072], [0.17, -0.14], [0.28, -0.20]],
  // 臀脉 1A+2A（沿内缘）
  [[0.05, -0.078], [0.10, -0.22], [0.12, -0.35]],
];
const HIND_BRANCHES: [number, number][][] = [
  // discocellular 横脉：闭合盘室
  [[0.33, -0.115], [0.31, -0.16], [0.28, -0.20]],
  // Rs → 外缘上
  [[0.33, -0.115], [0.395, -0.13], [0.452, -0.15]],
  // M1 → 外缘中上
  [[0.32, -0.145], [0.39, -0.19], [0.43, -0.235]],
  // M2 → 外缘中下
  [[0.30, -0.175], [0.35, -0.24], [0.375, -0.305]],
  // M3 → 外缘下
  [[0.28, -0.20], [0.30, -0.275], [0.295, -0.355]],
  // CuA1 → 臀角
  [[0.27, -0.205], [0.24, -0.285], [0.215, -0.375]],
];

/** 后翅眼斑中心（成蝶局部）与同心环半径：0.22 / 0.15 / 0.09 / 0.06 的直径 */
export const EYESPOT_LOCAL: [number, number] = [0.3, -0.26];
export const EYESPOT_RADII = { outer: 0.11, iris: 0.075, inner: 0.045, pupil: 0.03 } as const;

function closedSpline(anchors: [number, number][], samples: number): [number, number][] {
  const curve = new THREE.CatmullRomCurve3(
    anchors.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'catmullrom',
    0.5,
  );
  const out: [number, number][] = [];
  for (let i = 0; i < samples; i++) {
    const p = curve.getPointAt(i / samples);
    out.push([p.x, p.y]);
  }
  return out;
}

/**
 * 轮廓锚点：真实蛱蝶科翅形——前翅前缘（costa）厚而拱起、顶角圆钝、外缘略内凹，
 * 后翅更短更圆、外缘带轻微波浪（scalloped）与臀角。包围盒与原版一致，折拢/光尘/取景契约不变。
 */
// 前翅：圆角三角形（前缘拱起、顶角圆钝、外缘略内凹、内缘较直、臀角明显），
// 下缘压低至 y≈0.045 与后翅前缘搭接，长宽比约 1.6，不再像细长羽毛。
const FORE_ANCHORS: [number, number][] = [
  [0.045, 0.09],
  [0.14, 0.165],
  [0.28, 0.24],
  [0.44, 0.295],
  [0.545, 0.312],
  [0.585, 0.295], // 顶角（圆钝）
  [0.58, 0.25],
  [0.55, 0.195], // 外缘略内凹
  [0.49, 0.14],
  [0.42, 0.09],
  [0.34, 0.055],
  [0.24, 0.042], // 内缘较直
  [0.14, 0.046],
  [0.05, 0.056],
];
const HIND_ANCHORS: [number, number][] = [
  [0.045, -0.06],
  [0.16, -0.056],
  [0.30, -0.062],
  [0.41, -0.078],
  [0.46, -0.108], // 外缘上圆角
  [0.455, -0.155],
  [0.435, -0.19], // 波浪：轻凹
  [0.42, -0.235],
  [0.375, -0.275], // 波浪：轻凹
  [0.34, -0.31],
  [0.275, -0.365],
  [0.20, -0.39], // 臀角
  [0.13, -0.375],
  [0.08, -0.30],
  [0.05, -0.20],
  [0.045, -0.12],
];

export const WING_SPECS: Record<WingKind, WingSpec> = {
  fore: {
    root: [0.045, 0.105],
    anchors: FORE_ANCHORS,
    veins: FORE_VEINS,
    branches: FORE_BRANCHES,
    foldDir: 1,
    foldScale: 0.55,
    chordRoot: 0.17,
    outline: closedSpline(FORE_ANCHORS, 72),
  },
  hind: {
    root: [0.045, -0.06],
    anchors: HIND_ANCHORS,
    veins: HIND_VEINS,
    branches: HIND_BRANCHES,
    foldDir: -1,
    foldScale: 0.85,
    chordRoot: -0.05,
    outline: closedSpline(HIND_ANCHORS, 72),
  },
};

/**
 * 由同一份脉序数据生成 GLSL 距离场语句，杜绝「wings.ts 与 shaders.ts 两处手抄」。
 * 主干（veins）比分支（branches）略粗：qbez 统一距离，着色器里对主干加一点宽度权重。
 */
export function buildVeinGLSL(kind: WingKind): string {
  const spec = WING_SPECS[kind];
  const fmt = (n: number) => n.toFixed(4);
  const line = (v: [number, number][], w: number) =>
    `d = min(d, qbez(p, vec2(${fmt(v[0][0])}, ${fmt(v[0][1])}), vec2(${fmt(v[1][0])}, ${fmt(v[1][1])}), vec2(${fmt(v[2][0])}, ${fmt(v[2][1])})) / ${w.toFixed(2)});`;
  return [...spec.veins.map((v) => line(v, 1.0)), ...spec.branches.map((v) => line(v, 0.82))].join('\n      ');
}

const FOLD_PHI = 0.85;

/**
 * 折拢贴壁映射：把成蝶局部的翅面点卷贴到壳内壁（返回壳局部坐标）。
 * 翼展方向（翅 x）压成沿 Y 的纵向展布，弦向（翅 y）压褶成绕壳轴的角向展布。
 */
export function foldWingPoint(kind: WingKind, x: number, y: number, target = new THREE.Vector3()): THREE.Vector3 {
  const spec = WING_SPECS[kind];
  const yf = spec.foldDir === 1
    ? 0.15 + (x - 0.045) * spec.foldScale
    : -0.01 - (x - 0.045) * spec.foldScale;
  const phi = FOLD_PHI + (y - spec.chordRoot) * 1.1;
  const r = 0.86 * shellRadius((yf + SHELL_HALF_LENGTH) / (2 * SHELL_HALF_LENGTH));
  return target.set(r * Math.sin(phi), yf, r * Math.cos(phi));
}

/** 后翅眼斑中心在壳内的落点（壳局部）——旧斑的终点 */
export function eyespotFoldedLocal(target = new THREE.Vector3()): THREE.Vector3 {
  return foldWingPoint('hind', EYESPOT_LOCAL[0], EYESPOT_LOCAL[1], target);
}

/**
 * 后翅眼斑中心在成蝶局部（相对胸节）的实时坐标，与 WING_VERT 逐字对应：
 * 折拢 aFolded → 湿皱 aCrumple → 展开 position → 绕翅根 flap。
 * 旧斑作为瞳核钉在此处，随 unfold / expand / flap 全程同步，展开后精确落在眼斑中心，
 * 不因「终点写死在折拢态」而漂移。unfold=expand=flap=0 时恒等于 SPECK_END_BFLY，
 * 因此入位弧线终点保持连续。
 */
export function eyespotCenterAt(
  unfold: number,
  expand: number,
  flap: number,
): [number, number, number] {
  const [x, y] = EYESPOT_LOCAL;
  const spec = WING_SPECS.hind;
  // 展开态 position（ShapeGeometry 的 z = 0）
  const expanded: [number, number, number] = [x, y, 0];
  // 湿翅皱缩态 aCrumple（与 buildWingGeometry 同式）
  const [rootX, rootY] = spec.root;
  const dx = x - rootX;
  const dy = y - rootY;
  const crease = Math.sin(dx * 28 + dy * 7);
  const crumple: [number, number, number] = [
    rootX + dx * 0.34 + 0.007 * crease,
    rootY + dy * 0.34 + 0.010 * Math.sin(dx * 19),
    0.028 * Math.sin(dx * 23 + dy * 9) + 0.012 * crease,
  ];
  // 壳内折拢态 aFolded（与 foldWingPoint − THORAX_LOCAL 同式）
  const f = foldWingPoint('hind', x, y);
  const folded: [number, number, number] = [
    f.x - THORAX_LOCAL[0],
    f.y - THORAX_LOCAL[1],
    f.z - THORAX_LOCAL[2],
  ];
  let e = Math.max(0, Math.min(1, expand));
  e = e * e * (3 - 2 * e);
  const u = Math.max(0, Math.min(1, unfold));
  let px = folded[0] + (crumple[0] - folded[0]) * u;
  let py = folded[1] + (crumple[1] - folded[1]) * u;
  let pz = folded[2] + (crumple[2] - folded[2]) * u;
  px += (expanded[0] - px) * e;
  py += (expanded[1] - py) * e;
  pz += (expanded[2] - pz) * e;
  const c = Math.cos(flap);
  const s = Math.sin(flap);
  const qx = px - 0.045;
  const qz = pz;
  px = 0.045 + qx * c - qz * s;
  pz = qx * s + qz * c;
  return [px, py, pz];
}

export function buildWingGeometry(kind: WingKind): THREE.BufferGeometry {
  const spec = WING_SPECS[kind];
  const shape = new THREE.Shape(spec.outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ShapeGeometry(shape, 1);
  const pos = geo.attributes.position;
  const local = new Float32Array(pos.count * 2);
  const crumple = new Float32Array(pos.count * 3);
  const folded = new Float32Array(pos.count * 3);
  const [rootX, rootY] = spec.root;
  const f = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    local[i * 2] = x;
    local[i * 2 + 1] = y;
    // 湿翅皱缩：向翅根压到 34%，放射折痕 + 轻微厚度起伏（折痕频率压低，避免读成硬纸片）
    const dx = x - rootX;
    const dy = y - rootY;
    const crease = Math.sin(dx * 28 + dy * 7);
    crumple[i * 3] = rootX + dx * 0.34 + 0.007 * crease;
    crumple[i * 3 + 1] = rootY + dy * 0.34 + 0.010 * Math.sin(dx * 19);
    crumple[i * 3 + 2] = 0.028 * Math.sin(dx * 23 + dy * 9) + 0.012 * crease;
    foldWingPoint(kind, x, y, f);
    folded[i * 3] = f.x - THORAX_LOCAL[0];
    folded[i * 3 + 1] = f.y - THORAX_LOCAL[1];
    folded[i * 3 + 2] = f.z - THORAX_LOCAL[2];
  }
  geo.setAttribute('aLocal', new THREE.Float32BufferAttribute(local, 2));
  geo.setAttribute('aCrumple', new THREE.Float32BufferAttribute(crumple, 3));
  geo.setAttribute('aFolded', new THREE.Float32BufferAttribute(folded, 3));
  return geo;
}

/** 光尘槽位：壳局部坐标 + 种类（0 脉 / 1 鳞 / 2 身体/触角/足）+ 到达顺序 */
export interface CellDustSlot {
  position: [number, number, number];
  kind: 0 | 1 | 2;
  order: number;
}

function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bezierAt(p: [number, number][], t: number): [number, number] {
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0], a * p[0][1] + b * p[1][1] + c * p[2][1]];
}

interface BodySegment {
  a: [number, number, number];
  b: [number, number, number];
  radius: number;
}

/** 蝶身槽位的采样段（成蝶局部）：腹、胸、头、两根触角、六足 */
const BODY_SEGMENTS: BodySegment[] = [
  { a: [0, -0.02, 0], b: [0, -0.2, 0], radius: 0.03 },
  { a: [0, -0.01, 0], b: [0, 0.03, 0], radius: 0.045 },
  { a: [0, 0.06, 0], b: [0, 0.095, 0.005], radius: 0.03 },
  { a: [0.016, 0.095, 0.012], b: [0.085, 0.24, 0.03], radius: 0.008 },
  { a: [-0.016, 0.095, 0.012], b: [-0.085, 0.24, 0.03], radius: 0.008 },
  { a: [0.02, -0.01, 0.02], b: [0.07, -0.12, 0.035], radius: 0.008 },
  { a: [-0.02, -0.01, 0.02], b: [-0.07, -0.12, 0.035], radius: 0.008 },
  { a: [0.02, -0.02, -0.01], b: [0.085, -0.1, -0.02], radius: 0.008 },
  { a: [-0.02, -0.02, -0.01], b: [-0.085, -0.1, -0.02], radius: 0.008 },
  { a: [0.015, -0.03, 0.02], b: [0.035, -0.16, 0.05], radius: 0.008 },
  { a: [-0.015, -0.03, 0.02], b: [-0.035, -0.16, 0.05], radius: 0.008 },
];

export function buildCellSlots(lowPower = false): CellDustSlot[] {
  const rnd = createSeededRandom(20261223);
  const out: CellDustSlot[] = [];
  const f = new THREE.Vector3();

  const wingCounts: Record<WingKind, { vein: number; scale: number }> = lowPower
    ? { fore: { vein: 56, scale: 84 }, hind: { vein: 40, scale: 60 } }
    : { fore: { vein: 112, scale: 168 }, hind: { vein: 80, scale: 120 } };

  for (const kind of ['fore', 'hind'] as WingKind[]) {
    const spec = WING_SPECS[kind];
    const allVeins = [...spec.veins, ...spec.branches];
    const counts = wingCounts[kind];
    for (let side = 1; side >= -1; side -= 2) {
      for (let i = 0; i < counts.vein; i++) {
        const vein = allVeins[Math.floor(rnd() * allVeins.length)];
        const t = 0.04 + rnd() * 0.94;
        const [x, y] = bezierAt(vein, t);
        foldWingPoint(kind, x + (rnd() - 0.5) * 0.008, y + (rnd() - 0.5) * 0.008, f);
        out.push({
          position: [f.x * side, f.y, f.z * side],
          kind: 0,
          order: 0.3 + rnd() * 0.06,
        });
      }
      let placed = 0;
      let guard = 0;
      while (placed < counts.scale && guard++ < 40000) {
        const x = 0.05 + rnd() * 0.555;
        const y = -0.42 + rnd() * 0.74;
        if (!pointInPolygon(x, y, spec.outline)) continue;
        if (kind === 'hind' && Math.hypot(x - EYESPOT_LOCAL[0], y - EYESPOT_LOCAL[1]) < 0.115) continue;
        foldWingPoint(kind, x, y, f);
        out.push({
          position: [f.x * side, f.y, f.z * side],
          kind: 1,
          order: 0.37 + rnd() * 0.07,
        });
        placed++;
      }
    }
  }

  const bodyCount = lowPower ? 120 : 240;
  for (let i = 0; i < bodyCount; i++) {
    const seg = BODY_SEGMENTS[Math.floor(rnd() * BODY_SEGMENTS.length)];
    const t = rnd();
    const a = rnd() * Math.PI * 2;
    const rr = seg.radius * Math.sqrt(rnd());
    const x = seg.a[0] + (seg.b[0] - seg.a[0]) * t + Math.cos(a) * rr;
    const y = seg.a[1] + (seg.b[1] - seg.a[1]) * t + Math.sin(a) * rr * 0.8;
    const z = seg.a[2] + (seg.b[2] - seg.a[2]) * t + Math.sin(a) * rr;
    out.push({
      position: [x + THORAX_LOCAL[0], y + THORAX_LOCAL[1], z + THORAX_LOCAL[2]],
      kind: 2,
      order: 0.4 + rnd() * 0.05,
    });
  }

  return out;
}
