import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 沉雾天幕层：暗蓝墨色天空 + 云隙裂隙（天光从这里斜切而下）。
 *
 * 它不是夜空：没有月亮、没有星，只有压得很低的沉雾与一道窄缝。
 * - 竖向渐变：地平线处是较亮的雾蓝（与水面远处的倒影色相接），向上沉入墨蓝；
 * - 低频云/雾噪声缓慢流动（整数倍频，循环无缝）；
 * - 裂隙在**世界坐标**里定位：给定天空平面上的裂隙中心 (x, y) 与倾角，
 *   沿光束轴线方向展开成一道窄亮缝，外围是一圈被云层压碎的柔光晕；
 * - 亮度由 `uSlitEnergy` 驱动（开场只有底噪，4–8s 渐显，24–30s 收回底噪）。
 *
 * 可复用于任何「没有光源本体、只有一道云隙天光」的暗场景。
 */

export interface InkSkyOptions {
  /** 天顶墨蓝色 */
  topColor: string;
  /** 地平线雾蓝 */
  horizonColor: string;
  /** 裂隙与光束的冷青月白色 */
  slitColor: string;
  /** 裂隙中心（世界 x, y；天空面片在 z 负方向，所以 y 即世界高度） */
  slitCenter?: [number, number];
  /** 裂隙倾角（弧度，从竖直方向向 +x 偏；正值 = 上端偏左、下端偏右） */
  slitAngle?: number;
  /** 面片距离（世界 z，负值） */
  z?: number;
  name?: string;
}

export interface InkSkyPalette {
  topColor?: string;
  horizonColor?: string;
  slitColor?: string;
}

export interface InkSkyLayer extends EffectLayer<THREE.Mesh> {
  /** 裂隙/云隙辉光强度（0 = 只剩底噪，1 = 完全亮起） */
  setSlitEnergy(value: number): void;
  setPalette(colors: InkSkyPalette): void;
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSlitColor;
  uniform vec2 uSlitCenter;
  uniform float uSlitAngle;
  uniform float uSlitEnergy;
  uniform float uProgress;
  uniform float uEnergy;

  varying vec3 vWorld;
  varying vec2 vUv;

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
         + valueNoise(p * 2.03 + 4.1) * 0.27
         + valueNoise(p * 4.11 - 2.3) * 0.18;
  }

  void main() {
    // 天幕是包住场景的圆筒：把柱面上的点沿原点射线投回 z=-52 的虚拟平面，
    // 裂隙 / 云层 / 破晓仍按原来的世界 xy 定位，但侧向机位不会再看到天幕平板边缘之外的黑洞。
    float zAbs = max(abs(vWorld.z), 12.0);
    vec2 sky = vec2(vWorld.x * 52.0 / zAbs, vWorld.y);
    float front = smoothstep(0.0, -14.0, vWorld.z);

    // 以世界高度做竖向渐变：地平线附近是雾蓝，向上沉入靛青（暗部有色相，不是死黑）
    float h = clamp(vWorld.y / 20.0, 0.0, 1.0);
    float grad = pow(h, 0.62);
    vec3 col = mix(uHorizonColor, uTopColor, grad);

    // 破晓散射：地平线以上一层很宽的冷光，偏左（天光来的方向）更亮，
    // 让「暗」读成被天光撑开的沉雾，而不是关灯后的黑背景
    float dawn = exp(-max(vWorld.y, 0.0) / 8.0);
    float dawnSide = 0.5 + 0.5 * smoothstep(20.0, -24.0, sky.x);
    col += uHorizonColor * dawn * dawnSide * 0.46 * mix(0.45, 1.0, front);

    // 沉雾云层：横向拉长、缓慢流动（圆周相位，循环无缝）
    float phase = uProgress * 6.2831853;
    vec2 q = vec2(sky.x * 0.075 + cos(phase) * 0.35, sky.y * 0.16 + sin(phase) * 0.18);
    float cloud = fbm(q + fbm(q * 0.55 + 1.7) * 0.9);
    float cloudBand = smoothstep(0.32, 0.82, cloud);
    col *= 0.8 + 0.42 * cloud;
    // 低空沉雾更浓：地平线附近压一层灰蓝，把远景剪影托出来
    float lowMist = exp(-max(vWorld.y, 0.0) * 0.17) * (0.5 + 0.5 * cloudBand);
    col = mix(col, uHorizonColor * 1.35, lowMist * 0.55);

    // ---- 云隙裂隙：在世界 xy 里沿光束轴线展开 ----
    vec2 w = sky - uSlitCenter;
    float c = cos(uSlitAngle);
    float s = sin(uSlitAngle);
    // along: 沿裂隙轴向（向上为正）；across: 横向（向右为正）
    float along = -w.x * s + w.y * c;
    float across = w.x * c + w.y * s;

    // 云层把裂隙边缘啃出柔和参差（幅度远小于缝宽，避免读成闪电），并沿轴向切成明暗段
    float ragged = (fbm(vec2(along * 0.35 + 3.0, across * 0.5)) - 0.5) * 0.42;
    float slitWidth = 0.85;
    float slit = exp(-pow((across + ragged) / slitWidth, 2.0))
               * smoothstep(13.0, 2.0, abs(along + 1.0));
    // 近晕 + 远晕：远晕沿光束方向铺开，和丁达尔薄纱接上
    float halo = exp(-pow(across / 4.6, 2.0) - pow(along / 9.5, 2.0));
    float wide = exp(-pow(across / 12.0, 2.0) - pow(along / 15.0, 2.0));
    float haloBroken = halo * (0.3 + 0.7 * cloudBand);
    float streak = smoothstep(0.25, 0.8, fbm(vec2(across * 1.3, along * 0.45 + 1.3)));
    float slitGlow = slit * (0.35 + 0.65 * streak) + haloBroken * 0.3 + wide * (0.35 + 0.65 * cloudBand) * 0.22;
    slitGlow *= front;

    float slitEnergy = uSlitEnergy * (0.25 + 0.75 * uEnergy);
    col += uSlitColor * slitGlow * slitEnergy * 0.3;
    // 裂隙核心压到接近月白（给 Bloom 一点可抓的边缘，但绝不成团）
    col += mix(uSlitColor, vec3(1.0), 0.3) * slit * slitEnergy * 0.05 * front;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createInkSky(options: InkSkyOptions): InkSkyLayer {
  const uniforms = {
    uTopColor: { value: new THREE.Color(options.topColor) },
    uHorizonColor: { value: new THREE.Color(options.horizonColor) },
    uSlitColor: { value: new THREE.Color(options.slitColor) },
    uSlitCenter: { value: new THREE.Vector2(...(options.slitCenter ?? [-7.6, 12.2])) },
    uSlitAngle: { value: options.slitAngle ?? 0.56 },
    uSlitEnergy: { value: 0 },
    uProgress: { value: 0 },
    uEnergy: { value: 1 },
  };

  // 包住场景的天幕圆筒（不再是 z=-52 的平板）：半径要大于水面圆盘（70），否则地平线处会被水盖住
  const radius = 78;
  const height = 96;
  const geometry = new THREE.CylinderGeometry(radius, radius, height, 64, 1, true);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'ink-sky';
  mesh.position.set(0, 20, 0);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 1;
    },
    setSlitEnergy(value) {
      uniforms.uSlitEnergy.value = value;
    },
    setPalette(colors) {
      if (colors.topColor) uniforms.uTopColor.value.set(colors.topColor);
      if (colors.horizonColor) uniforms.uHorizonColor.value.set(colors.horizonColor);
      if (colors.slitColor) uniforms.uSlitColor.value.set(colors.slitColor);
    },
    setColor(color) {
      uniforms.uSlitColor.value.set(color as THREE.ColorRepresentation);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
