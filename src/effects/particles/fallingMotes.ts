import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 飘落光粒层（光叶 / 花瓣 / 火星）：位置**完全由时间轴进度解析求值**。
 *
 * 为什么不用 `fract(time * speed)`：那样循环与 seek 都会跳变，而且与叙事脱钩。
 * 这里 `fall = fract(progress * cycles + phase)`，且 `cycles` 取整数、
 * 横向摆动也用整数倍频——进度从 1 回到 0 时每一粒都在原来的位置上。
 *
 * 形态是竖向拉长的短拖尾而不是圆点：圆点会和尘埃、萤火混成同一种东西，
 * 拉长之后一眼能读出"在下落"。可复用于任何"有东西从上方飘落"的场景。
 */

export interface FallingMotesOptions {
  color: number | string;
  accentColor?: number | string;
  count?: number;
  /** 起始高度区间（世界 y） */
  topY: [number, number];
  /** 起始分布的水平半径 */
  radius: number;
  /** 下落总距离（世界单位），默认 4.2 */
  fallDistance?: number;
  /** 横向摆动幅度，默认 0.34 */
  sway?: number;
  /** 点径基准（像素 @ 参考距离），默认 8.5 */
  size?: number;
  seed?: number;
  name?: string;
  windX?: number;
}

export interface FallingMotesUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uProgress: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uFallDistance: THREE.IUniform<number>;
  uSway: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
}

const MOTES_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aTier;
  attribute float aSpeed;

  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uFallDistance;
  uniform float uSway;
  uniform float uWindX;
  uniform float uSize;

  varying float vAlpha;
  varying float vTier;

  void main() {
    // aSpeed 是整数（2 或 3）：progress 回绕时 fract 连续
    float fall = fract(uProgress * aSpeed + aPhase);
    // 越往下越快（重力加速）：y 线性下降但 fall 用二次曲线
    float drop = fall * fall;
    vec3 p = position;
    p.y -= drop * uFallDistance;
    // 横向正弦摆动：整数倍频，循环无缝
    p.x += sin(uProgress * 6.2831 * 2.0 + aPhase * 12.0) * uSway * (0.3 + fall) - uWindX * fall;
    p.z += cos(uProgress * 6.2831 * 2.0 + aPhase * 9.0) * uSway * 0.65 * (0.3 + fall);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    // 首尾淡入淡出：循环回绕时不能硬切
    float fade = smoothstep(0.0, 0.12, fall) * smoothstep(1.0, 0.82, fall);
    gl_PointSize = (uSize + 3.0 * sin(aPhase * 21.0)) * uPixelRatio / max(0.55, -mv.z * 0.13);

    vAlpha = fade;
    vTier = aTier;
  }
`;

const MOTES_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uAccentColor;
  uniform float uEnergy;

  varying float vAlpha;
  varying float vTier;

  void main() {
    // 竖向拉长的短拖尾：读作"垂落的光迹"，与圆形尘埃区分
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(vec2(uv.x * 1.9, uv.y * 0.82)) * 2.0;
    if (d > 1.0) discard;
    float falloff = pow(1.0 - d, 2.2);
    vec3 col = mix(uColor, uAccentColor, vTier * 0.2);
    gl_FragColor = vec4(col * 0.52 * uEnergy, falloff * vAlpha * 0.34);
  }
`;

export interface FallingMotesLayer extends EffectLayer<THREE.Points> {
  /** 同时切换主色与点缀色 */
  setColors(color: number | string, accentColor: number | string): void;
  /** 横向风偏移量（世界单位，默认 0；首尾 fade 已归零，loop 无跳变） */
  setWindX(windX: number): void;
}

export function createFallingMotes(options: FallingMotesOptions): FallingMotesLayer {
  const count = options.count ?? 300;
  const random = createSeededRandom(options.seed ?? 6653);
  const [topMin, topMax] = options.topY;

  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const tiers = new Float32Array(count);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    // 起点分布在冠层外缘：从边缘开始飘落，而不是从中心垂直掉下来（会读成"漏斗"）
    const theta = random() * Math.PI * 2;
    const r = options.radius * (0.35 + 0.65 * Math.sqrt(random()));
    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = topMin + random() * (topMax - topMin);
    positions[i * 3 + 2] = Math.sin(theta) * r * 0.75;
    phases[i] = random();
    // 少量亮粒（tier 1），其余是普通光粒
    tiers[i] = random() > 0.82 ? 1 : 0;
    // 速度取整数 2 或 3：不同周期，但都保证 progress 回绕时连续
    speeds[i] = random() > 0.45 ? 3 : 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aTier', new THREE.BufferAttribute(tiers, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geometry.computeBoundingSphere();

  const uniforms: FallingMotesUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uAccentColor: { value: new THREE.Color(options.accentColor ?? options.color) },
    uProgress: { value: 0 },
    uEnergy: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uFallDistance: { value: options.fallDistance ?? 4.2 },
    uSway: { value: options.sway ?? 0.34 },
    uWindX: { value: options.windX ?? 0 },
    uSize: { value: options.size ?? 8.5 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MOTES_VERTEX,
    fragmentShader: MOTES_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'falling-motes';
  points.frustumCulled = false;

  return {
    object: points,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 0;
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    setColors(color, accentColor) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
      uniforms.uAccentColor.value.set(accentColor as THREE.ColorRepresentation);
    },
    setWindX(windX) {
      uniforms.uWindX.value = windX;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
