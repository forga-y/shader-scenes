import * as THREE from 'three';

export interface PetalShapeParams {
  width: number;
  length: number;
  cupDepth: number;
  edgeCurl: number;
  tipRecurve: number;
  ruffleFreq: number;
  ruffleAmp: number;
  phaseOffset: number;
  /** 'peony' 生成宽圆丰润的多裂牡丹瓣；默认 'lotus' 保持尖瓣光学莲花形态 */
  shapeStyle?: 'peony' | 'lotus';
}

const _p0 = new THREE.Vector3();
const _pu = new THREE.Vector3();
const _pv = new THREE.Vector3();
const _du = new THREE.Vector3();
const _dv = new THREE.Vector3();

/**
 * 求解花瓣局部曲面三维坐标：
 * u ∈ [-1, 1] 为横向宽度参数，v ∈ [0, 1] 为基部花爪到瓣尖参数。
 * 'peony' 模式采用宽阔圆润的倒卵形超椭圆顶缘与平滑丝绸起伏，彻底消除尖角与多边形折痕；
 * 叶脉微凹凸交由高分辨率法线贴图承担，避免低分段网格产生锯齿硬边。
 */
export function evaluatePetalPoint(
  u: number,
  v: number,
  params: PetalShapeParams,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (params.shapeStyle === 'peony') {
    // 1. 植物学宽圆倒卵形牡丹轮廓：基部窄爪 -> 中上部丰盈饱满 -> 顶部圆弧收敛
    const tTip = Math.max(0, (v - 0.62) / 0.38);
    // 用平滑半圆弧函数收口，使顶部边缘圆润丰满而不尖锐
    const crownCap = Math.sqrt(Math.max(0.0, 1.0 - tTip * tTip * 0.96));
    const lowerSpread = Math.pow(Math.sin(Math.min(1, v / 0.68) * Math.PI * 0.5), 0.72);
    const widthProfile = (0.14 + 0.86 * lowerSpread) * crownCap;

    // 轻微非对称扭转与自然边缘波浪微裂（模拟牡丹天然微缺刻花瓣）
    const asymShift = 0.045 * Math.sin(v * Math.PI * 0.9 + params.phaseOffset);
    const lobeIndent =
      0.045 * Math.sin(u * Math.PI * 2.4 + params.phaseOffset * 0.8) * Math.pow(v, 2.2) -
      0.055 * Math.pow(v, 4.0) * Math.exp(-Math.pow(u - asymShift * 0.6, 2) * 7.5);

    const halfWidth = params.width * 0.5 * widthProfile;
    const x = (u + asymShift * v) * halfWidth;
    // 顶缘沿横向呈柔和圆弧微凸（结合半圆纵向轮廓形成真花瓣包覆感）
    const arcLift = (1.0 - u * u * 0.18) * (1.0 + lobeIndent);
    const y = v * params.length * arcLift;

    // 2. 纵向汤匙状内凹兜状 + 横向柔软包边（无任何硬折角）
    const smoothV = Math.sin(v * Math.PI * 0.92);
    const longitudinalCup = params.cupDepth * smoothV * (1.0 - 0.32 * u * u);
    const transverseCup = -params.edgeCurl * Math.pow(Math.abs(u), 2.15) * Math.sin(v * Math.PI);
    const recurve = params.tipRecurve * Math.pow(Math.max(0, v - 0.25) / 0.75, 2.2);

    // 3. 低频丝绸柔波起伏（去除高频锯齿褶皱，仅保留大尺度手揉真丝流动感）
    const edgeWeight = Math.pow(v, 1.45) * (0.28 + 0.72 * Math.sin(Math.abs(u) * Math.PI * 0.5));
    const softSilkWave =
      params.ruffleAmp *
      edgeWeight *
      (0.75 * Math.sin(u * Math.PI * params.ruffleFreq + params.phaseOffset) +
        0.35 * Math.cos(u * Math.PI * (params.ruffleFreq * 1.45 + 0.4) - params.phaseOffset * 1.2) +
        0.18 * Math.sin(v * Math.PI * 2.0 + u * 2.2 + params.phaseOffset));

    const z = longitudinalCup + transverseCup + recurve + softSilkWave;
    return out.set(x, y, z);
  }

  // 默认 'lotus' 尖瓣几何（供琉璃莲华等效果复用）
  const baseWidthProfile = Math.pow(Math.sin(Math.pow(v, 0.68) * Math.PI), 0.76);
  const clawWidth = 0.13 * (1 - v) * (1 - v);
  const asymShift = 0.04 * Math.sin(v * Math.PI + params.phaseOffset);
  const topNotch =
    1.0 - 0.12 * Math.pow(v, 4.8) * Math.exp(-Math.pow(u - asymShift * 0.5, 2) * 9.0);

  const halfWidth = params.width * 0.5 * (baseWidthProfile + clawWidth);
  const x = (u + asymShift * v) * halfWidth;
  const y = v * params.length * topNotch;

  const longitudinalCup = params.cupDepth * Math.sin(v * Math.PI) * (1.0 - 0.2 * u * u);
  const transverseCup = -params.edgeCurl * (u * u) * Math.sin(Math.pow(v, 0.85) * Math.PI);
  const recurve = params.tipRecurve * Math.pow(v, 2.5);

  const edgeFade = Math.pow(v, 1.65) * (0.4 + 0.6 * Math.abs(u));
  const ruffle =
    params.ruffleAmp *
    edgeFade *
    (Math.sin(u * Math.PI * params.ruffleFreq + params.phaseOffset) +
      0.48 * Math.cos(u * Math.PI * (params.ruffleFreq * 1.73) - params.phaseOffset * 1.3));

  const z = longitudinalCup + transverseCup + recurve + ruffle;
  return out.set(x, y, z);
}

/**
 * 同步求解花瓣曲面坐标与解析法向量，供露珠实例精确贴附于弯曲表面。
 */
export function evaluatePetalSurface(
  u: number,
  v: number,
  params: PetalShapeParams,
  outPos: THREE.Vector3,
  outNormal: THREE.Vector3,
): void {
  const eps = 0.012;
  evaluatePetalPoint(u, v, params, _p0);
  evaluatePetalPoint(Math.min(1, u + eps), v, params, _pu);
  evaluatePetalPoint(u, Math.min(0.985, v + eps), params, _pv);

  _du.subVectors(_pu, _p0);
  _dv.subVectors(_pv, _p0);

  outPos.copy(_p0);
  outNormal.crossVectors(_du, _dv).normalize();
}

/**
 * 构建高密度平滑花瓣 BufferGeometry。
 * 枢轴原点固定在基部花爪 (0, 0, 0)，便于绕 X 轴实时张合调节盛开度。
 *
 * thickness > 0 时生成封闭薄壳：前后两层曲面 + 四周边条，
 * 让花瓣边缘在近景下具有真实厚度，而不是单层纸片。
 */
export function createPetalGeometry(
  params: PetalShapeParams,
  uSegments = 34,
  vSegments = 38,
  thickness = 0,
): THREE.BufferGeometry {
  const cols = uSegments + 1;
  const rows = vSegments + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  const point = new THREE.Vector3();
  let ptr3 = 0;
  let ptr2 = 0;

  for (let iy = 0; iy < rows; iy++) {
    // 稍微向顶部聚集分段密度，使圆弧顶缘过渡极其丝滑
    const rawV = iy / vSegments;
    const v = params.shapeStyle === 'peony' ? Math.pow(rawV, 0.92) : rawV;
    for (let ix = 0; ix < cols; ix++) {
      const uNorm = ix / uSegments;
      const u = uNorm * 2 - 1;

      evaluatePetalPoint(u, v, params, point);
      positions[ptr3++] = point.x;
      positions[ptr3++] = point.y;
      positions[ptr3++] = point.z;

      uvs[ptr2++] = uNorm;
      uvs[ptr2++] = v;
    }
  }

  for (let iy = 0; iy < vSegments; iy++) {
    for (let ix = 0; ix < uSegments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;

      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (thickness <= 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  // 先求前表面的法线，作为薄壳偏移方向
  const frontGeometry = new THREE.BufferGeometry();
  frontGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  frontGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  frontGeometry.setIndex(indices);
  frontGeometry.computeVertexNormals();
  const frontNormals = frontGeometry.getAttribute('normal').array;
  frontGeometry.dispose();

  const shellPositions = new Float32Array(vertexCount * 6);
  const shellUvs = new Float32Array(vertexCount * 4);
  for (let i = 0; i < vertexCount; i++) {
    const p = i * 3;
    const uv = i * 2;
    shellPositions[p] = positions[p];
    shellPositions[p + 1] = positions[p + 1];
    shellPositions[p + 2] = positions[p + 2];
    shellPositions[vertexCount * 3 + p] =
      positions[p] - frontNormals[p] * thickness;
    shellPositions[vertexCount * 3 + p + 1] =
      positions[p + 1] - frontNormals[p + 1] * thickness;
    shellPositions[vertexCount * 3 + p + 2] =
      positions[p + 2] - frontNormals[p + 2] * thickness;

    shellUvs[uv] = uvs[uv];
    shellUvs[uv + 1] = uvs[uv + 1];
    shellUvs[vertexCount * 2 + uv] = uvs[uv];
    shellUvs[vertexCount * 2 + uv + 1] = uvs[uv + 1];
  }

  const shellIndices = [...indices];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    shellIndices.push(a + vertexCount, c + vertexCount, b + vertexCount);
  }

  const addSideQuad = (a: number, b: number) => {
    const aBack = a + vertexCount;
    const bBack = b + vertexCount;
    shellIndices.push(a, b, bBack);
    shellIndices.push(a, bBack, aBack);
  };

  // 四周边条：将前后两层缝合为封闭薄壳
  const topRow = vSegments * cols;
  for (let ix = 0; ix < uSegments; ix++) {
    addSideQuad(ix, ix + 1);
    addSideQuad(topRow + ix, topRow + ix + 1);
  }
  for (let iy = 0; iy < vSegments; iy++) {
    const left = iy * cols;
    const right = left + uSegments;
    addSideQuad(left, left + cols);
    addSideQuad(right, right + cols);
  }

  const shellGeometry = new THREE.BufferGeometry();
  shellGeometry.setAttribute('position', new THREE.BufferAttribute(shellPositions, 3));
  shellGeometry.setAttribute('uv', new THREE.BufferAttribute(shellUvs, 2));
  shellGeometry.setIndex(shellIndices);
  shellGeometry.computeVertexNormals();
  shellGeometry.computeBoundingSphere();

  return shellGeometry;
}

/**
 * 构建带自然拱弯弧度的优雅花丝几何（替代僵直圆柱，使花蕊簇富有植物生命张力）。
 */
export function createCurvedFilamentGeometry(height = 0.44): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, height * 0.36, 0.045),
    new THREE.Vector3(0.008, height * 0.74, 0.095),
    new THREE.Vector3(0, height, 0.072),
  ]);
  return new THREE.TubeGeometry(curve, 12, 0.0095, 6, false);
}

/**
 * 构建带中心主脉折痕与叶缘波形的牡丹复叶几何。
 */
export function createPeonyLeafGeometry(length = 1.25, width = 0.56): THREE.BufferGeometry {
  const uSeg = 16;
  const vSeg = 22;
  const cols = uSeg + 1;
  const rows = vSeg + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  let p3 = 0;
  let p2 = 0;
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / vSeg;
    const serration = 1 + 0.045 * Math.sin(v * Math.PI * 10.0) * Math.sin(v * Math.PI);
    const profile = Math.sin(Math.pow(v, 0.72) * Math.PI) * serration;

    for (let ix = 0; ix < cols; ix++) {
      const uNorm = ix / uSeg;
      const u = uNorm * 2 - 1;
      const x = u * width * 0.5 * profile;
      const y = v * length;
      const midribCrease = Math.abs(u) * 0.055 * Math.sin(v * Math.PI);
      const droop = -Math.pow(v, 1.8) * 0.32;
      const z = droop + midribCrease;

      positions[p3++] = x;
      positions[p3++] = y;
      positions[p3++] = z;
      uvs[p2++] = uNorm;
      uvs[p2++] = v;
    }
  }

  for (let iy = 0; iy < vSeg; iy++) {
    for (let ix = 0; ix < uSeg; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
