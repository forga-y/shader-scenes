import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 阴夜天幕（Overcast Night Sky）：一个不露硬边的圆筒天幕。
 *
 * 不是一块平面背景板：圆筒半径远大于水面与主体，任何机位（包括侧向环绕）
 * 都看不到边缘。片元沿世界方向求值：
 * - 墨蓝（顶）→ 灰蓝（近地平）的阴夜渐变，地平线一带有一条更亮的雾蓝带；
 * - 左上云后一团柔和的月色光晕（是光晕不是月盘），被低频云絮切割并极缓流动；
 * - 极淡的远星（稀疏、静止、被云压暗）。
 *
 * 所有漂移用 `progress` 的圆周相位（`cos / sin`），循环首尾严格相接。
 */

export interface OvercastNightSkyPalette {
  topColor: string;
  horizonColor: string;
  glowColor: string;
  glowCore: string;
  cloudColor: string;
  starColor: string;
}

export interface OvercastNightSkyOptions extends OvercastNightSkyPalette {
  /** 云后月色所在方向（世界空间，从原点指向光源） */
  glowDirection?: [number, number, number];
  radius?: number;
  height?: number;
  centerY?: number;
  name?: string;
}

export interface OvercastNightSkyLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<OvercastNightSkyPalette>): void;
  setGlowEnergy(energy: number): void;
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
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uGlowCore;
  uniform vec3 uCloud;
  uniform vec3 uStar;
  uniform vec3 uGlowDir;
  uniform float uProgress;
  uniform float uEnergy;
  uniform float uGlowEnergy;
  uniform float uCenterY;
  varying vec3 vWorld;

  float skyHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float skyNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = skyHash(i);
    float b = skyHash(i + vec2(1.0, 0.0));
    float c = skyHash(i + vec2(0.0, 1.0));
    float d = skyHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float skyFbm(vec2 p) {
    return skyNoise(p) * 0.55 + skyNoise(p * 2.07 + 3.1) * 0.28 + skyNoise(p * 4.13 - 1.7) * 0.17;
  }

  void main() {
    vec3 dir = normalize(vWorld - vec3(0.0, uCenterY, 0.0));
    float elev = clamp((vWorld.y - 0.0) / 26.0, -0.4, 1.0);

    // 阴夜渐变：顶墨蓝 → 近地平灰蓝
    vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.72, elev));
    // 地平线附近一条更亮的雾蓝带
    float band = exp(-pow((elev - 0.015) / 0.13, 2.0));
    col += uHorizon * band * 0.26;

    // 云絮：沿方位角缓慢漂移（圆周相位，循环无缝）
    float az = atan(dir.x, -dir.z);
    vec2 cuv = vec2(az * 1.35, elev * 2.1 + 0.3);
    float ph = uProgress * 6.2831853;
    vec2 drift = vec2(cos(ph), sin(ph)) * 0.22;
    float cloudA = skyFbm(cuv * 1.25 + drift + 2.4);
    float cloudB = skyFbm(cuv * 2.6 - drift * 0.7 + 7.1);
    float cloud = smoothstep(0.44, 0.8, cloudA * 0.62 + cloudB * 0.38);

    // 云后月色：光晕（不是月盘），被云切割
    float g = max(dot(dir, normalize(uGlowDir)), 0.0);
    float halo = pow(g, 14.0) * 0.52 + pow(g, 3.6) * 0.22;
    float core = pow(g, 120.0);
    float moon = (halo * (1.0 - cloud * 0.62) + core * (1.0 - cloud * 0.5) * 0.85) * uGlowEnergy;
    col += uGlow * moon * 0.95 + uGlowCore * core * (1.0 - cloud * 0.55) * uGlowEnergy * 0.5;

    // 云层本身：比夜空略亮一点的灰蓝，压住远星
    col = mix(col, uCloud, cloud * 0.42 * smoothstep(-0.05, 0.2, elev));

    // 远星：稀疏静止，只在无云的高处透出
    float starMask = 0.0;
    if (elev > 0.06) {
      vec2 sg = vec2(az * 46.0, elev * 72.0);
      vec2 cell = floor(sg);
      vec2 f = fract(sg) - 0.5;
      float h = skyHash(cell);
      if (h > 0.985) {
        vec2 off = (vec2(skyHash(cell + 3.1), skyHash(cell + 9.7)) - 0.5) * 0.6;
        float d = length(f - off);
        starMask = smoothstep(0.09, 0.0, d) * (0.35 + 0.65 * skyHash(cell + 5.3));
      }
    }
    starMask *= (1.0 - cloud * 0.85) * smoothstep(0.05, 0.3, elev);
    col += uStar * starMask * 0.55;

    col *= 0.55 + 0.45 * uEnergy;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createOvercastNightSky(options: OvercastNightSkyOptions): OvercastNightSkyLayer {
  const radius = options.radius ?? 60;
  // 圆筒必须向下延伸得足够深：透过半透水面看到的视线会继续下行，
  // 若筒底太高，会在水面下方露出筒口（背景色），形成一条弧形暗带。
  const height = options.height ?? 150;
  const centerY = options.centerY ?? -22;
  /** 云与月晕的方向求心（天穹球心，不是圆筒几何中心） */
  const domeCenterY = 2;

  const glowDir = new THREE.Vector3(...(options.glowDirection ?? [-0.46, 0.5, -0.73])).normalize();

  const uniforms = {
    uTop: { value: new THREE.Color(options.topColor) },
    uHorizon: { value: new THREE.Color(options.horizonColor) },
    uGlow: { value: new THREE.Color(options.glowColor) },
    uGlowCore: { value: new THREE.Color(options.glowCore) },
    uCloud: { value: new THREE.Color(options.cloudColor) },
    uStar: { value: new THREE.Color(options.starColor) },
    uGlowDir: { value: glowDir },
    uProgress: { value: 0 },
    uEnergy: { value: 1 },
    uGlowEnergy: { value: 1 },
    uCenterY: { value: domeCenterY },
  };

  const geometry = new THREE.CylinderGeometry(radius, radius, height, 56, 1, true);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    transparent: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'overcast-night-sky';
  mesh.position.y = centerY;
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ progress, energy }) {
      uniforms.uProgress.value = progress;
      uniforms.uEnergy.value = energy ?? 1;
    },
    setPalette(palette) {
      if (palette.topColor) uniforms.uTop.value.set(palette.topColor);
      if (palette.horizonColor) uniforms.uHorizon.value.set(palette.horizonColor);
      if (palette.glowColor) uniforms.uGlow.value.set(palette.glowColor);
      if (palette.glowCore) uniforms.uGlowCore.value.set(palette.glowCore);
      if (palette.cloudColor) uniforms.uCloud.value.set(palette.cloudColor);
      if (palette.starColor) uniforms.uStar.value.set(palette.starColor);
    },
    setGlowEnergy(energy) {
      uniforms.uGlowEnergy.value = energy;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
