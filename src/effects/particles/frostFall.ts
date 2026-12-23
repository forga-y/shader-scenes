import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 融霜崩落层（`createFrostFall`）：从移动主体（如双翼）表面崩落并受重力下坠的冰晶，
 * 经过暖光源附近时被染成暖金滴星，落下后自然淡出。
 *
 * 每个粒子寿命 `fract(progress * 整数周期 + seed)`，起点随 `origin`（每帧由场景传入主体位置）
 * 与固定局部偏移解析求值——不用真实时钟累积，seek / 暂停 / 循环都精确闭合。
 */

export interface FrostFallOptions {
  count?: number;
  seed?: number;
  /** 发射分布的局部椭圆半宽 / 半高 / 半深（覆盖四翅投影） */
  spread?: [number, number, number];
  frostColor?: string;
  warmColor?: string;
  lampPosition?: [number, number, number];
}

export interface FrostFallFrame extends EffectLayerFrame {
  origin: [number, number, number] | THREE.Vector3;
  /** 崩落发射强度 0..1（0 时全部不可见） */
  energy?: number;
  /** 横向风漂移强度（风越大吹得越斜） */
  wind?: number;
  pixelScale?: number;
}

export interface FrostFallLayer extends EffectLayer<THREE.Points> {
  update(frame: FrostFallFrame): void;
  setColors(frost: string, warm: string): void;
}

const FALL_VERTEX = /* glsl */ `
  attribute vec4 aRand;
  attribute vec3 aOffset;
  attribute float aCycle;

  uniform vec3 uOrigin;
  uniform vec3 uLampPos;
  uniform float uProgress;
  uniform float uEnergy;
  uniform float uWind;
  uniform float uPixelScale;

  varying float vAlpha;
  varying float vWarm;

  void main() {
    float life = fract(uProgress * aCycle + aRand.x);
    vec3 start = uOrigin + aOffset;
    float tSec = life * 1.05;
    vec3 pos = start;
    // 初速度很小、随后重力加速下落
    pos.y -= 1.45 * tSec * tSec + 0.18 * tSec;
    pos.x += (aRand.z - 0.5) * 0.36 * life - uWind * 0.42 * life;
    pos.z += (aRand.w - 0.5) * 0.3 * life;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;

    float fade = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.68, 1.0, life));
    vAlpha = fade * uEnergy;

    float nearLamp = exp(-distance(pos, uLampPos) * 3.8);
    vWarm = clamp(nearLamp * 1.25, 0.0, 1.0);

    float sizePx = (2.4 + 3.4 * aRand.y) * uPixelScale / max(0.5, -mv.z * 0.2);
    gl_PointSize = clamp(sizePx, 1.2, 12.0);
    if (vAlpha < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FALL_FRAGMENT = /* glsl */ `
  uniform vec3 uFrostColor;
  uniform vec3 uWarmColor;
  varying float vAlpha;
  varying float vWarm;

  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    // 小六角霜粒近似：六边形距离 + 软中心
    float hex = max(abs(p.x), abs(p.x) * 0.5 + abs(p.y) * 0.866);
    if (hex > 1.0 || vAlpha < 0.002) discard;
    float a = pow(max(0.0, 1.0 - hex), 1.4);
    vec3 col = mix(uFrostColor, uWarmColor, vWarm);
    gl_FragColor = vec4(col, a * vAlpha * 0.85);
  }
`;

export function createFrostFall(options: FrostFallOptions = {}): FrostFallLayer {
  const count = options.count ?? 800;
  const [sx, sy, sz] = options.spread ?? [0.48, 0.24, 0.08];
  const random = createSeededRandom(options.seed ?? 778899);
  const positions = new Float32Array(count * 3);
  const offsets = new Float32Array(count * 3);
  const rands = new Float32Array(count * 4);
  const cycles = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    // 分成左右翼两簇分布，更像从两片翅膀上抖落而非胸口一根柱
    const side = i % 2 === 0 ? 1 : -1;
    const rr = Math.sqrt(random());
    const theta = random() * Math.PI * 2;
    offsets[i * 3] = side * (0.12 + rr * sx * 0.85) + Math.cos(theta) * sx * 0.14;
    offsets[i * 3 + 1] = Math.sin(theta) * sy * rr - 0.02;
    offsets[i * 3 + 2] = (random() - 0.5) * 2 * sz;
    for (let k = 0; k < 4; k += 1) rands[i * 4 + k] = random();
    cycles[i] = random() > 0.5 ? 6 : random() > 0.5 ? 8 : 5;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 3));
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rands, 4));
  geometry.setAttribute('aCycle', new THREE.BufferAttribute(cycles, 1));

  const uniforms = {
    uOrigin: { value: new THREE.Vector3(0, 1.2, 0.1) },
    uLampPos: { value: new THREE.Vector3(...(options.lampPosition ?? [0.58, 1.05, 0.075])) },
    uProgress: { value: 0 },
    uEnergy: { value: 0 },
    uWind: { value: 0.3 },
    uPixelScale: { value: 1 },
    uFrostColor: { value: new THREE.Color(options.frostColor ?? '#d9f3ff') },
    uWarmColor: { value: new THREE.Color(options.warmColor ?? '#ffd28a') },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FALL_VERTEX,
    fragmentShader: FALL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'frost-fall';
  points.frustumCulled = false;
  points.renderOrder = 6;

  return {
    object: points,

    update(frame: FrostFallFrame): void {
      if (Array.isArray(frame.origin)) uniforms.uOrigin.value.set(frame.origin[0], frame.origin[1], frame.origin[2]);
      else uniforms.uOrigin.value.copy(frame.origin);
      uniforms.uProgress.value = frame.progress;
      uniforms.uEnergy.value = Math.max(0, frame.energy ?? 0);
      uniforms.uWind.value = frame.wind ?? 0.3;
      uniforms.uPixelScale.value = frame.pixelScale ?? 1;
    },

    setColors(frost: string, warm: string): void {
      uniforms.uFrostColor.value.set(frost);
      uniforms.uWarmColor.value.set(warm);
    },

    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
