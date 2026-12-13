import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';

export interface BotanicalPetalTextures {
  /** 柔和维管纹理与细胞级肌理增益图（SRGBColorSpace） */
  veinDetailMap: THREE.CanvasTexture;
  /** 由分支维管高度场通过 Sobel 算子生成的切线空间法线贴图（NoColorSpace） */
  normalMap: THREE.CanvasTexture;
  /** 次表面散射厚度贴图：越靠近薄边与柔膜越透光（NoColorSpace） */
  thicknessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * 程序化生成 512x512 牡丹花瓣植物学微结构贴图组（零外部资源依赖）：
 * 采用有机的二次贝塞尔分支维管网络替代僵硬平行条纹，并通过高度场转换
 * 为真实切线空间法线贴图与透光厚度图，赋予花瓣触手可及的真丝绒毛感与天然叶脉肌理。
 */
export function createBotanicalPetalTextures(maxAnisotropy = 4): BotanicalPetalTextures {
  const size = 512;
  const rng = createSeededRandom(442026);

  // 1. 先绘制连续高度场（供维管纹路图与 Sobel 法线图共用）
  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  // 柔和微暗底层
  hCtx.fillStyle = 'rgb(96, 96, 96)';
  hCtx.fillRect(0, 0, size, size);

  // 纵向极细真丝纤维纹理（消除塑料光面）
  for (let i = 0; i < 650; i++) {
    const x = randRange(rng, 24, size - 24);
    const y0 = randRange(rng, size * 0.08, size * 0.92);
    const len = randRange(rng, 45, 160);
    const drift = (x - size * 0.5) * 0.14 + randRange(rng, -8, 8);
    hCtx.strokeStyle = rng() > 0.5 ? 'rgba(135,135,135,0.09)' : 'rgba(65,65,65,0.08)';
    hCtx.lineWidth = randRange(rng, 0.7, 1.5);
    hCtx.beginPath();
    hCtx.moveTo(x, y0);
    hCtx.quadraticCurveTo(x + drift * 0.5, y0 - len * 0.5, x + drift, y0 - len);
    hCtx.stroke();
  }

  // 递归绘制有机弯曲分支叶脉（UV.y = 0 在 Canvas 底部 y=size）
  const drawOrganicVein = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    width: number,
    alpha: number,
    depth: number,
  ) => {
    if (depth <= 0 || length < 18) return;

    const bend = randRange(rng, -0.22, 0.22);
    const cx = x0 + Math.sin(angle + bend) * length * 0.52;
    const cy = y0 - Math.cos(angle + bend) * length * 0.52;
    const x1 = x0 + Math.sin(angle) * length;
    const y1 = y0 - Math.cos(angle) * length;

    hCtx.strokeStyle = `rgba(238, 238, 238, ${alpha})`;
    hCtx.lineWidth = width;
    hCtx.lineCap = 'round';
    hCtx.beginPath();
    hCtx.moveTo(x0, y0);
    hCtx.quadraticCurveTo(cx, cy, x1, y1);
    hCtx.stroke();

    // 在中段和末梢天然分叉，形成真实植物网状脉络
    if (depth > 1) {
      const midX = 0.25 * x0 + 0.5 * cx + 0.25 * x1;
      const midY = 0.25 * y0 + 0.5 * cy + 0.25 * y1;
      const spreadA = randRange(rng, 0.14, 0.34) * (angle >= 0 ? 1 : -1);
      drawOrganicVein(midX, midY, angle + spreadA, length * 0.62, width * 0.62, alpha * 0.76, depth - 1);
      drawOrganicVein(
        x1,
        y1,
        angle + randRange(rng, -0.18, 0.18),
        length * 0.65,
        width * 0.58,
        alpha * 0.72,
        depth - 1,
      );
    }
  };

  // 从基部花爪扇形发散 13 条主脉并逐级分叉
  const rootY = size + 6;
  const fanCount = 13;
  for (let i = 0; i < fanCount; i++) {
    const t = i / (fanCount - 1) - 0.5;
    const xStart = size * 0.5 + t * 52;
    const angle = t * 1.15 + randRange(rng, -0.04, 0.04);
    const len = size * (0.42 - Math.abs(t) * 0.14 + randRange(rng, 0, 0.06));
    drawOrganicVein(xStart, rootY, angle, len, 3.2 - Math.abs(t) * 1.1, 0.42, 3);
  }

  // 2. 导出切线空间法线贴图（Sobel 卷积高度场）
  const srcData = hCtx.getImageData(0, 0, size, size).data;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;

  const sampleH = (px: number, py: number) => {
    const cx = Math.max(0, Math.min(size - 1, px));
    const cy = Math.max(0, Math.min(size - 1, py));
    return srcData[(cy * size + cx) * 4] / 255;
  };

  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, nz);

      const idx = (y * size + x) * 4;
      nData[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // 3. 导出花瓣脉络色差明细图（白色基底 + 温和叶脉亮痕，供着色器自由染成任意主题色）
  const detailCanvas = document.createElement('canvas');
  detailCanvas.width = size;
  detailCanvas.height = size;
  const dCtx = detailCanvas.getContext('2d')!;
  const dImg = dCtx.createImageData(size, size);
  const dData = dImg.data;
  for (let i = 0; i < size * size; i++) {
    const h = srcData[i * 4] / 255;
    // 归一化高度并映射为柔和明暗肌理 (0.84 ~ 1.0)
    const lum = Math.round(Math.min(255, Math.max(195, 205 + h * 50)));
    dData[i * 4] = lum;
    dData[i * 4 + 1] = lum;
    dData[i * 4 + 2] = lum;
    dData[i * 4 + 3] = 255;
  }
  dCtx.putImageData(dImg, 0, 0);

  // 4. 生成次表面散射透光厚度图（基部花爪厚实低透，上部花缘与脉间薄膜高透）
  const thickCanvas = document.createElement('canvas');
  thickCanvas.width = size;
  thickCanvas.height = size;
  const tCtx = thickCanvas.getContext('2d')!;
  const radGrad = tCtx.createRadialGradient(size * 0.5, size * 0.92, 18, size * 0.5, size * 0.45, size * 0.72);
  radGrad.addColorStop(0.0, 'rgb(42, 42, 42)');
  radGrad.addColorStop(0.45, 'rgb(145, 145, 145)');
  radGrad.addColorStop(1.0, 'rgb(242, 242, 242)');
  tCtx.fillStyle = radGrad;
  tCtx.fillRect(0, 0, size, size);

  // 叠加叶脉微通道权重，让强背光沿分支叶脉透出暖色丝光线
  tCtx.globalCompositeOperation = 'lighter';
  tCtx.globalAlpha = 0.28;
  tCtx.drawImage(heightCanvas, 0, 0);

  const veinDetailMap = new THREE.CanvasTexture(detailCanvas);
  veinDetailMap.colorSpace = THREE.SRGBColorSpace;
  veinDetailMap.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = maxAnisotropy;

  const thicknessMap = new THREE.CanvasTexture(thickCanvas);
  thicknessMap.colorSpace = THREE.NoColorSpace;

  return {
    veinDetailMap,
    normalMap,
    thicknessMap,
    dispose: () => {
      veinDetailMap.dispose();
      normalMap.dispose();
      thicknessMap.dispose();
    },
  };
}
