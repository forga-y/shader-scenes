import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng, otsuThreshold, toLuminance } from './lib/png.mjs';

/**
 * 参考剪影树 → 可复用的树形骨架数据（枝干折线 + 逐点半径 + flow 拓扑）。
 *
 * 这是「图片 → 轮廓」之外的第二条采集链路：轮廓只记录外包围盒，树冠内部的
 * 枝干结构全丢了，只能靠手调参数重新程序化；本脚本直接从墨线笔画里提取
 * **真实枝干骨架**（Zhang-Suen 细化 + 距离变换求粗细 + 图分解成折线链），
 * 输出 `<name>-branches.ts`，供 `createTreeSubject()` 确定性生成 3D 能量丝。
 *
 *   参考图(PNG) → Otsu 二值化 → 最大连通域 → 缩放 → Zhang-Suen 细化
 *   → 短毛刺剪除 → 骨架求交/端点图 → 折线链 + RDP 简化
 *   → 距离变换半径 → 从树根 BFS 定向并计算 flow → <name>-branches.ts
 *
 * 所有阈值都是算法常量（Otsu 自动阈值、毛刺长度、RDP 容差），不针对某张图手调。
 *
 * 用法：
 *   node scripts/extract-tree.mjs \
 *     --image references/subjects/tree/willow-silhouette.png \
 *     --out src/subjects/flora/tree --name WILLOW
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
const NAME = getArg('name', 'TREE');
const MAX_DIM = Number(getArg('max-dim', 1100));
const DARK_IS_FOREGROUND = getArg('polarity', 'dark') === 'dark';
const SPUR_LEN = Number(getArg('spur', 5));
const RDP_EPS = Number(getArg('rdp', 0.9));
const DIAG_DIR = resolve(ROOT, getArg('diag-dir', 'D:/tmp/contour'));
mkdirSync(DIAG_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* 二值化 / 连通域                                                      */
/* ------------------------------------------------------------------ */

function binarize(lum, threshold) {
  const mask = new Uint8Array(lum.length);
  for (let i = 0; i < lum.length; i += 1) {
    mask[i] = DARK_IS_FOREGROUND
      ? lum[i] < threshold ? 1 : 0
      : lum[i] > threshold ? 1 : 0;
  }
  return mask;
}

const NEIGHBORS8 = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** 缩放二值掩码：块内前景覆盖率 >= 0.25 记为前景（保住 1–2px 细枝） */
function downscaleMask(mask, width, height, maxDim) {
  const scale = Math.min(1, maxDim / Math.max(width, height));
  if (scale >= 1) return { mask, width, height, scale: 1 };
  const dw = Math.max(1, Math.round(width * scale));
  const dh = Math.max(1, Math.round(height * scale));
  const out = new Uint8Array(dw * dh);
  for (let dy = 0; dy < dh; dy += 1) {
    const y0 = Math.floor((dy * height) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * height) / dh));
    for (let dx = 0; dx < dw; dx += 1) {
      const x0 = Math.floor((dx * width) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * width) / dw));
      let count = 0;
      let total = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          total += 1;
          if (mask[y * width + x]) count += 1;
        }
      }
      if (count / total >= 0.25) out[dy * dw + dx] = 1;
    }
  }
  return { mask: out, width: dw, height: dh, scale };
}

function keepLargestComponent(mask, width, height) {
  const visited = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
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
      for (const [dx, dy] of NEIGHBORS8) {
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
/* Zhang-Suen 细化（1px 骨架）                                          */
/* ------------------------------------------------------------------ */

function thinZhangSuen(mask, width, height) {
  const skel = mask.slice();
  const remove = [];
  let changed = true;
  let guard = 0;
  while (changed && guard < 200) {
    changed = false;
    guard += 1;
    for (let sub = 0; sub < 2; sub += 1) {
      remove.length = 0;
      for (let y = 1; y < height - 1; y += 1) {
        const row = y * width;
        for (let x = 1; x < width - 1; x += 1) {
          const i = row + x;
          if (!skel[i]) continue;
          const p2 = skel[i - width];
          const p3 = skel[i - width + 1];
          const p4 = skel[i + 1];
          const p5 = skel[i + width + 1];
          const p6 = skel[i + width];
          const p7 = skel[i + width - 1];
          const p8 = skel[i - 1];
          const p9 = skel[i - width - 1];
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          // 0→1 跃迁次数（围绕 P2..P9 一圈）
          const a =
            (p2 === 0 && p3 === 1 ? 1 : 0) +
            (p3 === 0 && p4 === 1 ? 1 : 0) +
            (p4 === 0 && p5 === 1 ? 1 : 0) +
            (p5 === 0 && p6 === 1 ? 1 : 0) +
            (p6 === 0 && p7 === 1 ? 1 : 0) +
            (p7 === 0 && p8 === 1 ? 1 : 0) +
            (p8 === 0 && p9 === 1 ? 1 : 0) +
            (p9 === 0 && p2 === 1 ? 1 : 0);
          if (a !== 1) continue;
          if (sub === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          remove.push(i);
        }
      }
      if (remove.length > 0) {
        changed = true;
        for (const i of remove) skel[i] = 0;
      }
    }
  }
  return skel;
}

/* ------------------------------------------------------------------ */
/* 距离变换（3-4 chamfer）→ 笔画半宽                                    */
/* ------------------------------------------------------------------ */

function chamferRadius(mask, width, height) {
  const INF = 1e9;
  const dist = new Float32Array(width * height);
  for (let i = 0; i < dist.length; i += 1) dist[i] = mask[i] ? INF : 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (!mask[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i - width] + 3, dist[i - 1] + 3, dist[i - width - 1] + 4, dist[i - width + 1] + 4);
      dist[i] = d;
    }
  }
  for (let y = height - 2; y >= 1; y -= 1) {
    for (let x = width - 2; x >= 1; x -= 1) {
      const i = y * width + x;
      if (!mask[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i + width] + 3, dist[i + 1] + 3, dist[i + width + 1] + 4, dist[i + width - 1] + 4);
      dist[i] = d;
    }
  }
  return dist;
}

/* ------------------------------------------------------------------ */
/* 骨架清理：8 邻域度数、短毛刺剪除                                      */
/* ------------------------------------------------------------------ */

function neighborCount(skel, width, height, i) {
  const x = i % width;
  const y = (i - x) / width;
  let count = 0;
  for (const [dx, dy] of NEIGHBORS8) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
    if (skel[ny * width + nx]) count += 1;
  }
  return count;
}

function skeletonNeighbors(skel, width, height, i, out) {
  const x = i % width;
  const y = (i - x) / width;
  out.length = 0;
  for (const [dx, dy] of NEIGHBORS8) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
    const ni = ny * width + nx;
    if (skel[ni]) out.push(ni);
  }
  return out;
}

/** 剪掉附着在分叉点上的短毛刺（手绘线条边缘毛边在细化后留下的 1–5px 小刺） */
function pruneSpurs(skel, width, height, maxLen) {
  let totalPruned = 0;
  for (let pass = 0; pass < 3; pass += 1) {
    const deg = new Uint8Array(width * height);
    let endpoints = [];
    for (let i = 0; i < skel.length; i += 1) {
      if (!skel[i]) continue;
      const d = neighborCount(skel, width, height, i);
      deg[i] = d;
      if (d === 1) endpoints.push(i);
    }
    const remove = [];
    const seen = new Uint8Array(width * height);
    const nb = [];
    for (const start of endpoints) {
      if (seen[start] || !skel[start]) continue;
      const chain = [start];
      seen[start] = 1;
      let prev = -1;
      let cur = start;
      let hitJunction = false;
      for (let step = 0; step < maxLen + 2; step += 1) {
        skeletonNeighbors(skel, width, height, cur, nb);
        let next = -1;
        for (const n of nb) if (n !== prev && !seen[n]) { next = n; break; }
        if (next < 0) break;
        if (deg[next] >= 3) { hitJunction = true; break; }
        chain.push(next);
        seen[next] = 1;
        prev = cur;
        cur = next;
      }
      if (hitJunction && chain.length <= maxLen) {
        for (const p of chain) remove.push(p);
      }
    }
    if (remove.length === 0) break;
    for (const p of remove) skel[p] = 0;
    totalPruned += remove.length;
  }
  return totalPruned;
}

/* ------------------------------------------------------------------ */
/* 折线简化（Ramer-Douglas-Peucker）                                     */
/* ------------------------------------------------------------------ */

function simplifyRdp(points, eps) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = points[a].x;
    const ay = points[a].y;
    const bx = points[b].x;
    const by = points[b].y;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-6;
    let maxDist = 0;
    let maxIdx = -1;
    for (let i = a + 1; i < b; i += 1) {
      const p = points[i];
      const dist = Math.abs(dy * p.x - dx * p.y + bx * ay - by * ax) / len;
      if (dist > maxDist) {
        maxDist = dist;
        maxIdx = i;
      }
    }
    if (maxDist > eps && maxIdx > 0) {
      keep[maxIdx] = 1;
      stack.push([a, maxIdx], [maxIdx, b]);
    }
  }
  const out = [];
  for (let i = 0; i < points.length; i += 1) if (keep[i]) out.push(points[i]);
  return out;
}

/* ------------------------------------------------------------------ */
/* 主流程                                                               */
/* ------------------------------------------------------------------ */

const t0 = Date.now();
const png = decodePng(readFileSync(IMAGE_PATH));
const lum = toLuminance(png);
const threshold = otsuThreshold(lum);
const rawMask = binarize(lum, threshold);
const scaled = downscaleMask(rawMask, png.width, png.height, MAX_DIM);
const width = scaled.width;
const height = scaled.height;
const mask = keepLargestComponent(scaled.mask, width, height);
const radiusMap = chamferRadius(mask, width, height);
const radiusPxAt = (i) => Math.max(0.55, radiusMap[i] / 3);

const skel = thinZhangSuen(mask, width, height);
const pruned = pruneSpurs(skel, width, height, SPUR_LEN);

// 掩码包围盒（归一化用，与轮廓采集保持同一套 halfWidth=1 约定）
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
if (maxX < 0) {
  console.error('图中没有前景像素，检查 --polarity');
  process.exit(1);
}
const cropW = maxX - minX + 1;
const cropH = maxY - minY + 1;
const centerX = (minX + maxX) / 2;
const halfSpan = cropW / 2;

// ---- 骨架像素度数 & 节点聚类 ----
const deg = new Uint8Array(width * height);
const skelPixels = [];
for (let i = 0; i < skel.length; i += 1) {
  if (!skel[i]) continue;
  skelPixels.push(i);
  deg[i] = neighborCount(skel, width, height, i);
}
const nodeId = new Int32Array(width * height).fill(-1);
const nodes = []; // { pixels, x, y, r }
const queue = [];
for (const start of skelPixels) {
  if (deg[start] === 2 || deg[start] === 0 || nodeId[start] >= 0) continue;
  const id = nodes.length;
  const pixels = [];
  queue.length = 0;
  queue.push(start);
  nodeId[start] = id;
  for (let qh = 0; qh < queue.length; qh += 1) {
    const cur = queue[qh];
    pixels.push(cur);
    const cx = cur % width;
    const cy = (cur - cx) / width;
    for (const [dx, dy] of NEIGHBORS8) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const ni = ny * width + nx;
      if (!skel[ni] || deg[ni] === 2 || deg[ni] === 0 || nodeId[ni] >= 0) continue;
      nodeId[ni] = id;
      queue.push(ni);
    }
  }
  let sx = 0;
  let sy = 0;
  let sr = 0;
  for (const p of pixels) {
    const px = p % width;
    const py = (p - px) / width;
    sx += px;
    sy += py;
    sr += radiusPxAt(p);
  }
  nodes.push({ pixels, x: sx / pixels.length, y: sy / pixels.length, r: sr / pixels.length, deg: 0 });
}

// ---- 沿 degree-2 像素追踪链 ----
const used = new Uint8Array(width * height);
const rawChains = []; // { a, b, pixels: [idx...] } 含节点中心占位
const nb = [];
for (const node of nodes) {
  const id = nodeId[node.pixels[0]];
  for (const nodePx of node.pixels) {
    skeletonNeighbors(skel, width, height, nodePx, nb);
    for (const first of nb) {
      if (deg[first] !== 2 || used[first]) continue;
      const chainPixels = [];
      let prev = nodePx;
      let cur = first;
      let endNode = -1;
      let guard = 0;
      while (guard < 100000) {
        guard += 1;
        used[cur] = 1;
        chainPixels.push(cur);
        skeletonNeighbors(skel, width, height, cur, nb);
        let next = -1;
        for (const n of nb) {
          if (n === prev) continue;
          if (deg[n] !== 2 || nodeId[n] >= 0) {
            if (nodeId[n] >= 0) { endNode = nodeId[n]; next = n; break; }
            continue;
          }
          if (!used[n]) { next = n; break; }
        }
        if (endNode >= 0) break;
        if (next < 0) break;
        prev = cur;
        cur = next;
      }
      if (chainPixels.length === 0) continue;
      rawChains.push({ a: id, b: endNode, pixels: chainPixels });
    }
  }
}

// 该节点度数按链数计
for (const chain of rawChains) {
  if (chain.b >= 0) {
    nodes[chain.a].deg += 1;
    nodes[chain.b].deg += 1;
  } else {
    nodes[chain.a].deg += 1;
  }
}

// ---- 组织折线（节点中心 + 像素 + 节点中心），简化，计算半径 ----
let chains = rawChains.map((chain) => {
  const rawPts = [];
  const a = nodes[chain.a];
  rawPts.push({ x: a.x, y: a.y, r: a.r });
  chain.pixels.forEach((p, i) => {
    const px = p % width;
    const py = (p - px) / width;
    // 首尾像素与节点中心重叠感：仍以实际像素为准
    rawPts.push({ x: px, y: py, r: radiusPxAt(p), idx: i });
  });
  if (chain.b >= 0) {
    const b = nodes[chain.b];
    rawPts.push({ x: b.x, y: b.y, r: b.r });
  }
  // 路径弧长（像素）
  let length = 0;
  for (let i = 1; i < rawPts.length; i += 1) {
    length += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].y - rawPts[i - 1].y);
  }
  const meanR = rawPts.reduce((s, p) => s + p.r, 0) / rawPts.length;
  return { a: chain.a, b: chain.b, rawPts, length, meanR, bottomY: Math.max(...rawPts.map((p) => p.y)) };
});

// 丢弃追踪失败的死胡同（b < 0）与首尾同节点的自环碎片，再丢弃过短零头
chains = chains.filter((c) => c.b >= 0 && c.a !== c.b && c.length >= 1.5);

// 只保留与主骨架连通的最大分量（节点图）
{
  const adj = new Map();
  for (let ci = 0; ci < chains.length; ci += 1) {
    const c = chains[ci];
    if (!adj.has(c.a)) adj.set(c.a, []);
    adj.get(c.a).push(ci);
    if (c.b >= 0) {
      if (!adj.has(c.b)) adj.set(c.b, []);
      adj.get(c.b).push(ci);
    }
  }
  // 从最粗的链端点出发做最大可达分量（树根所在分量）
  const visitedChain = new Uint8Array(chains.length);
  const keep = new Uint8Array(chains.length);
  let startNode = chains[0]?.a ?? 0;
  let widest = -1;
  for (const c of chains) if (c.meanR > widest) { widest = c.meanR; startNode = c.a; }
  const stack = [startNode];
  const visitedNode = new Set([startNode]);
  while (stack.length) {
    const n = stack.pop();
    for (const ci of adj.get(n) ?? []) {
      if (visitedChain[ci]) continue;
      visitedChain[ci] = 1;
      keep[ci] = 1;
      const c = chains[ci];
      const other = c.a === n ? c.b : c.a;
      if (other >= 0 && !visitedNode.has(other)) {
        visitedNode.add(other);
        stack.push(other);
      }
    }
  }
  chains = chains.filter((_, ci) => keep[ci]);
}

// 简化折线 + 半径平滑
let simplified = chains.map((chain) => {
  // 端点先保持，用 RDP 抽稀内点
  const pts = simplifyRdp(chain.rawPts, RDP_EPS);
  // 半径平滑：沿折线 3-tap（保留粗细渐变，去掉距离变换的像素台阶）
  const smoothed = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    return { x: p.x, y: p.y, r: 0.25 * a.r + 0.5 * p.r + 0.25 * b.r };
  });
  // 分段长度（用于 flow）
  const segLen = [0];
  for (let i = 1; i < smoothed.length; i += 1) {
    segLen.push(segLen[i - 1] + Math.hypot(smoothed[i].x - smoothed[i - 1].x, smoothed[i].y - smoothed[i - 1].y));
  }
  const meanR = smoothed.reduce((s, p) => s + p.r, 0) / smoothed.length;
  const bottomY = Math.max(...smoothed.map((p) => p.y));
  return { a: chain.a, b: chain.b, pts: smoothed, segLen, length: segLen[segLen.length - 1], meanR, bottomY };
});

/**
 * 合并度为 2 的节点两侧链。
 *
 * 骨架像素图在钝角/像素团处会把同一条主干切成多段（一条主干被侧枝节点拆成
 * 若干短链）；每段单独建管会在节点处出现接缝与重叠亮带（微距读成竹节）。
 * 度 2 节点不是分叉点，把两侧链拼成一条连续折线——后面的建管、光叶采样
 * 与 3D 深度都沿连续主干进行。
 */
function mergeDegree2Nodes(list) {
  const rebuild = (pts) => {
    const segLen = [0];
    for (let i = 1; i < pts.length; i += 1) {
      segLen.push(segLen[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const length = segLen[segLen.length - 1];
    const meanR = pts.reduce((s, p) => s + p.r, 0) / pts.length;
    const bottomY = Math.max(...pts.map((p) => p.y));
    return { segLen, length, meanR, bottomY };
  };
  let merged = true;
  while (merged) {
    merged = false;
    const inc = new Map();
    for (let ci = 0; ci < list.length; ci += 1) {
      const c = list[ci];
      for (const n of [c.a, c.b]) {
        const nodes = inc.get(n);
        if (nodes) nodes.push(ci);
        else inc.set(n, [ci]);
      }
    }
    for (const [node, ids] of inc) {
      if (ids.length !== 2 || ids[0] === ids[1]) continue;
      const i1 = ids[0];
      const i2 = ids[1];
      let c1 = list[i1];
      let c2 = list[i2];
      // c1 以 node 结尾
      if (c1.b !== node) c1 = { ...c1, a: c1.b, b: c1.a, pts: c1.pts.slice().reverse() };
      // c2 以 node 开头
      if (c2.a !== node) c2 = { ...c2, a: c2.b, b: c2.a, pts: c2.pts.slice().reverse() };
      if (c1.pts[0].x === c2.pts[c2.pts.length - 1].x && c1.pts[0].y === c2.pts[c2.pts.length - 1].y) continue;
      const pts = c1.pts.slice(0, -1).concat(c2.pts);
      const stat = rebuild(pts);
      const combined = { a: c1.a, b: c2.b, pts, ...stat };
      list[i1] = combined;
      list.splice(i2, 1);
      merged = true;
      break;
    }
  }
  return list;
}
simplified = mergeDegree2Nodes(simplified);

// ---- 找树根：合并后的链里最靠下的端点（根颈外扩处；不是树干分叉点） ----
let bottomMaxY = -1;
for (const c of simplified) bottomMaxY = Math.max(bottomMaxY, c.bottomY);
const rootBand = Math.max(4, cropH * 0.03);
let rootNode = -1;
let rootScore = -1;
for (const c of simplified) {
  if (c.bottomY < bottomMaxY - rootBand) continue;
  const thickest = c.pts.reduce((m, p) => Math.max(m, p.r), 0);
  if (thickest > rootScore) {
    rootScore = thickest;
    rootNode = c.pts[0].y >= c.pts[c.pts.length - 1].y ? c.a : c.b;
  }
}
if (rootNode < 0 && simplified.length) {
  let best = simplified[0];
  for (const c of simplified) if (c.bottomY > best.bottomY) best = c;
  rootNode = best.pts[0].y >= best.pts[best.pts.length - 1].y ? best.a : best.b;
}
if (rootNode < 0) rootNode = 0;

// 节点 → 链邻接
const adj = new Map();
for (let ci = 0; ci < simplified.length; ci += 1) {
  const c = simplified[ci];
  if (!adj.has(c.a)) adj.set(c.a, []);
  adj.get(c.a).push(ci);
  if (c.b >= 0) {
    if (!adj.has(c.b)) adj.set(c.b, []);
    adj.get(c.b).push(ci);
  }
}
// BFS 定向：从 rootNode 向外，记录 flow 距离（按路径弧长累计）
const oriented = new Array(simplified.length).fill(null);
const nodeDist = new Map([[rootNode, 0]]);
const q = [rootNode];
const seenChain = new Uint8Array(simplified.length);
let maxDist = 1e-6;
for (let qh = 0; qh < q.length; qh += 1) {
  const n = q[qh];
  const baseDist = nodeDist.get(n) ?? 0;
  for (const ci of adj.get(n) ?? []) {
    if (seenChain[ci]) continue;
    const c = simplified[ci];
    if (c.a !== n && c.b !== n) continue; // 防止循环边
    seenChain[ci] = 1;
    const forward = c.a === n;
    const pts = forward ? c.pts : c.pts.slice().reverse();
    const segLen = [0];
    for (let i = 1; i < pts.length; i += 1) {
      segLen.push(segLen[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    const len = segLen[segLen.length - 1];
    const other = forward ? c.b : c.a;
    oriented[ci] = { from: n, to: other >= 0 ? other : n, pts, segLen, baseDist };
    maxDist = Math.max(maxDist, baseDist + len);
    if (other >= 0 && !nodeDist.has(other)) {
      nodeDist.set(other, baseDist + len);
      q.push(other);
    }
  }
}
// 未被 BFS 访问到的链（纯环/孤岛）丢弃
const finalChains = [];
for (let ci = 0; ci < oriented.length; ci += 1) {
  const o = oriented[ci];
  if (!o) continue;
  finalChains.push(o);
}

// ---- 归一化输出数据 ----
const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const totalHeight = 2 * (cropH / cropW);
const FLOW_MIN = 0; // 骨架没有独立根系：flow 从主干基部 0 开始（着色器 litGate 已同步）
const branches = finalChains.map((chain) => {
  return {
    from: chain.from,
    to: chain.to,
    pts: chain.pts.map((p, i) => {
      const nx = (p.x - centerX) / halfSpan;
      const ny = (maxY - p.y) / halfSpan;
      const nr = p.r / halfSpan;
      const dist = chain.baseDist + chain.segLen[i];
      const flow = FLOW_MIN + (1 - FLOW_MIN) * (dist / maxDist);
      return [round(nx), round(ny), round(nr, 4), round(flow)];
    }),
  };
});
let pointCount = 0;
for (const b of branches) pointCount += b.pts.length;

const CONST = NAME.toUpperCase();
const stem = NAME.toLowerCase();
const tsPath = resolve(OUT_DIR, `${stem}-branches.ts`);
const diagPath = resolve(DIAG_DIR, `${stem}-branches.png`);

const branchLines = branches
  .map((branch) => {
    const tuples = branch.pts.map((p) => `[${p[0]}, ${p[1]}, ${p[2]}, ${p[3]}]`);
    const lines = [];
    for (let i = 0; i < tuples.length; i += 4) lines.push(`      ${tuples.slice(i, i + 4).join(', ')},`);
    return `  {\n    from: ${branch.from},\n    to: ${branch.to},\n    pts: [\n${lines.join('\n')}\n    ],\n  },`;
  })
  .join('\n');

const ts = `import type { TreeBranch } from './types';

/**
 * ${NAME} 树形骨架：由 scripts/extract-tree.mjs 从参考剪影图**自动采集**，不要手改。
 *
 * 管线：Otsu 二值化 → 最大连通域 → 缩放(${width}×${height}) → Zhang-Suen 细化
 * → 毛刺剪除 → 像素图分解 → RDP 简化 → 距离变换求半径 → 从树根 BFS 定向/flow。
 *
 * 数据格式：每条枝链 \`{ from, to, pts }\`，from/to 是骨架节点编号（用于 3D 深度
 * 沿分叉连续传递），pts 是 \`[x, y, r, flow]\` 点：
 *   - x ∈ [-1, 1]（halfWidth = 1），y ∈ [0, ${round(totalHeight)}]（底部为 0）
 *   - r = 该点笔画半宽（与 x 同单位）
 *   - flow ∈ [${FLOW_MIN}, 1]（从树根到枝梢的路径弧长归一化）
 * 重新采集：npm run extract-tree -- --image <png> --out <dir> --name ${NAME}
 */
export const ${CONST}_BRANCHES: TreeBranch[] = [
${branchLines}
];
`;
writeFileSync(tsPath, ts);

// ---- 诊断图：骨架按粗细着色（细=绿，粗=红），树根=洋红 ----
const rgb = Buffer.alloc(width * height * 3);
for (let i = 0; i < width * height; i += 1) {
  const v = mask[i] ? 46 : 12;
  rgb[i * 3] = v;
  rgb[i * 3 + 1] = v;
  rgb[i * 3 + 2] = v;
}
const maxR = Math.max(1, ...finalChains.flatMap((c) => c.pts.map((p) => p.r)));
for (const chain of finalChains) {
  for (const p of chain.pts) {
    const heat = Math.min(1, p.r / maxR);
    const px = Math.round(p.x);
    const py = Math.round(p.y);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = px + dx;
        const y = py + dy;
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const k = (y * width + x) * 3;
        rgb[k] = Math.round(60 + 195 * heat);
        rgb[k + 1] = Math.round(230 - 120 * heat);
        rgb[k + 2] = Math.round(150 - 110 * heat);
      }
    }
  }
}
const rootNodeObj = nodes[rootNode];
if (rootNodeObj) {
  const px = Math.round(rootNodeObj.x);
  const py = Math.round(rootNodeObj.y);
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const x = px + dx;
      const y = py + dy;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const k = (y * width + x) * 3;
      rgb[k] = 255; rgb[k + 1] = 60; rgb[k + 2] = 255;
    }
  }
}
writeFileSync(diagPath, encodePng(width, height, rgb));

console.log(`[${stem}] image ${png.width}x${png.height} → work ${width}x${height} (scale ${round(scaled.scale)})  Otsu ${threshold}`);
console.log(`[${stem}] skeleton px ${skelPixels.length}, pruned spur px ${pruned}, nodes ${nodes.length}, chains ${finalChains.length}, points ${pointCount}`);
console.log(`[${stem}] crop ${cropW}x${cropH}, normalized height ${round(totalHeight)} (aspect height/width ${round(totalHeight / 2)})`);
console.log(`[${stem}] wrote ${tsPath}`);
console.log(`[${stem}] wrote ${diagPath}  (${Date.now() - t0}ms)`);
