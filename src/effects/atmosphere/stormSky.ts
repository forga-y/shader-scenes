import * as THREE from 'three';
import { WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { displayColor } from '../../subjects/flora/shared/display';
import { getTileNoiseTexture } from '../../subjects/flora/shared/tileNoise';
import { getBreezeTexture } from '../../subjects/flora/shared/windField';
import type { EffectLayer } from '../types';

/**
 * 风暴天幕：三层体积云（高层慢移背景云 / 中层结构云 / 低层厚重暗云）与云隙。
 *
 * 云隙是低层云被撕开的一道横向拉长的口子：撕裂距离由旋转后的云平面坐标叠
 * 两层值噪声给出，`uRift` 驱动开口半径；不是局部透明遮罩。云隙后方暖金天
 * 空亮度由 `uWarmGlow` 控制，撕裂口内外一圈低云内缘叠暖色逆光轮廓。所有漂移
 * 取闭环相位的整数倍频，p=0 与 p=1 逐帧相等。
 */
export interface StormSkyPalette {
  zenith: string;
  horizon: string;
  cloudHigh: string;
  cloudMid: string;
  cloudLow: string;
  haze: string;
  warm: string;
}

export const DEFAULT_STORM_SKY_PALETTE: StormSkyPalette = {
  zenith: '#2e3a46',
  horizon: '#5a6a78',
  cloudHigh: '#56616e',
  cloudMid: '#3d4753',
  cloudLow: '#2c343e',
  haze: '#a9b6bd',
  warm: '#f2c98a',
};

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uCloudHigh;
  uniform vec3 uCloudMid;
  uniform vec3 uCloudLow;
  uniform vec3 uHaze;
  uniform vec3 uWarm;
  uniform float uPhase;
  uniform float uRift;
  uniform float uWarmGlow;
  uniform float uAfterglow;
  uniform vec3 uRiftDir;
  uniform vec2 uRiftQ;
  uniform sampler2D uNoiseMap;
  varying vec3 vDir;
  ${WIND_GLSL}

  // 三层不同尺度的无缝噪声：大尺度云团 + 中尺度翻卷 + 细碎毛边
  float skyCloud(vec2 p, float t) {
    vec2 d1 = vec2(cos(t), sin(t)) * 0.03;
    vec2 d2 = vec2(cos(t * 2.0 + 1.7), sin(t * 2.0 + 1.7)) * 0.045;
    vec2 d3 = vec2(cos(t * 3.0 + 3.1), sin(t * 3.0 + 3.1)) * 0.055;
    float n = texture2D(uNoiseMap, p * 0.16 + d1).r * 0.52
            + texture2D(uNoiseMap, p * 0.37 + d2).g * 0.3
            + texture2D(uNoiseMap, p * 0.8 + d3).b * 0.18;
    return n;
  }

  void main() {
    vec3 ray = normalize(vDir);
    float y = max(ray.y, 0.0);
    vec3 sky = mix(uHorizon, uZenith, pow(y, 0.45));

    // 云平面投影：方向投到 y = 1 的平面上。低仰角钳制下限抬高到 0.10，
    // 避免 ray.y 被钳住后 q 沿竖向冻结、噪声拉成等距竖条（云隙在仰角 15.5° 处 ray.y≈0.267，不受影响）
    vec2 q = ray.xz / max(ray.y, 0.10);
    float t = uPhase;

    // 高层背景云：慢移、大块、柔边（留出天空间隙，不是均匀灰幕）
    float hiN = skyCloud(q * vec2(0.5, 0.82) + vec2(3.1, -1.4), t);
    float high = smoothstep(0.48, 0.7, hiN);
    float hiShade = smoothstep(0.38, 0.78, skyCloud(q * vec2(0.5, 0.82) + vec2(3.4, -1.52), t));
    // 中层结构云：中速、稍碎，带一点自身明暗
    float midN = skyCloud(q * vec2(0.72, 0.95) + vec2(-2.3, 4.2), t * 2.0);
    float mid = smoothstep(0.44, 0.66, midN);
    float midShade = smoothstep(0.34, 0.78, skyCloud(q * vec2(0.74, 0.97) + vec2(-2.05, 4.35), t * 2.0));

    // 云隙：低云被撕开的一道口子。q 是 y=1 平面投影，在仰角 16° 处纵向导数约为
    // 横向的 3.8 倍，因此 c.y 要乘小系数（0.26）才能得到屏幕上近似圆形、不被压扁
    // 的开口；噪声也采样在同一各向同性坐标上，撕边才不会被拉成条纹。
    vec2 c = mat2(0.985, -0.17, 0.17, 0.985) * (q - uRiftQ);
    vec2 cn = vec2(c.x * 0.95, c.y * 0.26);
    float w1 = wmN2(cn * 5.0 + vec2(4.2, 1.1) + vec2(cos(t), sin(t)) * 0.12);
    float w2 = wmN2(cn * 11.0 - vec2(1.7, 3.3) + vec2(cos(t * 2.0), sin(t * 2.0)) * 0.16);
    float tear = length(cn) + w1 * 0.13 + w2 * 0.05;
    float openR = mix(0.05, 0.36, uRift);
    float open = 1.0 - smoothstep(openR * 0.6, openR * 1.3, tear);

    // 低层暗云：成片分布（有缺口才露出高/中层），边缘取窄阈值；云隙把它整片剪掉，
    // 于是亮背景前的轮廓由云自身噪声剪出，而不是一条光滑的椭圆边
    float lowN = skyCloud(c * vec2(0.86, 0.68) + vec2(0.6, 2.2), t * 3.0);
    float lowBody = smoothstep(0.29, 0.4, lowN);
    float low = lowBody * (1.0 - open);

    // 靠近地平线的云淡入湿雾：淡出区间抬到 0.02–0.14，让低仰角拉伸的云噪声在显形前就溶进雾带
    float horizon = smoothstep(0.02, 0.14, ray.y);
    high *= horizon;
    mid *= horizon;
    low *= horizon;

    // 云隙后方透出的暖金天空：只存在于开口内（open），开口外仍是冷灰天幕，不产生光晕
    float core = exp(-dot(cn, cn) * 5.5);
    float bg = clamp(open * (0.74 + 0.26 * core), 0.0, 1.0);
    vec3 lit = mix(sky, uWarm, clamp(bg * uWarmGlow * 1.04, 0.0, 0.93));
    lit += uWarm * bg * core * uWarmGlow * 0.12;

    vec3 col = lit;
    col = mix(col, uCloudHigh * (0.7 + 0.58 * hiShade), high * 0.5);
    col = mix(col, uCloudMid * (0.68 + 0.62 * midShade), mid * 0.66);
    // 低云自身的大尺度明暗：云底更暗、云顶边缘略亮，避免整片同色的灰幕
    float lowMass = skyCloud(c * vec2(0.42, 0.3) + vec2(1.4, 0.8), t * 1.5);
    float lowShade = mix(0.5, 1.16, smoothstep(0.3, 0.72, lowMass)) * (0.86 + 0.28 * lowBody);
    // 低云：背光面仍是暗云，越靠近撕裂口被暖光勾得越亮
    vec3 lowCol = uCloudLow * lowShade + uWarm * core * uWarmGlow * 0.38;
    col = mix(col, lowCol, low * 0.94);
    // 地平线湿雾与海雾的融合：只用少量雾色提亮，不把整条地平线洗白
    vec3 lowHaze = mix(uHorizon, uHaze, 0.38);
    col = mix(col, lowHaze, smoothstep(0.045, 0.0, ray.y));
    // 地平线余辉：云隙闭合后仍有一团暖光挂在远海天边，把海面光廊接回天空。
    // 用视线与云隙方向的夹角做宽锥（不经过 q 的低仰角钳制，不会被拉成竖条），只在近地平线出现；
    // uAfterglow 全时 >0，所以「光离去」之后天边仍有记忆，而不是一整片死黑。
    float align = dot(ray, normalize(uRiftDir));
    float horizonGlow = smoothstep(0.90, 0.975, align) * (1.0 - smoothstep(0.02, 0.18, ray.y));
    col = mix(col, uWarm, clamp(horizonGlow * uAfterglow * 0.62, 0.0, 0.58));
    gl_FragColor = vec4(wmDisplay(col), 1.0);
  }
`;

export interface StormSkyLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<StormSkyPalette>): void;
  /** rift 0..1 云隙张开度；warmGlow 0..1 云隙后方暖光强度 */
  setRift(rift: number, warmGlow: number): void;
  /** 常驻余辉 0..1：云隙闭合后地平线仍保留的暖光 */
  setAfterglow(value: number): void;
}

/** 云隙方向，与 choreography.RIFT_DIRECTION 成对；由场景显式传入，避免 effects 反向依赖 scenes */
const DEFAULT_RIFT_DIRECTION = new THREE.Vector3(0.1341, 0.2672, -0.9542).normalize();

export function createStormSky(
  options: Partial<StormSkyPalette> & {
    radius?: number;
    name?: string;
    riftDirection?: THREE.Vector3;
  } = {},
): StormSkyLayer {
  const palette: StormSkyPalette = { ...DEFAULT_STORM_SKY_PALETTE, ...options };
  const uniforms = {
    uZenith: { value: displayColor(palette.zenith) },
    uHorizon: { value: displayColor(palette.horizon) },
    uCloudHigh: { value: displayColor(palette.cloudHigh) },
    uCloudMid: { value: displayColor(palette.cloudMid) },
    uCloudLow: { value: displayColor(palette.cloudLow) },
    uHaze: { value: displayColor(palette.haze) },
    uWarm: { value: displayColor(palette.warm) },
    uPhase: { value: 0 },
    uRift: { value: 0 },
    uWarmGlow: { value: 0 },
    uAfterglow: { value: 0 },
    uRiftDir: { value: (options.riftDirection ?? DEFAULT_RIFT_DIRECTION).clone().normalize() },
    // 云隙方向（y=1 云平面上的坐标）：仰角约 15.5°，偏右约 8°，与 RIFT_DIRECTION 对应
    uRiftQ: { value: new THREE.Vector2(0.502, -3.571) },
    uNoiseMap: { value: getTileNoiseTexture() },
    uWindMap: { value: getBreezeTexture() },
  };

  const geometry = new THREE.SphereGeometry(options.radius ?? 330, 64, 40);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const object = new THREE.Mesh(geometry, material);
  object.name = options.name ?? 'storm-sky';
  object.renderOrder = -20;
  object.frustumCulled = false;

  return {
    object,
    update(frame) {
      // 30 秒三个整数周期：phase 在 p=0 与 p=1 相差 6π，所有 cos/sin 整数倍频严格同帧
      uniforms.uPhase.value = frame.progress * Math.PI * 2 * 3;
    },
    setRift(rift, warmGlow) {
      uniforms.uRift.value = Math.max(0, Math.min(1, rift));
      uniforms.uWarmGlow.value = Math.max(0, Math.min(1.2, warmGlow));
    },
    setAfterglow(value) {
      uniforms.uAfterglow.value = Math.max(0, Math.min(1, value));
    },
    setPalette(next) {
      Object.assign(palette, next);
      displayColor(palette.zenith, uniforms.uZenith.value);
      displayColor(palette.horizon, uniforms.uHorizon.value);
      displayColor(palette.cloudHigh, uniforms.uCloudHigh.value);
      displayColor(palette.cloudMid, uniforms.uCloudMid.value);
      displayColor(palette.cloudLow, uniforms.uCloudLow.value);
      displayColor(palette.haze, uniforms.uHaze.value);
      displayColor(palette.warm, uniforms.uWarm.value);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
