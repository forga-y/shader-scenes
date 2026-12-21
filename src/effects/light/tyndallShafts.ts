import * as THREE from 'three';
import type { EffectLayer } from '../types';

/**
 * 丁达尔薄纱光束层：从左上方云隙斜切而下的冷青天光。
 *
 * 与 `atmosphere/lightShafts`（贴在主体背后的背景面片）不同，这一层是**体积光**：
 * 几片沿光束轴线展开的加法薄纱面片穿过场景，能被花瓣遮挡、在近相机处淡出，
 * 从侧面看会变薄而不是变成一根硬边光柱。
 *
 * 实现要点（对应脚本「丁达尔光束」规格）：
 * - 薄纱宽度用指数羽化 + 噪声撕边，不是几何圆锥；
 * - 沿光束方向的云隙/苇影遮罩条纹缓慢移动（整数倍频，循环无缝），
 *   把一整片亮幕切成几缕明暗相间的光带——这是它不读成「白墙」的关键；
 * - 视角防穿帮：视线与面片法线接近平行时淡出；
 * - 亮度设上限（`uCap`），避免像舞台射灯硬切；
 * - 薄纱默认挂在光束参考点**后方**（`z < 0`），让主体以剪影/受光体
 *   立在光幕之前，而不是被一层灰雾盖住；
 * - 每片薄纱的亮度、横向偏移、宽度由 `setEnergy / setSweep` 驱动。
 *
 * 可复用于任何「云隙天光 / 林间光柱 / 窗光」的暗场景。
 */

export interface TyndallShaftsOptions {
  /** 光束外缘色（偏冷青） */
  color: string;
  /** 光束轴线芯色（月白） */
  coreColor: string;
  /** 光束轴线经过的参考点（世界坐标） */
  origin: [number, number, number];
  /** 表面 → 光源方向（世界空间，已归一化）；光束沿它的反方向斜切而下 */
  towardSource: [number, number, number];
  /** 光束整体宽度（世界单位），默认 2.2 */
  width?: number;
  /** 光束长度（世界单位），默认 16 */
  length?: number;
  /** 薄纱层数，默认 3 */
  ribbons?: number;
  /** 不透明度系数，默认 0.32 */
  opacity?: number;
  /** 亮度上限，默认 0.28 */
  cap?: number;
  /** 薄纱整体相对参考点的 z 偏移（负值 = 挂在主体后方），默认 -1.4 */
  z?: number;
  name?: string;
}

export interface TyndallShaftsPalette {
  color?: string;
  coreColor?: string;
}

export interface TyndallShaftsLayer extends EffectLayer<THREE.Group> {
  /** 天光能量（叙事包络驱动，0 = 熄灭） */
  setEnergy(value: number): void;
  /** 光束横向微摆（世界单位，负值偏左） */
  setSweep(value: number): void;
  setPalette(colors: TyndallShaftsPalette): void;
}

const SHAFT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SHAFT_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uEnergy;
  uniform float uSweep;
  uniform float uProgress;
  uniform float uSeed;
  uniform float uOpacity;
  uniform float uCap;

  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormalW;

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
    return valueNoise(p) * 0.56
         + valueNoise(p * 2.07 + 3.1) * 0.28
         + valueNoise(p * 4.13 - 1.7) * 0.16;
  }

  void main() {
    // a: 横向 -1..1；b: 沿光束方向 0（水面端）..1（光源端）
    float a = (vUv.x - 0.5) * 2.0;
    float b = vUv.y;
    float phase = uProgress * 6.2831853;

    // 薄纱宽度：中心亮、两侧快速指数羽化，边缘被低频噪声撕开
    float edgeNoise = fbm(vec2(a * 1.6 + uSeed * 3.1, b * 2.2 - phase * 0.15));
    float widthProfile = exp(-a * a * 3.4)
                       * smoothstep(1.0, 0.4, abs(a) + (edgeNoise - 0.5) * 0.42);

    // 沿轴：光源端渐隐进云隙、水面端化进低雾
    float along = smoothstep(0.0, 0.2, b) * smoothstep(1.0, 0.8, b);

    // 云隙 / 苇影遮罩：横向明暗条纹缓慢移动，把一整片光切成几缕
    float stripeN = valueNoise(vec2(a * 1.9 + uSweep * 0.85 + sin(phase + uSeed * 2.0) * 0.22, b * 0.55 + uSeed));
    float stripeN2 = valueNoise(vec2(a * 4.6 - uSweep * 0.5 + uSeed * 1.7, b * 1.1 + 3.3));
    float stripe = smoothstep(0.4, 0.78, stripeN * 0.72 + stripeN2 * 0.28);
    float mask = 0.08 + 0.92 * stripe;

    // 沿光束方向的细丝（丁达尔颗粒）
    float streak = fbm(vec2(a * 2.6 + uSeed, b * 4.4 - phase * 0.18));
    float dust = 0.6 + 0.4 * streak;

    // 视角防穿帮：视线与面片法线夹角过小时淡出，不让面片变成一条硬线
    vec3 V = normalize(cameraPosition - vWorld);
    float facing = abs(dot(V, normalize(vNormalW)));
    float viewFade = smoothstep(0.08, 0.42, facing);
    // 近相机淡出
    float nearFade = smoothstep(0.8, 2.8, distance(cameraPosition, vWorld));

    float intensity = widthProfile * along * mask * dust * viewFade * nearFade * uEnergy * uOpacity;
    // 软压缩 + 上限：叠几片也不会烧成白幕
    intensity = uCap * (intensity / (1.0 + intensity / max(uCap, 1e-3)));

    // 芯色只留在轴线附近
    float coreMix = exp(-a * a * 10.0) * 0.55;
    vec3 col = mix(uColor, uCoreColor, coreMix);
    gl_FragColor = vec4(col, intensity);
  }
`;

export function createTyndallShafts(options: TyndallShaftsOptions): TyndallShaftsLayer {
  const group = new THREE.Group();
  group.name = options.name ?? 'tyndall-shafts';

  const origin = new THREE.Vector3(...options.origin);
  const towardSource = new THREE.Vector3(...options.towardSource).normalize();
  const width = options.width ?? 2.2;
  const length = options.length ?? 16;
  const ribbonCount = options.ribbons ?? 3;
  const opacity = options.opacity ?? 0.32;
  const cap = options.cap ?? 0.28;
  const zOffset = options.z ?? -1.4;

  // 让薄纱面片的局部 +Y 指向光源方向（投影到 xy 平面；z 方向由整体偏移表达）
  const tiltZ = Math.atan2(-towardSource.x, towardSource.y);
  group.position.set(origin.x, origin.y, origin.z + zOffset);
  group.rotation.z = tiltZ;

  const disposables: { dispose: () => void }[] = [];
  const ribbonUniforms: {
    uEnergy: THREE.IUniform<number>;
    uSweep: THREE.IUniform<number>;
    uProgress: THREE.IUniform<number>;
  }[] = [];

  for (let i = 0; i < ribbonCount; i += 1) {
    const t = ribbonCount > 1 ? i / (ribbonCount - 1) : 0.5;
    const ribbonWidth = width * (0.66 + 0.3 * Math.sin((i + 0.7) * 1.9));
    const geometry = new THREE.PlaneGeometry(ribbonWidth, length, 1, 1);
    disposables.push(geometry);

    const uniforms = {
      uColor: { value: new THREE.Color(options.color) },
      uCoreColor: { value: new THREE.Color(options.coreColor) },
      uEnergy: { value: 0 },
      uSweep: { value: 0 },
      uProgress: { value: 0 },
      uSeed: { value: 1.7 + i * 2.31 },
      uOpacity: { value: opacity * (0.72 + 0.28 * Math.sin((i + 0.3) * 2.2)) },
      uCap: { value: cap },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SHAFT_VERTEX,
      fragmentShader: SHAFT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    disposables.push(material);
    ribbonUniforms.push({ uEnergy: uniforms.uEnergy, uSweep: uniforms.uSweep, uProgress: uniforms.uProgress });

    const mesh = new THREE.Mesh(geometry, material);
    // 横向错开成几缕薄纱，z 方向轻微前后错位避免共面闪烁
    const lateral = (t - 0.5) * width * 0.8 + Math.sin(i * 2.7) * width * 0.1;
    mesh.position.set(lateral, length * 0.5 - 4.0, (i % 2 === 0 ? 1 : -1) * (0.08 + i * 0.05));
    mesh.rotation.z = (t - 0.5) * 0.04;
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  return {
    object: group,
    update({ progress }) {
      for (const u of ribbonUniforms) u.uProgress.value = progress;
    },
    setEnergy(value) {
      for (const u of ribbonUniforms) u.uEnergy.value = Math.max(0, value);
    },
    setSweep(value) {
      for (const u of ribbonUniforms) u.uSweep.value = value;
    },
    setPalette(colors) {
      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.material instanceof THREE.ShaderMaterial) {
          if (colors.color) {
            (mesh.material.uniforms.uColor.value as THREE.Color).set(colors.color);
          }
          if (colors.coreColor) {
            (mesh.material.uniforms.uCoreColor.value as THREE.Color).set(colors.coreColor);
          }
        }
      });
    },
    setColor(color) {
      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.material instanceof THREE.ShaderMaterial) {
          (mesh.material.uniforms.uColor.value as THREE.Color).set(color as THREE.ColorRepresentation);
        }
      });
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
