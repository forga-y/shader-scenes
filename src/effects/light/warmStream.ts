import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 暖流层（`createWarmStream`）：沿源点到目标点弧线输送的暖尘流。
 *
 * 用于把「从 A 向 B 输送能量」做成可见的实体粒子束（如蝶把暖扇给灯芯）。
 * 生命周期 `t = fract(progress * 18 + seed)`（18 整周期），横向涡旋角速度也是整数倍周期，
 * 因此 p=0 与 p=1 严格重合。支持 `pulse` 外部节律（如扇翅下扑脉冲），使暖流呈「一股一股」涌动。
 */

export interface WarmStreamOptions {
  source?: [number, number, number];
  target?: [number, number, number];
  count?: number;
  seed?: number;
  color?: string;
  coreColor?: string;
  size?: number;
}

export interface WarmStreamFrame extends EffectLayerFrame {
  source: [number, number, number] | THREE.Vector3;
  target: [number, number, number] | THREE.Vector3;
  /** 整体强度 0..1 */
  energy?: number;
  /** 外部节律脉冲（如 0.45–1.3 的扇翅脉冲），默认 1 */
  pulse?: number;
  /** 画幅高度像素缩放（viewportHeight / 900） */
  pixelScale?: number;
}

export interface WarmStreamLayer extends EffectLayer<THREE.Points> {
  update(frame: WarmStreamFrame): void;
  setPalette(color: string, coreColor: string): void;
}

const STREAM_VERTEX = /* glsl */ `
  attribute vec4 aRand;
  uniform vec3 uSource;
  uniform vec3 uTarget;
  uniform float uProgress;
  uniform float uPhase;
  uniform float uEnergy;
  uniform float uPulse;
  uniform float uPixelScale;
  uniform float uSize;
  varying float vAlpha;
  varying float vCore;

  void main() {
    float t = fract(uProgress * 18.0 + aRand.x);
    vec3 p0 = uSource;
    vec3 p2 = uTarget;
    // 弧线略上拱并偏向镜头一点，流线更立体
    vec3 p1 = mix(p0, p2, 0.52) + vec3(0.0, 0.08, 0.03);

    vec3 a = mix(p0, p1, t);
    vec3 b = mix(p1, p2, t);
    vec3 pos = mix(a, b, t);

    vec3 tangent = normalize(2.0 * (1.0 - t) * (p1 - p0) + 2.0 * t * (p2 - p1) + vec3(1e-5));
    // 切线与 Z 轴平行时叉积退化为 0，补极小量防止 normalize(0) 产生 NaN 污染 Bloom
    vec3 side = normalize(cross(tangent, vec3(0.0, 0.0, 1.0)) + vec3(1e-6, 0.0, 0.0));
    vec3 up = cross(side, tangent);

    float spread = (0.008 + 0.048 * sin(3.14159 * t)) * (0.3 + aRand.y);
    float angle = aRand.z * 6.2831853 + t * 4.5 + uPhase * 3.0;
    pos += (side * cos(angle) + up * sin(angle)) * spread;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float fade = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.8, 1.0, t));
    // 团簇节律：不同种子对脉冲的响应略有先后，形成一段段暖流团
    float bunch = 0.45 + 0.55 * smoothstep(0.2, 0.9, sin(t * 12.566 - uPhase * 18.0 + aRand.w * 3.0) * 0.5 + 0.5);
    vAlpha = fade * uEnergy * clamp(uPulse * bunch, 0.0, 1.6);
    vCore = aRand.y;

    float sizePx = uSize * (0.65 + 0.7 * aRand.w) * uPulse * uPixelScale / max(0.5, -mv.z * 0.24);
    gl_PointSize = clamp(sizePx, 1.5, 24.0);
    if (vAlpha < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const STREAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  varying float vAlpha;
  varying float vCore;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0 || vAlpha < 0.002) discard;
    float glow = exp(-d * d * 3.2);
    vec3 col = mix(uColor, uCoreColor, vCore * 0.55 + 0.25);
    gl_FragColor = vec4(col, glow * vAlpha * 0.62);
  }
`;

export function createWarmStream(options: WarmStreamOptions = {}): WarmStreamLayer {
  const count = options.count ?? 900;
  const random = createSeededRandom(options.seed ?? 90210);
  const positions = new Float32Array(count * 3);
  const rands = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i += 1) rands[i] = random();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rands, 4));

  const uniforms = {
    uSource: { value: new THREE.Vector3(...(options.source ?? [0, 1.2, 0.1])) },
    uTarget: { value: new THREE.Vector3(...(options.target ?? [0.58, 1.04, 0.075])) },
    uProgress: { value: 0 },
    uPhase: { value: 0 },
    uEnergy: { value: 0 },
    uPulse: { value: 1 },
    uPixelScale: { value: 1 },
    uSize: { value: options.size ?? 5.2 },
    uColor: { value: new THREE.Color(options.color ?? '#ffc273') },
    uCoreColor: { value: new THREE.Color(options.coreColor ?? '#fff0d0') },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: STREAM_VERTEX,
    fragmentShader: STREAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'warm-stream';
  points.frustumCulled = false;
  points.renderOrder = 8;

  return {
    object: points,

    update(frame: WarmStreamFrame): void {
      if (Array.isArray(frame.source)) uniforms.uSource.value.set(frame.source[0], frame.source[1], frame.source[2]);
      else uniforms.uSource.value.copy(frame.source);
      if (Array.isArray(frame.target)) uniforms.uTarget.value.set(frame.target[0], frame.target[1], frame.target[2]);
      else uniforms.uTarget.value.copy(frame.target);

      uniforms.uProgress.value = frame.progress;
      uniforms.uPhase.value = frame.progress * Math.PI * 2;
      uniforms.uEnergy.value = Math.max(0, frame.energy ?? 1);
      uniforms.uPulse.value = Math.max(0.2, frame.pulse ?? 1);
      uniforms.uPixelScale.value = frame.pixelScale ?? 1;
    },

    setPalette(color: string, coreColor: string): void {
      uniforms.uColor.value.set(color);
      uniforms.uCoreColor.value.set(coreColor);
    },

    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
