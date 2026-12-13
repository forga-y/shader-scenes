import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { WingsPaletteSpec } from '../config';

export interface MechanicalButterflyAssembly {
  group: THREE.Group;
  leftWingGroup: THREE.Group;
  rightWingGroup: THREE.Group;
  bodyMesh: THREE.Mesh;
  applyPalette: (palette: WingsPaletteSpec) => void;
  setFlap: (flapAngle: number) => void;
}

/**
 * 构建带有复杂几何切面与关节层级的机械蝴蝶单体：
 * 吸收未来主义雕塑与高级时装视觉，包含纤细中央躯干、多层镜面铬金属翅翼薄片。
 */
export function buildMechanicalButterfly(
  palette: WingsPaletteSpec,
  scale = 1.0,
): MechanicalButterflyAssembly {
  const group = new THREE.Group();
  group.name = 'MechanicalButterfly';

  // 1. 细长铬金属中央躯干
  const bodyGeo = new THREE.ConeGeometry(0.045 * scale, 1.15 * scale, 6);
  bodyGeo.rotateX(Math.PI);
  const material = new THREE.MeshPhysicalMaterial({
    color: palette.metalColor,
    metalness: 0.92,
    roughness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.2,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, material);
  group.add(bodyMesh);

  // 2. 左右蝶翼关节组（支持独立旋转）
  const leftWingGroup = new THREE.Group();
  const rightWingGroup = new THREE.Group();
  leftWingGroup.position.set(-0.06 * scale, 0.1 * scale, 0);
  rightWingGroup.position.set(0.06 * scale, 0.1 * scale, 0);
  group.add(leftWingGroup, rightWingGroup);

  // 3. 构造多边形几何切面翅膀薄片
  const wingGeos: THREE.BufferGeometry[] = [];
  const wingShapePoints = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.65 * scale, 0.45 * scale),
    new THREE.Vector2(1.05 * scale, 0.15 * scale),
    new THREE.Vector2(0.85 * scale, -0.65 * scale),
    new THREE.Vector2(0.35 * scale, -0.45 * scale),
  ];

  // 创建翼面多边形网格
  const shape = new THREE.Shape(wingShapePoints);
  const extSettings = {
    depth: 0.012 * scale,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.004 * scale,
    bevelThickness: 0.004 * scale,
  };
  const baseWingGeo = new THREE.ExtrudeGeometry(shape, extSettings);
  baseWingGeo.center();

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: palette.metalColor,
    metalness: 0.88,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    transmission: 0.15,
    ior: 1.52,
    envMapIntensity: 1.4,
  });

  const leftWingMesh = new THREE.Mesh(baseWingGeo, wingMat);
  leftWingMesh.position.set(0.55 * scale, 0.1 * scale, 0);
  leftWingGroup.add(leftWingMesh);

  const rightWingMesh = leftWingMesh.clone();
  rightWingMesh.scale.set(-1, 1, 1);
  rightWingGroup.add(rightWingMesh);

  const applyPalette = (newPalette: WingsPaletteSpec) => {
    material.color.setHex(newPalette.metalColor);
    wingMat.color.setHex(newPalette.metalColor);
  };

  const setFlap = (flapAngle: number) => {
    leftWingGroup.rotation.y = flapAngle;
    rightWingGroup.rotation.y = -flapAngle;
  };

  return {
    group,
    leftWingGroup,
    rightWingGroup,
    bodyMesh,
    applyPalette,
    setFlap,
  };
}

export interface SwarmSystem {
  group: THREE.Group;
  update: (elapsed: number, progress: number, freq: number) => void;
  applyPalette: (palette: WingsPaletteSpec) => void;
}

/**
 * 180 只机械蝴蝶巨大空间纵深球形群体系统（InstancedMesh 批量实例化 + 椭圆多层轨道向量场）。
 */
export function createButterflySwarm(
  initialPalette: WingsPaletteSpec,
): SwarmSystem {
  const group = new THREE.Group();
  group.name = 'ButterflySwarmGroup';

  const count = 180;
  const rng = createSeededRandom(10086);

  // 单只蝴蝶几何代理
  const bodyGeo = new THREE.ConeGeometry(0.035, 0.9, 5);
  bodyGeo.rotateX(Math.PI);
  const wingGeo = new THREE.BoxGeometry(0.65, 0.02, 0.45);
  wingGeo.translate(0.32, 0, 0);

  const mergedButterflyGeo = mergeGeometries([bodyGeo, wingGeo], false)!;
  bodyGeo.dispose();
  wingGeo.dispose();

  const mat = new THREE.MeshPhysicalMaterial({
    color: initialPalette.metalColor,
    metalness: 0.9,
    roughness: 0.15,
    clearcoat: 1.0,
    envMapIntensity: 1.3,
  });

  const instancedMesh = new THREE.InstancedMesh(mergedButterflyGeo, mat, count);
  instancedMesh.frustumCulled = false;
  group.add(instancedMesh);

  // 初始化个体轨道参数
  const swarmSpecs = Array.from({ length: count }, () => {
    const radius = randRange(rng, 1.8, 5.5);
    const theta = randRange(rng, 0, Math.PI * 2);
    const phi = randRange(rng, -Math.PI * 0.35, Math.PI * 0.35);
    const speed = randRange(rng, 0.3, 0.8);
    const flapSpeed = randRange(rng, 6, 12);
    const phase = randRange(rng, 0, Math.PI * 2);
    const scale = randRange(rng, 0.45, 1.15);

    return { radius, theta, phi, speed, flapSpeed, phase, scale };
  });

  const dummy = new THREE.Object3D();

  const update = (elapsed: number, progress: number, freq: number) => {
    // F05 阶段前隐藏或收缩到中心，F05-F08 展开为巨大球形群体
    const spawnFactor = progress < 0.35 ? 0 : smoothstep(0.35, 0.52, progress);
    const collapseFactor = progress > 0.88 ? (1.0 - progress) / 0.12 : 1.0;
    const globalVis = spawnFactor * collapseFactor;

    for (let i = 0; i < count; i++) {
      const s = swarmSpecs[i];
      const currentTheta = s.theta + elapsed * s.speed * 0.35;
      const x = Math.cos(currentTheta) * Math.cos(s.phi) * s.radius * globalVis;
      const y = Math.sin(s.phi) * s.radius * 0.78 * globalVis + Math.sin(elapsed * 1.5 + s.phase) * 0.15;
      const z = Math.sin(currentTheta) * Math.cos(s.phi) * s.radius * globalVis;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(s.scale * globalVis);

      // 面向切线方向旋转
      dummy.rotation.y = -currentTheta + Math.PI / 2;
      dummy.rotation.z = Math.sin(elapsed * s.flapSpeed * freq + s.phase) * 0.28;

      dummy.updateMatrix();
      instancedMesh.setMatrixAt(i, dummy.matrix);
    }
    instancedMesh.instanceMatrix.needsUpdate = true;
  };

  const applyPalette = (palette: WingsPaletteSpec) => {
    mat.color.setHex(palette.metalColor);
  };

  return { group, update, applyPalette };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
