import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { LightingMood } from '../types/scene';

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
  /**
   * 环境贴图（RoomEnvironment PMREM）的整体强度。
   *
   * RoomEnvironment 是高动态摄影棚环境，辐照度远高于方向光在物理单位下的贡献。
   * 强度为 1 时它是**全向平光**，会把主体的受光面/背光面抹平——对需要方向感的
   * 暗调作品尤其致命。省略时为 1，旧 mood 行为不变。
   */
  envIntensity?: number;
  /**
   * 灯位属于 mood 的一部分，而不是全局常量。
   *
   * 只改颜色和强度、灯位固定，等于所有 mood 共用同一个布光几何：
   * 主光若落在相机轴附近，主体就是平光——再多的调色也救不回来。
   * 省略时回落到 `STUDIO_LIGHT_POSITIONS`，旧 mood 无需改动。
   */
  keyPosition?: [number, number, number];
  rimPosition?: [number, number, number];
  underPosition?: [number, number, number];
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
   *
   * 不是「主光打亮半边脸」的棚拍，而是逆光花卉的经典布光：
   * - 暖色主光在主体右后方，对经典机位与侧逆光机位都是**背光**，
   *   负责勾出亮边、并在薄瓣上透出暖色透射光；
   * - 冷色轮廓光放在左前方，只给暗面与叶片一点冷调补光。
   *   强度必须压得很低：冷光里的绿/蓝分量打在深红花瓣上会迅速去饱和，
   *   把背光侧打成灰粉色——暗面的层次应该交给透射光，而不是补光。
   *
   * 环境贴图压到 0.13：RoomEnvironment 辐照度极高，保持 1 时它是全向平光，
   * 方向光再怎么调也建立不起明暗。方向光强度按物理单位给足。
   */
  'velvet-nocturnal': {
    sky: 0x7a8fc4,
    ground: 0x15070f,
    hemiIntensity: 0.36,
    keyColor: 0xffe0bd,
    keyIntensity: 5.0,
    rimColor: 0xa89bff,
    rimIntensity: 0.18,
    underColor: 0xff9d6e,
    underIntensity: 0.32,
    envIntensity: 0.13,
    // 主光压得较低（仰角约 21°）：逆光才能水平穿过花瓣，
    // 让薄瓣透出暖色，而不是只照亮花瓣的上表面
    keyPosition: [4.6, 2.6, -4.8],
    rimPosition: [-4.8, 3.2, 3.8],
    underPosition: [1.2, -4.0, 2.8],
  },
  /**
   * 墨色天光：为《淤泥与天光》这类低机位水墨夜景设计。
   *
   * - 主光在**左后上方**，是穿过云隙斜切下来的冷青天光：只照亮花托、雄蕊、
   *   露珠这些物理材质的上表面与左缘，方向与场景里的丁达尔光束共用一条轴线；
   * - 冷色轮廓光放低、放弱，只在前方水汽里留一点湿边；
   * - 环境贴图压到 0.1，暗部交给夜色而不是摄影棚平光。
   */
  'ink-dawn': {
    sky: 0x6f8ea6,
    ground: 0x03090c,
    hemiIntensity: 0.22,
    keyColor: 0xcfe8f2,
    keyIntensity: 2.1,
    rimColor: 0x8fc7d4,
    rimIntensity: 0.22,
    underColor: 0xffc27a,
    underIntensity: 0.4,
    envIntensity: 0.1,
    keyPosition: [-4.4, 6.2, -3.4],
    rimPosition: [-2.8, 1.6, 4.4],
    underPosition: [0.2, 0.1, 0.3],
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
    scene.environmentIntensity = spec.envIntensity ?? 1;
    hemiLight.color.setHex(spec.sky);
    hemiLight.groundColor.setHex(spec.ground);
    hemiLight.intensity = spec.hemiIntensity;
    keyLight.color.setHex(spec.keyColor);
    keyLight.intensity = spec.keyIntensity;
    rimLight.color.setHex(spec.rimColor);
    rimLight.intensity = spec.rimIntensity;
    underLight.color.setHex(spec.underColor);
    underLight.intensity = spec.underIntensity;

    // 灯位随 mood 切换；方向快照原地更新，材质 uniform 持有的是同一份引用
    if (spec.keyPosition) {
      keyLight.position.set(...spec.keyPosition);
      snapshot.keyDirection.copy(keyLight.position).normalize();
    } else {
      keyLight.position.copy(STUDIO_LIGHT_POSITIONS.key);
      snapshot.keyDirection.copy(STUDIO_LIGHT_DIRECTIONS.key);
    }
    if (spec.rimPosition) {
      rimLight.position.set(...spec.rimPosition);
      snapshot.rimDirection.copy(rimLight.position).normalize();
    } else {
      rimLight.position.copy(STUDIO_LIGHT_POSITIONS.rim);
      snapshot.rimDirection.copy(STUDIO_LIGHT_DIRECTIONS.rim);
    }
    if (spec.underPosition) {
      underLight.position.set(...spec.underPosition);
    } else {
      underLight.position.copy(STUDIO_LIGHT_POSITIONS.under);
    }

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
