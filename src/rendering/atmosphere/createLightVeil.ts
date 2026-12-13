import * as THREE from 'three';

export interface LightVeilOptions {
  /** 空气散射的颜色（通常取主光或环境色） */
  color: string;
  /** 整体强度；这是加法混合，值要很小（0.02–0.12） */
  intensity?: number;
  /** 主光在屏幕空间的方向（-1..1，x 向右为正、y 向上为正） */
  keyScreenDir?: [number, number];
  /** 朝主光方向的光锥强度 */
  cone?: number;
  /** 地平线附近薄雾带的强度 */
  hazeBand?: number;
  /** 薄雾带的高度（-1 = 画面底部，1 = 顶部） */
  hazeHeight?: number;
}

/**
 * 前景光幕：一张画在主体**之后**（渲染顺序最后）的全屏加法混合层。
 *
 * 为什么需要它：只照亮物体而不照亮空气的画面，物体像是贴在黑底上的贴纸。
 * 真实摄影里，光在含尘的空气中会散射，靠近光源一侧的空气更亮，远处有一层薄雾。
 * 这层光幕就是把那部分“空气里的光”补回来。
 *
 * 三层构成：
 * 1. **主光方向的光锥**（`cone`）——越靠近主光一侧空气越亮；
 * 2. **地平线薄雾带**（`hazeBand` / `hazeHeight`）——给画面一个“地面”的暗示；
 * 3. **缓慢流动的低频噪声**——空气是活的，不是静态滤镜。
 *
 * 强度必须很小：光幕是**加法**混合，过强会把主体对比度整体洗掉，
 * 画面从“暗调”变成“发灰”。
 *
 * 该原语与具体作品无关，任何暗调作品都可以复用。
 */
export function createLightVeil(options: LightVeilOptions): THREE.Mesh {
  const {
    color,
    intensity = 0.06,
    keyScreenDir = [0.55, 0.83],
    cone = 1.0,
    hazeBand = 0.35,
    hazeHeight = -0.35,
  } = options;

  const geometry = new THREE.PlaneGeometry(2, 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uKeyDir: { value: new THREE.Vector2(keyScreenDir[0], keyScreenDir[1]).normalize() },
      uCone: { value: cone },
      uHazeBand: { value: hazeBand },
      uHazeHeight: { value: hazeHeight },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform vec2 uKeyDir;
      uniform float uCone;
      uniform float uHazeBand;
      uniform float uHazeHeight;
      uniform float uTime;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
          mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 3; i++) {
          sum += amp * valueNoise(p);
          p = p * 2.03 + vec2(17.3, 9.1);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);

        // 缓慢流动的低频噪声：空气是活的
        float air = fbm(p * 1.4 + vec2(uTime * 0.021, -uTime * 0.013));

        // 1. 朝主光方向的光锥
        float along = dot(p / max(d, 1e-4), uKeyDir);
        float lobe = pow(max(along, 0.0), 2.0) * smoothstep(0.05, 1.35, d);

        // 2. 地平线薄雾带
        float band = exp(-pow((p.y - uHazeHeight) * 2.4, 2.0));

        float veil = uCone * lobe * (0.55 + 0.45 * air) + uHazeBand * band * (0.6 + 0.4 * air);
        gl_FragColor = vec4(uColor * uIntensity * veil, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'LightVeil';
  mesh.frustumCulled = false;
  // 最后绘制：光幕在主体之前，是空气而不是背景
  mesh.renderOrder = 1000;
  return mesh;
}
