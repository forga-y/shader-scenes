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

export { TAU, abs, max, min, floor, exp, sqrt };
