import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  PLUM_STONE_RADIUS,
  PLUM_VASE_POSITION,
  PLUM_VASE_RIM_Y,
  plumVaseClearance,
} from './vessel';

/**
 * 梅花主体形态数据（物种层）。
 *
 * 梅枝以曲为美，贵在「曲、瘦、古」：
 * - 枝条由**折线段**构成（每段方向变化 15–40°，偶有急折），折角再做小圆角过渡；
 * - 半径从瓶口 0.030 逐级收到末梢 0.004，分叉处子枝约为主枝的 0.55；
 * - 6 支主枝 + 若干短枝/花刺，构成向左上横斜的一枝；
 * - 108 朵花沿枝疏密有致地分布（主枝中段与短枝末端成小簇，长枝留空段）。
 *
 * 结构约束（不是审美参数）：三支主枝都从瓶口**内**（`PLUM_NECK`）竖直穿过瓶口，
 * 到了口沿之上才向外舒展；枝身每一步都按瓶身外轮廓（`vessel.ts`）做避让，
 * 任何枝条都不许从瓶颈或瓶肩的壁上穿出来。
 *
 * 这里只产出「骨架 + 花位 + 花个体参数」；建管、材质、时间轴都在别处。
 */

export const PLUM_BLOSSOM_COUNT = 108;
export const PLUM_WATER_Y = 0;
/** 落花落定 / 星与水面涟漪所在的高度：水面略上方 */
export const PLUM_LANDING_Y = 0.022;
/** 瓶口点：瓶颈内、口沿下方（局部高度 0.99）；主枝从这里穿过瓶口 */
export const PLUM_NECK = new THREE.Vector3(
  PLUM_VASE_POSITION.x,
  PLUM_VASE_POSITION.y + 0.99,
  PLUM_VASE_POSITION.z,
);
/** 出瓶点高度：口沿之上留一个枝半径的余量，枝条从口沿上方开始转向 */
const MOUTH_EXIT_LIFT = 0.034;
/** 枝身与瓶体表面之间必须保留的最小间隙 */
const VASE_CLEARANCE = 0.045;

export interface PlumBranchSegment {
  points: THREE.Vector3[];
  radii: number[];
  arcLength: number;
  isSpur: boolean;
  /** 瓶口段（从瓶口内穿到口沿之上）的弧长；0 表示不是从瓶口升起的枝 */
  collarLength: number;
}

export interface PlumAnchor {
  index: number;
  /** 花位（世界坐标） */
  position: THREE.Vector3;
  /** 花轴方向（世界坐标，已归一化） */
  normal: THREE.Vector3;
  /** 花径倍率：0.085–0.112 世界单位 */
  size: number;
  /** 初始含苞度 0..1（半开为主） */
  openness: number;
  /** 个体偏暖 0..1 */
  warm: number;
  /** 个体相位（颤动/呼吸） */
  phase: number;
  /** 距瓶口距离（用于决定落花先后：越远越先落） */
  reach: number;
}

export interface PlumSkeleton {
  branches: PlumBranchSegment[];
  anchors: PlumAnchor[];
  neck: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);

interface GrowOptions {
  length: number;
  steps: number;
  radiusStart: number;
  radiusEnd: number;
  zigzag: number;
  upBias: number;
  sideBias: number;
  isSpur?: boolean;
  /** 从瓶口内升起：起点是口沿上方的「出瓶点」，前面接一段从 neck 竖直穿出的瓶口段 */
  throughMouth?: boolean;
  /** 避让瓶体：每一步都检查是否蹭进瓶身，若会则把方向抬起并向外推 */
  avoidVase?: boolean;
}

/** 生成一条「折线」枝条：每步随机偏转，偶有急折，再做 Chaikin 圆角化 */
function growBranch(
  start: THREE.Vector3,
  direction: THREE.Vector3,
  options: GrowOptions,
  rng: () => number,
  neck?: THREE.Vector3,
): PlumBranchSegment {
  const dir = direction.clone().normalize();
  const steps = Math.max(2, Math.round(options.steps));
  const grownPts: THREE.Vector3[] = [start.clone()];
  let p = start.clone();

  for (let i = 1; i <= steps; i += 1) {
    const kink = rng() < 0.18;
    const yawAmp = (kink ? 1.5 : 1.0) * 0.62 * options.zigzag;
    const pitchAmp = (kink ? 1.4 : 1.0) * 0.48 * options.zigzag;
    dir.applyAxisAngle(UP, randRange(rng, -yawAmp, yawAmp));
    const side = new THREE.Vector3().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    side.normalize();
    dir.applyAxisAngle(side, randRange(rng, -pitchAmp, pitchAmp));
    // 方向偏置：保持枝的大走向（上/左），避免折回瓶口
    dir.y += options.upBias;
    dir.x += options.sideBias;
    dir.z *= 0.94;
    dir.normalize();

    const t = i / steps;
    const radius = THREE.MathUtils.lerp(options.radiusStart, options.radiusEnd, Math.pow(t, 0.82));
    const step = (options.length / steps) * randRange(rng, 0.8, 1.2);
    let next = p.clone().addScaledVector(dir, step);

    if (options.avoidVase) {
      // 瓶体避让：只要下一步会蹭进瓶身（口沿以下、径向落在「外轮廓 + 管半径 + 余量」以内），
      // 就把方向抬高并沿径向往外推，重新迈这一步；仍不足则兜底提到口沿之上。
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if (plumVaseClearance(next, radius) >= VASE_CLEARANCE) break;
        const dx = next.x - PLUM_VASE_POSITION.x;
        const dz = next.z - PLUM_VASE_POSITION.z;
        const radial = Math.hypot(dx, dz);
        dir.y = Math.max(0.42, dir.y + 0.32);
        if (radial > 1e-4) {
          dir.x += (dx / radial) * 0.3;
          dir.z += (dz / radial) * 0.3;
        }
        dir.normalize();
        next = p.clone().addScaledVector(dir, step);
      }
      if (plumVaseClearance(next, radius) < VASE_CLEARANCE) {
        next.y = Math.max(next.y, PLUM_VASE_RIM_Y + radius + 0.06);
      }
    }

    p = next;
    grownPts.push(p.clone());
  }

  // 半径：从粗到细，节点处略鼓
  const grownRadii: number[] = grownPts.map((_, i) => {
    const t = i / (grownPts.length - 1);
    const base = THREE.MathUtils.lerp(options.radiusStart, options.radiusEnd, Math.pow(t, 0.82));
    const node = 1 + 0.07 * Math.sin(i * 1.9 + 0.6) * (1 - t);
    return base * node;
  });

  let pts = grownPts;
  let radii = grownRadii;
  let collarLength = 0;
  if (options.throughMouth && neck) {
    // 瓶口段：从瓶口内（neck）竖直穿过瓶口到出瓶点（grownPts[0]），再交给折线枝身
    const baseRadius = options.radiusStart * 1.06;
    const mid = neck.clone().lerp(grownPts[0], 0.55);
    collarLength = neck.distanceTo(grownPts[0]);
    pts = [neck.clone(), mid, ...grownPts];
    radii = [baseRadius, THREE.MathUtils.lerp(baseRadius, grownRadii[0], 0.55), ...grownRadii];
  }

  const seg = roundPolyline(pts, radii, options.isSpur ?? false);
  seg.collarLength = collarLength;
  return seg;
}

/** Chaikin 圆角化：保留折角性格，只把尖角磨成小圆角 */
function roundPolyline(
  pts: THREE.Vector3[],
  radii: number[],
  isSpur: boolean,
): PlumBranchSegment {
  if (pts.length < 3) {
    return { points: pts, radii, arcLength: polylineLength(pts), isSpur, collarLength: 0 };
  }
  const outPts: THREE.Vector3[] = [pts[0].clone()];
  const outRadii: number[] = [radii[0]];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const q0 = a.clone().lerp(b, 0.25);
    const q1 = a.clone().lerp(b, 0.75);
    outPts.push(q0, q1);
    outRadii.push(
      THREE.MathUtils.lerp(radii[i], radii[i + 1], 0.25),
      THREE.MathUtils.lerp(radii[i], radii[i + 1], 0.75),
    );
  }
  outPts.push(pts[pts.length - 1].clone());
  outRadii.push(radii[radii.length - 1]);
  return { points: outPts, radii: outRadii, arcLength: polylineLength(outPts), isSpur, collarLength: 0 };
}

function polylineLength(pts: THREE.Vector3[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) total += pts[i].distanceTo(pts[i - 1]);
  return total;
}

/** 在折线上按归一化弧长取点（附带切线与累计弧长） */
export function sampleBranch(
  seg: PlumBranchSegment,
  t: number,
  outPoint: THREE.Vector3,
  outTangent: THREE.Vector3,
  outRadius: { value: number },
): void {
  const target = Math.max(0, Math.min(1, t)) * seg.arcLength;
  let acc = 0;
  for (let i = 1; i < seg.points.length; i += 1) {
    const a = seg.points[i - 1];
    const b = seg.points[i];
    const len = a.distanceTo(b);
    if (acc + len >= target || i === seg.points.length - 1) {
      const u = len > 1e-6 ? Math.min(1, Math.max(0, (target - acc) / len)) : 0;
      outPoint.copy(a).lerp(b, u);
      outTangent.subVectors(b, a).normalize();
      outRadius.value = THREE.MathUtils.lerp(seg.radii[i - 1], seg.radii[i], u);
      return;
    }
    acc += len;
  }
}

/** 取折线上某一点的坐标（无切线） */
export function pointAtBranch(seg: PlumBranchSegment, t: number): THREE.Vector3 {
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  sampleBranch(seg, t, p, tan, { value: 0 });
  return p;
}

/**
 * 落花在水面的落点：花位正下方、水面略上方。
 * - 横向只带一点确定性漂移（花离枝后是垂直落下，不是斜飞到镜头前）；
 * - 若落点落在瓶 / 岸石的占地范围内，就沿径向推到石头外沿之外，保证花瓣落的是水面。
 * 与机位无关——落点是世界里的一个固定水面位置。
 */
export function plumLandingPoint(anchor: PlumAnchor, out: THREE.Vector3): void {
  const dx = Math.sin(anchor.phase * 1.9 + anchor.index * 0.7) * 0.09;
  const dz = Math.cos(anchor.phase * 2.3 + anchor.index * 0.3) * 0.07;
  let x = anchor.position.x + dx;
  let z = anchor.position.z + dz;
  const rx = x - PLUM_VASE_POSITION.x;
  const rz = z - PLUM_VASE_POSITION.z;
  const radial = Math.hypot(rx, rz);
  const clear = PLUM_STONE_RADIUS + 0.05;
  if (radial < clear) {
    const nx = radial > 1e-4 ? rx / radial : 1;
    const nz = radial > 1e-4 ? rz / radial : 0;
    // 不要把所有花都推到同一个半径上——那会读成一圈规整的白色花环。
    // 按花位给不同的额外距离与小角度抖动，让它们自然地散在石头周围。
    const spread = 0.02 + 0.42 * (0.5 + 0.5 * Math.sin(anchor.index * 2.399 + anchor.phase * 3.1));
    const a = 0.12 * Math.sin(anchor.index * 1.7 + anchor.phase * 2.2);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r = clear + spread;
    x = PLUM_VASE_POSITION.x + (nx * ca - nz * sa) * r;
    z = PLUM_VASE_POSITION.z + (nx * sa + nz * ca) * r;
  }
  out.set(x, PLUM_LANDING_Y, z);
}

/**
 * 生成整枝梅的骨架与 108 个花位。
 * 固定种子：同一份代码永远得到同一枝梅。
 */
export function buildPlumSkeleton(seed = 20260707): PlumSkeleton {
  const rng = createSeededRandom(seed);
  const neck = PLUM_NECK.clone();
  const branches: PlumBranchSegment[] = [];

  // 出瓶点：瓶口沿之上、沿主枝水平走向偏一点点；主枝先从这里竖直穿出瓶口，再向外舒展
  const mouthExit = (dir: THREE.Vector3, lean: number): THREE.Vector3 => {
    const h = new THREE.Vector3(dir.x, 0, dir.z);
    if (h.lengthSq() < 1e-6) h.set(0, 0, 1);
    h.normalize();
    return new THREE.Vector3(
      neck.x + h.x * lean,
      PLUM_VASE_RIM_Y + MOUTH_EXIT_LIFT,
      neck.z + h.z * lean,
    );
  };

  // ---- 3 支主枝（从瓶口内升起，穿过瓶口后才转向）----
  const main1Dir = new THREE.Vector3(-0.84, 0.4, 0.06);
  const main1 = growBranch(
    mouthExit(main1Dir, 0.02),
    main1Dir,
    {
      length: 2.3,
      steps: 10,
      radiusStart: 0.03,
      radiusEnd: 0.005,
      zigzag: 0.95,
      upBias: 0.045,
      sideBias: -0.03,
      throughMouth: true,
      avoidVase: true,
    },
    rng,
    neck,
  );
  branches.push(main1);

  const main2Dir = new THREE.Vector3(-0.28, 0.92, -0.1);
  const main2 = growBranch(
    mouthExit(main2Dir, 0.012),
    main2Dir,
    {
      length: 2.0,
      steps: 9,
      radiusStart: 0.027,
      radiusEnd: 0.0045,
      zigzag: 1.0,
      upBias: 0.05,
      sideBias: -0.035,
      throughMouth: true,
      avoidVase: true,
    },
    rng,
    neck,
  );
  branches.push(main2);

  const main3Dir = new THREE.Vector3(0.62, 0.7, 0.14);
  const main3 = growBranch(
    mouthExit(main3Dir, 0.014),
    main3Dir,
    {
      length: 1.42,
      steps: 7,
      radiusStart: 0.023,
      radiusEnd: 0.0045,
      zigzag: 1.0,
      upBias: 0.035,
      sideBias: 0.02,
      throughMouth: true,
      avoidVase: true,
    },
    rng,
    neck,
  );
  branches.push(main3);

  // ---- 3 支中低分叉（都从已出瓶的枝身上分出来，不从瓶颈里长）----
  const fork1Start = pointAtBranch(main1, 0.42);
  const fork1 = growBranch(
    fork1Start,
    new THREE.Vector3(-0.5, 0.55, 0.55),
    {
      length: 1.0,
      steps: 5,
      radiusStart: 0.014,
      radiusEnd: 0.004,
      zigzag: 1.05,
      upBias: 0.04,
      sideBias: -0.02,
      avoidVase: true,
    },
    rng,
  );
  branches.push(fork1);

  const fork2Start = pointAtBranch(main2, 0.48);
  const fork2 = growBranch(
    fork2Start,
    new THREE.Vector3(0.56, 0.56, -0.28),
    {
      length: 0.92,
      steps: 5,
      radiusStart: 0.013,
      radiusEnd: 0.004,
      zigzag: 1.05,
      upBias: 0.035,
      sideBias: 0.02,
      avoidVase: true,
    },
    rng,
  );
  branches.push(fork2);

  // 低位横枝：从主枝 1 出瓶后的低段分出，向左横斜
  const fork3Start = pointAtBranch(main1, 0.2);
  const fork3 = growBranch(
    fork3Start,
    new THREE.Vector3(-0.86, -0.02, 0.36),
    {
      length: 0.95,
      steps: 5,
      radiusStart: 0.012,
      radiusEnd: 0.004,
      zigzag: 0.95,
      upBias: 0.02,
      sideBias: -0.02,
      avoidVase: true,
    },
    rng,
  );
  branches.push(fork3);

  // ---- 短枝 / 花刺：主枝与分叉上的小侧枝，是花簇的家 ----
  const hostBranches = [main1, main2, main3, fork1, fork2, fork3];
  const spurCounts = [3, 3, 2, 2, 2, 1];
  for (let h = 0; h < hostBranches.length; h += 1) {
    const host = hostBranches[h];
    const count = spurCounts[h];
    for (let k = 0; k < count; k += 1) {
      const t = THREE.MathUtils.lerp(0.32, 0.9, (k + 0.4) / count) + randRange(rng, -0.04, 0.04);
      const p = pointAtBranch(host, t);
      const angle = randRange(rng, 0, Math.PI * 2);
      const dir = new THREE.Vector3(Math.cos(angle) * 0.8, 0.35 + rng() * 0.55, Math.sin(angle) * 0.7);
      const spur = growBranch(
        p,
        dir,
        {
          length: randRange(rng, 0.09, 0.17),
          steps: 2,
          radiusStart: Math.max(0.006, host.radii[0] * 0.28),
          radiusEnd: 0.0032,
          zigzag: 0.7,
          upBias: 0.05,
          sideBias: 0,
          isSpur: true,
          avoidVase: true,
        },
        rng,
      );
      branches.push(spur);
    }
  }

  // ---- 108 个花位：按枝长分配，簇状但不排成等距串珠 ----
  const anchors: PlumAnchor[] = [];
  const weights = branches.map((b) => (b.isSpur ? b.arcLength * 1.35 + 0.05 : b.arcLength));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const counts = branches.map((b, i) => {
    const raw = (PLUM_BLOSSOM_COUNT * weights[i]) / totalWeight;
    return b.isSpur ? Math.max(1, Math.round(raw)) : Math.max(2, Math.round(raw));
  });
  let assigned = counts.reduce((a, b) => a + b, 0);
  // 修正总数到 108：优先在最长的主枝上增减
  const order = branches
    .map((b, i) => ({ i, len: b.arcLength, spur: b.isSpur }))
    .sort((a, b) => b.len - a.len);
  let cursor = 0;
  while (assigned !== PLUM_BLOSSOM_COUNT) {
    const target = order[cursor % order.length];
    if (assigned > PLUM_BLOSSOM_COUNT) {
      if (counts[target.i] > (target.spur ? 1 : 2)) {
        counts[target.i] -= 1;
        assigned -= 1;
      }
    } else {
      counts[target.i] += 1;
      assigned += 1;
    }
    cursor += 1;
  }

  const tmpPoint = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRadius = { value: 0 };

  for (let bi = 0; bi < branches.length; bi += 1) {
    const seg = branches[bi];
    const n = counts[bi];
    // 花位不落在瓶口段上（瓶口内与刚出口沿的枝身太粗太挤，不长花）
    const tFloor = Math.max(0.12, (seg.collarLength + 0.06) / Math.max(1e-6, seg.arcLength));
    for (let k = 0; k < n; k += 1) {
      // 簇状分布：一簇 1–2 朵，簇与簇之间留空段
      const clusterT = (k + 0.5) / n;
      const t = Math.min(
        0.985,
        Math.max(tFloor, THREE.MathUtils.lerp(0.14, 0.97, clusterT) + randRange(rng, -0.035, 0.035)),
      );
      sampleBranch(seg, t, tmpPoint, tmpTan, tmpRadius);

      // 花位在枝轴外一点：偏外偏上，不埋进枝里也不浮在空中
      const radialAngle = randRange(rng, 0, Math.PI * 2);
      const side = new THREE.Vector3().crossVectors(tmpTan, UP);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      side.normalize();
      const up = new THREE.Vector3().crossVectors(side, tmpTan).normalize();
      const radial = side
        .clone()
        .multiplyScalar(Math.cos(radialAngle))
        .addScaledVector(up, Math.sin(radialAngle))
        .normalize();
      const offset = tmpRadius.value + randRange(rng, 0.012, 0.03);
      const position = tmpPoint.clone().addScaledVector(radial, offset);
      const normal = radial
        .clone()
        .multiplyScalar(0.78)
        .addScaledVector(UP, 0.42)
        .addScaledVector(tmpTan, seg.isSpur ? 0.3 : 0.12)
        .normalize();

      const opennessRoll = rng();
      const openness =
        opennessRoll < 0.16
          ? randRange(rng, 0.86, 0.98)
          : randRange(rng, 0.54, 0.78);

      anchors.push({
        index: anchors.length,
        position,
        normal,
        size: randRange(rng, 0.084, 0.112),
        openness,
        warm: Math.pow(rng(), 1.25),
        phase: rng() * Math.PI * 2,
        reach: position.distanceTo(neck),
      });
    }
  }

  return { branches, anchors, neck };
}
