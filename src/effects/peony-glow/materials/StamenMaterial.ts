import * as THREE from 'three';

export interface StamenMaterials {
  filament: THREE.MeshStandardMaterial;
  anther: THREE.MeshStandardMaterial;
  pistil: THREE.MeshPhysicalMaterial;
}

export function createStamenMaterials(): StamenMaterials {
  const filament = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fde68a'),
    emissive: new THREE.Color('#d97706'),
    emissiveIntensity: 0.42,
    roughness: 0.45,
    metalness: 0.05,
  });

  const anther = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff7cc'),
    emissive: new THREE.Color('#ffaa2b'),
    emissiveIntensity: 1.45,
    roughness: 0.26,
    metalness: 0.08,
  });

  const pistil = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#fbbf24'),
    emissive: new THREE.Color('#be185d'),
    emissiveIntensity: 0.32,
    roughness: 0.38,
    sheen: 0.55,
    sheenColor: new THREE.Color('#fda4af'),
  });

  return { filament, anther, pistil };
}
