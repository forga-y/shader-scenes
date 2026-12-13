import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';

export interface PeonyLeafTextures {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * 牡丹叶片程序化贴图：
 * 以主脉 + 侧脉高度场生成法线，并叠加低饱和的叶绿素色差。
 * 零外部贴图依赖，与花瓣贴图一样在场景销毁时统一释放。
 */
export function createPeonyLeafTextures(maxAnisotropy = 4): PeonyLeafTextures {
  const size = 512;
  const rng = createSeededRandom(718204);

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  hCtx.fillStyle = 'rgb(122, 122, 122)';
  hCtx.fillRect(0, 0, size, size);

  // 低幅度细胞/叶面起伏，避免法线完全平直
  for (let i = 0; i < 900; i++) {
    const x = randRange(rng, 0, size);
    const y = randRange(rng, 0, size);
    const r = randRange(rng, 1, 5);
    hCtx.fillStyle =
      rng() > 0.5 ? `rgba(150,150,150,${randRange(rng, 0.02, 0.07)})` : `rgba(95,95,95,${randRange(rng, 0.02, 0.06)})`;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();
  }

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#1a422c';
  cCtx.fillRect(0, 0, size, size);

  // 从叶基向叶尖的主脉
  hCtx.strokeStyle = 'rgba(225,225,225,0.72)';
  hCtx.lineWidth = 4.2;
  hCtx.lineCap = 'round';
  hCtx.beginPath();
  hCtx.moveTo(size * 0.5, size + 10);
  hCtx.quadraticCurveTo(size * 0.5 + 10, size * 0.56, size * 0.5, -4);
  hCtx.stroke();

  cCtx.strokeStyle = 'rgba(84, 142, 100, 0.85)';
  cCtx.lineWidth = 4.2;
  cCtx.lineCap = 'round';
  cCtx.beginPath();
  cCtx.moveTo(size * 0.5, size + 10);
  cCtx.quadraticCurveTo(size * 0.5 + 10, size * 0.56, size * 0.5, -4);
  cCtx.stroke();

  const drawVein = (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    controlX: number,
    controlY: number,
    width: number,
    alpha: number,
    color: string,
  ) => {
    hCtx.strokeStyle = `rgba(230,230,230,${alpha})`;
    hCtx.lineWidth = width;
    hCtx.beginPath();
    hCtx.moveTo(startX, startY);
    hCtx.quadraticCurveTo(controlX, controlY, endX, endY);
    hCtx.stroke();

    cCtx.strokeStyle = color;
    cCtx.lineWidth = width;
    cCtx.beginPath();
    cCtx.moveTo(startX, startY);
    cCtx.quadraticCurveTo(controlX, controlY, endX, endY);
    cCtx.stroke();
  };

  // 7 对侧脉，向叶尖方向斜向展开
  for (let i = 0; i < 7; i++) {
    const v = 0.12 + i * 0.115;
    const startY = size - v * size;
    const length = size * (0.24 - i * 0.017);
    const side = i % 2 === 0 ? 1 : -1;
    const startX = size * 0.5;
    const endX = size * 0.5 + side * length;
    const endY = startY - length * 0.52;
    const controlX = size * 0.5 + side * length * 0.42;
    const controlY = startY - length * 0.08;
    const alpha = 0.42 - i * 0.035;
    drawVein(startX, startY, endX, endY, controlX, controlY, 2.1 - i * 0.14, alpha, `rgba(86, 150, 104, ${0.48 - i * 0.03})`);

    // 二级细脉
    for (let j = 0; j < 2; j++) {
      const t = 0.46 + j * 0.25;
      const branchX = startX + (endX - startX) * t;
      const branchY = startY + (endY - startY) * t;
      const branchSide = j % 2 === 0 ? -side : side;
      drawVein(
        branchX,
        branchY,
        branchX + branchSide * length * 0.22,
        branchY - length * 0.2,
        branchX + branchSide * length * 0.1,
        branchY - length * 0.04,
        1.1,
        0.28,
        'rgba(92, 156, 110, 0.34)',
      );
    }
  }

  // 叶缘轻微色差，避免整片纯色
  const gradient = cCtx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, 'rgba(20, 60, 38, 0.12)');
  gradient.addColorStop(0.55, 'rgba(30, 85, 52, 0.02)');
  gradient.addColorStop(1, 'rgba(8, 35, 22, 0.18)');
  cCtx.fillStyle = gradient;
  cCtx.fillRect(0, 0, size, size);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;

  // Sobel 法线
  const src = hCtx.getImageData(0, 0, size, size).data;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;

  const sample = (px: number, py: number) => {
    const x = Math.max(0, Math.min(size - 1, px));
    const y = Math.max(0, Math.min(size - 1, py));
    return src[(y * size + x) * 4] / 255;
  };

  const strength = 2.2;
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
      const nz = 1;
      const invLen = 1 / Math.hypot(dx, dy, nz);
      const index = (y * size + x) * 4;
      nData[index] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nData[index + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      nData[index + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nData[index + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = maxAnisotropy;

  return {
    colorMap,
    normalMap,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
    },
  };
}

export function createPeonyLeafMaterial(
  textures: PeonyLeafTextures,
  isSoftwareGl: boolean,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.colorMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(isSoftwareGl ? 0.45 : 0.72, isSoftwareGl ? 0.45 : 0.72),
    roughness: isSoftwareGl ? 0.66 : 0.52,
    metalness: 0.01,
    emissive: new THREE.Color('#07180f'),
    emissiveIntensity: 0.7,
    sheen: 0.4,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#4e8c62'),
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.36,
    side: THREE.DoubleSide,
  });
}
