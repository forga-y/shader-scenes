import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlassVesselMaterial } from '../../../rendering/materials';
import { buildVesselLatheGeometry } from '../../../sources/procedural/createVesselGeometry';
import { lerp } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { PlumPaletteSpec } from '../config';

export interface BlossomAnchor {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  branchPos: THREE.Vector3;
  scale: number;
  phase: number;
  growThreshold: number;
  isWarmTint: boolean;
}

export interface PlumVaseAssembly {
  group: THREE.Group;
  blossomAnchors: BlossomAnchor[];
  applyPalette: (palette: PlumPaletteSpec) => void;
  update: (elapsed: number, progress: number, isLoop: boolean) => void;
}

export const WATER_PLANE_Y = -1.72;

/**
 * 构建东方极简玉瓷高颈花瓶 + 6 支弯曲梅枝 + 108 朵五瓣微光梅花：
 * 吸收《东方静谧》与《夜梅微雨》的白描夜韵与枝头生长逻辑，在 3D 空间中实现精确的
 * 梅花沿枝干贝塞尔曲线绽放，修复原 2D 示例花朵全部塌缩到单条曲线的瑕疵。
 */
export function buildPlumVaseAndBranches(
  initialPalette: PlumPaletteSpec,
  isSoftwareGl = false,
): PlumVaseAssembly {
  const rng = createSeededRandom(202607);
  const group = new THREE.Group();
  group.name = 'PlumVaseAndBranches';

  // 花瓶重心适度偏右，梅枝向左上方潇洒斜出，构成经典东方留白构图
  const vaseX = 0.95;
  const vaseBaseY = WATER_PLANE_Y;
  const vaseTopY = WATER_PLANE_Y + 1.56;

  // 1. 共享车削几何 + 东方玉瓷白描菲涅尔材质
  const vaseProfile: ReadonlyArray<readonly [number, number]> = [
    [0.0, 0.0],
    [0.26, 0.0],
    [0.32, 0.08],
    [0.46, 0.42],
    [0.42, 0.78],
    [0.18, 1.18],
    [0.15, 1.44],
    [0.22, 1.55],
    [0.19, 1.56],
    [0.13, 1.42],
  ];
  const vaseGeo = buildVesselLatheGeometry(vaseProfile, 48);
  const vaseMaterial = createGlassVesselMaterial({
    tintColor: initialPalette.vaseColor,
    rimColor: initialPalette.vaseRimColor,
    isSoftwareGl,
    mode: 'porcelain-ink',
  });
  const vaseMat = vaseMaterial.material;

  const vaseMesh = new THREE.Mesh(vaseGeo, vaseMat);
  vaseMesh.position.set(vaseX, vaseBaseY, 0);
  group.add(vaseMesh);

  // 瓶口微弱白描光环，增强暗夜可读性
  const lipMat = new THREE.MeshBasicMaterial({
    color: initialPalette.vaseRimColor,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lipRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.008, 8, 48), lipMat);
  lipRing.rotation.x = Math.PI / 2;
  lipRing.position.set(vaseX, vaseTopY, 0);
  group.add(lipRing);

  // 2. 构建多级弯曲苍劲梅枝（主枝 + 侧枝合批减少 Draw Call）
  const neckOrigin = new THREE.Vector3(vaseX, vaseTopY - 0.14, 0);
  const branchSpecs = [
    // 主枝向左上方舒展横斜
    {
      pts: [
        neckOrigin,
        new THREE.Vector3(0.45, 0.45, 0.08),
        new THREE.Vector3(-0.35, 1.15, 0.24),
        new THREE.Vector3(-1.35, 1.65, 0.15),
        new THREE.Vector3(-2.35, 1.85, -0.15),
      ],
      radius: 0.026,
    },
    // 主枝向顶空挺拔延伸
    {
      pts: [
        neckOrigin,
        new THREE.Vector3(0.75, 0.65, -0.05),
        new THREE.Vector3(0.25, 1.55, -0.18),
        new THREE.Vector3(-0.38, 2.35, 0.05),
        new THREE.Vector3(-0.92, 2.82, 0.22),
      ],
      radius: 0.024,
    },
    // 右侧疏影回勾枝
    {
      pts: [
        neckOrigin,
        new THREE.Vector3(1.18, 0.52, 0.06),
        new THREE.Vector3(1.75, 1.25, 0.18),
        new THREE.Vector3(2.28, 1.72, -0.08),
      ],
      radius: 0.021,
    },
    // 中段分叉横枝
    {
      pts: [
        new THREE.Vector3(-0.35, 1.15, 0.24),
        new THREE.Vector3(-0.95, 1.48, 0.48),
        new THREE.Vector3(-1.68, 1.28, 0.62),
      ],
      radius: 0.014,
    },
    // 上段分叉挑枝
    {
      pts: [
        new THREE.Vector3(0.25, 1.55, -0.18),
        new THREE.Vector3(0.72, 2.1, -0.32),
        new THREE.Vector3(1.22, 2.48, -0.12),
      ],
      radius: 0.015,
    },
    // 低垂细枝（贴近瓶身营造层次）
    {
      pts: [
        new THREE.Vector3(0.55, 0.36, 0.06),
        new THREE.Vector3(-0.08, 0.55, 0.35),
        new THREE.Vector3(-0.75, 0.45, 0.46),
      ],
      radius: 0.013,
    },
  ];

  const branchCurves: THREE.CatmullRomCurve3[] = [];
  const branchGeos: THREE.BufferGeometry[] = [];
  const baseCol = new THREE.Color(initialPalette.branchColor);

  for (const spec of branchSpecs) {
    const curve = new THREE.CatmullRomCurve3(spec.pts);
    branchCurves.push(curve);
    const tube = new THREE.TubeGeometry(curve, 36, spec.radius, 7, false);
    const posAttr = tube.getAttribute('position');
    const uvs = tube.getAttribute('uv');
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      // 越接近枝梢，线稿银辉越纤细通透
      const t = uvs.getX(i);
      const lum = lerp(0.55, 1.0, t);
      colors[i * 3] = baseCol.r * lum;
      colors[i * 3 + 1] = baseCol.g * lum;
      colors[i * 3 + 2] = baseCol.b * lum;
    }
    tube.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    branchGeos.push(tube);
  }

  const mergedBranches = mergeGeometries(branchGeos, false);
  branchGeos.forEach((g) => g.dispose());
  const branchMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
  });
  if (mergedBranches) {
    group.add(new THREE.Mesh(mergedBranches, branchMat));
  }

  // 3. 程序化五瓣梅花单体几何（5 片圆瓣环绕合成单一 BufferGeometry，供 InstancedMesh 批量渲染）
  const floretGeo = createPlumFloretGeometry();
  const floretMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const stamenGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const stamenMat = new THREE.MeshBasicMaterial({
    color: initialPalette.stamenColor,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // 沿所有梅枝曲线精准生成 108 朵梅花锚点
  const blossomCount = 108;
  const blossomAnchors: BlossomAnchor[] = [];
  const florets = new THREE.InstancedMesh(floretGeo, floretMat, blossomCount);
  const stamens = new THREE.InstancedMesh(stamenGeo, stamenMat, blossomCount);
  florets.frustumCulled = false;
  stamens.frustumCulled = false;

  const colA = new THREE.Color(initialPalette.blossomColorA);
  const colB = new THREE.Color(initialPalette.blossomColorB);

  for (let i = 0; i < blossomCount; i++) {
    const curve = branchCurves[i % branchCurves.length];
    const t = randRange(rng, 0.22, 0.98);
    const branchPos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);

    // 围绕树枝切线做微小偏置，避免花朵全部死贴在管壁内部
    const radialAngle = randRange(rng, 0, Math.PI * 2);
    const offsetRadius = randRange(rng, 0.025, 0.085);
    const offset = new THREE.Vector3(
      Math.cos(radialAngle) * offsetRadius,
      Math.sin(radialAngle) * offsetRadius * 0.8 + 0.015,
      Math.sin(radialAngle + 1.1) * offsetRadius,
    );
    const position = branchPos.clone().add(offset);
    const normal = offset.clone().add(tangent.clone().multiplyScalar(0.3)).normalize();

    const isWarmTint = rng() > 0.45;
    florets.setColorAt(i, isWarmTint ? colB : colA);

    blossomAnchors.push({
      position,
      normal,
      branchPos,
      scale: randRange(rng, 0.65, 1.35),
      phase: randRange(rng, 0, Math.PI * 2),
      growThreshold: lerp(0.02, 0.22, t * 0.75 + rng() * 0.25),
      isWarmTint,
    });
  }
  if (florets.instanceColor) florets.instanceColor.needsUpdate = true;

  group.add(florets, stamens);

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 0, 1);
  const quat = new THREE.Quaternion();

  const update = (elapsed: number, progress: number, isLoop: boolean) => {
    const sway = Math.sin((elapsed / 12) * Math.PI * 2) * 0.022;
    group.rotation.y = sway;

    // 第一幕逐次绽放，循环末尾优雅微敛
    const endFade = isLoop && progress > 0.9 ? lerp(1.0, 0.35, (progress - 0.9) / 0.1) : 1.0;

    for (let i = 0; i < blossomAnchors.length; i++) {
      const b = blossomAnchors[i];
      const localGrow = Math.min(1, Math.max(0.08, (progress - b.growThreshold * 0.6) / 0.16));
      const pulse = 1.0 + Math.sin(elapsed * 2.1 + b.phase) * 0.09;
      const finalScale = b.scale * localGrow * endFade * pulse;

      quat.setFromUnitVectors(upVec, b.normal);
      dummy.position.copy(b.position);
      dummy.quaternion.copy(quat);
      dummy.rotateZ(b.phase + Math.sin(elapsed * 0.7 + b.phase) * 0.06);
      dummy.scale.setScalar(finalScale);
      dummy.updateMatrix();
      florets.setMatrixAt(i, dummy.matrix);

      dummy.scale.setScalar(finalScale * 0.9);
      dummy.updateMatrix();
      stamens.setMatrixAt(i, dummy.matrix);
    }

    florets.instanceMatrix.needsUpdate = true;
    stamens.instanceMatrix.needsUpdate = true;
  };

  const applyPalette = (palette: PlumPaletteSpec) => {
    vaseMaterial.setColors(palette.vaseColor, palette.vaseRimColor);
    lipMat.color.setHex(palette.vaseRimColor);
    stamenMat.color.setHex(palette.stamenColor);

    const cA = new THREE.Color(palette.blossomColorA);
    const cB = new THREE.Color(palette.blossomColorB);
    for (let i = 0; i < blossomAnchors.length; i++) {
      florets.setColorAt(i, blossomAnchors[i].isWarmTint ? cB : cA);
    }
    if (florets.instanceColor) florets.instanceColor.needsUpdate = true;
  };

  update(0, 0.5, true);

  return { group, blossomAnchors, applyPalette, update };
}

/**
 * 构建 5 瓣圆润梅花微雕几何（合并 5 片扇形小圆瓣为单一 BufferGeometry）
 */
function createPlumFloretGeometry(): THREE.BufferGeometry {
  const petals: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 5; p++) {
    const angle = (p / 5) * Math.PI * 2;
    const petal = new THREE.CircleGeometry(0.055, 10);
    petal.scale(0.85, 1.12, 1);
    petal.translate(0, 0.052, 0.008);
    petal.rotateX(-0.22);
    petal.rotateZ(angle);
    petals.push(petal);
  }
  const merged = mergeGeometries(petals, false)!;
  petals.forEach((g) => g.dispose());
  return merged;
}
