import * as THREE from 'three';

/**
 * 面向相机的小型加法光晕（subject 自带的自发光晕，不依赖 scene/effects）。
 * 用于灯笼纸面透光、漂流瓶信笺微光等；尺寸用视空间单位给出，随距离自然缩放。
 */
export interface HaloUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
  uFalloff: THREE.IUniform<number>;
}

export interface HaloHandle {
  mesh: THREE.Mesh;
  uniforms: HaloUniforms;
  dispose(): void;
}

const VERTEX = /* glsl */ `
  uniform float uSize;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uFalloff;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float core = exp(-r * r * uFalloff);
    float fade = clamp(1.0 - r, 0.0, 1.0);
    float halo = (1.0 - smoothstep(0.05, 1.0, r)) * (pow(fade, 2.2) * 0.30 + core * 0.30);
    float a = halo * uEnergy;
    gl_FragColor = vec4(uColor * (0.65 + core * 0.85), a);
  }
`;

export function createHalo(options: {
  color: number | string;
  size: number;
  energy?: number;
  falloff?: number;
  name?: string;
}): HaloHandle {
  const uniforms: HaloUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: options.energy ?? 0.5 },
    uSize: { value: options.size },
    uFalloff: { value: options.falloff ?? 3.0 },
  };
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'subject-halo';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return {
    mesh,
    uniforms,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
