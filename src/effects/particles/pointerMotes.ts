import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 树体落光层（hover emphasis）：光粒**默认就存在**，鼠标悬浮只让附近粒子更亮。
 *
 * 这不是「悬停才发射粒子」：粒子的出生点来自主体自身的采样点（如冠层光叶位置），
 * 因此永远只会出现在树形范围内；离开树体不会在天空或水面上冒出无来源的粒子。
 * 运动仍按时间轴 progress 解析求值，seek / 循环无缝；hover 只改变一个平滑的强调 uniform。
 */

export interface PointerMotesOptions {
  color: number | string;
  accentColor?: number | string;
  /** 粒子出生点（主体局部空间，Flat [x,y,z,...]）；必须来自主体采样，不能是任意屏幕区域 */
  sources: Float32Array;
  /** 粒子数量，默认 320 */
  count?: number;
  /** 下落总距离（世界单位），默认 2.4 */
  fallDistance?: number;
  /** 横向摆动幅度，默认 0.22 */
  sway?: number;
  /** 基准点径（像素 @ 参考距离），默认 8.5 */
  size?: number;
  /** 悬停强调半径（主体局部空间），默认 1.1 */
  hoverRadius?: number;
  seed?: number;
  name?: string;
}

export interface PointerMotesLayer extends EffectLayer<THREE.Points> {
  /** 局部空间悬停点；null 表示离开主体，强调平滑退场 */
  setHover(point: THREE.Vector3 | null): void;
  setColors(color: number | string, accentColor: number | string): void;
}

const VERTEX = /* glsl */ `
  attribute float aPhase;
  attribute float aTier;
  attribute float aSpeed;
  attribute vec3 aOrigin;

  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uFallDistance;
  uniform float uSway;
  uniform float uSize;
  uniform float uHoverStrength;
  uniform float uHoverRadius;
  uniform vec3 uHoverPos;

  varying float vAlpha;
  varying float vTier;
  varying float vHover;

  void main() {
    // 强调只跟着粒子的出生点，不跟着当前屏幕位置：粒子仍只属于树形范围。
    float hoverDist = distance(aOrigin, uHoverPos);
    float hover = uHoverStrength * exp(-pow(hoverDist / max(uHoverRadius, 0.001), 2.0));

    float fall = fract(uProgress * aSpeed + aPhase);
    // 运动轨迹与 hover 无关：悬浮只提亮粒子，不改变下落速度、落距与摆幅，
    // 否则指针附近会被读成「把粒子往下拨/加速下落」，而不是「光被点亮」。
    float drop = fall * fall;
    vec3 p = aOrigin;
    p.y -= drop * uFallDistance;
    p.x += sin(uProgress * 6.2831 * 2.0 + aPhase * 12.0)
      * uSway * (0.3 + fall);
    p.z += cos(uProgress * 6.2831 * 2.0 + aPhase * 9.0)
      * uSway * 0.65 * (0.3 + fall);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float fade = smoothstep(0.0, 0.12, fall) * smoothstep(1.0, 0.82, fall);
    float nearFade = smoothstep(0.8, 2.6, -mv.z);
    gl_PointSize = (uSize + 2.5 * sin(aPhase * 17.0)) * uPixelRatio
      / max(0.55, -mv.z * 0.13) * (1.0 + 0.70 * hover);

    vAlpha = fade * nearFade * (1.0 + 2.8 * hover);
    vTier = aTier;
    vHover = hover;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uAccentColor;
  uniform float uEnergy;

  varying float vAlpha;
  varying float vTier;
  varying float vHover;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(vec2(uv.x * 1.9, uv.y * 0.82)) * 2.0;
    if (d > 1.0) discard;
    float falloff = pow(1.0 - d, 2.2);
    vec3 col = mix(uColor, uAccentColor, clamp(vTier * 0.2 + vHover * 0.45, 0.0, 1.0));
    // 悬浮强调 = 点亮：中心加一个更热的光核，让粒子读成「被照亮的星点」。
    float hotCore = pow(max(0.0, 1.0 - d), 6.0) * vHover;
    col += mix(uAccentColor, vec3(1.0), 0.55) * hotCore * 0.9;
    gl_FragColor = vec4(
      col * (0.52 + 1.15 * vHover) * uEnergy,
      falloff * vAlpha * (0.34 + 0.42 * vHover)
    );
  }
`;

export function createPointerMotes(options: PointerMotesOptions): PointerMotesLayer {
  const count = Math.max(8, options.count ?? 320);
  const random = createSeededRandom(options.seed ?? 6653);
  const sourceCount = Math.max(1, Math.floor(options.sources.length / 3));

  const origins = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const tiers = new Float32Array(count);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const source = Math.floor(random() * sourceCount) * 3;
    origins[i * 3] = options.sources[source] + (random() - 0.5) * 0.12;
    origins[i * 3 + 1] = options.sources[source + 1] + (random() - 0.5) * 0.10;
    origins[i * 3 + 2] = options.sources[source + 2] + (random() - 0.5) * 0.12;
    phases[i] = random();
    tiers[i] = random() > 0.82 ? 1 : 0;
    speeds[i] = random() > 0.45 ? 3 : 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(origins, 3));
  geometry.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aTier', new THREE.BufferAttribute(tiers, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geometry.computeBoundingSphere();

  const uniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uAccentColor: { value: new THREE.Color(options.accentColor ?? options.color) },
    uEnergy: { value: 0 },
    uProgress: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uFallDistance: { value: options.fallDistance ?? 2.4 },
    uSway: { value: options.sway ?? 0.22 },
    uSize: { value: options.size ?? 8.5 },
    uHoverStrength: { value: 0 },
    uHoverRadius: { value: options.hoverRadius ?? 1.1 },
    uHoverPos: { value: new THREE.Vector3(0, 3, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'pointer-motes';
  points.frustumCulled = false;

  let hoverTarget = 0;
  let hoverStrength = 0;
  let lastTime = performance.now();

  return {
    object: points,
    setHover(point) {
      if (point) {
        uniforms.uHoverPos.value.copy(point);
        hoverTarget = 1;
      } else {
        hoverTarget = 0;
      }
    },
    update({ progress, energy }) {
      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      hoverStrength += (hoverTarget - hoverStrength) * Math.min(1, delta * 9);

      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 0;
      uniforms.uHoverStrength.value = hoverStrength;
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
      uniforms.uAccentColor.value.set(color as THREE.ColorRepresentation);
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
