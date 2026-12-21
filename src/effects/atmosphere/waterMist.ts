import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 贴水低雾层：0–0.4m 指数衰减的贴水雾（近厚远散、带抖动防断层）。
 *
 * 由几层极淡的水平雾面叠成：越低越浓（`exp(-h / 0.16)`），远处化进夜色，
 * 两层反向漂移的 fbm 噪声聚成不规则雾带。它同时承担两件因果联动：
 * 1. **被涟漪推挤**：与水面共用同一组涟漪事件，波峰处雾被抬起、波谷处被推开；
 * 2. **白气环**：20–24s 贴水低雾受波纹推挤，在花脚外侧形成一圈极淡白气环，
 *    由 `setVaporRing` 的包络驱动，随后被暗流吃掉（包络归零）。
 *
 * 循环约定：噪声漂移用 `progress` 圆周相位；抖动只打散量化台阶，不引入闪烁。
 */

export const WATER_MIST_MAX_RIPPLES = 4;

export interface WaterMistRippleEvent {
  x: number;
  z: number;
  birth: number;
  amplitude: number;
}

export interface WaterMistOptions {
  color: string;
  /** 白气环颜色（比雾色更白一点） */
  ringColor?: string;
  /** 雾层最高高度（世界单位），默认 0.4 */
  height?: number;
  /** 雾面半径，默认 30 */
  radius?: number;
  /** 密度系数，建议 0.4–1.2，默认 0.8 */
  density?: number;
  /** 雾带集中半径（越大越铺开），默认 7 */
  spread?: number;
  ripples: WaterMistRippleEvent[];
  duration: number;
  name?: string;
}

export interface WaterMistPalette {
  color?: string;
  ringColor?: string;
}

export interface WaterMistLayer extends EffectLayer<THREE.Group> {
  /** 天光强度（雾在光里才可见） */
  setBeamEnergy(value: number): void;
  /** 白气环包络 0..1 */
  setVaporRing(value: number): void;
  /** 雾浓度倍率（0..1.5） */
  setDensity(value: number): void;
  setPalette(colors: WaterMistPalette): void;
}

const MIST_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const MIST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRingColor;
  uniform float uProgress;
  uniform float uTime;
  uniform float uDuration;
  uniform float uHeight;
  uniform float uMaxHeight;
  uniform float uRadius;
  uniform float uDensity;
  uniform float uSpread;
  uniform float uBeamEnergy;
  uniform float uVaporRing;
  uniform float uEnergy;
  uniform vec4 uRipples[${WATER_MIST_MAX_RIPPLES}];
  uniform vec4 uRippleShape; // speed, width, life

  varying vec3 vWorld;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    return valueNoise(p) * 0.55
         + valueNoise(p * 2.05 + 3.7) * 0.28
         + valueNoise(p * 4.17 - 1.9) * 0.17;
  }

  // 涟漪高度场与波峰（与 inkWater 同一套解析式，保证雾与水面同步）
  float rippleField(vec2 p, out float crest) {
    float h = 0.0;
    crest = 0.0;
    for (int i = 0; i < ${WATER_MIST_MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      if (r.w <= 0.0001) continue;
      float age = fract(uProgress - r.z) * uDuration;
      float life = uRippleShape.z;
      if (age < 0.0 || age > life) continue;
      float radius = age * uRippleShape.x;
      float width = uRippleShape.y * (1.0 + age * 0.1);
      float ring = length(p - r.xy) - radius;
      float env = smoothstep(0.0, 0.22, age) * exp(-age * 0.52)
                * (1.0 - smoothstep(life * 0.72, life, age));
      float gauss = exp(-(ring * ring) / max(width * width, 1e-4));
      float wave = gauss * cos(ring * 15.0) + 0.42 * exp(-pow((ring + width * 1.4) / (width * 1.25), 2.0)) * cos((ring + width * 1.4) * 15.0);
      h += wave * r.w * env;
      crest += exp(-(ring * ring) / max(width * width * 0.45, 1e-4)) * r.w * env;
    }
    return h;
  }

  void main() {
    vec2 p = vWorld.xz;
    float r = length(p);
    float camDist = length(vWorld - cameraPosition);
    float edge = smoothstep(uRadius, uRadius * 0.45, r);

    // 高度指数衰减：越低越浓
    float heightFade = exp(-uHeight / 0.16) * smoothstep(0.0, 0.05, uHeight);

    // 两层反向漂移的雾带（圆周相位，循环无缝）
    float phase = uProgress * 6.2831853;
    vec2 q = vec2(p.x * 0.19, p.y * 0.42);
    vec2 o1 = vec2(cos(phase), sin(phase)) * 0.85;
    vec2 o2 = vec2(cos(phase + 2.2), sin(phase + 2.2)) * 0.65;
    float m1 = fbm(q + o1);
    float m2 = fbm(q * 1.65 + o2 + 2.3);
    float mist = smoothstep(0.36, 0.86, m1 * 0.62 + m2 * 0.38);

    // 雾带分布：花脚周围浓、远处散开
    float belt = exp(-r * r / (uSpread * uSpread * 2.2));
    // 近厚远散：近处密度高，远处逐渐稀薄并融进雾色
    float nearThick = mix(0.32, 1.0, exp(-camDist * 0.075));
    // 镜头脚下淡出，避免贴脸的一层亮雾
    float nearFade = smoothstep(0.9, 3.0, camDist);
    // 远处淡出，雾不铺到地平线硬边
    float farFade = smoothstep(uRadius * 0.9, uRadius * 0.35, r);

    // ---- 因果联动：涟漪推挤雾 + 白气环 ----
    float crest = 0.0;
    float h = rippleField(p, crest);
    // 波峰处雾被托起、波谷处被推开
    float pushed = 1.0 + clamp(h * 1.15, -0.55, 0.9);
    // 白气环：贴水低雾受波纹推挤，在花脚外侧形成的一圈极淡白气
    float ringBand = clamp(crest * 1.6, 0.0, 1.6) * uVaporRing;
    // 环带只在低层更明显（贴着水面的白气，不会飘到高处）
    float ringHeight = exp(-uHeight / 0.1);

    float density = uDensity * uEnergy * (0.35 + 0.65 * uBeamEnergy);
    float a = mist * belt * heightFade * nearThick * nearFade * farFade * pushed * density * 0.16;
    a += ringBand * ringHeight * (0.45 + 0.55 * mist) * farFade * nearFade * density * 0.42;

    // 屏幕空间抖动：打散 8bit 暗部台阶
    float dither = (hash12(gl_FragCoord.xy + 7.0) - 0.5) * 0.0035;
    a = max(a + dither, 0.0);

    vec3 col = mix(uColor, uRingColor, clamp(ringBand * 1.5, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
  }
`;

export function createWaterMist(options: WaterMistOptions): WaterMistLayer {
  const group = new THREE.Group();
  group.name = options.name ?? 'water-mist';

  const radius = options.radius ?? 30;
  const height = options.height ?? 0.4;
  const layerHeights = [0.045, 0.11, 0.19, 0.29, 0.4].filter((h) => h <= height);

  const ripples: THREE.Vector4[] = [];
  for (let i = 0; i < WATER_MIST_MAX_RIPPLES; i += 1) {
    const ev = options.ripples[i];
    ripples.push(
      ev ? new THREE.Vector4(ev.x, ev.z, ev.birth, ev.amplitude) : new THREE.Vector4(0, 0, 0, 0),
    );
  }
  const shape = new THREE.Vector4(0.62, 0.16, 6.5, 0);

  const disposables: { dispose: () => void }[] = [];
  const shared = {
    uColor: { value: new THREE.Color(options.color) },
    uRingColor: { value: new THREE.Color(options.ringColor ?? '#dfeef2') },
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uDuration: { value: options.duration },
    uMaxHeight: { value: height },
    uRadius: { value: radius },
    uDensity: { value: options.density ?? 0.8 },
    uSpread: { value: options.spread ?? 7 },
    uBeamEnergy: { value: 0.4 },
    uVaporRing: { value: 0 },
    uEnergy: { value: 1 },
    uRipples: { value: ripples },
    uRippleShape: { value: shape },
  };

  for (const h of layerHeights) {
    const geometry = new THREE.CircleGeometry(radius, 48);
    geometry.rotateX(-Math.PI / 2);
    disposables.push(geometry);
    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared, uHeight: { value: h } },
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    disposables.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = h;
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  return {
    object: group,
    update({ elapsed, progress, energy }) {
      shared.uProgress.value = progress;
      shared.uTime.value = elapsed;
      shared.uEnergy.value = energy ?? 1;
    },
    setBeamEnergy(value) {
      shared.uBeamEnergy.value = value;
    },
    setVaporRing(value) {
      shared.uVaporRing.value = value;
    },
    setDensity(value) {
      shared.uDensity.value = value;
    },
    setPalette(colors) {
      if (colors.color) shared.uColor.value.set(colors.color);
      if (colors.ringColor) shared.uRingColor.value.set(colors.ringColor);
    },
    setColor(color) {
      shared.uColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
