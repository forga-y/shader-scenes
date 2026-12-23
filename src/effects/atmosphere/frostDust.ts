import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer } from '../types';

/**
 * 霜尘：悬浮在晶体之间的细碎冰尘与近镜大光斑（bokeh），加法混合的点精灵。
 *
 * 两种点：细尘（大量、小尺寸、闪烁）与近镜光斑（少量、大尺寸、极低亮度、贴近镜头），
 * 后者模拟浅景深里的失焦光点，给画面纵深与「空气里有什么」的介质感。
 * 位置 / 闪烁全部是 progress 的解析函数（`t = progress × 180`），回退原路返回；
 * 近镜光斑按距离淡出，避免微距开场被大光斑糊住。
 */

export interface FrostDustOptions {
  /** 细尘数量（默认 1300；软件 GL 减半） */
  count?: number;
  /** 近镜光斑数量（默认 26；软件 GL 减半） */
  bokeh?: number;
  /** 冷尘基色 */
  color: string;
  /** 高光银白 */
  silver: string;
  /** 破晓暖色 */
  warm: string;
  seed?: number;
  name?: string;
}

export interface FrostDustFrame {
  progress: number;
  dawn?: number;
  /** 整体亮度倍率 0..1.5 */
  energy?: number;
}

export interface FrostDustLayer extends Omit<EffectLayer<THREE.Points>, 'update'> {
  update(frame: FrostDustFrame): void;
  setPalette(color: string, silver: string, warm: string): void;
  setPixelHeight(height: number): void;
}

const DUST_VERTEX = /* glsl */ `
  attribute vec4 aMeta; // phase, size, speed, bokeh(0 细尘 / 1 光斑)
  uniform float uProgress;
  uniform float uPixelHeight;
  varying float vTwinkle;
  varying float vBokeh;
  varying float vFade;

  void main() {
    float t = uProgress * 180.0;
    float phase = aMeta.x;
    float speed = aMeta.z;
    vec3 p = position;
    // 极慢的悬浮漂移：横向摆 + 缓慢上浮，全部解析求值
    p.x += sin(t * 0.11 * speed + phase * 6.283) * 0.42;
    p.y += cos(t * 0.09 * speed + phase * 4.7) * 0.3;
    p.z += sin(t * 0.07 * speed + phase * 9.1) * 0.25;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.25, -mv.z);
    gl_Position = projectionMatrix * mv;

    // 世界尺寸 → 像素：size · 投影缩放 / 距离
    float px = aMeta.y * projectionMatrix[1][1] * uPixelHeight * 0.5 / dist;
    gl_PointSize = clamp(px, 1.0, 120.0);

    // 闪烁：每粒不同频率；光斑几乎不闪
    float tw = 0.55 + 0.45 * sin(t * (0.7 + speed * 0.8) + phase * 31.0);
    vTwinkle = mix(tw, 0.85, aMeta.w);
    vBokeh = aMeta.w;
    // 近处淡出（避免贴镜头糊屏）与远处淡出
    float nearFade = smoothstep(0.5, 1.8, dist);
    float farFade = 1.0 - smoothstep(11.0, 18.0, dist);
    vFade = nearFade * farFade;
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSilver;
  uniform vec3 uWarm;
  uniform float uEnergy;
  uniform float uDawn;
  varying float vTwinkle;
  varying float vBokeh;
  varying float vFade;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    // 细尘：中心锐利 + 柔晕；光斑：整圆柔边（失焦光点）
    float sharp = exp(-r * r * 5.5);
    float soft = exp(-r * r * 1.6) * (1.0 - r);
    float shape = mix(sharp, soft, vBokeh);
    vec3 col = mix(uColor, uSilver, 0.45 + 0.55 * vTwinkle);
    col = mix(col, uWarm, uDawn * 0.55);
    float strength = mix(0.22, 0.045, vBokeh);
    float a = shape * vTwinkle * vFade * strength * uEnergy;
    gl_FragColor = vec4(col, a);
  }
`;

export function createFrostDust(options: FrostDustOptions): FrostDustLayer {
  const dustCount = Math.max(0, options.count ?? 1300);
  const bokehCount = Math.max(0, options.bokeh ?? 26);
  const total = dustCount + bokehCount;
  const rng = createSeededRandom(options.seed ?? 0x2f0d);

  const positions = new Float32Array(total * 3);
  const metas = new Float32Array(total * 4);
  for (let i = 0; i < total; i += 1) {
    const isBokeh = i >= dustCount;
    // 光斑贴近镜头前方，细尘铺满晶体之间的空间
    const x = (rng() - 0.5) * (isBokeh ? 9 : 15);
    const y = (rng() - 0.5) * (isBokeh ? 6 : 9) + 0.2;
    const z = isBokeh ? 1.4 + rng() * 4.4 : -2.6 + rng() * 8.2;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    const size = isBokeh ? 0.16 + rng() * 0.26 : 0.012 + rng() * rng() * 0.05;
    metas[i * 4] = rng();
    metas[i * 4 + 1] = size;
    metas[i * 4 + 2] = 0.55 + rng() * 0.9;
    metas[i * 4 + 3] = isBokeh ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(metas, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 1.5), 22);

  const uniforms = {
    uProgress: { value: 0 },
    uPixelHeight: { value: 1080 },
    uEnergy: { value: 1 },
    uDawn: { value: 0 },
    uColor: { value: new THREE.Color(options.color) },
    uSilver: { value: new THREE.Color(options.silver) },
    uWarm: { value: new THREE.Color(options.warm) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = options.name ?? 'frost-dust';
  points.renderOrder = 3;
  points.frustumCulled = false;

  return {
    object: points,
    update(frame) {
      uniforms.uProgress.value = frame.progress;
      if (frame.dawn !== undefined) uniforms.uDawn.value = Math.max(0, Math.min(1, frame.dawn));
      uniforms.uEnergy.value = frame.energy ?? 1;
    },
    setPalette(color, silver, warm) {
      uniforms.uColor.value.set(color);
      uniforms.uSilver.value.set(silver);
      uniforms.uWarm.value.set(warm);
    },
    setPixelHeight(height) {
      uniforms.uPixelHeight.value = Math.max(1, height);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
