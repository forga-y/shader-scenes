import * as THREE from 'three';

/**
 * 将熄的灯与栖枝（物理主体配角）。
 *
 * 灯不是火焰贴片，只是一粒极小的暖核 + 一圈被灯芯照亮的空气；枝也不承担展台语义。
 * 灯芯亮度是回收段的读数：交换完成即是熄灭，F1801 与 F0001 都未点燃。
 */
export interface NightLampPalette {
  wick: string;
  branch: string;
  holder: string;
}

export const DEFAULT_NIGHT_LAMP_PALETTE: NightLampPalette = {
  wick: '#ffb46b',
  branch: '#1a2026',
  holder: '#2b241d',
};

export interface NightLampSubject {
  object: THREE.Group;
  update(energy: number): void;
  applyPalette(palette: Partial<NightLampPalette>): void;
  dispose(): void;
}

const HALO_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewW)));
    float core = pow(1.0 - ndv, 2.6);
    float a = core * uEnergy * 0.42;
    gl_FragColor = vec4(uColor * (0.7 + 0.3 * core), a);
  }
`;

export function createNightLampSubject(
  options: { palette?: Partial<NightLampPalette> } = {},
): NightLampSubject {
  const palette: NightLampPalette = { ...DEFAULT_NIGHT_LAMP_PALETTE, ...options.palette };
  const object = new THREE.Group();
  object.name = 'night-lamp-and-perch';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const branchMaterial = new THREE.MeshStandardMaterial({
    color: palette.branch,
    roughness: 0.92,
    metalness: 0.0,
  });
  const branchCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.92, 0.82, -0.04),
      new THREE.Vector3(-0.42, 0.865, 0.01),
      new THREE.Vector3(0.08, 0.88, 0.02),
      new THREE.Vector3(0.54, 0.915, 0.07),
      new THREE.Vector3(0.96, 0.89, 0.1),
    ],
    false,
    'catmullrom',
    0.4,
  );
  const branchGeometry = new THREE.TubeGeometry(branchCurve, 48, 0.018, 8, false);
  const branch = new THREE.Mesh(branchGeometry, branchMaterial);
  object.add(branch);
  geometries.push(branchGeometry);
  materials.push(branchMaterial);

  // 灯身沉入夜色：只有很小的杯口与灯芯被看见
  const holderMaterial = new THREE.MeshStandardMaterial({
    color: palette.holder,
    roughness: 0.78,
    metalness: 0.16,
  });
  const holderGeometry = new THREE.CylinderGeometry(0.032, 0.045, 0.052, 16, 1, true);
  const holder = new THREE.Mesh(holderGeometry, holderMaterial);
  holder.position.set(0.48, 0.935, 0.075);
  object.add(holder);
  geometries.push(holderGeometry);
  materials.push(holderMaterial);

  const wickMaterial = new THREE.MeshBasicMaterial({
    color: palette.wick,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wickGeometry = new THREE.SphereGeometry(0.018, 14, 10);
  const wick = new THREE.Mesh(wickGeometry, wickMaterial);
  wick.position.set(0.48, 0.975, 0.075);
  object.add(wick);
  geometries.push(wickGeometry);
  materials.push(wickMaterial);

  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(palette.wick) },
      uEnergy: { value: 0 },
    },
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloGeometry = new THREE.SphereGeometry(0.13, 18, 14);
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.position.copy(wick.position);
  halo.renderOrder = 1;
  object.add(halo);
  geometries.push(haloGeometry);
  materials.push(haloMaterial);

  return {
    object,

    update(energy: number): void {
      const e = Math.max(0, Math.min(1.4, energy));
      wickMaterial.opacity = 0.82 * e;
      wick.scale.setScalar(0.75 + 0.35 * e);
      haloMaterial.uniforms.uEnergy.value = e;
    },

    applyPalette(next: Partial<NightLampPalette>): void {
      Object.assign(palette, next);
      branchMaterial.color.set(palette.branch);
      holderMaterial.color.set(palette.holder);
      wickMaterial.color.set(palette.wick);
      haloMaterial.uniforms.uColor.value.set(palette.wick);
    },

    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      object.clear();
    },
  };
}
