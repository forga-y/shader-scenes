import * as THREE from 'three';

/**
 * 共享风场贴图：逐行移植参考实现 `wind-maple/wind.js` 的 `breezeMap()`。
 *
 * 64×64 四通道随机晶格（LCG 种子 321533）双三次平滑上采样成 256×256 RGBA 贴图；
 * 风场坐标 `p` 以「晶格单元」为单位：采样坐标 `(p + 0.125) / 64`。
 * 树冠摆动、草叶倒伏、光柱与浮尘都读同一张图，CPU 采样与 GLSL 采样数值一致。
 */

export const WIND_LATTICE = 64;
export const WIND_MAP_SIZE = 256;
/** 参考实现的风力常数（wind.js `strength`） */
export const WIND_STRENGTH = 1.17;

/** 生成 256×256 RGBA 风场贴图数据（与参考实现逐字节一致） */
export function createBreezeData(): Uint8Array {
  let seed = 321533;
  const lattice = new Uint8Array(WIND_LATTICE * WIND_LATTICE * 4);
  for (let i = 0; i < lattice.length; i += 1) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    lattice[i] = seed >>> 24;
  }
  const data = new Uint8Array(WIND_MAP_SIZE * WIND_MAP_SIZE * 4);
  const fade = (x: number): number => x * x * (3 - 2 * x);
  for (let y = 0; y < WIND_MAP_SIZE; y += 1) {
    for (let x = 0; x < WIND_MAP_SIZE; x += 1) {
      const i = x >> 2;
      const j = y >> 2;
      const u = fade((x & 3) * 0.25);
      const v = fade((y & 3) * 0.25);
      for (let k = 0; k < 4; k += 1) {
        const at = (a: number, b: number): number => lattice[4 * ((a & 63) + 64 * (b & 63)) + k];
        const top = at(i, j) * (1 - u) + at(i + 1, j) * u;
        const bottom = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u;
        data[4 * (x + y * WIND_MAP_SIZE) + k] = Math.round(top * (1 - v) + bottom * v);
      }
    }
  }
  return data;
}

/** GPU 风场贴图：Repeat + Linear，等价参考的 `texture(windMap, ...)` */
export function createBreezeTexture(data?: Uint8Array): THREE.DataTexture {
  const map = new THREE.DataTexture(data ?? createBreezeData(), WIND_MAP_SIZE, WIND_MAP_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.NoColorSpace;
  map.needsUpdate = true;
  return map;
}

let sharedMap: THREE.DataTexture | null = null;

/** 共享风场贴图单例：红枫、草地、落叶读同一张 GPU 贴图 */
export function getBreezeTexture(): THREE.DataTexture {
  if (!sharedMap) sharedMap = createBreezeTexture();
  return sharedMap;
}

/**
 * CPU 端采样 `field(p)`：对 256² 贴图做 GPU 等价的双线性 + 循环取样，返回 [-1,1]^4。
 * 与 GLSL `texture2D(uWindMap, (p + 0.125) / 64.0) * 2 - 1` 一致。
 */
export function sampleBreezeField(data: Uint8Array, px: number, py: number, out: number[]): number[] {
  const size = WIND_MAP_SIZE;
  const u = ((px + 0.125) / WIND_LATTICE) * size - 0.5;
  const v = ((py + 0.125) / WIND_LATTICE) * size - 0.5;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const wrap = (n: number): number => ((n % size) + size) % size;
  const xa = wrap(x0);
  const xb = wrap(x0 + 1);
  const ya = wrap(y0);
  const yb = wrap(y0 + 1);
  for (let k = 0; k < 4; k += 1) {
    const a = data[4 * (xa + ya * size) + k] / 255;
    const b = data[4 * (xb + ya * size) + k] / 255;
    const c = data[4 * (xa + yb * size) + k] / 255;
    const d = data[4 * (xb + yb * size) + k] / 255;
    const top = a + (b - a) * fx;
    const bottom = c + (d - c) * fx;
    out[k] = (top + (bottom - top) * fy) * 2 - 1;
  }
  return out;
}

/** 与参考 `wind.js` 相同的 GLSL 采样入口：`wmField(p)` 即 `field(p)` */
export const WIND_FIELD_GLSL = /* glsl */ `
  uniform sampler2D uWindMap;
  vec4 wmField(vec2 p) {
    return texture2D(uWindMap, (p + 0.125) / 64.0) * 2.0 - 1.0;
  }
`;

/** 闭环漂移：参考用直线漂移 `(3.4,0.73)·t`，这里改为圆周漂移，p=0 与 p=1 严格同帧 */
export const WIND_DRIFT_GLSL = /* glsl */ `
  vec4 wmBreeze(vec2 p, float t) {
    vec2 drift = vec2(cos(t), sin(t)) * 1.6;
    return wmField(p * vec2(0.297, 0.43) + drift);
  }
`;
