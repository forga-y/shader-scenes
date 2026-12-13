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
        color: new THREE.Color('#1f442d'),
        roughness: 0.56,
        metalness: 0.01,
        sheen: 0.3,
        sheenColor: new THREE.Color('#6f8f63'),
        clearcoat: 0.14,
        clearcoatRoughness: 0.48,
        envMapIntensity: 0.3,
        side: THREE.DoubleSide,
        shadowSide: THREE.DoubleSide,
      }),
    createBud: () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#4f6b42'),
        roughness: 0.5,
        metalness: 0.01,
        sheen: 0.22,
        sheenColor: new THREE.Color('#b06a78'),
        clearcoat: 0.16,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.26,
      }),
    createReproductive: () => createReproductiveMaterials(),
  };

  const coreLight = new THREE.PointLight(initialPalette.coreLightColor, 0.6, 3.2, 2.0);
  // 抬高到心皮上方：贴着心皮放会把花心烧成一团白
  coreLight.position.set(0, 0.72, 0);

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
