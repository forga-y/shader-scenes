import * as THREE from 'three';
import { TAU } from '../../utils/math';
import { WIND_GLSL } from '../../subjects/flora/maple/shaders';
import { displayColor } from '../../subjects/flora/shared/display';
import type { EffectLayer } from '../types';

/**
 * 秋日林间天幕：直接复用参考实现 `wind-maple` 的 `forest.webp` 全景
 * （Poly Haven CC0 素材拼合的秋林 + 云层）与 `generate.worker.js` 的 `woodland()`
 * 调色，以及 `panorama.js` 的 41m 球面投影（近景树线随相机视差、云层无限远）。
 *
 * 太阳位置由 `setSunDirection` 驱动：全景云带按太阳方位对齐，天空叠上
 * `sunlight.js` 的 composite 暖色直射与太阳盘/光晕。
 */
export interface AutumnSkyPalette {
  zenith: string;
  horizon: string;
  forest: string;
  sun: string;
  haze: string;
}

export const DEFAULT_AUTUMN_SKY_PALETTE: AutumnSkyPalette = {
  zenith: '#5f7a8f',
  horizon: '#b9b6a8',
  forest: '#4f5740',
  sun: '#ffd2a0',
  haze: '#a9b3b6',
};

const FOREST_URL = '/assets/textures/wind-maple/forest.webp';
const PANO_WIDTH = 2048;
const PANO_HEIGHT = 640;

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uForestMap;
  uniform vec3 uSunDir;
  uniform vec3 uSunTint;
  uniform vec3 uTint;
  uniform vec3 uCameraPos;
  uniform float uEnergy;
  uniform float uSkyGain;
  varying vec3 vDir;
  ${WIND_GLSL}

  void main() {
    vec3 ray = normalize(vDir);
    // 参考 panorama.js：把附近树线投到 41m 球面，云层保持无限远
    vec3 p = uCameraPos - vec3(0.0, -0.21, 0.0);
    float along = dot(ray, p);
    float t = sqrt(along * along + 41.0 * 41.0 - dot(p, p)) - along;
    vec3 hit = p + ray * t;
    float high = smoothstep(0.24, 0.7, ray.y);
    vec3 distant = normalize(mix(hit, ray * 41.0, high));
    float u = atan(distant.x, -distant.z) / 6.2831853;
    float v = asin(clamp(distant.y, -1.0, 1.0)) / (-6.2831853 * 640.0 / 2048.0) + 0.8;
    vec4 grove = texture2D(uForestMap, vec2(u + 1114.0 / 2048.0 - 56.4 / 360.0, v));
    float azimuth = atan(uSunDir.x, -uSunDir.z) / 6.2831853;
    vec4 clouds = texture2D(uForestMap, vec2(u + 1114.0 / 2048.0 - azimuth, v));
    vec4 base = mix(grove, clouds, high);

    // 参考 sunlight.js 的 composite（显示域）：先扣掉雾里的太阳散射，再加暖色直射
    float cosSun = max(dot(ray, uSunDir), 0.0);
    float lightX = (0.10 + 0.24 * pow(cosSun, 6.0) + 0.07 * (1.0 - smoothstep(0.11, 0.55, ray.y))) * (0.65 + 0.35 * uEnergy);
    float lightY = 0.34;
    vec3 ambient = base.rgb - vec3(0.616, 0.596, 0.516) * base.a * lightY;
    vec3 display = ambient + (vec3(1.0, 0.883, 0.682) - ambient * 0.73) * lightX;
    display = max(display, vec3(0.0)) * uTint * uSkyGain * vec3(1.0, 1.035, 1.07);

    // 太阳盘与光晕（角距平方，与参考 sky() 一致），显示域叠加后整体交给 wmDisplay
    vec3 ds = ray - uSunDir;
    float r2 = dot(ds, ds);
    float disk = 1.0 - smoothstep(0.000012, 0.000036, r2);
    float halo = 0.000167 / (r2 + 0.00028) + exp(-32.0 * r2) * 0.224 + exp(-5.0 * r2) * 0.116;
    display += vec3(1.0, 0.877, 0.694) * (halo + disk) * 0.42 * uSunTint * (0.55 + 0.45 * uEnergy);

    gl_FragColor = vec4(wmDisplay(display), 1.0);
  }
`;

interface ForestPanorama {
  data: Uint8Array;
  texture: THREE.DataTexture;
}

let cachedPanorama: Promise<ForestPanorama> | null = null;

/** 加载 forest.webp 并逐像素套用参考 `woodland()` 调色（RGBA：RGB 调色，A = 雾比例） */
function loadForestPanorama(): Promise<ForestPanorama> {
  if (cachedPanorama) return cachedPanorama;
  cachedPanorama = (async () => {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not load ${FOREST_URL}`));
      img.src = FOREST_URL;
    });
    const canvas = document.createElement('canvas');
    canvas.width = PANO_WIDTH;
    canvas.height = PANO_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not create 2d context for forest panorama');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, PANO_WIDTH, PANO_HEIGHT);

    // ---- 参考 generate.worker.js woodland()：逐行逐像素 ----
    const horizon = 0.8;
    for (let j = 0; j < PANO_HEIGHT; j += 1) {
      const elevation = ((horizon - (j + 0.5) / PANO_HEIGHT) * Math.PI * 2 * PANO_HEIGHT) / PANO_WIDTH;
      const bank = 1 / (1 + elevation * elevation * 44);
      for (let i = 0; i < PANO_WIDTH; i += 1) {
        const a = ((i + 0.5) / PANO_WIDTH) * 2 * Math.PI;
        const p = 4 * (j * PANO_WIDTH + i);
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const ground = Math.min(1, Math.max(0, (-elevation + 0.012) * 18));
        const fac = 0.745 - 0.124 * ground;
        const l = 0.26 * r + 0.65 * g + 0.09 * b;
        const sky = Math.min(1, Math.max(0, (b - 109) / 75));
        const saturation = 0.806 - 0.13 * sky;
        const red = (l + (r - l) * saturation) * fac + 5 + sky * 18;
        const green = (l + (g - l) * saturation) * fac + 6 + sky * 20;
        const blue = (l + (b - l) * saturation) * fac + 7 + sky * 19;
        const tau = 0.084 + 0.263 * bank + 0.055 * Math.cos(5 * a) * bank;
        const amount = tau / (1 + tau);
        data[p] = Math.round(red + (157 - red) * amount);
        data[p + 1] = Math.round(green + (169 - green) * amount);
        data[p + 2] = Math.round(blue + (174 - blue) * amount);
        data[p + 3] = Math.round(255 * amount);
      }
    }
    const pixels = new Uint8Array(data.buffer.slice(0));
    const texture = new THREE.DataTexture(pixels, PANO_WIDTH, PANO_HEIGHT, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    return { data: pixels, texture };
  })();
  cachedPanorama.catch(() => {
    cachedPanorama = null;
  });
  return cachedPanorama;
}

export interface AutumnSkyLayer extends EffectLayer<THREE.Mesh> {
  setPalette(palette: Partial<AutumnSkyPalette>): void;
  setSunDirection(direction: THREE.Vector3): void;
}

const DEFAULT_HORIZON = displayColor(DEFAULT_AUTUMN_SKY_PALETTE.horizon);
const DEFAULT_SUN = displayColor(DEFAULT_AUTUMN_SKY_PALETTE.sun);

export async function createAutumnSky(
  options: Partial<AutumnSkyPalette> & { radius?: number; name?: string } = {},
): Promise<AutumnSkyLayer> {
  const palette: AutumnSkyPalette = { ...DEFAULT_AUTUMN_SKY_PALETTE, ...options };
  const panorama = await loadForestPanorama();
  const uniforms = {
    uForestMap: { value: panorama.texture },
    uSunDir: { value: new THREE.Vector3(0.614, 0.676, -0.408).normalize() },
    uSunTint: { value: new THREE.Color(1, 1, 1) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uCameraPos: { value: new THREE.Vector3(0, 1.3, 13) },
    uEnergy: { value: 1 },
    uSkyGain: { value: 0.96 },
  };
  function updateTint(): void {
    const horizon = displayColor(palette.horizon);
    uniforms.uTint.value.setRGB(
      Math.min(1.4, horizon.r / Math.max(0.001, DEFAULT_HORIZON.r)),
      Math.min(1.4, horizon.g / Math.max(0.001, DEFAULT_HORIZON.g)),
      Math.min(1.4, horizon.b / Math.max(0.001, DEFAULT_HORIZON.b)),
    );
    const sun = displayColor(palette.sun);
    uniforms.uSunTint.value.setRGB(
      Math.min(1.3, sun.r / Math.max(0.001, DEFAULT_SUN.r)),
      Math.min(1.3, sun.g / Math.max(0.001, DEFAULT_SUN.g)),
      Math.min(1.3, sun.b / Math.max(0.001, DEFAULT_SUN.b)),
    );
  }
  updateTint();

  const geometry = new THREE.SphereGeometry(options.radius ?? 90, 64, 36);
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
  object.name = options.name ?? 'autumn-sky';
  object.renderOrder = -20;
  object.frustumCulled = false;

  return {
    object,
    update(frame) {
      if (frame.camera) uniforms.uCameraPos.value.copy(frame.camera.position);
      uniforms.uEnergy.value = frame.energy ?? 1;
      void TAU;
    },
    setSunDirection(direction) {
      uniforms.uSunDir.value.copy(direction).normalize();
    },
    setPalette(next) {
      Object.assign(palette, next);
      updateTint();
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
