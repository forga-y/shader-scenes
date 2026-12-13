import * as THREE from 'three';

/**
 * 花瓣曲面参数模型（与物种无关）。
 *
 * 设计目标：把“花瓣长什么样”从物种枚举中解放出来，改成一条连续的参数族。
 * 牡丹、莲、玫瑰、梅只需要给出不同的参数组合，而不是在代码里写 `if (species === 'peony')`。
 *
 * 参数域：u ∈ [-1, 1] 为横向宽度参数，v ∈ [0, 1] 为花爪到瓣尖参数。
 * 局部坐标：+Y 指向瓣尖，+Z 为花瓣内侧（近轴面）法向，枢轴固定在基部花爪 (0, 0, 0)。
 *
 * 参数分成三组：
 * 1. 轮廓 Outline —— 决定剪影；
 * 2. 曲率 Curvature —— 决定体积；
 * 3. 瓣缘 Margin —— 决定“不完美的自然感”，但只允许低频，避免锯齿。
 */
export interface PetalProfile {
  /** 最大宽度（世界单位） */
  width: number;
  /** 花爪到瓣尖的长度（世界单位） */
  length: number;

  // ---- 轮廓 Outline ----
  /** 花爪相对宽度（0–1）：基部收窄程度 */
  clawWidth: number;
  /** 最宽处所在的纵向位置（0–1） */
  bellyPosition: number;
  /** 由花爪展开到最宽处的曲线指数；越大越晚展开 */
  bellySharpness: number;
  /**
   * 从最宽处到瓣尖的收分比例（0–0.9）。
   * 注意：**不能收到 0**。真实花瓣的瓣尖是一段宽弧而不是一个尖点；
   * 宽度归零会让网格最后一行退化成一点，法线失效，瓣尖读成折纸。
   */
  apexTaper: number;
  /** 瓣尖两侧肩部下垂量（0–0.5）：决定顶缘是平弧还是圆肩 */
  shoulder: number;
  /** 肩部曲线指数；越大肩角越方，越小越接近椭圆 */
  shoulderPower: number;

  // ---- 瓣缘 Margin ----
  /** 瓣尖缺刻数量（0–3） */
  notchCount: number;
  /** 缺刻深度（相对长度） */
  notchDepth: number;
  /** 瓣缘低频不规则起伏幅度（相对长度） */
  marginWave: number;
  /** 瓣缘起伏频率（横跨整个宽度的周期数，建议 ≤ 2.5） */
  marginWaveFreq: number;
  /** 左右不对称偏斜（相对半宽） */
  asymmetry: number;

  // ---- 曲率 Curvature ----
  /** 纵向勺状内凹深度 */
  cupDepth: number;
  /** 内凹向两侧衰减比例（0–1） */
  cupBias: number;
  /** 横向卷边 */
  edgeCurl: number;
  /** 瓣尖外翻 */
  tipRecurve: number;
  /** 低频起伏幅度 */
  ruffleAmp: number;
  /** 低频起伏频率（横跨整个宽度的周期数，建议 ≤ 3） */
  ruffleFreq: number;
  /** 沿长度的扭转（让花瓣像手揉过一样微微螺旋） */
  twist: number;
  /** 随机相位，用于让每片花瓣的起伏不同 */
  phase: number;
}

export const DEFAULT_PETAL_PROFILE: PetalProfile = {
  width: 1,
  length: 1,
  clawWidth: 0.14,
  bellyPosition: 0.66,
  bellySharpness: 0.72,
  apexTaper: 0.16,
  shoulder: 0.22,
  shoulderPower: 2.6,
  notchCount: 2,
  notchDepth: 0.05,
  marginWave: 0.02,
  marginWaveFreq: 1.4,
  asymmetry: 0.04,
  cupDepth: 0.25,
  cupBias: 0.32,
  edgeCurl: 0.18,
  tipRecurve: 0.05,
  ruffleAmp: 0.03,
  ruffleFreq: 1.6,
  twist: 0,
  phase: 0,
};

/** 合并部分参数，得到一份完整可用的花瓣定义 */
export function createPetalProfile(overrides: Partial<PetalProfile>): PetalProfile {
  return { ...DEFAULT_PETAL_PROFILE, ...overrides };
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/**
 * 缺刻中心：在瓣尖上按固定但随相位漂移的位置分布，
 * 用高斯凹陷而不是正弦，保证缺刻是“柔和的凹口”而不是连续波浪。
 */
function notchCenter(index: number, count: number, phase: number): number {
  if (count <= 1) return 0.18 * Math.sin(phase * 1.7);
  const spread = 0.62;
  const base = (index / (count - 1) - 0.5) * spread * 2;
  return base + 0.09 * Math.sin(phase * 2.3 + index * 1.9);
}

const _p0 = new THREE.Vector3();
const _pu = new THREE.Vector3();
const _pv = new THREE.Vector3();
const _du = new THREE.Vector3();
const _dv = new THREE.Vector3();

/**
 * 求解花瓣局部曲面坐标。
 *
 * 关键约束：所有瓣缘位移都只使用低频正弦与高斯缺刻，
 * 任何高于 ~3 个周期的成分都会在轮廓上产生锯齿，因此这里刻意不提供。
 */
export function evaluatePetalPoint(
  u: number,
  v: number,
  profile: PetalProfile,
  out: THREE.Vector3,
): THREE.Vector3 {
  const absU = Math.abs(u);

  // 1. 轮廓：花爪 → 最宽处 → 瓣尖轻微收分。
  // 刻意不把宽度收口到零：瓣尖是一条宽弧，最后一行网格必须保持非退化。
  const belly = Math.max(0.05, Math.min(0.95, profile.bellyPosition));
  const rise = Math.pow(Math.sin(Math.min(1, v / belly) * Math.PI * 0.5), profile.bellySharpness);
  const taper = 1 - profile.apexTaper * Math.pow(smoothstep(belly, 1, v), 2);
  const outline = (profile.clawWidth + (1 - profile.clawWidth) * rise) * taper;
  const halfWidth = profile.width * 0.5 * outline;

  const skew = profile.asymmetry * Math.sin(v * Math.PI * 0.9 + profile.phase);
  const x = (u + skew * v) * halfWidth;

  // 2. 瓣缘：只在靠近瓣尖的区域生效，幅度随 v 平滑升起
  const marginWeight = smoothstep(0.5, 1.0, v);
  let margin = 1 + profile.marginWave * Math.sin(u * Math.PI * profile.marginWaveFreq + profile.phase);
  if (profile.notchCount > 0 && profile.notchDepth > 0) {
    for (let i = 0; i < profile.notchCount; i++) {
      const center = notchCenter(i, profile.notchCount, profile.phase);
      const d = (u - center) / 0.16;
      margin -= profile.notchDepth * Math.exp(-d * d);
    }
  }
  // 顶缘是一段圆肩弧：中央最高，两侧肩部下垂
  const crownArc = 1 - profile.shoulder * Math.pow(absU, profile.shoulderPower);
  const y = v * profile.length * crownArc * (1 + (margin - 1) * marginWeight);

  // 3. 曲率：纵向勺 + 横向卷边 + 瓣尖外翻 + 低频起伏 + 扭转
  const longitudinalCup =
    profile.cupDepth * Math.sin(v * Math.PI * 0.92) * (1 - profile.cupBias * u * u);
  const transverseCurl = -profile.edgeCurl * Math.pow(absU, 2.15) * Math.sin(v * Math.PI);
  const recurve = profile.tipRecurve * Math.pow(smoothstep(0.25, 1, v), 2.2);

  const edgeWeight = Math.pow(v, 1.45) * (0.28 + 0.72 * Math.sin(absU * Math.PI * 0.5));
  const ruffle =
    profile.ruffleAmp *
    edgeWeight *
    (0.75 * Math.sin(u * Math.PI * profile.ruffleFreq + profile.phase) +
      0.35 * Math.cos(u * Math.PI * (profile.ruffleFreq * 1.45 + 0.4) - profile.phase * 1.2) +
      0.18 * Math.sin(v * Math.PI * 2.0 + u * 2.2 + profile.phase));

  const torsion = profile.twist * u * v * halfWidth;

  const z = longitudinalCup + transverseCurl + recurve + ruffle + torsion;
  return out.set(x, y, z);
}

/** 同步求解曲面坐标与解析法向量，供露珠等附件精确贴附 */
export function evaluatePetalSurface(
  u: number,
  v: number,
  profile: PetalProfile,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  const eps = 0.012;
  evaluatePetalPoint(u, v, profile, _p0);
  evaluatePetalPoint(Math.min(1, u + eps), v, profile, _pu);
  evaluatePetalPoint(u, Math.min(0.985, v + eps), profile, _pv);

  _du.subVectors(_pu, _p0);
  _dv.subVectors(_pv, _p0);

  outPos.copy(_p0);
  outNormal.crossVectors(_du, _dv).normalize();
}

/**
 * 薄壳厚度分布：花爪厚实、瓣缘薄。
 * 这是真实花瓣最重要的体积线索之一——等厚薄壳在近景下会读成塑料片。
 */
function petalThicknessAt(u: number, v: number, thickness: number): number {
  const base = 1 + 1.7 * Math.pow(1 - v, 2);
  const side = 1 - 0.78 * u * u;
  const margin = 1 - 0.55 * smoothstep(0.82, 1, v);
  return thickness * base * side * margin;
}

export interface PetalGeometryOptions {
  uSegments?: number;
  vSegments?: number;
  /** 0 表示生成单层曲面；> 0 生成前/后表面 + 独立边条的封闭薄壳 */
  thickness?: number;
}

/**
 * 构建花瓣 BufferGeometry。
 *
 * 薄壳模式下，边条使用**独立顶点**而不是复用前后表面顶点。
 * 复用会让 computeVertexNormals 在边缘把正面法线与边条法线平均掉，
 * 边缘因此出现一圈被压暗/压亮的硬边——这是程序化花瓣最常见的“纸片感”来源。
 */
export function createPetalGeometryFromProfile(
  profile: PetalProfile,
  options: PetalGeometryOptions = {},
): THREE.BufferGeometry {
  const uSegments = Math.max(4, Math.floor(options.uSegments ?? 34));
  const vSegments = Math.max(4, Math.floor(options.vSegments ?? 38));
  const thickness = options.thickness ?? 0;

  const cols = uSegments + 1;
  const rows = vSegments + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const point = new THREE.Vector3();
  let ptr3 = 0;
  let ptr2 = 0;

  for (let iy = 0; iy < rows; iy++) {
    // 轻微向瓣尖聚集分段密度，让顶缘弧线更顺滑
    const rawV = iy / vSegments;
    const v = Math.pow(rawV, 0.94);
    for (let ix = 0; ix < cols; ix++) {
      const uNorm = ix / uSegments;
      evaluatePetalPoint(uNorm * 2 - 1, v, profile, point);
      positions[ptr3++] = point.x;
      positions[ptr3++] = point.y;
      positions[ptr3++] = point.z;
      uvs[ptr2++] = uNorm;
      uvs[ptr2++] = v;
    }
  }

  const frontIndices: number[] = [];
  for (let iy = 0; iy < vSegments; iy++) {
    for (let ix = 0; ix < uSegments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      frontIndices.push(a, b, d, a, d, c);
    }
  }

  if (thickness <= 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(frontIndices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  // 前表面法线：作为薄壳偏移方向
  const frontGeometry = new THREE.BufferGeometry();
  frontGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  frontGeometry.setIndex(frontIndices);
  frontGeometry.computeVertexNormals();
  const frontNormals = frontGeometry.getAttribute('normal').array as Float32Array;
  frontGeometry.dispose();

  const backPositions = new Float32Array(vertexCount * 3);
  const backUvs = new Float32Array(vertexCount * 2);
  for (let iy = 0; iy < rows; iy++) {
    const v = uvs[(iy * cols) * 2 + 1];
    for (let ix = 0; ix < cols; ix++) {
      const i = iy * cols + ix;
      const u = (ix / uSegments) * 2 - 1;
      const t = petalThicknessAt(u, v, thickness);
      const p = i * 3;
      backPositions[p] = positions[p] - frontNormals[p] * t;
      backPositions[p + 1] = positions[p + 1] - frontNormals[p + 1] * t;
      backPositions[p + 2] = positions[p + 2] - frontNormals[p + 2] * t;
      backUvs[i * 2] = uvs[i * 2];
      backUvs[i * 2 + 1] = uvs[i * 2 + 1];
    }
  }

  const backIndices: number[] = [];
  for (let i = 0; i < frontIndices.length; i += 3) {
    backIndices.push(frontIndices[i], frontIndices[i + 2], frontIndices[i + 1]);
  }

  // 边条：每个四边形独占四个顶点，得到干净的侧壁法线
  const rimPositions: number[] = [];
  const rimUvs: number[] = [];
  const rimIndices: number[] = [];

  const pushRimQuad = (a: number, b: number) => {
    const base = rimPositions.length / 3;
    const push = (src: Float32Array, index: number) => {
      rimPositions.push(src[index * 3], src[index * 3 + 1], src[index * 3 + 2]);
    };
    push(positions, a);
    push(positions, b);
    push(backPositions, b);
    push(backPositions, a);
    const vA = uvs[a * 2 + 1];
    const vB = uvs[b * 2 + 1];
    rimUvs.push(0, vA, 0, vB, 1, vB, 1, vA);
    rimIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const topRow = vSegments * cols;
  for (let ix = 0; ix < uSegments; ix++) {
    pushRimQuad(ix, ix + 1);
    pushRimQuad(topRow + ix, topRow + ix + 1);
  }
  for (let iy = 0; iy < vSegments; iy++) {
    const left = iy * cols;
    pushRimQuad(left, left + cols);
    pushRimQuad(left + uSegments, left + uSegments + cols);
  }

  const merged = mergeIndexedParts([
    { positions, uvs, indices: frontIndices },
    { positions: backPositions, uvs: backUvs, indices: backIndices },
    { positions: new Float32Array(rimPositions), uvs: new Float32Array(rimUvs), indices: rimIndices },
  ]);

  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

interface IndexedPart {
  positions: Float32Array;
  uvs: Float32Array;
  indices: number[];
}

/** 合并若干带索引的几何片段；各片段之间不共享顶点，因此法线不会互相污染 */
function mergeIndexedParts(parts: IndexedPart[]): THREE.BufferGeometry {
  let totalVertices = 0;
  let totalIndices = 0;
  for (const part of parts) {
    totalVertices += part.positions.length / 3;
    totalIndices += part.indices.length;
  }

  const positions = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);
  const indices = new Uint32Array(totalIndices);

  let vertexOffset = 0;
  let indexOffset = 0;
  for (const part of parts) {
    positions.set(part.positions, vertexOffset * 3);
    uvs.set(part.uvs, vertexOffset * 2);
    for (let i = 0; i < part.indices.length; i++) {
      indices[indexOffset + i] = part.indices[i] + vertexOffset;
    }
    vertexOffset += part.positions.length / 3;
    indexOffset += part.indices.length;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}
