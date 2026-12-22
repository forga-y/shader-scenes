import * as THREE from 'three';
import { WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { displayColor } from '../../subjects/flora/shared/display';
import { getTileNoiseTexture } from '../../subjects/flora/shared/tileNoise';
import { getBreezeTexture } from '../../subjects/flora/shared/windField';
import type { EffectLayer } from '../types';

/**
 * 低空海雾与贴地薄雾：一层贴着海岸与草甸的水平雾带（普通透明混合）。
 *
 * 远海一侧更浓、草甸一侧更薄，贴镜头处淡出；风把噪声域整体推向一侧
 * （`uWindShift` 由场景按风包络给出，首尾为 0），光束穿过时在落点附近
 * 被照亮并染上暖色。雾不会完全吞没地形，光走后雾仍在。
 *
 * 注意：不用加法混合——把中性灰雾色加到蓝海上再经 ACES 会偏绿；普通混合只
 * 用雾色本身替换海面，色相稳定。
 */
const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uLightColor;
  uniform vec2 uLightTarget;
  uniform float uLightEnergy;
  uniform float uLightRadius;
  /** 常驻光廊散射 0..1：与海面 / 天幕共用同一条光路，让空气本身承载暖光 */
  uniform float uCorridor;
  uniform float uPhase;
  uniform float uEnergy;
  uniform float uDensity;
  uniform vec2 uWindShift;
  uniform sampler2D uNoiseMap;
  varying vec3 vWorld;
  ${WIND_GLSL}

  void main() {
    vec2 p = vWorld.xz * 0.024 + uWindShift + vec2(cos(uPhase), sin(uPhase)) * 0.055;
    float n = texture2D(uNoiseMap, p).r * 0.55
            + texture2D(uNoiseMap, p * 2.1 + vec2(3.7, 1.9)).g * 0.29
            + texture2D(uNoiseMap, p * 4.3 - vec2(1.9, 4.1)).b * 0.16;
    float mist = smoothstep(0.42, 0.86, n);

    // 远海雾带更浓，草甸贴地薄雾更轻
    float sea = smoothstep(-22.0, -38.0, vWorld.z) * (1.0 - smoothstep(90.0, 190.0, -vWorld.z)) * 0.62;
    float land = smoothstep(-22.0, -13.0, vWorld.z) * 0.4;
    float nearFade = smoothstep(2.5, 9.0, distance(cameraPosition, vWorld));

    vec2 dl = vWorld.xz - uLightTarget;
    float r2 = max(uLightRadius * uLightRadius, 1.0);
    float pool = exp(-dot(dl, dl) / (r2 * 4.5)) * uLightEnergy;

    // 常驻光廊散射：雾层在同一条从远海到岸线的光路上被暖光染色，
    // 空气本身成为光的载体（氛围感的关键：不是只有物体表面被点亮）。
    float farAxis = clamp((-vWorld.z - 18.0) / 230.0, 0.0, 1.0);
    float axisX = mix(1.0, 38.0, farAxis);
    float axisW = mix(9.0, 22.0, farAxis);
    float lateral = exp(-pow((vWorld.x - axisX) / axisW, 2.0));
    float along = smoothstep(-280.0, -230.0, vWorld.z) * (1.0 - smoothstep(-28.0, -10.0, vWorld.z));
    float corridor = lateral * along * uCorridor;

    // 光廊散射色必须接近暖白而非纯暖金：纯暖色叠在蓝海上经 ACES 会先饱和 R，
    // 逐通道压缩后 G 相对胜出，水线被推成橄榄绿。白化 78% 让三通道一起走高光
    // 压缩，只留下很轻的暖调；实测该比例能保住金色天光又不再出现绿色带。
    vec3 corridorColor = mix(uLightColor, vec3(1.0), 0.78);
    vec3 display = mix(uColor, corridorColor, clamp(pool * 0.7 + corridor * 0.5, 0.0, 0.8))
                 * (0.72 + 0.5 * pool + 0.22 * corridor);
    // 矩形雾面侧边渐隐：斜角下不露出硬直边界
    float sideFade = 1.0 - smoothstep(130.0, 250.0, abs(vWorld.x));
    float alpha = mist * (sea + land) * uDensity * uEnergy * nearFade * sideFade * (1.0 + 0.9 * pool + 0.65 * corridor);
    gl_FragColor = vec4(wmDisplay(display), clamp(alpha, 0.0, 0.55));
  }
`;

export interface CoastMistLayer extends EffectLayer<THREE.Mesh> {
  setPalette(color: string, lightColor: string): void;
  /** 风把雾推向一侧的噪声域偏移（首尾为 0） */
  setWindShift(x: number, y: number): void;
  setLight(target: readonly [number, number], energy: number, radius: number): void;
  /** 常驻光廊散射强度（scene 由 afterglow 映射） */
  setCorridor(value: number): void;
}

export interface CoastMistOptions {
  color?: string;
  lightColor?: string;
  density?: number;
  y?: number;
  name?: string;
}

export function createCoastMist(options: CoastMistOptions = {}): CoastMistLayer {
  const uniforms = {
    uColor: { value: displayColor(options.color ?? '#a9b6bd') },
    uLightColor: { value: displayColor(options.lightColor ?? '#f2c98a') },
    uLightTarget: { value: new THREE.Vector2(0, -40) },
    uLightEnergy: { value: 0 },
    uLightRadius: { value: 8 },
    uCorridor: { value: 0 },
    uPhase: { value: 0 },
    uEnergy: { value: 1 },
    uDensity: { value: options.density ?? 0.34 },
    uWindShift: { value: new THREE.Vector2(0, 0) },
    uNoiseMap: { value: getTileNoiseTexture() },
    uWindMap: { value: getBreezeTexture() },
  };
  const geometry = new THREE.PlaneGeometry(520, 320, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'coast-mist';
  mesh.position.set(0, options.y ?? 0.55, -120);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update(frame) {
      uniforms.uPhase.value = frame.progress * Math.PI * 2 * 3;
      uniforms.uEnergy.value = frame.energy ?? 1;
    },
    setPalette(color, lightColor) {
      displayColor(color, uniforms.uColor.value);
      displayColor(lightColor, uniforms.uLightColor.value);
    },
    setWindShift(x, y) {
      uniforms.uWindShift.value.set(x, y);
    },
    setLight(target, energy, radius) {
      uniforms.uLightTarget.value.set(target[0], target[1]);
      uniforms.uLightEnergy.value = energy;
      uniforms.uLightRadius.value = radius;
    },
    setCorridor(value) {
      uniforms.uCorridor.value = Math.max(0, Math.min(1, value));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
