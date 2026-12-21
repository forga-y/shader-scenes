import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export interface GradeConfig {
  /** 暗角强度（0–1） */
  vignette?: number;
  /** 胶片颗粒强度（0–0.08） */
  grain?: number;
  /** 对比度 S 曲线强度（0–1） */
  contrast?: number;
  /** 抬黑：让暗部带一点胶片灰，画面不再是数码式的纯黑 */
  lift?: number;
  /** 饱和度系数 */
  saturation?: number;
  /** 暗部色调（0.5 为中性） */
  shadowTint?: string;
  /** 亮部色调（0.5 为中性） */
  highlightTint?: string;
  /** 径向色差：画面外围的 R/B 通道径向错位量（0 关闭，建议 0.0006–0.0018） */
  chromatic?: number;
  /** 梯度抖动强度（8bit 量化台阶的随机抖动，0 关闭，1 为标准三角抖动） */
  dither?: number;
}

const DEFAULTS: Required<GradeConfig> = {
  vignette: 0.28,
  grain: 0.028,
  contrast: 0.18,
  lift: 0.035,
  saturation: 1.04,
  shadowTint: '#6f7da8',
  highlightTint: '#fff0d8',
  chromatic: 0,
  dither: 0,
};

/**
 * 最终调色：暗角 + 分离色调 + 抬黑 + 对比曲线 + 胶片颗粒。
 *
 * 这一步在**显示空间**（OutputPass 之后）执行，所以调的是“成片的观感”而不是光照。
 * 它不改变场景里任何物体的颜色，只决定观众最终看到的画面气质。
 *
 * 为什么这四样东西对氛围感这么重要：
 *
 * - **暗角**把视线收向主体，同时让画面边缘不再是一条硬边；
 * - **分离色调**（暗部偏冷、亮部偏暖）给出色彩张力，
 *   单色调画面读起来像“渲染器直出”，冷暖分色才像“被拍下来的”；
 * - **抬黑**让暗部带一点胶片灰；纯黑背景 + 纯亮主体是数码对比，不是氛围；
 * - **颗粒**打散大面积平滑渐变，同时给暗部加一点质感。
 *
 * 该原语与具体作品无关，任何作品都可以复用。
 */
export function createGradePass(config: GradeConfig = {}): ShaderPass {
  const merged = { ...DEFAULTS, ...config };

  const pass = new ShaderPass({
    name: 'GradePass',
    uniforms: {
      tDiffuse: { value: null },
      uVignette: { value: merged.vignette },
      uGrain: { value: merged.grain },
      uContrast: { value: merged.contrast },
      uLift: { value: merged.lift },
      uSaturation: { value: merged.saturation },
      uShadowTint: { value: new THREE.Color(merged.shadowTint) },
      uHighlightTint: { value: new THREE.Color(merged.highlightTint) },
      uChromatic: { value: merged.chromatic },
      uDither: { value: merged.dither },
      uAspect: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uContrast;
      uniform float uLift;
      uniform float uSaturation;
      uniform vec3 uShadowTint;
      uniform vec3 uHighlightTint;
      uniform float uChromatic;
      uniform float uDither;
      uniform float uAspect;
      uniform float uTime;
      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        // 径向色差：只在画面外围按 r^2 放大 R/B 的径向偏移，中心保持干净。
        // 这一步在显示空间做，量级是亚像素级（0.0006–0.0018），读成镜头边缘的轻微色散。
        vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
        float edgeR2 = dot(centered, centered);
        vec2 radial = (vUv - 0.5) * edgeR2 * uChromatic * 2.0;
        vec3 c;
        if (uChromatic > 1e-6) {
          c.r = texture2D(tDiffuse, vUv + radial).r;
          c.g = texture2D(tDiffuse, vUv).g;
          c.b = texture2D(tDiffuse, vUv - radial).b;
        } else {
          c = texture2D(tDiffuse, vUv).rgb;
        }
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));

        // 分离色调：暗部偏冷、亮部偏暖
        c += (uShadowTint - 0.5) * 0.16 * (1.0 - smoothstep(0.0, 0.45, luma));
        c += (uHighlightTint - 0.5) * 0.12 * smoothstep(0.35, 1.0, luma);

        // 抬黑：胶片感
        c = c * (1.0 - uLift) + uLift * vec3(0.028, 0.024, 0.04);

        // 饱和度
        c = mix(vec3(luma), c, uSaturation);

        // 对比度 S 曲线
        c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);

        // 暗角：把视线收向主体
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
        float v = smoothstep(0.45, 1.2, length(p));
        c *= 1.0 - uVignette * v;

        // 胶片颗粒：中间调最明显，纯黑纯白处收敛
        float g = hash12(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5;
        c += g * uGrain * (0.3 + 0.7 * smoothstep(0.02, 0.4, luma));

        // 三角抖动：把 8bit 量化台阶打散成随机噪声，暗部渐变更干净（防色带）
        float d1 = hash12(gl_FragCoord.xy + 17.0);
        float d2 = hash12(gl_FragCoord.xy * 1.37 + 53.0);
        c += ((d1 + d2) - 1.0) * (uDither / 255.0);

        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }
    `,
  });

  return pass;
}

/** 把配置写进已创建的调色通道 */
export function applyGradeConfig(pass: ShaderPass, config: GradeConfig): void {
  const u = pass.uniforms;
  if (config.vignette !== undefined) u.uVignette.value = config.vignette;
  if (config.grain !== undefined) u.uGrain.value = config.grain;
  if (config.contrast !== undefined) u.uContrast.value = config.contrast;
  if (config.lift !== undefined) u.uLift.value = config.lift;
  if (config.saturation !== undefined) u.uSaturation.value = config.saturation;
  if (config.shadowTint !== undefined) (u.uShadowTint.value as THREE.Color).set(config.shadowTint);
  if (config.highlightTint !== undefined) {
    (u.uHighlightTint.value as THREE.Color).set(config.highlightTint);
  }
  if (config.chromatic !== undefined) u.uChromatic.value = config.chromatic;
  if (config.dither !== undefined) u.uDither.value = config.dither;
}
