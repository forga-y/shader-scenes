import * as THREE from 'three';

/**
 * 程序化贴图公共管线：高度场 → 法线 / 明细 / 厚度。
 *
 * 花瓣与叶片原本各自实现了一遍 Sobel 法线与 Canvas 贴图装配，
 * 这里抽成唯一实现，任何新的植物部件只要能画出高度场就能复用整套贴图。
 */

export interface HeightField {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  size: number;
  /** 读取当前高度场（0–1，R 通道） */
  read: () => Uint8ClampedArray;
}

export function createHeightField(size = 512, baseLevel = 96): HeightField {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法创建 2D 画布上下文，程序化贴图不可用。');

  ctx.fillStyle = `rgb(${baseLevel}, ${baseLevel}, ${baseLevel})`;
  ctx.fillRect(0, 0, size, size);

  return {
    canvas,
    ctx,
    size,
    read: () => ctx.getImageData(0, 0, size, size).data,
  };
}

export interface NormalMapOptions {
  /** 高度梯度强度；越大法线越陡 */
  strength?: number;
}

/** 用 Sobel 算子把高度场转换为切线空间法线贴图 */
export function heightFieldToNormalCanvas(
  field: HeightField,
  options: NormalMapOptions = {},
): HTMLCanvasElement {
  const { size } = field;
  const src = field.read();
  const strength = options.strength ?? 2.4;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建法线贴图画布。');

  const image = ctx.createImageData(size, size);
  const data = image.data;

  const sample = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(size - 1, x));
    const cy = Math.max(0, Math.min(size - 1, y));
    return src[(cy * size + cx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface DetailMapOptions {
  /** 输出亮度下限（0–255） */
  floor?: number;
  /** 输出亮度上限（0–255） */
  ceiling?: number;
  /** 高度场对亮度的贡献 */
  gain?: number;
}

/**
 * 把高度场映射成一张近白的中性明细图。
 * 着色器再用它去调制任意主题色，因此同一张贴图可以服务所有配色方案。
 */
export function heightFieldToDetailCanvas(
  field: HeightField,
  options: DetailMapOptions = {},
): HTMLCanvasElement {
  const { size } = field;
  const src = field.read();
  const floor = options.floor ?? 195;
  const ceiling = options.ceiling ?? 255;
  const gain = options.gain ?? 50;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建明细贴图画布。');

  const image = ctx.createImageData(size, size);
  const data = image.data;

  for (let i = 0; i < size * size; i++) {
    const h = src[i * 4] / 255;
    const lum = Math.round(Math.min(ceiling, Math.max(floor, floor + h * gain)));
    data[i * 4] = lum;
    data[i * 4 + 1] = lum;
    data[i * 4 + 2] = lum;
    data[i * 4 + 3] = 255;
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface TextureOptions {
  colorSpace?: THREE.ColorSpace;
  anisotropy?: number;
  wrap?: THREE.Wrapping;
}

export function canvasToTexture(
  canvas: HTMLCanvasElement,
  options: TextureOptions = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.colorSpace ?? THREE.NoColorSpace;
  texture.anisotropy = options.anisotropy ?? 1;
  if (options.wrap) {
    texture.wrapS = options.wrap;
    texture.wrapT = options.wrap;
  }
  return texture;
}

/** 统一的贴图组释放器，避免每个材质各写一遍 dispose */
export function createTextureDisposer(textures: THREE.Texture[]): () => void {
  return () => {
    for (const texture of textures) texture.dispose();
  };
}
