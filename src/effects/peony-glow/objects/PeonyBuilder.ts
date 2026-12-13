import * as THREE from 'three';
import {
  buildFlower,
  type FlowerAssembly,
  type FlowerColorSet,
  type FlowerMaterialKit,
} from '../../../sources/procedural/botanical';
import type { PeonyPaletteSpec } from '../config';
import { createPetalMaterial, type PetalLightRig } from '../materials/PetalMaterial';
import {
  createBotanicalPetalTextures,
  type BotanicalPetalTextures,
} from '../materials/PetalTextureGenerator';
import {
  createPeonyLeafMaterial,
  createPeonyLeafTextures,
  type PeonyLeafTextures,
} from '../materials/LeafMaterial';
import { createStemBendMaterial } from '../materials/StemMaterial';
import { createReproductiveMaterials } from '../materials/StamenMaterial';
import { PEONY_MORPHOLOGY, PEONY_OPENNESS_MAX } from './PeonyMorphology';

export interface PeonyAssembly extends FlowerAssembly {
  textures: BotanicalPetalTextures;
  leafTextures: PeonyLeafTextures;
  coreLight: THREE.PointLight;
  applyPalette: (palette: PeonyPaletteSpec) => void;
}

const toColorSet = (palette: PeonyPaletteSpec): FlowerColorSet => ({
  base: palette.baseColor,
  mid: palette.midColor,
  tip: palette.tipColor,
  glow: palette.glowColor,
  core: palette.coreLightColor,
  stamen: palette.stamenColor,
});

/**
 * 牡丹装配入口。
 *
 * 这里不再有任何形态逻辑：形态来自 `PEONY_MORPHOLOGY`，
 * 装配来自通用 `buildFlower`，本文件只负责把牡丹的材质身份接上去。
 * 换一种花只需要换一份形态数据和一套材质套件。
 */
export function buildPeonyAssembly(
  initialPalette: PeonyPaletteSpec,
  initialOpenness: number,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  lights: PetalLightRig,
): PeonyAssembly {
  const textures = createBotanicalPetalTextures(maxAnisotropy);
  const leafTextures = createPeonyLeafTextures(maxAnisotropy);

  const kit: FlowerMaterialKit = {
    createPetal: (ctx) => createPetalMaterial(ctx, textures, lights),
    createLeaf: () => createPeonyLeafMaterial(leafTextures, lights, isSoftwareGl),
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

  // 花心暖光强度压低：参考图中花心是柔和的暖核，不是灯泡。
  // 继续抬高到心皮上方足够远，让光在花瓣内壁柔和散射。
  const coreLight = new THREE.PointLight(initialPalette.coreLightColor, 0.18, 3.6, 2.0);
  coreLight.position.set(0, 0.9, 0);

  const assembly = buildFlower({
    morphology: PEONY_MORPHOLOGY,
    materials: kit,
    initialColors: toColorSet(initialPalette),
    initialOpenness,
    opennessMax: PEONY_OPENNESS_MAX,
    isSoftwareGl,
    seed: 20260412,
    coreLight,
  });

  return {
    ...assembly,
    textures,
    leafTextures,
    coreLight,
    applyPalette: (palette: PeonyPaletteSpec) => assembly.applyColors(toColorSet(palette)),
  };
}
