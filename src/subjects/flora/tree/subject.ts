import { buildTreeGeometry } from './treeGeometry';
import { sampleFoliage } from './foliage';
import { sampleCrownField } from './fieldSampling';
import type { TreeSubject, TreeSubjectOptions, TreeSubjectSource } from './types';

/**
 * 创建一棵可复用的树 subject（场主体轨道）。
 *
 * 输入是从参考剪影采集得到的 `TreeSubjectSource`（枝干骨架 + 轮廓包络），
 * 输出形态几何、枝段与采样能力；不含任何材质、灯光、时间轴或镜头。
 * 换一棵树只需换一份采集数据，不改算法、不调生长参数。
 */
export function createTreeSubject(
  source: TreeSubjectSource,
  options: TreeSubjectOptions = {},
): TreeSubject {
  const built = buildTreeGeometry(source, options);
  return {
    id: source.id,
    source,
    geometry: built.geometry,
    segments: built.segments,
    bounds: built.bounds,
    height: built.height,
    halfWidth: built.halfWidth,
    crownBaseY: built.crownBaseY,
    trunkBase: built.trunkBase,
    sampleFoliage(random, foliageOptions) {
      return sampleFoliage(built.segments, random, foliageOptions);
    },
    sampleCrownField(random, fieldOptions) {
      return sampleCrownField(source.contour, fieldOptions, random);
    },
    dispose() {
      built.geometry.dispose();
    },
  };
}
