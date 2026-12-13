import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBeam } from '../../rendering/beams/createBeam';
import { createStarField } from '../../rendering/particles/createStarField';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { TAU, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { createSeededRandom } from '../../utils/random';
import { TREE_CAMERA_PRESETS, TREE_PALETTES, type TreePaletteSpec } from './config';

const TREE_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'root-wake', label: '根脉唤醒', start: 0.0, end: 0.26 },
    { id: 'ascend', label: '枝桠流光', start: 0.26, end: 0.68 },
    { id: 'canopy', label: '冠层共鸣', start: 0.68, end: 0.88 },
    { id: 'settle', label: '沉降回环', start: 0.88, end: 1.0 },
  ],
};

interface FlowRoute {
  curve: THREE.CatmullRomCurve3;
  phase: number;
  speed: number;
  color: THREE.Color;
}

interface FlowAssignment {
  route: FlowRoute;
  phase: number;
  speed: number;
  index: number;
}

const _flowPoint = new THREE.Vector3();

function addBranch(
  geometryList: THREE.BufferGeometry[],
  start: THREE.Vector3,
  angle: number,
  length: number,
  radius: number,
  depth: number,
  random: () => number,
  routes: FlowRoute[],
  tips: THREE.Vector3[],
  palette: TreePaletteSpec,
): void {
  const points: THREE.Vector3[] = [];
  const sway = (random() - 0.5) * 0.16;

  for (let i = 0; i <= 7; i += 1) {
    const t = i / 7;
    const bend = Math.sin(t * Math.PI) * sway;
    points.push(
      new THREE.Vector3(
        start.x + Math.sin(angle) * length * t + bend,
        start.y + Math.cos(angle) * length * t - t * t * length * 0.055,
        start.z + Math.sin(t * Math.PI * 1.2 + angle) * 0.16 * t,
      ),
    );
  }

  const curve = new THREE.CatmullRomCurve3(points);
  const hue = THREE.MathUtils.clamp((start.y + 3.6) / 7.2, 0, 1);
  const branchColor = new THREE.Color(palette.trunkColor).lerp(
    new THREE.Color(palette.leafColorA),
    hue * 0.84,
  );

  const geometry = new THREE.TubeGeometry(curve, 14, radius, 5, false);
  const vCount = geometry.getAttribute('position').count;
  const branchColors = new Float32Array(vCount * 3);
  const opacityFactor = 0.72 - depth * 0.075;

  for (let v = 0; v < vCount; v += 1) {
    branchColors[v * 3] = branchColor.r * opacityFactor;
    branchColors[v * 3 + 1] = branchColor.g * opacityFactor;
    branchColors[v * 3 + 2] = branchColor.b * opacityFactor;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(branchColors, 3));
  geometryList.push(geometry);
  routes.push({
    curve,
    phase: random() * Math.PI * 2,
    speed: 0.07 + random() * 0.08,
    color: branchColor.clone(),
  });

  const end = points[points.length - 1];
  if (depth <= 0 || length < 0.36) {
    tips.push(end.clone());
    return;
  }

  const childStart = points[5];
  const spread = 0.36 + random() * 0.22;
  const contraction = 0.69 + random() * 0.09;
  addBranch(
    geometryList,
    childStart,
    angle - spread,
    length * contraction,
    radius * 0.66,
    depth - 1,
    random,
    routes,
    tips,
    palette,
  );
  addBranch(
    geometryList,
    childStart,
    angle + spread,
    length * contraction,
    radius * 0.66,
    depth - 1,
    random,
    routes,
    tips,
    palette,
  );
}

/**
 * 记忆之树（Roots of Memory）：
 * 确定性递归分形树，由合批顶点色枝干、浅层根系、稀疏光点树冠、
 * 实例化末梢星点以及 86 个沿脉络路径巡航的能量光包构成。
 */
export class MemoryTreeEffect implements EffectModule {
  public readonly id = 'memory-tree';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private trunkMat: THREE.MeshBasicMaterial | null = null;
  private branchMat: THREE.MeshBasicMaterial | null = null;
  private leaves: THREE.Points | null = null;
  private leafMaterial: THREE.PointsMaterial | null = null;
  private heartLight: THREE.PointLight | null = null;
  private flowGeometry: THREE.BufferGeometry | null = null;
  private flowPositions: Float32Array | null = null;
  private flowColors: Float32Array | null = null;
  private flowAssignments: FlowAssignment[] = [];

  private activePalette: TreePaletteSpec = TREE_PALETTES[0];
  private motionAmplitude = 0.72;
  private lightEnergy = 0.85;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.25 : 1.0;

    const root = new THREE.Group();
    root.name = 'roots-of-memory-procedural-tree';
    this.root = root;

    root.add(createStarField(1350, 21, 103));
    const random = createSeededRandom(405);
    const routes: FlowRoute[] = [];
    const tips: THREE.Vector3[] = [];
    const branchGeometries: THREE.BufferGeometry[] = [];

    // 弯曲发光主干脊柱
    const trunkPoints = [
      new THREE.Vector3(0, -4.2, 0),
      new THREE.Vector3(-0.12, -2.9, 0.04),
      new THREE.Vector3(0.18, -1.4, 0),
      new THREE.Vector3(0.02, 0.1, 0.08),
      new THREE.Vector3(-0.08, 1.6, 0.03),
      new THREE.Vector3(0.12, 3.1, 0),
      new THREE.Vector3(0.0, 4.25, -0.02),
    ];
    const trunkCurve = new THREE.CatmullRomCurve3(trunkPoints);
    this.trunkMat = new THREE.MeshBasicMaterial({
      color: this.activePalette.trunkColor,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    root.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 90, 0.085, 9, false), this.trunkMat));
    routes.push({
      curve: trunkCurve,
      phase: 0.1,
      speed: 0.11,
      color: new THREE.Color(this.activePalette.trunkColor),
    });

    // 浅表根系网络
    for (let i = 0; i < 9; i += 1) {
      const angle = (i / 9) * Math.PI * 2 + (random() - 0.5) * 0.24;
      const endX = Math.cos(angle) * (2.9 + random() * 1.1);
      const endZ = Math.sin(angle) * 0.55;
      const points = [
        new THREE.Vector3(0, -3.65, 0.06),
        new THREE.Vector3(Math.cos(angle) * 0.65, -4.0, 0.08),
        new THREE.Vector3(endX * 0.65, -4.38 + random() * 0.18, endZ * 0.7),
        new THREE.Vector3(endX, -4.46 + random() * 0.2, endZ),
      ];
      const curve = new THREE.CatmullRomCurve3(points);
      root.add(
        createBeam(points, {
          color: this.activePalette.rootColor,
          radius: 0.012 + random() * 0.012,
          opacity: 0.58,
          segments: 48,
          radialSegments: 4,
        }),
      );
      routes.push({
        curve,
        phase: random() * Math.PI * 2,
        speed: 0.13,
        color: new THREE.Color(this.activePalette.rootColor),
      });

      const rootFork = points[2];
      const fork = [
        rootFork,
        rootFork.clone().add(new THREE.Vector3(Math.cos(angle + 0.32) * 0.56, -0.12, 0.04)),
        rootFork.clone().add(new THREE.Vector3(Math.cos(angle + 0.44) * 0.9, -0.18, 0.02)),
      ];
      root.add(
        createBeam(fork, {
          color: 0x8d9d8f,
          radius: 0.006,
          opacity: 0.33,
          segments: 24,
          radialSegments: 3,
        }),
      );
    }

    // 6 层一级分枝与递归分叉
    const branchLevels = [-0.55, 0.15, 0.95, 1.72, 2.45, 3.05];
    branchLevels.forEach((height, index) => {
      const pairAngle = 0.48 + index * 0.035;
      const length = 2.35 - index * 0.12;
      const start = new THREE.Vector3(height < 0 ? -0.02 : 0.04, height, 0.02);
      addBranch(
        branchGeometries,
        start,
        -pairAngle,
        length,
        0.044 - index * 0.002,
        3,
        random,
        routes,
        tips,
        this.activePalette,
      );
      addBranch(
        branchGeometries,
        start,
        pairAngle,
        length * (0.88 + random() * 0.12),
        0.042 - index * 0.002,
        3,
        random,
        routes,
        tips,
        this.activePalette,
      );
    });
    addBranch(
      branchGeometries,
      new THREE.Vector3(0.02, 2.9, 0),
      -0.06,
      1.6,
      0.038,
      3,
      random,
      routes,
      tips,
      this.activePalette,
    );

    if (branchGeometries.length > 0) {
      const mergedBranches = mergeGeometries(branchGeometries, false);
      branchGeometries.forEach((g) => g.dispose());
      if (mergedBranches) {
        this.branchMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          vertexColors: true,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        root.add(new THREE.Mesh(mergedBranches, this.branchMat));
      }
    }

    // 疏朗通透的光点树冠（保留枝干脉络可读性）
    const leafCount = 2150;
    const leafPositions = new Float32Array(leafCount * 3);
    const leafColors = new Float32Array(leafCount * 3);
    const leafColorA = new THREE.Color(this.activePalette.leafColorA);
    const leafColorB = new THREE.Color(this.activePalette.leafColorB);
    const tempLeafColor = new THREE.Color();

    for (let i = 0; i < leafCount; i += 1) {
      const angle = random() * Math.PI * 2;
      const radial = Math.sqrt(random());
      leafPositions[i * 3] = Math.cos(angle) * radial * 3.65;
      leafPositions[i * 3 + 1] = 1.0 + Math.sin(angle) * radial * 2.85 + (random() - 0.5) * 0.6;
      leafPositions[i * 3 + 2] = (random() - 0.5) * 1.35;

      tempLeafColor.copy(leafColorA).lerp(leafColorB, random() * 0.7);
      leafColors[i * 3] = tempLeafColor.r;
      leafColors[i * 3 + 1] = tempLeafColor.g;
      leafColors[i * 3 + 2] = tempLeafColor.b;
    }

    const leafGeometry = new THREE.BufferGeometry();
    leafGeometry.setAttribute('position', new THREE.BufferAttribute(leafPositions, 3));
    leafGeometry.setAttribute('color', new THREE.BufferAttribute(leafColors, 3));
    leafGeometry.computeBoundingSphere();

    this.leafMaterial = new THREE.PointsMaterial({
      size: 0.04,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.leaves = new THREE.Points(leafGeometry, this.leafMaterial);
    root.add(this.leaves);

    // 实例化树梢光点，控制 DrawCall 数量
    const tipInstances = tips.filter((_tip, index) => index % 2 === 0);
    const tipGlow = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      tipInstances.length,
    );
    const tipTransform = new THREE.Object3D();
    tipInstances.forEach((tip, index) => {
      tipTransform.position.copy(tip);
      tipTransform.scale.setScalar(0.018 + random() * 0.023);
      tipTransform.updateMatrix();
      tipGlow.setMatrixAt(index, tipTransform.matrix);
      tipGlow.setColorAt(index, new THREE.Color(index % 3 === 0 ? 0x9ff3de : 0xe5c58b));
    });
    tipGlow.instanceMatrix.needsUpdate = true;
    if (tipGlow.instanceColor) tipGlow.instanceColor.needsUpdate = true;
    tipGlow.computeBoundingSphere();
    root.add(tipGlow);

    // 沿预设枝干与根系曲线巡航的能量光包
    const flowCount = 86;
    this.flowPositions = new Float32Array(flowCount * 3);
    this.flowColors = new Float32Array(flowCount * 3);
    this.flowAssignments = Array.from({ length: flowCount }, (_, index) => ({
      route: routes[Math.floor(random() * routes.length)],
      phase: random(),
      speed: 0.035 + random() * 0.075,
      index,
    }));

    this.flowGeometry = new THREE.BufferGeometry();
    this.flowGeometry.setAttribute('position', new THREE.BufferAttribute(this.flowPositions, 3));
    this.flowGeometry.setAttribute('color', new THREE.BufferAttribute(this.flowColors, 3));
    const flowMaterial = new THREE.PointsMaterial({
      size: 0.075,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const flowPoints = new THREE.Points(this.flowGeometry, flowMaterial);
    flowPoints.frustumCulled = false;
    root.add(flowPoints);

    // 根部地面微弱光晕托底
    const groundGlow = new THREE.Mesh(
      new THREE.CircleGeometry(4.7, 80),
      new THREE.MeshBasicMaterial({
        color: 0x123e43,
        transparent: true,
        opacity: 0.19,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    groundGlow.rotation.x = -Math.PI / 2;
    groundGlow.position.set(0, -4.62, 0);
    root.add(groundGlow);

    this.heartLight = new THREE.PointLight(this.activePalette.heartLightColor, 3.2, 9, 2);
    this.heartLight.position.set(0, 0.5, 1.1);
    root.add(this.heartLight);

    context.scene.add(root);
    context.disposables.trackObject(root);

    context.setBloom({
      enabled: true,
      strength: 0.82,
      radius: 0.62,
      threshold: 0.45,
    });
    context.setExposure(1.05);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return TREE_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (
      !this.root ||
      !this.leaves ||
      !this.flowGeometry ||
      !this.flowPositions ||
      !this.flowColors
    ) {
      return;
    }

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const cycleAngle = progress * TAU;
    const m = this.motionAmplitude * this.motionFactor;

    const wakeFactor = progress < 0.26 ? lerp(0.45, 1.0, easeOutCubic(progress / 0.26)) : 1.0;
    const resonance = phaseBell(progress, 0.68, 0.88);
    const energy = this.lightEnergy * wakeFactor * (1 + resonance * 0.45);

    this.root.rotation.y = Math.sin(cycleAngle) * 0.04 * m;
    this.root.rotation.z = Math.cos(cycleAngle) * 0.016 * m;
    this.leaves.rotation.y = Math.sin(cycleAngle * 2) * 0.038 * m;
    this.leaves.rotation.z = Math.cos(cycleAngle * 2) * 0.014 * m;

    if (this.leafMaterial) {
      this.leafMaterial.opacity = 0.36 + energy * 0.26 + Math.sin(cycleAngle * 3) * 0.04;
    }
    if (this.heartLight) {
      this.heartLight.intensity = 2.2 + (0.8 + Math.sin(cycleAngle * 3) * 0.4 + resonance * 1.4) * energy;
    }

    const flowTravel = elapsed * Math.max(0.15, m) + resonance * 0.25;
    for (const assignment of this.flowAssignments) {
      const { route, phase, speed, index } = assignment;
      const t = (phase + flowTravel * speed) % 1;
      route.curve.getPointAt(t, _flowPoint);
      this.flowPositions[index * 3] = _flowPoint.x;
      this.flowPositions[index * 3 + 1] = _flowPoint.y;
      this.flowPositions[index * 3 + 2] = _flowPoint.z + 0.025;
      this.flowColors[index * 3] = route.color.r * energy;
      this.flowColors[index * 3 + 1] = route.color.g * energy;
      this.flowColors[index * 3 + 2] = route.color.b * energy;
    }

    (this.flowGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.flowGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'motionAmplitude':
        this.motionAmplitude = value;
        break;
      case 'lightEnergy':
        this.lightEnergy = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = TREE_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;
    this.trunkMat?.color.setHex(found.trunkColor);
    this.heartLight?.color.setHex(found.heartLightColor);
    this.leafMaterial?.color.setHex(found.leafColorA);
  }

  public getCameraPresets() {
    return TREE_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.trunkMat = null;
    this.branchMat = null;
    this.leaves = null;
    this.leafMaterial = null;
    this.heartLight = null;
    this.flowGeometry = null;
    this.flowPositions = null;
    this.flowColors = null;
    this.flowAssignments = [];
    this.context = null;
  }
}

export function createMemoryTreeEffect(): EffectModule {
  return new MemoryTreeEffect();
}
