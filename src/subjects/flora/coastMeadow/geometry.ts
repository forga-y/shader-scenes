import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createLcg, noise2, sat, smoothstep } from '../shared/terrain';

/**
 * 海岸草甸的形体数据：沙丘-海岸-浅海连续地形与四层草叶分布。
 *
 * 世界坐标 y 向上，海平面 y = 0，远海在 -z 一侧。中央留出一条通向远海的低地
 * 走廊，两翼沙丘抬到 1.2–2.4m，让默认机位（视高约 1.3m）能同时看到前景草、
 * 中景草甸、沙丘与远海。这里只有形态，不含材质与时间。
 */

export interface CoastBlade {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  width: number;
  height: number;
  lean: number;
  bow: number;
  tone: number;
  dry: number;
  dew: number;
}

/** 海平面高度（世界 y）；相机视高 1.3m 在草甸地面之上约 1.1m，海平面低于草甸使远海带足够宽 */
export const COAST_SEA_LEVEL = -0.9;

/** 正面海岸线位置（世界 z）：向海一侧为负，沿 x 轻微蜿蜒；360° 孤岛的 -z 岸，保持默认构图不动 */
export function shoreZ(x: number): number {
  return -21 + 2.6 * noise2(x * 0.045 + 4.1, 1.7) + 1.0 * Math.sin(x * 0.11 + 0.6);
}

/** 多项式 smooth-min：把四条岸线圆角化，避免交汇处出现折角 */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * 岛内有效距离（米）：>0 在岛上、=0 海岸线、<0 在海里，四向统一。
 * -z 岸严格沿用 shoreZ(x)（正面构图不变）；+z 与 ±x 三面给一条同样蜿蜒的自然岸线，
 * 再叠一层二维海岸摆动（大湾 + 小岬，远离正面岸线处生效），俯瞰时是自然岛形而不是
 * 圆角矩形；正面岸线（dFront 较小处）遮罩为 0，保持默认构图逐像素不变。
 */
export function coastDist(x: number, z: number): number {
  const dFront = z - shoreZ(x);
  const dBack = 31 + 2.0 * noise2(x * 0.06 + 7.3, 5.1) - z;
  const dLeft = x - (-53 + 2.2 * noise2(z * 0.07 + 2.9, 4.4));
  const dRight = 53 + 2.2 * noise2(z * 0.07 + 9.1, 1.3) - x;
  const base = smin(smin(dFront, dBack, 6), smin(dLeft, dRight, 6), 6);
  // 正面可见区（|x|<30、z<2 的草甸与岸线，默认机位视野内）不做摆动：
  // 地表高度、海面高度查找表与草根位置逐点不变，默认构图与海面高度查找表不受影响；
  // 视野之外的三面与两角叠一层二维摆动（大湾 ~20m + 小岬 ~8m），俯瞰时是自然岛形而非圆角矩形
  const frontMask = (1 - smoothstep(30, 40, Math.abs(x))) * (1 - smoothstep(-6, 2, z));
  const bay = 8.5 * noise2(x * 0.032 + 3.7, z * 0.032 + 9.2) + 3.0 * noise2(x * 0.085 + 5.3, z * 0.085 + 2.6);
  return base - (1 - frontMask) * bay;
}

/** 海岸地形高度（世界 y，海平面 COAST_SEA_LEVEL）：四向由 coastDist 统一驱动，岸线外平滑沉为浅海底 */
export function coastHeight(x: number, z: number): number {
  const d = coastDist(x, z);
  if (d < 0) {
    // 浅海：岸线外侧快速下沉，使海面与地形在交线处有明确坡度而非大范围近共面
    // （共面带会在相机运镜/拖拽时用深度精度翻转成一条闪烁的岸线）
    const t = sat(-d / 7);
    return COAST_SEA_LEVEL - 2.6 * t * t * (3 - 2 * t);
  }
  const rise = smoothstep(0, 20, d);
  const roll = 0.5 + 0.5 * noise2(x * 0.075 + 3.3, z * 0.068 + 1.1);
  const roll2 = 0.5 + 0.5 * noise2(x * 0.19 + 11, z * 0.17);
  // 两翼沙丘：中央留出通向远海的低地走廊，|x| 越大越成丘（世界高度最高约 2.2m）
  const flank = smoothstep(2.5, 10, Math.abs(x) + 3.5 * noise2(x * 0.06 + 2, z * 0.055));
  const dune = (0.5 + 1.0 * roll + 0.34 * roll2) * flank;
  // 中景低缓沙脊：给草甸一点起伏，仍不遮挡远海
  const ridge = 0.3 * smoothstep(-8, -15, z) * (1 - smoothstep(-18, -21, z)) * (0.5 + 0.5 * noise2(x * 0.2 + 7, 2.2));
  const near = smoothstep(10, 1, z); // 近镜头一侧收一档，避免挡住前景草
  const land = 1.08 + dune * (1 - 0.3 * near) + ridge;
  // 近岸（d<8m）压掉高频细节噪声，避免海岸线被 1.9 倍频的 3m 波长抖成锯齿
  const shoreDetail = smoothstep(4, 12, d);
  const detail = (0.06 * noise2(x * 0.55, z * 0.55) + 0.03 * noise2(x * 1.9, z * 1.8)) * (0.25 + 0.75 * shoreDetail);
  // 潮线滩肩：在 d=0~1.5m 内把地形抬离海面约 9cm，再于 d=3~8m 缓回落，
  // 让地形与海面交线落在有坡度的位置，杜绝近共面深度抖动；岛内高度不变
  const berm = 0.09 * smoothstep(0, 1.5, d) * (1 - smoothstep(3, 8, d));
  return COAST_SEA_LEVEL + rise * (land + detail) + berm;
}

/** 地形法线（有限差分），写入 out 并返回 */
export function coastNormal(
  x: number,
  z: number,
  h = 0.35,
  out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 },
): { x: number; y: number; z: number } {
  const dx = (coastHeight(x + h, z) - coastHeight(x - h, z)) / (2 * h);
  const dz = (coastHeight(x, z + h) - coastHeight(x, z - h)) / (2 * h);
  const norm = Math.sqrt(1 + dx * dx + dz * dz);
  out.x = -dx / norm;
  out.y = 1 / norm;
  out.z = -dz / norm;
  return out;
}

/** 地形网格：x ∈ [-84, 84]、z ∈ [-62, 44]，0.35m 格距；加密以消弭岸线交线的多边形折角 */
export function buildCoastTerrainGeometry(): THREE.BufferGeometry {
  const x0 = -84;
  const x1 = 84;
  const z0 = -62;
  const z1 = 44;
  const step = 0.35;
  const cols = Math.round((x1 - x0) / step) + 1;
  const rows = Math.round((z1 - z0) / step) + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const nrm = { x: 0, y: 1, z: 0 };
  for (let j = 0; j < rows; j += 1) {
    const z = z0 + j * step;
    for (let i = 0; i < cols; i += 1) {
      const x = x0 + i * step;
      const k = i + j * cols;
      positions[k * 3] = x;
      positions[k * 3 + 1] = coastHeight(x, z);
      positions[k * 3 + 2] = z;
      coastNormal(x, z, 0.45, nrm);
      normals[k * 3] = nrm.x;
      normals[k * 3 + 1] = nrm.y;
      normals[k * 3 + 2] = nrm.z;
      uvs[k * 2] = x;
      uvs[k * 2 + 1] = z;
    }
  }
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let o = 0;
  for (let j = 0; j < rows - 1; j += 1) {
    for (let i = 0; i < cols - 1; i += 1) {
      const a = i + j * cols;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[o] = a;
      indices[o + 1] = c;
      indices[o + 2] = b;
      indices[o + 3] = b;
      indices[o + 4] = c;
      indices[o + 5] = d;
      o += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * 六层草叶：前四层铺满面向云隙的正面草甸（约 11 万片），
 * 第五层背面草甸 + 第六层侧翼环草补齐 360° 孤岛的其余三面，避免转到背面露出光秃裸坡；
 * `detail` 为软件光栅降采样倍率。
 */
export function buildCoastBlades(detail: number): CoastBlade[] {
  const blades: CoastBlade[] = [];
  const push = (
    rng: ReturnType<typeof createLcg>,
    x: number,
    z: number,
    height: number,
    widthRange: readonly [number, number],
    leanRange: readonly [number, number],
    bowRange: readonly [number, number],
    dewChance: number,
  ): void => {
    const y = coastHeight(x, z);
    // 草根贴近潮线：不留一圈光秃的黑湿沙带，草与海水之间过渡自然
    if (y < COAST_SEA_LEVEL + 0.015) return;
    const a = rng.rand() * TAU;
    const dew = dewChance > 0 && rng.rand() < dewChance ? rng.between(0.48, 0.9) : 0;
    blades.push({
      x,
      y: y + 0.01,
      z,
      dirX: Math.cos(a),
      dirZ: Math.sin(a),
      width: rng.between(widthRange[0], widthRange[1]),
      height,
      lean: rng.between(leanRange[0], leanRange[1]),
      bow: rng.between(bowRange[0], bowRange[1]),
      tone: rng.between(0.74, 1.14),
      dry: rng.rand() ** 2 * 0.85,
      dew,
    });
  };

  // ---- 前景高草：成框的细长叶，部分带露珠 ----
  const rngA = createLcg(20261222 + 1201);
  const countA = Math.round(12000 * detail);
  for (let i = 0; i < countA; i += 1) {
    const x = rngA.between(-11, 11);
    const z = rngA.between(3.8, 13.6);
    if (x * x + (z - 14) * (z - 14) < 1.6) continue; // 镜头脚下留空
    const patch = 0.55 + 0.45 * noise2(x * 0.75 + 5.1, z * 0.8);
    const h = rngA.between(0.34, 0.82) * (0.72 + 0.42 * patch) * (0.85 + 0.25 * smoothstep(8, 13.5, z));
    push(rngA, x, z, h, [0.01, 0.02], [0.05, 0.3], [0.15, 0.6], 0.2);
  }

  // ---- 中景密草：草甸主体，沙丘上更高 ----
  const rngB = createLcg(20261222 + 4471);
  const countB = Math.round(46000 * detail);
  for (let i = 0; i < countB; i += 1) {
    const x = rngB.between(-26, 26);
    const z = rngB.between(-11, 5.5);
    const y = coastHeight(x, z);
    const clump = 0.55 + 0.45 * noise2(x * 0.42 + 9, z * 0.4);
    const h = rngB.between(0.2, 0.52) * (0.7 + 0.5 * clump) * (1 + 0.55 * smoothstep(0.5, 2.1, y));
    push(rngB, x, z, h, [0.008, 0.016], [0.05, 0.32], [0.2, 0.75], 0);
  }

  // ---- 远景细密低草：草甸沉入空气透视前的一层 ----
  const rngC = createLcg(20261222 + 837);
  const countC = Math.round(34000 * detail);
  for (let i = 0; i < countC; i += 1) {
    const x = rngC.between(-40, 40);
    const z = rngC.between(-20, -8);
    const patch = 0.75 + 0.4 * noise2(x * 0.33 + 3, z * 0.31);
    const h = rngC.between(0.16, 0.4) * patch;
    push(rngC, x, z, h, [0.01, 0.02], [0.05, 0.28], [0.25, 0.8], 0);
  }

  // ---- 沙丘外缘短草：两翼沙丘与坡面 ----
  const rngD = createLcg(20261222 + 7910);
  const countD = Math.round(18000 * detail);
  for (let i = 0; i < countD; i += 1) {
    const side = rngD.rand() < 0.5 ? -1 : 1;
    const x = side * rngD.between(6, 42);
    const z = rngD.between(-20, 9);
    const patch = 0.8 + 0.4 * noise2(x * 0.5 + 2, z * 0.47);
    const h = rngD.between(0.07, 0.2) * patch;
    push(rngD, x, z, h, [0.012, 0.022], [0.04, 0.26], [0.2, 0.7], 0);
  }

  // ---- 背面草甸：+z 一侧（z 8→36）铺满，覆盖自然岸线的海湾与岬角，转到背光面仍有连续草浪直达潮线 ----
  const rngE = createLcg(20261222 + 3319);
  const countE = Math.round(84000 * detail);
  for (let i = 0; i < countE; i += 1) {
    const x = rngE.between(-56, 56);
    const z = rngE.between(8, 36);
    const patch = 0.62 + 0.38 * noise2(x * 0.4 + 6.2, z * 0.42 - 3.1);
    const h = rngE.between(0.18, 0.44) * patch;
    push(rngE, x, z, h, [0.009, 0.018], [0.05, 0.3], [0.2, 0.72], 0);
  }

  // ---- 侧翼与背角环草：|x| 40→60、z -26→37 的环岛外缘，闭合四向草线（岸线摆动后范围相应放宽） ----
  const rngF = createLcg(20261222 + 6547);
  const countF = Math.round(34000 * detail);
  for (let i = 0; i < countF; i += 1) {
    const side = rngF.rand() < 0.5 ? -1 : 1;
    const x = side * rngF.between(40, 60);
    const z = rngF.between(-26, 37);
    const patch = 0.8 + 0.4 * noise2(x * 0.5 + 2, z * 0.47);
    const h = rngF.between(0.07, 0.2) * patch;
    push(rngF, x, z, h, [0.012, 0.022], [0.04, 0.26], [0.2, 0.7], 0);
  }

  return blades;
}

/** 草叶实例几何：每片 7 顶点 5 三角（三节中心线 + 渐细叶尖），实例属性只存形态与色调 */
export function buildCoastBladeGeometry(blades: CoastBlade[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  const positions = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 0.36, 0, 0.5, 0.36, 0, -0.5, 0.72, 0, 0.5, 0.72, 0, 0, 1, 0]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 0.36, 1, 0.36, 0, 0.72, 1, 0.72, 0.5, 1]);
  const indices = new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const n = blades.length;
  const roots = new Float32Array(n * 3);
  const dirs = new Float32Array(n * 2);
  const widths = new Float32Array(n);
  const heights = new Float32Array(n);
  const leans = new Float32Array(n);
  const bows = new Float32Array(n);
  const tones = new Float32Array(n);
  const drys = new Float32Array(n);
  const dews = new Float32Array(n);
  blades.forEach((b, i) => {
    roots.set([b.x, b.y, b.z], i * 3);
    dirs.set([b.dirX, b.dirZ], i * 2);
    widths[i] = b.width;
    heights[i] = b.height;
    leans[i] = b.lean;
    bows[i] = b.bow;
    tones[i] = b.tone;
    drys[i] = b.dry;
    dews[i] = b.dew;
  });
  geometry.setAttribute('aRoot', new THREE.InstancedBufferAttribute(roots, 3));
  geometry.setAttribute('aDir', new THREE.InstancedBufferAttribute(dirs, 2));
  geometry.setAttribute('aWidth', new THREE.InstancedBufferAttribute(widths, 1));
  geometry.setAttribute('aHeight', new THREE.InstancedBufferAttribute(heights, 1));
  geometry.setAttribute('aLean', new THREE.InstancedBufferAttribute(leans, 1));
  geometry.setAttribute('aBow', new THREE.InstancedBufferAttribute(bows, 1));
  geometry.setAttribute('aTone', new THREE.InstancedBufferAttribute(tones, 1));
  geometry.setAttribute('aDry', new THREE.InstancedBufferAttribute(drys, 1));
  geometry.setAttribute('aDew', new THREE.InstancedBufferAttribute(dews, 1));
  geometry.instanceCount = n;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 80);
  return geometry;
}
