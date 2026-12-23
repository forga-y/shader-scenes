import type { CrystalSpec, FrostPaneSeed } from '../../subjects';
import { createSeededRandom } from '../../utils/random';
import { CUE_ANCHORS } from './choreography';

/**
 * Frostborn 主体布局与霜枝规格（确定性）。
 * 本文件只回答「谁在冻面的哪里、何时、朝哪个方向凝华」；
 * 镜头、光、雾与后处理留在 `index.ts` 编排。
 *
 * v4 布局：一扇正在结霜的冷玻璃。主霜枝从画面中心偏左的划痕成核、沿玻璃向右上
 * 缓慢蔓延并实焦；四周冷边与划痕上的次级霜枝按各自时刻向内推进，中央留一块通透
 * 玻璃，透过它能看见后方冷雾。近镜暗霜枝从边缘虚化框景，远处霜枝沉入冷雾。
 */

/** 主霜枝成核中心（世界坐标）：冻面正面 z ≈ -1.15 前 0.1 */
export const HERO_CENTER: [number, number, number] = [-0.55, 0.35, -1.05];
export const PANE_FRONT_Z = -1.15;

/**
 * 冻面凝华种子：与主霜枝 / 次级霜枝的成核点一一对应，
 * 从冷边与划痕按各自出生时刻向暖区羽化推进，中央清晰区由着色器的通透窗保留。
 */
export const PANE_GROWTH_SEEDS: FrostPaneSeed[] = [
  { x: HERO_CENTER[0], y: HERO_CENTER[1], birth: 0.05, radius: 1.4 },
  { x: -5.4, y: 2.9, birth: 0.18, radius: 2.2 },
  { x: 5.2, y: 3.2, birth: 0.24, radius: 2.0 },
  { x: -5.6, y: -2.6, birth: 0.3, radius: 2.3 },
  { x: 5.5, y: -2.8, birth: 0.36, radius: 2.2 },
  { x: -3.4, y: 4.5, birth: 0.44, radius: 1.9 },
  { x: 3.8, y: 4.3, birth: 0.5, radius: 1.8 },
  { x: -1.8, y: -4.6, birth: 0.56, radius: 2.0 },
  { x: 2.2, y: -4.5, birth: 0.62, radius: 1.9 },
  { x: -4.3, y: 0.2, birth: 0.7, radius: 1.6 },
];

/**
 * 生成全部霜枝规格（固定种子、确定性）。
 * 全部枝晶贴附在冻面 / 近镜冰面，共用同一套羽状生长语法；
 * 结构一次生成完毕，播放 / 回滚 / 任意 seek 只改全局进度。
 */
export function buildCrystalSpecs(lowPower: boolean): CrystalSpec[] {
  const specs: CrystalSpec[] = [];
  const detailScale = lowPower ? 0.72 : 1;
  const nearZ = PANE_FRONT_Z + 0.1;

  // 凝核：划痕上先凝出的一小簇羽芽（不是实心六角板，也不是三根粗刺），9.6s 出现
  specs.push({
    seed: 0x5f0f7b01,
    center: HERO_CENTER,
    rotation: [0, 0, 24],
    radius: 0.055,
    thickness: 0.0035,
    flatness: 0.14,
    material: 0,
    birth: 9.6 / 180,
    growDuration: 0.045,
    arms: 2,
    spread: 1.1,
    curve: 0.14,
    detail: 0.75,
    frost: 0.2,
    haze: 0,
  });

  // 主霜枝：一条蜿蜒主轴的羽状蕨叶，从划痕向右上蔓延，实焦重心
  specs.push({
    seed: 0x5f0f7b11,
    center: HERO_CENTER,
    rotation: [0, 0, 26],
    radius: 3.7,
    thickness: 0.013,
    flatness: 0.14,
    material: 0,
    birth: CUE_ANCHORS.birth,
    growDuration: 0.3,
    arms: 1,
    curve: 0.24,
    detail: 1.35 * detailScale,
    frost: 0.3,
    haze: 0,
  });

  // 次级霜枝：从冷边与划痕成核、朝中央合围，留通透窗；晶型统一，靠尺度 / 朝向 / 焦外区分
  const secondaries: CrystalSpec[] = [
    { seed: 0x5f0f7b21, center: [-5.2, 2.7, nearZ + 0.02], rotation: [0, 0, -32], radius: 3.0, thickness: 0.013, flatness: 0.14, material: 0, birth: 0.36, growDuration: 0.11, arms: 1, curve: 0.24, detail: 1.0 * detailScale, frost: 0.35, haze: 0.03 },
    { seed: 0x5f0f7b22, center: [5.0, 3.0, nearZ + 0.04], rotation: [0, 0, -146], radius: 2.8, thickness: 0.012, flatness: 0.14, material: 1, birth: 0.42, growDuration: 0.11, arms: 1, curve: 0.26, detail: 0.95 * detailScale, frost: 0.45, haze: 0.05 },
    { seed: 0x5f0f7b23, center: [-5.4, -2.5, nearZ], rotation: [0, 0, 40], radius: 3.2, thickness: 0.014, flatness: 0.14, material: 0, birth: 0.48, growDuration: 0.12, arms: 1, curve: 0.22, detail: 1.0 * detailScale, frost: 0.35, haze: 0.04 },
    { seed: 0x5f0f7b24, center: [5.3, -2.6, nearZ + 0.02], rotation: [0, 0, 134], radius: 2.7, thickness: 0.011, flatness: 0.14, material: 2, birth: 0.53, growDuration: 0.12, arms: 1, curve: 0.28, detail: 0.9 * detailScale, frost: 0.4, haze: 0.07 },
    { seed: 0x5f0f7b25, center: [-3.1, 4.3, nearZ + 0.03], rotation: [0, 0, -70], radius: 2.5, thickness: 0.011, flatness: 0.14, material: 0, birth: 0.58, growDuration: 0.11, arms: 1, curve: 0.24, detail: 0.9 * detailScale, frost: 0.35, haze: 0.06 },
    { seed: 0x5f0f7b26, center: [3.6, 4.1, nearZ], rotation: [0, 0, -122], radius: 2.4, thickness: 0.011, flatness: 0.14, material: 1, birth: 0.62, growDuration: 0.11, arms: 1, curve: 0.26, detail: 0.85 * detailScale, frost: 0.45, haze: 0.07 },
    { seed: 0x5f0f7b27, center: [-1.7, -4.5, nearZ + 0.02], rotation: [0, 0, 64], radius: 2.6, thickness: 0.012, flatness: 0.14, material: 0, birth: 0.66, growDuration: 0.12, arms: 1, curve: 0.24, detail: 0.9 * detailScale, frost: 0.4, haze: 0.08 },
    { seed: 0x5f0f7b28, center: [2.1, -4.4, nearZ], rotation: [0, 0, 108], radius: 2.3, thickness: 0.01, flatness: 0.14, material: 2, birth: 0.7, growDuration: 0.13, arms: 1, curve: 0.28, detail: 0.8 * detailScale, frost: 0.4, haze: 0.1 },
  ];
  const secondaryKeep = lowPower ? [0, 1, 2, 3, 5, 7] : secondaries.map((_, i) => i);
  for (const i of secondaryKeep) specs.push(secondaries[i]);

  // 冷边成簇微枝：沿结霜前缘（半径约 3.2–4.8）向内长出的一圈小羽芽，
  // 把「边缘霜凇」与「大霜枝」连成连续凝华，而不是各自悬浮在玻璃上
  const edgeRng = createSeededRandom(0x5f0f7b39);
  const edgeClusterCount = lowPower ? 8 : 16;
  for (let i = 0; i < edgeClusterCount; i += 1) {
    const angle = (i / edgeClusterCount) * Math.PI * 2 + (edgeRng() - 0.5) * 0.34;
    const dist = 3.9 + edgeRng() * 1.3;
    const inward = (angle * 180 / Math.PI) + 180 + (edgeRng() - 0.5) * 46;
    const radius = 0.45 + edgeRng() * 0.5;
    specs.push({
      seed: 0x5f0f7b50 + i,
      center: [Math.cos(angle) * dist * 1.12, Math.sin(angle) * dist * 0.78 + 0.1, nearZ + (edgeRng() - 0.5) * 0.04],
      rotation: [0, 0, inward],
      radius,
      thickness: 0.009 + edgeRng() * 0.003,
      flatness: 0.14,
      material: i % 3 === 0 ? 1 : 0,
      birth: 0.34 + edgeRng() * 0.34,
      growDuration: 0.06 + edgeRng() * 0.05,
      arms: 1,
      curve: 0.18 + edgeRng() * 0.12,
      detail: 0.52 * detailScale,
      frost: 0.35 + edgeRng() * 0.2,
      haze: 0.04 + edgeRng() * 0.1,
    });
  }

  // 早生微枝：第一次高潮前在主体附近凝出几簇小羽芽，让同一玻面有先后层次
  const microSpecs: CrystalSpec[] = [
    { seed: 0x5f0f7b41, center: [1.9, 1.8, nearZ + 0.04], rotation: [0, 0, -40], radius: 0.8, thickness: 0.011, flatness: 0.14, material: 0, birth: 0.32, growDuration: 0.07, arms: 1, curve: 0.18, detail: 0.8 * detailScale, frost: 0.35, haze: 0.02 },
    { seed: 0x5f0f7b42, center: [-2.2, 1.5, nearZ], rotation: [0, 0, 30], radius: 0.95, thickness: 0.012, flatness: 0.14, material: 2, birth: 0.38, growDuration: 0.07, arms: 1, curve: 0.2, detail: 0.75 * detailScale, frost: 0.35, haze: 0.04 },
    { seed: 0x5f0f7b43, center: [0.8, -2.1, nearZ + 0.02], rotation: [0, 0, 125], radius: 0.85, thickness: 0.011, flatness: 0.14, material: 1, birth: 0.43, growDuration: 0.07, arms: 1, curve: 0.16, detail: 0.8 * detailScale, frost: 0.4, haze: 0.04 },
  ];
  for (const micro of lowPower ? microSpecs.slice(0, 2) : microSpecs) specs.push(micro);

  // 前景暗霜枝：近镜冰面上失焦的羽状霜枝，从画幅边缘伸入框景，不与中景争亮
  const foregrounds: CrystalSpec[] = [
    { seed: 0x5f0f7b31, center: [-7.4, 2.2, 3.6], rotation: [3, 0, 18], radius: 5.0, thickness: 0.022, flatness: 0.16, material: 3, birth: 0.5, growDuration: 0.16, arms: 1, curve: 0.3, detail: 0.9 * detailScale, frost: 0.8, haze: 0, soft: true },
    { seed: 0x5f0f7b32, center: [7.5, -1.4, 4.2], rotation: [-3, 0, -24], radius: 5.2, thickness: 0.022, flatness: 0.16, material: 3, birth: 0.56, growDuration: 0.15, arms: 1, curve: 0.28, detail: 0.9 * detailScale, frost: 0.85, haze: 0, soft: true },
    { seed: 0x5f0f7b33, center: [-5.0, -4.2, 2.2], rotation: [5, 0, 52], radius: 3.6, thickness: 0.018, flatness: 0.16, material: 3, birth: 0.6, growDuration: 0.14, arms: 1, curve: 0.3, detail: 0.8 * detailScale, frost: 0.75, haze: 0, soft: true },
  ];
  for (const fg of lowPower ? foregrounds.slice(0, 2) : foregrounds) specs.push(fg);

  // 远晶剪影：环状分布在冻面轮廓之外，被冷雾压成蓝灰；统一羽状语法、低细节
  const rng = createSeededRandom(0x5f0f7b0a);
  const bgCount = lowPower ? 7 : 12;
  for (let i = 0; i < bgCount; i += 1) {
    const angle = (i / bgCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const dist = 8.4 + rng() * 4.6;
    const radius = 2.2 + rng() * 1.6;
    specs.push({
      seed: 0x5f0f7c00 + i,
      center: [Math.cos(angle) * dist * 1.28, Math.sin(angle) * dist * 0.58 + 0.5, -2.4 - rng() * 5.6],
      rotation: [0, 0, rng() * 180],
      radius,
      thickness: radius * 0.011,
      flatness: 0.14,
      material: 2,
      birth: 0.47 + rng() * 0.16,
      growDuration: 0.13 + rng() * 0.07,
      arms: 1,
      curve: 0.2,
      detail: 0.65,
      frost: 0.45,
      haze: 0.45 + rng() * 0.22,
      coarse: true,
    });
  }

  return specs;
}
