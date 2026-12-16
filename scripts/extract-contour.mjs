import { inflateSync, deflateSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 参考图 → 主体轮廓（主体无关）。
 *
 * 这是形体工作流的最上游：把一张真实剪影图客观地转成轮廓点列，
 * 替代"人凭印象手写轮廓"。输出严格遵守 `src/subjects/_shared/contour.ts`
 * 的 ContourPoint 契约，可直接被 `fit-subject.mjs` 当作拟合目标消费。
 *
 *   参考图(PNG) → Otsu 二值化 → 最大连通域 → 逐行外包络 → 等距重采样 → <name>-contour.ts
 *
 * 为什么取"逐行外包络"而不是逐枝条轮廓：
 *   mirrorContour 要求半边轮廓从顶端中线单调下行到底端中线，是单值函数
 *   x(y)。树冠内部镂空，但外轮廓在每个高度上仍唯一——取左右半宽的平均
 *   既满足单值约束，又比"只取右侧"更接近真实树形。
 *
 * 为什么用 Otsu 自动阈值：阈值是采集流程里唯一可能的手调点。Otsu 从
 * 直方图自动求类间方差最大的分割点，换一张对比度不同的图也无需改参数。
 *
 * 用法：
 *   node scripts/extract-contour.mjs \
 *     --image references/subjects/tree/oak-silhouette.png \
 *     --out src/subjects/flora/tree --name TREE --samples 64
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const imageArg = getArg('image', null);
if (!imageArg) {
  console.error('缺少 --image <png 路径>');
  process.exit(1);
}
const IMAGE_PATH = resolve(ROOT, imageArg);
const OUT_DIR = resolve(ROOT, getArg('out', 'D:/tmp/contour'));
const NAME = getArg('name', 'SUBJECT');
const SAMPLES = Number(getArg('samples', 64));
const HALF_WIDTH = Number(getArg('half-width', 1));
const DARK_IS_FOREGROUND = getArg('polarity', 'dark') === 'dark';
// 生成文件里 import 公共设施的相对路径。默认按规范输出位置
// src/subjects/<界>/<种>/ 的深度填写，换深度时用 --import-path 覆盖。
const IMPORT_PATH = getArg('import-path', '../../_shared/contour');
// 诊断叠加图是验证产物，不进源码树。默认写到临时目录，
// 需要随轮廓一起归档时用 --diag-dir 指定别的目录。
const DIAG_DIR = resolve(ROOT, getArg('diag-dir', 'D:/tmp/contour'));
mkdirSync(DIAG_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* 1) 最小 PNG 解码器（无第三方依赖；8bit 灰度/RGB/RGBA，非隔行）       */
/* ------------------------------------------------------------------ */

function decodePng(buf) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(signature)) throw new Error('不是合法 PNG');

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8) throw new Error(`只支持 8bit PNG，实际 ${bitDepth}`);
  if (interlace !== 0) throw new Error('不支持隔行 PNG');
  const channels = { 0: 1, 2: 3, 6: 4 }[colorType];
  if (!channels) throw new Error(`不支持的 colorType ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const v = raw[src + x];
      const a = x >= channels ? out[dst + x - channels] : 0;
      const b = y > 0 ? out[dst - stride + x] : 0;
      const c = x >= channels && y > 0 ? out[dst - stride + x - channels] : 0;
      let val = v;
      if (filter === 1) val = v + a;
      else if (filter === 2) val = v + b;
      else if (filter === 3) val = v + ((a + b) >> 1);
      else if (filter === 4) val = v + paeth(a, b, c);
      out[dst + x] = val & 0xff;
    }
  }
  return { width, height, channels, pixels: out };
}

function toLuminance(png) {
  const { width, height, channels, pixels } = png;
  const lum = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const p = i * channels;
    if (channels === 1) lum[i] = pixels[p];
    else lum[i] = Math.round(0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]);
  }
  return lum;
}

/* ------------------------------------------------------------------ */
/* 2) Otsu 自动二值化                                                   */
/* ------------------------------------------------------------------ */

function otsuThreshold(lum) {
  const hist = new Uint32Array(256);
  for (const v of lum) hist[v] += 1;
  let total = 0;
  let sum = 0;
  for (let t = 0; t < 256; t += 1) {
    total += hist[t];
    sum += t * hist[t];
  }
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 127;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

function binarize(lum, threshold) {
  const mask = new Uint8Array(lum.length);
  for (let i = 0; i < lum.length; i += 1) {
    mask[i] = DARK_IS_FOREGROUND
      ? lum[i] < threshold ? 1 : 0
      : lum[i] > threshold ? 1 : 0;
  }
  return mask;
}

/**
 * 只保留最大连通域。剪影素材常在主体外带有孤立的墨点、裁切标记或签名，
 * 它们会扩大外包围盒，把伪造的"尾巴"接在主体底部。8 连通用于保住
 * 抗锯齿造成的细枝对角连接；小碎片一律丢弃，不需要手调参数。
 */
function keepLargestComponent(mask, width, height) {
  const visited = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  const neighbors = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  let best = null;
  let bestSize = 0;

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;
    let top = 0;
    stack[top++] = start;
    visited[start] = 1;
    const component = [];
    while (top > 0) {
      const idx = stack[--top];
      component.push(idx);
      const x = idx % width;
      const y = Math.floor(idx / width);
      for (const [dx, dy] of neighbors) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const ni = ny * width + nx;
        if (mask[ni] && !visited[ni]) {
          visited[ni] = 1;
          stack[top++] = ni;
        }
      }
    }
    if (component.length > bestSize) {
      bestSize = component.length;
      best = component;
    }
  }

  const result = new Uint8Array(mask.length);
  if (best) for (const idx of best) result[idx] = 1;
  return result;
}

/* ------------------------------------------------------------------ */
/* 3) 逐行包络 → 单调半边轮廓                                           */
/* ------------------------------------------------------------------ */

function extractEnvelope(mask, width, height) {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error('图中没有前景像素，检查 --polarity');

  const center = (minX + maxX) / 2;
  const rows = [];
  let maxHalf = 1;
  for (let y = minY; y <= maxY; y += 1) {
    let rowMin = width;
    let rowMax = -1;
    for (let x = minX; x <= maxX; x += 1) {
      if (!mask[y * width + x]) continue;
      if (x < rowMin) rowMin = x;
      if (x > rowMax) rowMax = x;
    }
    if (rowMax < 0) continue;
    const half = ((rowMax - center) + (center - rowMin)) / 2;
    maxHalf = Math.max(maxHalf, half);
    rows.push({ y, half });
  }

  const cropWidth = maxX - minX + 1;
  const cropHeight = maxY - minY + 1;
  // 保持原始纵横比：底部 y=0，顶部 y=totalHeight
  const totalHeight = 2 * HALF_WIDTH * (cropHeight / cropWidth);

  const points = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const t = i / (SAMPLES - 1);
    const row = rows[Math.round(t * (rows.length - 1))];
    const yWorld = totalHeight * (1 - (row.y - minY) / cropHeight);
    const xWorld = (row.half / maxHalf) * HALF_WIDTH;
    points.push([xWorld, yWorld]);
  }

  // mirrorContour 契约：首尾必须落在中线 x=0
  points[0][0] = 0;
  points[points.length - 1][0] = 0;
  return { points, minX, maxX, minY, maxY, totalHeight };
}

/* ------------------------------------------------------------------ */
/* 4) PNG 编码（诊断叠加图，与 fit-subject 同一视觉语言）               */
/* ------------------------------------------------------------------ */

function encodePng(w, h, rgbBuf) {
  const crc32 = (buf) => {
    let c = ~0;
    for (let i = 0; i < buf.length; i += 1) {
      c ^= buf[i];
      for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 3 + 1)] = 0;
    rgbBuf.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ */
/* 5) 主流程                                                           */
/* ------------------------------------------------------------------ */

const png = decodePng(readFileSync(IMAGE_PATH));
const lum = toLuminance(png);
const threshold = otsuThreshold(lum);
const rawMask = binarize(lum, threshold);
const mask = keepLargestComponent(rawMask, png.width, png.height);
let rawPixels = 0;
let keptPixels = 0;
for (let i = 0; i < mask.length; i += 1) {
  if (rawMask[i]) rawPixels += 1;
  if (mask[i]) keptPixels += 1;
}
const { points, minX, maxX, minY, maxY } = extractEnvelope(mask, png.width, png.height);

const round = (v) => Math.round(v * 1000) / 1000;
const CONST = NAME.toUpperCase();
const stem = NAME.toLowerCase();
const tsPath = resolve(OUT_DIR, `${stem}-contour.ts`);
const diagPath = resolve(DIAG_DIR, `${stem}-contour.png`);

const pointLines = points
  .map(([x, y], i) => {
    const tag = i === 0 ? '  // 顶端中线' : i === points.length - 1 ? '  // 底端中线' : '';
    return `  [${round(x)}, ${round(y)}],${tag}`;
  })
  .join('\n');

// 共享核心的 import 根路径：默认输出位置 src/subjects/<界>/<种>/ 的深度。
// contour 与 crownEnvelope 同在 _shared/ 下，只需替换文件名。
const SHARED_DIR = IMPORT_PATH.replace(/\/[^/]+$/, '');
const CONTOUR_IMPORT = `${SHARED_DIR}/contour`;
const ENVELOPE_IMPORT = `${SHARED_DIR}/crownEnvelope`;

const ts = `import { mirrorContour, type ContourPoint } from '${CONTOUR_IMPORT}';
import { createCrownEnvelope, type CrownEnvelope } from '${ENVELOPE_IMPORT}';

/**
 * ${NAME} 主体：轮廓 + 冠层包络，由 scripts/extract-contour.mjs 从真实图采集。
 *
 * 这是形体工作流里人工判断点被移除后的产物：轮廓不再手写，
 * 而是对参考剪影做 Otsu 二值化 + 逐行外包络 + 等距重采样得到。
 * 数据源与许可见 references/subjects/tree/SOURCES.md。
 *
 * 一个文件即一个完整 subject —— 换主体只需换一张图重跑采集命令。
 * 重新采集：npm run extract -- --image <png> --out <dir> --name ${NAME}
 */
const ${CONST}_HALF: readonly ContourPoint[] = [
${pointLines}
];

/** 完整闭合轮廓（左右镜像） */
export const ${CONST}_CONTOUR: ContourPoint[] = mirrorContour(${CONST}_HALF);

/** 冠层包络：归一化高度 → 半宽，供场景约束形体用 */
export const ${CONST}_ENVELOPE: CrownEnvelope = createCrownEnvelope(${CONST}_CONTOUR);
`;
writeFileSync(tsPath, ts);

// 诊断图：原始二值前景(暗灰) + 采集轮廓(亮) 叠加，一眼确认采集质量
const rgb = Buffer.alloc(png.width * png.height * 3);
for (let i = 0; i < png.width * png.height; i += 1) {
  const v = mask[i] ? 70 : 16;
  rgb[i * 3] = v;
  rgb[i * 3 + 1] = v;
  rgb[i * 3 + 2] = v;
}
// 把轮廓点画回图像坐标（仅画右半边 + 镜像）
for (const [xWorld, yWorld] of points) {
  const spanX = maxX - minX + 1;
  const spanY = maxY - minY + 1;
  const totalHeight = 2 * HALF_WIDTH * (spanY / spanX);
  const px = Math.round((minX + maxX) / 2 + (xWorld / HALF_WIDTH) * (spanX / 2));
  const py = Math.round(minY + (1 - yWorld / totalHeight) * spanY);
  for (const sx of [px, Math.round((minX + maxX) - px)]) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const xx = sx + dx;
        const yy = py + dy;
        if (xx < 0 || xx >= png.width || yy < 0 || yy >= png.height) continue;
        const k = (yy * png.width + xx) * 3;
        rgb[k] = 235;
        rgb[k + 1] = 90;
        rgb[k + 2] = 90;
      }
    }
  }
}
writeFileSync(diagPath, encodePng(png.width, png.height, rgb));

console.log(`[${stem}] image ${png.width}x${png.height}  Otsu threshold ${threshold}`);
if (rawPixels > keptPixels) {
  console.log(`[${stem}] ignored ${rawPixels - keptPixels} px in smaller connected components`);
}
console.log(`[${stem}] half-contour ${points.length} points, height ${round(2 * HALF_WIDTH * ((maxY - minY + 1) / (maxX - minX + 1)))}`);
console.log(`[${stem}] wrote ${tsPath}`);
console.log(`[${stem}] wrote ${diagPath}`);
