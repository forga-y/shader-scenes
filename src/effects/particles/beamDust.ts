import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 光束尘埃层：低密度浮游水雾尘埃，顺风慢漂、入光微亮。
 *
 * 脚本只允许两类粒子：这一层是「浮游尘埃」，另一类是涟漪波峰上的露珠微光（在
 * `inkWater` 里以波峰闪烁实现）。因此这里严格控制数量与形态：
 * - 每粒都是极软的圆形衰减点（没有硬边方块、没有星爆）；
 * - 只在与天光光束轴线足够近时才被点亮，入光微亮、出光即隐；
 * - 顺风向右漂移由场景的 `setWind` 包络驱动（F1 近乎静止、F2 顺风缓漂、F8 回到静止），
 *   位置用卷绕（wrap）避免无限累积，循环无缝；
 * - 密度由 `setDensity` 驱动（20–24s 降到阶段低点）。
 */

export interface BeamDustOptions {
  color: string;
  /** 尘埃数量，默认 130 */
  count?: number;
  /** 光束轴线参考点（世界坐标） */
  beamOrigin: [number, number, number];
  /** 表面 → 光源方向（世界空间，已归一化） */
  towardSource: [number, number, number];
  /** 光束横向半宽（世界单位），默认 0.95 */
  beamWidth?: number;
  /** 分布体积：x 跨度 / 高度 / z 跨度 */
  spanX?: number;
  height?: number;
  depth?: number;
  /** 风向漂移卷绕跨度，默认 14 */
  windSpan?: number;
  seed?: number;
  name?: string;
}

export interface BeamDustLayer extends EffectLayer<THREE.Points> {
  setBeamEnergy(value: number): void;
  /** 风向漂移量（0 = 静止，1 = 一个完整卷绕跨度） */
  setWind(value: number): void;
  /** 密度倍率（0..1） */
  setDensity(value: number): void;
  /** 光束横向微摆（世界 x 偏移） */
  setSweep(value: number): void;
  setColor(color: number | string): void;
}

const DUST_VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;

  uniform vec3 uBeamOrigin;
  uniform vec3 uBeamDir;      // 表面 → 光源方向
  uniform float uBeamWidth;
  uniform float uBeamEnergy;
  uniform float uWind;
  uniform float uWindSpan;
  uniform float uDensity;
  uniform float uSweep;
  uniform float uPixelRatio;
  uniform float uProgress;
  uniform float uHeight;

  varying float vAlpha;

  void main() {
    vec3 p = position;

    // 顺风向右漂移：卷绕跨度内循环，越靠边缘越淡，避免卷绕跳变被看见
    float drift = uWind * uWindSpan;
    float wrapped = mod(p.x + uWindSpan * 0.5 + drift, uWindSpan) - uWindSpan * 0.5;
    float edgeFade = smoothstep(uWindSpan * 0.5, uWindSpan * 0.36, abs(wrapped));
    p.x = wrapped;

    // 极慢的呼吸起伏（整数倍频，循环连续）
    float ph = aSeed * 6.2831853;
    p.y += sin(uProgress * 6.2831853 * 2.0 + ph) * 0.06;
    p.z += cos(uProgress * 6.2831853 + ph * 1.3) * 0.05;
    p.y = clamp(p.y, 0.02, uHeight);

    // 到光束轴线的垂直距离：只有入光的尘埃才被看见
    vec3 origin = uBeamOrigin + vec3(uSweep, 0.0, 0.0);
    vec3 travel = -normalize(uBeamDir);
    vec3 rel = p - origin;
    float along = dot(rel, travel);
    float perp = length(rel - travel * along);
    float width = uBeamWidth * (0.75 + 0.22 * max(along, 0.0));
    float inBeam = exp(-pow(perp / max(width, 0.05), 2.0));
    // 光束上下端之外淡出
    float alongFade = smoothstep(-5.5, -3.6, along) * smoothstep(5.5, 4.2, along);

    // 微闪：极慢的呼吸 + 每粒不同相位
    float twinkle = 0.55 + 0.45 * sin(uProgress * 6.2831853 * 3.0 + ph * 2.0);
    float lit = uBeamEnergy * (0.045 + 0.955 * inBeam) * alongFade;
    vAlpha = lit * twinkle * uDensity * edgeFade;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // 近大远小；限制最小/最大像素，避免出现巨大的模糊团或消失
    float size = aSize * uPixelRatio * (8.0 / max(0.8, -mv.z));
    gl_PointSize = clamp(size, 1.2, 14.0);
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    // 极软的圆形衰减：没有硬边方块
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float falloff = pow(1.0 - d, 2.4);
    gl_FragColor = vec4(uColor, falloff * vAlpha);
  }
`;

export function createBeamDust(options: BeamDustOptions): BeamDustLayer {
  const count = options.count ?? 130;
  const spanX = options.spanX ?? 14;
  const height = options.height ?? 3.2;
  const depth = options.depth ?? 6.5;
  const windSpan = options.windSpan ?? 14;
  const random = createSeededRandom(options.seed ?? 20260621);

  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (random() - 0.5) * spanX;
    positions[i * 3 + 1] = Math.pow(random(), 1.35) * height + 0.03;
    positions[i * 3 + 2] = (random() - 0.5) * depth;
    seeds[i] = random();
    // 粒径偏小，靠叠加而不是大点
    sizes[i] = 1.6 + Math.pow(random(), 2.2) * 4.2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.computeBoundingSphere();

  const uniforms = {
    uColor: { value: new THREE.Color(options.color) },
    uBeamOrigin: { value: new THREE.Vector3(...options.beamOrigin) },
    uBeamDir: { value: new THREE.Vector3(...options.towardSource).normalize() },
    uBeamWidth: { value: options.beamWidth ?? 0.95 },
    uBeamEnergy: { value: 0.3 },
    uWind: { value: 0 },
    uWindSpan: { value: windSpan },
    uDensity: { value: 1 },
    uSweep: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uProgress: { value: 0 },
    uHeight: { value: height },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'beam-dust';
  points.frustumCulled = false;
  points.renderOrder = 5;

  return {
    object: points,
    update({ progress }) {
      uniforms.uProgress.value = progress;
    },
    setBeamEnergy(value) {
      uniforms.uBeamEnergy.value = Math.max(0, value);
    },
    setWind(value) {
      uniforms.uWind.value = value;
    },
    setDensity(value) {
      uniforms.uDensity.value = Math.max(0, value);
    },
    setSweep(value) {
      uniforms.uSweep.value = value;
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
