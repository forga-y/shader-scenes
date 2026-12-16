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
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);

    // 虹膜圆盘：外缘被角膜缘压暗
    float disc = smoothstep(0.88, 0.8, r);
    float radial = 0.32 + 0.68 * smoothstep(0.16, 0.8, r);

    // 竖瞳：纵向拉长的椭圆；随点火略微收缩（沉睡时放大，点亮后收成细缝）
    float pupilScale = mix(1.5, 1.0, uIgnition);
    float pupil = smoothstep(1.08, 0.9, length(vec2(p.x / (0.17 * pupilScale), p.y / (0.64 * pupilScale))));

    // 放射状虹膜纤维
    float ang = atan(p.y, p.x);
    float fiber = 0.84 + 0.16 * sin(ang * 26.0 + sin(r * 9.0) * 2.0);

    vec3 col = uIris * radial * fiber * (1.0 - pupil) * (0.16 + 0.9 * uIgnition);

    // 高光点：固定在左上，赋予眼球感
    vec2 g = p - vec2(-0.27, 0.3);
    col += vec3(1.0) * exp(-dot(g, g) * 24.0) * 0.6 * uIgnition;

    // 瞳孔必须是暗的：正常混合 + 低色值，而不是加法混合
    col = mix(col, vec3(0.012, 0.008, 0.02), pupil);

    // 存在感必须写进着色器：ShaderMaterial 的 material.opacity 不会自动乘到
    // 片元输出上，旧版只改 opacity，虹膜圆盘在余烬回流阶段仍全亮直到突然消失。
    gl_FragColor = vec4(col, disc * (0.22 + 0.78 * uIgnition) * uPresence);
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
    setColor: (hex: string) => {
      irisUniforms.uIris.value.set(hex);
      haloUniforms.uColor.value.set(hex);
      streakUniforms.uColor.value.set(hex);
    },
    update: (time: number) => {
      irisUniforms.uTime.value = time;
      irisUniforms.uIgnition.value = ignition;
      irisUniforms.uPresence.value = presence;
      haloUniforms.uOpacity.value = 0.22 * ignition * presence;
      streakUniforms.uOpacity.value = 0.14 * ignition * presence;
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
