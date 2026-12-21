import * as THREE from 'three';

/**
 * 地表素材图集：直接复用参考实现 `wind-maple` 的 `surfaces.webp`
 * （Poly Haven CC0：bark_willow_02 / forrest_ground_01 / forest_leaves_02）。
 *
 * 图集横向三段：树皮灰度 512²、腐殖土 384²、落叶层 384²。参考实现把它们
 * 交给 splat 生成器逐点采样；这里拆成 CPU 采样数组（树皮浮雕公式、草地取色）
 * 与 GPU 贴图（树皮/地面着色器）两份，数值完全一致。
 */
const ATLAS_URL = '/assets/textures/wind-maple/surfaces.webp';
const ATLAS_WIDTH = 1536;
const ATLAS_HEIGHT = 512;

export interface SurfacesAtlas {
  /** 树皮灰度图 512×512，单通道 0..255 */
  bark: Uint8Array;
  /** 腐殖土 384×384×3，线性 sRGB 原值 */
  humus: Uint8Array;
  /** 落叶层 384×384×3 */
  litter: Uint8Array;
  /** GPU 采样：树皮（Nearest，和参考 wood.js 的 `floor(u*512)&511` 一致） */
  barkMap: THREE.DataTexture;
  /** GPU 采样：腐殖土（Linear，Repeat） */
  humusMap: THREE.DataTexture;
  /** GPU 采样：落叶层（Linear，Repeat） */
  litterMap: THREE.DataTexture;
  /** 参考 wood.js 的 barkAt(u,v)：u/v 为 0..1 循环坐标 */
  barkAt(u: number, v: number): number;
  dispose(): void;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });
}

function toDataTexture(
  pixels: Uint8Array,
  width: number,
  height: number,
  channels: 1 | 3,
  filter: THREE.MagnificationTextureFilter,
): THREE.DataTexture {
  const rgba = new Uint8Array(width * height * 4);
  if (channels === 1) {
    for (let i = 0; i < width * height; i += 1) {
      const v = pixels[i];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
  } else {
    for (let i = 0; i < width * height; i += 1) {
      rgba[i * 4] = pixels[i * 3];
      rgba[i * 4 + 1] = pixels[i * 3 + 1];
      rgba[i * 4 + 2] = pixels[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = filter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

let cached: Promise<SurfacesAtlas> | null = null;

/** 加载并缓存图集（同一页面只解码一次） */
export function loadSurfacesAtlas(): Promise<SurfacesAtlas> {
  if (cached) return cached;
  cached = (async () => {
    const image = await loadImage(ATLAS_URL);
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_WIDTH;
    canvas.height = ATLAS_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not create 2d context for surfaces atlas');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

    // 和参考实现 surfaces() 一样：从图集横向偏移 x0 处取 size×size 的子矩形
    function sampleRect(x0: number, size: number, channels: 1 | 3): Uint8Array {
      const out = new Uint8Array(size * size * channels);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const src = 4 * (y * ATLAS_WIDTH + x0 + x);
          const dst = (y * size + x) * channels;
          for (let j = 0; j < channels; j += 1) out[dst + j] = data[src + j];
        }
      }
      return out;
    }
    const bark = sampleRect(0, 512, 1);
    const humus = sampleRect(512, 384, 3);
    const litter = sampleRect(896, 384, 3);
    const barkMap = toDataTexture(bark, 512, 512, 1, THREE.NearestFilter);
    const humusMap = toDataTexture(humus, 384, 384, 3, THREE.LinearFilter);
    const litterMap = toDataTexture(litter, 384, 384, 3, THREE.LinearFilter);

    return {
      bark,
      humus,
      litter,
      barkMap,
      humusMap,
      litterMap,
      barkAt(u: number, v: number): number {
        return bark[(Math.floor(u * 512) & 511) + 512 * (Math.floor(v * 512) & 511)] / 255;
      },
      dispose(): void {
        barkMap.dispose();
        humusMap.dispose();
        litterMap.dispose();
      },
    } satisfies SurfacesAtlas;
  })();
  cached.catch(() => {
    cached = null;
  });
  return cached;
}
