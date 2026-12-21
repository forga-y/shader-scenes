/**
 * 树主体库（场主体轨道）。
 *
 * 每个物种由两张参考图采集产物组成：
 *   - `<name>-contour.ts`  —— 外轮廓 + 冠层包络（取景比例 / 冠层体积雾 mask）
 *   - `<name>-branches.ts` —— 枝干骨架（真实枝桠形态、粗细、根→梢 flow）
 *
 * 两者都由脚本自动采集，不手写：
 *   npm run extract -- --image <png> --out src/subjects/flora/tree --name <NAME>
 *   npm run extract-tree -- --image <png> --out src/subjects/flora/tree --name <NAME>
 *
 * 场景通过 `createTreeSubject(source, options)` 消费：得到独立、可复用的
 * 形态几何与采样能力，不依赖任何 effects/scenes。
 */

import type { TreeSubjectSource } from './types';
import { WILLOW_CONTOUR, WILLOW_ENVELOPE } from './willow-contour';
import { WILLOW_BRANCHES } from './willow-branches';

export { OAK_CONTOUR, OAK_ENVELOPE } from './oak-contour';
export { PINE_CONTOUR, PINE_ENVELOPE } from './pine-contour';
export { WILLOW_CONTOUR, WILLOW_ENVELOPE } from './willow-contour';
export { BIRCH_CONTOUR, BIRCH_ENVELOPE } from './birch-contour';
export { WILLOW_BRANCHES } from './willow-branches';
export { createTreeSubject } from './subject';
export {
  createProceduralTreeSubject,
  type ProceduralTreeSubjectOptions,
} from './proceduralTree';
export type {
  TreeBranch,
  TreeBranchPoint,
  TreeSubject,
  TreeSubjectOptions,
  TreeSubjectSource,
  TreeSegment,
  FoliageOptions,
  FoliageResult,
  CrownFieldOptions,
  CrownFieldResult,
} from './types';

/** 柳树 subject 源数据（记忆之树当前使用的场主体） */
export const WILLOW_TREE: TreeSubjectSource = {
  id: 'willow',
  name: '柳树',
  branches: WILLOW_BRANCHES,
  contour: WILLOW_CONTOUR,
  envelope: WILLOW_ENVELOPE,
};
