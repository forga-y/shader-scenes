import * as THREE from 'three';

/**
 * 梅瓶与岸石：位置、器形剖面、以及「枝条不许穿进瓶体」的几何事实。
 *
 * 骨架（`morphology.ts`）、几何（`hardware.ts`）与装配（`arrangement.ts`）
 * 共用这一份数据：瓶口内径决定枝条从瓶口穿出的通道，外轮廓决定枝条的避让边界。
 */

export const PLUM_VASE_POSITION = new THREE.Vector3(0.62, 0.11, 0.05);
export const PLUM_STONE_POSITION = new THREE.Vector3(0.62, 0.03, 0.05);
/** 岸石在水面的占地半径（含轮廓起伏）：落花落点必须让开这个范围，否则会落在石头上 */
export const PLUM_STONE_RADIUS = 0.56;

/** 梅瓶器形：小口、短颈、丰肩、瘦胫、微撇足（高约 1.056，腹径约 0.47）；[半径, 局部高度] */
export const PLUM_VASE_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.11, 0.0],
  [0.119, 0.012],
  [0.126, 0.048],
  [0.15, 0.14],
  [0.19, 0.32],
  [0.222, 0.5],
  [0.234, 0.6],
  [0.224, 0.7],
  [0.18, 0.8],
  [0.116, 0.885],
  [0.08, 0.94],
  [0.072, 0.98],
  [0.078, 1.015],
  [0.09, 1.04],
  [0.086, 1.056],
  [0.07, 1.046],
  [0.064, 1.0],
];

export const PLUM_VASE_HEIGHT = 1.056;
/** 瓶口沿顶端的世界高度 */
export const PLUM_VASE_RIM_Y = PLUM_VASE_POSITION.y + PLUM_VASE_HEIGHT;
/** 瓶颈内壁最窄半径（局部高度 1.0 处）：枝条穿过瓶口时外缘必须留在这个半径以内 */
export const PLUM_VASE_MOUTH_RADIUS = 0.064;

/** 外轮廓（瓶底 → 口沿；去掉口沿内翻的唇线），用于判断枝条是否蹭进瓶体 */
const OUTER_PROFILE: ReadonlyArray<readonly [number, number]> = (() => {
  const out: [number, number][] = [];
  for (const [r, y] of PLUM_VASE_PROFILE) {
    if (out.length > 0 && y < out[out.length - 1][1] - 1e-9) break;
    out.push([r, y]);
  }
  return out;
})();

/** 局部高度 localY 处瓶身外轮廓半径（分段线性插值；瓶底以下 / 口沿以上返回 0） */
export function plumVaseOuterRadiusAt(localY: number): number {
  if (localY <= 0 || localY >= PLUM_VASE_HEIGHT) return 0;
  for (let i = 0; i < OUTER_PROFILE.length - 1; i += 1) {
    const [r0, y0] = OUTER_PROFILE[i];
    const [r1, y1] = OUTER_PROFILE[i + 1];
    if (localY <= y1) {
      const span = Math.max(1e-6, y1 - y0);
      return r0 + (r1 - r0) * ((localY - y0) / span);
    }
  }
  return OUTER_PROFILE[OUTER_PROFILE.length - 1][0];
}

/**
 * 世界坐标点到瓶体表面的余量：> 0 在瓶外，< 0 已进入瓶身（含管半径 tubeRadius）。
 * 口沿以上与瓶底以下视为无遮挡（返回 1）。
 */
export function plumVaseClearance(point: THREE.Vector3, tubeRadius = 0): number {
  const localY = point.y - PLUM_VASE_POSITION.y;
  if (localY <= 0 || localY >= PLUM_VASE_HEIGHT) return 1;
  const radial = Math.hypot(point.x - PLUM_VASE_POSITION.x, point.z - PLUM_VASE_POSITION.z);
  return radial - plumVaseOuterRadiusAt(localY) - tubeRadius;
}
