import * as THREE from 'three';
import type {
  FlowerColorSet,
  ReproductiveMaterials,
} from '../../../../sources/procedural/botanical';

/**
 * 生殖结构材质：心皮、花丝、花药、花粉。
 *
 * 关键约束：花药是**高光点**而不是光源。
 * 上一版 emissiveIntensity 1.45 会把整簇花蕊烧成一团白，
 * 丢失花丝与花药的形态；这里把自发光压到“只有花药顶端发亮”的程度。
 */
export function createReproductiveMaterials(): ReproductiveMaterials {
  const filament = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b89a5a'),
    emissive: new THREE.Color('#8c4a06'),
    emissiveIntensity: 0.12,
    roughness: 0.54,
    metalness: 0.02,
  });

  const anther = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8a6028'),
    emissive: new THREE.Color('#7a3e00'),
    emissiveIntensity: 0.07,
    roughness: 0.48,
    metalness: 0.04,
  });

  const pistil = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e9a23b'),
    emissive: new THREE.Color('#9d174d'),
    emissiveIntensity: 0.16,
    roughness: 0.42,
    sheen: 0.5,
    sheenColor: new THREE.Color('#fda4af'),
  });

  const pollen = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d4b36a'),
    emissive: new THREE.Color('#d49e2e'),
    emissiveIntensity: 0.22,
    roughness: 0.52,
    metalness: 0.04,
  });

  return {
    carpel: pistil,
    filament,
    anther,
    pollen,
    applyColors: (colors: FlowerColorSet) => {
      anther.emissive.set(colors.stamen);
      filament.emissive.set(colors.core);
      pistil.emissive.set(colors.glow);
    },
  };
}
