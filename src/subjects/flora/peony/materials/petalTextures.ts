import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../../utils/random';
import {
  canvasToTexture,
  createHeightField,
  createTextureDisposer,
  heightFieldToDetailCanvas,
  heightFieldToNormalCanvas,
} from '../../../../sources/procedural/botanical';

export interface BotanicalPetalTextures {
  /** 维管纹理与细胞级肌理增益图（SRGBColorSpace） */
  veinDetailMap: THREE.CanvasTexture;
  /** 由分支维管高度场通过 Sobel 算子生成的切线空间法线贴图（NoColorSpace） */
  normalMap: THREE.CanvasTexture;
  /** 次表面散射厚度贴图：越靠近薄边与柔膜越透光（NoColorSpace） */
  thicknessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * 程序化生成牡丹花瓣植物学微结构贴图组（零外部资源依赖）。
 *
 * 贴图管线本身（高度场 → 法线 / 明细 / 厚度）已经抽到
 * `sources/procedural/botanical/heightFieldTextures.ts`，这里只负责“画什么”。
 */
export function createBotanicalPetalTextures(maxAnisotropy = 4): BotanicalPetalTextures {
  const size = 1024;
  // 下面的绝对尺寸都是按 512 画布调出来的；放大画布时统一按 k 缩放，
  // 这样提高贴图分辨率不会改变纹理的大尺度比例。
  const k = size / 512;
  const rng = createSeededRandom(442026);

  const field = createHeightField(size, 96);
  const hCtx = field.ctx;

  // 纵向极细真丝纤维纹理（消除塑料光面）
  for (let i = 0; i < 2600; i++) {
    const x = randRange(rng, 24 * k, size - 24 * k);
    const y0 = randRange(rng, size * 0.08, size * 0.92);
    const len = randRange(rng, 45, 160) * k;
    const drift = (x - size * 0.5) * 0.14 + randRange(rng, -8, 8) * k;
    hCtx.strokeStyle = rng() > 0.5 ? 'rgba(135,135,135,0.09)' : 'rgba(65,65,65,0.08)';
    hCtx.lineWidth = randRange(rng, 0.7, 1.5) * k;
    hCtx.beginPath();
    hCtx.moveTo(x, y0);
    hCtx.quadraticCurveTo(x + drift * 0.5, y0 - len * 0.5, x + drift, y0 - len);
    hCtx.stroke();
  }

  // 表皮乳突细胞：花瓣表面之所以是“天鹅绒”而不是“塑料”，
  // 是因为密布的圆锥形表皮细胞把高光打散成无数细碎的方向性闪点。
  // 这里用大量低幅度小圆点铺一层微起伏，法线贴图随之带上细胞级颗粒。
  for (let i = 0; i < 22000; i++) {
    const x = randRange(rng, 0, size);
    const y = randRange(rng, 0, size);
    const r = randRange(rng, 0.9, 2.3) * k;
    hCtx.fillStyle =
      rng() > 0.5
        ? `rgba(168,168,168,${randRange(rng, 0.05, 0.13)})`
        : `rgba(58,58,58,${randRange(rng, 0.04, 0.1)})`;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();
  }

  // 递归绘制有机弯曲分支叶脉（UV.y = 0 在 Canvas 底部 y = size）
  const drawOrganicVein = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    width: number,
    alpha: number,
    depth: number,
  ) => {
    if (depth <= 0 || length < 18 * k) return;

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
  const rootY = size + 6 * k;
  const fanCount = 13;
  for (let i = 0; i < fanCount; i++) {
    const t = i / (fanCount - 1) - 0.5;
    const xStart = size * 0.5 + t * 52 * k;
    const angle = t * 1.15 + randRange(rng, -0.04, 0.04);
    const len = size * (0.42 - Math.abs(t) * 0.14 + randRange(rng, 0, 0.06));
    drawOrganicVein(xStart, rootY, angle, len, (3.2 - Math.abs(t) * 1.1) * k, 0.42, 3);
  }

  const normalCanvas = heightFieldToNormalCanvas(field, { strength: 2.8 });
  const detailCanvas = heightFieldToDetailCanvas(field, { floor: 196, gain: 56 });

  // 透光厚度图：基部花爪厚实低透，上部花缘与脉间薄膜高透
  const thickCanvas = document.createElement('canvas');
  thickCanvas.width = size;
  thickCanvas.height = size;
  const tCtx = thickCanvas.getContext('2d');
  if (!tCtx) throw new Error('无法创建厚度贴图画布。');
  const radGrad = tCtx.createRadialGradient(
    size * 0.5,
    size * 0.92,
    18 * k,
    size * 0.5,
    size * 0.45,
    size * 0.72,
  );
  radGrad.addColorStop(0.0, 'rgb(42, 42, 42)');
  radGrad.addColorStop(0.45, 'rgb(145, 145, 145)');
  radGrad.addColorStop(1.0, 'rgb(242, 242, 242)');
  tCtx.fillStyle = radGrad;
  tCtx.fillRect(0, 0, size, size);

  // 叠加叶脉微通道权重，让强背光沿分支叶脉透出暖色丝光线
  tCtx.globalCompositeOperation = 'lighter';
  tCtx.globalAlpha = 0.28;
  tCtx.drawImage(field.canvas, 0, 0);

  const veinDetailMap = canvasToTexture(detailCanvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
  });
  const normalMap = canvasToTexture(normalCanvas, {
    colorSpace: THREE.NoColorSpace,
    anisotropy: maxAnisotropy,
  });
  const thicknessMap = canvasToTexture(thickCanvas, {
    colorSpace: THREE.NoColorSpace,
  });

  return {
    veinDetailMap,
    normalMap,
    thicknessMap,
    dispose: createTextureDisposer([veinDetailMap, normalMap, thicknessMap]),
  };
}
