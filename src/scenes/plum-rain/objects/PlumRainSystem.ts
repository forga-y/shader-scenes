import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { PlumPaletteSpec } from '../config';
import { WATER_PLANE_Y, type BlossomAnchor } from './PlumVaseAndBranches';

export interface RippleImpulse {
  x: number;
  z: number;
  age: number;
  strength: number;
}

export interface PlumRainSystem {
  group: THREE.Group;
  applyPalette: (palette: PlumPaletteSpec) => void;
  update: (
    elapsed: number,
    rainIntensity: number,
    fallSpeed: number,
    rippleEnergy: number,
    surge: number,
  ) => RippleImpulse[];
}

interface DropSpec {
  origin: THREE.Vector3;
  phaseOffset: number;
  duration: number;
  driftAmp: number;
  driftFreq: number;
  size: number;
  isPink: boolean;
}

/**
 * 确定性三维落花星雨与发光拖尾系统：
 * 吸收参考作品的“柔和下落拖尾 + 触水触发涟漪”核心创意，并将粒子轨迹完全改写为
 * 基于时间轴 elapsed 的无状态确定性函数，支持时间轴进度条任意向前/向后拖拽与 12s 无缝循环。
 */
export function createPlumRainSystem(
  anchors: BlossomAnchor[],
  initialPalette: PlumPaletteSpec,
): PlumRainSystem {
  const rng = createSeededRandom(772026);
  const group = new THREE.Group();
  group.name = 'PlumRainAndTrails';

  const count = 96;
  const specs: DropSpec[] = Array.from({ length: count }, (_, i) => {
    const anchor = anchors[(i * 7) % anchors.length];
    return {
      origin: anchor.position.clone(),
      // 将每片落花的生命周期均匀铺排在 0..1 相位，保证任何时刻都有连续花雨落下
      phaseOffset: (i / count + randRange(rng, -0.02, 0.02) + 1) % 1,
      duration: randRange(rng, 2.4, 4.2),
      driftAmp: randRange(rng, 0.08, 0.24),
      driftFreq: randRange(rng, 1.5, 3.2),
      size: randRange(rng, 0.65, 1.35),
      isPink: rng() > 0.42,
    };
  });

  // 1. 发光花瓣微粒本体（InstancedMesh）
  const dropGeo = new THREE.CircleGeometry(0.032, 10);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, count);
  dropMesh.frustumCulled = false;

  // 2. 落花星雨尾迹线（LineSegments，零 GC 原地更新顶点坐标）
  const trailPositions = new Float32Array(count * 2 * 3);
  const trailColors = new Float32Array(count * 2 * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));

  const trailMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailLines = new THREE.LineSegments(trailGeo, trailMat);
  trailLines.frustumCulled = false;

  group.add(dropMesh, trailLines);

  const colA = new THREE.Color(initialPalette.rainColorA);
  const colB = new THREE.Color(initialPalette.rainColorB);
  const dummy = new THREE.Object3D();
  const activeRipples: RippleImpulse[] = [];

  const applyColors = () => {
    for (let i = 0; i < count; i++) {
      dropMesh.setColorAt(i, specs[i].isPink ? colB : colA);
    }
    if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
  };
  applyColors();

  const evalDropAtPhase = (
    spec: DropSpec,
    localLife: number,
    outPos: THREE.Vector3,
  ) => {
    // 缓入初落 -> 重力渐加速下落至水面 WATER_PLANE_Y
    const fallHeight = spec.origin.y - WATER_PLANE_Y;
    const yDrop = fallHeight * Math.pow(localLife, 1.38);
    const swayX = Math.sin(localLife * Math.PI * spec.driftFreq + spec.phaseOffset * 12) * spec.driftAmp;
    const swayZ = Math.cos(localLife * Math.PI * spec.driftFreq * 0.8 + spec.phaseOffset * 9) * spec.driftAmp * 0.75;

    outPos.set(
      spec.origin.x + swayX,
      spec.origin.y - yDrop,
      spec.origin.z + swayZ,
    );
  };

  const headPos = new THREE.Vector3();
  const tailPos = new THREE.Vector3();

  const update = (
    elapsed: number,
    rainIntensity: number,
    fallSpeed: number,
    rippleEnergy: number,
    surge: number,
  ): RippleImpulse[] => {
    activeRipples.length = 0;

    // 保证每颗粒子在 12s 主时间轴内完成整数次循环（实现拖拽与重播首尾严格一致）
    const activeCount = Math.max(8, Math.floor(count * rainIntensity));

    for (let i = 0; i < count; i++) {
      const spec = specs[i];
      if (i >= activeCount) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);
        trailPositions[i * 6 + 1] = WATER_PLANE_Y - 10;
        trailPositions[i * 6 + 4] = WATER_PLANE_Y - 10;
        continue;
      }

      // 将周期量化到 12 秒的整数约数（如 3 次或 4 次完整落水循环）
      const cyclesInLoop = spec.duration < 3.3 ? 4 : 3;
      const cycleRate = (cyclesInLoop / 12) * Math.max(0.4, fallSpeed);
      const rawPhase = (elapsed * cycleRate + spec.phaseOffset) % 1;
      const localPhase = rawPhase < 0 ? rawPhase + 1 : rawPhase;

      // 前 82% 时间处于空中飘落，后 18% 触水后消隐并由水面涟漪接管
      const fallWindow = 0.82;
      if (localPhase <= fallWindow) {
        const life = localPhase / fallWindow;
        evalDropAtPhase(spec, life, headPos);
        evalDropAtPhase(spec, Math.max(0, life - 0.055), tailPos);

        const fadeIn = Math.min(1, life / 0.12);
        const fadeOut = life > 0.88 ? 1 - (life - 0.88) / 0.12 : 1;
        const vis = fadeIn * fadeOut;

        dummy.position.copy(headPos);
        dummy.rotation.set(life * 2.5, life * 4.0, spec.phaseOffset * 6);
        dummy.scale.setScalar(spec.size * vis * (1 + surge * 0.25));
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);

        const c = specs[i].isPink ? colB : colA;
        trailPositions[i * 6] = headPos.x;
        trailPositions[i * 6 + 1] = headPos.y;
        trailPositions[i * 6 + 2] = headPos.z;
        trailPositions[i * 6 + 3] = tailPos.x;
        trailPositions[i * 6 + 4] = tailPos.y;
        trailPositions[i * 6 + 5] = tailPos.z;

        trailColors[i * 6] = c.r * vis;
        trailColors[i * 6 + 1] = c.g * vis;
        trailColors[i * 6 + 2] = c.b * vis;
        trailColors[i * 6 + 3] = c.r * 0.08 * vis;
        trailColors[i * 6 + 4] = c.g * 0.08 * vis;
        trailColors[i * 6 + 5] = c.b * 0.08 * vis;
      } else {
        // 隐藏空中粒子，记录精确触水落点与触水后经过的时间 age 供水面涟漪渲染
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);
        trailPositions[i * 6 + 1] = WATER_PLANE_Y - 10;
        trailPositions[i * 6 + 4] = WATER_PLANE_Y - 10;

        if (activeRipples.length < 12) {
          evalDropAtPhase(spec, 1.0, headPos);
          const impactAge = (localPhase - fallWindow) / (1 - fallWindow);
          activeRipples.push({
            x: headPos.x,
            z: headPos.z,
            age: impactAge,
            strength: (0.75 + spec.size * 0.25) * rippleEnergy * (1 + surge * 0.3),
          });
        }
      }
    }

    dropMesh.instanceMatrix.needsUpdate = true;
    (trailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (trailGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

    return activeRipples;
  };

  const applyPalette = (palette: PlumPaletteSpec) => {
    colA.setHex(palette.rainColorA);
    colB.setHex(palette.rainColorB);
    applyColors();
  };

  return { group, applyPalette, update };
}
