import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../utils/random';

/**
 * 夜雨雨丝（Rain Streaks）：一批细斜的冷灰雨线，从左上斜落。
 *
 * 每根雨丝是一条沿下落方向拉长的窄四边形（实例化），位置完全由 `progress`
 * 解析求值：`fract(phase + progress * cycles)`，`cycles` 取整数，因此 0 与 1
 * 处每根雨丝都回到同一位置——循环无缝、seek 同帧。
 *
 * 它只认识「雨量」：`amount` 0..1 决定有多少根雨丝越过自己的可见阈值，
 * 雨量 0 时整层完全不可见（不是淡出到一条脏线）。雨丝是「湿」的证据，不是流星：
 * 冷灰青、低亮度、头亮尾淡、近镜头淡出、远端融进夜色。
 */

export interface RainStreaksOptions {
  count?: number;
  color?: string;
  /** 水平覆盖半宽（世界单位） */
  halfWidth?: number;
  zMin?: number;
  zMax?: number;
  topY?: number;
  bottomY?: number;
  /** 每下降 1 单位向左的横向漂移（>0 向左斜落） */
  windSlope?: number;
  /** 时间轴总时长（秒），决定每根雨丝的整数循环数 */
  duration?: number;
  seed?: number;
  opacity?: number;
  name?: string;
}

export interface RainStreaksLayer {
  object: THREE.Mesh;
  update(frame: { progress: number; elapsed: number; amount: number }): void;
  setColor(color: string): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
  attribute vec4 aSeed;   // x0, z0, phase, cycles
  attribute vec2 aShape;  // length, width
  attribute float aGate;  // 可见阈值 0..1
  attribute vec2 aQuad;   // (across, along)

  uniform float uProgress;
  uniform float uAmount;
  uniform float uTopY;
  uniform float uBottomY;
  uniform float uWind;

  varying float vAlong;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    float f = fract(aSeed.z + uProgress * aSeed.w);
    float y = mix(uTopY, uBottomY, f);
    float x = aSeed.x + uWind * (uTopY - y);
    vec3 head = vec3(x, y, aSeed.y);
    vec3 dir = normalize(vec3(-uWind, -1.0, 0.0));
    vec3 tail = head - dir * aShape.x;
    vec3 world = mix(tail, head, aQuad.y);

    vec4 mv = viewMatrix * vec4(world, 1.0);
    vec3 mvHead = (viewMatrix * vec4(head, 1.0)).xyz;
    vec3 mvTail = (viewMatrix * vec4(tail, 1.0)).xyz;
    vec3 axis = normalize(mvHead - mvTail + vec3(1e-5));
    vec3 side = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
    mv.xyz += side * aQuad.x * aShape.y;
    gl_Position = projectionMatrix * mv;

    float gate = smoothstep(aGate, aGate + 0.16, uAmount) * smoothstep(0.0, 0.05, uAmount);
    float dist = max(0.8, -mvHead.z);
    float nearFade = smoothstep(1.4, 3.6, dist);
    float farFade = 1.0 - smoothstep(10.0, 24.0, dist);
    float spanFade = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(0.9, 1.0, f));
    // 近大远小的雨丝不该近处更亮：按距离压低，近镜头只是一两道虚影
    float depthAtten = clamp(4.2 / max(2.0, dist), 0.42, 1.0);
    vAlong = aQuad.y;
    vAcross = aQuad.x;
    vAlpha = gate * nearFade * farFade * spanFade * (0.3 + 0.7 * aGate) * depthAtten;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlong;
  varying float vAcross;
  varying float vAlpha;

  void main() {
    float edge = 1.0 - abs(vAcross);
    float a = vAlpha * smoothstep(0.0, 0.9, edge) * smoothstep(0.0, 0.3, vAlong) * (0.3 + 0.7 * vAlong);
    a *= uOpacity;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function createRainStreaks(options: RainStreaksOptions = {}): RainStreaksLayer {
  const count = Math.max(1, options.count ?? 900);
  const halfWidth = options.halfWidth ?? 6.2;
  const zMin = options.zMin ?? -3.2;
  const zMax = options.zMax ?? 2.6;
  const topY = options.topY ?? 5.8;
  const bottomY = options.bottomY ?? -0.02;
  const windSlope = options.windSlope ?? 0.16;
  const duration = options.duration ?? 30;
  const random = createSeededRandom(options.seed ?? 20260711);

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'aQuad',
    new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), 2),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);

  const seeds = new Float32Array(count * 4);
  const shapes = new Float32Array(count * 2);
  const gates = new Float32Array(count);
  const span = topY - bottomY;

  for (let i = 0; i < count; i += 1) {
    const x0 = randRange(random, -halfWidth, halfWidth);
    const z0 = randRange(random, zMin, zMax);
    const phase = random();
    // 整数循环数：保证 progress 0 与 1 时每根雨丝回到同一位置
    const cycles = Math.round(randRange(random, 14, 23));
    seeds[i * 4] = x0;
    seeds[i * 4 + 1] = z0;
    seeds[i * 4 + 2] = phase;
    seeds[i * 4 + 3] = cycles;
    // 真实雨丝是细短的线：长度 0.06–0.17，宽度 1–2 像素（亚像素软边）
    const length = randRange(random, 0.06, 0.17) * (0.85 + 0.2 * (span / 5.4));
    shapes[i * 2] = length;
    shapes[i * 2 + 1] = randRange(random, 0.0016, 0.0034);
    // 可见阈值：雨量 1 时全部可见，雨量 0.1 时只有约 10% 的雨丝
    gates[i] = 0.02 + random() * 0.86;
  }

  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(shapes, 2));
  geometry.setAttribute('aGate', new THREE.InstancedBufferAttribute(gates, 1));
  geometry.instanceCount = count;

  const uniforms = {
    uColor: { value: new THREE.Color(options.color ?? '#b9c9d6') },
    uOpacity: { value: options.opacity ?? 0.17 },
    uProgress: { value: 0 },
    uAmount: { value: 0 },
    uTopY: { value: topY },
    uBottomY: { value: bottomY },
    uWind: { value: windSlope },
  };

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
  mesh.name = options.name ?? 'rain-streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  void duration;

  return {
    object: mesh,
    update({ progress, amount }) {
      uniforms.uProgress.value = progress;
      uniforms.uAmount.value = Math.max(0, Math.min(1.2, amount));
    },
    setColor(color) {
      uniforms.uColor.value.set(color);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
