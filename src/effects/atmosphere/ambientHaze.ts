import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 体积氛围雾：一圈大而极淡的加法软斑，包在主体外围。
 *
 * 单个点看不出边界（`pow(1 - d, 3.5)`），靠叠加在主体周围形成"空气有厚度"的
 * 一层薄雾——中心留空，避免把主体糊掉。它是纯光点，不是噪声纹理，
 * 所以与"零噪声源"的合成约束一致，也几乎不占填充率。
 *
 * 可复用：换颜色、数量、中心与半径，就是任何夜景主体外围的空气层。
 */

export interface AmbientHazeOptions {
  color: number | string;
  /** 雾点数量，默认 220 */
  count?: number;
  /** 分布中心（世界坐标），默认 [0, 2.4, 0] */
  center?: [number, number, number];
  /** 外围半径（内半径默认 0.42 × radius），默认 6.2 */
  radius?: number;
  /** 垂直压扁系数，默认 0.85 */
  squash?: number;
  /** 水平横向拉伸，默认 1.1 */
  stretch?: number;
  /** 点径基准（像素 @ 参考距离），默认 42 */
  baseSize?: number;
  /** 强度系数：建议 0.6–1.2，默认 1 */
  intensity?: number;
  seed?: number;
  name?: string;
}

export interface AmbientHazeUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uEnergy: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
}

const HAZE_VERTEX = /* glsl */ `
  attribute float aPhase;

  uniform float uEnergy;
  uniform float uPixelRatio;
  uniform float uIntensity;

  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;

    // 缓慢漂移：让静态的雾有一点生命力，但不能快，否则会抢主体。
    float breathe = 0.78 + 0.22 * sin(aPhase * 6.2831);
    // 大气点必须足够大、足够淡，才能在画面上连成一片而不是圆点。
    gl_PointSize = (42.0 + 24.0 * breathe) * uPixelRatio / max(0.55, -mv.z * 0.13);

    vAlpha = breathe * uIntensity * uEnergy;
  }
`;

const HAZE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEnergy;

  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // 极软的边缘：单个点不能看出边界
    float falloff = pow(1.0 - d, 3.5);
    // 线性亮度压到极低：靠叠加和 Bloom 出氛围，不是靠单点亮度
    gl_FragColor = vec4(uColor * 0.055 * uEnergy, falloff * vAlpha * 0.025);
  }
`;

export function createAmbientHaze(options: AmbientHazeOptions): EffectLayer<THREE.Points> {
  const count = options.count ?? 220;
  const [cx, cy, cz] = options.center ?? [0, 2.4, 0];
  const radius = options.radius ?? 6.2;
  const squash = options.squash ?? 0.85;
  const stretch = options.stretch ?? 1.1;
  const random = createSeededRandom(options.seed ?? 7719);

  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const u = random();
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    // 半径偏向外围，避免把主体中心糊掉
    const r = radius * (0.42 + 0.58 * Math.sqrt(u));
    positions[i * 3] = cx + r * Math.sin(phi) * Math.cos(theta) * stretch;
    positions[i * 3 + 1] = cy + r * Math.cos(phi) * squash;
    positions[i * 3 + 2] = cz + r * Math.sin(phi) * Math.sin(theta) * stretch;
    phases[i] = random();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.computeBoundingSphere();

  const uniforms: AmbientHazeUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uEnergy: { value: 1 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uIntensity: { value: options.intensity ?? 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HAZE_VERTEX,
    fragmentShader: HAZE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'ambient-haze';
  points.frustumCulled = false;

  return {
    object: points,
    update({ energy }) {
      uniforms.uEnergy.value = energy ?? 1;
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
