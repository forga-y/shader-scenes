import type { CameraMove } from '../../types/scene';

/**
 * 记忆之树的循环分镜（30s · 8 镜头 · 导演镜头脚本 v4）。
 *
 * 第三轮是一条连续的跟拍长镜头（12s）；这一版改成**剪辑台语言**：
 * 8 个镜头、每镜 3.75s（正好对应 64 BPM 4/4 的一小节 / 96 BPM 3/4 的两小节），
 * 镜头之间硬切，镜头内部各自完成一次有起停的摄影机运动。
 *
 * 每个镜头的关键帧 `at` 是**镜头内局部进度 0..1**；数值按真实几何校核
 * （baseTarget = [0, 2.55, 0]，基准距离 10.2，水面 y = −0.38，洲顶 −0.10，树高 5.35，
 * 火种在 [0.10, −0.02, 0.45]）。v5 起树长在一座低矮的平顶岩洲上（ground.ts）：
 * S2 从"贴水仰拍整座洲"改成真正的火种微距——焦平面压在火种上（距 2.05→1.76），
 * 机位略高于洲顶（+0.51→+0.55），洲面暖光池、水线与远处树影同框：
 *
 * | # | 时间 | 镜头 | 运动 | dolly | orbit | elev | zoom | target 偏移 | 画面任务 |
 * | :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
 * | S1 | 0.0–3.75s | 静水定场 | 缓推 + 微升 | 1.30→1.18 | −17→−12° | 2.5→5° | 1.07→1.03 | [−1.55,−0.35]→[−1.15,−0.5] | 大远景：树偏右三分线，水面与倒影入画（水线 78%→81%） |
 * | S2 | 3.75–7.5s | 火种微距 | 滑轨推进 + 推拉变焦 | 0.20→0.17 | −26→−14° | 9→11° | 0.94→1.08 | [0.10,−2.46,0.45]→[0.10,−2.43,0.45] | 微距：焦平面压在火种上（距 2.05→1.76），机位略高于洲顶（+0.51→+0.55）；推近同时拉广 = 眩晕变焦，火种在洲面暖光池中心，水线在它身后 |
 * | S3 | 7.5–11.25s | 根脉上行 | 跟拍升降 + 绕行 | 0.58→0.52 | −8→+12° | −2→6° | 1.02→0.98 | [0.05,−1.7]→[0,−0.55] | 起幅把根颈与岛面收进画面（根脉余辉可见，v7.1），随后随光带沿主干抬升（机位 0.99→2.55），20° 绕行让前后枝产生视差 |
 * | S4 | 11.25–15s | 枝桠穿行 | 近景横移 + 长焦 | 0.62→0.54 | 20→34° | 8→5° | 0.92→1.00 | [0.15,0.35]→[0.1,0.55] | 贴进冠层下缘：枝条扫过镜头，长焦压缩前后枝，看见"枝干是圆的" |
 * | S5 | 15–18.75s | 冠下仰望 | 仰拍环绕 | 0.80→0.74 | 38→52° | −12→−10° | 0.95→0.98 | [0,1.55]→[0,1.75] | 从冠层下缘仰望金色叶团（机位 2.40→2.99，俯仰上抬约 12°） |
 * | S6 | 18.75–22.5s | 冠层共鸣 | 拉远 + 反向环绕 | 0.88→1.08 | 46→22° | 4→7° | 0.96→1.00 | [0,0.55]→[0,0.05] | 冠层完全点亮，镜头后撤露出整片冠幅与飘落光叶 |
 * | S7 | 22.5–26.25s | 英雄全景 | 缓降 + 微推（停留） | 1.24→1.20 | 14→6° | 9→7.6° | 1.00→1.02 | [0,−1.12]→[0,−1.10] | 海报帧：冠顶距画幅顶 3–4%，水面线 75%，倒影占下部约 22% |
 * | S8 | 26.25–30s | 俯视水镜 | 高机位俯瞰 → 升起拉远归位 | 1.10→1.30 | 2→−17° | 30→2.5° | 0.98→1.07 | [0,−2.20]→[−1.55,−0.35] | 从 5.96 高度俯瞰水面与完整倒影（水线 64%，倒影 64–83%），再拉回 S1 起幅，循环无缝 |
 *
 * 校核结论：所有机位都在水面上方（最低 S2 起幅 +0.84）；S1 起幅 = S8 落幅，
 * 循环点是一次干净的硬切（镜头 8 回到镜头 1）。zoom 语义：<1 长焦收窄、>1 广角。
 * 次级呼吸：8 个整数周期（每镜一次），叠加在关键帧之上，循环首尾速度连续。
 *
 * v7：S7 重新取景（dolly 1.32→1.28、注视点 −1.38），冠顶留白与连续倒影同时成立。
 * v7.1：S3 起幅注视点下移到 −1.7，把根颈与岛面收进画面——「根脉上行」要先看得见根。
 */
export const MEMORY_TREE_CAMERA_MOVE: CameraMove = {
  shots: [
    {
      id: 'establish',
      from: 0.0,
      to: 0.125,
      keys: [
        { at: 0, dolly: 1.3, orbit: -17, elevation: 2.5, zoom: 1.07, roll: 0, target: [-1.55, -0.35, 0] },
        { at: 1, dolly: 1.18, orbit: -12, elevation: 5.0, zoom: 1.03, roll: 0.15, target: [-1.15, -0.5, 0] },
      ],
    },
    {
      id: 'ember',
      from: 0.125,
      to: 0.25,
      keys: [
        { at: 0, dolly: 0.2, orbit: -26, elevation: 9.0, zoom: 0.94, roll: -0.5, target: [0.1, -2.46, 0.45] },
        { at: 1, dolly: 0.17, orbit: -14, elevation: 11.0, zoom: 1.08, roll: -0.2, target: [0.1, -2.43, 0.45] },
      ],
    },
    {
      id: 'ascend',
      from: 0.25,
      to: 0.375,
      keys: [
        { at: 0, dolly: 0.58, orbit: -8, elevation: -2, zoom: 1.02, roll: 0.1, target: [0.05, -1.7, 0] },
        { at: 1, dolly: 0.52, orbit: 12, elevation: 6, zoom: 0.98, roll: 0.25, target: [0, -0.55, 0] },
      ],
    },
    {
      id: 'boughs',
      from: 0.375,
      to: 0.5,
      keys: [
        { at: 0, dolly: 0.62, orbit: 20, elevation: 8, zoom: 0.92, roll: -0.15, target: [0.15, 0.35, 0] },
        { at: 1, dolly: 0.54, orbit: 34, elevation: 5, zoom: 1.0, roll: 0.1, target: [0.1, 0.55, 0] },
      ],
    },
    {
      id: 'under-crown',
      from: 0.5,
      to: 0.625,
      keys: [
        { at: 0, dolly: 0.8, orbit: 38, elevation: -12, zoom: 0.95, roll: 0.35, target: [0, 1.55, 0] },
        { at: 1, dolly: 0.74, orbit: 52, elevation: -10, zoom: 0.98, roll: 0.15, target: [0, 1.75, 0] },
      ],
    },
    {
      id: 'resonance',
      from: 0.625,
      to: 0.75,
      keys: [
        { at: 0, dolly: 0.88, orbit: 46, elevation: 4, zoom: 0.96, roll: 0.15, target: [0, 0.55, 0] },
        { at: 1, dolly: 1.08, orbit: 22, elevation: 7, zoom: 1.0, roll: 0, target: [0, 0.05, 0] },
      ],
    },
    {
      id: 'hero',
      from: 0.75,
      to: 0.875,
      keys: [
        { at: 0, dolly: 1.32, orbit: 14, elevation: 9, zoom: 1.0, roll: 0.2, target: [0, -1.38, 0] },
        { at: 0.5, dolly: 1.3, orbit: 10, elevation: 8.6, zoom: 1.0, roll: 0.1, target: [0, -1.4, 0] },
        { at: 1, dolly: 1.28, orbit: 6, elevation: 7.6, zoom: 1.02, roll: 0, target: [0, -1.38, 0] },
      ],
    },
    {
      id: 'mirror',
      from: 0.875,
      to: 1.0,
      keys: [
        { at: 0, dolly: 1.1, orbit: 2, elevation: 30, zoom: 0.98, roll: 0.3, target: [0, -2.2, 0] },
        { at: 1, dolly: 1.3, orbit: -17, elevation: 2.5, zoom: 1.07, roll: 0, target: [-1.55, -0.35, 0] },
      ],
    },
  ],
  breathe: {
    cycles: 8,
    phase: 0.5,
    dolly: 0.004,
    orbit: 0.35,
    elevation: 0.25,
    roll: 0.1,
  },
};

/**
 * 分镜校核时火种所在的位置：S2 微距的 target 偏移是按它标定的。
 * v6.1 根系重做后火种落点由 `pickEmberSite` 按真实根段重新求解，
 * 所以 S2 的注视点必须跟着火种平移，否则微距会把火种挤出画面。
 */
export const EMBER_REFERENCE = { x: 0.1, y: -0.02, z: 0.45 };

/**
 * 生成一份跟随火种的分镜：只平移 S2（`id: 'ember'`）的注视点，
 * 构图相对火种保持与校核时完全一致（机位、俯仰、焦段都不动）。
 */
export function createMemoryTreeCameraMove(
  ember: { x: number; y: number; z: number } = EMBER_REFERENCE,
): CameraMove {
  const dx = ember.x - EMBER_REFERENCE.x;
  const dy = ember.y - EMBER_REFERENCE.y;
  const dz = ember.z - EMBER_REFERENCE.z;
  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-6) return MEMORY_TREE_CAMERA_MOVE;
  return {
    ...MEMORY_TREE_CAMERA_MOVE,
    shots: MEMORY_TREE_CAMERA_MOVE.shots?.map((shot) =>
      shot.id === 'ember'
        ? {
            ...shot,
            keys: shot.keys.map((key) =>
              key.target
                ? { ...key, target: [key.target[0] + dx, key.target[1] + dy, key.target[2] + dz] }
                : key,
            ),
          }
        : shot,
    ),
  };
}
