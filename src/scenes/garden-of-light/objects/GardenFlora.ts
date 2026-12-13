import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { GardenPaletteSpec } from '../config';

export interface GardenFlowerAssembly {
  group: THREE.Group;
  petalMeshes: THREE.Mesh[];
  applyPalette: (palette: GardenPaletteSpec) => void;
  update: (progress: number, speedFactor: number) => void;
}

/**
 * 参数化半透明乳白色花瓣绽放结构：
 * 由多层环绕花瓣与中心淡金色花蕊构成，支持依据 15s 时间轴逐层展开与弹性回摆。
 */
export function buildGardenFlower(palette: GardenPaletteSpec): GardenFlowerAssembly {
  const group = new THREE.Group();
  group.name = 'GardenFlowerRoot';

  const petalCountPerLayer = [6, 8, 10];
  const layerRadii = [0.25, 0.45, 0.72];
  const petalMeshes: THREE.Mesh[] = [];

  const petalGeo = new THREE.ConeGeometry(0.18, 0.95, 8);
  petalGeo.scale(0.8, 1.0, 0.22);
  petalGeo.rotateX(Math.PI / 2);
  petalGeo.translate(0, 0.42, 0);

  const petalMat = new THREE.MeshPhysicalMaterial({
    color: palette.petalColorA,
    roughness: 0.22,
    metalness: 0.02,
    transmission: 0.65,
    thickness: 0.35,
    ior: 1.38,
    clearcoat: 0.8,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    envMapIntensity: 1.1,
  });

  layerRadii.forEach((radius, layerIdx) => {
    const count = petalCountPerLayer[layerIdx];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + layerIdx * 0.35;
      const petalMesh = new THREE.Mesh(petalGeo, petalMat);
      petalMesh.position.set(
        Math.cos(angle) * radius * 0.3,
        layerIdx * 0.08,
        Math.sin(angle) * radius * 0.3,
      );
      petalMesh.rotation.y = angle;
      petalMesh.userData = {
        baseAngle: angle,
        layerIdx,
        targetTiltX: 0.25 + layerIdx * 0.38,
        targetTiltY: angle,
      };
      group.add(petalMesh);
      petalMeshes.push(petalMesh);
    }
  });

  // 中心淡金色花蕊簇
  const stamenCount = 28;
  const stamenGeos: THREE.BufferGeometry[] = [];
  const stamenMat = new THREE.MeshBasicMaterial({ color: palette.stamenColor });

  for (let i = 0; i < stamenCount; i++) {
    const sGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.32, 5);
    const rng = createSeededRandom(i + 500);
    const a = randRange(rng, 0, Math.PI * 2);
    const r = randRange(rng, 0.02, 0.18);
    sGeo.translate(Math.cos(a) * r, 0.16, Math.sin(a) * r);
    sGeo.rotateZ(randRange(rng, -0.25, 0.25));
    sGeo.rotateX(randRange(rng, -0.25, 0.25));
    stamenGeos.push(sGeo);
  }
  const mergedStamens = mergeGeometries(stamenGeos, false)!;
  stamenGeos.forEach((g) => g.dispose());
  const stamenMesh = new THREE.Mesh(mergedStamens, stamenMat);
  group.add(stamenMesh);

  const update = (progress: number, speedFactor: number) => {
    // F03 阶段 (progress 0.2 - 0.4) 花苞逐层绽放
    const bloomTrigger = Math.max(0, Math.min(1, (progress - 0.2) / 0.22)) * speedFactor;
    const easeBloom = Math.sin(bloomTrigger * Math.PI * 0.5);

    for (const mesh of petalMeshes) {
      const { layerIdx, targetTiltX, baseAngle } = mesh.userData as {
        layerIdx: number;
        targetTiltX: number;
        baseAngle: number;
      };
      const lag = layerIdx * 0.12;
      const localOpen = Math.max(0, Math.min(1, (easeBloom - lag) / (1 - lag)));
      const elasticity = Math.sin(progress * Math.PI * 6 + layerIdx) * 0.04 * (1 - localOpen);

      mesh.rotation.x = localOpen * targetTiltX + elasticity;
      mesh.rotation.y = baseAngle + localOpen * 0.12;
    }
  };

  const applyPalette = (newPalette: GardenPaletteSpec) => {
    petalMat.color.setHex(newPalette.petalColorA);
    stamenMat.color.setHex(newPalette.stamenColor);
  };

  return { group, petalMeshes, applyPalette, update };
}

export interface ButterflySwarmSystem {
  group: THREE.Group;
  update: (elapsed: number, progress: number, countFactor: number) => void;
  applyPalette: (palette: GardenPaletteSpec) => void;
}

/**
 * 300 只珍珠白、淡粉、浅紫微观蝴蝶群（InstancedMesh 批量渲染 + 空间螺旋流轨迹）。
 */
export function createGardenButterflySwarm(
  initialPalette: GardenPaletteSpec,
): ButterflySwarmSystem {
  const group = new THREE.Group();
  group.name = 'GardenButterflySwarm';

  const count = 300;
  const rng = createSeededRandom(7788);

  const bodyGeo = new THREE.ConeGeometry(0.025, 0.65, 5);
  bodyGeo.rotateX(Math.PI);
  const leftWing = new THREE.BoxGeometry(0.42, 0.015, 0.32);
  leftWing.translate(0.21, 0, 0);
  const rightWing = leftWing.clone();
  rightWing.scale(-1, 1, 1);

  const mergedGeo = mergeGeometries([bodyGeo, leftWing, rightWing], false)!;
  bodyGeo.dispose();
  leftWing.dispose();
  rightWing.dispose();

  const mat = new THREE.MeshPhysicalMaterial({
    color: initialPalette.butterflyColorA,
    roughness: 0.18,
    metalness: 0.05,
    transmission: 0.55,
    thickness: 0.2,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });

  const instancedMesh = new THREE.InstancedMesh(mergedGeo, mat, count);
  instancedMesh.frustumCulled = false;
  group.add(instancedMesh);

  const swarmSpecs = Array.from({ length: count }, () => ({
    radius: randRange(rng, 1.2, 4.8),
    angle: randRange(rng, 0, Math.PI * 2),
    height: randRange(rng, -0.5, 2.2),
    speed: randRange(rng, 0.35, 0.95),
    flapSpeed: randRange(rng, 8, 16),
    phase: randRange(rng, 0, Math.PI * 2),
    scale: randRange(rng, 0.35, 1.1),
    colorVariant: rng() > 0.5,
  }));

  const dummy = new THREE.Object3D();
  const colA = new THREE.Color(initialPalette.butterflyColorA);
  const colB = new THREE.Color(initialPalette.butterflyColorB);

  for (let i = 0; i < count; i++) {
    instancedMesh.setColorAt(i, swarmSpecs[i].colorVariant ? colB : colA);
  }
  if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;

  const update = (elapsed: number, progress: number, countFactor: number) => {
    // F05 阶段 (progress 0.5) 蝴蝶开始苏醒，数量随 countFactor 线性扩展
    const activeCount = Math.floor(count * Math.min(1, Math.max(0, (progress - 0.45) / 0.35)) * countFactor);

    for (let i = 0; i < count; i++) {
      const s = swarmSpecs[i];
      if (i >= activeCount) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        instancedMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const curAngle = s.angle + elapsed * s.speed * 0.4;
      const x = Math.cos(curAngle) * s.radius;
      const y = s.height + Math.sin(elapsed * 1.2 + s.phase) * 0.35 + (progress > 0.75 ? (progress - 0.75) * 2.5 : 0);
      const z = Math.sin(curAngle) * s.radius;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(s.scale);
      dummy.rotation.y = -curAngle + Math.PI / 2;
      dummy.rotation.z = Math.sin(elapsed * s.flapSpeed + s.phase) * 0.42;

      dummy.updateMatrix();
      instancedMesh.setMatrixAt(i, dummy.matrix);
    }
    instancedMesh.instanceMatrix.needsUpdate = true;
  };

  const applyPalette = (palette: GardenPaletteSpec) => {
    colA.setHex(palette.butterflyColorA);
    colB.setHex(palette.butterflyColorB);
    for (let i = 0; i < count; i++) {
      instancedMesh.setColorAt(i, swarmSpecs[i].colorVariant ? colB : colA);
    }
    if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
  };

  return { group, update, applyPalette };
}
