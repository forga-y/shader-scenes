import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 浮游萤火层：缓慢漂移、呼吸闪烁的暖光点。
 *
 * 两种粒子混在同一层里：
 * - 冠层萤火：围绕一个椭球空间缓慢做三维漂移，负责"活着"的微光；
 * - 水面浮尘：贴着水面缓缓上升并首尾淡入淡出，负责"空气在流动"。
 *
 * 所有运动都是 `progress` 的整数倍频解析函数（`sin(2π·k·progress + φ)`），
 * 因此循环首尾无缝、拖动时间轴不跳。支持镜像 uniform（`uMirrorY / uMirrorEnergy`），
 * 可以被 `waterMirror` 直接纳入倒影。
 */

export interface FirefliesOptions {
  color: number | string;
  accentColor?: number | string;
  count?: number;
  /** 冠层萤火分布中心 */
  center?: [number, number, number];
  /** 冠层萤火水平半径，默认 3.4 */
  radius?: number;
  /** 冠层萤火垂直总高度，默认 3.2 */
  height?: number;
  /** 水面浮尘占比 0..1，默认 0.28 */
  lowFraction?: number;
  /** 水面浮尘起始高度（通常取水面略上方） */
  lowY?: number;
  /** 水面浮尘水平半径，默认 4.4 */
  lowRadius?: number;
  /** 水面浮尘上升总高度，默认 1.1 */
  lowRise?: number;
  /** 点径倍率，默认 1 */
  size?: number;
  /** 亮度系数，建议 0.5–1.2，默认 1 */
  intensity?: number;
  seed?: number;
  name?: string;
}

export interface FirefliesUniforms extends Record<string, THREE.IUniform> {
  uColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uProgress: THREE.IUniform<number>;
  uEnergy: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
  uMirrorY: THREE.IUniform<number>;
  uMirrorEnergy: THREE.IUniform<number>;
  /** 倒影水纹扰动幅度（本体为 0；由 waterMirror 图层在克隆材质上覆盖） */
  uMirrorWobble: THREE.IUniform<number>;
  /** 倒影水纹扰动的时间（由 waterMirror 图层写入） */
  uMirrorTime: THREE.IUniform<number>;
}

const FIREFLY_VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aSeed;
  attribute float aSize;
  attribute float aKind;

  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform float uMirrorY;
  uniform float uMirrorWobble;
  uniform float uMirrorTime;

  varying float vAlpha;
  varying float vTint;
  varying float vWorldY;

  // 倒影水纹扰动：与 memory-tree/materials.ts 里的同一段保持一致（约定见 docs/16 §4.3）。
  // 本体 uMirrorWobble = 0，直接返回零向量。
  vec2 mirrorWobble(vec3 worldPos) {
    if (uMirrorWobble <= 0.0) return vec2(0.0);
    float depth = max(0.0, uMirrorY - worldPos.y);
    float w = sin(worldPos.y * 9.0 + uMirrorTime * 1.3)
            + 0.6 * sin(worldPos.y * 23.0 - uMirrorTime * 2.1 + worldPos.x * 3.0);
    return vec2(w * uMirrorWobble * (0.25 + depth), 0.0);
  }

  void main() {
    float t = uProgress * 6.2831;
    vec3 p = position;

    // 缓慢的三维漂移：整数倍频保证循环首尾相接
    p.x += sin(t * 2.0 + aPhase * 6.2831) * (0.34 + 0.24 * aSeed) * (1.0 - 0.45 * aKind);
    p.z += cos(t * 1.0 + aPhase * 4.0) * 0.28 * (1.0 - 0.45 * aKind);
    p.y += sin(t * 1.0 + aSeed * 6.2831) * (0.20 + 0.12 * aKind);

    // 水面浮尘：贴着水面缓缓上升，首尾淡入淡出（rise 在 0/1 处透明度归零）
    float rise = fract(uProgress + aPhase);
    p.y += rise * 1.1 * step(0.5, aKind);
    float riseFade = mix(1.0, smoothstep(0.0, 0.15, rise) * smoothstep(1.0, 0.8, rise), step(0.5, aKind));

    vec4 world = modelMatrix * vec4(p, 1.0);
    world.xz += mirrorWobble(world.xyz);
    vWorldY = world.y;
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;

    // 呼吸闪烁：整数倍频，相位错开，避免整片同步闪成故障灯
    float pulse = 0.55 + 0.45 * sin(t * 3.0 + aPhase * 12.566 + aSeed * 5.0);
    // 点径随距离衰减得比光叶慢：微距镜头里不会胀成大光斑，远景里又还能看见。
    // 封顶 6px：贴着镜头飞过的萤火在近景里会涨到 17px，读成一颗颗雪球。
    gl_PointSize = min(
      (2.4 + 2.4 * aSize * pulse) * uSize * uPixelRatio * 2.0 / max(0.55, -mv.z * 0.30),
      6.0 * uPixelRatio
    );

    vAlpha = (0.35 + 0.65 * pulse) * riseFade;
    vTint = aSeed;
  }
`;

const FIREFLY_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uAccentColor;
  uniform float uEnergy;
  uniform float uMirrorY;
  uniform float uMirrorEnergy;

  varying float vAlpha;
  varying float vTint;
  varying float vWorldY;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float falloff = pow(1.0 - d, 2.2);
    float core = smoothstep(0.55, 0.0, d);
    vec3 col = mix(uColor, uAccentColor, vTint * 0.2);
    // 倒影渐隐：与其它可镜像图层保持同一套约定
    float mirror = smoothstep(uMirrorY - 4.5, uMirrorY - 0.3, vWorldY);
    gl_FragColor = vec4(
      col * (0.30 + core * 0.55) * uEnergy * uMirrorEnergy,
      falloff * vAlpha * 0.55 * mirror
    );
  }
`;

export interface FirefliesLayer extends EffectLayer<THREE.Points> {
  setColors(color: number | string, accentColor: number | string): void;
}

export function createFireflies(options: FirefliesOptions): FirefliesLayer {
  const count = options.count ?? 240;
  const [cx, cy, cz] = options.center ?? [0, 3.6, 0];
  const radius = options.radius ?? 3.4;
  const height = options.height ?? 3.2;
  const lowFraction = options.lowFraction ?? 0.28;
  const lowY = options.lowY ?? 0.1;
  const lowRadius = options.lowRadius ?? 4.4;
  const random = createSeededRandom(options.seed ?? 9311);

  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const kinds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const low = random() < lowFraction;
    if (low) {
      // 水面浮尘：环形分布在水面上方一小段高度里
      const theta = random() * Math.PI * 2;
      const r = lowRadius * (0.25 + 0.75 * Math.sqrt(random()));
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = lowY + random() * 0.35;
      positions[i * 3 + 2] = Math.sin(theta) * r * 0.8;
      kinds[i] = 1;
    } else {
      // 冠层萤火：椭球分布
      const v = random() * 2 - 1;
      const ring = Math.sqrt(Math.max(0, 1 - v * v));
      const theta = random() * Math.PI * 2;
      const r = radius * Math.pow(random(), 0.45) * ring;
      positions[i * 3] = cx + Math.cos(theta) * r;
      positions[i * 3 + 1] = cy + v * height * 0.5;
      positions[i * 3 + 2] = cz + Math.sin(theta) * r * 0.85;
      kinds[i] = 0;
    }
    phases[i] = random();
    seeds[i] = random();
    sizes[i] = 0.5 + random() * 0.9;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geometry.computeBoundingSphere();

  const uniforms: FirefliesUniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uAccentColor: { value: new THREE.Color(options.accentColor ?? options.color) },
    uProgress: { value: 0 },
    uEnergy: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uSize: { value: options.size ?? 1 },
    uMirrorY: { value: -1e3 },
    uMirrorEnergy: { value: 1 },
    uMirrorWobble: { value: 0 },
    uMirrorTime: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FIREFLY_VERTEX,
    fragmentShader: FIREFLY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'fireflies';
  points.frustumCulled = false;
  const intensity = options.intensity ?? 1;

  return {
    object: points,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = (energy ?? 0) * intensity;
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    setColors(color, accentColor) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
      uniforms.uAccentColor.value.set(accentColor as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
