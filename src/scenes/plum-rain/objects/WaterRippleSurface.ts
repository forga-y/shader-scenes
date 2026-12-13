import * as THREE from 'three';
import type { PlumPaletteSpec } from '../config';
import type { RippleImpulse } from './PlumRainSystem';
import { WATER_PLANE_Y } from './PlumVaseAndBranches';

const MAX_RIPPLES = 18;
const AUTO_SLOTS = 12;
const INTERACTIVE_SLOTS = MAX_RIPPLES - AUTO_SLOTS;

interface InteractiveRippleSlot {
  active: boolean;
  x: number;
  z: number;
  age: number;
  strength: number;
}

export interface WaterRippleSurface {
  mesh: THREE.Mesh;
  applyPalette: (palette: PlumPaletteSpec) => void;
  update: (
    elapsed: number,
    delta: number,
    autoImpulses: RippleImpulse[],
    rippleEnergy: number,
  ) => void;
  spawnInteractiveRipple: (x: number, z: number, strength?: number) => void;
  raycastAndSpawnRipple: (
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    domElement: HTMLElement,
    strength?: number,
  ) => boolean;
}

/**
 * 夜间静谧镜面水池与自定义 GLSL 多重涟漪着色器：
 * 1. 槽位 0..11 接收来自落花星雨系统（PlumRainSystem）的确定性触水脉冲，保证时间轴拖拽与 12s 循环严谨一致；
 * 2. 槽位 12..17 供用户鼠标点击或轻拂水面实时生成交互式扩散涟漪（独立 delta 寿命演化，即使时间轴暂停亦可互动）；
 * 3. 在水底嵌入花瓶倒影柔光与花冠夜色映影，并随径向距离柔和融入暗夜虚空（无硬边圆盘感）。
 */
export function createWaterRippleSurface(
  initialPalette: PlumPaletteSpec,
): WaterRippleSurface {
  const rippleVecs = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -1, 0));
  const interactiveSlots: InteractiveRippleSlot[] = Array.from(
    { length: INTERACTIVE_SLOTS },
    () => ({ active: false, x: 0, z: 0, age: 0, strength: 0 }),
  );
  let nextInteractiveIdx = 0;

  const uniforms = {
    uTime: { value: 0 },
    uWaterColor: { value: new THREE.Color(initialPalette.waterBaseColor) },
    uRippleColor: { value: new THREE.Color(initialPalette.rippleColor) },
    uBgGlowColor: { value: new THREE.Color(initialPalette.bgGlowColor) },
    uBlossomColor: { value: new THREE.Color(initialPalette.blossomColorB) },
    uVaseCenter: { value: new THREE.Vector2(0.95, 0.0) },
    uRippleEnergy: { value: 0.95 },
    uRipples: { value: rippleVecs },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uWaterColor;
    uniform vec3 uRippleColor;
    uniform vec3 uBgGlowColor;
    uniform vec3 uBlossomColor;
    uniform vec2 uVaseCenter;
    uniform float uRippleEnergy;
    uniform vec4 uRipples[${MAX_RIPPLES}];

    varying vec3 vWorldPos;

    void main() {
      vec2 xz = vWorldPos.xz;
      float radialDist = length(xz);

      // 边缘柔和消融进深空暗夜背景，避免出现生硬的圆盘边界
      float edgeFade = smoothstep(9.8, 1.8, radialDist);
      if (edgeFade <= 0.002) discard;

      // 基础深靛夜色水面，带极微弱水平细波纹肌理
      float microWave = sin(xz.x * 4.5 + uTime * 0.7) * cos(xz.y * 5.2 - uTime * 0.55);
      vec3 baseCol = mix(uWaterColor * 0.55, uBgGlowColor * 0.72, 0.45 + 0.1 * microWave);

      // 瓶身倒影柔光与左上方梅枝花冠映影（吸收参考画作的水面垂直淡影意境）
      float vaseDist = length((xz - uVaseCenter) * vec2(1.0, 0.55));
      float vaseGlow = exp(-vaseDist * vaseDist * 1.9) * 0.22;
      float vaseContact = smoothstep(0.32, 0.08, length(xz - uVaseCenter));

      vec2 canopyCenter = vec2(-0.65, 0.05);
      float canopyDist = length((xz - canopyCenter) * vec2(0.55, 0.85));
      float canopyReflection = exp(-canopyDist * canopyDist * 0.7) * 0.14;

      vec3 color = baseCol;
      color += uRippleColor * vaseGlow * 0.38;
      color += uBlossomColor * canopyReflection * 0.42;
      color = mix(color, uWaterColor * 0.25, vaseContact * 0.75);

      // 多重同心水漪叠加：主扩散环 + 次级谐波细环
      float rippleSum = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 rp = uRipples[i];
        float age = rp.z;
        float strength = rp.w;
        if (age > 0.001 && age < 0.999 && strength > 0.005) {
          float d = length(xz - rp.xy);
          float radius = 0.05 + age * 1.48;
          float envelope = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.07, age);

          // 主水环
          float ringDist = abs(d - radius);
          float mainRing = exp(-(ringDist * ringDist) / (0.0008 + age * 0.0024));

          // 次级滞后细波
          float innerRadius = radius * 0.62;
          float innerDist = abs(d - innerRadius);
          float subRing = exp(-(innerDist * innerDist) / (0.0005 + age * 0.0015)) * 0.48;

          rippleSum += (mainRing + subRing) * envelope * strength;
        }
      }

      vec3 rippleLight = uRippleColor * (rippleSum * 0.92 * uRippleEnergy);
      color += rippleLight;

      // 保持夜色沉稳通透度：主水底较低透明度，涟漪光环处拉升亮度与不透明度
      float alpha = clamp((0.46 + vaseGlow + rippleSum * 0.65) * edgeFade, 0.0, 0.96);
      gl_FragColor = vec4(color, alpha);
    }
  `;

  const geo = new THREE.CircleGeometry(10.5, 72);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'NocturnalWaterSurface';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, WATER_PLANE_Y, 0);

  // 预分配 Raycaster 与水平面求交对象，确保交互零 GC 开销
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_PLANE_Y);
  const hitPoint = new THREE.Vector3();

  const spawnInteractiveRipple = (x: number, z: number, strength = 1.15) => {
    const slot = interactiveSlots[nextInteractiveIdx];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.age = 0.015;
    slot.strength = strength;
    nextInteractiveIdx = (nextInteractiveIdx + 1) % INTERACTIVE_SLOTS;
  };

  const raycastAndSpawnRipple = (
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    domElement: HTMLElement,
    strength = 1.15,
  ): boolean => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.ray.intersectPlane(waterPlane, hitPoint);
    if (!hit) return false;

    const radialSq = hitPoint.x * hitPoint.x + hitPoint.z * hitPoint.z;
    if (radialSq > 9.2 * 9.2) return false;

    spawnInteractiveRipple(hitPoint.x, hitPoint.z, strength);
    return true;
  };

  const update = (
    elapsed: number,
    delta: number,
    autoImpulses: RippleImpulse[],
    rippleEnergy: number,
  ) => {
    uniforms.uTime.value = elapsed;
    uniforms.uRippleEnergy.value = rippleEnergy;

    // 1. 填充落花触水触发的自动涟漪槽位 (0..11)
    for (let i = 0; i < AUTO_SLOTS; i++) {
      if (i < autoImpulses.length) {
        const imp = autoImpulses[i];
        rippleVecs[i].set(imp.x, imp.z, imp.age, imp.strength);
      } else {
        rippleVecs[i].set(0, 0, -1, 0);
      }
    }

    // 2. 演化并同步用户交互触发的涟漪槽位 (12..17)
    for (let j = 0; j < INTERACTIVE_SLOTS; j++) {
      const slot = interactiveSlots[j];
      const vec = rippleVecs[AUTO_SLOTS + j];
      if (!slot.active) {
        vec.set(0, 0, -1, 0);
        continue;
      }
      slot.age += delta * 0.72;
      if (slot.age >= 1.0) {
        slot.active = false;
        vec.set(0, 0, -1, 0);
      } else {
        vec.set(slot.x, slot.z, slot.age, slot.strength * rippleEnergy);
      }
    }
  };

  const applyPalette = (palette: PlumPaletteSpec) => {
    uniforms.uWaterColor.value.setHex(palette.waterBaseColor);
    uniforms.uRippleColor.value.setHex(palette.rippleColor);
    uniforms.uBgGlowColor.value.setHex(palette.bgGlowColor);
    uniforms.uBlossomColor.value.setHex(palette.blossomColorB);
  };

  return {
    mesh,
    applyPalette,
    update,
    spawnInteractiveRipple,
    raycastAndSpawnRipple,
  };
}
