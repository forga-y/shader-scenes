import * as THREE from 'three';

export interface StudioBackdropOptions {
  /** 主体背后光池的颜色 */
  innerColor: string;
  /** 画面边缘的颜色 */
  outerColor: string;
  /** 光池亮度系数 */
  intensity?: number;
  /** 光池半径（0–1，相对于画面半对角线） */
  radius?: number;
  /** 画面上方（受光墙面）的颜色；缺省与 outerColor 相同 */
  topColor?: string;
  /** 画面下方（地面暗部）的颜色；缺省与 outerColor 相同 */
  floorColor?: string;
  /** 主光在屏幕空间的方向（-1..1，x 向右为正、y 向上为正） */
  keyScreenDir?: [number, number];
  /** 主光在空气中的斜向光晕强度 */
  keyWash?: number;
  /** 抖动幅度：暗部大面积渐变必须抖动，否则会出现色带 */
  dither?: number;
  /** 可选的时间 uniform，用于让抖动随帧变化 */
  time?: { value: number };
}

/**
 * 摄影棚背景：一张始终面向相机、位于主体之后的大圆盘。
 *
 * 纯色黑背景会让深色主体与背景糊在一起，轮廓失去支点。这层渐变相当于摄影里的
 * “背景光”，让主体从背景中被托出来。
 *
 * 氛围感由三层构成，缺一层就会读成“CG 物体贴在黑底上”：
 *
 * 1. **主体背后的光池**（`innerColor` / `intensity` / `radius`）——主体与背景分离；
 * 2. **竖向的墙面—地面渐变**（`topColor` / `floorColor`）——空间有了上下，
 *    画面不再是一张平的幕布；
 * 3. **主光在空气中的斜向光晕**（`keyScreenDir` / `keyWash`）——观众能感到
 *    “光从哪边来”，而不是只看到被照亮的物体。
 *
 * 暗部渐变必须抖动（`dither`），否则 8 位输出会在大面积暗部出现可见色带。
 *
 * 该原语与具体作品无关，任何暗调作品都可以复用。
 */
export function createStudioBackdrop(options: StudioBackdropOptions): THREE.Mesh {
  const {
    innerColor,
    outerColor,
    intensity = 0.5,
    radius = 0.62,
    topColor = outerColor,
    floorColor = outerColor,
    keyScreenDir = [0.55, 0.83],
    keyWash = 0.0,
    dither = 0.012,
    time,
  } = options;

  const geometry = new THREE.PlaneGeometry(2, 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uInner: { value: new THREE.Color(innerColor) },
      uOuter: { value: new THREE.Color(outerColor) },
      uTop: { value: new THREE.Color(topColor) },
      uFloor: { value: new THREE.Color(floorColor) },
      uIntensity: { value: intensity },
      uRadius: { value: radius },
      uKeyDir: { value: new THREE.Vector2(keyScreenDir[0], keyScreenDir[1]).normalize() },
      uKeyWash: { value: keyWash },
      uDither: { value: dither },
      uTime: time ?? { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // 直接输出裁剪空间坐标：背景不参与相机变换，永远铺满视口
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInner;
      uniform vec3 uOuter;
      uniform vec3 uTop;
      uniform vec3 uFloor;
      uniform float uIntensity;
      uniform float uRadius;
      uniform vec2 uKeyDir;
      uniform float uKeyWash;
      uniform float uDither;
      uniform float uTime;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 centered = (vUv - vec2(0.5, 0.52)) * 2.0;
        float d = length(centered);

        // 1. 竖向：上方是受光的墙面，下方沉入地面
        vec3 wall = mix(uFloor, uTop, smoothstep(0.0, 1.0, vUv.y));
        vec3 color = mix(uOuter, wall, 0.9);

        // 2. 主体背后的光池：平方衰减比线性更接近真实的光晕
        float pool = 1.0 - smoothstep(0.0, uRadius * 2.0, d);
        color += uInner * uIntensity * pool * pool;

        // 3. 主光在空气中的斜向光晕：越靠近主光一侧越亮
        float along = dot(centered / max(d, 1e-4), uKeyDir);
        float wash = pow(max(along, 0.0), 3.0) * smoothstep(0.15, 1.5, d);
        color += uInner * uKeyWash * wash;

        // 抖动：消除暗部色带
        float n = hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
        color += n * uDither;

        gl_FragColor = vec4(max(color, 0.0), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'StudioBackdrop';
  mesh.frustumCulled = false;
  // 最早绘制，保证所有主体都画在它之上
  mesh.renderOrder = -1000;
  return mesh;
}
