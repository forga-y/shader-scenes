import * as THREE from 'three';
import type { TigerPalette } from './palette';

/**
 * 虎眼：虹膜圆盘 + 竖瞳 + 高光点 + 高斯外晕 + 水平变形耀斑。
 *
 * 这是旧版唯一成立的部件，所以保留并做实：
 *  - 旧版用一颗发光球当虹膜，读成"一个光球"，不像眼睛；
 *    改为平面圆盘 + 放射状虹膜纤维 + 角膜缘压暗 + 竖瞳，才读成猫科眼睛。
 *  - 竖瞳用**正常混合的黑色**而不是加法混合：加法混合无法变暗，瞳孔就只能是"亮斑"。
 *  - 虹膜颜色允许超过 1.0，交给半浮点泛光管线取亮。
 *
 * 眼睛是这件作品的收尾：它在主体成形之后才点亮，
 * 而不是像旧版那样成为画面里唯一亮的东西。
 */
export interface TigerEyes {
  group: THREE.Group;
  /** 点火强度 0..1：0 = 沉睡（只剩极淡的虹膜），1 = 完全点亮 */
  setIgnition: (value: number) => void;
  /** 存在感 0..1：扫描线还没扫到眼睛时为 0，避免眼睛先于主体出现 */
  setPresence: (value: number) => void;
  /** 注视方向（归一化 -1..1）：瞳孔与高光在虹膜内偏移，不改眼睛位置 */
  setGaze: (x: number, y: number) => void;
  /** 眨眼 0..1：0 = 睁开，1 = 完全闭合（上眼睑盖住虹膜） */
  setBlink: (value: number) => void;
  setColor: (hex: string) => void;
  update: (time: number) => void;
  dispose: () => void;
}

export interface TigerEyesOptions {
  /** 双眸锚点（世界单位） */
  anchors: readonly (readonly [number, number, number])[];
  /** 虹膜平面边长（世界单位） */
  size?: number;
  palette: TigerPalette;
}

const IRIS_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const IRIS_FRAGMENT = /* glsl */ `
  uniform vec3 uIris;
  uniform float uIgnition;
  uniform float uPresence;
  uniform float uTime;
  uniform vec2 uGaze;
  uniform float uBlink;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);

    // 虹膜圆盘：外缘被角膜缘压暗
    float disc = smoothstep(0.88, 0.8, r);
    float radial = 0.32 + 0.68 * smoothstep(0.16, 0.8, r);

    // 注视（v2.2）：瞳孔与高光在虹膜内偏移，眼睛本身不位移——
    // 位移会让"眼睛"读成两个滑动的光球，只有瞳孔动才像"眼神"。
    vec2 gp = p - uGaze * vec2(0.17, 0.11);

    // 竖瞳：猫科正确，但旧版宽高比接近 1:4、边缘又硬，读成两根黑色针。
    // v2.3 放宽到约 1:2.7 并柔化边缘——夜景里瞳孔本就该是半散大的竖缝，
    // 不是一条被贴上去的黑线。
    float pupilScale = mix(1.4, 1.0, uIgnition);
    float pupilField = length(vec2(gp.x / (0.26 * pupilScale), gp.y / (0.60 * pupilScale)));
    float pupil = smoothstep(1.12, 0.84, pupilField);

    // 放射状虹膜纤维（极慢转动，让点亮后的眼睛不是一张静止贴图）
    float ang = atan(gp.y, gp.x);
    float fiber = 0.84 + 0.16 * sin(ang * 26.0 + sin(r * 9.0) * 2.0 + uTime * 0.35);

    vec3 col = uIris * radial * fiber * (1.0 - pupil) * (0.16 + 0.9 * uIgnition);

    // 高光点：随注视微动，仍固定在光源一侧
    vec2 g = gp - vec2(-0.27, 0.3);
    col += vec3(1.0) * exp(-dot(g, g) * 24.0) * 0.6 * uIgnition;

    // 瞳孔必须是暗的：正常混合 + 低色值，而不是加法混合
    col = mix(col, vec3(0.012, 0.008, 0.02), pupil);

    // 眨眼（v2.2）：上眼睑从上方压下， iris 被一条水平开缝裁切；
    // 只在 blink > 0 时启用，避免睁眼状态就把圆盘上下切平。
    float halfH = mix(0.62, 0.012, uBlink);
    float lid = 1.0 - smoothstep(halfH - 0.03, halfH + 0.05, abs(p.y));
    lid = mix(1.0, lid, smoothstep(0.001, 0.12, uBlink));
    float lidShade = smoothstep(halfH - 0.12, halfH, p.y) * smoothstep(0.001, 0.15, uBlink);
    col = mix(col, vec3(0.012, 0.009, 0.02), lidShade * 0.7);

    // 存在感必须写进着色器：ShaderMaterial 的 material.opacity 不会自动乘到
    // 片元输出上，旧版只改 opacity，虹膜圆盘在余烬回流阶段仍全亮直到突然消失。
    gl_FragColor = vec4(col, disc * (0.22 + 0.78 * uIgnition) * uPresence * lid);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float glow = exp(-d * d * 5.6);
    gl_FragColor = vec4(uColor * 0.85, glow * uOpacity);
  }
`;

const STREAK_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - 0.5;
    float horiz = exp(-abs(c.x) * 7.0);
    float vert = exp(-c.y * c.y * 150.0);
    gl_FragColor = vec4(uColor * 1.0, horiz * vert * uOpacity);
  }
`;

export function createTigerEyes(options: TigerEyesOptions): TigerEyes {
  const { anchors, palette } = options;
  const size = options.size ?? 0.46;

  const group = new THREE.Group();
  group.name = 'TigerEyes';

  const irisUniforms = {
    uIris: { value: new THREE.Color(palette.eye) },
    uIgnition: { value: 0 },
    uPresence: { value: 1 },
    uTime: { value: 0 },
    uGaze: { value: new THREE.Vector2() },
    uBlink: { value: 0 },
  };
  const haloUniforms = {
    uColor: { value: new THREE.Color(palette.eye) },
    uOpacity: { value: 0 },
  };
  const streakUniforms = {
    uColor: { value: new THREE.Color(palette.eye) },
    uOpacity: { value: 0 },
  };

  const irisMat = new THREE.ShaderMaterial({
    uniforms: irisUniforms,
    vertexShader: IRIS_VERTEX,
    fragmentShader: IRIS_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const haloMat = new THREE.ShaderMaterial({
    uniforms: haloUniforms,
    vertexShader: IRIS_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const streakMat = new THREE.ShaderMaterial({
    uniforms: streakUniforms,
    vertexShader: IRIS_VERTEX,
    fragmentShader: STREAK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const irisGeo = new THREE.PlaneGeometry(size, size);
  const haloGeo = new THREE.PlaneGeometry(size * 2.7, size * 2.7);
  const streakGeo = new THREE.PlaneGeometry(size * 4.6, size * 0.5);

  let ignition = 0;
  let presence = 1;
  let blink = 0;

  anchors.forEach(([x, y, z], index) => {
    const eye = new THREE.Group();
    eye.position.set(x, y, z);
    // 虎眼外眼角上挑：左右镜像
    eye.rotation.z = (index === 0 ? -1 : 1) * 0.13;

    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.05;
    eye.add(halo);

    const streak = new THREE.Mesh(streakGeo, streakMat);
    streak.position.z = -0.04;
    eye.add(streak);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    eye.add(iris);

    group.add(eye);
  });

  return {
    group,
    setIgnition: (value: number) => {
      ignition = Math.min(1, Math.max(0, value));
    },
    setPresence: (value: number) => {
      presence = Math.min(1, Math.max(0, value));
    },
    setGaze: (x: number, y: number) => {
      irisUniforms.uGaze.value.set(
        Math.max(-1, Math.min(1, x)),
        Math.max(-1, Math.min(1, y)),
      );
    },
    setBlink: (value: number) => {
      blink = Math.min(1, Math.max(0, value));
    },
    setColor: (hex: string) => {
      irisUniforms.uIris.value.set(hex);
      haloUniforms.uColor.value.set(hex);
      streakUniforms.uColor.value.set(hex);
    },
    update: (time: number) => {
      irisUniforms.uTime.value = time;
      irisUniforms.uIgnition.value = ignition;
      irisUniforms.uPresence.value = presence;
      irisUniforms.uBlink.value = blink;
      // 眼睑合上时外晕与横向耀斑同步收掉，否则会留两团"闭着眼还在发光"的鬼影
      const lidOpen = 1 - blink;
      haloUniforms.uOpacity.value = 0.22 * ignition * presence * lidOpen;
      streakUniforms.uOpacity.value = 0.14 * ignition * presence * lidOpen;
      // 显形前眼睛整体不可见：避免"眼睛先于主体出现"
      const visible = presence > 0.001;
      group.visible = visible;
      haloMat.opacity = presence;
      streakMat.opacity = presence;
    },
    dispose: () => {
      irisGeo.dispose();
      haloGeo.dispose();
      streakGeo.dispose();
      irisMat.dispose();
      haloMat.dispose();
      streakMat.dispose();
    },
  };
}
