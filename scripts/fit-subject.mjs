import { buildSync } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { SUBJECT_SPECS } from './subject-specs.mjs';

/**
 * 主体形体拟合器（主体无关）。
 *
 *   轮廓（人工可读、可改的唯一介入点）
 *        ↓ 栅格化为目标剪影
 *   目标掩码
 *        ↓ 坐标下降，最大化 IoU(SDF 前视剪影, 目标掩码)
 *   收敛的形体参数
 *
 * 为什么这么做：手调三维参数（椭球位置/半径/融合半径）**没有目标函数**，
 * 十几个参数互相耦合，肉眼在"像熊/像狮/像猫"之间来回漂，永远不会收敛。
 * 有了轮廓就有了唯一可度量的目标，剩下的是可解的优化问题。
 *
 * 主体知识全部来自 `subject-specs.mjs`；本文件不含任何主体专有逻辑。
 * 加一个新主体 = 加一条描述符 + 一个轮廓文件。
 *
 * 用法：
 *   node scripts/fit-subject.mjs --subject tiger
 *   node scripts/fit-subject.mjs --subject tiger --size 112 --out D:/tmp/fit
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const subjectId = getArg('subject', 'tiger');
const spec = SUBJECT_SPECS[subjectId];
if (!spec) {
  console.error(`未知主体 "${subjectId}"。可用：${Object.keys(SUBJECT_SPECS).join(', ')}`);
  process.exit(1);
}

const OUT_DIR = getArg('out', 'D:/tmp/fit');
const SIZE = Number(getArg('size', 96));
const MAX_PASSES = Number(getArg('passes', 30));
mkdirSync(OUT_DIR, { recursive: true });

const abs = (p) => JSON.stringify(resolve(ROOT, p).replace(/\\/g, '/'));

// ---- 1) 把真实 TS 模块打成 ESM，避免在脚本里复制一份 SDF（复制必然漂移） ----
const entryPath = resolve(OUT_DIR, '_fit-entry.ts');
writeFileSync(
  entryPath,
  `export { ${spec.factoryExport}, ${spec.paramsExport} } from ${abs(spec.headSdfModule)};
export { ${spec.contourExport} } from ${abs(spec.contourModule)};
export {
  rasterizePolygon, sdfSilhouette, tightCrop, normalizeMask, iou, contourBounds,
} from ${abs('src/subjects/_shared/contour.ts')};
`,
);

const bundlePath = resolve(OUT_DIR, '_fit-bundle.mjs');
buildSync({
  entryPoints: [entryPath],
  outfile: bundlePath,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  logLevel: 'error',
});

const M = await import(pathToFileURL(bundlePath).href);

const createSdf = M[spec.factoryExport];
const defaultParams = M[spec.paramsExport];
const contour = M[spec.contourExport];

// ---- 2) 目标剪影 ----
const BOUNDS = spec.bounds;
const targetMask = M.normalizeMask(
  M.tightCrop(M.rasterizePolygon(contour, SIZE, SIZE, BOUNDS)),
  SIZE,
);

// ---- 3) 评分：SDF 前视剪影与目标的 IoU ----
const score = (params) => {
  const sdf = createSdf(params);
  const sil = M.sdfSilhouette(sdf, SIZE, SIZE, BOUNDS, spec.zMax, spec.zMin, 40);
  return M.iou(targetMask, M.normalizeMask(M.tightCrop(sil), SIZE));
};

// ---- 4) 坐标下降 + 步长收缩 ----
let params = { ...defaultParams };
let best = score(params);
const startScore = best;
console.log(`[${subjectId}] start IoU ${best.toFixed(4)}`);

const steps = {};
for (const k of Object.keys(spec.space)) steps[k] = 0.05;

let evals = 1;
for (let pass = 0; pass < MAX_PASSES; pass += 1) {
  let improved = false;
  for (const key of Object.keys(spec.space)) {
    const [lo, hi] = spec.space[key];
    const step = steps[key];
    let bestLocal = best;
    let bestVal = params[key];

    for (const delta of [step, -step]) {
      const candidate = params[key] + delta;
      if (candidate < lo || candidate > hi) continue;
      const s = score({ ...params, [key]: candidate });
      evals += 1;
      if (s > bestLocal + 1e-6) {
        bestLocal = s;
        bestVal = candidate;
      }
    }

    if (bestLocal > best + 1e-6) {
      params[key] = bestVal;
      best = bestLocal;
      improved = true;
    }
  }

  if (!improved) {
    for (const k of Object.keys(steps)) steps[k] *= 0.55;
    const meanStep = Object.values(steps).reduce((a, b) => a + b, 0) / Object.keys(steps).length;
    if (meanStep < 0.0035) break;
  }
  if (pass % 3 === 0) console.log(`  pass ${pass + 1}  IoU ${best.toFixed(4)}  evals ${evals}`);
}

console.log(`[${subjectId}] final IoU ${best.toFixed(4)}  (start ${startScore.toFixed(4)})  evals ${evals}\n`);

// ---- 5) 可直接粘回参数表的代码块 ----
const round = (v) => Math.round(v * 1000) / 1000;
const block = Object.keys(defaultParams)
  .map((k) => `  ${k}: ${round(params[k])},`)
  .join('\n');
console.log(`export const ${spec.paramsExport}: TigerHeadParams = {\n${block}\n};`);

// ---- 6) 可视化：目标=红、拟合=绿、重合=黄 ----
const silFinal = M.sdfSilhouette(
  createSdf(params), SIZE, SIZE, BOUNDS, spec.zMax, spec.zMin, 64,
);
const fitMask = M.normalizeMask(M.tightCrop(silFinal), SIZE);
const rgb = Buffer.alloc(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i += 1) {
  const t = targetMask[i];
  const f = fitMask[i];
  rgb[i * 3] = t ? 210 : 12;
  rgb[i * 3 + 1] = f ? 210 : 12;
  rgb[i * 3 + 2] = t && f ? 90 : 12;
}
writeFileSync(resolve(OUT_DIR, `${subjectId}-fit-overlay.png`), encodePng(SIZE, SIZE, rgb));
writeFileSync(resolve(OUT_DIR, `${subjectId}-contour.png`), encodeMaskPng(SIZE, SIZE, targetMask));
writeFileSync(resolve(OUT_DIR, `${subjectId}-params.json`), JSON.stringify(params, null, 2));
console.log(`wrote ${OUT_DIR}/${subjectId}-fit-overlay.png`);

// ---- PNG 编码（RGB，无依赖） ----
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(w, h, rgbBuf) {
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

function encodeMaskPng(w, h, mask) {
  const rgbBuf = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i += 1) {
    const v = mask[i] ? 235 : 10;
    rgbBuf[i * 3] = v;
    rgbBuf[i * 3 + 1] = v;
    rgbBuf[i * 3 + 2] = v;
  }
  return encodePng(w, h, rgbBuf);
}
