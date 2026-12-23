import * as THREE from 'three';
import { smoothstep } from '../../../utils/math';

/**
 * 《化蛹》形体数据：蛹壳剖面、虫影 / 新幼虫脊柱、丝、叶背与全部空间锚点。
 *
 * 坐标约定：壳内物体一律用「壳局部坐标」——原点在蛹中心，Y 轴沿蛹长
 * （局部 y ∈ [-0.6, 0.6] 即世界 y ∈ [0.85, 2.05]），壳最大半径 0.28。
 * 壳根节点带 8° 倾角，所以壳内所有东西挂在同一个壳根下，随倾角一起转。
 */

export const SHELL_CENTER: [number, number, number] = [0, 1.45, 0];
export const SHELL_TILT_DEG = 8;
export const SHELL_HALF_LENGTH = 0.6;
export const SHELL_MAX_RADIUS = 0.28;
/** 成蝶胸节在壳内的位置（壳局部）：翅折拢坐标都相对它定义 */
export const THORAX_LOCAL: [number, number, number] = [0, 0.05, 0];
/** 旧斑在腹中的起点（壳局部）；世界 y = 1.00 */
export const SPECK_START: [number, number, number] = [0.03, -0.45, 0.03];
/** 叶背所在深度与丝垫、卵点 */
export const LEAF_Z = -0.7;
export const SILK_PAD: [number, number, number] = [0.05, 2.3, -0.7];
export const EGG_POS: [number, number, number] = [-0.52, 2.02, -0.66];
/** 胸背 Y 形缝：沿 +z 面从缝交点向上到壳顶 */
export const SEAM_BASE_Y = -0.06;
export const SEAM_TOP_Y = 0.54;
/** 4 处翅原基（壳局部，胸节内 x ±0.085，y 0.10–0.30，z ±0.10） */
export const PRIMORDIA_POSITIONS: [number, number, number][] = [
  [0.085, 0.11, 0.1],
  [-0.085, 0.11, 0.1],
  [0.085, 0.29, 0.1],
  [-0.085, 0.29, 0.1],
];
export const PRIMORDIA_RADIUS = 0.03;

/** 蛹壳旋转剖面：5 节腹环的纺锤形，t=0 底端 → t=1 顶端 */
export function shellRadius(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  const base = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.82)), 0.72);
  const bulge = 1 + 0.05 * Math.sin(u * Math.PI * 10) * Math.sin(u * Math.PI);
  return SHELL_MAX_RADIUS * base * bulge;
}

/** 壳顶世界坐标（带 8° 倾角），用于悬丝收口 */
export function shellTopWorld(): THREE.Vector3 {
  const a = (SHELL_TILT_DEG * Math.PI) / 180;
  return new THREE.Vector3(
    SHELL_CENTER[0] - Math.sin(a) * SHELL_HALF_LENGTH,
    SHELL_CENTER[1] + Math.cos(a) * SHELL_HALF_LENGTH,
    SHELL_CENTER[2],
  );
}

/** 壳的旋转剖面几何；scale 用于内壁薄层（0.94） */
export function buildShellGeometry(scale = 1, rings = 64, radial = 48): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    pts.push(new THREE.Vector2(Math.max(0.0005, shellRadius(t) * scale), -SHELL_HALF_LENGTH + 2 * SHELL_HALF_LENGTH * t));
  }
  const g = new THREE.LatheGeometry(pts, radial);
  g.computeVertexNormals();
  return g;
}

export interface SweptTubeSpec {
  points: THREE.Vector3[];
  radius: (s: number) => number;
  rings?: number;
  sides?: number;
  tension?: number;
}

/**
 * 沿样条扫掠的变径圆管：输出 position / normal / aArc（0 起点 → 1 终点）。
 * 环面用平行输运帧（Frenet），弯管不会在拐点扭结；绕序保证法线朝外。
 */
export function buildSweptTube(spec: SweptTubeSpec): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(spec.points, false, 'catmullrom', spec.tension ?? 0.5);
  const rings = spec.rings ?? Math.max(16, spec.points.length * 8);
  const sides = spec.sides ?? 10;
  const frames = curve.computeFrenetFrames(rings, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const arcs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    curve.getPointAt(s, p);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const r = spec.radius(s);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const nx = n.x * cx + b.x * sx;
      const ny = n.y * cx + b.y * sx;
      const nz = n.z * cx + b.z * sx;
      positions.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      normals.push(nx, ny, nz);
      arcs.push(s);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('aArc', new THREE.Float32BufferAttribute(arcs, 1));
  g.setIndex(indices);
  return g;
}

/** 虫影脊柱：s=0 尾端 → s=1 头部，蜷成开口朝右的 C 形环（壳局部） */
export function grubSpine(s: number, target = new THREE.Vector3()): THREE.Vector3 {
  const th = -2.15 + s * 4.35;
  const r = 0.155 + 0.018 * Math.sin(s * Math.PI);
  return target.set(
    0.02 + Math.cos(th) * r,
    -0.02 + Math.sin(th) * r * 1.75,
    0.035 * Math.sin(s * Math.PI * 2),
  );
}

/** 蜷曲虫影：头、胸 3 节、腹 8 节用环状隆起表示，尾端收细、头部略膨大 */
export function buildGrubGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) pts.push(grubSpine(i / 24));
  return buildSweptTube({
    points: pts,
    rings: 96,
    sides: 12,
    radius: (s) => {
      const tail = 0.34 + 0.66 * smoothstep(0, 0.16, s);
      const head = 1 + 0.24 * smoothstep(0.84, 0.97, s) - 0.32 * smoothstep(0.97, 1, s);
      const seg = 1 + 0.085 * Math.sin(s * Math.PI * 2 * 8);
      return 0.082 * tail * head * seg;
    },
  });
}

/** 新幼虫：沿旧丝挂下的 J 形（壳局部），s=0 挂点 → s=1 尾端 */
export function buildLarvaGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(0, 0.6, 0),
    new THREE.Vector3(0.004, 0.53, 0.002),
    new THREE.Vector3(0.0, 0.46, 0.0),
    new THREE.Vector3(-0.012, 0.4, 0.0),
    new THREE.Vector3(-0.03, 0.35, 0.0),
    new THREE.Vector3(-0.046, 0.33, 0.0),
  ];
  return buildSweptTube({
    points: pts,
    rings: 56,
    sides: 10,
    radius: (s) => {
      const tail = 0.42 + 0.58 * smoothstep(0, 0.18, s);
      const head = 1 + 0.2 * smoothstep(0.86, 0.98, s) - 0.28 * smoothstep(0.98, 1, s);
      const seg = 1 + 0.08 * Math.sin(s * Math.PI * 2 * 8);
      return 0.038 * tail * head * seg;
    },
  });
}

/** 悬丝：从叶背丝垫到壳顶的极细丝 */
export function buildSilkThreadGeometry(): THREE.BufferGeometry {
  const top = shellTopWorld();
  const pad = new THREE.Vector3(...SILK_PAD);
  const mid = pad.clone().lerp(top, 0.5).add(new THREE.Vector3(0.01, 0.015, -0.02));
  return buildSweptTube({
    points: [pad, pad.clone().lerp(top, 0.35), mid, top],
    rings: 24,
    sides: 6,
    radius: () => 0.004,
  });
}

/** 叶背主脉方向（与 LEAF_FRAG 的 dir 一致） */
export const LEAF_DIR: [number, number] = [0.86, 0.5];

/**
 * 叶背：沿主脉方向展开的卵状披针叶（世界坐标，局部 xy = position.xy）。
 * 长轴沿 LEAF_DIR（与叶脉着色器同向），最宽处约在叶基起 41%，两端收尖；
 * 附带 aMargin（1−|v|，叶缘 0 / 主脉 1）供片元沿真实叶缘渐隐，杜绝方形硬边。
 */
export function buildLeafGeometry(alongSegs = 64, acrossSegs = 24): THREE.BufferGeometry {
  const dl = Math.hypot(LEAF_DIR[0], LEAF_DIR[1]);
  const dx = LEAF_DIR[0] / dl;
  const dy = LEAF_DIR[1] / dl;
  const nx = -dy;
  const ny = dx;
  const halfLength = 4.2;
  const maxHalfWidth = 2.6;
  const positions: number[] = [];
  const margins: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= alongSegs; i++) {
    const t = i / alongSegs; // 0 叶基 → 1 叶尖
    const s = t * 2 - 1; // -1 → 1
    const along = s * halfLength;
    // 卵状叶廓：sin(π·t^0.78) 让最宽点偏向叶基，两端自然收尖
    const w = maxHalfWidth * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.78))), 0.85);
    // 主脉自然弯曲（与 LEAF_FRAG 的 curve 同式，几何中脉与着色中脉对齐）
    const curve = 0.11 * Math.sin(along * 1.25 + 0.4) + 0.04 * Math.sin(along * 3.1);
    for (let j = 0; j <= acrossSegs; j++) {
      const v = (j / acrossSegs) * 2 - 1; // -1 一边 → +1 另一边
      const across = curve + v * w;
      positions.push(dx * along + nx * across, dy * along + ny * across, 0);
      margins.push(1 - Math.abs(v));
    }
  }
  const stride = acrossSegs + 1;
  for (let i = 0; i < alongSegs; i++) {
    for (let j = 0; j < acrossSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aMargin', new THREE.Float32BufferAttribute(margins, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
