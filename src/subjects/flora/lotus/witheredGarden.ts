import * as THREE from 'three';

/**
 * 远景残荷与枯苇剪影（4 层景深，低对比、慢视差）。
 *
 * 脚本要求后方有 3–4 层极淡的残荷、枯苇与水草剪影，提供空间纵深而不抢戏：
 * 每层是一张立在水面上的世界空间面片，片元着色器程序化画出一丛芦苇 / 残荷 /
 * 水草（细弯茎 + 苇穗 / 低垂的破叶 / 细草叶）。真实的前后 z 位置带来视差；
 * 越远的层越淡、越融进地平雾色。
 *
 * 它属于「物体」：描述的是远处长着什么，而不是光怎么被看见。
 * 摆动用 `progress` 的整数倍频，循环首尾连续、seek 不跳。
 */

export interface WitheredLayerSpec {
  /** 世界 z（负数，莲花在 z = 0） */
  z: number;
  /** 面片世界宽度 */
  width: number;
  /** 面片世界高度（剪影最大高度） */
  height: number;
  /** 图层不透明度 */
  alpha: number;
  /** 形态随机种子 */
  seed: number;
}

export const WITHERED_LAYERS: WitheredLayerSpec[] = [
  { z: -5.2, width: 24, height: 2.4, alpha: 0.82, seed: 3.17 },
  { z: -8.4, width: 34, height: 3.1, alpha: 0.7, seed: 7.43 },
  { z: -12.6, width: 48, height: 3.9, alpha: 0.58, seed: 11.91 },
  { z: -18.5, width: 66, height: 4.8, alpha: 0.46, seed: 17.23 },
];

export interface WitheredGardenSubject {
  group: THREE.Group;
  update(progress: number, reducedMotion: boolean): void;
  /** 远景随天光亮起而渐显（0 = 几乎隐入暗雾，1 = 完全可见） */
  setVisibility(value: number): void;
  setColors(ink: string, mist: string): void;
  dispose(): void;
}

const WITHERED_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WITHERED_FRAGMENT = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uMist;
  uniform float uAlpha;
  uniform float uSeed;
  uniform vec2 uSize;
  uniform float uProgress;
  uniform float uMotion;
  uniform float uVisibility;

  varying vec2 vUv;

  float hash11(float n) {
    return fract(sin(n * 127.1 + 311.7) * 43758.5453);
  }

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
    return valueNoise(p) * 0.58 + valueNoise(p * 2.13 + 4.1) * 0.27 + valueNoise(p * 4.27 - 2.3) * 0.15;
  }

  // 一条从水面长出的细弯茎；返回覆盖率（0..1）
  float stalk(vec2 p, float x0, float height, float bend, float phase, float halfWidth) {
    if (p.y < 0.0 || p.y > height) return 0.0;
    float t = p.y / max(height, 1e-3);
    float x = x0 + sin(t * 2.4 + phase) * bend * 0.35 * t + bend * t * t;
    float w = halfWidth * (1.0 - 0.55 * t);
    float d = abs(p.x - x) - w;
    return smoothstep(0.012, -0.006, d);
  }

  // 芦苇穗：茎顶的细长软椭圆，边缘被噪声撕开
  float plume(vec2 p, vec2 center, float angle, float len, float wid, float seed) {
    vec2 q = p - center;
    float c = cos(angle);
    float s = sin(angle);
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    vec2 n = q / vec2(wid, len);
    float d = length(n);
    float rag = valueNoise(q * 26.0 + seed * 9.0) * 0.35;
    return smoothstep(1.0 + rag, 0.55, d);
  }

  // 残荷叶：低垂的破圆叶，带缺刻与撕裂
  float witheredLeaf(vec2 p, vec2 center, float angle, float radius, float seed) {
    vec2 q = p - center;
    float c = cos(angle);
    float s = sin(angle);
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    // 叶面被压扁并向一侧下垂
    vec2 n = q / vec2(radius, radius * 0.58);
    float ang = atan(n.y, n.x);
    float d = length(n);
    float rag = valueNoise(vec2(ang * 2.2, d * 3.0) + seed) * 0.42;
    float shape = smoothstep(1.0, 0.72, d + rag * 0.55);
    // 一道从叶心裂到边缘的破口
    float tear = smoothstep(0.1, 0.26, abs(sin(ang * 0.5 + seed * 2.3)));
    return shape * tear;
  }

  void main() {
    // p: 世界单位，x 居中，y 从水面 0 向上
    vec2 p = vec2((vUv.x - 0.5) * uSize.x, vUv.y * uSize.y);
    float cover = 0.0;
    float sway = sin(uProgress * 6.2831853 * 2.0 + uSeed * 3.1) * 0.035 * uMotion;

    // 每层 14 株：芦苇 / 残荷 / 水草，按种子决定种类与位置
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      float h1 = hash11(fi * 7.13 + uSeed);
      float h2 = hash11(fi * 3.71 + uSeed * 1.7);
      float h3 = hash11(fi * 9.23 + uSeed * 0.6);
      float x0 = (h1 - 0.5) * uSize.x * 0.8;
      float kind = h2;

      if (kind < 0.46) {
        // 芦苇：细高弯茎 + 穗
        float height = uSize.y * mix(0.5, 0.96, h3);
        float bend = (h2 - 0.23) * 1.6 + sway;
        float phase = h1 * 6.28 + uSeed;
        cover = max(cover, stalk(p, x0, height, bend, phase, 0.022 * uSize.y / 3.0));
        float topX = x0 + sin(2.4 + phase) * bend * 0.35 + bend;
        float ang = -0.35 + (h1 - 0.5) * 0.6 + sway * 2.0;
        cover = max(cover, plume(p, vec2(topX + 0.06, height + 0.1), ang, 0.24 * uSize.y / 3.0, 0.055 * uSize.y / 3.0, uSeed + fi));
      } else if (kind < 0.78) {
        // 残荷：折弯的茎 + 低垂破叶
        float height = uSize.y * mix(0.32, 0.62, h3);
        float dir = h1 > 0.5 ? 1.0 : -1.0;
        float bend = dir * mix(0.25, 0.6, h2) + sway * 0.6;
        float phase = h3 * 6.28 + uSeed;
        cover = max(cover, stalk(p, x0, height, bend, phase, 0.026 * uSize.y / 3.0));
        float topX = x0 + sin(2.4 + phase) * bend * 0.35 + bend;
        float leafAngle = dir * (0.5 + h3 * 0.5) + sway;
        cover = max(cover, witheredLeaf(p, vec2(topX + dir * 0.12, height - 0.02), leafAngle, 0.26 * uSize.y / 3.0, uSeed + fi * 1.3));
      } else {
        // 水草：几片矮细草叶
        float blades = 4.0;
        for (int k = 0; k < 4; k++) {
          float fk = float(k);
          float hk = hash11(fi * 13.7 + fk * 5.1 + uSeed);
          float height = uSize.y * mix(0.1, 0.26, hk);
          float bend = (hk - 0.5) * 1.4 + sway * 1.5;
          float phase = fk * 1.9 + h1 * 6.28;
          float bx = x0 + (fk - 1.5) * 0.09;
          cover = max(cover, stalk(p, bx, height, bend, phase, 0.014 * uSize.y / 3.0));
        }
      }
    }

    // 墨色剪影：越远越融进雾色；底部从水雾里长出来，顶端略淡
    vec3 col = mix(uMist, uInk, 0.86);
    float grain = 0.78 + 0.22 * fbm(p * 2.6 + uSeed);
    float baseFade = smoothstep(0.0, 0.08, vUv.y) * 0.9 + 0.1;
    float topFade = smoothstep(1.0, 0.72, vUv.y);
    float a = cover * uAlpha * uVisibility * grain * baseFade * (0.45 + 0.55 * topFade);
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }
`;

export function createWitheredGardenSubject(options: {
  ink: string;
  mist: string;
  layers?: WitheredLayerSpec[];
}): WitheredGardenSubject {
  const group = new THREE.Group();
  group.name = 'withered-garden';
  const layers = options.layers ?? WITHERED_LAYERS;
  const disposables: { dispose: () => void }[] = [];

  interface LayerRef {
    mesh: THREE.Mesh;
    uniforms: {
      uInk: THREE.IUniform<THREE.Color>;
      uMist: THREE.IUniform<THREE.Color>;
      uAlpha: THREE.IUniform<number>;
      uSeed: THREE.IUniform<number>;
      uSize: THREE.IUniform<THREE.Vector2>;
      uProgress: THREE.IUniform<number>;
      uMotion: THREE.IUniform<number>;
      uVisibility: THREE.IUniform<number>;
    };
  }

  const refs: LayerRef[] = layers.map((spec) => {
    const geometry = new THREE.PlaneGeometry(spec.width, spec.height, 1, 1);
    geometry.translate(0, spec.height / 2, 0);
    disposables.push(geometry);

    const uniforms = {
      uInk: { value: new THREE.Color(options.ink) },
      uMist: { value: new THREE.Color(options.mist) },
      uAlpha: { value: spec.alpha },
      uSeed: { value: spec.seed },
      uSize: { value: new THREE.Vector2(spec.width, spec.height) },
      uProgress: { value: 0 },
      uMotion: { value: 1 },
      uVisibility: { value: 1 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: WITHERED_VERTEX,
      fragmentShader: WITHERED_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    disposables.push(material);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `withered-layer-${spec.z}`;
    mesh.position.set(0, 0, spec.z);
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, uniforms };
  });

  return {
    group,
    update(progress, reducedMotion) {
      for (const ref of refs) {
        ref.uniforms.uProgress.value = progress;
        ref.uniforms.uMotion.value = reducedMotion ? 0.35 : 1;
      }
    },
    setVisibility(value) {
      for (const ref of refs) ref.uniforms.uVisibility.value = value;
    },
    setColors(ink, mist) {
      for (const ref of refs) {
        ref.uniforms.uInk.value.set(ink);
        ref.uniforms.uMist.value.set(mist);
      }
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
