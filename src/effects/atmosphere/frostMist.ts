import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 霜脉冷雾：多层朝向镜头的柔边雾幕，沿 x 缓慢漂移，在晶体层之间产生视差。
 *
 * 漂移相位由进度解析求值（`t = progress × 60`），因此滚动回退时雾也原路返回，
 * 同进度必得同一帧。普通透明混合（不做加法发光），破晓时被暖光染成暖白。
 */

export interface FrostMistOptions {
  /** 冷雾基色（线性空间由 THREE.Color 转换） */
  color: string;
  /** 破晓时的暖白色 */
  warm: string;
  /** 逆光散射亮色（冷白）；省略时用基色提亮 */
  glow?: string;
  /** 冷侧逆光来向（世界空间，指向光源），用于雾的逆光散射 */
  keyDirection?: [number, number, number];
  /** 雾层数量（默认 12；软件 GL 减半） */
  layers?: number;
  /** 整体密度倍率，默认 1 */
  density?: number;
  /** 世界范围：横向半宽与 z 分布 */
  spanX?: number;
  zNear?: number;
  zFar?: number;
  seed?: number;
  name?: string;
}

export interface FrostMistFrame extends EffectLayerFrame {
  /** 破晓强度 0..1 */
  dawn?: number;
}

export interface FrostMistLayer extends Omit<EffectLayer<THREE.Mesh>, 'update'> {
  update(frame: FrostMistFrame): void;
  setDawn(dawn: number): void;
  setPalette(cold: string, warm: string, glow?: string): void;
}

const MIST_VERTEX = /* glsl */ `
  attribute vec2 aUv;
  attribute vec3 aMeta; // seed, speed, depth(0 远 .. 1 近)
  varying vec2 vUv;
  varying vec3 vMeta;
  varying vec3 vWorldPos;
  void main() {
    vUv = aUv;
    vMeta = aMeta;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const MIST_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uEnergy;
  uniform float uDawn;
  uniform vec3 uColor;
  uniform vec3 uWarm;
  uniform vec3 uGlow;
  uniform vec3 uKeyDir;
  varying vec2 vUv;
  varying vec3 vMeta;
  varying vec3 vWorldPos;

  float fmHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float fmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fmHash(i);
    float b = fmHash(i + vec2(1.0, 0.0));
    float c = fmHash(i + vec2(0.0, 1.0));
    float d = fmHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fmFbm(vec2 p) {
    return fmNoise(p) * 0.5 + fmNoise(p * 2.07 + 4.3) * 0.3 + fmNoise(p * 4.19 - 2.1) * 0.2;
  }

  void main() {
    float seed = vMeta.x;
    float speed = vMeta.y;
    float depth = vMeta.z;
    float t = uProgress * 180.0;
    float drift = t * 0.045 * speed;
    vec2 p = vUv * 1.45 + vec2(seed * 11.3, seed * 5.7);
    float n1 = fmFbm(vec2(p.x * 1.35 - drift, p.y * 1.05 + seed * 2.0));
    float n2 = fmFbm(vec2(p.x * 2.6 - drift * 1.6 + 4.0, p.y * 2.2 - seed * 3.0));
    float cloud = smoothstep(0.36, 0.78, n1 * 0.62 + n2 * 0.38);
    float r = length(vUv);
    float mask = 1.0 - smoothstep(0.3, 1.0, r);
    // 贴近镜头的雾片淡出：微距开场不被近雾洗白
    float dist = distance(cameraPosition, vWorldPos);
    float nearFade = smoothstep(1.2, 4.2, dist);
    // 远层更浓（空气透视），近层更淡
    float density = mix(0.1, 0.042, depth);
    float a = cloud * mask * density * uEnergy * nearFade;
    // 逆光散射：朝向冷侧逆光来向的雾被照亮，背光侧沉入蓝灰
    vec3 viewDir = normalize(vWorldPos - cameraPosition);
    float toward = pow(max(dot(viewDir, normalize(uKeyDir)), 0.0), 2.0);
    vec3 col = mix(uColor * 0.72, uGlow, 0.22 + 0.58 * toward);
    col *= 0.86 + 0.24 * smoothstep(-0.9, 0.9, vUv.y) + 0.18 * toward;
    col = mix(col, uWarm, uDawn * 0.07);
    gl_FragColor = vec4(col, a);
  }
`;

export function createFrostMist(options: FrostMistOptions): FrostMistLayer {
  const count = Math.max(2, options.layers ?? 12);
  const spanX = options.spanX ?? 13;
  const zNear = options.zNear ?? 3.5;
  const zFar = options.zFar ?? -8;
  const rng = createSeededRandom(options.seed ?? 0x51f7);

  const positions: number[] = [];
  const uvs: number[] = [];
  const metas: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const depth = count > 1 ? i / (count - 1) : 0; // 0 远 → 1 近
    const z = THREE.MathUtils.lerp(zFar, zNear, depth) + (rng() - 0.5) * 0.5;
    const size = THREE.MathUtils.lerp(17, 8.5, depth) * (0.85 + 0.3 * rng());
    const cx = (rng() - 0.5) * spanX * 2 * (0.55 + 0.45 * depth);
    const cy = (rng() - 0.5) * 7 + 0.2;
    const rot = (rng() - 0.5) * 0.55;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const seed = rng();
    const speed = 0.6 + rng() * 0.9;
    const base = positions.length / 3;
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [ux, uy] of corners) {
      const lx = ux * size * 0.5;
      const ly = uy * size * 0.5;
      positions.push(cx + lx * cos - ly * sin, cy + lx * sin + ly * cos, z);
      uvs.push(ux, uy);
      metas.push(seed, speed, depth);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aUv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aMeta', new THREE.Float32BufferAttribute(metas, 3));
  geometry.setIndex(indices);

  const uniforms = {
    uProgress: { value: 0 },
    uEnergy: { value: options.density ?? 1 },
    uDawn: { value: 0 },
    uColor: { value: new THREE.Color(options.color) },
    uWarm: { value: new THREE.Color(options.warm) },
    uGlow: { value: new THREE.Color(options.glow ?? options.color) },
    uKeyDir: { value: new THREE.Vector3(...(options.keyDirection ?? [-0.55, 0.48, -0.42])).normalize() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: MIST_VERTEX,
    fragmentShader: MIST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'frost-mist';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update(frame) {
      uniforms.uProgress.value = frame.progress;
      uniforms.uEnergy.value = (options.density ?? 1) * (frame.energy ?? 1);
      if (frame.dawn !== undefined) uniforms.uDawn.value = frame.dawn;
    },
    setDawn(dawn) {
      uniforms.uDawn.value = Math.max(0, Math.min(1, dawn));
    },
    setColor(color) {
      uniforms.uColor.value.set(color as THREE.ColorRepresentation);
    },
    setPalette(cold, warm, glow) {
      uniforms.uColor.value.set(cold);
      uniforms.uWarm.value.set(warm);
      if (glow !== undefined) uniforms.uGlow.value.set(glow);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
