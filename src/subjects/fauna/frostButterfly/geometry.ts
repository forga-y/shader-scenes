import * as THREE from 'three';

/** 翅别：前翅长而上扬，后翅短而圆。 */
export type WingKind = 'fore' | 'hind';
/** 左右：1 为右翅，-1 为左翅（镜像由 side 完成，不用负缩放）。 */
export type WingSide = 1 | -1;

interface WingShape {
  angleStart: number;
  angleEnd: number;
  length: number;
  cup: number;
}

const WING_SHAPES: Record<WingKind, WingShape> = {
  fore: { angleStart: -0.3, angleEnd: 1.12, length: 0.6, cup: 0.055 },
  hind: { angleStart: -1.2, angleEnd: -0.06, length: 0.45, cup: 0.04 },
};

/**
 * 翅面参数化：u 从翅根到翅缘，v 从后缘到前缘。
 * 这里给出的是翅根局部坐标；左右侧由 side 镜像，z 是薄蜡膜的轻微杯曲。
 */
export function wingPoint(
  side: WingSide,
  kind: WingKind,
  u: number,
  v: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const shape = WING_SHAPES[kind];
  const uu = Math.max(0, Math.min(1, u));
  const vv = Math.max(0, Math.min(1, v));
  const angle = shape.angleStart + (shape.angleEnd - shape.angleStart) * vv;
  const envelope = 0.38 + 0.62 * Math.sin(Math.PI * Math.pow(vv, 0.78));
  const leadBias = kind === 'fore' ? 0.72 + 0.38 * vv : 0.96 + 0.04 * vv;
  const radius = shape.length * envelope * leadBias * uu;
  const cup = shape.cup * Math.sin(Math.PI * uu) * (0.55 + 0.45 * Math.sin(Math.PI * vv));
  return target.set(side * radius * Math.cos(angle), radius * Math.sin(angle), side * cup);
}

/** 一条翅脉上的采样点：u 是离翅根的归一化距离，v 是脉在翅面上的位置。 */
export interface VeinPoint {
  u: number;
  v: number;
}

export interface VeinPath {
  /** 主干 / 侧支；主干用于旧暖线，侧支用于霜晶与星图拓扑。 */
  main: boolean;
  points: VeinPoint[];
}

/**
 * 翅脉网络：一条主干 + 六条侧支。主干从翅根到翅尖，侧支逐级变细。
 * 星图的 2 主干 + 6 侧支拓扑就来自这里，不是另外画的一张图。
 */
export function wingVeins(kind: WingKind): VeinPath[] {
  const paths: VeinPath[] = [];
  const main: VeinPoint[] = [];
  for (let i = 0; i <= 14; i += 1) {
    const u = 0.04 + 0.92 * (i / 14);
    main.push({ u, v: kind === 'fore' ? 0.52 : 0.48 });
  }
  paths.push({ main: true, points: main });

  const branches = kind === 'fore'
    ? [
        { at: 0.22, to: 0.15, reach: 0.74 },
        { at: 0.34, to: 0.86, reach: 0.8 },
        { at: 0.48, to: 0.22, reach: 0.86 },
        { at: 0.58, to: 0.78, reach: 0.9 },
        { at: 0.72, to: 0.34, reach: 0.92 },
        { at: 0.8, to: 0.68, reach: 0.94 },
      ]
    : [
        { at: 0.2, to: 0.18, reach: 0.72 },
        { at: 0.32, to: 0.82, reach: 0.78 },
        { at: 0.46, to: 0.26, reach: 0.84 },
        { at: 0.58, to: 0.74, reach: 0.88 },
        { at: 0.7, to: 0.36, reach: 0.9 },
        { at: 0.78, to: 0.64, reach: 0.92 },
      ];

  const center = kind === 'fore' ? 0.52 : 0.48;
  for (const branch of branches) {
    const points: VeinPoint[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const s = i / 10;
      points.push({
        u: branch.at + (branch.reach - branch.at) * s,
        v: center + (branch.to - center) * Math.pow(s, 0.82),
      });
    }
    paths.push({ main: false, points });
  }
  return paths;
}

/** 生成一张翅膜：有真实杯曲与脉处厚度感的半透明网格，而不是 alpha 贴纸。 */
export function createWingGeometry(side: WingSide, kind: WingKind): THREE.BufferGeometry {
  const radialSegments = 22;
  const angularSegments = 18;
  const positions: number[] = [];
  const uvs: number[] = [];
  const aU: number[] = [];
  const aV: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();

  const root = wingPoint(side, kind, 0, 0.5, point);
  positions.push(root.x, root.y, root.z);
  uvs.push(0.5, 0.5);
  aU.push(0);
  aV.push(0.5);

  for (let i = 1; i <= radialSegments; i += 1) {
    const u = i / radialSegments;
    for (let j = 0; j <= angularSegments; j += 1) {
      const v = j / angularSegments;
      wingPoint(side, kind, u, v, point);
      positions.push(point.x, point.y, point.z);
      uvs.push(v, u);
      aU.push(u);
      aV.push(v);
    }
  }

  const stride = angularSegments + 1;
  for (let j = 0; j < angularSegments; j += 1) {
    indices.push(0, 1 + j, 1 + j + 1);
  }
  for (let i = 1; i < radialSegments; i += 1) {
    const base = 1 + (i - 1) * stride;
    const next = base + stride;
    for (let j = 0; j < angularSegments; j += 1) {
      indices.push(base + j, next + j, base + j + 1);
      indices.push(base + j + 1, next + j, next + j + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geometry.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 把翅脉展开成线段的端点数组（供 LineSegments 使用）。 */
export function createVeinSegments(side: WingSide, kind: WingKind): Float32Array {
  const data: number[] = [];
  const point = new THREE.Vector3();
  for (const path of wingVeins(kind)) {
    for (let i = 0; i < path.points.length - 1; i += 1) {
      const a = path.points[i];
      const b = path.points[i + 1];
      wingPoint(side, kind, a.u, a.v, point);
      data.push(point.x, point.y, point.z);
      wingPoint(side, kind, b.u, b.v, point);
      data.push(point.x, point.y, point.z);
    }
  }
  return new Float32Array(data);
}

/** 主干曲线（旧暖线沿它走，回收时星也沿它回到翅心）。 */
export function mainVeinCurve(side: WingSide, kind: WingKind): THREE.CatmullRomCurve3 {
  const path = wingVeins(kind)[0];
  const points = path.points.map((p) => wingPoint(side, kind, p.u, p.v));
  return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4);
}
