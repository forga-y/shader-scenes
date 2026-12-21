import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';

/**
 * 焦树骨架：一段主干 + 六条主枝 + 十八条细枝，全部用连续渐细管建出。
 *
 * 树是「火之后的证人」：它不发光、不摇动，只有裂纹接住灰。
 * - 主干顶部收成尖梢（不留平顶盖），六条主枝从主干轴心出发（基部埋在主干里），
 *   出皮后各自带一点肘弯，不是对称的 Y 形盆景；
 * - 细枝从主枝中心线分出（基部埋在枝内），向上外侧弯；
 * - 裂纹采样点按 12 簇组织：每簇 36 个点聚在一条主枝或主干的一段上，
 *   所以场效果层把灰读成花时，读到的是「十二簇银花」而不是满树撒点。
 */
export interface TreeTube {
  curve: THREE.CatmullRomCurve3;
  radiusStart: number;
  radiusEnd: number;
  radialSegments: number;
  main: boolean;
}

export interface CrackSample {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  branchIndex: number;
  t: number;
}

function v(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

const BRANCH_SPECS = [
  { angle: 0.18, reach: 1.42, top: 2.2, start: 0.8, elbow: 0.16 },
  { angle: 1.18, reach: 1.56, top: 2.42, start: 0.92, elbow: -0.18 },
  { angle: 2.24, reach: 1.32, top: 2.04, start: 0.84, elbow: 0.2 },
  { angle: 3.34, reach: 1.64, top: 2.46, start: 1.0, elbow: -0.14 },
  { angle: 4.42, reach: 1.38, top: 2.12, start: 0.82, elbow: 0.18 },
  { angle: 5.5, reach: 1.52, top: 2.34, start: 0.94, elbow: -0.2 },
];

/** 主干从地面穿过树心到 y≈1.48，顶部收尖；六条主枝从主干轴心分出。 */
export function buildBurntTreeSkeleton(): TreeTube[] {
  const tubes: TreeTube[] = [
    {
      curve: new THREE.CatmullRomCurve3(
        [
          v(0, -0.04, 0),
          v(0.03, 0.28, 0.015),
          v(-0.02, 0.62, 0.0),
          v(0.012, 0.98, 0.008),
          v(-0.01, 1.24, 0.0),
          v(0.035, 1.48, 0.02),
        ],
        false,
        'catmullrom',
        0.5,
      ),
      radiusStart: 0.15,
      radiusEnd: 0.03,
      radialSegments: 18,
      main: true,
    },
  ];

  BRANCH_SPECS.forEach((spec, index) => {
    const dx = Math.cos(spec.angle);
    const dz = Math.sin(spec.angle);
    const px = -dz;
    const pz = dx;
    const { start, top, reach, elbow } = spec;
    const rise = top - start;
    const branchCurve = new THREE.CatmullRomCurve3(
      [
        v(0, start, 0),
        v(dx * reach * 0.16, start + rise * 0.2, dz * reach * 0.16),
        v(dx * reach * 0.42 + px * elbow * 0.7, start + rise * 0.42, dz * reach * 0.42 + pz * elbow * 0.7),
        v(dx * reach * 0.72 + px * elbow * 0.25, start + rise * 0.7, dz * reach * 0.72 + pz * elbow * 0.25),
        v(dx * reach, top, dz * reach),
      ],
      false,
      'catmullrom',
      0.5,
    );
    tubes.push({
      curve: branchCurve,
      radiusStart: 0.042,
      radiusEnd: 0.003,
      radialSegments: 12,
      main: true,
    });

    // 每条主枝三条细枝：从枝身中心线分出，基部埋在枝内。
    const twigStarts = [0.36, 0.58, 0.78];
    twigStarts.forEach((t, twigIndex) => {
      const root = branchCurve.getPointAt(t);
      const side = (index + twigIndex) % 2 === 0 ? 1 : -1;
      const twigAngle = spec.angle + side * (0.48 + 0.14 * twigIndex);
      const tdx = Math.cos(twigAngle);
      const tdz = Math.sin(twigAngle);
      const len = 0.2 + 0.07 * ((index + twigIndex * 2) % 3);
      const lift = 0.12 + 0.04 * twigIndex;
      tubes.push({
        curve: new THREE.CatmullRomCurve3(
          [
            root.clone(),
            root.clone().add(v(tdx * len * 0.36, lift * 0.55, tdz * len * 0.36)),
            root
              .clone()
              .add(v(tdx * len * 0.72 - tdz * side * 0.05, lift * 0.95, tdz * len * 0.72 + tdx * side * 0.05)),
            root.clone().add(v(tdx * len, lift * 1.25, tdz * len)),
          ],
          false,
          'catmullrom',
          0.5,
        ),
        radiusStart: 0.011,
        radiusEnd: 0.0012,
        radialSegments: 8,
        main: false,
      });
    });
  });

  return tubes;
}

/**
 * 渐细管：法线朝外，不依赖负缩放；近景不会出现折面棱角。
 * 额外写入 `aArc`（沿枝弧长）与 `aRadius`（局部半径），
 * 树皮着色器用 `(uv.x·2π·aRadius, aArc)` 作为炭化纹理坐标——
 * 这样各段枝干纹理密度一致，也不会在分叉处被拉伸。
 */
export function createTaperedTubeGeometry(tube: TreeTube, tubularSegments = 36): THREE.BufferGeometry {
  const { curve, radiusStart, radiusEnd, radialSegments } = tube;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const arcLengths = curve.getLengths(tubularSegments);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const arcs: number[] = [];
  const radii: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i += 1) {
    const t = i / tubularSegments;
    curve.getPointAt(t, point);
    const baseRadius = radiusStart + (radiusEnd - radiusStart) * t;
    const arc = arcLengths[i];
    for (let j = 0; j <= radialSegments; j += 1) {
      const angle = (j / radialSegments) * TAU;
      normal
        .copy(frames.normals[i])
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(frames.binormals[i], Math.sin(angle))
        .normalize();
      // 轻微径向起伏：让枝干轮廓带一点炭化后的凹凸，不像光滑圆管；
      // 幅度随 t 收敛到 0，保证梢头仍是干净的尖点。
      const gnarl =
        1 +
        (0.045 * Math.sin(angle * 3 + arc * 1.6) +
          0.03 * Math.sin(angle * 5 - arc * 2.4 + 1.7) +
          0.02 * Math.sin(arc * 6.0 + angle * 2.0)) *
          Math.min(1, t * 6) *
          Math.min(1, (1 - t) * 8);
      const radius = baseRadius * gnarl;
      positions.push(
        point.x + normal.x * radius,
        point.y + normal.y * radius,
        point.z + normal.z * radius,
      );
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(j / radialSegments, t);
      arcs.push(arc);
      radii.push(baseRadius);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i += 1) {
    const base = i * stride;
    const next = base + stride;
    for (let j = 0; j < radialSegments; j += 1) {
      //  winding (i0, i1, j0)：法线朝外
      indices.push(base + j, next + j, base + j + 1);
      indices.push(base + j + 1, next + j, next + j + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aArc', new THREE.Float32BufferAttribute(arcs, 1));
  geometry.setAttribute('aRadius', new THREE.Float32BufferAttribute(radii, 1));
  geometry.setIndex(indices);
  // 用起伏后的真实表面重算法线，冷光掠射时能读出炭化凹凸
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** 12 簇银花的落点锚：六条主枝中段 / 三条主枝梢段 / 三段主干。 */
function crackClusterAnchors(): { tube: number; t: number }[] {
  // tubes 顺序：0 = 主干，之后每条主枝占 4 个槽位（主枝 + 3 细枝）
  const mainTube = (specIndex: number): number => 1 + specIndex * 4;
  const anchors: { tube: number; t: number }[] = [];
  for (let i = 0; i < 6; i += 1) anchors.push({ tube: mainTube(i), t: 0.54 });
  // 主枝梢段：右前、左前、左后各一簇，左右两侧都有花
  anchors.push({ tube: mainTube(1), t: 0.78 }, { tube: mainTube(2), t: 0.78 }, { tube: mainTube(4), t: 0.78 });
  anchors.push({ tube: 0, t: 0.4 }, { tube: 0, t: 0.58 }, { tube: 0, t: 0.74 });
  return anchors;
}

/**
 * 裂纹采样：沿枝面取点，用于银花落点。
 * 采样是确定性的，p=0/1 不会因随机而跳变；按簇连续排列，
 * 第 c 簇的 36 个点聚在同一条枝的一段上（供场效果层把「一簇灰」读成「一簇花」）。
 */
export function buildCrackSamples(count: number, seed = 20261221): CrackSample[] {
  const tubes = buildBurntTreeSkeleton();
  const anchors = crackClusterAnchors();
  const clusters = anchors.length;
  const perCluster = Math.max(1, Math.floor(count / clusters));
  const random = createSeededRandom(seed);
  const framesCache = tubes.map((tube) => tube.curve.computeFrenetFrames(48, false));
  const result: CrackSample[] = [];
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let c = 0; c < clusters; c += 1) {
    const anchor = anchors[c];
    const tube = tubes[anchor.tube];
    const frames = framesCache[anchor.tube];
    const centerAngle = random() * TAU;
    for (let j = 0; j < perCluster; j += 1) {
      const t = Math.max(0.06, Math.min(0.95, anchor.t + randRange(random, -0.085, 0.085)));
      // 绕枝一整圈分布：无论机位在哪一侧，花簇都读得到（不会被枝干挡住）
      const angle = centerAngle + randRange(random, -1.55, 1.55);
      const radius = tube.radiusStart + (tube.radiusEnd - tube.radiusStart) * t;
      const frameIndex = Math.min(48, Math.round(t * 48));
      normal
        .copy(frames.normals[frameIndex])
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(frames.binormals[frameIndex], Math.sin(angle))
        .normalize();
      tube.curve.getPointAt(Math.min(0.999, t), point);
      result.push({
        position: point.clone().addScaledVector(normal, radius * 1.04),
        normal: normal.clone(),
        branchIndex: anchor.tube,
        t,
      });
    }
  }

  // 兜底：数量不能被 12 整除时，用已有采样补齐
  for (let i = result.length; i < count; i += 1) {
    const base = result[i % result.length];
    result.push({
      position: base.position.clone(),
      normal: base.normal.clone(),
      branchIndex: base.branchIndex,
      t: base.t,
    });
  }

  return result.slice(0, count);
}
