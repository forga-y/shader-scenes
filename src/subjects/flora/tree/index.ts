/**
 * 树主体库。
 *
 * 每个文件 = 一次图片采集的完整产物（轮廓 + 冠层包络），
 * 由 `scripts/extract-contour.mjs` 生成，不手写。
 *
 * 新增一种树：放一张剪影图到 references/subjects/tree/，跑一次
 * `npm run extract -- --image <png> --out src/subjects/flora/tree --name <NAME>`，
 * 然后在这里加一行 export。算法（_shared/contour、_shared/crownEnvelope）不变。
 */

export { OAK_CONTOUR, OAK_ENVELOPE } from './oak-contour';
export { PINE_CONTOUR, PINE_ENVELOPE } from './pine-contour';
export { WILLOW_CONTOUR, WILLOW_ENVELOPE } from './willow-contour';
export { BIRCH_CONTOUR, BIRCH_ENVELOPE } from './birch-contour';
