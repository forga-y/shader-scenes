import * as THREE from 'three';
import { TAU, clamp, lerp, smoothstep } from '../../../utils/math';
import { createSeededRandom } from '../../../utils/random';
import { growRootSystem, normalizeRootFlow, pushRootTube } from './rootSystem';
import type { TreeBranch, TreeBranchPoint, TreeSegment, TreeSubjectOptions, TreeSubjectSource } from './types';

/**
 * 由采集到的枝干骨架（TreeBranch[]）构建 3D 场主体几何。
 *
 * 形态完全来自参考图：每条枝链是骨架图的一条折线，半径来自距离变换，
 * flow 是根→梢的路径弧长归一化。这里只做两件「2D 图 → 3D 场」的确定性转换：
 *   1. 沿枝链建连续圆管（平行输运标架，环间共享顶点，弯折处无接缝）；
 *   2. 前后深度按位置做平滑确定性展开（前沿 x/y 投影与参考图完全一致，
 *      侧转时才露出体积；主干中轴保持 z≈0）。
 *
 * 这个模块只依赖 three 与 utils，不依赖任何 effects/scenes —— 可被任何场景复用。
 */

interface Accum {
  positions: number[];
  normals: number[];
  flows: number[];
  heights: number[];
  angles: number[];
  /** 每个顶点的管半径（世界单位）：场景的实体遮挡体靠它区分主干/粗枝与细枝 */
  radii: number[];
  /** 是否属于"主干实体"（1 = 主干链合并后的连续管，0 = 其余） */
  core: number[];
  /** 每个顶点的管轴切向（v8.10）：树皮沿轴走向，着色器用它区分纤维方向 */
  axes: number[];
  /** 每个顶点沿管的弧长坐标（v8.10）：树皮纹理的轴向坐标，与 aAngle 组成管的 (s, θ) */
  arcs: number[];
  indices: number[];
  vertexCount: number;
}

/** 根系 flow 的跨度：根颈 0 → 根尖 −0.16（与 v6.1 的 0–0.16 等长，只是放在负半轴） */
const ROOT_FLOW_SPAN = 0.16;

/**
 * 枝干折线的重采样间距（世界单位，v7.3）。
 * 骨架是 RDP 简化后的折线（134 条只有两端点、328 条不超过 3 点），
 * 直接建管就是一根根直铁丝 / 折角竹节。统一重采样到 0.06 后：
 * 环距均匀、曲线平滑，近景（S3/S4）里管子不再有长直段和折角。
 */
const BRANCH_SPACING = 0.06;

/** 主干 / 粗枝的径向段数：微距下 10 边形轮廓的棱角可见，粗管按半径单独加密 */
const THICK_TUBE_RADIUS = 0.045;
const THICK_TUBE_RADIAL = 18;
const TRUNK_TUBE_RADIUS = 0.09;
const TRUNK_TUBE_RADIAL = 28;

/** 实体木（遮挡体渲染）的最小半径：主干脊柱 + 同量级粗枝 */
const CORE_RADIUS = 0.07;

function radialForRadius(radius: number, base: number): number {
  if (radius >= TRUNK_TUBE_RADIUS) return Math.max(base, TRUNK_TUBE_RADIAL);
  if (radius >= THICK_TUBE_RADIUS) return Math.max(base, THICK_TUBE_RADIAL);
  return base;
}

const _pos = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _up = new THREE.Vector3();
const _altAxis = new THREE.Vector3(1, 0, 0);

function pushRing(
  acc: Accum,
  center: THREE.Vector3,
  radius: number,
  flow: number,
  radial: number,
  n1: THREE.Vector3,
  n2: THREE.Vector3,
  core: number,
  axis: THREE.Vector3,
  ring = 0,
  flute?: (ring: number, angle: number) => number,
  arc = 0,
): void {
  for (let i = 0; i < radial; i += 1) {
    const angle = i / radial;
    const t = angle * TAU;
    const cosT = Math.cos(t);
    const sinT = Math.sin(t);
    // 截面起伏（树干板根 / 纵向棱）：只改顶点位置与 aRadius，法线在 pushTubePath 里按网格重算
    const mul = flute ? flute(ring, angle) : 1;
    const rr = radius * mul;
    _pos.copy(n1).multiplyScalar(cosT * rr).addScaledVector(n2, sinT * rr);
    acc.positions.push(center.x + _pos.x, center.y + _pos.y, center.z + _pos.z);
    _radial.copy(n1).multiplyScalar(cosT).addScaledVector(n2, sinT).normalize();
    acc.normals.push(_radial.x, _radial.y, _radial.z);
    acc.flows.push(flow);
    acc.heights.push(center.y);
    acc.angles.push(angle);
    acc.radii.push(rr);
    acc.core.push(core);
    acc.axes.push(axis.x, axis.y, axis.z);
    acc.arcs.push(arc);
  }
}

interface BuiltBranch {
  points: THREE.Vector3[];
  radii: number[];
  flows: number[];
  /** 主干实体 / 粗枝实体：由遮挡体渲染成不透明暗木（v8.6） */
  core?: boolean;
  /** 对应的骨架枝（父枝查找用） */
  src?: TreeBranch;
  /** 骨架节点深度（自根向外），保证先处理父枝再处理子枝 */
  nodeDepth?: number;
}

/** 世界坐标下的一段折线（主干脊柱合成 / 底部回路取中线用） */
interface RawPolyline {
  points: THREE.Vector3[];
  radii: number[];
  flows: number[];
}

function rawOfBranch(branch: TreeBranch, scale: number): RawPolyline {
  const points: THREE.Vector3[] = [];
  const radii: number[] = [];
  const flows: number[] = [];
  for (const [nx, ny, nr, flow] of branch.pts) {
    points.push(new THREE.Vector3(nx * scale, ny * scale, 0));
    radii.push(nr * scale);
    flows.push(flow);
  }
  return { points, radii, flows };
}

/** 把折线首尾相接拼进 target（跳过重复的起点） */
function concatRawPolyline(target: RawPolyline, add: RawPolyline): void {
  const start = target.points.length > 0 ? 1 : 0;
  for (let i = start; i < add.points.length; i += 1) {
    target.points.push(add.points[i].clone());
    target.radii.push(add.radii[i]);
    target.flows.push(add.flows[i]);
  }
}

function resampleRawPolyline(src: RawPolyline, count: number): RawPolyline {
  const cum: number[] = [0];
  for (let i = 1; i < src.points.length; i += 1) {
    cum.push(cum[i - 1] + src.points[i].distanceTo(src.points[i - 1]));
  }
  const total = cum[cum.length - 1] || 1;
  const points: THREE.Vector3[] = [];
  const radii: number[] = [];
  const flows: number[] = [];
  let seg = 0;
  for (let k = 0; k < count; k += 1) {
    const s = (total * k) / (count - 1);
    while (seg < cum.length - 2 && cum[seg + 1] < s) seg += 1;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? clamp((s - cum[seg]) / segLen, 0, 1) : 0;
    points.push(src.points[seg].clone().lerp(src.points[seg + 1], t));
    radii.push(lerp(src.radii[seg], src.radii[seg + 1], t));
    flows.push(lerp(src.flows[seg], src.flows[seg + 1], t));
  }
  return { points, radii, flows };
}

/** 两条同起同止的路径取中线：底部菱形回路被平均成一条连续主干 */
function averageRawPolylines(a: RawPolyline, b: RawPolyline, count = 28): RawPolyline {
  const ra = resampleRawPolyline(a, count);
  const rb = resampleRawPolyline(b, count);
  const points: THREE.Vector3[] = [];
  const radii: number[] = [];
  const flows: number[] = [];
  for (let i = 0; i < count; i += 1) {
    points.push(ra.points[i].clone().add(rb.points[i]).multiplyScalar(0.5));
    radii.push((ra.radii[i] + rb.radii[i]) * 0.5);
    flows.push((ra.flows[i] + rb.flows[i]) * 0.5);
  }
  return { points, radii, flows };
}

/** 点到折线（XY 平面）的距离：吸收贴近主干轴的并行粗枝 */
function distanceToPolylineXY(x: number, y: number, points: THREE.Vector3[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq > 1e-12 ? clamp(((x - a.x) * abx + (y - a.y) * aby) / lenSq, 0, 1) : 0;
    const dx = x - (a.x + abx * t);
    const dy = y - (a.y + aby * t);
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * 把主干脊柱（若干段折线）合成一条连续、带根颈外扩、半径单调收细的实体管（v8.6 / v8.9）。
 *
 * v8.6 只做了「局部最粗滑动包络 + 平滑 + 单调约束」，实测仍然不合格：
 *   · 包络窗口 ±0.3 高度会把主枝基部（0.19）算进主干，中段（y 1.24）鼓到 0.274，比基部还粗；
 *   · 冠层上部的距离变换半径本身很细，主干在 y 2.92 → 3.05 断崖式收细，顶端收成 0.009 的针尖。
 * v8.9 改成「合成剖面」：
 *   1. 距离变换只作参考（±0.08 窗口 + 6 轮平滑），不再决定主干粗细；
 *   2. 半径 = rBase 沿弧长的幂曲线单调收细到顶端 0.12×，与距离变换按 30% 混合后强制单调不增；
 *   3. 根颈以下补一段 root flare（地面 1.35× → 根颈 1.0×）；
 *   4. 沿 y 加极小的 z 向摆动，绕行时有体积感。
 */
function buildTrunkSpine(pieces: RawPolyline[], groundY: number): BuiltBranch {
  const raw: RawPolyline = { points: [], radii: [], flows: [] };
  for (const piece of pieces) concatRawPolyline(raw, piece);

  // 0) 中心线按高度重参数化 + 平滑（v8.10）
  // 脊柱是若干条骨架边拼起来的：RDP 折线在分叉处会折返（实测 y=1.36 折 84°、y=1.73 折 99°、
  // y=2.30 折 62°），等弧长重采样后环心左右来回摆，圆管在折点内侧叠出横向台阶 / 褶皱
  // ——近景里主干像一节节套起来的管子。主干是「一根」竖向柱体，按高度 y 重新参数化：
  // 同一高度窗口内的点加权平均得到唯一的 (x, z)，再做 5 轮 [0.25,0.5,0.25] 平滑。
  // 折返被抹成平缓的 S 弯，y 严格单调，环距均匀，内侧面不再自交。
  {
    const y0 = raw.points[0].y;
    const y1 = raw.points[raw.points.length - 1].y;
    const h = 0.032;
    const count = Math.max(8, Math.round((y1 - y0) / h));
    const win = h * 1.7;
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    const rs: number[] = [];
    const fs: number[] = [];
    for (let k = 0; k <= count; k += 1) {
      const y = y0 + ((y1 - y0) * k) / count;
      let wsum = 0;
      let sx = 0;
      let sz = 0;
      let sr = 0;
      let sf = 0;
      for (let i = 0; i < raw.points.length; i += 1) {
        const d = Math.abs(raw.points[i].y - y);
        if (d > win) continue;
        const w = 1 - d / win;
        wsum += w;
        sx += raw.points[i].x * w;
        sz += raw.points[i].z * w;
        sr += raw.radii[i] * w;
        sf += raw.flows[i] * w;
      }
      if (wsum < 1e-6) {
        let bi = 0;
        let bd = Infinity;
        for (let i = 0; i < raw.points.length; i += 1) {
          const d = Math.abs(raw.points[i].y - y);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        xs.push(raw.points[bi].x);
        ys.push(y);
        zs.push(raw.points[bi].z);
        rs.push(raw.radii[bi]);
        fs.push(raw.flows[bi]);
      } else {
        xs.push(sx / wsum);
        ys.push(y);
        zs.push(sz / wsum);
        rs.push(sr / wsum);
        fs.push(sf / wsum);
      }
    }
    for (let pass = 0; pass < 5; pass += 1) {
      const px = xs.slice();
      const pz = zs.slice();
      const pr = rs.slice();
      for (let k = 1; k < xs.length - 1; k += 1) {
        xs[k] = 0.25 * px[k - 1] + 0.5 * px[k] + 0.25 * px[k + 1];
        zs[k] = 0.25 * pz[k - 1] + 0.5 * pz[k] + 0.25 * pz[k + 1];
        rs[k] = 0.25 * pr[k - 1] + 0.5 * pr[k] + 0.25 * pr[k + 1];
      }
    }
    raw.points = xs.map((x, k) => new THREE.Vector3(x, ys[k], zs[k]));
    raw.radii = rs;
    raw.flows = fs;
  }

  // 1) 距离变换参考剖面：±0.08 窗口取最粗 + 6 轮平滑
  const n0 = raw.points.length;
  const env = raw.radii.slice();
  for (let i = 0; i < n0; i += 1) {
    let m = raw.radii[i];
    const y = raw.points[i].y;
    for (let j = 0; j < n0; j += 1) {
      if (Math.abs(raw.points[j].y - y) <= 0.08) m = Math.max(m, raw.radii[j]);
    }
    env[i] = m;
  }
  for (let pass = 0; pass < 6; pass += 1) {
    const prev = env.slice();
    for (let i = 1; i < n0 - 1; i += 1) {
      env[i] = 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1];
    }
  }

  // 2) 合成单调收细剖面：rBase 取根颈以上 0.5 高度内距离变换的平均值（限制在 0.20–0.28）
  const collarY = raw.points[0].y;
  let baseSum = 0;
  let baseCount = 0;
  for (let i = 0; i < n0; i += 1) {
    if (raw.points[i].y > collarY + 0.5) break;
    baseSum += env[i];
    baseCount += 1;
  }
  const rBase = clamp(baseCount > 0 ? baseSum / baseCount : 0.24, 0.2, 0.28);
  // 根颈外扩（v8.10）：从地面 1.45× 沿高度幂曲线收回，作用高度 0.62——不再是根颈以下
  // 一小截"裙边"，而是从板根到干身连续过渡的根颈。
  // 剖面用 smoothstep 而不是 pow：地面处斜率归零——外扩在入土处是**相切**收住的，
  // 否则管壁还在一路向外张就被地面截断，底缘读成一圈"被锯断的喇叭口"。
  const FLARE = 0.45;
  const FLARE_HEIGHT = 0.62;
  const flareAt = (y: number): number => {
    const f = clamp(1 - (y - groundY) / FLARE_HEIGHT, 0, 1);
    return 1 + FLARE * f * f * (3 - 2 * f);
  };
  const TIP_RATIO = 0.11;
  const cum: number[] = [0];
  for (let i = 1; i < n0; i += 1) cum.push(cum[i - 1] + raw.points[i].distanceTo(raw.points[i - 1]));
  const total = cum[n0 - 1] || 1;
  for (let i = 0; i < n0; i += 1) {
    const u = clamp(cum[i] / total, 0, 1);
    // u^0.92：基部略收得快一点、上段拉成细长的梢——避免中段长时间"等粗圆柱"
    const synth = rBase * lerp(1, TIP_RATIO, Math.pow(u, 0.92)) * flareAt(raw.points[i].y);
    // 距离变换只保留 18% 的起伏（旧版 30% + ±0.08 窗口会把主枝基部算进来，中段鼓包）
    raw.radii[i] = 0.82 * synth + 0.18 * Math.min(env[i], synth * 1.06);
    if (i > 0) raw.radii[i] = Math.min(raw.radii[i], raw.radii[i - 1]);
  }

  // 3) 根颈以下补一段接到地面的外扩（半径按 flareAt 的比例延续，与干身无缝）
  const collar = raw.points[0].clone();
  const collarR = raw.radii[0];
  if (collar.y > groundY + 0.05) {
    const h = collar.y - groundY;
    const dir = raw.points[1].clone().sub(collar);
    dir.y = 0;
    if (dir.lengthSq() > 1e-8) dir.normalize();
    const flarePts: THREE.Vector3[] = [];
    const flareR: number[] = [];
    const flareF: number[] = [];
    const steps = 7;
    // 入土段（v8.10）：地面以下再埋 2 环，把底部开口藏进洲体——
    // 旧版底环正好停在 groundY，洲面沿半径向外略微下降，底环边缘露在土面上方，
    // 近景里就是一圈硬邦邦的"切口"。
    const buriedR = collarR * (flareAt(groundY) / flareAt(collar.y));
    for (let k = 2; k >= 1; k -= 1) {
      flarePts.push(new THREE.Vector3(collar.x - dir.x * 0.1, groundY - 0.04 * k, collar.z - dir.z * 0.1));
      flareR.push(buriedR * (1 + 0.03 * k));
      flareF.push(raw.flows[0]);
    }
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps; // 0 = 地面，1 = 根颈
      const f = 1 - t;
      const y = groundY + h * t;
      flarePts.push(
        new THREE.Vector3(collar.x - dir.x * 0.1 * f, y, collar.z - dir.z * 0.1 * f),
      );
      flareR.push(collarR * (flareAt(y) / flareAt(collar.y)));
      flareF.push(raw.flows[0]);
    }
    raw.points = [...flarePts, ...raw.points];
    raw.radii = [...flareR, ...raw.radii];
    raw.flows = [...flareF, ...raw.flows];
  }

  const merged: BuiltBranch = { points: raw.points, radii: raw.radii, flows: raw.flows, core: true };
  refineBranch(merged, BRANCH_SPACING * 0.7);

  // 4) 轻微 z 向摆动 + 根颈以上单调收细
  for (let i = 0; i < merged.points.length; i += 1) {
    const p = merged.points[i];
    if (p.y > collarY) p.z += 0.05 * Math.sin((p.y - collarY) * 1.9);
    if (i > 0 && p.y > groundY + 0.42) {
      merged.radii[i] = Math.min(merged.radii[i], merged.radii[i - 1] * 1.012);
    }
  }
  return merged;
}

/** 两点哈希（0..1）：给没有中间点的直线枝决定缓弧方向与弯度（确定性，与采集数据无关） */
function pointHash(a: THREE.Vector3, b: THREE.Vector3): number {
  let h = 2166136261;
  const mix = (v: number): void => {
    h ^= Math.round(v * 1000) | 0;
    h = Math.imul(h, 16777619);
  };
  mix(a.x);
  mix(a.y);
  mix(a.z);
  mix(b.x);
  mix(b.y);
  mix(b.z);
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * 把一条枝的折线圆角化 + 等弧长重采样（半径与 flow 一起插值），v7.3。
 *
 * 骨架是 RDP 简化后的折线：直接建管时，长直段在近景里读成"铁丝"，
 * 折点读成"竹节"（半径在折点处跳变 + 切向突变）。这里做三件事：
 *   1. ≥3 点：Chaikin 圆角两轮——端点不动（保证与父枝节点仍相接），
 *      中间折角被切圆，半径/flow 随点一起插值，距离变换的噪声半径也被磨平；
 *   2. 2 点直线：按确定性哈希合成一条二次贝塞尔缓弧（端点不动，中段偏移 4–10% 枝长），
 *      一根直铁丝变成一条微弯的细枝；
 *   3. 按 `spacing` 等弧长重采样：环距均匀，不再有 0.3–0.5 单位的长直棱柱。
 */
function refineBranch(branch: BuiltBranch, spacing: number): void {
  const src = branch.points;
  const n = src.length;
  if (n < 2) return;

  let wp: THREE.Vector3[];
  let wr: number[];
  let wf: number[];

  if (n === 2) {
    const a = src[0];
    const b = src[1];
    const len = a.distanceTo(b);
    if (len < spacing * 1.5) return;
    const dir = b.clone().sub(a).divideScalar(len);
    const ref = Math.abs(dir.y) > 0.9 ? _altAxis : _up.set(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, ref);
    if (side.lengthSq() < 1e-8) side.crossVectors(dir, _altAxis);
    side.normalize();
    const h = pointHash(a, b);
    const sign = h < 0.5 ? -1 : 1;
    const bend = len * (0.04 + 0.06 * Math.abs(h - 0.5) * 2);
    const ctrl = a.clone().lerp(b, 0.5).addScaledVector(side, sign * bend * 2);
    const count = Math.max(3, Math.ceil(len / spacing));
    wp = [];
    wr = [];
    wf = [];
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const u = 1 - t;
      wp.push(
        new THREE.Vector3()
          .addScaledVector(a, u * u)
          .addScaledVector(ctrl, 2 * u * t)
          .addScaledVector(b, t * t),
      );
      wr.push(lerp(branch.radii[0], branch.radii[1], t));
      wf.push(lerp(branch.flows[0], branch.flows[1], t));
    }
  } else {
    wp = src.map((p) => p.clone());
    wr = branch.radii.slice();
    wf = branch.flows.slice();
    for (let iter = 0; iter < 2; iter += 1) {
      const np: THREE.Vector3[] = [wp[0].clone()];
      const nr: number[] = [wr[0]];
      const nf: number[] = [wf[0]];
      for (let i = 0; i < wp.length - 1; i += 1) {
        const a = wp[i];
        const b = wp[i + 1];
        np.push(a.clone().lerp(b, 0.25));
        nr.push(lerp(wr[i], wr[i + 1], 0.25));
        nf.push(lerp(wf[i], wf[i + 1], 0.25));
        np.push(a.clone().lerp(b, 0.75));
        nr.push(lerp(wr[i], wr[i + 1], 0.75));
        nf.push(lerp(wf[i], wf[i + 1], 0.75));
      }
      const last = wp.length - 1;
      np.push(wp[last].clone());
      nr.push(wr[last]);
      nf.push(wf[last]);
      wp = np;
      wr = nr;
      wf = nf;
    }
  }

  // 等弧长重采样（沿圆角折线线性插值）
  const cum: number[] = [0];
  for (let i = 1; i < wp.length; i += 1) cum.push(cum[i - 1] + wp[i].distanceTo(wp[i - 1]));
  const total = cum[cum.length - 1];
  if (total < 1e-5) return;
  const m = Math.max(2, Math.ceil(total / spacing));
  const outP: THREE.Vector3[] = [];
  const outR: number[] = [];
  const outF: number[] = [];
  let seg = 0;
  for (let k = 0; k <= m; k += 1) {
    const s = (total * k) / m;
    while (seg < cum.length - 2 && cum[seg + 1] < s) seg += 1;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? clamp((s - cum[seg]) / segLen, 0, 1) : 0;
    outP.push(wp[seg].clone().lerp(wp[seg + 1], t));
    outR.push(lerp(wr[seg], wr[seg + 1], t));
    outF.push(lerp(wf[seg], wf[seg + 1], t));
  }
  // 端点严格对齐原折线端点：子枝与父枝仍在同一节点相接
  outP[0].copy(src[0]);
  outP[m].copy(src[n - 1]);
  outR[0] = branch.radii[0];
  outR[m] = branch.radii[n - 1];
  outF[0] = branch.flows[0];
  outF[m] = branch.flows[n - 1];
  // 半径沿程再做两轮 [1,2,1]/4 平滑：距离变换给出的半径在相邻点间会跳 10–37%，
  // 微距里每一跳都是一道"箍"（管身突然粗一圈，像叠了几层纸 cuff）
  for (let pass = 0; pass < 2; pass += 1) {
    const prev = outR.slice();
    for (let i = 1; i < outR.length - 1; i += 1) {
      outR[i] = 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1];
    }
  }
  branch.points = outP;
  branch.radii = outR;
  branch.flows = outF;
}

/**
 * 沿整条枝链做圆角化（v8.10）。
 *
 * `refineBranch` 只能圆角化单条骨架边内部的折点——端点被钉死，所以「父边 → 子边」的
 * 分叉节点折角原样保留：主枝在节点处突然拐 30–50°（如 1147→1101 收向 (0.45,1.60,0.16)，
 * 1101→1064 却几乎竖直向上）。两段各自建管时，父枝沿旧切向补出的圆顶就露在弯外侧，
 * 近景里是「两根香肠对接 / 被锯断的管口」。
 * 这里把整条链的点拼成一条折线，统一 Chaikin 两轮（端点不动）+ 按原边长分回各边：
 * 分叉节点被切圆，枝链从基部到梢部是一条连续曲线。
 */
function smoothChainCurve(chain: BuiltBranch[]): void {
  if (chain.length === 0) return;
  const pts: THREE.Vector3[] = [];
  const rr: number[] = [];
  const ff: number[] = [];
  const edgeLen: number[] = [];
  for (const b of chain) {
    let len = 0;
    for (let i = 0; i < b.points.length; i += 1) {
      if (i > 0) len += b.points[i].distanceTo(b.points[i - 1]);
      if (i === 0 && pts.length > 0) continue; // 与上一条边共享端点
      pts.push(b.points[i].clone());
      rr.push(b.radii[i]);
      ff.push(b.flows[i]);
    }
    edgeLen.push(len);
  }
  if (pts.length < 3) return;

  let wp = pts;
  let wr = rr;
  let wf = ff;
  for (let iter = 0; iter < 2; iter += 1) {
    const np: THREE.Vector3[] = [wp[0].clone()];
    const nr: number[] = [wr[0]];
    const nf: number[] = [wf[0]];
    for (let i = 0; i < wp.length - 1; i += 1) {
      np.push(wp[i].clone().lerp(wp[i + 1], 0.25));
      nr.push(lerp(wr[i], wr[i + 1], 0.25));
      nf.push(lerp(wf[i], wf[i + 1], 0.25));
      np.push(wp[i].clone().lerp(wp[i + 1], 0.75));
      nr.push(lerp(wr[i], wr[i + 1], 0.75));
      nf.push(lerp(wf[i], wf[i + 1], 0.75));
    }
    np.push(wp[wp.length - 1].clone());
    nr.push(wr[wr.length - 1]);
    nf.push(wf[wf.length - 1]);
    wp = np;
    wr = nr;
    wf = nf;
  }

  const cum: number[] = [0];
  for (let i = 1; i < wp.length; i += 1) cum.push(cum[i - 1] + wp[i].distanceTo(wp[i - 1]));
  const total = cum[cum.length - 1];
  if (total < 1e-5) return;
  const origCum: number[] = [0];
  for (const l of edgeLen) origCum.push(origCum[origCum.length - 1] + l);
  const origTotal = origCum[origCum.length - 1] || 1;

  let seg = 0;
  const sampleAt = (s: number): { p: THREE.Vector3; r: number; f: number } => {
    while (seg < cum.length - 2 && cum[seg + 1] < s) seg += 1;
    while (seg > 0 && cum[seg] > s) seg -= 1;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? clamp((s - cum[seg]) / segLen, 0, 1) : 0;
    return {
      p: wp[seg].clone().lerp(wp[seg + 1], t),
      r: lerp(wr[seg], wr[seg + 1], t),
      f: lerp(wf[seg], wf[seg + 1], t),
    };
  };

  for (let e = 0; e < chain.length; e += 1) {
    const b = chain[e];
    const s0 = (origCum[e] / origTotal) * total;
    const s1 = (origCum[e + 1] / origTotal) * total;
    const count = Math.max(2, Math.round((s1 - s0) / BRANCH_SPACING) + 1);
    const np: THREE.Vector3[] = [];
    const nr: number[] = [];
    const nf: number[] = [];
    for (let k = 0; k < count; k += 1) {
      const q = sampleAt(lerp(s0, s1, k / (count - 1)));
      np.push(q.p);
      nr.push(q.r);
      nf.push(q.f);
    }
    b.points = np;
    b.radii = nr;
    b.flows = nf;
  }
}

interface TubePath {
  points: THREE.Vector3[];
  radii: number[];
  flows: number[];
  /** 截面半径调制（角度 0..1，环序号）：主干用来做板根隆起与纵向棱 */
  flute?: (ring: number, angle: number) => number;
}

/**
 * 追加一条连续管：沿折线逐环建截面，环间共享顶点；标架用平行输运。
 * 绕序沿用已验证的 (i0, i1, j0)：反过来会让法线朝内、受光被压平。
 */
function pushTubePath(acc: Accum, path: TubePath, radial: number, core = 0): void {
  const n = path.points.length;
  if (n < 2) return;
  const base = acc.vertexCount;

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const rotAxis = new THREE.Vector3();
  let arc = 0;

  for (let ring = 0; ring < n; ring += 1) {
    const p = path.points[ring];
    if (ring > 0) arc += p.distanceTo(path.points[ring - 1]);
    if (ring === 0) tangent.copy(path.points[1]).sub(p);
    else if (ring === n - 1) tangent.copy(p).sub(path.points[n - 2]);
    else tangent.copy(path.points[ring + 1]).sub(path.points[ring - 1]);
    if (tangent.lengthSq() < 1e-12) tangent.copy(prevTangent);
    if (tangent.lengthSq() < 1e-12) tangent.set(1, 0, 0);
    tangent.normalize();

    if (ring === 0) {
      _up.set(0, 1, 0);
      if (Math.abs(tangent.y) > 0.92) _up.set(1, 0, 0);
      n1.crossVectors(tangent, _up).normalize();
    } else {
      rotAxis.crossVectors(prevTangent, tangent);
      const sin = rotAxis.length();
      if (sin > 1e-6) {
        rotAxis.divideScalar(sin);
        const angle = Math.atan2(sin, prevTangent.dot(tangent));
        n1.applyAxisAngle(rotAxis, angle);
      }
      n1.addScaledVector(tangent, -n1.dot(tangent)).normalize();
    }
    n2.crossVectors(tangent, n1).normalize();
    prevTangent.copy(tangent);

    pushRing(
      acc,
      p,
      Math.max(0.0005, path.radii[ring]),
      path.flows[ring],
      radial,
      n1,
      n2,
      core,
      tangent,
      ring,
      path.flute,
      arc,
    );
  }
  acc.vertexCount += n * radial;

  // 截面有起伏（板根 / 纵棱）时按环网格重算法线（v8.10）：径向法线会把板根与纵棱
  // 照成光滑圆柱——轮廓鼓出来、明暗却没跟上，读成"贴图错位"。
  if (path.flute) {
    for (let ring = 0; ring < n; ring += 1) {
      const rPrev = Math.max(0, ring - 1);
      const rNext = Math.min(n - 1, ring + 1);
      for (let i = 0; i < radial; i += 1) {
        const ip = (i - 1 + radial) % radial;
        const inx = (i + 1) % radial;
        const cur = base + ring * radial;
        const a = (base + ring * radial + inx) * 3;
        const b = (base + ring * radial + ip) * 3;
        const c = (base + rNext * radial + i) * 3;
        const d = (base + rPrev * radial + i) * 3;
        const tx = acc.positions[a] - acc.positions[b];
        const ty = acc.positions[a + 1] - acc.positions[b + 1];
        const tz = acc.positions[a + 2] - acc.positions[b + 2];
        const sx = acc.positions[c] - acc.positions[d];
        const sy = acc.positions[c + 1] - acc.positions[d + 1];
        const sz = acc.positions[c + 2] - acc.positions[d + 2];
        // 绕序约定：外法线 = dθ × ds
        let nx = ty * sz - tz * sy;
        let ny = tz * sx - tx * sz;
        let nz = tx * sy - ty * sx;
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-9) continue;
        nx /= len;
        ny /= len;
        nz /= len;
        const out = (cur + i) * 3;
        acc.normals[out] = nx;
        acc.normals[out + 1] = ny;
        acc.normals[out + 2] = nz;
      }
    }
  }

  for (let ring = 0; ring < n - 1; ring += 1) {
    const r0 = base + ring * radial;
    const r1 = r0 + radial;
    for (let i = 0; i < radial; i += 1) {
      const i0 = r0 + i;
      const i1 = r0 + ((i + 1) % radial);
      const j0 = r1 + i;
      const j1 = r1 + ((i + 1) % radial);
      acc.indices.push(i0, i1, j0, i1, j1, j0);
    }
  }
}

/** 分支级确定性哈希（0..1），决定主枝朝向与逐级二面角扰动 */
function branchHash(branch: TreeBranch): number {
  let h = 2166136261;
  const mix = (v: number): void => {
    h ^= Math.round(v * 100000) | 0;
    h = Math.imul(h, 16777619);
  };
  const last = branch.pts[branch.pts.length - 1];
  mix(branch.from);
  mix(branch.to);
  mix(branch.pts[0][0]);
  mix(branch.pts[0][1]);
  mix(last[0]);
  mix(last[1]);
  mix(branch.pts.length);
  return ((h >>> 0) % 100000) / 100000;
}

export interface BuiltTreeGeometry {
  geometry: THREE.BufferGeometry;
  segments: TreeSegment[];
  bounds: THREE.Box3;
  height: number;
  halfWidth: number;
  crownBaseY: number;
  scale: number;
  /** 主干基部（根颈）世界坐标：根系从这里长出 */
  trunkBase: THREE.Vector3;
}

export function buildTreeGeometry(
  source: TreeSubjectSource,
  options: TreeSubjectOptions = {},
): BuiltTreeGeometry {
  const height = options.height ?? 5.8;
  const depthSpread = options.depthSpread ?? 2.0;
  const radialSegments = options.radialSegments ?? 10;
  const normalizedHeight = Math.max(1e-6, source.envelope.height);
  const scale = height / normalizedHeight;

  // ---- 节点高度表 & 分叉高度（主干裸高） ----
  const nodeY = new Map<number, number>();
  const toSet = new Set<number>();
  for (const branch of source.branches) {
    if (branch.pts.length === 0) continue;
    nodeY.set(branch.from, branch.pts[0][1]);
    nodeY.set(branch.to, branch.pts[branch.pts.length - 1][1]);
    toSet.add(branch.to);
  }
  const outByNode = new Map<number, TreeBranch[]>();
  const nodeParent = new Map<number, TreeBranch>();
  const edgeSeen = new Set<string>();
  for (const branch of source.branches) {
    if (branch.pts.length < 2 || branch.from === branch.to) continue;
    const key = `${branch.from}>${branch.to}`;
    if (edgeSeen.has(key)) continue;
    edgeSeen.add(key);
    const list = outByNode.get(branch.from);
    if (list) list.push(branch);
    else outByNode.set(branch.from, [branch]);
    if (!nodeParent.has(branch.to)) nodeParent.set(branch.to, branch);
  }
  let rootNode = -1;
  let rootWeight = -1;
  for (const branch of source.branches) {
    if (toSet.has(branch.from)) continue;
    const weight = branch.pts.reduce((s, p) => s + p[2], 0);
    if (weight > rootWeight) {
      rootWeight = weight;
      rootNode = branch.from;
    }
  }
  let forkNode = rootNode;
  for (let guard = 0; guard < 64 && forkNode >= 0; guard += 1) {
    const outgoing = outByNode.get(forkNode) ?? [];
    if (outgoing.length !== 1) break;
    forkNode = outgoing[0].to;
  }
  const forkYNorm = nodeY.get(forkNode) ?? normalizedHeight * 0.3;
  const crownBaseY = clamp(forkYNorm * scale, height * 0.06, height * 0.7);

  // ---- 骨架小环收缩（v8.8）----
  // 距离变换的脊线在粗分叉处常围出 6–10cm 的小环：两条同粗短枝 + 一条横向接头
  // （例如 1101→1064、1101→1069、1064→1069）。直接建管，横向接头就是一片
  // 「硬币」状的厚片——S4 近景里像一块插在树干上的卡片，分叉也读成没接上。
  // 这里先在图上收缩短边（把 v 并入 u：重定向所有边、去掉自环与重复边），
  // 把这种小环塌成一个真正的分叉节点；后续还有一轮菱形裁剪处理剩下的并行路径。
  // 骨架小环收缩（v8.8）：需要改写端点，用可变的工作副本
  interface WorkBranch {
    from: number;
    to: number;
    pts: TreeBranchPoint[];
  }
  const workBranches: WorkBranch[] = [];
  {
    // 节点坐标对齐（v8.8）：骨架各枝在共享节点处的端点坐标并不一致（1064 处 1101→1064
    // 收在 (0.42,1.77)，而 1064→968 起在 (0.49,1.77)，差 7cm）——直接建管，父枝末端与
    // 子枝起点错位，近景就是「没接上」。先按节点号求端点均值，把每条枝的首尾对齐到同一点。
    const acc = new Map<number, { x: number; y: number; n: number }>();
    const addEnd = (id: number, p: TreeBranchPoint): void => {
      const cur = acc.get(id);
      if (cur) {
        cur.x += p[0];
        cur.y += p[1];
        cur.n += 1;
      } else {
        acc.set(id, { x: p[0], y: p[1], n: 1 });
      }
    };
    for (const branch of source.branches) {
      if (branch.pts.length < 2 || branch.from === branch.to) continue;
      addEnd(branch.from, branch.pts[0]);
      addEnd(branch.to, branch.pts[branch.pts.length - 1]);
    }
    const nodePos = new Map<number, [number, number]>();
    for (const [id, a] of acc) nodePos.set(id, [a.x / a.n, a.y / a.n]);
    const seen = new Set<string>();
    for (const branch of source.branches) {
      if (branch.pts.length < 2 || branch.from === branch.to) continue;
      const key = `${branch.from}>${branch.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const pts: TreeBranchPoint[] = branch.pts.map((p) => [p[0], p[1], p[2], p[3]] as const);
      const p0 = nodePos.get(branch.from);
      const p1 = nodePos.get(branch.to);
      if (p0) pts[0] = [p0[0], p0[1], pts[0][2], pts[0][3]];
      if (p1) pts[pts.length - 1] = [p1[0], p1[1], pts[pts.length - 1][2], pts[pts.length - 1][3]];
      workBranches.push({ from: branch.from, to: branch.to, pts });
    }
    const edgeLen = (b: WorkBranch): number => {
      let len = 0;
      for (let i = 1; i < b.pts.length; i += 1) {
        len += Math.hypot((b.pts[i][0] - b.pts[i - 1][0]) * scale, (b.pts[i][1] - b.pts[i - 1][1]) * scale);
      }
      return len;
    };
    const edgeR = (b: WorkBranch): number => {
      let m = 0;
      for (const p of b.pts) if (p[2] > m) m = p[2];
      return m * scale;
    };
    const CONTRACT_LEN = 0.13;
    const CONTRACT_MIN_R = 0.05;
    for (let iter = 0; iter < 96; iter += 1) {
      const inC = new Map<number, number>();
      const outC = new Map<number, number>();
      for (const b of workBranches) {
        outC.set(b.from, (outC.get(b.from) ?? 0) + 1);
        inC.set(b.to, (inC.get(b.to) ?? 0) + 1);
      }
      let target: WorkBranch | null = null;
      for (const b of workBranches) {
        // 只收缩粗短边：细枝上的短接头只有几毫米粗，建管后不可见，不必动骨架拓扑
        if (edgeR(b) < CONTRACT_MIN_R) continue;
        if (edgeLen(b) >= CONTRACT_LEN) continue;
        // 叶子短枝不收缩：它由端部收细处理，不是环
        if ((outC.get(b.to) ?? 0) === 0) continue;
        if ((outC.get(b.from) ?? 0) >= 2 || (inC.get(b.to) ?? 0) >= 2 || (outC.get(b.to) ?? 0) >= 2) {
          target = b;
          break;
        }
      }
      if (!target) break;
      const u = target.from;
      const v = target.to;
      for (const b of workBranches) {
        if (b.from === v) b.from = u;
        if (b.to === v) b.to = u;
      }
      const next: WorkBranch[] = [];
      const dedup = new Set<string>();
      for (const b of workBranches) {
        if (b.from === b.to) continue;
        const key = `${b.from}>${b.to}`;
        if (dedup.has(key)) continue;
        dedup.add(key);
        next.push(b);
      }
      workBranches.length = 0;
      for (const b of next) workBranches.push(b);
    }

    // 收缩后的二次节点对齐（v8.10）：小环收缩只改了边的 from/to 编号，被重定向的边仍保留
    // 原节点坐标——同一个编号于是出现两种坐标（1064：1101→1064 收在 x=0.416，而
    // 1064→968 起在 x=0.490；968 的离散度 0.116，最大 0.447）。父枝在分叉处按自己的
    // 坐标收尾、子枝按另一坐标起头，父枝末端的圆顶就露在空气里——正是近景里
    // 「被锯断的管子 / 两个钝头对不上」的根源。这里按节点编号重新求端点均值并对齐。
    {
      const acc = new Map<number, { x: number; y: number; n: number }>();
      const addEnd = (id: number, p: TreeBranchPoint): void => {
        const cur = acc.get(id);
        if (cur) {
          cur.x += p[0];
          cur.y += p[1];
          cur.n += 1;
        } else {
          acc.set(id, { x: p[0], y: p[1], n: 1 });
        }
      };
      for (const b of workBranches) {
        addEnd(b.from, b.pts[0]);
        addEnd(b.to, b.pts[b.pts.length - 1]);
      }
      const pos = new Map<number, [number, number]>();
      for (const [id, a] of acc) pos.set(id, [a.x / a.n, a.y / a.n]);
      for (const b of workBranches) {
        const p0 = pos.get(b.from);
        const p1 = pos.get(b.to);
        if (p0) b.pts[0] = [p0[0], p0[1], b.pts[0][2], b.pts[0][3]];
        if (p1) {
          const last = b.pts.length - 1;
          b.pts[last] = [p1[0], p1[1], b.pts[last][2], b.pts[last][3]];
        }
      }
    }

    outByNode.clear();
    nodeParent.clear();
    for (const branch of workBranches) {
      const list = outByNode.get(branch.from);
      if (list) list.push(branch);
      else outByNode.set(branch.from, [branch]);
      if (!nodeParent.has(branch.to)) nodeParent.set(branch.to, branch);
    }
  }

  // ---- 主干脊柱检测（v8.6）----
  // 旧版用「贴中轴」阈值逐枝判定，只合成了根部一小段；主干中段仍是若干条独立管在节点处
  // 相互穿插（半径跳变 + 管口重叠 = 拼接感），底部菱形回路还留下两条并行粗管。
  // 这里直接在骨架图上找「根颈 → 向上」的主干脊柱：
  //   · 底部菱形回路（两条粗枝两步内汇合）取两条路径的中线，合成一段连续主干；
  //   · 遇真分叉（两条同量级粗枝向不同方向分开）停止，分叉以下都算主干；
  //   · 其余两端都贴近主干轴的并行粗枝吸收掉，不再单独建管。
  const worldR = (b: TreeBranch): number => {
    let m = 0;
    for (const p of b.pts) if (p[2] > m) m = p[2];
    return m * scale;
  };
  const branchSpan = (b: TreeBranch): { dx: number; dy: number; len: number } => {
    const f = b.pts[0];
    const l = b.pts[b.pts.length - 1];
    let len = 0;
    for (let i = 1; i < b.pts.length; i += 1) {
      len += Math.hypot((b.pts[i][0] - b.pts[i - 1][0]) * scale, (b.pts[i][1] - b.pts[i - 1][1]) * scale);
    }
    return { dx: (l[0] - f[0]) * scale, dy: (l[1] - f[1]) * scale, len: Math.max(len, 1e-4) };
  };
  const spinePieces: RawPolyline[] = [];
  const spineNodes = new Set<number>();
  const spineEdges = new Set<TreeBranch>();
  const absorbedEdges = new Set<TreeBranch>();
  /** 根颈以下、通往根颈的木质段（横走板根等）：必须留在 z=0 平面内，才能与主干基部接上 */
  const rootWoodNodes = new Set<number>();
  let collarNode = rootNode;
  let rootAxisX = 0;

  if (rootNode >= 0) {
    rootWoodNodes.add(rootNode);
    // 1) 从根节点向内走到根颈：只有单条非主干出枝（横走板根 / 细根）时继续
    for (let guard = 0; guard < 32; guard += 1) {
      const outs = (outByNode.get(collarNode) ?? []).filter((b) => {
        const sp = branchSpan(b);
        return worldR(b) >= 0.04 && sp.dy > 0.015;
      });
      if (outs.length !== 1) break;
      const sp = branchSpan(outs[0]);
      if (worldR(outs[0]) >= 0.06 && sp.dy / sp.len >= 0.55) break;
      collarNode = outs[0].to;
      rootWoodNodes.add(collarNode);
    }
    rootAxisX = collarNode >= 0 ? (outByNode.get(collarNode)?.[0]?.pts[0][0] ?? 0) * scale : 0;
    spineNodes.add(collarNode);

    // 2) 沿主干向上（v8.9：一直走到树顶，成为真正的「主分支」）
    // 旧版在骨架死胡同（节点 516，y = 3.55）收尾，树干在冠层中间断头、顶端收成针尖。
    // 现在按「可达最高点」加权选延续枝：宁可走稍细但还能继续上行的枝，也不走粗的死胡同；
    // 主干半径不再取自距离变换（那段路已经很细），而是由 buildTrunkSpine 统一给单调收细剖面。
    const nodeYMap = new Map<number, number>();
    for (const b of workBranches) {
      nodeYMap.set(b.from, b.pts[0][1] * scale);
      nodeYMap.set(b.to, b.pts[b.pts.length - 1][1] * scale);
    }
    const nodeYOf = (id: number): number => nodeYMap.get(id) ?? 0;
    const reachCache = new Map<number, number>();
    const visiting = new Set<number>();
    const reachY = (id: number): number => {
      const cached = reachCache.get(id);
      if (cached !== undefined) return cached;
      if (visiting.has(id)) return nodeYOf(id);
      visiting.add(id);
      let best = nodeYOf(id);
      for (const b of outByNode.get(id) ?? []) best = Math.max(best, reachY(b.to));
      visiting.delete(id);
      reachCache.set(id, best);
      return best;
    };
    let current = collarNode;
    const prevDir = new THREE.Vector3(0, 1, 0);
    let prevRadius = 0.2;
    for (let guard = 0; guard < 64; guard += 1) {
      const all = outByNode.get(current) ?? [];
      const outs = all.filter((b) => {
        const sp = branchSpan(b);
        return sp.dy > 0.015 && worldR(b) >= Math.max(0.035, prevRadius * 0.28);
      });
      // 冠层上部的枝已经很细，放宽一次半径门槛，否则主干走到冠中就断
      const cand = outs.length > 0
        ? outs
        : all.filter((b) => branchSpan(b).dy > 0.015 && worldR(b) >= 0.02);
      if (cand.length === 0) break;

      // 菱形回路：两条粗枝在两步内汇到同一个节点 → 取两条路径的中线
      let diamond: { piece: RawPolyline; end: number; edges: TreeBranch[] } | null = null;
      if (cand.length >= 2) {
        for (let i = 0; i < cand.length && !diamond; i += 1) {
          for (let j = i + 1; j < cand.length && !diamond; j += 1) {
            const a = cand[i];
            const b = cand[j];
            const nextOf = (node: number): TreeBranch[] =>
              (outByNode.get(node) ?? []).filter((n) => {
                const sp = branchSpan(n);
                return sp.dy > 0.015 && worldR(n) >= 0.03;
              });
            const pathA: TreeBranch[] = [a];
            const pathB: TreeBranch[] = [b];
            let end = -1;
            const bNext = nextOf(b.to);
            const aNext = nextOf(a.to);
            if (bNext.some((n) => n.to === a.to)) {
              end = a.to;
              pathB.push(...bNext.filter((n) => n.to === a.to));
            } else if (aNext.some((n) => n.to === b.to)) {
              end = b.to;
              pathA.push(...aNext.filter((n) => n.to === b.to));
            } else {
              for (const a2 of aNext) {
                const b2 = bNext.find((n) => n.to === a2.to);
                if (b2) {
                  end = a2.to;
                  pathA.push(a2);
                  pathB.push(b2);
                  break;
                }
              }
            }
            if (end < 0) continue;
            const rawA: RawPolyline = { points: [], radii: [], flows: [] };
            const rawB: RawPolyline = { points: [], radii: [], flows: [] };
            for (const e of pathA) concatRawPolyline(rawA, rawOfBranch(e, scale));
            for (const e of pathB) concatRawPolyline(rawB, rawOfBranch(e, scale));
            diamond = { piece: averageRawPolylines(rawA, rawB), end, edges: [...pathA, ...pathB] };
          }
        }
      }
      if (diamond) {
        spinePieces.push(diamond.piece);
        for (const e of diamond.edges) {
          spineEdges.add(e);
          spineNodes.add(e.from);
          spineNodes.add(e.to);
        }
        const p = diamond.piece;
        const last = p.points.length - 1;
        prevDir.copy(p.points[last]).sub(p.points[last - 1]).normalize();
        prevRadius = p.radii[last];
        current = diamond.end;
        continue;
      }

      // 主干延续条件（v8.7 / v8.9）：候选必须仍在「竖向走廊」内，否则读成主干拐成横枝；
      // 权重 = 方向一致 × 粗细 × 长度 × 「还能往上走多高」（headroom）。
      // 旧版遇到真分叉就停，分叉以上几条同量级主枝各自从同一节点竖起，读成一捆并排的管子；
      // 现在主干沿最竖直、最粗、且能继续上行的枝一路走到树顶，其余枝条都成为它的侧枝。
      const scored = cand
        .map((b) => {
          const sp = branchSpan(b);
          const dir = new THREE.Vector3(sp.dx, sp.dy, 0).normalize();
          const align = clamp(dir.dot(prevDir), 0, 1);
          const rise = sp.dy / sp.len;
          const r = worldR(b);
          const endY = b.pts[b.pts.length - 1][1] * scale;
          const headroom = clamp((reachY(b.to) - endY) / 0.8, 0, 1);
          // 主导项是「还能往上走多高」：主分支必须一路通到树顶，
          // 粗而对齐但半路断头的枝（956→885 到 y 2.87 就没了）不能当主干
          const reachGain = clamp((reachY(b.to) - nodeYOf(current)) / 2.5, 0, 1.4);
          const score = Math.pow(align, 1.2) * Math.pow(r, 0.3) * (0.35 + 0.65 * reachGain);
          return { b, dir, align, rise, r, headroom, score };
        })
        .filter((s) => s.align > 0.15 && (s.rise > 0.45 || s.b.pts.length <= 2))
        .sort((p, q) => q.score - p.score);
      if (scored.length === 0) break;
      const best = scored[0];
      // 所有候选都是死胡同（再往上没有枝了）：主干到此收尾，顶端自然收尖
      if (best.headroom < 0.05 && spinePieces.length > 0) break;
      spinePieces.push(rawOfBranch(best.b, scale));
      spineEdges.add(best.b);
      spineNodes.add(best.b.from);
      spineNodes.add(best.b.to);
      prevDir.copy(best.dir);
      prevRadius = best.r;
      current = best.b.to;
    }
  }

  // 3) 吸收贴近主干轴的并行粗枝（重复干）：两端都在脊柱附近的不再单独建管
  const spinePts2D: THREE.Vector3[] = [];
  for (const piece of spinePieces) {
    for (let i = spinePts2D.length ? 1 : 0; i < piece.points.length; i += 1) spinePts2D.push(piece.points[i]);
  }
  if (spinePts2D.length >= 2) {
    for (const branch of workBranches) {
      if (spineEdges.has(branch) || absorbedEdges.has(branch)) continue;
      if (branch.pts.length < 2 || branch.from === branch.to || worldR(branch) < 0.05) continue;
      // 只吸收「整条都贴着主干走」的重复干（v8.8）。旧版只看首尾两点是否都在 0.3 以内，
      // 分叉后斜向上、离主干不远的粗主枝（如 1147→1101、1068→1002）也被吃掉——
      // 主枝消失后它的子枝从半空起头，分叉就「没接上」。
      let maxD = 0;
      for (const p of branch.pts) {
        const d = distanceToPolylineXY(p[0] * scale, p[1] * scale, spinePts2D);
        if (d > maxD) maxD = d;
      }
      if (maxD < 0.14) absorbedEdges.add(branch);
    }
  }

  // ---- 骨架小环裁剪（v8.8）----
  // 细化骨架在粗分叉的「裆部」会围出小环（如 1002→1064 的横向接头、932→968 的跨接）：
  // 这些边建管后是填在两根主枝之间的厚蹼 / 厚片，两根主枝也读成没接上。
  // 对这些边找 ≤4 条边就能走回的替代路径：成环说明它只是「裆部横穿接头」。
  // 环上下行的边全部裁掉（两条主枝从此各自独立向上）；没有下行边的并行环只裁最弱一条。
  // 若某条被裁边恰是子树唯一入边，则恢复它，避免整条子树丢失。
  const keptEdges = new Set<TreeBranch>();
  {
    const isFixed = (b: TreeBranch): boolean => spineEdges.has(b) || absorbedEdges.has(b);
    const candidates = workBranches.filter((b) => !isFixed(b));
    const adj = new Map<number, TreeBranch[]>();
    for (const b of candidates) {
      let fromList = adj.get(b.from);
      if (!fromList) {
        fromList = [];
        adj.set(b.from, fromList);
      }
      fromList.push(b);
      let toList = adj.get(b.to);
      if (!toList) {
        toList = [];
        adj.set(b.to, toList);
      }
      toList.push(b);
    }
    const score = (b: TreeBranch): number => {
      const sp = branchSpan(b);
      const rise = clamp(sp.dy / sp.len, -1, 1);
      return worldR(b) * (0.75 + 0.5 * rise);
    };
    const drop = new Set<TreeBranch>();
    for (const e of candidates) {
      // 找一条从 e.from 回到 e.to 的替代路（≤4 条边）；有路说明 e 在小环上
      type Step = { node: number; depth: number; path: TreeBranch[] };
      const queue: Step[] = [{ node: e.from, depth: 0, path: [] }];
      let cycle: TreeBranch[] | null = null;
      for (let qi = 0; qi < queue.length && !cycle; qi += 1) {
        const cur = queue[qi];
        if (cur.depth >= 4) continue;
        for (const nb of adj.get(cur.node) ?? []) {
          if (nb === e || cur.path.includes(nb)) continue;
          const nextNode = nb.from === cur.node ? nb.to : nb.from;
          const path = [...cur.path, nb];
          if (nextNode === e.to) {
            cycle = [e, ...path];
            break;
          }
          queue.push({ node: nextNode, depth: cur.depth + 1, path });
        }
      }
      if (!cycle) continue;
      // 环上「向下走」的边是裆部横穿接头：全裁掉，两条主枝才各自独立向上；
      // 没有下行边的环（两条并行上升路径）只裁掉最弱的一条。
      const downs = cycle.filter((b) => branchSpan(b).dy < -0.02);
      if (downs.length > 0) {
        for (const b of downs) drop.add(b);
      } else {
        let weakest = cycle[0];
        for (const b of cycle) if (score(b) < score(weakest)) weakest = b;
        drop.add(weakest);
      }
    }
    // 有些环的下行边恰是某条子树的唯一入边；裁掉后整条子树会消失（树变稀疏）。
    // 恢复这类节点分值最高的入边，保证「只裁横线、不丢子树」。
    for (let guard = 0; guard < 8; guard += 1) {
      const inKept = new Map<number, number>();
      for (const b of candidates) {
        if (!drop.has(b)) inKept.set(b.to, (inKept.get(b.to) ?? 0) + 1);
      }
      const orphans = new Map<number, TreeBranch[]>();
      for (const b of candidates) {
        if (!drop.has(b) || (inKept.get(b.to) ?? 0) > 0) continue;
        const list = orphans.get(b.to) ?? [];
        list.push(b);
        orphans.set(b.to, list);
      }
      if (orphans.size === 0) break;
      for (const list of orphans.values()) {
        list.sort((a, b) => score(b) - score(a));
        drop.delete(list[0]);
      }
    }
    for (const b of candidates) {
      if (!drop.has(b)) keptEdges.add(b);
    }
  }

  // ---- 2D 剪影 → 真 3D 树 ----
  // 原则：图像只是 2D 投影。Subject 需要在进入场景前就重建为完整 3D：
  //   A. 保留参考剪影的正面枝干骨架（去投影获得每条枝的独立前后深度）；
  //   B. 真实树冠是绕主干 360° 辐射的——把每个一级主枝子树复制成绕主干竖轴
  //      旋转 ±120° 的两份「径向扩展枝」（带确定性的角度/比例扰动），补齐
  //      参考图看不到的背面与侧面结构；
  //   C. 再沿全部 3D 枝段自由长出前后向补充分叉（不强行贴合 2D 投影）。
  // 正面轮廓：原始骨架层保持不变；扩展枝绕树轴旋转并略微缩小（scale≤1），
  // 正面投影落在原型轮廓内部，因此轮廓仍然接近参考原型，而树体已经是真 3D。
  interface PrimaryLimb {
    hash: number;
    branches: BuiltBranch[];
  }
  const maxAzimuth = clamp(Math.atan(depthSpread / Math.max(1e-3, scale * 0.5)), 0.5, 1.35);
  const maxTan = Math.tan(maxAzimuth);
  const depthHardLimit = Math.max(0.5, depthSpread);
  const branchBuilt = new Map<TreeBranch, BuiltBranch>();
  const branchLimb = new Map<TreeBranch, PrimaryLimb | null>();
  const primaryLimbs: PrimaryLimb[] = [];
  const nodeMeta = new Map<number, { z: number; onTrunk: boolean; limb: PrimaryLimb | null }>();
  const nodeDepth = new Map<number, number>();
  if (rootNode >= 0) {
    nodeMeta.set(rootNode, { z: 0, onTrunk: false, limb: null });
    nodeDepth.set(rootNode, 0);
  }
  const depthQueue: number[] = rootNode >= 0 ? [rootNode] : [];
  for (let qh = 0; qh < depthQueue.length; qh += 1) {
    const node = depthQueue[qh];
    const meta = nodeMeta.get(node) ?? { z: 0, onTrunk: false, limb: null };
    const depth = nodeDepth.get(node) ?? 0;
    const outgoing = outByNode.get(node) ?? [];
    for (const branch of outgoing) {
      if (branch.pts.length < 2 || branch.from === branch.to) continue;
      if (!spineEdges.has(branch) && !absorbedEdges.has(branch) && !keptEdges.has(branch)) continue;

      // 主干脊柱与底部重复干不在这里建管：脊柱稍后统一合成一条连续管，
      // 重复干只负责把 onTrunk 标记传给下游节点（其侧枝仍从主干上长出）。
      if (spineEdges.has(branch) || absorbedEdges.has(branch)) {
        if (!nodeMeta.has(branch.to)) {
          nodeMeta.set(branch.to, { z: spineEdges.has(branch) ? 0 : meta.z, onTrunk: true, limb: null });
          nodeDepth.set(branch.to, depth + 1);
          depthQueue.push(branch.to);
        }
        continue;
      }

      const first = branch.pts[0];
      const last = branch.pts[branch.pts.length - 1];
      const dxWorld = (last[0] - first[0]) * scale;
      const hash = branchHash(branch);
      let limb: PrimaryLimb | null = meta.limb;
      let slope = 0;
      if (meta.onTrunk) {
        limb = { hash, branches: [] };
        primaryLimbs.push(limb);
      }
      // 每条枝独立去投影方位角（相对图像平面偏航），深度 tanh 软限幅；
      // 根颈以下的木质段留在 z=0，保证与主干基部同面连接
      const rootWood = rootWoodNodes.has(node) || rootWoodNodes.has(branch.to);
      const sign = hash < 0.5 ? 1 : -1;
      const frac = (hash * 2) % 1;
      const slopeRaw = sign * maxTan * (0.35 + 0.65 * frac);
      if (!rootWood && Math.abs(dxWorld) > 0.04) {
        const rawEnd = meta.z + dxWorld * slopeRaw;
        const endZ = depthHardLimit * Math.tanh(rawEnd / depthHardLimit);
        slope = (endZ - meta.z) / dxWorld;
      }
      const points: THREE.Vector3[] = [];
      const radii: number[] = [];
      const flows: number[] = [];
      for (const [nx, ny, nr, flow] of branch.pts) {
        const x = nx * scale;
        const y = ny * scale;
        const z = rootWood ? 0 : meta.z + (nx - first[0]) * scale * slope;
        points.push(new THREE.Vector3(x, y, z));
        radii.push(nr * scale);
        flows.push(flow);
      }
      const built: BuiltBranch = { points, radii, flows, src: branch, nodeDepth: depth };
      branchBuilt.set(branch, built);
      branchLimb.set(branch, limb);
      if (limb) limb.branches.push(built);
      if (!nodeMeta.has(branch.to)) {
        const zEnd = meta.z + dxWorld * slope;
        nodeMeta.set(branch.to, { z: zEnd, onTrunk: false, limb });
        nodeDepth.set(branch.to, depth + 1);
        depthQueue.push(branch.to);
      }
    }
  }

  const builtBranches: BuiltBranch[] = [];
  for (const branch of workBranches) {
    const built = branchBuilt.get(branch);
    if (built) builtBranches.push(built);
  }

  // ---- 圆角化 + 等弧长重采样（v7.3）：先于径向克隆与补充分叉，扩展枝继承同样的平滑曲线 ----
  for (const built of builtBranches) refineBranch(built, BRANCH_SPACING);

  // ---- 主干脊柱合成一条连续管（v8.6）----
  // 从地面 root flare 一路到第一个真分叉只有这一根管：半径取滑动包络后平滑、
  // 根颈以下外扩、以上单调收细，并打上 core 标记（遮挡体渲染成实体暗木）。
  const groundY = spinePieces.length
    ? (options.roots ? options.roots.ground(spinePieces[0].points[0].x, spinePieces[0].points[0].z) : 0)
    : 0;
  const trunkMerged = spinePieces.length ? buildTrunkSpine(spinePieces, groundY) : null;
  if (trunkMerged) builtBranches.push(trunkMerged);

  // ---- 半径衔接 + 实体木标记（v8.6）----
  // 子枝起点半径必须 ≤ 父枝在分叉处的半径（粗枝 ×0.82 / 细枝 ×0.9），并在前段平滑过渡：
  // 否则距离变换会在节点处给出「细腰接粗头」或子枝比父枝还粗，近景里读成两截管子插在一起。
  const spineRadiusAt = (point: THREE.Vector3): number => {
    if (!trunkMerged) return 0;
    let best = Infinity;
    let radius = trunkMerged.radii[0];
    for (let i = 0; i < trunkMerged.points.length; i += 1) {
      const d = trunkMerged.points[i].distanceToSquared(point);
      if (d < best) {
        best = d;
        radius = trunkMerged.radii[i];
      }
    }
    return radius;
  };
  const parentRadiusFor = (built: BuiltBranch): number => {
    const src = built.src;
    if (!src) return 0;
    let parent = nodeParent.get(src.from);
    for (let guard = 0; parent && absorbedEdges.has(parent) && guard < 8; guard += 1) {
      parent = nodeParent.get(parent.from);
    }
    if (!parent) return 0;
    if (spineEdges.has(parent)) return spineRadiusAt(built.points[0]);
    const pb = branchBuilt.get(parent);
    if (!pb) return 0;
    let best = Infinity;
    let radius = pb.radii[0];
    for (let i = 0; i < pb.points.length; i += 1) {
      const d = pb.points[i].distanceToSquared(built.points[0]);
      if (d < best) {
        best = d;
        radius = pb.radii[i];
      }
    }
    return radius;
  };
  const orderedBranches = builtBranches
    .filter((b) => b !== trunkMerged)
    .slice()
    .sort((a, b) => (a.nodeDepth ?? 0) - (b.nodeDepth ?? 0));

  // ---- 枝链半径（v8.9）----
  // 骨架把一条主枝拆成多段边；按「边」各自算半径会互相打架：父枝末端比子枝起点细时
  // 末端补粗成棒槌（1101→1064 0.067→0.089），逐级压细又把主枝掐成细棍（0.13→0.04→0.02）。
  // 这里把一条枝沿「延续枝」串成一条链，整条链统一给一条单调收细剖面：
  //   基部 = 父枝在分叉处的半径 × 层级比例（粗 0.58 / 细 0.8），
  //   沿链按幂曲线收细到梢部（0.3×，夹在 0.008–0.03），只保留距离变换 ±15% 的自然起伏。
  // 分叉处最粗的出枝是延续枝（并入父链），其余出枝各自起一条新链 —— 也就是
  // 「一条主分支 + 其余枝条是它的分支」。
  const rawMaxOf = (b: BuiltBranch): number => {
    let m = 0;
    for (const r of b.radii) if (r > m) m = r;
    return m;
  };
  const leaderAtNode = new Map<number, BuiltBranch>();
  for (const built of orderedBranches) {
    const from = built.src?.from;
    if (from === undefined) continue;
    const prev = leaderAtNode.get(from);
    if (!prev || rawMaxOf(built) > rawMaxOf(prev) * 1.02) leaderAtNode.set(from, built);
  }
  const spineOutNodes = new Set<number>();
  for (const edge of spineEdges) spineOutNodes.add(edge.from);
  const isChainStart = (built: BuiltBranch): boolean => {
    const from = built.src?.from;
    if (from === undefined) return true;
    if (spineOutNodes.has(from)) return true; // 主干分出的枝一律是侧枝
    const parent = nodeParent.get(from);
    if (!parent) return true;
    if (spineEdges.has(parent) || absorbedEdges.has(parent)) return true;
    if (!branchBuilt.has(parent)) return true;
    return leaderAtNode.get(from) !== built; // 不是父枝的延续枝 → 自起一条链
  };
  const chains: BuiltBranch[][] = [];
  const chainVisited = new Set<BuiltBranch>();
  for (const built of orderedBranches) {
    if (chainVisited.has(built) || !isChainStart(built)) continue;
    const chain: BuiltBranch[] = [];
    let cur: BuiltBranch | undefined = built;
    while (cur && !chainVisited.has(cur)) {
      chainVisited.add(cur);
      chain.push(cur);
      const to: number | undefined = cur.src?.to;
      cur = to === undefined ? undefined : leaderAtNode.get(to);
    }
    chains.push(chain);
  }
  for (const built of orderedBranches) {
    if (chainVisited.has(built)) continue;
    chainVisited.add(built);
    chains.push([built]);
  }
  for (const chain of chains) {
    smoothChainCurve(chain);
  }

  const parentOnTrunk = (built: BuiltBranch): boolean => {
    const src = built.src;
    if (!src) return false;
    let parent = nodeParent.get(src.from);
    for (let guard = 0; parent && absorbedEdges.has(parent) && guard < 8; guard += 1) {
      parent = nodeParent.get(parent.from);
    }
    return Boolean(parent && spineEdges.has(parent));
  };
  const trunkAxisNear = (point: THREE.Vector3): { p: THREE.Vector3; r: number } | null => {
    if (!trunkMerged) return null;
    let best = Infinity;
    let idx = 0;
    for (let i = 0; i < trunkMerged.points.length; i += 1) {
      const d = trunkMerged.points[i].distanceToSquared(point);
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    return { p: trunkMerged.points[idx], r: trunkMerged.radii[idx] };
  };

  for (const chain of chains) {
    const head = chain[0];
    // 主枝基部埋进主干轴心附近（v8.10）：骨架节点落在主干表面（离轴 0.35–0.45×主干半径），
    // 加上基部枝领后管径超过主干半径，主枝会在主干正面鼓出一截"贴在干上的粗手指"。
    // 把基部沿径向拉回轴心 0.25×主干半径处，主枝从主干内部穿出，出口处自然融合。
    if (parentOnTrunk(head)) {
      const near = trunkAxisNear(head.points[0]);
      if (near) {
        const b0 = head.points[0];
        const dx = b0.x - near.p.x;
        const dz = b0.z - near.p.z;
        const d = Math.hypot(dx, dz);
        const target = near.r * 0.25;
        if (d > target && d < near.r * 1.05) {
          const k = target / d;
          b0.x = near.p.x + dx * k;
          b0.z = near.p.z + dz * k;
        }
      }
    }
    const parentR = parentRadiusFor(head);
    const rawHead = rawMaxOf(head);
    const thick = rawHead >= 0.05;
    // 延续比例（v8.10）：侧枝按层级收细（粗 0.60 / 细 0.8），但**顺着父枝方向继续往上走**的
    // 分叉（分叉后的第二条主枝）如果也按 0.60 收，基部环就比父枝末端细一圈——
    // 圆管在接口处露出一个横向台阶（像套了一截更细的管子）。按与父枝切向的对齐度把
    // 比例提到 0.9：分叉读成"一根粗枝分成两根"，而不是"细管插进粗管"。
    let contRatio = thick ? 0.6 : 0.8;
    {
      const src = head.src;
      const pd = new THREE.Vector3();
      const cd = head.points[1].clone().sub(head.points[0]);
      if (src && cd.lengthSq() > 1e-10) {
        cd.normalize();
        let pe = nodeParent.get(src.from);
        for (let g = 0; pe && absorbedEdges.has(pe) && g < 8; g += 1) pe = nodeParent.get(pe.from);
        const pb = pe && !spineEdges.has(pe) ? branchBuilt.get(pe) : undefined;
        if (pb && pb.points.length >= 2) {
          pd.copy(pb.points[pb.points.length - 1]).sub(pb.points[pb.points.length - 2]);
          if (pd.lengthSq() > 1e-10) {
            pd.normalize();
            const align = clamp(pd.dot(cd), 0, 1);
            contRatio = lerp(contRatio, 0.9, smoothstep(0.6, 0.95, align));
          }
        }
      }
    }
    // 无父枝（板根 / 骨架里断开的子树根）：保持距离变换剖面，只做平滑
    const rBase = parentR > 0.002
      ? Math.max(0.006, Math.min(parentR * contRatio, rawHead * 1.15))
      : rawHead;
    const owner: { b: BuiltBranch; i: number }[] = [];
    const cum: number[] = [];
    let acc = 0;
    for (const b of chain) {
      for (let i = 0; i < b.points.length; i += 1) {
        if (i > 0) acc += b.points[i].distanceTo(b.points[i - 1]);
        owner.push({ b, i });
        cum.push(acc);
      }
    }
    const total = acc || 1;
    // 梢部半径（v8.10）：旧版夹在 0.008–0.03，粗链末端是一截半径 3cm 的钝头；
    // 现在按基部半径的 16% 收细（夹 0.0045–0.018），死胡同链（链尾没有延续枝）
    // 末段再收一半——遮挡体在末梢收成一个点，不再是一根圆头香肠。
    const tipR = clamp(rBase * 0.16, 0.0045, 0.018);
    const tail = chain[chain.length - 1];
    const tailNode = tail.src?.to;
    let hasChildAtEnd = false;
    if (tailNode !== undefined) {
      hasChildAtEnd = (outByNode.get(tailNode) ?? []).some(
        (b) => b !== tail.src && branchBuilt.has(b) && !absorbedEdges.has(b),
      );
    }
    const deadEnd = !hasChildAtEnd;
    // 基部枝领（v8.10）：从主干分出的主枝在出口处略粗（×1.16），向外 0.15 个单位内收回——
    // 主枝不再是"等粗圆管插进主干"，而是带一圈隆起的枝领过渡出去；幅度过大会在
    // 主干正面鼓出一截"粗手指"，所以只留 16%。
    const onTrunk = parentOnTrunk(head);
    const flareScale = Math.min(0.15, total * 0.3);
    const prof: number[] = [];
    for (let k = 0; k < owner.length; k += 1) {
      const s = cum[k];
      const u = clamp(s / total, 0, 1);
      const synth = rBase * lerp(1, tipR / rBase, Math.pow(u, 0.85));
      const collar = onTrunk ? 1 + 0.16 * Math.exp(-s / Math.max(0.035, flareScale * 0.55)) : 1;
      const tipCut = deadEnd ? 1 - 0.5 * smoothstep(0.68, 1, u) : 1;
      const raw = owner[k].b.radii[owner[k].i];
      const mod = 0.85 + 0.15 * clamp(raw / (rawHead + 1e-6), 0, 1.2);
      prof.push(parentR > 0.002 ? synth * collar * tipCut * mod : raw);
    }
    for (let pass = 0; pass < 2; pass += 1) {
      const prev = prof.slice();
      for (let k = 1; k < prof.length - 1; k += 1) {
        prof[k] = 0.25 * prev[k - 1] + 0.5 * prev[k] + 0.25 * prev[k + 1];
      }
    }
    // 沿链单调不增：距离变换在分叉处给出的鼓包一律压平
    for (let k = 1; k < prof.length; k += 1) prof[k] = Math.min(prof[k], prof[k - 1] * 1.01);
    for (let k = 0; k < owner.length; k += 1) owner[k].b.radii[owner[k].i] = prof[k];
    for (const b of chain) b.core = rBase >= CORE_RADIUS;
  }

  // ---- 分叉处的主干隆起（v8.8 / v8.9）----
  // 主枝从主干分出时，主干在分叉点上下略微鼓起（现实里的枝领 / branch collar）。
  // v8.9：幅度从 +32% 降到 +8%、作用半径 0.2 → 0.12，且取最大值不累加
  // —— 旧版多个分叉叠在一起，把主干中段吹成比基部还粗的鼓包。
  if (trunkMerged) {
    const junctions: THREE.Vector3[] = [];
    for (const built of orderedBranches) {
      const src = built.src;
      if (!src) continue;
      const parent = nodeParent.get(src.from);
      if (!parent || !spineEdges.has(parent)) continue;
      let m = 0;
      for (const r of built.radii) if (r > m) m = r;
      if (m < 0.05) continue;
      junctions.push(built.points[0]);
    }
    if (junctions.length > 0) {
      for (let i = 0; i < trunkMerged.points.length; i += 1) {
        let bump = 0;
        for (const j of junctions) {
          const d2 = trunkMerged.points[i].distanceToSquared(j);
          bump = Math.max(bump, 0.05 * Math.exp(-d2 / (0.11 * 0.11)));
        }
        trunkMerged.radii[i] *= 1 + bump;
      }
    }
  }

  // ---- B. 径向扩展枝：每个一级主枝绕树干竖轴复制两份（±120°） ----
  // 真实树冠不是单面枝扇：背面/侧面还有同类枝条。v8.6：旋转轴改为**主干竖轴**
  // （不再绕主枝与树干的连接点）——旧做法让三条同粗的管子从同一个点向外张开，
  // 分叉处读成一捆插在一起的管子；绕主干轴旋转后扩展枝从主干不同侧面长出，
  // 基部落在主干内部（被实体遮挡体自然截断），分叉才像真的分叉。
  const cloneAngles = [(Math.PI * 2) / 3, -(Math.PI * 2) / 3];
  const spineAxisFor = (anchor: THREE.Vector3): THREE.Vector3 => {
    if (!trunkMerged) return anchor.clone();
    let best = Infinity;
    let axis = trunkMerged.points[0];
    for (let i = 0; i < trunkMerged.points.length; i += 1) {
      const p = trunkMerged.points[i];
      const d = (p.y - anchor.y) * (p.y - anchor.y) * 4 + (p.x - anchor.x) * (p.x - anchor.x);
      if (d < best) {
        best = d;
        axis = p;
      }
    }
    return axis;
  };
  for (const limb of primaryLimbs) {
    if (limb.branches.length === 0) continue;
    const anchor = limb.branches[0].points[0];
    const axis = spineAxisFor(anchor);
    const phase = (limb.hash - 0.5) * 0.5;
    // 扩展枝只放到主干后方 / 侧后方（不复制到镜头正面 +z）：正面保持参考剪影干净，
    // 绕行到侧面才露出 3D 枝冠；同时避开与原型枝方向重叠的克隆。
    const base = limb.branches[0];
    const dir0 = base.points[base.points.length - 1].clone().sub(anchor);
    const candidates = [
      cloneAngles[0] + phase,
      cloneAngles[1] + phase,
      2.6 + phase,
      -2.6 + phase,
      Math.PI * 0.5,
      -Math.PI * 0.5,
      Math.PI,
    ];
    const chosen: number[] = [];
    for (const cand of candidates) {
      const zRot = dir0.x * Math.sin(cand) + dir0.z * Math.cos(cand);
      if (zRot > 0.04) continue;
      if (chosen.some((c) => Math.abs(Math.atan2(Math.sin(c - cand), Math.cos(c - cand))) < 0.8)) continue;
      chosen.push(cand);
      if (chosen.length === 2) break;
    }
    for (let ci = 0; ci < chosen.length; ci += 1) {
      const angle = chosen[ci];
      const cosT = Math.cos(angle);
      const sinT = Math.sin(angle);
      const scaleJitter = 0.82 + ((limb.hash * (ci === 0 ? 7.3 : 13.7) + 0.37) % 1) * 0.13;
      // 克隆主枝的基部必须埋进主干（v8.10）：绕主干轴旋转时，原本贴近轴心的基部
      // （离轴 0.05）会被甩到主干表面之外（0.23 > 主干半径 0.12），克隆枝从半空起头，
      // 起点环的开口在近景里就是一截"凭空出现的管口"。这里把克隆枝的第一点拉回
      // 主干轴心附近（0.3×主干半径），让它从主干内部穿出。
      const trunkRAtAxis = trunkMerged ? spineRadiusAt(axis) : 0;
      for (let bi = 0; bi < limb.branches.length; bi += 1) {
        const src = limb.branches[bi];
        const points = src.points.map((p) => {
          const dx = (p.x - axis.x) * scaleJitter;
          const dz = (p.z - axis.z) * scaleJitter;
          return new THREE.Vector3(
            axis.x + dx * cosT - dz * sinT,
            p.y,
            axis.z + dx * sinT + dz * cosT,
          );
        });
        if (bi === 0 && trunkRAtAxis > 0.02) {
          const base = points[0];
          const dx = base.x - axis.x;
          const dz = base.z - axis.z;
          const d = Math.hypot(dx, dz);
          const limit = trunkRAtAxis * 0.25;
          if (d > limit) {
            const k = limit / Math.max(d, 1e-6);
            base.x = axis.x + dx * k;
            base.z = axis.z + dz * k;
          }
        }
        builtBranches.push({
          points,
          radii: src.radii.map((r) => r * scaleJitter),
          flows: src.flows.slice(),
          core: src.core,
        });
      }
    }
  }

  // ---- C. 3D 补充分叉：沿全部 3D 枝段自由长出前后向细枝 ----
  // 不强行贴合 2D 投影；方位绕父枝 360° 散开、带上抬，半径收细到承载光叶
  // 的范围（≤0.038）；只受冠层包围盒/径向范围约束，不做紧贴式剪裁。
  // v7.3：细枝不再是 3 点直杆——改为沿父枝切向斜出、5 点二次贝塞尔缓弯的细枝
  // （基部顺切向、末端外扬上翘），近景里才不是一根根"铁丝"。
  let maxAbsXWorld = 1e-3;
  let maxYWorld = 1e-3;
  let maxRadiusWorld = 1e-3;
  for (const base of builtBranches) {
    for (const p of base.points) {
      maxAbsXWorld = Math.max(maxAbsXWorld, Math.abs(p.x - rootAxisX));
      maxYWorld = Math.max(maxYWorld, p.y);
      maxRadiusWorld = Math.max(maxRadiusWorld, Math.hypot(p.x - rootAxisX, p.z));
    }
  }
  const extraDensity = options.extraTwigDensity ?? 0.62;
  if (extraDensity > 0 && builtBranches.length > 0) {
    const rng = createSeededRandom(0x7e4 + source.branches.length * 131);
    const lengthScale = height / 5.8;
    const minY = Math.min(crownBaseY * 0.9, height * 0.2);
    const maxY = maxYWorld * 0.985;
    const tangent = new THREE.Vector3();
    const refAxis = new THREE.Vector3();
    const side = new THREE.Vector3();
    const upSide = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const bendDir = new THREE.Vector3();
    const ctrl = new THREE.Vector3();
    const end = new THREE.Vector3();
    const probe = new THREE.Vector3();
    for (const base of builtBranches.slice()) {
      for (let i = 0; i < base.points.length - 1; i += 1) {
        const a = base.points[i];
        const b = base.points[i + 1];
        const len = a.distanceTo(b);
        if (len < 1e-4) continue;
        if ((a.y + b.y) * 0.5 < minY) continue;
        // 粗主枝上多长二级枝：一条主干 / 主枝不是光秃秃的管子，侧枝必须看得见
        // （细枝沿用原密度，不把远景糊成一团）。
        const baseR = Math.max(base.radii[i], base.radii[i + 1]);
        const expected = len * extraDensity * (baseR >= 0.065 ? 2.4 : 1);
        const count = Math.floor(expected + rng());
        for (let k = 0; k < count; k += 1) {
          const t = 0.1 + rng() * 0.8;
          const p = a.clone().lerp(b, t);
          const parentR = lerp(base.radii[i], base.radii[i + 1], t);
          const parentFlow = lerp(base.flows[i], base.flows[i + 1], t);
          // 绕父枝切线的正交基：side 水平横出、upSide 竖直向上
          tangent.copy(b).sub(a).divideScalar(len);
          refAxis.set(0, 1, 0);
          if (Math.abs(tangent.y) > 0.9) refAxis.set(1, 0, 0);
          side.crossVectors(tangent, refAxis);
          if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
          side.normalize();
          upSide.crossVectors(side, tangent).normalize();
          const theta = rng() * TAU;
          const spread = 0.55 + rng() * 0.55;
          // 出枝方向：父枝切向 0.38 + 径向散开 + 一点向上性（真树枝向外向上）
          dir
            .copy(tangent)
            .multiplyScalar(0.38)
            .addScaledVector(side, Math.cos(theta) * spread)
            .addScaledVector(upSide, Math.sin(theta) * spread * 0.85 + 0.22)
            .normalize();
          const twigLen = (baseR >= 0.065 ? 0.32 + rng() * 0.50 : 0.22 + rng() * 0.42) * lengthScale;
          bendDir
            .set(rng() * 2 - 1, 0.25 + rng() * 0.45, rng() * 2 - 1)
            .normalize();
          // 二次贝塞尔：起点沿切向出，中段外鼓，末端向上/侧方回弯（缓弧而不是直杆）
          ctrl.copy(p).addScaledVector(dir, twigLen * 0.5).addScaledVector(bendDir, twigLen * 0.14);
          end.copy(p).addScaledVector(dir, twigLen * 0.9).addScaledVector(bendDir, twigLen * 0.32);
          let outOfBounds = false;
          for (let probeI = 1; probeI <= 4 && !outOfBounds; probeI += 1) {
            const u = probeI / 4;
            const iu = 1 - u;
            probe
              .copy(p)
              .multiplyScalar(iu * iu)
              .addScaledVector(ctrl, 2 * iu * u)
              .addScaledVector(end, u * u);
            outOfBounds =
              probe.y > maxY || probe.y < minY ||
              Math.abs(probe.x - rootAxisX) > maxAbsXWorld * 1.02 ||
              Math.hypot(probe.x - rootAxisX, probe.z) > maxRadiusWorld * 1.02;
          }
          if (outOfBounds) continue;
          const r0 = Math.min(
            baseR >= 0.065 ? 0.052 : 0.038,
            Math.max(0.005, parentR * (baseR >= 0.065 ? 0.34 + rng() * 0.22 : 0.5 + rng() * 0.22)),
          );
          const r1 = Math.max(0.0035, r0 * 0.32);
          const flow0 = clamp(parentFlow, 0.25, 0.98);
          const flow1 = clamp(parentFlow + twigLen / (scale * 2.5), flow0 + 0.004, 1);
          const steps = 4;
          const pts: THREE.Vector3[] = [];
          const rs: number[] = [];
          const fs: number[] = [];
          for (let s = 0; s <= steps; s += 1) {
            const u = s / steps;
            const iu = 1 - u;
            pts.push(
              new THREE.Vector3()
                .copy(p)
                .multiplyScalar(iu * iu)
                .addScaledVector(ctrl, 2 * iu * u)
                .addScaledVector(end, u * u),
            );
            rs.push(lerp(r0, r1, u));
            fs.push(lerp(flow0, flow1, u));
          }
          builtBranches.push({ points: pts, radii: rs, flows: fs });

          // 细枝分叉（v8.10）：约一半的细枝在中段再分出一条更短更细的侧梢——
          // 旧版细枝是一根根不分叉的弧线，冠层里读成"散开的铁丝"；分叉后
          // 一个着生点能带起两三根梢，光叶才有簇感，枝形也更接近真实树。
          if (twigLen > 0.24 * lengthScale && rng() < 0.55) {
            const forkAt = 2;
            const forkP = pts[forkAt].clone();
            const forkDir = pts[forkAt + 1].clone().sub(pts[forkAt]).normalize();
            const turn = (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.45);
            // 绕 forkDir 旋转 forkDir×bendDir 得到分叉方向
            const rotAxis = new THREE.Vector3().crossVectors(forkDir, bendDir);
            if (rotAxis.lengthSq() > 1e-8) {
              rotAxis.normalize();
              forkDir.applyAxisAngle(rotAxis, turn);
              forkDir.y += 0.12;
              forkDir.normalize();
            }
            const forkLen = twigLen * (0.42 + rng() * 0.26);
            const forkBend = new THREE.Vector3(rng() * 2 - 1, 0.3 + rng() * 0.4, rng() * 2 - 1).normalize();
            const forkCtrl = forkP.clone().addScaledVector(forkDir, forkLen * 0.5).addScaledVector(forkBend, forkLen * 0.12);
            const forkEnd = forkP.clone().addScaledVector(forkDir, forkLen * 0.92).addScaledVector(forkBend, forkLen * 0.26);
            let forkOut = false;
            for (let probeI = 1; probeI <= 3 && !forkOut; probeI += 1) {
              const u = probeI / 3;
              const iu = 1 - u;
              probe
                .copy(forkP)
                .multiplyScalar(iu * iu)
                .addScaledVector(forkCtrl, 2 * iu * u)
                .addScaledVector(forkEnd, u * u);
              forkOut =
                probe.y > maxY || probe.y < minY ||
                Math.abs(probe.x - rootAxisX) > maxAbsXWorld * 1.02 ||
                Math.hypot(probe.x - rootAxisX, probe.z) > maxRadiusWorld * 1.02;
            }
            if (!forkOut) {
              const fr0 = Math.max(0.0035, rs[forkAt] * 0.62);
              const fr1 = Math.max(0.0026, fr0 * 0.34);
              const fFlow0 = fs[forkAt];
              const fFlow1 = clamp(fFlow0 + forkLen / (scale * 2.5), fFlow0 + 0.004, 1);
              const fPts: THREE.Vector3[] = [];
              const fRs: number[] = [];
              const fFs: number[] = [];
              for (let s = 0; s <= 3; s += 1) {
                const u = s / 3;
                const iu = 1 - u;
                fPts.push(
                  new THREE.Vector3()
                    .copy(forkP)
                    .multiplyScalar(iu * iu)
                    .addScaledVector(forkCtrl, 2 * iu * u)
                    .addScaledVector(forkEnd, u * u),
                );
                fRs.push(lerp(fr0, fr1, u));
                fFs.push(lerp(fFlow0, fFlow1, u));
              }
              builtBranches.push({ points: fPts, radii: fRs, flows: fFs });
            }
          }
        }
      }
    }
  }

  // ---- 建管 & 枝段 ----
  const acc: Accum = {
    positions: [],
    normals: [],
    flows: [],
    heights: [],
    angles: [],
    radii: [],
    core: [],
    axes: [],
    arcs: [],
    indices: [],
    vertexCount: 0,
  };
  const segments: TreeSegment[] = [];

  for (const built of builtBranches) {
    const points = built.points.slice();
    const radii = built.radii.slice();
    const flows = built.flows.slice();
    if (points.length < 2) continue;
    const rawCount = points.length;

    // 端部沿切线微量外延（0.2 半径）：封住分叉节点处两管环面朝向不同留下的
    // 楔形细缝；外延过大会在节点处叠加出亮带（微距读成竹节），所以只给一点点。
    let startOffset = 0;
    const tStart = points[1].clone().sub(points[0]);
    if (tStart.lengthSq() > 1e-12) {
      tStart.normalize();
      points.unshift(points[0].clone().addScaledVector(tStart, -radii[0] * 0.2));
      radii.unshift(radii[0]);
      flows.unshift(flows[0]);
      startOffset = 1;
    }
    const last = points.length - 1;
    const tEnd = points[last].clone().sub(points[last - 1]);
    if (tEnd.lengthSq() > 1e-12) {
      tEnd.normalize();
      points.push(points[last].clone().addScaledVector(tEnd, radii[last] * 0.2));
      radii.push(radii[last]);
      flows.push(flows[last]);
      // 末端圆顶封口（v8.7）：沿末端切向再补两环收成钝尖，取代所有管子的平口端面——
      // 分叉处的圆顶埋进最粗延续枝的管身里（不再露出平口圆盘），末梢则是自然的圆头
      const tipR = radii[last];
      const tipFlow = flows[last];
      const dome: [number, number][] = [
        [0.52, 0.8],
        [0.9, 0.42],
      ];
      for (const [fwd, rr] of dome) {
        points.push(points[last].clone().addScaledVector(tEnd, tipR * fwd));
        radii.push(tipR * rr);
        flows.push(tipFlow);
      }
    }
    // 粗管（主干 / 主枝）加密径向段：微距里 10 边形轮廓的棱角可见
    let maxRadius = 0;
    for (let i = 0; i < radii.length; i += 1) if (radii[i] > maxRadius) maxRadius = radii[i];
    // 截面调制（v8.10）
    // 主干：根颈以下 5 瓣板根 + 3 瓣纵棱（随高度缓慢扭转、沿高度渐隐），干身 4/3 瓣宽棱 + 2 瓣椭圆，
    //       全部用连续的低频余弦叠加——旧版 0.007·sin(y·6.1 + 5θ) 沿 y 周期 1 个单位，
    //       在 28 段环距下读成一道道横箍（"叠起来的轮胎"），已删除。
    // 粗枝：2 瓣椭圆 + 3 瓣纵棱，相位由枝的哈希决定，幅度随半径渐入——主枝不再是完美圆柱。
    const trunkFlute =
      built === trunkMerged
        ? (_ring: number, angle: number): number => {
            const y = points[_ring].y;
            const h = Math.max(0, y - groundY);
            const t = angle * TAU;
            // 板根：贴着地面的 5 瓣隆起，随高度指数衰减并缓慢扭转
            const buttress = Math.exp(-h / 0.26);
            const twist = 0.5 * Math.sin(h * 1.7 + 0.4) + 0.35 * h;
            const lobes = 0.58 * Math.cos(t * 5 + twist) + 0.42 * Math.cos(t * 3 - twist * 0.6 + 1.3);
            // 干身纵棱：沿高度强弱起伏、相位缓慢漂移，避免"从下到上同一组条纹"
            const ridgeAmp = 0.55 + 0.45 * Math.cos(h * 0.85 + 1.1);
            const body =
              0.55 * Math.cos(t * 4 + 0.9 + 0.35 * Math.sin(h * 0.8)) +
              0.45 * Math.cos(t * 3 - 1.7 + 0.5 * Math.sin(h * 1.05 + 0.6));
            const oval = Math.cos(t * 2 + 0.4 + h * 0.32);
            return 1 + buttress * 0.17 * lobes + ridgeAmp * 0.034 * body + 0.02 * oval;
          }
        : maxRadius >= 0.038
          ? (_ring: number, angle: number): number => {
              const s = _ring * BRANCH_SPACING;
              const phase = (built.src ? branchHash(built.src) : (built.points[0].x + built.points[0].z) * 3.7) * TAU;
              const t = angle * TAU;
              const amp = clamp((maxRadius - 0.038) / 0.04, 0, 1);
              return (
                1 +
                amp *
                  (0.034 * Math.cos(t * 2 + phase + s * 0.85) +
                    0.022 * Math.cos(t * 3 - phase * 1.7 + s * 1.5) +
                    0.01 * Math.cos(t * 5 + phase * 0.6 - s * 2.2))
              );
            }
          : undefined;
    pushTubePath(
      acc,
      { points, radii, flows, flute: trunkFlute },
      radialForRadius(maxRadius, radialSegments),
      built.core ? 1 : 0,
    );
    // 枝段只用原始折线（不含外延），供光叶采样与避让定位
    for (let i = 0; i < rawCount - 1; i += 1) {
      const ai = i + startOffset;
      segments.push({
        a: points[ai].clone(),
        b: points[ai + 1].clone(),
        r0: radii[ai],
        r1: radii[ai + 1],
        flow0: flows[ai],
        flow1: flows[ai + 1],
      });
    }
  }

  // ---- 主干基部（根颈）与程序化根系（v7.1 / v8.6）----
  // trunkMerged 从地面 root flare 开始；根颈（collar）取脊柱上最接近第一段骨架起点的环，
  // 根系与火种落点都以它为基准，不跟着外扩段落到地面以下。
  const trunkPoints: THREE.Vector3[] = trunkMerged ? trunkMerged.points : [];
  const trunkRadii: number[] = trunkMerged ? trunkMerged.radii : [];
  let baseIndex = 0;
  if (trunkMerged && spinePieces.length > 0) {
    const collar = spinePieces[0].points[0];
    let best = Infinity;
    for (let i = 0; i < trunkPoints.length; i += 1) {
      const d = trunkPoints[i].distanceToSquared(collar);
      if (d < best) {
        best = d;
        baseIndex = i;
      }
    }
  }
  // 主干基部（世界坐标）：根系从这里长出，火种落点也以它为圆心找空地
  const trunkBase = trunkPoints.length
    ? trunkPoints[baseIndex].clone()
    : new THREE.Vector3(rootAxisX, 0, 0);

  if (options.roots) {
    // 沿主干折线从基部向上走 h，返回轴线点与该处半径
    const sampleTrunk = (h: number): { point: THREE.Vector3; radius: number } => {
      if (trunkPoints.length < 2) {
        return { point: new THREE.Vector3(rootAxisX, h, 0), radius: 0.2 };
      }
      let remain = Math.max(0, h);
      for (let i = baseIndex; i < trunkPoints.length - 1; i += 1) {
        const a = trunkPoints[i];
        const b = trunkPoints[i + 1];
        const len = a.distanceTo(b);
        if (remain <= len || i === trunkPoints.length - 2) {
          const t = len > 1e-6 ? clamp(remain / len, 0, 1) : 0;
          return { point: a.clone().lerp(b, t), radius: lerp(trunkRadii[i], trunkRadii[i + 1], t) };
        }
        remain -= len;
      }
      const last = trunkPoints.length - 1;
      return { point: trunkPoints[last].clone(), radius: trunkRadii[last] };
    };

    const rootSystem = growRootSystem({
      ground: options.roots.ground,
      random: createSeededRandom(options.roots.seed ?? 0x5eed),
      count: options.roots.count,
      radius: options.roots.radius,
      depth: options.roots.depth,
      collarHeight: options.roots.collarHeight ?? [0.02, 0.25],
      trunkAxisAt: (h) => sampleTrunk(h).point,
      trunkRadiusAt: (h) => sampleTrunk(h).radius,
    });
    // 根的 flow ∈ [−0.16, 0]（根颈 0，根尖 −0.16）：着色器里 flow < 0 的部分
    // 既不进入点亮态也不带波前，根只接受火种暖光（docs/16 §9.4）
    normalizeRootFlow(rootSystem.segments, rootSystem.paths, ROOT_FLOW_SPAN);
    for (const path of rootSystem.paths) {
      pushRootTube(acc, path, radialForRadius(path.radii[0], radialSegments));
    }
    for (const seg of rootSystem.segments) segments.push(seg);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(acc.flows, 1));
  geometry.setAttribute('aHeight', new THREE.Float32BufferAttribute(acc.heights, 1));
  geometry.setAttribute('aAngle', new THREE.Float32BufferAttribute(acc.angles, 1));
  geometry.setAttribute('aArc', new THREE.Float32BufferAttribute(acc.arcs, 1));
  geometry.setAttribute('aRadius', new THREE.Float32BufferAttribute(acc.radii, 1));
  geometry.setAttribute('aCore', new THREE.Float32BufferAttribute(acc.core, 1));
  geometry.setAttribute('aAxis', new THREE.Float32BufferAttribute(acc.axes, 3));
  geometry.setIndex(acc.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const bounds = geometry.boundingBox?.clone() ?? new THREE.Box3();
  const actualHeight = bounds.max.y - bounds.min.y;
  const halfWidth = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x));

  return {
    geometry,
    segments,
    bounds,
    height: actualHeight || height,
    halfWidth,
    crownBaseY,
    scale,
    trunkBase,
  };
}
