import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { LightingMood } from '../types/effect';

export interface StudioRig {
  envMap: THREE.Texture;
  setMood: (mood: LightingMood) => void;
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
};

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
  keyLight.position.set(4.5, 7.0, 4.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    const d = 5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc084fc, 1.25);
  rimLight.position.set(-4.2, 3.8, -5.0);
  scene.add(rimLight);

  const underLight = new THREE.DirectionalLight(0xf43f5e, 0.45);
  underLight.position.set(1.5, -4.0, 2.5);
  scene.add(underLight);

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
  };

  return {
    envMap: envTarget.texture,
    setMood,
    dispose: () => {
      scene.environment = null;
      envTarget.dispose();
      scene.remove(hemiLight, keyLight, rimLight, underLight);
    },
  };
}
