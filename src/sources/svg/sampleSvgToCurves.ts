import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';

export interface SvgCurveOptions {
  /** 归一化后的最大跨度（默认 3.2） */
  targetSpan?: number;
  /** 每条子路径重采样为 CatmullRom 曲线的控制点数量（默认 24） */
  divisions?: number;
}

/**
 * 将 SVG 线稿源码或 URL 解析为居中且 Y 轴朝上的三维 CatmullRomCurve3 曲线簇，
 * 适用于将矢量瓶身轮廓、书法线条或几何徽记转为发光光丝或粒子轨迹路径。
 */
export async function sampleSvgToCurves(
  svgSource: string,
  options: SvgCurveOptions & { isUrl?: boolean } = {},
): Promise<THREE.CatmullRomCurve3[]> {
  const loader = new SVGLoader();
  const data = options.isUrl
    ? await loader.loadAsync(svgSource)
    : loader.parse(svgSource);

  const rawPointSets: THREE.Vector2[][] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const divisions = options.divisions ?? 24;

  for (const path of data.paths) {
    for (const subPath of path.subPaths) {
      const pts = subPath.getSpacedPoints(divisions);
      if (pts.length < 2) continue;
      rawPointSets.push(pts);
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }

  if (rawPointSets.length === 0) return [];

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, 1e-4);
  const scale = (options.targetSpan ?? 3.2) / span;

  return rawPointSets.map((pts) => {
    // SVG 坐标系 Y 轴向下，转为 Three.js Y 轴向上
    const vec3s = pts.map(
      (p) => new THREE.Vector3((p.x - cx) * scale, -(p.y - cy) * scale, 0),
    );
    return new THREE.CatmullRomCurve3(vec3s);
  });
}
