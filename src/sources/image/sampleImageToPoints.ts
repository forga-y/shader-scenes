import * as THREE from 'three';

export interface SampleImageOptions {
  width?: number;
  height?: number;
  step?: number;
  threshold?: number;
  scale?: number;
  /** 可选 3D 浮雕深度投影函数：接收归一化坐标 nx, ny ∈ [-1, 1] 与亮度，返回真实 Z 轴立体纵深 */
  depthProjection?: (nx: number, ny: number, luminance: number) => number;
}

export interface SampledPointCloudData {
  positions: Float32Array;
  colors: Float32Array;
  luminances: Float32Array;
  count: number;
}

/**
 * 图像驱动数据源：将 SVG 或高对比线稿光栅化到离屏 Canvas 2D，
 * 按像素亮度与透明度筛选有效笔画点，结合可选 3D 深度投影生成立体雕塑点云坐标与色值。
 */
export async function sampleImageToPoints(
  src: string,
  options: SampleImageOptions = {},
): Promise<SampledPointCloudData> {
  const width = options.width ?? 520;
  const height = options.height ?? 520;
  const step = options.step ?? 2;
  const threshold = options.threshold ?? 30;
  const scale = options.scale ?? 7.4;

  const image = new Image();
  image.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`无法加载图像点云数据源: ${src.slice(0, 64)}`));
    image.src = src;
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('Canvas 2D 上下文不可用，无法进行像素点云采样。');
  }

  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;

  const positions: number[] = [];
  const colors: number[] = [];
  const luminances: number[] = [];
  const tempColor = new THREE.Color();

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      const alpha = pixels[index + 3] / 255;
      const red = pixels[index] / 255;
      const green = pixels[index + 1] / 255;
      const blue = pixels[index + 2] / 255;

      // 遵循 ITU-R BT.709 亮度权重提取笔画轮廓
      const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
      if (alpha < 0.08 || luminance * alpha * 255 < threshold) continue;

      const nx = (x / width - 0.5) * 2;
      const ny = (0.5 - y / height) * 2;
      const z = options.depthProjection
        ? options.depthProjection(nx, ny, luminance)
        : (luminance - 0.5) * 0.22;

      positions.push((nx * 0.5) * scale, (ny * 0.5) * scale, z);

      tempColor.setRGB(
        0.48 + luminance * 0.38,
        0.64 + luminance * 0.28,
        0.7 + luminance * 0.28,
      );
      colors.push(tempColor.r, tempColor.g, tempColor.b);
      luminances.push(luminance);
    }
  }

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    luminances: new Float32Array(luminances),
    count: positions.length / 3,
  };
}
