import * as THREE from 'three';
import { COAST_SEA_LEVEL, coastHeight } from '../../subjects/flora/coastMeadow/geometry';
import { WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { displayColor } from '../../subjects/flora/shared/display';
import { getTileNoiseTexture } from '../../subjects/flora/shared/tileNoise';
import { getBreezeTexture } from '../../subjects/flora/shared/windField';
import type { EffectLayer } from '../types';

/**
 * 远海海面：多尺度解析波浪 + 菲涅尔天空反射 + 云隙光下的破碎金色浪尖高光。
 *
 * 波浪相位取闭环相位的整数倍频，噪声细纹用圆周漂移；高光由光落点周围的
 * 椭圆光池 × 波面法线镜面项 × 噪声破碎阈值共同决定，随波峰移动、光退场时
 * 同步消失，不是固定亮带。
 */
export interface CoastSeaPalette {
  deep: string;
  shallow: string;
  skyReflect: string;
  glint: string;
  haze: string;
  /** 与地形湿沙同源：贴岸海水压暗到此色，消除沙滩↔海面的高对比亮/硬边 */
  wetSand: string;
}

export const DEFAULT_COAST_SEA_PALETTE: CoastSeaPalette = {
  deep: '#2c3d4a',
  shallow: '#46586a',
  skyReflect: '#5a6a78',
  glint: '#f2c98a',
  haze: '#a9b6bd',
  wetSand: '#2f2e29',
};

/**
 * 地形高度查找表（x∈[-84,84], z∈[-62,44] → 世界 y），与地形 coastHeight 逐点一致。
 * 海面着色器据此求真实水深（COAST_SEA_LEVEL - 地形高），浅水透明带严格贴合真实海岸交线，
 * 即使地形外缘 coastMask 下沉导致水线偏离 shoreZ(x) 也不会出现错位亮块。
 */
const HEIGHT_X_MIN = -84;
const HEIGHT_X_MAX = 84;
const HEIGHT_Z_MIN = -62;
const HEIGHT_Z_MAX = 44;
// 只编码潮线附近的窄高度带（±0.3m），8-bit 单通道即可有 ~2mm 精度，线性过滤无跨字节断层
const HEIGHT_Y_MIN = COAST_SEA_LEVEL - 0.3;
const HEIGHT_Y_RANGE = 0.6;

function createHeightLookupTexture(): THREE.DataTexture {
  const width = 512;
  const height = 384;
  const data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    const z = HEIGHT_Z_MIN + ((j + 0.5) / height) * (HEIGHT_Z_MAX - HEIGHT_Z_MIN);
    for (let i = 0; i < width; i++) {
      const x = HEIGHT_X_MIN + ((i + 0.5) / width) * (HEIGHT_X_MAX - HEIGHT_X_MIN);
      const encoded = Math.max(0, Math.min(1, (coastHeight(x, z) - HEIGHT_Y_MIN) / HEIGHT_Y_RANGE));
      const byte = Math.round(encoded * 255);
      const idx = (j * width + i) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSkyReflect;
  uniform vec3 uGlint;
  uniform vec3 uHaze;
  uniform vec3 uWetSand;
  uniform vec3 uLightDir;
  uniform vec2 uLightTarget;
  uniform float uLightEnergy;
  uniform float uLightRadius;
  /** 常驻光廊强度 0..1：远海地平线 → 岸线 → 小岛的连续暖光，永不归零 */
  uniform float uCorridor;
  uniform float uPhase;
  uniform float uWave;
  uniform sampler2D uNoiseMap;
  uniform sampler2D uHeightMap;
  varying vec3 vWorld;
  ${WIND_GLSL}

  float seaWave(vec2 p, float ph) {
    float h = 0.0;
    h += sin(dot(p, vec2(0.19, 0.16)) + ph) * 0.4;
    h += sin(dot(p, vec2(-0.25, 0.29)) + ph * 2.0 + 1.3) * 0.28;
    h += sin(dot(p, vec2(0.41, -0.17)) + ph * 3.0 + 2.4) * 0.17;
    h += sin(dot(p, vec2(-0.35, -0.44)) + ph * 4.0 + 0.7) * 0.1;
    return h;
  }

  void main() {
    vec2 p = vWorld.xz;
    float ph = uPhase;
    float e = 0.6;
    float h0 = seaWave(p, ph);
    float hx = seaWave(p + vec2(e, 0.0), ph);
    float hz = seaWave(p + vec2(0.0, e), ph);

    // 细纹：两层不同尺度的无缝噪声，圆周漂移保证首尾同帧
    vec2 q = p * 0.017 + vec2(cos(ph), sin(ph)) * 0.035;
    vec2 q2 = p * 0.045 + vec2(cos(ph * 2.0 + 1.1), sin(ph * 2.0 + 1.1)) * 0.05;
    float n0 = texture2D(uNoiseMap, q).r;
    float nx = texture2D(uNoiseMap, q + vec2(0.014, 0.0)).r;
    float nz = texture2D(uNoiseMap, q + vec2(0.0, 0.014)).r;
    float m0 = texture2D(uNoiseMap, q2).g;
    float mx = texture2D(uNoiseMap, q2 + vec2(0.03, 0.0)).g;
    float mz = texture2D(uNoiseMap, q2 + vec2(0.0, 0.03)).g;

    float slope = uWave;
    float dx = ((hx - h0) / e) * 0.72 * slope + (nx - n0) * 2.0 + (mx - m0) * 1.0;
    float dz = ((hz - h0) / e) * 0.72 * slope + (nz - n0) * 2.0 + (mz - m0) * 1.0;
    vec3 N = normalize(vec3(-dx * 1.5, 1.0, -dz * 1.5));
    vec3 V = normalize(cameraPosition - vWorld);
    float ndv = max(dot(N, V), 0.0);
    float fres = pow(1.0 - ndv, 4.0);

    float dist = length(vWorld - cameraPosition);
    float farT = smoothstep(190.0, 340.0, dist);
    // 地形高度查找表 → 真实水深：浅水透明带严格贴合真实海岸交线（含外缘 coastMask 下沉区）
    vec2 hUv = vec2(
      (vWorld.x - ${HEIGHT_X_MIN.toFixed(1)}) / ${(HEIGHT_X_MAX - HEIGHT_X_MIN).toFixed(1)},
      (vWorld.z - ${HEIGHT_Z_MIN.toFixed(1)}) / ${(HEIGHT_Z_MAX - HEIGHT_Z_MIN).toFixed(1)}
    );
    float terrainY = ${HEIGHT_Y_MIN.toFixed(3)} + texture2D(uHeightMap, clamp(hUv, 0.0, 1.0)).r * ${HEIGHT_Y_RANGE.toFixed(3)};
    float shoreDist = ${COAST_SEA_LEVEL.toFixed(3)} - terrainY; // >0 表示水下深度（米），越接近 0 越靠岸
    float shoreT = 1.0 - smoothstep(0.0, 0.5, shoreDist); // 靠岸浅、外海深
    vec3 base = mix(uDeep, uShallow, clamp(0.2 + 0.5 * fres + shoreT * 0.35, 0.0, 1.0));
    vec3     col = mix(base, uSkyReflect, clamp(fres * 1.15, 0.0, 1.0));
    col += uSkyReflect * smoothstep(0.35, 1.0, h0 * 0.5 + 0.5) * 0.045;

    // 常驻海面光廊：沿云隙方位从远海地平线一路接到岸线，让天边的暖光有一条可见的路走到小岛。
    // 轴心从岸边 x≈1 缓慢偏到远海 x≈38（云隙偏右 8°），宽度随距离张开，侧视时不会断成细线；
    // 两层噪声把光廊打碎成碎金。用 mix 而非加法：暖色加法叠蓝海经 ACES 会偏绿。
    float farAxis = clamp((-p.y - 18.0) / 230.0, 0.0, 1.0);
    float axisX = mix(1.0, 38.0, farAxis);
    float axisW = mix(7.0, 19.0, farAxis);
    float lateral = exp(-pow((p.x - axisX) / axisW, 2.0));
    float along = smoothstep(-280.0, -230.0, p.y) * (1.0 - smoothstep(-28.0, -10.0, p.y));
    float shard = texture2D(uNoiseMap, p * 0.06 + vec2(cos(ph), sin(ph)) * 0.04).r * 0.55
                + texture2D(uNoiseMap, p * 0.017 - vec2(3.1, 1.7)).g * 0.45;
    float sheen = lateral * along * (0.35 + 0.65 * smoothstep(0.28, 0.72, shard)) * uCorridor;
    vec3 warmSheen = mix(uSkyReflect, uGlint, 0.75);
    col = mix(col, warmSheen, clamp(sheen * 0.72, 0.0, 0.62));
    // 水线：不做硬轮廓，改为「按真实水深渐显」的 alpha 过渡。
    // 海面与地形在岸线处是两条独立着色、互相深度测试的几何体，只要存在对比差，
    // 相机亚像素移动就会让 MSAA 覆盖翻转成一条闪烁的锯齿边（近共面处还会 z-fighting）。
    // 让 alpha 从水深 0 平滑升到 1（0–0.32m），岸边像素海面几乎透明，露出其下方连续
    // 的地形湿沙，硬轮廓被一条解析的渐变带替代；泡沫用静态噪声打碎，不随相位漂移。
    float shoreAlpha = smoothstep(0.0, 0.32, shoreDist);
    // 光池（提前到这里：浅水带也要跟地形一起受光，亮岸暗水会割裂）
    vec2 d = p - uLightTarget;
    float r2 = max(uLightRadius * uLightRadius, 1.0);
    float pool = exp(-(d.x * d.x) / (r2 * 2.4) - (d.y * d.y) / (r2 * 0.9));
    float shorePool = clamp(pool * uLightEnergy, 0.0, 1.0);
    float foamBreak = smoothstep(0.38, 0.72, texture2D(uNoiseMap, p * 0.22).r);
    vec3 shoreTone = mix(uWetSand, uShallow, 0.30 + 0.20 * fres + 0.08 * foamBreak);
    // 光池扫过海岸时浅水/湿沙被染暖，与地形湿沙受光同向
    shoreTone = mix(shoreTone, uGlint, shorePool * 0.36);
    // 光廊上岸：浅水/湿沙也沾到同一股暖光，海天光路不会在潮线处断掉
    shoreTone = mix(shoreTone, warmSheen, clamp(sheen * 0.6, 0.0, 0.48));
    // 极轻的破碎泡沫线：只在最浅的一圈、用静态噪声打碎，不随时间漂移
    float foam = smoothstep(0.0, 0.045, shoreDist) * (1.0 - smoothstep(0.045, 0.13, shoreDist)) * foamBreak;
    shoreTone = mix(shoreTone, mix(uHaze, uSkyReflect, 0.5), foam * 0.22);
    col = mix(col, shoreTone, (1.0 - smoothstep(0.0, 0.60, shoreDist)) * 0.85);

    // 云隙光：镜面高光 × 光池 × 高频破碎（细碎浪尖闪点，不是整片暖带）
    vec3 L = normalize(uLightDir);
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, 70.0);
    float sparkleA = texture2D(uNoiseMap, p * 0.19 + vec2(cos(ph * 3.0), sin(ph * 3.0)) * 0.09).b;
    float sparkleB = texture2D(uNoiseMap, p * 0.068 + vec2(sin(ph * 2.0 + 1.3), cos(ph * 2.0 + 1.3)) * 0.06).r;
    // 第三层高频噪声把浪脊上连续的镜面亮带打碎成点状闪点
    float sparkleC = texture2D(uNoiseMap, p * 0.47 + vec2(cos(ph * 3.0 + 2.1), sin(ph * 3.0 + 2.1)) * 0.12).b;
    float breakUp = smoothstep(0.5, 0.78, sparkleA * 0.5 + sparkleB * 0.3 + sparkleC * 0.34);
    float raw = (spec * 1.9 + pow(ndh, 24.0) * 0.05 + pow(ndh, 9.0) * 0.03) * breakUp * pool * uLightEnergy;
    // 窄阈值几乎二值化：浪尖要么是亮金闪点，要么不亮（中低亮度暖色叠在蓝海上会发绿）
    float glint = smoothstep(0.4, 0.47, raw) * (1.0 - farT * 0.6);
    // 高光色往暖白拉一点：纯暖金加法在 R 通道先饱和，剩下的 G 会把亮点染成黄绿
    col += mix(uGlint, vec3(1.0), 0.3) * glint * 0.78;

    col = mix(col, mix(uHaze, uSkyReflect, 0.5), clamp(farT * 0.62, 0.0, 1.0));
    // 矩形海面侧边渐隐到雾色：斜角下不会看到硬直的平面边界
    float sideFade = 1.0 - smoothstep(250.0, 375.0, abs(vWorld.x));
    col = mix(mix(uHaze, uSkyReflect, 0.5), col, sideFade);
    gl_FragColor = vec4(wmDisplay(col), shoreAlpha);
  }
`;

export interface CoastSeaLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<CoastSeaPalette>): void;
  setLight(target: readonly [number, number], energy: number, radius: number): void;
  setLightDirection(direction: THREE.Vector3): void;
  /** 常驻海面光廊强度（scene 由 afterglow 映射，全时 > 0） */
  setCorridor(value: number): void;
  setWave(wave: number): void;
}

export interface CoastSeaOptions extends Partial<CoastSeaPalette> {
  name?: string;
}

export function createCoastSea(options: CoastSeaOptions = {}): CoastSeaLayer {
  const palette: CoastSeaPalette = { ...DEFAULT_COAST_SEA_PALETTE, ...options };
  const uniforms = {
    uDeep: { value: displayColor(palette.deep) },
    uShallow: { value: displayColor(palette.shallow) },
    uSkyReflect: { value: displayColor(palette.skyReflect) },
    uGlint: { value: displayColor(palette.glint) },
    uHaze: { value: displayColor(palette.haze) },
    uWetSand: { value: displayColor(palette.wetSand) },
    uLightDir: { value: new THREE.Vector3(0.2, 0.9, -0.35).normalize() },
    uLightTarget: { value: new THREE.Vector2(0, -40) },
    uLightEnergy: { value: 0 },
    uLightRadius: { value: 8 },
    uCorridor: { value: 0 },
    uPhase: { value: 0 },
    uWave: { value: 1 },
    uNoiseMap: { value: getTileNoiseTexture() },
    uHeightMap: { value: createHeightLookupTexture() },
    uWindMap: { value: getBreezeTexture() },
  };
  // 远海：以原点为中心铺 780×780（x,z ∈ [-390,390]），完全覆盖半径 330 的天幕球底盘，
  // 任意拉远俯瞰都只看到海面渐隐进雾带，不会露出矩形近边或天幕球下半球灰盘；
  // 同时覆盖草甸四周沉入水下的地形，杜绝草海之间的黑色空档。
  const geometry = new THREE.PlaneGeometry(780, 780, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: false,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'coast-sea';
  mesh.position.set(0, 0, 0);
  // 透明海面在不透明地形（0）/ 草叶（1）之后绘制：岸线靠 alpha 渐显盖在水下地形上，
  // 仍早于低空雾（3）与体积光（6），保持原有前后关系。
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update(frame) {
      uniforms.uPhase.value = frame.progress * Math.PI * 2 * 3;
    },
    setPalette(next) {
      Object.assign(palette, next);
      displayColor(palette.deep, uniforms.uDeep.value);
      displayColor(palette.shallow, uniforms.uShallow.value);
      displayColor(palette.skyReflect, uniforms.uSkyReflect.value);
      displayColor(palette.glint, uniforms.uGlint.value);
      displayColor(palette.haze, uniforms.uHaze.value);
      displayColor(palette.wetSand, uniforms.uWetSand.value);
    },
    setLight(target, energy, radius) {
      uniforms.uLightTarget.value.set(target[0], target[1]);
      uniforms.uLightEnergy.value = energy;
      uniforms.uLightRadius.value = radius;
    },
    setLightDirection(direction) {
      uniforms.uLightDir.value.copy(direction).normalize();
    },
    setCorridor(value) {
      uniforms.uCorridor.value = Math.max(0, Math.min(1, value));
    },
    setWave(wave) {
      uniforms.uWave.value = wave;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      uniforms.uHeightMap.value.dispose();
    },
  };
}
