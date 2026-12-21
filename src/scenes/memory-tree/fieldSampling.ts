/**
 * 记忆之树场景私有的采样：开场根部能量种子（火种）与它的落点。
 *
 * 树本体与冠层体积雾采样已经迁到 `src/subjects/flora/tree/`（场主体自身的能力）；
 * 这里只保留属于这件作品叙事的"火种"点云——它是场景的视觉落点，不是树的一部分。
 */

import type { TreeSegment } from '../../subjects/flora/tree';

export interface SeedCloudResult {
  positions: Float32Array;
  phases: Float32Array;
  flows: Float32Array;
  count: number;
}

export interface RootSeedOptions {
  count: number;
  baseY: number;
  radius: number;
  height: number;
  random: () => number;
}

/**
 * 开场焦点：根部能量种子。
 *
 * 场主体没有实体根系，但第一幕仍然需要一个明确的视觉落点。
 * 用一小团低 flow 的暖光点代替被照亮的根，既保留"能量从这里出发"的叙事，
 * 又不会画出几根像图形噪点的根须。
 */
export function sampleRootSeed(options: RootSeedOptions): SeedCloudResult {
  const { count, baseY, radius, height, random } = options;
  const positions: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const tau = Math.PI * 2;

  for (let i = 0; i < count; i += 1) {
    // 核心密、外缘疏：pow(u, 1.7) 把绝大多数点压进很小的核里，
    // 只有少数点落在外圈形成一层极淡的暖晕。
    const v = random() * 2 - 1;
    const ring = Math.sqrt(Math.max(0, 1 - v * v));
    const angle = random() * tau;
    const r = Math.pow(random(), 1.7) * ring * radius;
    positions.push(
      Math.cos(angle) * r,
      baseY + (v * 0.5 + 0.5) * height,
      Math.sin(angle) * r * 0.7,
    );
    phases.push(random());
    flows.push(0.02 + random() * 0.08);
  }

  return {
    positions: new Float32Array(positions),
    phases: new Float32Array(phases),
    flows: new Float32Array(flows),
    count,
  };
}

/**
 * 火种落点（v6.1 的 `pickEmberSite`，v7.1 随根系一起恢复）：
 * 在朝向主相机（+z 半侧）、离主干基部 0.40–0.56 的环带里，找一处离贴地枝段最远的空地。
 *
 * 火种必须**落在地上、根与根之间**：悬在半空会被读成"贴上去的一颗球"；压在根上会被根挡住。
 * 只按主根方位角找缝不够——一条侧根斜着扫过来就会从火种上压过去，所以直接对全部贴地枝段
 * 采样求最小间隙（根系 + 剪影自带的板根腿下段）。
 */
export function pickEmberSite(
  segments: readonly TreeSegment[],
  ground: (x: number, z: number) => number,
  center: { x: number; z: number },
): { x: number; y: number; z: number } {
  const samples: { x: number; z: number; r: number }[] = [];
  for (const seg of segments) {
    // 只看贴地的部分：根系（root）与板根腿的下段
    if (Math.min(seg.a.y, seg.b.y) > ground(seg.a.x, seg.a.z) + 0.3) continue;
    const r = Math.max(seg.r0, seg.r1);
    samples.push({ x: seg.a.x, z: seg.a.z, r });
    samples.push({ x: (seg.a.x + seg.b.x) * 0.5, z: (seg.a.z + seg.b.z) * 0.5, r });
    samples.push({ x: seg.b.x, z: seg.b.z, r });
  }
  let best = { x: center.x, z: center.z + 0.46 };
  let bestScore = -Infinity;
  const targetRadius = 0.46;
  for (let deg = 18; deg <= 162; deg += 3) {
    const a = (deg * Math.PI) / 180;
    for (let radius = 0.4; radius <= 0.56; radius += 0.02) {
      const x = center.x + Math.cos(a) * radius;
      const z = center.z + Math.sin(a) * radius;
      let clearance = Infinity;
      for (const s of samples) {
        const d = Math.hypot(x - s.x, z - s.z) - s.r;
        if (d < clearance) clearance = d;
      }
      // 离根越远越好；同时偏好贴近目标半径（火种要在根颈附近、不是岛边）
      const score = clearance - 0.25 * Math.abs(radius - targetRadius);
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return { x: best.x, y: ground(best.x, best.z) + 0.04, z: best.z };
}
