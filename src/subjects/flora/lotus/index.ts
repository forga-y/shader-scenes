import * as THREE from 'three';
import {
  createPetalGeometryFromProfile,
  createPetalProfile,
  evaluatePetalPoint,
  type PetalProfile,
} from '../../../sources/procedural/botanical/petalProfile';
import { GOLDEN_ANGLE, TAU, lerp } from '../../../utils/math';
import { createSeededRandom, randRange } from '../../../utils/random';
import { createLotusDewSystem, type LotusDewEventSpec, type LotusDewSystem } from './dew';
import { LOTUS_DEW_SITES, LOTUS_HEAD_LIFT, LOTUS_TIERS } from './morphology';
import { DEFAULT_LOTUS_PALETTE, type LotusFlowerPalette } from './palette';
import {
  applyLotusPetalPalette,
  createLotusLightState,
  createLotusPetalMaterial,
  createLotusPetalPaletteUniforms,
  type LotusLightState,
  type LotusPetalPaletteUniforms,
} from './petalMaterial';
import { createLotusReceptacle, type LotusReceptacle } from './receptacle';
import { createLotusStalk, type LotusStalk } from './stalk';

export { createLotusDewSystem } from './dew';
export type { LotusDewEventSpec, LotusDewSystem } from './dew';
export { LOTUS_DEW_SITES, LOTUS_HEAD_LIFT, LOTUS_TIERS } from './morphology';
export { DEFAULT_LOTUS_PALETTE } from './palette';
export type { LotusFlowerPalette } from './palette';
export type { LotusLightState } from './petalMaterial';
export type { LotusStalk } from './stalk';
export { createWitheredGardenSubject, WITHERED_LAYERS } from './witheredGarden';
export type { WitheredGardenSubject, WitheredLayerSpec } from './witheredGarden';

/**
 * 莲花主体（物理主体轨道）。
 *
 * 对外只暴露「一朵半开莲」该有的能力：开合姿态、灯光状态、瓣尖坐标、换色、释放。
 * 它不知道时间轴有几幕、水面怎么写、光束从哪里来——那些是效果层与场景的事。
 *
 * 组成：
 * - 三层花瓣（外 12 / 中 10 / 内 8）：参数化花瓣曲面 + 水墨纤维着色器；
 * - 花托（莲蓬）+ 雄蕊环：物理 PBR 材质，由场景布光与花心暖光点亮；
 * - 荷梗（花梗）：一段出水渐细茎，把花头托离水面（见 `stalk.ts`）；
 * - 花心暖光：一盏暖蜡点光，让花托、雄蕊与露珠内侧有真实受光；
 * - 两颗主露珠（可选）：由场景按进度驱动凝出与坠落。
 */

export interface LotusPetalRecord {
  tierIndex: number;
  index: number;
  /** 绕花轴的方位角 */
  angle: number;
  baseY: number;
  radius: number;
  closedTilt: number;
  openTilt: number;
  narrativeBoost: number;
  /** 瓣尖在花瓣局部坐标里的位置（u=0, v=1） */
  tipLocal: THREE.Vector3;
  /** 该片花瓣实际使用的曲面参数（含个体扰动） */
  profile: PetalProfile;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  /** 每片花瓣的轻颤相位 */
  phase: number;
  /** 每片花瓣的倾角/卷叠个体扰动 */
  tiltJitter: number;
  rollJitter: number;
}

export interface LotusSubjectOptions {
  palette?: LotusFlowerPalette;
  /** 半开基准度 0..1：0 为花苞，1 为最舒展的半开姿态 */
  bloomOpen?: number;
  /** 叙事外张量 0..1（叠加额外外张角） */
  narrativeOpen?: number;
  isSoftwareGl: boolean;
  envMap: THREE.Texture;
  /** 两滴主露珠的事件表；省略时不创建露珠系统 */
  dewEvents?: LotusDewEventSpec[];
  seed?: number;
}

export interface LotusSubject {
  root: THREE.Group;
  headGroup: THREE.Group;
  lights: LotusLightState;
  coreLight: THREE.PointLight;
  petals: LotusPetalRecord[];
  receptacle: LotusReceptacle;
  /** 出水荷梗（花梗）：把花托托离水面 */
  stalk: LotusStalk;
  dew: LotusDewSystem | null;
  setPose(bloomOpen: number, narrativeOpen: number): void;
  setCoreLightEnergy(energy: number): void;
  applyPalette(palette: LotusFlowerPalette): void;
  /** 某片花瓣瓣尖的当前世界坐标（需在 setPose 之后调用） */
  getTipWorld(tierIndex: number, index: number, out: THREE.Vector3): THREE.Vector3;
  /** 取露珠事件对应花瓣的瓣尖世界坐标（按 id 查表） */
  getDewTipWorld(id: string, out: THREE.Vector3): THREE.Vector3;
  /** 两滴主露珠的落点（水面 xz）：按当前姿态的瓣尖向外投影到水面 */
  getDewImpactXZ(id: string, out: [number, number]): [number, number];
  update(elapsed: number, progress: number, reducedMotion: boolean): void;
  dispose(): void;
}

const _tip = new THREE.Vector3();

export function createLotusSubject(options: LotusSubjectOptions): LotusSubject {
  const {
    palette = DEFAULT_LOTUS_PALETTE,
    isSoftwareGl,
    envMap,
    seed = 20260621,
  } = options;

  const rng = createSeededRandom(seed);
  const root = new THREE.Group();
  root.name = 'lotus-subject';
  const headGroup = new THREE.Group();
  headGroup.name = 'lotus-head';
  // 花头整体抬离水面，由荷梗托住；花托底部仍在梗顶之上
  headGroup.position.y = LOTUS_HEAD_LIFT;
  root.add(headGroup);

  const lights = createLotusLightState();
  const paletteUniforms: LotusPetalPaletteUniforms = createLotusPetalPaletteUniforms(palette);

  const disposables: { dispose: () => void }[] = [];
  const petalMaterials: THREE.ShaderMaterial[] = [];

  // ---- 花瓣：三层 ----
  const petals: LotusPetalRecord[] = [];
  const totalLayers = LOTUS_TIERS.length;

  LOTUS_TIERS.forEach((tier, tierIndex) => {
    const layerRatio = totalLayers > 1 ? tierIndex / (totalLayers - 1) : 0;
    // 每轮用黄金角错开，避免上下轮对齐成辐条
    const whorlPhase = tierIndex * GOLDEN_ANGLE;

    for (let i = 0; i < tier.count; i += 1) {
      const angle = whorlPhase + (i / tier.count) * TAU + randRange(rng, -0.05, 0.05);
      const lengthJitter = randRange(rng, 0.94, 1.06);
      const widthJitter = randRange(rng, 0.93, 1.07);
      const phase = tier.profile.phase + randRange(rng, -0.35, 0.35);

      const profile: PetalProfile = createPetalProfile({
        ...tier.profile,
        width: tier.profile.width * widthJitter,
        length: tier.profile.length * lengthJitter,
        phase,
      });

      const geometry = createPetalGeometryFromProfile(profile, {
        uSegments: 32,
        vSegments: 40,
        thickness: tier.thickness,
      });
      disposables.push(geometry);

      const material = createLotusPetalMaterial(lights, paletteUniforms, {
        layerRatio,
        phase: phase * 1.7 + randRange(rng, -0.4, 0.4),
        valueJitter: randRange(rng, 0.93, 1.05),
      });
      petalMaterials.push(material);
      disposables.push(material);

      const pivot = new THREE.Group();
      pivot.rotation.y = angle;

      const mesh = new THREE.Mesh(geometry, material);
      const shingle = (i % 2 === 0 ? 1 : -1) * tier.shingle;
      mesh.position.set(
        0,
        tier.baseY + randRange(rng, -0.012, 0.012),
        tier.radius + shingle,
      );
      mesh.rotation.order = 'XYZ';
      mesh.rotation.y = tier.imbricateRoll + randRange(rng, -0.04, 0.04);
      mesh.rotation.z = randRange(rng, -0.06, 0.06);
      mesh.frustumCulled = false;

      pivot.add(mesh);
      headGroup.add(pivot);

      const tipLocal = new THREE.Vector3();
      evaluatePetalPoint(0, 1, profile, tipLocal);

      petals.push({
        tierIndex,
        index: i,
        angle,
        baseY: mesh.position.y,
        radius: mesh.position.z,
        closedTilt: tier.closedTilt,
        openTilt: tier.openTilt,
        narrativeBoost: tier.narrativeBoost,
        tipLocal,
        profile,
        pivot,
        mesh,
        phase: randRange(rng, 0, TAU),
        tiltJitter: randRange(rng, -0.045, 0.045),
        rollJitter: mesh.rotation.z,
      });
    }
  });

  // ---- 花托（莲蓬）+ 雄蕊环 ----
  const receptacle = createLotusReceptacle(seed + 11);
  headGroup.add(receptacle.group);
  disposables.push(receptacle);

  // ---- 荷梗（花梗）：从水下伸到花托底部 ----
  const stalk = createLotusStalk({ lights, palette, lift: LOTUS_HEAD_LIFT });
  root.add(stalk.mesh);
  disposables.push(stalk);

  // ---- 花心暖光（真实点光，照亮花托 / 雄蕊 / 露珠内侧） ----
  const coreLight = new THREE.PointLight(new THREE.Color(palette.coreLight), 0.3, 1.9, 2.0);
  coreLight.position.set(0, 0.5, 0);
  headGroup.add(coreLight);

  // ---- 主露珠系统（两滴，由场景传入事件表） ----
  const dew = options.dewEvents
    ? createLotusDewSystem({ events: options.dewEvents, isSoftwareGl, envMap })
    : null;

  // ---- 姿态 ----
  const setPose = (bloomOpen: number, narrativeOpen: number): void => {
    const open = THREE.MathUtils.clamp(bloomOpen, 0, 1);
    const narrative = Math.max(0, narrativeOpen);
    for (const rec of petals) {
      const baseTilt = lerp(rec.closedTilt, rec.openTilt, open);
      rec.mesh.rotation.x = baseTilt + narrative * rec.narrativeBoost + rec.tiltJitter;
    }
  };

  const findPetal = (tierIndex: number, index: number): LotusPetalRecord | null =>
    petals.find((p) => p.tierIndex === tierIndex && p.index === index) ?? null;

  const dewPetalMap: Record<string, LotusPetalRecord | null> = {
    right: findPetal(LOTUS_DEW_SITES.right.tier, LOTUS_DEW_SITES.right.petal),
    left: findPetal(LOTUS_DEW_SITES.left.tier, LOTUS_DEW_SITES.left.petal),
  };

  const getTipWorld = (tierIndex: number, index: number, out: THREE.Vector3): THREE.Vector3 => {
    const rec = findPetal(tierIndex, index);
    if (!rec) return out.set(0, 0.6, 0);
    root.updateMatrixWorld(true);
    return out.copy(rec.tipLocal).applyMatrix4(rec.mesh.matrixWorld);
  };

  const getDewTipWorld = (id: string, out: THREE.Vector3): THREE.Vector3 => {
    const rec = dewPetalMap[id];
    if (!rec) return out.set(0, 0.6, 0);
    root.updateMatrixWorld(true);
    return out.copy(rec.tipLocal).applyMatrix4(rec.mesh.matrixWorld);
  };

  const getDewImpactXZ = (id: string, out: [number, number]): [number, number] => {
    getDewTipWorld(id, _tip);
    // 落点略向花心收一点：水珠基本是垂直落下，带一点向内的初速度
    out[0] = _tip.x * 0.88;
    out[1] = _tip.z * 0.88;
    return out;
  };

  setPose(options.bloomOpen ?? 0.62, options.narrativeOpen ?? 0);

  return {
    root,
    headGroup,
    lights,
    coreLight,
    petals,
    receptacle,
    stalk,
    dew,
    setPose,
    setCoreLightEnergy(energy) {
      // 花心点光只负责给莲蓬 / 雄蕊 / 露珠内侧一点暖反光；过强会把花托颈与荷梗顶打成金色、
      // 把雄蕊打成霓虹灯针——所以压到很克制，暖芯的通透感主要交给花瓣着色器的 wax 项
      coreLight.intensity = 0.02 + 0.06 * Math.max(0, energy);
    },
    applyPalette(next) {
      applyLotusPetalPalette(paletteUniforms, next);
      receptacle.applyPalette(next);
      stalk.applyPalette(next);
      coreLight.color.set(next.coreLight);
    },
    getTipWorld,
    getDewTipWorld,
    getDewImpactXZ,
    update(elapsed, progress, reducedMotion) {
      // 花头极轻的摆动：整数倍频保证循环连续
      const motion = reducedMotion ? 0.35 : 1;
      headGroup.rotation.z = Math.sin(progress * TAU * 2 + 0.6) * 0.012 * motion;
      headGroup.rotation.x = Math.sin(progress * TAU * 3 + 1.4) * 0.007 * motion;
      lights.time.value = elapsed;
      lights.progress.value = progress;
      lights.motion.value = motion;
    },
    dispose() {
      for (const item of disposables) item.dispose();
      dew?.dispose();
    },
  };
}
