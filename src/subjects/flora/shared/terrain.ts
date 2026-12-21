import * as THREE from 'three';
import { TAU } from '../../../utils/math';

/**
 * 林间空地的共享地形与噪声（红枫根系、草地、石块、落叶落点共用）。
 *
 * `floorY` 复刻参考实现 `wind-maple/geometry.js` 的地形：树根处微微隆起，
 * 半径 6m 内接近平地，向外缓缓过渡为起伏的远丘，让远处草地自然沉入薄雾。
 */

const { sqrt, abs, max, min, floor, exp } = Math;

/** 确定性 2D 值噪声，返回 [-1, 1]（整数格点哈希，和参考实现同分布） */
export function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 1597334677) ^ Math.imul(y | 0, 3812015801);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) & 65535) / 32767.5 - 1;
}

export function noise2(x: number, y: number): number {
  const i = floor(x);
  const j = floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function sat(x: number): number {
  return min(1, max(0, x));
}

export function mix(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = sat((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** 地面高度（米）。树根处有 0.22m 的缓丘，半径 6m 外向远丘过渡 */
export function floorY(x: number, z: number): number {
  const r2 = x * x + z * z;
  const hill =
    0.298 * exp(-0.109 * ((x + 0.78) ** 2 + z * z)) -
    0.27 +
    0.064 * noise2(x * 0.38 + 2, z * 0.48);
  const near = hill + 0.14 * noise2(x * 0.83 + 14, z * 0.87) + 0.054 * noise2(x * 2.3, z * 2.3);
  if (r2 < 36) return near + 0.24 * exp(-0.46 * r2) - 0.02;
  const r = sqrt(r2);
  const t = sat((r - 6) / 12);
  const u = sat((r - 15) / 34);
  return (
    near * (1 - 0.64 * t) -
    0.02 +
    t * t * (3 - 2 * t) * (0.57 * noise2(x * 0.17, z * 0.16) + 0.38 * noise2(z * 0.085, x * 0.092)) +
    u * u * (3 - 2 * u) * (-0.18 + 1.74 * noise2(x * 0.051, z * 0.049) + 1.25 * noise2(z * 0.025, x * 0.028))
  );
}

/** 地面法线（有限差分），写入 out 并返回 */
export function terrainNormal(
  x: number,
  z: number,
  h = 0.2,
  out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 },
): { x: number; y: number; z: number } {
  const dx = (floorY(x + h, z) - floorY(x - h, z)) / (2 * h);
  const dz = (floorY(x, z + h) - floorY(x, z - h)) / (2 * h);
  const norm = sqrt(1 + dx * dx + dz * dz);
  out.x = -dx / norm;
  out.y = 1 / norm;
  out.z = -dz / norm;
  return out;
}

/** 参考实现同款 LCG，让程序化枝梢/叶片与参考逐点同构 */
export interface Lcg {
  rand(): number;
  rnd(): number;
  between(a: number, b: number): number;
  get seed(): number;
  set seed(next: number);
}

export function createLcg(initial: number): Lcg {
  let rng = initial | 0;
  const rand = (): number => {
    rng = (Math.imul(rng, 1664525) + 1013904223) | 0;
    return (rng >>> 0) / 4294967296;
  };
  return {
    rand,
    rnd: (): number => rand() * 2 - 1,
    between: (a: number, b: number): number => a + rand() * (b - a),
    get seed(): number {
      return rng;
    },
    set seed(next: number) {
      rng = next | 0;
    },
  };
}

// ---------------------------------------------------------------------------
// 四通道地形图：高度 / 日照 / 天空开阔度 / 向阳程度
// ---------------------------------------------------------------------------

/**
 * 一次烘焙、CPU 与 GPU 共用的地形图（移植 `storm-meadow/terrain.js` 的
 * bakeTerrain，高度源换成本项目 `floorY`）。
 *
 * 通道是线性数据、不是颜色：R = 高度（米，与 floorY 同源）；G = 沿太阳方向的
 * 宽半影日照 0..1；B = 八方向天空开阔度 0..1；A = 地形法线向阳程度 0..1。
 * `sample(x, z, channel)` 是格点双线性；`texture` 是 flipY=false 的 RGBA
 * 半浮点 DataTexture（NoColorSpace），第 j 行对应 v≈0 即世界 z0 一侧，
 * 着色器取 `uv = (worldXZ - origin + cell / 2) / (size * cell)` 正好落在格点中心。
 *
 * 当前 `floorY` 起伏太平缓（风过枫林 15°–75° 太阳下 G 恒为 1、B 0.92–1、
 * A ≈ 1），接入草地着色看不出差别，所以先作为共享地基留给有真实高差的场景。
 */
export interface TerrainMap {
  readonly data: Float32Array;
  readonly width: number;
  readonly depth: number;
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  readonly origin: readonly [number, number];
  readonly span: readonly [number, number];
  readonly texture: THREE.DataTexture;
  /** 双线性采样；通道 0..3 对应 R/G/B/A */
  sample(x: number, z: number, channel?: number): number;
  /** 太阳角度改变时只重算 G/A，不动高度与开阔度 */
  setSun(sun: readonly [number, number, number]): void;
  dispose(): void;
}

export interface BakeTerrainMapOptions {
  /** 世界范围 [x0, z0, x1, z1] */
  bounds: readonly [number, number, number, number];
  /** 采样间距（米） */
  cell: number;
  /** 由地面指向太阳的单位方向 */
  sun: readonly [number, number, number];
}

/** 移植 `storm-meadow/terrain.js` 的 bakeTerrain / sampler，高度源改用本项目 floorY */
export function bakeTerrainMap(options: BakeTerrainMapOptions): TerrainMap {
  const [x0, z0, x1, z1] = options.bounds;
  const width = max(2, Math.round((x1 - x0) / options.cell) + 1);
  const depth = max(2, Math.round((z1 - z0) / options.cell) + 1);
  const data = new Float32Array(width * depth * 4);
  const stride = width * 4;

  const sample = (x: number, z: number, channel = 0): number => {
    const u = min(width - 1.001, max(0, (x - x0) / options.cell));
    const v = min(depth - 1.001, max(0, (z - z0) / options.cell));
    const i = floor(u);
    const j = floor(v);
    const k = 4 * (i + j * width) + channel;
    const a = data[k] + (data[k + 4] - data[k]) * (u - i);
    const b = data[k + stride] + (data[k + stride + 4] - data[k + stride]) * (u - i);
    return a + (b - a) * (v - j);
  };

  for (let j = 0; j < depth; j += 1) {
    for (let i = 0; i < width; i += 1) {
      data[4 * (i + j * width)] = floorY(x0 + i * options.cell, z0 + j * options.cell);
    }
  }

  // 天空开阔度只由地形决定，与太阳角度无关。
  for (let j = 0; j < depth; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const x = x0 + i * options.cell;
      const z = z0 + j * options.cell;
      const y = data[4 * (i + j * width)];
      let open = 0;
      for (let a = 0; a < 8; a += 1) {
        const ax = Math.cos(a * 0.7853981634);
        const az = Math.sin(a * 0.7853981634);
        let rise = 0;
        for (const t of [2, 5, 11, 24]) {
          rise = max(rise, (sample(x + ax * t, z + az * t) - y) / t);
        }
        open += 1 - min(1, rise * 1.6);
      }
      data[4 * (i + j * width) + 2] = open / 8;
    }
  }

  const fillSun = (sun: readonly [number, number, number]): void => {
    for (let j = 0; j < depth; j += 1) {
      for (let i = 0; i < width; i += 1) {
        const x = x0 + i * options.cell;
        const z = z0 + j * options.cell;
        const k = 4 * (i + j * width);
        const y = data[k];
        const dx = (sample(x + options.cell, z) - sample(x - options.cell, z)) / (2 * options.cell);
        const dz = (sample(x, z + options.cell) - sample(x, z - options.cell)) / (2 * options.cell);
        const facing = (sun[1] - dx * sun[0] - dz * sun[2]) / sqrt(1 + dx * dx + dz * dz);
        data[k + 3] = sat((facing + 0.05) / 0.6);

        // 宽半影：太阳是云缝，不是点光源。
        let lit = 1;
        for (let t = 1.5; t < 110 && lit > 0; t *= 1.16) {
          const gap = y + 0.5 + sun[1] * t - sample(x + sun[0] * t, z + sun[2] * t);
          lit = min(lit, gap / (0.11 * t));
        }
        data[k + 1] = max(0, lit);
      }
    }
  };
  fillSun(options.sun);

  // 参考 light.js 用半浮点上传：WebGL2 核心只保证 RGBA16F 可线性过滤，
  // RGBA32F 在部分驱动/软件 GL 上会退回最近邻。data 保留未量化的 Float32 源。
  const pixels = new Uint16Array(data.length);
  const texture = new THREE.DataTexture(pixels, width, depth, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  const upload = (): void => {
    for (let i = 0; i < data.length; i += 1) pixels[i] = THREE.DataUtils.toHalfFloat(data[i]);
    texture.needsUpdate = true;
  };
  upload();

  return {
    data,
    width,
    depth,
    x0,
    z0,
    cell: options.cell,
    origin: [x0, z0] as const,
    span: [x1 - x0, z1 - z0] as const,
    texture,
    sample,
    setSun(sun) {
      fillSun(sun);
      upload();
    },
    dispose() {
      texture.dispose();
    },
  };
}

export { TAU, abs, max, min, floor, exp, sqrt };
