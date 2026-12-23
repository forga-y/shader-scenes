import type { CrystalSpec, FrostPaneSeed } from '../../subjects';
import { createSeededRandom } from '../../utils/random';
import { CUE_ANCHORS } from './choreography';

/**
 * Frostborn 主体布局与晶体规格（确定性）。
 * 本文件只回答「谁在冻面的哪里、何时、以哪种晶型生长」；
 * 镜头、光、雾与后处理留在 `index.ts` 编排。
 */

/** 主体枝晶中心（世界坐标）：冻面正面 z ≈ -1.15 前 0.1，画面中心偏左 */
export const HERO_CENTER: [number, number, number] = [-0.55, 0.35, -1.05];
export const PANE_FRONT_Z = -1.15;

/** 冻面凝华种子：主体落点 + 冷边 / 划痕；按各自出生时刻向暖区推进 */
export const PANE_GROWTH_SEEDS: FrostPaneSeed[] = [
  { x: HERO_CENTER[0], y: HERO_CENTER[1], birth: 0.053, radius: 1.7 },
  { x: -5.5, y: 2.7, birth: 0.16, radius: 2.2 },
  { x: 5.3, y: 3.0, birth: 0.21, radius: 2.1 },
  { x: -5.7, y: -2.3, birth: 0.29, radius: 2.4 },
  { x: 5.7, y: -2.7, birth: 0.35, radius: 2.3 },
  { x: -3.2, y: 4.5, birth: 0.43, radius: 1.9 },
  { x: 3.7, y: 4.2, birth: 0.48, radius: 1.8 },
  { x: -1.7, y: -4.6, birth: 0.55, radius: 2.1 },
  { x: 2.0, y: -4.4, birth: 0.61, radius: 2.0 },
  { x: -4.1, y: 0.4, birth: 0.69, radius: 1.6 },
];

/**
 * 生成全部晶体规格（固定种子、确定性）。
 * v3：所有晶体都贴附在冻面 / 近镜冰面上，晶型分化，侧枝按母枝到达时序出生。
 * 结构一次生成完毕，播放 / 回滚 / 任意 seek 只改全局进度，不重建几何。
 */
export function buildCrystalSpecs(lowPower: boolean): CrystalSpec[] {
  const specs: CrystalSpec[] = [];
  const detailScale = lowPower ? 0.7 : 1;
  const nearZ = PANE_FRONT_Z + 0.1;

  // 晶核：9.6s 在冻面上凝出阶状六角晶芽；薄片不做悬浮宝石，而是霜层的起点
  specs.push({
    seed: 0x5f0f7b01,
    center: HERO_CENTER,
    rotation: [0, 0, 8],
    radius: 0.022,
    thickness: 0.022,
    flatness: 1,
    material: 0,
    habit: 'plate',
    birth: 9.6 / 180,
    growDuration: 0.05,
    arms: 6,
    detail: 0.25,
    frost: 0.2,
    haze: 0,
    plate: true,
  });

  // 六条针状短棱：晶核沿六个易生长方向先试探，再接蕨叶状主枝
  specs.push({
    seed: 0x5f0f7b05,
    center: HERO_CENTER,
    rotation: [0, 0, 0],
    radius: 0.075,
    thickness: 0.007,
    flatness: 0.42,
    material: 0,
    habit: 'needle',
    birth: 11.4 / 180,
    growDuration: 0.07,
    arms: 6,
    detail: 0.4,
    frost: 0.2,
    haze: 0,
    coarse: true,
  });

  // 主体：贴着冻面生长的蕨叶状枝晶，侧枝密、二次枝更多，读成窗霜而非纸雪花
  specs.push({
    seed: 0x5f0f7b11,
    center: HERO_CENTER,
    rotation: [0, 0, 0],
    radius: 2.35,
    thickness: 0.13,
    flatness: 0.42,
    material: 0,
    habit: 'fern',
    birth: CUE_ANCHORS.birth,
    growDuration: 0.3,
    arms: 6,
    detail: 1.35 * detailScale,
    frost: 0.35,
    haze: 0,
  });

  // 侧晶群：蕨叶 / 板 / 星状 / 针状 / 雾凇并存，模拟同一窗面不同温湿微区
  const secondaries: CrystalSpec[] = [
    { seed: 0x5f0f7b21, center: [2.7, 1.35, nearZ + 0.02], rotation: [0, 0, 18], radius: 1.55, thickness: 0.08, flatness: 0.45, material: 0, habit: 'fern', birth: 0.452, growDuration: 0.085, detail: 0.9 * detailScale, frost: 0.4, haze: 0.03 },
    { seed: 0x5f0f7b22, center: [-3.15, 0, nearZ + 0.06], rotation: [0, 0, -12], radius: 0.64, thickness: 0.075, flatness: 1, material: 1, habit: 'plate', birth: 0.475, growDuration: 0.075, detail: 0.25, frost: 0.55, haze: 0.04, plate: true },
    { seed: 0x5f0f7b23, center: [1.5, -1.55, nearZ], rotation: [0, 0, 32], radius: 1.15, thickness: 0.064, flatness: 0.5, material: 0, habit: 'stellar', birth: 0.505, growDuration: 0.08, detail: 0.85 * detailScale, frost: 0.35, haze: 0.08 },
    { seed: 0x5f0f7b24, center: [4.3, -1.5, nearZ + 0.01], rotation: [0, 0, -8], radius: 1.3, thickness: 0.05, flatness: 0.5, material: 2, habit: 'needle', birth: 0.535, growDuration: 0.085, detail: 0.8 * detailScale, frost: 0.5, haze: 0.1 },
    { seed: 0x5f0f7b25, center: [-2.0, -2.05, nearZ + 0.03], rotation: [0, 0, -38], radius: 1.1, thickness: 0.06, flatness: 0.5, material: 1, habit: 'fern', birth: 0.565, growDuration: 0.08, detail: 0.85 * detailScale, frost: 0.5, haze: 0.06 },
    { seed: 0x5f0f7b26, center: [2.1, -2.3, nearZ], rotation: [0, 0, 42], radius: 1.0, thickness: 0.056, flatness: 0.52, material: 0, habit: 'stellar', birth: 0.595, growDuration: 0.075, detail: 0.8 * detailScale, frost: 0.4, haze: 0.06 },
    { seed: 0x5f0f7b27, center: [-3.8, 2.0, nearZ + 0.05], rotation: [0, 0, 20], radius: 0.66, thickness: 0.056, flatness: 1, material: 2, habit: 'plate', birth: 0.6, growDuration: 0.07, detail: 0.25, frost: 0.5, haze: 0.14, plate: true },
    { seed: 0x5f0f7b28, center: [-1.4, 2.5, nearZ], rotation: [0, 0, -14], radius: 1.2, thickness: 0.048, flatness: 0.5, material: 0, habit: 'needle', birth: 0.7, growDuration: 0.145, detail: 0.8 * detailScale, frost: 0.4, haze: 0.14 },
    { seed: 0x5f0f7b29, center: [3.3, 2.3, nearZ + 0.02], rotation: [0, 0, 8], radius: 0.9, thickness: 0.044, flatness: 0.5, material: 1, habit: 'rime', birth: 0.74, growDuration: 0.14, detail: 0.75 * detailScale, frost: 0.5, haze: 0.16 },
  ];
  const secondaryKeep = lowPower ? [0, 1, 2, 4, 5, 7, 8] : secondaries.map((_, i) => i);
  for (const i of secondaryKeep) specs.push(secondaries[i]);

  // 早生微晶：第一次高潮前就出现板 / 针 / 雾凇三个小样本，避免中心只有一种雪花
  const microSpecs: CrystalSpec[] = [
    { seed: 0x5f0f7b41, center: [1.85, 1.7, nearZ + 0.05], rotation: [0, 0, 24], radius: 0.38, thickness: 0.04, flatness: 1, material: 0, habit: 'plate', birth: 0.32, growDuration: 0.07, detail: 0.25, frost: 0.4, haze: 0.02, plate: true },
    { seed: 0x5f0f7b42, center: [-2.15, 1.45, nearZ], rotation: [0, 0, -16], radius: 0.62, thickness: 0.028, flatness: 0.42, material: 2, habit: 'needle', birth: 0.38, growDuration: 0.065, detail: 0.4, frost: 0.35, haze: 0.03, coarse: true },
    { seed: 0x5f0f7b43, center: [0.65, -2.05, nearZ + 0.02], rotation: [0, 0, 8], radius: 0.5, thickness: 0.03, flatness: 0.5, material: 1, habit: 'rime', birth: 0.42, growDuration: 0.06, detail: 0.5, frost: 0.5, haze: 0.04, coarse: true },
  ];
  for (const micro of lowPower ? microSpecs.slice(0, 2) : microSpecs) specs.push(micro);

  // 前景冰枝：近镜冰面上的大枝，仍贴面生长，只保留轻微倾角；暗蓝剪影框住中景
  const foregrounds: CrystalSpec[] = [
    { seed: 0x5f0f7b31, center: [-6.4, 1.1, 3.8], rotation: [4, 0, 22], radius: 5.4, thickness: 0.3, flatness: 0.5, material: 3, habit: 'fern', birth: 0.5, growDuration: 0.16, detail: 0.95 * detailScale, frost: 0.85, haze: 0 },
    { seed: 0x5f0f7b32, center: [6.6, -0.5, 4.4], rotation: [-3, 0, -30], radius: 5.6, thickness: 0.32, flatness: 0.5, material: 3, habit: 'fern', birth: 0.56, growDuration: 0.15, detail: 0.9 * detailScale, frost: 0.9, haze: 0 },
    { seed: 0x5f0f7b33, center: [-4.2, -3.2, 2.0], rotation: [6, 0, -48], radius: 3.6, thickness: 0.21, flatness: 0.55, material: 3, habit: 'stellar', birth: 0.6, growDuration: 0.14, detail: 0.82 * detailScale, frost: 0.8, haze: 0 },
  ];
  for (const fg of lowPower ? foregrounds.slice(0, 2) : foregrounds) specs.push(fg);

  // 远晶剪影：环状分布在冻面轮廓之外，被冷雾压成蓝灰；晶型在针与星状之间交替
  const rng = createSeededRandom(0x5f0f7b0a);
  const bgCount = lowPower ? 7 : 12;
  for (let i = 0; i < bgCount; i += 1) {
    const angle = (i / bgCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dist = 8.4 + rng() * 4.6;
    const radius = 1.7 + rng() * 1.5;
    specs.push({
      seed: 0x5f0f7c00 + i,
      center: [Math.cos(angle) * dist * 1.28, Math.sin(angle) * dist * 0.58 + 0.5, -2.4 - rng() * 5.6],
      rotation: [0, 0, rng() * 180],
      radius,
      thickness: radius * 0.052,
      flatness: 0.5,
      material: 2,
      habit: i % 3 === 0 ? 'needle' : 'stellar',
      birth: 0.47 + rng() * 0.16,
      growDuration: 0.13 + rng() * 0.07,
      detail: 0.7,
      frost: 0.55,
      haze: 0.42 + rng() * 0.22,
      coarse: true,
    });
  }

  return specs;
}
