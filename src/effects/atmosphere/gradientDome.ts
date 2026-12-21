import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 渐变天幕层：一只内向的大球壳，自上而下三段渐变 + 地平线一线辉光。
 *
 * 纯色背景会让夜空读成一张贴纸：没有「天顶更深、地平线稍亮」的纵深，
 * 也没有一条把空间压住的水平线。这个图层只负责这件最基础的事——
 * 渐变与地平辉光，星点交给 `layeredStars`，云与月晕交给 `overcastNightSky`。
 *
 * 它不认识任何主体：只接收三段颜色与辉光强度。
 */

export interface GradientDomePalette {
  topColor: string;
  midColor: string;
  bottomColor: string;
  horizonGlow: string;
}

export interface GradientDomeOptions extends Partial<GradientDomePalette> {
  /** 球壳半径（世界单位），默认 120 */
  radius?: number;
  /** 地平线辉光强度 0..1，默认 0.35 */
  glow?: number;
  /** 地平线辉光的垂直宽度（方向 y 的高斯半径），默认 0.05 */
  glowWidth?: number;
  name?: string;
}

export interface GradientDomeLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<GradientDomePalette>): void;
}

const DEFAULT_PALETTE: GradientDomePalette = {
  topColor: '#05070f',
  midColor: '#0d1830',
  bottomColor: '#070b16',
  horizonGlow: '#1b3a5c',
};

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uBottom;
  uniform vec3 uGlow;
  uniform float uGlowEnergy;
  uniform float uGlowWidth;

  varying vec3 vDir;

  void main() {
    float h = normalize(vDir).y;
    vec3 col = h > 0.0
      ? mix(uMid, uTop, smoothstep(0.0, 0.6, h))
      : mix(uMid, uBottom, smoothstep(0.0, 0.35, -h));
    // 地平线一线极淡辉光：把空间压住，不让主体悬在纯色里
    float band = exp(-pow(h / max(1e-4, uGlowWidth), 2.0));
    col += uGlow * band * uGlowEnergy;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createGradientDome(options: GradientDomeOptions = {}): GradientDomeLayer {
  const palette: GradientDomePalette = { ...DEFAULT_PALETTE, ...options };
  const geometry = new THREE.SphereGeometry(options.radius ?? 120, 48, 32);
  const uniforms = {
    uTop: { value: new THREE.Color(palette.topColor) },
    uMid: { value: new THREE.Color(palette.midColor) },
    uBottom: { value: new THREE.Color(palette.bottomColor) },
    uGlow: { value: new THREE.Color(palette.horizonGlow) },
    uGlowEnergy: { value: options.glow ?? 0.35 },
    uGlowWidth: { value: options.glowWidth ?? 0.05 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'gradient-dome';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    update({ energy }) {
      uniforms.uGlowEnergy.value = (options.glow ?? 0.35) * (energy ?? 1);
    },
    setPalette(next) {
      Object.assign(palette, next);
      uniforms.uTop.value.set(palette.topColor);
      uniforms.uMid.value.set(palette.midColor);
      uniforms.uBottom.value.set(palette.bottomColor);
      uniforms.uGlow.value.set(palette.horizonGlow);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
