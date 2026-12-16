import * as THREE from 'three';
import { createTigerEyes, type TigerEyes } from './eyes';
import { createTigerHeadSurface, type TigerHeadSurface, type TigerHeadSurfaceOptions } from './headSdf';
import { DEFAULT_TIGER_PALETTE, type TigerPalette } from './palette';

export { createTigerHeadSurface, tigerHeadSdf, TIGER_EYE_CENTER } from './headSdf';
export type { TigerHeadSurface, TigerHeadSurfaceOptions } from './headSdf';
export { DEFAULT_TIGER_PALETTE } from './palette';
export type { TigerPalette } from './palette';
export type { TigerEyes } from './eyes';

/**
 * 虎首物体实例。
 *
 * 对外只暴露"一头虎"该有的能力：表面数据、双眸、换色、释放。
 * 它不知道时间轴有几幕、光束从哪来、背景是什么颜色——那些是效果层的职责。
 *
 * 注意：**点云的渲染不在物体层**。
 * 虎首的"表面"是一份数据（位置 / 法线 / 条纹与白斑特征），
 * 由 `effects/light/beamSculpture` 决定怎么把它照出来。
 * 这是有意的分工：换一种"怎么被看见"，同一个虎首可以变成线框、实体或全息，
 * 而不需要重新生成形体。
 */
export interface TigerSubject {
  group: THREE.Group;
  /** 表面点云数据（位置 / 法线 / 特征），交给效果层去渲染 */
  surface: TigerHeadSurface;
  eyes: TigerEyes;
  /** 主体取景框（世界单位） */
  frame: TigerHeadSurface['frame'];
  applyPalette: (palette: TigerPalette) => void;
  dispose: () => void;
}

export interface TigerSubjectOptions {
  palette?: TigerPalette;
  /** 头部单位 → 世界单位的缩放 */
  scale?: number;
  /** 目标表面点数 */
  count?: number;
  /** Surface Nets 网格单元（头部单位） */
  cell?: number;
  seed?: number;
}

/**
 * 创建一头虎首半身像。
 *
 * 这是 `src/subjects/fauna/tiger` 的唯一入口，也是"物体库"这一层的范式：
 * 形态来自 `headSdf.ts`（纯程序化，无任何外部图片/线稿依赖），
 * 身份色来自 `palette.ts`，双眸来自 `eyes.ts`，
 * 本函数只做"把三者接起来 + 管好自己创建的资源"。
 */
export function createTigerSubject(options: TigerSubjectOptions = {}): TigerSubject {
  const palette = options.palette ?? DEFAULT_TIGER_PALETTE;
  const scale = options.scale ?? 2.6;

  const surface = createTigerHeadSurface({
    scale,
    count: options.count ?? 130_000,
    cell: options.cell ?? 0.04,
    seed: options.seed ?? 20261213,
  });

  const eyes = createTigerEyes({
    anchors: surface.eyeAnchors,
    palette,
    size: 0.155 * scale,
  });

  const group = new THREE.Group();
  group.name = 'TigerSubject';
  // 眼睛先不可见：扫描线扫到眼部才点亮（由场景调用 eyes.setPresence 驱动）
  eyes.setPresence(0);
  group.add(eyes.group);

  return {
    group,
    surface,
    eyes,
    frame: surface.frame,
    applyPalette: (next: TigerPalette) => {
      eyes.setColor(next.eye);
    },
    dispose: () => {
      eyes.dispose();
    },
  };
}
