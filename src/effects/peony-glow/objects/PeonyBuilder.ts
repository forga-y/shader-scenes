import * as THREE from 'three';
import { GOLDEN_ANGLE, TAU, lerp } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import type { PeonyPaletteSpec } from '../config';
import {
  createCurvedFilamentGeometry,
  createPeonyLeafGeometry,
  createPetalGeometry,
  type PetalShapeParams,
} from '../../../sources/procedural/createPetalGeometry';
import { createTaperedTubeGeometry } from '../../../sources/procedural/createTaperedTubeGeometry';
import { createPetalMaterial, type PetalMaterialHandle } from '../materials/PetalMaterial';
import {
  createBotanicalPetalTextures,
  type BotanicalPetalTextures,
} from '../materials/PetalTextureGenerator';
import { createPeonyLeafMaterial, createPeonyLeafTextures, type PeonyLeafTextures } from '../materials/LeafMaterial';
import { createStemBendMaterial, type StemBendHandle } from '../materials/StemMaterial';
import { createStamenMaterials } from '../materials/StamenMaterial';
import {
  PEONY_MORPHOLOGY,
  PEONY_OPENNESS_MAX,
  type PeonyMorphology,
} from './PeonyMorphology';

interface LeafSwayRecord {
  group: THREE.Group;
  phase: number;
  stiffness: number;
  damping: number;
  amplitude: number;
  baseX: number;
  baseZ: number;
  heightRatio: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface PetalInstanceRecord {
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  shapeParams: PetalShapeParams;
  layerRatio: number;
  baseTilt: number;
  openTiltBoost: number;
  openDelay: number;
  baseY: number;
  baseRadius: number;
  hasDew: boolean;
}

export interface PeonyAssembly {
  root: THREE.Group;
  headGroup: THREE.Group;
  petalRecords: PetalInstanceRecord[];
  petalMaterials: PetalMaterialHandle[];
  textures: BotanicalPetalTextures;
  leafTextures: PeonyLeafTextures;
  coreLight: THREE.PointLight;
  setScale: (scale: number) => void;
  setOpenness: (openness: number, stagger?: number) => void;
  applyPalette: (palette: PeonyPaletteSpec) => void;
  update: (
    elapsed: number,
    delta: number,
    swaySpeed: number,
    glowIntensity: number,
    surgeWave?: number,
  ) => void;
}

const _heartWorldPos = new THREE.Vector3();

export function buildPeonyAssembly(
  initialPalette: PeonyPaletteSpec,
  initialOpenness: number,
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
  morphology: PeonyMorphology = PEONY_MORPHOLOGY,
): PeonyAssembly {
  const rng = createSeededRandom(20260412);
  const root = new THREE.Group();
  root.name = 'PeonyBlossomRoot';

  // 花头独立于主茎：用于轻微滞后摆动，避免整株只有一个刚体旋转
  const headGroup = new THREE.Group();
  headGroup.name = 'PeonyFlowerHead';
  root.add(headGroup);

  const textures = createBotanicalPetalTextures(maxAnisotropy);
  const leafTextures = createPeonyLeafTextures(maxAnisotropy);
  const leafMaterial = createPeonyLeafMaterial(leafTextures, isSoftwareGl);
  const petalRecords: PetalInstanceRecord[] = [];
  const petalMaterials: PetalMaterialHandle[] = [];

  // 1. 暗夜幽影花茎、可见叶柄、复叶与托杯花萼
  const {
    group: stemGroup,
    leafSways,
    stemBend,
    flowerBaseGroup,
  } = buildStemFoliageAndCalyx(rng, isSoftwareGl, morphology, leafMaterial);
  root.add(stemGroup);

  // 2. 中心雌蕊与弧形弯折黄金花蕊簇
  const { group: stamenGroup, materials: stamenMats } = buildStamenCrown(
    rng,
    morphology.stamenCount,
    morphology.filamentHeight,
  );
  headGroup.add(stamenGroup);

  // 3. 花心暖金局部点光源：照亮内层花杯形成内透辉光
  const coreLight = new THREE.PointLight(initialPalette.coreLightColor, 1.15, 3.6, 2.0);
  coreLight.position.set(0, 0.56, 0);
  headGroup.add(coreLight);

  // 4. 按形态定义展开的斐波那契黄金角花瓣轮
  let globalIndex = 0;
  const totalLayers = morphology.whorls.length;
  const layerDenominator = Math.max(1, totalLayers - 1);

  morphology.whorls.forEach((spec, layerIdx) => {
    const layerRatio = layerIdx / layerDenominator;
    const layerMaterials = [0, 1, 2].map((variantIndex) => {
      const handle = createPetalMaterial(layerRatio, textures);
      // 同一层三组微变体：基础色/亮度/粗糙度略有差异，避免整层同色塑料感
      const tint = [
        [0.92, 0.88, 0.93],
        [1, 1, 1],
        [1.06, 1.02, 0.99],
      ][variantIndex];
      handle.tint.setRGB(tint[0], tint[1], tint[2]);
      handle.material.roughness += (variantIndex - 1) * 0.035;
      return handle;
    });
    petalMaterials.push(...layerMaterials);

    const variants = [0, 1, 2].map((vIdx) => {
      const shapeParams: PetalShapeParams = {
        width: spec.width * (vIdx === 0 ? 1.0 : vIdx === 1 ? 0.95 : 1.05),
        length: spec.length * (vIdx === 0 ? 1.0 : vIdx === 1 ? 1.03 : 0.96),
        cupDepth: spec.cupDepth * (vIdx === 2 ? 0.92 : 1.0),
        edgeCurl: spec.edgeCurl * (vIdx === 0 ? 0.92 : vIdx === 1 ? 1.0 : 1.06),
        tipRecurve: spec.tipRecurve * (vIdx === 0 ? 0.94 : vIdx === 1 ? 1.0 : 1.05),
        ruffleFreq: spec.ruffleFreq + vIdx * 0.25,
        ruffleAmp: spec.ruffleAmp * (vIdx === 0 ? 0.9 : vIdx === 1 ? 1.0 : 1.08),
        phaseOffset: vIdx * 1.9 + layerIdx * 0.8,
        shapeStyle: 'peony',
      };
      return {
        geometry: createPetalGeometry(shapeParams, 34, 38, 0.008),
        shapeParams,
      };
    });

    for (let i = 0; i < spec.count; i++) {
      const variantIndex = i % variants.length;
      const variant = variants[variantIndex];
      const matHandle = layerMaterials[variantIndex];
      const pivot = new THREE.Group();
      const angle =
        globalIndex * GOLDEN_ANGLE + (i / spec.count) * 0.3 + randRange(rng, -0.07, 0.07);
      pivot.rotation.y = angle;

      const mesh = new THREE.Mesh(variant.geometry, matHandle.material);
      const scaleJitter = randRange(rng, 0.94, 1.07);
      mesh.scale.set(scaleJitter, randRange(rng, 0.95, 1.06), scaleJitter);
      mesh.position.set(0, spec.baseY + randRange(rng, -0.02, 0.02), spec.radius);
      mesh.rotation.z = randRange(rng, -0.08, 0.08);
      // 薄壳花瓣对 shadow map 自阴影较敏感；用着色器空腔遮蔽代替自阴影，避免条纹 acne
      mesh.castShadow = false;
      mesh.receiveShadow = !isSoftwareGl;

      pivot.add(mesh);
      headGroup.add(pivot);

      petalRecords.push({
        pivot,
        mesh,
        shapeParams: variant.shapeParams,
        layerRatio,
        baseTilt: spec.baseTilt + randRange(rng, -0.04, 0.04),
        openTiltBoost: spec.openTiltBoost,
        openDelay: spec.openDelay,
        baseY: mesh.position.y,
        baseRadius: spec.radius,
        hasDew: spec.hasDew,
      });

      globalIndex++;
    }
  });

  const setScale = (scale: number) => {
    const safeScale = Math.max(0.01, scale);
    root.scale.setScalar(safeScale);
    root.updateMatrixWorld(true);
  };

  const setOpenness = (openness: number, stagger = 0) => {
    const progress = THREE.MathUtils.clamp(openness / PEONY_OPENNESS_MAX, 0, 1);
    const staggerAmount = THREE.MathUtils.clamp(stagger, 0, 1);

    for (const rec of petalRecords) {
      const delay = rec.openDelay * staggerAmount;
      const localProgress =
        delay >= 0.999
          ? 1
          : THREE.MathUtils.clamp((progress - delay) / (1 - delay), 0, 1);
      const localOpenness = localProgress * PEONY_OPENNESS_MAX;
      const tilt = rec.baseTilt + localOpenness * rec.openTiltBoost;
      rec.mesh.rotation.x = tilt;
      rec.mesh.position.z = rec.baseRadius + localOpenness * 0.14 * rec.layerRatio;
    }
    root.updateMatrixWorld(true);
  };

  const applyPalette = (palette: PeonyPaletteSpec) => {
    for (const handle of petalMaterials) {
      const tint = handle.tint;
      handle.uniforms.uBaseColor.value.set(palette.baseColor).multiply(tint);
      handle.uniforms.uMidColor.value.set(palette.midColor).multiply(tint);
      handle.uniforms.uTipColor.value.set(palette.tipColor).multiply(tint);
      handle.uniforms.uGlowColor.value.set(palette.glowColor).multiply(tint);
      handle.uniforms.uCoreColor.value.set(palette.coreLightColor).multiply(tint);
      handle.material.sheenColor.set(palette.glowColor).multiply(tint);
    }
    coreLight.color.set(palette.coreLightColor);
    stamenMats.anther.emissive.set(palette.stamenColor);
    stamenMats.filament.emissive.set(palette.coreLightColor);
    stamenMats.pistil.emissive.set(palette.glowColor);
  };

  let headX = 0;
  let headZ = 0;
  let headVX = 0;
  let headVZ = 0;

  const update = (
    elapsed: number,
    delta: number,
    swaySpeed: number,
    glowIntensity: number,
    surgeWave = 0,
  ) => {
    const cycleAngle = (elapsed / 12) * TAU;
    const speedFactor = Math.max(0.15, swaySpeed);

    root.position.y = Math.sin(cycleAngle * 2 * Math.max(0.5, swaySpeed)) * 0.045;
    root.rotation.y = Math.sin(cycleAngle) * 0.24 * speedFactor;
    root.updateMatrixWorld();

    // 叶片与叶柄的共享风场 + 分段弹簧响应（不使用随机抖动）
    const safeDelta = Math.min(0.05, Math.max(0, delta));
    const wind =
      Math.sin(elapsed * 0.58 * speedFactor) * 0.65 +
      Math.sin(elapsed * 0.23 * speedFactor + 1.7) * 0.35;

    // 主茎沿高度的连续弯曲：顶点着色器负责茎身，JS 同步叶片挂点、花托与花头
    const stemBendX = wind * 0.045;
    const stemBendZ = Math.sin(elapsed * 0.34 * speedFactor + 1.1) * 0.035;
    stemBend.uniforms.uStemBendX.value = stemBendX;
    stemBend.uniforms.uStemBendZ.value = stemBendZ;
    flowerBaseGroup.position.x = stemBendX;
    flowerBaseGroup.position.z = stemBendZ;
    headGroup.position.x = stemBendX;
    headGroup.position.z = stemBendZ;

    for (const sway of leafSways) {
      const bendWeight = sway.heightRatio * sway.heightRatio;
      sway.group.position.x = sway.baseX + stemBendX * bendWeight;
      sway.group.position.z = sway.baseZ + stemBendZ * bendWeight;

      const targetX =
        wind * sway.amplitude * (0.72 + 0.28 * Math.sin(elapsed * 0.41 + sway.phase));
      const targetZ = Math.sin(elapsed * 0.47 * speedFactor + sway.phase) * sway.amplitude * 0.5;
      const ax = (targetX - sway.x) * sway.stiffness - sway.vx * sway.damping;
      const az = (targetZ - sway.z) * sway.stiffness - sway.vz * sway.damping;
      sway.vx += ax * safeDelta;
      sway.vz += az * safeDelta;
      sway.x += sway.vx * safeDelta;
      sway.z += sway.vz * safeDelta;
      sway.group.rotation.x = sway.x;
      sway.group.rotation.z = sway.z;
    }

    // 花头相对主茎的轻微惯性滞后，避免整株只有一个旋转中心
    const headTargetX = wind * 0.012;
    const headTargetZ = Math.sin(elapsed * 0.37 * speedFactor + 0.9) * 0.008;
    const headAx = (headTargetX - headX) * 9.5 - headVX * 3.8;
    const headAz = (headTargetZ - headZ) * 9.5 - headVZ * 3.8;
    headVX += headAx * safeDelta;
    headVZ += headAz * safeDelta;
    headX += headVX * safeDelta;
    headZ += headVZ * safeDelta;
    headGroup.rotation.x = headX;
    headGroup.rotation.z = headZ;
    headGroup.updateMatrixWorld(true);

    _heartWorldPos.set(0, 0.44, 0).applyMatrix4(headGroup.matrixWorld);

    const pulse = 1.0 + Math.sin(cycleAngle * 3) * 0.08;
    coreLight.intensity = 1.15 * glowIntensity * pulse;

    for (const handle of petalMaterials) {
      handle.uniforms.uTime.value = elapsed;
      handle.uniforms.uSwaySpeed.value = swaySpeed;
      handle.uniforms.uGlowIntensity.value = glowIntensity;
      handle.uniforms.uSurgeWave.value = surgeWave;
      handle.uniforms.uHeartPos.value.copy(_heartWorldPos);
    }
  };

  applyPalette(initialPalette);
  setOpenness(initialOpenness);
  setScale(1);

  return {
    root,
    headGroup,
    petalRecords,
    petalMaterials,
    textures,
    leafTextures,
    coreLight,
    setScale,
    setOpenness,
    applyPalette,
    update,
  };
}

function buildStemFoliageAndCalyx(
  rng: () => number,
  isSoftwareGl: boolean,
  morphology: PeonyMorphology,
  leafMaterial: THREE.MeshPhysicalMaterial,
): {
  group: THREE.Group;
  leafSways: LeafSwayRecord[];
  stemBend: StemBendHandle;
  flowerBaseGroup: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'PeonyPlant';

  const stemBend = createStemBendMaterial(isSoftwareGl, -3.5, 3.5);

  const stemMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#183a26'),
    roughness: 0.58,
    metalness: 0.01,
    sheen: 0.25,
    sheenColor: new THREE.Color('#3f7a53'),
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.28,
  });

  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.02, 0),
    new THREE.Vector3(0.03, -0.8, 0.02),
    new THREE.Vector3(-0.06, -1.8, 0.06),
    new THREE.Vector3(-0.16, -3.5, 0.12),
  ]);
  const stemGeo = createTaperedTubeGeometry(stemCurve, 32, 0.085, 0.052, 10);
  const stemMesh = new THREE.Mesh(stemGeo, stemBend.material);
  stemMesh.castShadow = !isSoftwareGl;
  group.add(stemMesh);

  const flowerBaseGroup = new THREE.Group();
  flowerBaseGroup.name = 'PeonyFlowerBase';
  group.add(flowerBaseGroup);

  const leafGeo = createPeonyLeafGeometry(1.15, 0.52);
  const leafSways: LeafSwayRecord[] = [];

  for (const node of morphology.leafNodes) {
    const anchorPos = stemCurve.getPointAt(node.t);
    const swayGroup = new THREE.Group();
    swayGroup.position.copy(anchorPos);
    swayGroup.rotation.y = node.yaw;
    group.add(swayGroup);

    // 可见叶柄：把复叶真正连接到主茎，而不是直接贴在茎上
    if (node.petioleLength > 0.001) {
      const petioleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.02, node.petioleLift * 0.55, node.petioleLength * 0.5),
        new THREE.Vector3(0, node.petioleLift, node.petioleLength),
      ]);
      const petioleGeo = createTaperedTubeGeometry(petioleCurve, 10, 0.03, 0.018, 6);
      const petiole = new THREE.Mesh(petioleGeo, stemMat);
      petiole.castShadow = !isSoftwareGl;
      swayGroup.add(petiole);
    }

    const leafPivot = new THREE.Group();
    leafPivot.position.set(0, node.petioleLift, node.petioleLength);

    // 复叶主轴：让五枚小叶沿短轴分布，而不是从同一点呈扇形展开
    const rachisCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.02, 0.27),
      new THREE.Vector3(0, 0.03, 0.5),
    ]);
    const rachisGeo = createTaperedTubeGeometry(rachisCurve, 8, 0.014, 0.008, 5);
    const rachis = new THREE.Mesh(rachisGeo, stemMat);
    rachis.castShadow = !isSoftwareGl;
    leafPivot.add(rachis);

    const leafletFan = [
      { angle: -0.58, scale: 0.66, z: 0.2 },
      { angle: -0.3, scale: 0.84, z: 0.34 },
      { angle: 0, scale: 1.0, z: 0.48 },
      { angle: 0.3, scale: 0.84, z: 0.34 },
      { angle: 0.58, scale: 0.66, z: 0.2 },
    ];

    leafletFan.forEach(({ angle, scale, z }) => {
      const leaflet = new THREE.Mesh(leafGeo, leafMaterial);
      leaflet.position.set(0, 0, z * node.leafletScale);
      leaflet.scale.setScalar(node.leafletScale * scale);
      leaflet.rotation.x = node.pitch;
      leaflet.rotation.z = angle;
      leaflet.castShadow = !isSoftwareGl;
      leaflet.receiveShadow = !isSoftwareGl;
      leafPivot.add(leaflet);
    });

    swayGroup.add(leafPivot);
    leafSways.push({
      group: swayGroup,
      phase: node.swayPhase,
      stiffness: 7.2,
      damping: 3.4,
      amplitude: 0.055 * (0.8 + node.leafletScale * 0.25),
      baseX: anchorPos.x,
      baseZ: anchorPos.z,
      heightRatio: THREE.MathUtils.clamp((anchorPos.y + 3.5) / 3.5, 0, 1),
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
    });
  }

  const receptaclePoints = [
    new THREE.Vector2(0.06, -0.22),
    new THREE.Vector2(0.22, -0.14),
    new THREE.Vector2(0.4, -0.04),
    new THREE.Vector2(0.3, 0.06),
    new THREE.Vector2(0.0, 0.08),
  ];
  const receptacleGeo = new THREE.LatheGeometry(receptaclePoints, 24);
  flowerBaseGroup.add(new THREE.Mesh(receptacleGeo, stemMat));

  const sepalShape: PetalShapeParams = {
    width: 0.52,
    length: 0.88,
    cupDepth: 0.12,
    edgeCurl: 0.08,
    tipRecurve: 0.28,
    ruffleFreq: 1.4,
    ruffleAmp: 0.018,
    phaseOffset: 0,
    shapeStyle: 'lotus',
  };
  const sepalGeo = createPetalGeometry(sepalShape, 12, 16);
  const sepalMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#1b3b27'),
    roughness: 0.58,
    metalness: 0.01,
    sheen: 0.3,
    sheenColor: new THREE.Color('#6f8f63'),
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.26,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 5; i++) {
    const sepalPivot = new THREE.Group();
    sepalPivot.rotation.y = (i / 5) * Math.PI * 2 + randRange(rng, -0.1, 0.1);
    const sepalMesh = new THREE.Mesh(sepalGeo, sepalMat);
    sepalMesh.position.set(0, -0.06, 0.4);
    sepalMesh.rotation.x = 1.22 + randRange(rng, -0.06, 0.06);
    sepalPivot.add(sepalMesh);
    flowerBaseGroup.add(sepalPivot);
  }

  // 侧生花苞：用可见花梗连接主茎，建立草本植物的生长关系
  if (morphology.sideBud) {
    const budAnchor = stemCurve.getPointAt(morphology.sideBud.t);
    const budGroup = new THREE.Group();
    budGroup.position.copy(budAnchor);
    budGroup.rotation.y = morphology.sideBud.yaw;

    const pedicelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, 0.05, 0.12),
      new THREE.Vector3(0.03, 0.12, 0.24),
    ]);
    const pedicelGeo = createTaperedTubeGeometry(pedicelCurve, 8, 0.022, 0.014, 5);
    const budStem = new THREE.Mesh(pedicelGeo, stemMat);
    budStem.castShadow = !isSoftwareGl;
    budGroup.add(budStem);

    const budMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#81936a'),
      roughness: 0.5,
      metalness: 0.01,
      sheen: 0.4,
      sheenColor: new THREE.Color('#d79aa4'),
      clearcoat: 0.16,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.3,
    });
    const budMesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), budMat);
    budMesh.position.set(0.03, 0.15, 0.26);
    budMesh.scale.set(morphology.sideBud.scale, morphology.sideBud.scale * 1.35, morphology.sideBud.scale * 0.9);
    budMesh.castShadow = !isSoftwareGl;
    budGroup.add(budMesh);

    for (let i = 0; i < 4; i++) {
      const sepal = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.13, 6), sepalMat);
      const angle = (i / 4) * Math.PI * 2;
      sepal.position.set(0.03 + Math.cos(angle) * 0.055, 0.095, 0.26 + Math.sin(angle) * 0.055);
      sepal.rotation.z = Math.cos(angle) * 0.45;
      sepal.rotation.x = Math.sin(angle) * 0.45;
      budGroup.add(sepal);
    }

    group.add(budGroup);
  }

  return { group, leafSways, stemBend, flowerBaseGroup };
}

function buildStamenCrown(rng: () => number, count: number, filamentHeight: number) {
  const group = new THREE.Group();
  group.name = 'PeonyStamenCrown';
  const materials = createStamenMaterials();

  // 五瓣中心雌蕊心皮
  const carpelGeo = new THREE.CapsuleGeometry(0.072, 0.2, 8, 14);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.25;
    const carpel = new THREE.Mesh(carpelGeo, materials.pistil);
    carpel.position.set(Math.cos(angle) * 0.088, 0.27, Math.sin(angle) * 0.088);
    carpel.rotation.z = -Math.cos(angle) * 0.22;
    carpel.rotation.x = Math.sin(angle) * 0.22;
    group.add(carpel);
  }

  // 自然拱弯的黄金花丝 + 椭圆形花药帽
  const filamentGeo = createCurvedFilamentGeometry(filamentHeight);
  const antherGeo = new THREE.CapsuleGeometry(0.019, 0.036, 6, 8);

  const filaments = new THREE.InstancedMesh(filamentGeo, materials.filament, count);
  const anthers = new THREE.InstancedMesh(antherGeo, materials.anther, count);

  const dummy = new THREE.Object3D();
  const antherDummy = new THREE.Object3D();
  const tipOffset = new THREE.Vector3();
  const antherTips: THREE.Vector3[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count);
    const angle = i * GOLDEN_ANGLE;
    const radius = lerp(0.15, 0.42, Math.sqrt(t));
    const tiltOut = lerp(0.18, 0.72, t) + randRange(rng, -0.07, 0.07);
    const heightScale = randRange(rng, 0.82, 1.2);

    dummy.position.set(Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius);
    dummy.rotation.set(0, -angle + Math.PI * 0.5 + randRange(rng, -0.14, 0.14), 0);
    dummy.rotateX(tiltOut);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    filaments.setMatrixAt(i, dummy.matrix);

    // 与 createCurvedFilamentGeometry 曲线末梢 (0, filamentHeight, 0.072) 精确对接
    tipOffset.set(0, filamentHeight * heightScale, 0.072).applyMatrix4(dummy.matrix);
    antherTips.push(tipOffset.clone());
    antherDummy.position.copy(tipOffset);
    antherDummy.rotation.copy(dummy.rotation);
    antherDummy.rotateZ(Math.PI * 0.36);
    antherDummy.scale.setScalar(randRange(rng, 0.85, 1.2));
    antherDummy.updateMatrix();
    anthers.setMatrixAt(i, antherDummy.matrix);
  }

  filaments.instanceMatrix.needsUpdate = true;
  anthers.instanceMatrix.needsUpdate = true;
  filaments.computeBoundingSphere();
  anthers.computeBoundingSphere();

  group.add(filaments, anthers);

  // 花药周围的细小花粉颗粒：单次实例化，增强微距视角下的生殖结构真实感
  const pollenCount = antherTips.length * 2;
  const pollenGeo = new THREE.SphereGeometry(0.0065, 6, 4);
  const pollenMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe8a3'),
    emissive: new THREE.Color('#fbbf24'),
    emissiveIntensity: 1.0,
    roughness: 0.45,
    metalness: 0.08,
  });
  const pollen = new THREE.InstancedMesh(pollenGeo, pollenMat, pollenCount);
  pollen.name = 'PeonyAntherPollen';
  const pollenDummy = new THREE.Object3D();
  let pollenIndex = 0;
  for (const tip of antherTips) {
    for (let j = 0; j < 2; j++) {
      pollenDummy.position.set(
        tip.x + randRange(rng, -0.018, 0.018),
        tip.y + randRange(rng, -0.012, 0.02),
        tip.z + randRange(rng, -0.018, 0.018),
      );
      pollenDummy.scale.setScalar(randRange(rng, 0.7, 1.25));
      pollenDummy.updateMatrix();
      pollen.setMatrixAt(pollenIndex++, pollenDummy.matrix);
    }
  }
  pollen.instanceMatrix.needsUpdate = true;
  pollen.computeBoundingSphere();
  group.add(pollen);

  return { group, materials };
}
