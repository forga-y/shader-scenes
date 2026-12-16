import * as THREE from 'three';
import { GOLDEN_ANGLE, TAU } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import { createLeafGeometryFromProfile } from './leafProfile';
import { createPetalGeometryFromProfile, type PetalProfile } from './petalProfile';
import type {
  FlowerMorphology,
  LeafNodeSpec,
  PetalWhorlSpec,
} from './flowerSpec';
import { createTaperedTubeGeometry } from '../createTaperedTubeGeometry';

/**
 * 花卉材质套件：由具体作品提供。
 *
 * 通用装配器只关心“材质实例长什么样”，不关心它内部用了什么着色器。
 * 这样牡丹、莲、玫瑰可以共用同一套装配逻辑，同时各自保留材质身份。
 */
export interface PetalInstanceContext {
  whorlIndex: number;
  petalIndex: number;
  /** 0 = 最内轮，1 = 最外轮 */
  layerRatio: number;
  profile: PetalProfile;
  /** 每片花瓣独立的色差（已含明度抖动） */
  tint: THREE.Color;
  roughness: number;
}

export interface PetalMaterialHandle {
  material: THREE.Material;
  /** 每帧推进着色器状态 */
  update: (frame: FlowerFrameState) => void;
  /** 配色切换 */
  applyColors: (colors: FlowerColorSet) => void;
}

export interface StemBendHandle {
  /** 主茎材质：沿高度连续弯曲 */
  material: THREE.Material;
  /** 叶柄 / 叶轴 / 花托使用的同色材质，但不参与主茎弯曲 */
  plainMaterial: THREE.Material;
  /** 主茎沿高度的连续弯曲量（世界单位） */
  setBend: (x: number, z: number) => void;
}

export interface ReproductiveMaterials {
  carpel: THREE.Material;
  filament: THREE.Material;
  anther: THREE.Material;
  pollen: THREE.Material;
  applyColors: (colors: FlowerColorSet) => void;
}

export interface StemGeometryInfo {
  /** 茎曲线的高度下限（用于弯曲权重） */
  baseY: number;
  /** 茎曲线的高度上限 */
  topY: number;
  /** 画面内可见部分的最低高度：材质据此安排色素渐变，而不是依赖茎的总长 */
  visibleBottomY: number;
}

export interface FlowerMaterialKit {
  createPetal: (ctx: PetalInstanceContext) => PetalMaterialHandle;
  createLeaf: () => THREE.Material;
  createStem: (geometry: StemGeometryInfo) => StemBendHandle;
  createSepal: () => THREE.Material;
  createBud: () => THREE.Material;
  createReproductive: () => ReproductiveMaterials;
}

export interface FlowerColorSet {
  base: string;
  mid: string;
  tip: string;
  glow: string;
  core: string;
  stamen: string;
}

export interface FlowerFrameState {
  elapsed: number;
  swaySpeed: number;
  glowIntensity: number;
  surgeWave: number;
  heartWorldPos: THREE.Vector3;
}

export interface PetalInstanceRecord {
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  profile: PetalProfile;
  layerRatio: number;
  baseTilt: number;
  openTiltBoost: number;
  openDelay: number;
  baseY: number;
  baseRadius: number;
  hasDew: boolean;
}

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

export interface FlowerAssembly {
  root: THREE.Group;
  headGroup: THREE.Group;
  petalRecords: PetalInstanceRecord[];
  petalMaterials: PetalMaterialHandle[];
  setScale: (scale: number) => void;
  setOpenness: (openness: number, stagger?: number) => void;
  applyColors: (colors: FlowerColorSet) => void;
  update: (
    elapsed: number,
    delta: number,
    swaySpeed: number,
    glowIntensity: number,
    surgeWave?: number,
  ) => void;
}

export interface BuildFlowerOptions {
  morphology: FlowerMorphology;
  materials: FlowerMaterialKit;
  initialColors: FlowerColorSet;
  initialOpenness: number;
  opennessMax: number;
  isSoftwareGl: boolean;
  seed?: number;
  /** 花头内部暖光；由装配器创建并随配色更新 */
  coreLight: THREE.PointLight;
}

const _heartWorldPos = new THREE.Vector3();

/**
 * 通用花卉装配器：读取 FlowerMorphology，产出完整植株场景图与物理骨架。
 *
 * 场景图结构：
 * ```
 * FlowerRoot
 * ├── Plant（主茎 + 叶节点 + 侧苞）
 * │   ├── Stem
 * │   ├── LeafNode[] → Petiole + Rachis + Leaflet[]
 * │   ├── SideBud
 * │   └── FlowerBase（花托 + 花萼）
 * └── FlowerHead
 *     ├── PetalWhorl[]（每片花瓣独立几何与材质）
 *     └── Reproductive（心皮 + 花丝 + 花药 + 花粉）
 * ```
 */
export function buildFlower(options: BuildFlowerOptions): FlowerAssembly {
  const {
    morphology,
    materials,
    initialColors,
    initialOpenness,
    opennessMax,
    isSoftwareGl,
    seed = 20260412,
    coreLight,
  } = options;

  const rng = createSeededRandom(seed);
  const root = new THREE.Group();
  root.name = `FlowerRoot:${morphology.id}`;

  // 花头独立于主茎：用于惯性滞后，避免整株只有一个刚体旋转
  const headGroup = new THREE.Group();
  headGroup.name = 'FlowerHead';
  root.add(headGroup);

  const petalRecords: PetalInstanceRecord[] = [];
  const petalMaterials: PetalMaterialHandle[] = [];

  const plant = buildPlant(rng, morphology, materials, isSoftwareGl);
  root.add(plant.group);

  const reproductiveMaterials = materials.createReproductive();
  headGroup.add(buildReproductive(rng, morphology, reproductiveMaterials));

  coreLight.name = 'FlowerCoreLight';
  headGroup.add(coreLight);

  buildPetals(rng, morphology, materials, isSoftwareGl, headGroup, petalRecords, petalMaterials);

  const setScale = (scale: number) => {
    root.scale.setScalar(Math.max(0.01, scale));
    root.updateMatrixWorld(true);
  };

  const setOpenness = (openness: number, stagger = 0) => {
    const progress = THREE.MathUtils.clamp(openness / opennessMax, 0, 1);
    const staggerAmount = THREE.MathUtils.clamp(stagger, 0, 1);

    // 含苞收拢系数：形态里的 baseTilt 描述的是**盛开时**花瓣的外倾角
    // （外层 0.52–0.66 rad），只靠 openTiltBoost 的增量无法把花收回花苞。
    // 因此开放度低时把 baseTilt 整体压到 0.3 倍（花瓣近直立成杯），
    // 在开放度 0.62 处平滑回到 1 —— 默认盛开度（0.78）及更高时系数恰为 1，
    // 盛开形态与既有拟合结果完全一致，只是「含苞」终于成立。
    const openT = THREE.MathUtils.clamp(progress / 0.62, 0, 1);
    const budTiltFactor = 0.3 + 0.7 * openT * openT * (3 - 2 * openT);

    for (const rec of petalRecords) {
      const delay = rec.openDelay * staggerAmount;
      const localProgress =
        delay >= 0.999 ? 1 : THREE.MathUtils.clamp((progress - delay) / (1 - delay), 0, 1);
      const localOpenness = localProgress * opennessMax;
      rec.mesh.rotation.x = rec.baseTilt * budTiltFactor + localOpenness * rec.openTiltBoost;
      rec.mesh.position.z =
        rec.baseRadius * (0.8 + 0.2 * budTiltFactor) + localOpenness * 0.14 * rec.layerRatio;
    }
    root.updateMatrixWorld(true);
  };

  const applyColors = (colors: FlowerColorSet) => {
    for (const handle of petalMaterials) handle.applyColors(colors);
    reproductiveMaterials.applyColors(colors);
    coreLight.color.set(colors.core);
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
    const speedFactor = Math.max(0.15, swaySpeed);
    const safeDelta = Math.min(0.05, Math.max(0, delta));

    // 共享风场：低频主风 + 更慢的阵风包络，整株共用同一个方向
    const wind =
      Math.sin(elapsed * 0.58 * speedFactor) * 0.65 +
      Math.sin(elapsed * 0.23 * speedFactor + 1.7) * 0.35;

    // 主茎沿高度连续弯曲：顶点着色器负责茎身，JS 同步挂点、花托与花头
    const stemBendX = wind * 0.045;
    const stemBendZ = Math.sin(elapsed * 0.34 * speedFactor + 1.1) * 0.035;
    plant.stem.setBend(stemBendX, stemBendZ);
    plant.flowerBase.position.x = stemBendX;
    plant.flowerBase.position.z = stemBendZ;
    headGroup.position.x = stemBendX;
    headGroup.position.z = stemBendZ;

    for (const sway of plant.leafSways) {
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

    // 花头相对主茎的轻微惯性滞后
    const headTargetX = wind * 0.012;
    const headTargetZ = Math.sin(elapsed * 0.37 * speedFactor + 0.9) * 0.008;
    headVX += ((headTargetX - headX) * 9.5 - headVX * 3.8) * safeDelta;
    headVZ += ((headTargetZ - headZ) * 9.5 - headVZ * 3.8) * safeDelta;
    headX += headVX * safeDelta;
    headZ += headVZ * safeDelta;
    headGroup.rotation.x = headX;
    headGroup.rotation.z = headZ;
    headGroup.updateMatrixWorld(true);

    _heartWorldPos.set(0, 0.44, 0).applyMatrix4(headGroup.matrixWorld);

    const frame: FlowerFrameState = {
      elapsed,
      swaySpeed,
      glowIntensity,
      surgeWave,
      heartWorldPos: _heartWorldPos,
    };
    for (const handle of petalMaterials) handle.update(frame);
  };

  applyColors(initialColors);
  setOpenness(initialOpenness);
  setScale(1);

  return {
    root,
    headGroup,
    petalRecords,
    petalMaterials,
    setScale,
    setOpenness,
    applyColors,
    update,
  };
}

/**
 * 构建花瓣轮。
 *
 * 每片花瓣拥有**独立的曲面参数与几何**，而不是在一轮里共享 3 个变体：
 * 真实的重瓣花冠里没有两片完全相同的花瓣，共享变体是“复制感”的主要来源。
 */
function buildPetals(
  rng: () => number,
  morphology: FlowerMorphology,
  materials: FlowerMaterialKit,
  isSoftwareGl: boolean,
  headGroup: THREE.Group,
  petalRecords: PetalInstanceRecord[],
  petalMaterials: PetalMaterialHandle[],
): void {
  const { variance, petalSegments, petalThickness } = morphology;
  const totalLayers = morphology.whorls.length;
  const layerDenominator = Math.max(1, totalLayers - 1);

  morphology.whorls.forEach((spec: PetalWhorlSpec, whorlIndex: number) => {
    const layerRatio = whorlIndex / layerDenominator;
    // 轮与轮之间用黄金角错开，避免上下轮花瓣对齐成放射状“辐条”
    const whorlPhase = whorlIndex * GOLDEN_ANGLE;

    for (let i = 0; i < spec.count; i++) {
      const angle =
        whorlPhase + (i / spec.count) * TAU + randRange(rng, -0.06, 0.06);

      const sizeJitter = randRange(rng, variance.sizeJitter[0], variance.sizeJitter[1]);
      const lengthJitter = randRange(rng, variance.lengthJitter[0], variance.lengthJitter[1]);
      const phase = spec.profile.phase + randRange(rng, -variance.phaseJitter, variance.phaseJitter);

      // 每片花瓣独立扰动轮廓与起伏，得到真正的个体差异
      const profile: PetalProfile = {
        ...spec.profile,
        width: spec.profile.width * sizeJitter,
        length: spec.profile.length * lengthJitter,
        phase,
        notchDepth: spec.profile.notchDepth * randRange(rng, 0.6, 1.35),
        marginWave: spec.profile.marginWave * randRange(rng, 0.6, 1.4),
        ruffleAmp: spec.profile.ruffleAmp * randRange(rng, 0.8, 1.2),
        twist: spec.profile.twist + randRange(rng, -0.06, 0.06),
      };

      const geometry = createPetalGeometryFromProfile(profile, {
        uSegments: petalSegments.u,
        vSegments: petalSegments.v,
        thickness: petalThickness,
      });

      const tint = new THREE.Color(1, 1, 1);
      const value = 1 + randRange(rng, -variance.valueJitter, variance.valueJitter);
      const hueShift = randRange(rng, -variance.tintJitter, variance.tintJitter);
      tint.setRGB(value * (1 + hueShift), value, value * (1 - hueShift));

      const roughness = 0.62 + layerRatio * 0.1 + randRange(
        rng,
        -variance.roughnessJitter,
        variance.roughnessJitter,
      );

      const handle = materials.createPetal({
        whorlIndex,
        petalIndex: i,
        layerRatio,
        profile,
        tint,
        roughness,
      });
      petalMaterials.push(handle);

      const pivot = new THREE.Group();
      pivot.rotation.y = angle;

      const mesh = new THREE.Mesh(geometry, handle.material);
      // 覆瓦状卷叠 + 径向错位：让相邻花瓣像瓦片一样互相压叠，而不是共面穿插
      const shingle = (i % 2 === 0 ? 1 : -1) * variance.shingleOffset;
      mesh.position.set(
        0,
        spec.baseY + randRange(rng, -0.02, 0.02),
        spec.radius + shingle,
      );
      // Euler XYZ：顶点先绕自身长轴卷叠，再向外倾斜
      mesh.rotation.order = 'XYZ';
      mesh.rotation.x = spec.baseTilt;
      mesh.rotation.y = variance.imbricateRoll + randRange(rng, -0.04, 0.04);
      mesh.rotation.z = randRange(rng, -0.07, 0.07);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;

      pivot.add(mesh);
      headGroup.add(pivot);

      petalRecords.push({
        pivot,
        mesh,
        profile,
        layerRatio,
        baseTilt: spec.baseTilt + randRange(rng, -variance.tiltJitter, variance.tiltJitter),
        openTiltBoost: spec.openTiltBoost,
        openDelay: spec.openDelay,
        baseY: mesh.position.y,
        baseRadius: mesh.position.z,
        hasDew: spec.hasDew,
      });
    }
  });
}

interface PlantParts {
  group: THREE.Group;
  leafSways: LeafSwayRecord[];
  stem: StemBendHandle;
  flowerBase: THREE.Group;
}

/** 构建主茎、可见叶柄、复叶、侧生花苞与花托花萼 */
function buildPlant(
  rng: () => number,
  morphology: FlowerMorphology,
  materials: FlowerMaterialKit,
  isSoftwareGl: boolean,
): PlantParts {
  const group = new THREE.Group();
  group.name = 'FlowerPlant';

  const stemSpec = morphology.stem;
  const stemCurve = new THREE.CatmullRomCurve3(
    stemSpec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );

  const baseY = Math.min(...stemSpec.points.map((p) => p[1]));
  const topY = Math.max(...stemSpec.points.map((p) => p[1]));
  const stem = materials.createStem({
    baseY,
    topY,
    visibleBottomY: Math.min(stemSpec.foliageSpan[0], stemSpec.foliageSpan[1]),
  });

  const stemGeo = createTaperedTubeGeometry(
    stemCurve,
    stemSpec.tubularSegments,
    stemSpec.radiusStart,
    stemSpec.radiusEnd,
    stemSpec.radialSegments,
  );
  const stemMesh = new THREE.Mesh(stemGeo, stem.material);
  stemMesh.castShadow = !isSoftwareGl;
  group.add(stemMesh);

  const flowerBase = new THREE.Group();
  flowerBase.name = 'FlowerBase';
  group.add(flowerBase);

  const petioleMaterial = stem.plainMaterial;
  const leafMaterial = materials.createLeaf();
  const sepalMaterial = materials.createSepal();

  const foliage = morphology.foliage;
  const leafGeo = createLeafGeometryFromProfile(
    foliage.leafProfile,
    foliage.uSegments,
    foliage.vSegments,
  );
  const leafSways: LeafSwayRecord[] = [];

  for (const node of foliage.nodes) {
    const anchor = pointAtHeight(stemCurve, stemSpec.foliageSpan, node.t);
    const swayGroup = new THREE.Group();
    swayGroup.position.copy(anchor);
    swayGroup.rotation.y = node.yaw;
    group.add(swayGroup);

    // 可见叶柄：把复叶真正连接到主茎，而不是直接贴在茎上
    if (node.petioleLength > 0.001) {
      const petioleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.02, node.petioleLift * 0.55, node.petioleLength * 0.5),
        new THREE.Vector3(0, node.petioleLift, node.petioleLength),
      ]);
      const petiole = new THREE.Mesh(
        createTaperedTubeGeometry(petioleCurve, 10, 0.03, 0.018, 6),
        petioleMaterial,
      );
      petiole.castShadow = !isSoftwareGl;
      swayGroup.add(petiole);
    }

    const leafPivot = new THREE.Group();
    leafPivot.position.set(0, node.petioleLift, node.petioleLength);

    // 复叶主轴：让小叶沿短轴分布，而不是从同一点呈扇形展开
    const rachisCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, foliage.rachisLift * 0.6, foliage.rachisLength * 0.54),
      new THREE.Vector3(0, foliage.rachisLift, foliage.rachisLength),
    ]);
    const rachis = new THREE.Mesh(
      createTaperedTubeGeometry(rachisCurve, 8, 0.014, 0.008, 5),
      petioleMaterial,
    );
    rachis.castShadow = !isSoftwareGl;
    leafPivot.add(rachis);

    for (const leafletSpec of foliage.leaflets) {
      const leaflet = new THREE.Mesh(leafGeo, leafMaterial);
      leaflet.position.set(0, 0, leafletSpec.t * foliage.rachisLength * node.leafletScale);
      // 每片小叶独立扰动：真实植株上没有两片完全相同的叶
      leaflet.scale.setScalar(
        node.leafletScale * leafletSpec.scale * randRange(rng, 0.92, 1.08),
      );
      leaflet.rotation.x = node.pitch + randRange(rng, -0.09, 0.09);
      leaflet.rotation.z = leafletSpec.angle + randRange(rng, -0.06, 0.06);
      leaflet.rotation.y = randRange(rng, -0.16, 0.16);
      leaflet.castShadow = !isSoftwareGl;
      leaflet.receiveShadow = !isSoftwareGl;
      leafPivot.add(leaflet);
    }

    swayGroup.add(leafPivot);
    leafSways.push(createLeafSway(swayGroup, node, anchor, baseY, topY));
  }

  // 花托 + 花萼
  const calyx = morphology.calyx;
  const receptacleGeo = new THREE.LatheGeometry(
    calyx.receptacleProfile.map(([r, y]) => new THREE.Vector2(r, y)),
    calyx.receptacleSegments,
  );
  const receptacle = new THREE.Mesh(receptacleGeo, petioleMaterial);
  receptacle.castShadow = !isSoftwareGl;
  flowerBase.add(receptacle);

  const sepalGeo = createPetalGeometryFromProfile(calyx.sepalProfile, {
    uSegments: 12,
    vSegments: 16,
  });
  for (let i = 0; i < calyx.sepalCount; i++) {
    const sepalPivot = new THREE.Group();
    sepalPivot.rotation.y = (i / calyx.sepalCount) * TAU + randRange(rng, -0.1, 0.1);
    const sepal = new THREE.Mesh(sepalGeo, sepalMaterial);
    sepal.position.set(0, calyx.sepalBaseY, calyx.sepalRadius);
    sepal.rotation.x = calyx.sepalTilt + randRange(rng, -0.06, 0.06);
    sepal.castShadow = !isSoftwareGl;
    sepalPivot.add(sepal);
    flowerBase.add(sepalPivot);
  }

  if (morphology.sideBud) {
    group.add(
      buildSideBud(
        rng,
        morphology,
        materials,
        pointAtHeight(stemCurve, stemSpec.foliageSpan, morphology.sideBud.t),
        petioleMaterial,
        sepalMaterial,
        isSoftwareGl,
      ),
    );
  }

  return { group, leafSways, stem, flowerBase };
}

/**
 * 在茎曲线上取指定高度的挂点。
 *
 * `foliageSpan` 声明了叶序所在的可见高度区间；节点的 `t` 在该区间内解释。
 * 用二分法在曲线参数上求解，而不是按弧长比例取点，
 * 这样茎向画外延长多少都不会带动叶片位置。
 */
function pointAtHeight(
  curve: THREE.CatmullRomCurve3,
  span: [number, number],
  t: number,
): THREE.Vector3 {
  const targetY = THREE.MathUtils.lerp(span[0], span[1], THREE.MathUtils.clamp(t, 0, 1));
  const sample = new THREE.Vector3();

  let lo = 0;
  let hi = 1;
  // 茎在高度上单调（自上而下），因此可以对 y 做二分
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    curve.getPoint(mid, sample);
    if (sample.y > targetY) lo = mid;
    else hi = mid;
  }
  return curve.getPoint((lo + hi) * 0.5);
}

function createLeafSway(
  group: THREE.Group,
  node: LeafNodeSpec,
  anchor: THREE.Vector3,
  baseY: number,
  topY: number,
): LeafSwayRecord {
  const span = Math.max(0.001, topY - baseY);
  return {
    group,
    phase: node.swayPhase,
    stiffness: 7.2,
    damping: 3.4,
    amplitude: 0.055 * (0.8 + node.leafletScale * 0.25),
    baseX: anchor.x,
    baseZ: anchor.z,
    heightRatio: THREE.MathUtils.clamp((anchor.y - baseY) / span, 0, 1),
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
  };
}

function buildSideBud(
  rng: () => number,
  morphology: FlowerMorphology,
  materials: FlowerMaterialKit,
  anchor: THREE.Vector3,
  stemMaterial: THREE.Material,
  sepalMaterial: THREE.Material,
  isSoftwareGl: boolean,
): THREE.Group {
  const spec = morphology.sideBud!;
  const budGroup = new THREE.Group();
  budGroup.name = 'SideBud';
  budGroup.position.copy(anchor);
  budGroup.rotation.y = spec.yaw;

  const len = spec.pedicelLength;
  const pedicelCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, len * 0.2, len * 0.5),
    new THREE.Vector3(0.03, len * 0.5, len),
  ]);
  const pedicel = new THREE.Mesh(
    createTaperedTubeGeometry(pedicelCurve, 8, 0.022, 0.014, 5),
    stemMaterial,
  );
  pedicel.castShadow = !isSoftwareGl;
  budGroup.add(pedicel);

  const budCenter = new THREE.Vector3(0.03, len * 0.62, len * 1.08);
  const bud = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 18, 14),
    materials.createBud(),
  );
  bud.position.copy(budCenter);
  bud.scale.set(spec.scale, spec.scale * 1.35, spec.scale * 0.9);
  bud.castShadow = !isSoftwareGl;
  budGroup.add(bud);

  const sepalGeo = new THREE.ConeGeometry(0.034, 0.13, 8);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * TAU + randRange(rng, -0.2, 0.2);
    const sepal = new THREE.Mesh(sepalGeo, sepalMaterial);
    sepal.position.set(
      budCenter.x + Math.cos(angle) * 0.055 * spec.scale,
      budCenter.y - 0.055 * spec.scale,
      budCenter.z + Math.sin(angle) * 0.055 * spec.scale,
    );
    sepal.rotation.z = Math.cos(angle) * 0.45;
    sepal.rotation.x = Math.sin(angle) * 0.45;
    budGroup.add(sepal);
  }

  return budGroup;
}

/** 构建心皮、黄金角花丝、花药与花粉 */
function buildReproductive(
  rng: () => number,
  morphology: FlowerMorphology,
  materials: ReproductiveMaterials,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Reproductive';
  const spec = morphology.reproductive;

  const carpelGeo = new THREE.CapsuleGeometry(spec.carpelRadius, spec.carpelHeight, 8, 14);
  const carpelMat = materials.carpel;
  for (let i = 0; i < spec.carpelCount; i++) {
    const angle = (i / spec.carpelCount) * TAU + 0.25;
    const carpel = new THREE.Mesh(carpelGeo, carpelMat);
    carpel.position.set(
      Math.cos(angle) * spec.carpelRingRadius,
      spec.carpelHeight * 1.35,
      Math.sin(angle) * spec.carpelRingRadius,
    );
    carpel.rotation.z = -Math.cos(angle) * 0.22;
    carpel.rotation.x = Math.sin(angle) * 0.22;
    group.add(carpel);
  }

  const filamentGeo = createCurvedFilamentGeometry(spec.filamentHeight);
  const antherGeo = new THREE.CapsuleGeometry(0.019, 0.036, 6, 8);

  const filaments = new THREE.InstancedMesh(
    filamentGeo,
    materials.filament,
    spec.filamentCount,
  );
  const anthers = new THREE.InstancedMesh(
    antherGeo,
    materials.anther,
    spec.filamentCount,
  );

  const dummy = new THREE.Object3D();
  const antherDummy = new THREE.Object3D();
  const tipOffset = new THREE.Vector3();
  const antherTips: THREE.Vector3[] = [];

  for (let i = 0; i < spec.filamentCount; i++) {
    const t = i / Math.max(1, spec.filamentCount);
    const angle = i * GOLDEN_ANGLE;
    const radius = spec.filamentRadiusInner + (spec.filamentRadiusOuter - spec.filamentRadiusInner) * Math.sqrt(t);
    const tiltOut = 0.18 + (0.72 - 0.18) * t + randRange(rng, -0.07, 0.07);
    const heightScale = randRange(rng, 0.82, 1.2);

    dummy.position.set(Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius);
    dummy.rotation.set(0, -angle + Math.PI * 0.5 + randRange(rng, -0.14, 0.14), 0);
    dummy.rotateX(tiltOut);
    dummy.scale.set(1, heightScale, 1);
    dummy.updateMatrix();
    filaments.setMatrixAt(i, dummy.matrix);

    // 与 createCurvedFilamentGeometry 曲线末梢 (0, height, 0.072) 精确对接
    tipOffset.set(0, spec.filamentHeight * heightScale, 0.072).applyMatrix4(dummy.matrix);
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

  if (spec.pollenPerAnther > 0) {
    const pollenCount = antherTips.length * spec.pollenPerAnther;
    const pollen = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0065, 6, 4),
      materials.pollen,
      pollenCount,
    );
    pollen.name = 'AntherPollen';
    const pollenDummy = new THREE.Object3D();
    let pollenIndex = 0;
    for (const tip of antherTips) {
      for (let j = 0; j < spec.pollenPerAnther; j++) {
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
  }

  return group;
}

/** 带自然拱弯弧度的花丝几何 */
export function createCurvedFilamentGeometry(height = 0.44): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, height * 0.36, 0.045),
    new THREE.Vector3(0.008, height * 0.74, 0.095),
    new THREE.Vector3(0, height, 0.072),
  ]);
  return new THREE.TubeGeometry(curve, 12, 0.0095, 6, false);
}
