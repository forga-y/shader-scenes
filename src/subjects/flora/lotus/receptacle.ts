import * as THREE from 'three';
import { createSeededRandom } from '../../../utils/random';
import {
  LOTUS_RECEPTACLE_PROFILE,
  LOTUS_SEED_HOLES,
  LOTUS_STAMENS,
} from './morphology';
import type { LotusFlowerPalette } from './palette';

/**
 * 莲花花托（莲蓬）与雄蕊环。
 *
 * 花托用 LatheGeometry 车削：底部没入水面以下，顶部是微微隆起的莲蓬面，
 * 种子孔是半埋的扁椭球（暗色凹陷）。雄蕊是环绕花托基部的细丝 + 花药，
 * 用 InstancedMesh 共享几何——它们只负责给花心一点克制的暖蜡细节，
 * 低机位下大多被内轮花瓣挡住，俯瞰微距时才会读出来。
 */
export interface LotusReceptacle {
  group: THREE.Group;
  applyPalette(palette: LotusFlowerPalette): void;
  dispose(): void;
}

export function createLotusReceptacle(seed = 20260621): LotusReceptacle {
  const group = new THREE.Group();
  group.name = 'lotus-receptacle';

  const disposables: { dispose: () => void }[] = [];
  const _tmpColor = new THREE.Color();

  // ---- 莲蓬主体 ----
  const podGeometry = new THREE.LatheGeometry(
    LOTUS_RECEPTACLE_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
    48,
  );
  disposables.push(podGeometry);

  const podMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b4c6ae'),
    roughness: 0.66,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  disposables.push(podMaterial);

  const pod = new THREE.Mesh(podGeometry, podMaterial);
  pod.name = 'lotus-pod';
  group.add(pod);

  // ---- 种子孔（半埋扁椭球） ----
  const holeGeometry = new THREE.SphereGeometry(1, 12, 8);
  disposables.push(holeGeometry);
  const holeMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#26342e'),
    roughness: 0.9,
    metalness: 0.0,
  });
  disposables.push(holeMaterial);

  // 种子孔边缘的浅色隆起环：让孔读成「凹进去的孔」而不是贴上去的黑点
  const rimGeometry = new THREE.TorusGeometry(1, 0.3, 6, 16);
  rimGeometry.rotateX(Math.PI / 2);
  disposables.push(rimGeometry);
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b4c6ae'),
    roughness: 0.6,
    metalness: 0.0,
  });
  disposables.push(rimMaterial);
  const rims = new THREE.InstancedMesh(rimGeometry, rimMaterial, LOTUS_SEED_HOLES.length);

  // 孔里半露的莲子：暖橄榄色的小扁球，让孔读成「有籽的莲蓬」而不是黑点
  const seedGeometry = new THREE.SphereGeometry(1, 10, 8);
  disposables.push(seedGeometry);
  const seedMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8f9284'),
    roughness: 0.72,
    metalness: 0.0,
  });
  disposables.push(seedMaterial);
  const seeds = new THREE.InstancedMesh(seedGeometry, seedMaterial, LOTUS_SEED_HOLES.length);

  const holes = new THREE.InstancedMesh(holeGeometry, holeMaterial, LOTUS_SEED_HOLES.length);
  const dummy = new THREE.Object3D();
  LOTUS_SEED_HOLES.forEach((hole, index) => {
    const x = Math.cos(hole.angle) * hole.radius;
    const z = Math.sin(hole.angle) * hole.radius;
    const y = 0.3985 - 0.052 * hole.radius;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(hole.size, 0.0075, hole.size);
    dummy.updateMatrix();
    holes.setMatrixAt(index, dummy.matrix);

    dummy.position.set(x, y + 0.001, z);
    dummy.scale.set(hole.size * 1.02, hole.size * 0.42, hole.size * 1.02);
    dummy.updateMatrix();
    rims.setMatrixAt(index, dummy.matrix);

    dummy.position.set(x, y + 0.0055, z);
    dummy.scale.set(hole.size * 0.56, hole.size * 0.3, hole.size * 0.56);
    dummy.updateMatrix();
    seeds.setMatrixAt(index, dummy.matrix);
  });
  holes.instanceMatrix.needsUpdate = true;
  rims.instanceMatrix.needsUpdate = true;
  seeds.instanceMatrix.needsUpdate = true;
  holes.name = 'lotus-seed-holes';
  rims.name = 'lotus-seed-hole-rims';
  seeds.name = 'lotus-seeds';
  group.add(holes, rims, seeds);

  // ---- 雄蕊环：细丝 + 花药 ----
  const rng = createSeededRandom(seed);
  const filamentGeometry = new THREE.CylinderGeometry(0.0032, 0.005, 1, 5, 1, true);
  filamentGeometry.translate(0, 0.5, 0);
  disposables.push(filamentGeometry);
  const filamentMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d6c8a4'),
    roughness: 0.7,
    metalness: 0.0,
  });
  disposables.push(filamentMaterial);

  const antherGeometry = new THREE.SphereGeometry(1, 10, 8);
  disposables.push(antherGeometry);
  const antherMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e3b05a'),
    roughness: 0.56,
    metalness: 0.0,
    emissive: new THREE.Color('#e3b05a'),
    // 只留一点自发光暗示花药的通透，避免读成一圈小灯泡
    emissiveIntensity: 0.025,
  });
  disposables.push(antherMaterial);

  const count = LOTUS_STAMENS.count;
  const filaments = new THREE.InstancedMesh(filamentGeometry, filamentMaterial, count);
  const anthers = new THREE.InstancedMesh(antherGeometry, antherMaterial, count);

  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const angle = t * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const radial = LOTUS_STAMENS.innerRadius + rng() * (LOTUS_STAMENS.outerRadius - LOTUS_STAMENS.innerRadius);
    const height = LOTUS_STAMENS.heightMin + rng() * (LOTUS_STAMENS.heightMax - LOTUS_STAMENS.heightMin);
    const lean = LOTUS_STAMENS.leanMin + rng() * (LOTUS_STAMENS.leanMax - LOTUS_STAMENS.leanMin);

    const baseX = Math.cos(angle) * radial;
    const baseZ = Math.sin(angle) * radial;
    const baseY = LOTUS_STAMENS.baseY + (rng() - 0.5) * 0.03;

    // 细丝从基部向外微倾：方向 = 上 + 径向 * lean
    dir.set(Math.cos(angle) * lean, 1, Math.sin(angle) * lean).normalize();
    quat.setFromUnitVectors(up, dir);

    dummy.position.set(baseX, baseY, baseZ);
    dummy.quaternion.copy(quat);
    dummy.scale.set(1, height, 1);
    dummy.updateMatrix();
    filaments.setMatrixAt(i, dummy.matrix);

    // 花药在细丝顶端，沿细丝方向再略微拉长
    dummy.position.set(
      baseX + dir.x * height,
      baseY + dir.y * height,
      baseZ + dir.z * height,
    );
    dummy.quaternion.copy(quat);
    dummy.scale.set(0.013, 0.03, 0.013);
    dummy.updateMatrix();
    anthers.setMatrixAt(i, dummy.matrix);
  }
  filaments.instanceMatrix.needsUpdate = true;
  anthers.instanceMatrix.needsUpdate = true;
  filaments.name = 'lotus-stamen-filaments';
  anthers.name = 'lotus-stamen-anthers';
  group.add(filaments, anthers);

  return {
    group,
    applyPalette(palette) {
      podMaterial.color.set(palette.pod);
      rimMaterial.color.set(palette.pod).multiplyScalar(1.14);
      holeMaterial.color.set(palette.seed);
      seedMaterial.color.set(palette.pod).lerp(_tmpColor.set(palette.filament), 0.42);
      filamentMaterial.color.set(palette.filament);
      antherMaterial.color.set(palette.anther);
      antherMaterial.emissive.set(palette.anther);
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
