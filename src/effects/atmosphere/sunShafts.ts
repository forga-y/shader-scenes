import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 林间斜阳束：沿太阳方向斜切过树冠的加法薄纱（绕光轴朝向相机的窄带）。
 *
 * 参考实现用体积阴影积分得到「雾中被枝叶挡掉的光」；这里用多片窄束近似：
 * 每束从地面或草面一点沿光轴反向延伸到太阳方向，横向指数羽化、纵向噪声撕边、
 * 尘埃细闪；云隙打开（高潮）时增强，归幕回到开场值。
 */
const VERTEX = /* glsl */ `
  uniform vec3 uOrigin;
  uniform vec3 uAxis;
  uniform float uWidth;
  uniform float uLength;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 camDir = normalize(cameraPosition - uOrigin);
    vec3 axis = normalize(uAxis);
    vec3 right = normalize(cross(axis, camDir));
    float spread = uWidth * (0.72 + 1.05 * vUv.y);
    vec3 world = uOrigin + axis * (vUv.y * uLength) + right * ((vUv.x - 0.5) * spread);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;
  uniform float uPhase;
  uniform float uSeed;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    float x = (vUv.x - 0.5) * 2.0;
    float edge = exp(-x * x * 3.4);
    float tear = 0.52 + 0.48 * noise(vec2(vUv.y * 4.6 + uSeed, vUv.x * 2.4 + uSeed * 1.7 + uPhase * 0.5));
    float grain = 0.78 + 0.22 * noise(vec2(vUv.x * 13.0 + uSeed, vUv.y * 21.0 + uPhase));
    float fade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.66, 1.0, vUv.y));
    float alpha = edge * tear * grain * fade * uEnergy * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export interface SunShaftsLayer extends EffectLayer<THREE.Group> {
  setEnergy(value: number): void;
  /** 氛围层倍率：只缩放每束的不透明度，不改变能量包络（natural = 1 逐项恒等） */
  setOpacityScale(scale: number): void;
  setPalette(color: string): void;
  setSunDirection(direction: THREE.Vector3): void;
}

export function createSunShafts(
  options: { color?: string; opacity?: number; ribbons?: number; sunDirection?: THREE.Vector3 } = {},
): SunShaftsLayer {
  const color = options.color ?? '#ffe0b0';
  const count = options.ribbons ?? 11;
  const group = new THREE.Group();
  group.name = 'maple-sun-shafts';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.ShaderMaterial[] = [];
  const baseOpacity = options.opacity ?? 0.2;
  const uniformsList: {
    uEnergy: { value: number };
    uPhase: { value: number };
    uAxis: { value: THREE.Vector3 };
    uOpacity: { value: number };
  }[] = [];
  const sunDir = (options.sunDirection ?? new THREE.Vector3(0.614, 0.676, -0.408)).clone().normalize();

  // 每束的落点（地面/草面）与宽度：窄束从草面沿光轴射向太阳，穿过枝隙形成斜束
  const shafts: { origin: [number, number, number]; width: number; length: number; weight: number }[] = [
    { origin: [0.95, 0.05, 0.55], width: 0.62, length: 16, weight: 1.0 },
    { origin: [-1.9, 0.05, -0.7], width: 0.85, length: 17, weight: 0.85 },
    { origin: [2.35, 0.05, -0.55], width: 0.7, length: 16, weight: 0.9 },
    { origin: [-0.5, 0.05, -1.8], width: 0.95, length: 18, weight: 0.7 },
    { origin: [1.55, 0.05, 1.5], width: 0.52, length: 15, weight: 0.72 },
    { origin: [-3.0, 0.05, 0.9], width: 0.8, length: 17, weight: 0.55 },
    { origin: [3.25, 0.05, 0.35], width: 0.56, length: 15, weight: 0.62 },
    { origin: [-1.2, 0.05, 2.0], width: 0.5, length: 15, weight: 0.45 },
    { origin: [0.3, 0.05, -2.6], width: 0.72, length: 17, weight: 0.5 },
    { origin: [4.1, 0.05, -1.0], width: 0.6, length: 16, weight: 0.48 },
    { origin: [1.1, 0.05, -3.4], width: 0.58, length: 17, weight: 0.42 },
  ];

  for (let i = 0; i < count; i += 1) {
    const spec = shafts[i % shafts.length];
    const uniforms = {
      uColor: { value: new THREE.Color(color) },
      uEnergy: { value: 0 },
      uPhase: { value: 0 },
      uSeed: { value: i * 3.17 + 1.3 },
      uOpacity: { value: baseOpacity * spec.weight },
      uOrigin: { value: new THREE.Vector3(...spec.origin) },
      uAxis: { value: sunDir.clone() },
      uWidth: { value: spec.width },
      uLength: { value: spec.length },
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
      fog: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    geometries.push(geometry);
    materials.push(material);
    uniformsList.push(uniforms);
  }

  let energy = 0;
  return {
    object: group,
    update(frame) {
      for (const uniforms of uniformsList) {
        uniforms.uEnergy.value = energy;
        uniforms.uPhase.value = frame.progress * Math.PI * 2;
        uniforms.uAxis.value.copy(sunDir);
      }
    },
    setEnergy(value) {
      energy = Math.max(0, Math.min(1, value));
    },
    setOpacityScale(scale) {
      for (let i = 0; i < uniformsList.length; i += 1) {
        uniformsList[i].uOpacity.value = baseOpacity * shafts[i % shafts.length].weight * Math.max(0, scale);
      }
    },
    setSunDirection(direction) {
      sunDir.copy(direction).normalize();
    },
    setPalette(next) {
      for (const material of materials) material.uniforms.uColor.value.set(next);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}
