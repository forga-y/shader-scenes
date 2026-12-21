import * as THREE from 'three';

/**
 * 可平铺的无缝噪声贴图（逐行移植 `storm-meadow/noiseMap.js`）。
 *
 * 四个独立通道的 quintic 值噪声，RGBA8 + Repeat + 三线性 mipmap，风场、云隙、
 * 雾带与水面可共用同一张图。数据是线性 0..1（NoColorSpace），着色器里
 * `texture2D(uNoiseMap, p * cellsPer(length)).r` 即得 0..1 噪声。
 * 基础倍频 `cells` 必须整除 `size`，`size` 为 2 的幂才有完整 mip 链。
 */

/** `cellsPer()` 默认假设的基础倍频格数（与参考实现一致） */
export const TILE_NOISE_CELLS = 32;

/** 生成 size² RGBA8 噪声像素：首倍频 cells 格见方，每加一倍频格数翻倍、权重减半 */
export function bakeTileNoise(size: number, cells = TILE_NOISE_CELLS, octaves = 1): Uint8Array {
  const sum = new Float32Array(size * size * 4);
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  let seed = 90217;
  let weight = 1;
  let total = 0;
  let latticeCells = cells;
  for (let octave = 0; octave < octaves; octave += 1, latticeCells *= 2, weight /= 2) {
    const span = size / latticeCells;
    const lattice = new Float32Array(latticeCells * latticeCells * 4);
    for (let i = 0; i < lattice.length; i += 1) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      lattice[i] = seed / 4294967296;
    }
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const i = Math.floor(x / span);
        const j = Math.floor(y / span);
        const u = fade((x % span) / span);
        const v = fade((y % span) / span);
        const a = 4 * (i + latticeCells * j);
        const b = 4 * (((i + 1) % latticeCells) + latticeCells * j);
        const c = 4 * (i + latticeCells * ((j + 1) % latticeCells));
        const d = 4 * (((i + 1) % latticeCells) + latticeCells * ((j + 1) % latticeCells));
        for (let k = 0; k < 4; k += 1) {
          const low = lattice[a + k] + (lattice[b + k] - lattice[a + k]) * u;
          const high = lattice[c + k] + (lattice[d + k] - lattice[c + k]) * u;
          sum[4 * (x + y * size) + k] += weight * (low + (high - low) * v);
        }
      }
    }
    total += weight;
  }
  const data = new Uint8Array(sum.length);
  for (let i = 0; i < sum.length; i += 1) data[i] = Math.round((255 * sum[i]) / total);
  return data;
}

/** 方形 RGBA8 噪声贴图：Repeat + 三线性 mipmap，线性数据（NoColorSpace） */
export function createTileNoiseTexture(data: Uint8Array): THREE.DataTexture {
  const size = Math.sqrt(data.length / 4);
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = THREE.NoColorSpace;
  map.needsUpdate = true;
  return map;
}

/** 把世界长度换算成纹理坐标倍率：基础倍频的一格正好铺满 length 单位 */
export function cellsPer(length: number, cells = TILE_NOISE_CELLS): number {
  return 1 / (cells * length);
}

let sharedNoise: THREE.DataTexture | null = null;

/**
 * 共享噪声贴图单例（512² / 8 格基础倍频 / 4 倍频）：云层、海面、低空雾共用一张，
 * 四通道是四组独立无缝噪声，按不同尺度与通道混合即可得到多尺度形态。
 */
export function getTileNoiseTexture(): THREE.DataTexture {
  if (!sharedNoise) sharedNoise = createTileNoiseTexture(bakeTileNoise(512, 8, 4));
  return sharedNoise;
}
