import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { LightingMood } from '../types/effect';

/**
 * 共享三点布光的只读快照。
 *
 * 效果模块拿不到场景里的灯光对象，但次表面散射、透光、边缘光这类着色器
 * 必须知道“光从哪个方向来、是什么颜色”，否则只能写死方向并在相机转动时失效。
 */
export interface StudioLightSnapshot {
  /** 表面 → 主光的方向（世界空间，已归一化） */
  keyDirection: THREE.Vector3;
  /** 表面 → 轮廓光的方向 */
  rimDirection: THREE.Vector3;
  keyColor: THREE.Color;
  rimColor: THREE.Color;
}

export interface StudioRig {
  envMap: THREE.Texture;
  setMood: (mood: LightingMood) => void;
  /** 当前灯光方向与颜色的只读快照；值对象每次调用都会更新 */
  getLights: () => StudioLightSnapshot;
  dispose: () => void;
}

interface MoodPalette {
  sky: number;
  ground: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  underColor: number;
  underIntensity: number;
}

const MOOD_PRESETS: Record<LightingMood, MoodPalette> = {
  'studio-warm': {
    sky: 0x8aa8ff,
    ground: 0x2a0f1f,
    hemiIntensity: 0.55,
    keyColor: 0xfff0e5,
    keyIntensity: 1.55,
    rimColor: 0xc084fc,
    rimIntensity: 1.25,
    underColor: 0xf43f5e,
    underIntensity: 0.45,
  },
  'nocturnal-cool': {
    sky: 0x93c5fd,
    ground: 0x0b132b,
    hemiIntensity: 0.5,
    keyColor: 0xe0f2fe,
    keyIntensity: 1.45,
    rimColor: 0x38bdf8,
    rimIntensity: 1.35,
    underColor: 0x6366f1,
    underIntensity: 0.38,
  },
  'neutral-gallery': {
    sky: 0xe2e8f0,
    ground: 0x18181b,
    hemiIntensity: 0.6,
    keyColor: 0xffffff,
    keyIntensity: 1.5,
    rimColor: 0xcbd5e1,
    rimIntensity: 1.05,
    underColor: 0x94a3b8,
    underIntensity: 0.32,
  },
  'abyssal-minimal': {
    sky: 0x475569,
    ground: 0x05070e,
    hemiIntensity: 0.28,
    keyColor: 0xdbeafe,
    keyIntensity: 0.9,
    rimColor: 0x7dd3fc,
    rimIntensity: 0.85,
    underColor: 0x1e293b,
    underIntensity: 0.2,
  },
  /**
   * 丝绒暗夜：为暗调暖色花卉（牡丹/玫瑰）设计。
   * 主光强度压低，让花瓣中段保留细节；轮廓光与底光使用暖色，
   * 让暗面从背景中分离出来，避免“贴黑纸”的廉价感。
   */
  'velvet-nocturnal': {
    sky: 0x7a8fc4,
    ground: 0x15070f,
    hemiIntensity: 0.28,
    keyColor: 0xfff4eb,
    keyIntensity: 1.45,
    rimColor: 0x9db4ff,
    rimIntensity: 1.55,
    underColor: 0xff9d6e,
    underIntensity: 0.28,
  },
};

/**
 * 三点布光的固定机位。
 *
 * 导出给效果模块使用：次表面散射、透光与边缘光这类着色器需要知道
 * “光从哪个方向来”，而它们拿不到场景里的灯光对象。
 * 这些方向与场景无关，因此必须和灯光放在同一处，避免着色器里出现硬编码方向。
 */
export const STUDIO_LIGHT_POSITIONS = {
  key: new THREE.Vector3(4.5, 7.0, 4.0),
  rim: new THREE.Vector3(-4.2, 3.8, -5.0),
  under: new THREE.Vector3(1.5, -4.0, 2.5),
} as const;

/** 由灯位归一化得到的“表面 → 光源”方向 */
export const STUDIO_LIGHT_DIRECTIONS = {
  key: STUDIO_LIGHT_POSITIONS.key.clone().normalize(),
  rim: STUDIO_LIGHT_POSITIONS.rim.clone().normalize(),
  under: STUDIO_LIGHT_POSITIONS.under.clone().normalize(),
} as const;

/**
 * Generates procedural RoomEnvironment PMREM reflections and installs a configurable
 * three-point studio lighting rig that supports lighting mood isolation per effect.
 */
export function setupStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): StudioRig {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmremGenerator.dispose();

  scene.environment = envTarget.texture;

  const hemiLight = new THREE.HemisphereLight(0x8aa8ff, 0x2a0f1f, 0.55);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff0e5, 1.55);
  keyLight.position.copy(STUDIO_LIGHT_POSITIONS.key);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    const d = 4;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.012;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc084fc, 1.25);
  rimLight.position.copy(STUDIO_LIGHT_POSITIONS.rim);
  scene.add(rimLight);

  const underLight = new THREE.DirectionalLight(0xf43f5e, 0.45);
  underLight.position.copy(STUDIO_LIGHT_POSITIONS.under);
  scene.add(underLight);

  const snapshot: StudioLightSnapshot = {
    keyDirection: STUDIO_LIGHT_DIRECTIONS.key.clone(),
    rimDirection: STUDIO_LIGHT_DIRECTIONS.rim.clone(),
    keyColor: keyLight.color.clone(),
    rimColor: rimLight.color.clone(),
  };

  const setMood = (mood: LightingMood) => {
    const spec = MOOD_PRESETS[mood];
    hemiLight.color.setHex(spec.sky);
    hemiLight.groundColor.setHex(spec.ground);
    hemiLight.intensity = spec.hemiIntensity;
    keyLight.color.setHex(spec.keyColor);
    keyLight.intensity = spec.keyIntensity;
    rimLight.color.setHex(spec.rimColor);
    rimLight.intensity = spec.rimIntensity;
    underLight.color.setHex(spec.underColor);
    underLight.intensity = spec.underIntensity;
    snapshot.keyColor.copy(keyLight.color);
    snapshot.rimColor.copy(rimLight.color);
  };

  return {
    envMap: envTarget.texture,
    setMood,
    getLights: () => snapshot,
    dispose: () => {
      scene.environment = null;
      envTarget.dispose();
      scene.remove(hemiLight, keyLight, rimLight, underLight);
    },
  };
}
