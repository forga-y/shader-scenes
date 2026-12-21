import * as THREE from 'three';

/**
 * 灰烬地面：不是展台，只是「夜在树下的一小块地面」。
 * 哑光、无倒影、无亮边；只靠一片极淡的径向灰度把树根压住。
 */
export interface AshGroundSubject {
  object: THREE.Mesh;
  applyPalette(color: string): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float fade = smoothstep(1.0, 0.18, r);
    float grain = 0.96 + 0.04 * sin(vUv.x * 211.0 + vUv.y * 173.0);
    gl_FragColor = vec4(uColor * grain * (0.55 + 0.45 * fade), fade * 0.92);
  }
`;

export function createAshGroundSubject(color = '#0b0d10'): AshGroundSubject {
  const geometry = new THREE.CircleGeometry(3.1, 96);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'ash-ground';
  mesh.position.y = -0.012;
  mesh.renderOrder = -1;

  return {
    object: mesh,
    applyPalette(next: string): void {
      material.uniforms.uColor.value.set(next);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
