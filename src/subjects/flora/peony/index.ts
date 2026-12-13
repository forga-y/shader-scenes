import * as THREE from 'three';
import {
  buildFlower,
  type FlowerAssembly,
  type FlowerColorSet,
  type FlowerMaterialKit,
} from '../../../sources/procedural/botanical';
import type { FlowerLightRig } from '../shared/lightRig';
import {
  createBotanicalPetalTextures,
  type BotanicalPetalTextures,
} from './materials/petalTextures';
import {
  createPeonyLeafMaterial,
  createPeonyLeafTextures,
  type PeonyLeafTextures,
} from './materials/leafMaterial';
import { createStemBendMaterial } from './materials/stemMaterial';
import { createReproductiveMaterials } from './materials/stamenMaterial';
import { createPetalMaterial } from './materials/petalMaterial';
import { PEONY_MORPHOLOGY, PEONY_OPENNESS_MAX } from './morphology';
import { DEFAULT_PEONY_PALETTE, type PeonyPalette } from './palette';

export { PEONY_MORPHOLOGY, PEONY_OPENNESS_MAX };
export { DEFAULT_PEONY_PALETTE, type PeonyPalette };

/**
 * 牡丹物体实例。
 *
 * 对外只暴露“一个花”该有的能力：缩放、开合、换色、逐帧推进、释放。
 * 它不知道时间轴有几幕、背景是什么颜色、用哪套布光 mood——
 * 那些都是效果层的职责。
 */
export interface PeonySubject extends FlowerAssembly {
  /** 花瓣共享的程序化贴图（含厚度/法线/明细），切换配色时不重建 */
  textures: BotanicalPetalTextures;
  /** 叶片专用贴图（主脉/侧脉法线 + 叶绿素色差） */
  leafTextures: PeonyLeafTextures;
  /** 花心暖光：让花杯内壁有柔和的内散射，而不是靠花瓣自发光假装发光 */
  coreLight: THREE.PointLight;
  applyPalette: (palette: PeonyPalette) => void;
  /** 释放物体自己创建的贴图；几何与材质由 DisposableRegistry 的 trackObject 负责 */
  dispose: () => void;
}

export interface PeonySubjectOptions {
  /** 配色；省略时用物体自带的默认配色 */
  palette?: PeonyPalette;
  /** 初始盛开度（0–PEONY_OPENNESS_MAX） */
  openness?: number;
  /** 根节点缩放 */
  scale?: number;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  /** 世界空间灯向快照，来自 EffectContext.lighting */
  lighting: FlowerLightRig;
  /** 花心暖光强度，默认 0.18（花心是柔和暖核，不是灯泡） */
  coreLightIntensity?: number;
  seed?: number;
}

const toColorSet = (palette: PeonyPalette): FlowerColorSet => ({
  base: palette.base,
  mid: palette.mid,
  tip: palette.tip,
  glow: palette.glow,
  core: palette.core,
  stamen: palette.stamen,
});

/**
 * 创建一株牡丹。
 *
 * 这是 `src/subjects/flora/peony` 的唯一入口，也是“物体库”这一层的范式：
 *
 * - **形态**来自 `PEONY_MORPHOLOGY`（纯数据，见 `morphology.ts`）；
 * - **装配**来自通用 `buildFlower`（物种无关的解释器）；
 * - **材质身份**由本目录的 `materials/` 提供；
 * - 本函数只做“把三者接起来 + 管好自己创建的资源”。
 *
 * 因此任何场景都可以 `createPeonySubject()` 直接摆一朵牡丹，
 * 不需要 import 任何一个 `effects/` 下的模块。
 */
export function createPeonySubject(options: PeonySubjectOptions): PeonySubject {
  const {
    palette = DEFAULT_PEONY_PALETTE,
    openness = 0.78,
    scale = 1,
    isSoftwareGl,
    maxAnisotropy,
    lighting,
    coreLightIntensity = 0.18,
    seed = 20260412,
  } = options;

  const textures = createBotanicalPetalTextures(maxAnisotropy);
  const leafTextures = createPeonyLeafTextures(maxAnisotropy);

  const kit: FlowerMaterialKit = {
    createPetal: (ctx) => createPetalMaterial(ctx, textures, lighting),
    createLeaf: () => createPeonyLeafMaterial(leafTextures, lighting, isSoftwareGl),
    createStem: (geometry) => createStemBendMaterial(isSoftwareGl, geometry),
    createSepal: () =>
      new THREE.MeshPhysicalMaterial({
        // 萼片在冷夜中几乎不应被察觉，压暗并向蓝绿偏移。
        color: new THREE.Color('#132f28'),
        roughness: 0.62,
        metalness: 0.01,
        sheen: 0.22,
        sheenColor: new THREE.Color('#3f7068'),
        clearcoat: 0.08,
        clearcoatRoughness: 0.55,
        envMapIntensity: 0.18,
        side: THREE.DoubleSide,
        shadowSide: THREE.DoubleSide,
      }),
    createBud: () =>
      new THREE.MeshPhysicalMaterial({
        // 苞片同理，青绿被夜色压成灰蓝绿，只在逆光边缘露一点冷色。
        color: new THREE.Color('#2a3d30'),
        roughness: 0.58,
        metalness: 0.01,
        sheen: 0.18,
        sheenColor: new THREE.Color('#4f7068'),
        clearcoat: 0.1,
        clearcoatRoughness: 0.5,
        envMapIntensity: 0.2,
      }),
    createReproductive: () => createReproductiveMaterials(),
  };

  // 花心暖光位置抬到心皮上方足够远，让光在花瓣内壁柔和散射而不是把心皮烧白。
  const coreLight = new THREE.PointLight(palette.core, coreLightIntensity, 3.6, 2.0);
  coreLight.position.set(0, 0.9, 0);

  const assembly = buildFlower({
    morphology: PEONY_MORPHOLOGY,
    materials: kit,
    initialColors: toColorSet(palette),
    initialOpenness: openness,
    opennessMax: PEONY_OPENNESS_MAX,
    isSoftwareGl,
    seed,
    coreLight,
  });

  assembly.setScale(scale);

  return {
    ...assembly,
    textures,
    leafTextures,
    coreLight,
    applyPalette: (next: PeonyPalette) => {
      assembly.applyColors(toColorSet(next));
      coreLight.color.set(next.core);
    },
    dispose: () => {
      textures.dispose();
      leafTextures.dispose();
    },
  };
}
