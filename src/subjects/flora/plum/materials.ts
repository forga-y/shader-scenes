import * as THREE from 'three';
import type { FlowerLightRig } from '../shared/lightRig';
import type { PlumFlowerPalette } from './palette';

/**
 * 梅花主体的材质库（物理主体轨道）。
 *
 * 所有材质共享同一组世界空间光照/湿润/星枝 uniform 引用，以及同一份涟漪数组
 * （镜像倒影的顶点着色器用它在涟漪经过处错位——倒影被涟漪「撕碎」）。
 *
 * 真实物体与镜像倒影使用**同一段着色器代码**，只有 `uMirror` 不同：
 * - 镜像的顶点先按涟漪水平错位；
 * - 镜像的光照方向把 y 取反（镜像空间里主光从下方来），
 *   这样倒影的明暗与本体一致，再由 `uMirrorDim` 整体压暗成水里的影子。
 */

export const PLUM_MAX_RIPPLES = 18;

export interface PlumSharedUniforms {
  uKeyDir: THREE.IUniform<THREE.Vector3>;
  uKeyColor: THREE.IUniform<THREE.Color>;
  uKeyEnergy: THREE.IUniform<number>;
  uRimDir: THREE.IUniform<THREE.Vector3>;
  uRimColor: THREE.IUniform<THREE.Color>;
  uAmbient: THREE.IUniform<THREE.Color>;
  uWet: THREE.IUniform<number>;
  uStarBranch: THREE.IUniform<number>;
  uProgress: THREE.IUniform<number>;
  uRipples: THREE.IUniform<THREE.Vector4[]>;
  uMirrorDistort: THREE.IUniform<number>;
  uMirrorDim: THREE.IUniform<number>;
}

export function createPlumSharedUniforms(
  lighting: FlowerLightRig,
  ripples: THREE.IUniform<THREE.Vector4[]>,
): PlumSharedUniforms {
  return {
    uKeyDir: { value: lighting.keyDirection },
    uKeyColor: { value: lighting.keyColor },
    uKeyEnergy: { value: 1.0 },
    uRimDir: { value: lighting.rimDirection },
    uRimColor: { value: lighting.rimColor },
    uAmbient: { value: new THREE.Color('#1b2a3c') },
    uWet: { value: 0 },
    uStarBranch: { value: 0 },
    uProgress: { value: 0 },
    uRipples: ripples,
    uMirrorDistort: { value: 0 },
    uMirrorDim: { value: 0.58 },
  };
}

export interface PlumColorUniforms {
  uVase: THREE.IUniform<THREE.Color>;
  uVaseRim: THREE.IUniform<THREE.Color>;
  uStone: THREE.IUniform<THREE.Color>;
  uStoneRim: THREE.IUniform<THREE.Color>;
  uBranch: THREE.IUniform<THREE.Color>;
  uBranchRim: THREE.IUniform<THREE.Color>;
  uPetalBody: THREE.IUniform<THREE.Color>;
  uPetalBlush: THREE.IUniform<THREE.Color>;
  uPetalClaw: THREE.IUniform<THREE.Color>;
  uPetalWarm: THREE.IUniform<THREE.Color>;
  uStamen: THREE.IUniform<THREE.Color>;
  uAnther: THREE.IUniform<THREE.Color>;
  uCalyx: THREE.IUniform<THREE.Color>;
  uStar: THREE.IUniform<THREE.Color>;
  uStarCore: THREE.IUniform<THREE.Color>;
  uStarBranch: THREE.IUniform<THREE.Color>;
}

export function createPlumColorUniforms(palette: PlumFlowerPalette): PlumColorUniforms {
  return {
    uVase: { value: new THREE.Color(palette.vase) },
    uVaseRim: { value: new THREE.Color(palette.vaseRim) },
    uStone: { value: new THREE.Color(palette.stone) },
    uStoneRim: { value: new THREE.Color(palette.stoneRim) },
    uBranch: { value: new THREE.Color(palette.branch) },
    uBranchRim: { value: new THREE.Color(palette.branchRim) },
    uPetalBody: { value: new THREE.Color(palette.petalBody) },
    uPetalBlush: { value: new THREE.Color(palette.petalBlush) },
    uPetalClaw: { value: new THREE.Color(palette.petalClaw) },
    uPetalWarm: { value: new THREE.Color(palette.petalWarm) },
    uStamen: { value: new THREE.Color(palette.stamen) },
    uAnther: { value: new THREE.Color(palette.anther) },
    uCalyx: { value: new THREE.Color(palette.calyx) },
    uStar: { value: new THREE.Color(palette.star) },
    uStarCore: { value: new THREE.Color(palette.starCore) },
    uStarBranch: { value: new THREE.Color(palette.starBranch) },
  };
}

export function applyPlumColors(uniforms: PlumColorUniforms, palette: PlumFlowerPalette): void {
  uniforms.uVase.value.set(palette.vase);
  uniforms.uVaseRim.value.set(palette.vaseRim);
  uniforms.uStone.value.set(palette.stone);
  uniforms.uStoneRim.value.set(palette.stoneRim);
  uniforms.uBranch.value.set(palette.branch);
  uniforms.uBranchRim.value.set(palette.branchRim);
  uniforms.uPetalBody.value.set(palette.petalBody);
  uniforms.uPetalBlush.value.set(palette.petalBlush);
  uniforms.uPetalClaw.value.set(palette.petalClaw);
  uniforms.uPetalWarm.value.set(palette.petalWarm);
  uniforms.uStamen.value.set(palette.stamen);
  uniforms.uAnther.value.set(palette.anther);
  uniforms.uCalyx.value.set(palette.calyx);
  uniforms.uStar.value.set(palette.star);
  uniforms.uStarCore.value.set(palette.starCore);
  uniforms.uStarBranch.value.set(palette.starBranch);
}

const GLSL_NOISE = /* glsl */ `
float plumHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float plumNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = plumHash(i);
  float b = plumHash(i + vec2(1.0, 0.0));
  float c = plumHash(i + vec2(0.0, 1.0));
  float d = plumHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float plumFbm(vec2 p) {
  return plumNoise(p) * 0.56 + plumNoise(p * 2.07 + 3.1) * 0.28 + plumNoise(p * 4.13 - 1.7) * 0.16;
}
`;

/** 涟漪扰动：镜像顶点按涟漪波前斜率水平错位（真实物体 uMirror=0 时完全跳过） */
const GLSL_RIPPLE_DISPLACE = /* glsl */ `
uniform vec4 uRipples[${PLUM_MAX_RIPPLES}];
uniform float uMirrorDistort;
vec2 plumRippleDisplace(vec2 p) {
  vec2 disp = vec2(0.0);
  if (uMirrorDistort <= 0.0001) return disp;
  for (int i = 0; i < ${PLUM_MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w > 0.0 && r.z >= 0.0 && r.z < 1.0) {
      vec2 dv = p - r.xy;
      float d = length(dv) + 1e-4;
      float rad = 0.05 + r.z * 1.5;
      float wid = 0.04 + 0.2 * r.z;
      float x = (d - rad) / wid;
      float slope = x * exp(-x * x) * 1.9;
      float fade = pow(1.0 - r.z, 1.25) * smoothstep(0.0, 0.035, r.z);
      disp += (dv / d) * slope * fade * r.w * uMirrorDistort * 0.085;
    }
  }
  return disp;
}
`;

const GLSL_MIRROR_LIGHT = /* glsl */ `
uniform float uMirror;
vec3 plumKeyDir() { return mix(uKeyDir, vec3(uKeyDir.x, -uKeyDir.y, uKeyDir.z), uMirror); }
vec3 plumRimDir() { return mix(uRimDir, vec3(uRimDir.x, -uRimDir.y, uRimDir.z), uMirror); }
`;

function vertexShaderFor(mirror: boolean): string {
  return /* glsl */ `
uniform float uMirror;
${GLSL_RIPPLE_DISPLACE}
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying float vLocalY;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  if (uMirror > 0.5) {
    world.xz += plumRippleDisplace(world.xz);
  }
  vWorldPos = world.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vLocalY = position.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;
}

// ---------------------------------------------------------------------------
// 梅枝
// ---------------------------------------------------------------------------
export function createPlumBranchMaterial(
  shared: PlumSharedUniforms,
  colors: PlumColorUniforms,
  mirror: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uKeyDir: shared.uKeyDir,
      uKeyColor: shared.uKeyColor,
      uKeyEnergy: shared.uKeyEnergy,
      uRimDir: shared.uRimDir,
      uRimColor: shared.uRimColor,
      uAmbient: shared.uAmbient,
      uWet: shared.uWet,
      uStarBranch: shared.uStarBranch,
      uProgress: shared.uProgress,
      uRipples: shared.uRipples,
      uMirrorDistort: shared.uMirrorDistort,
      uMirrorDim: shared.uMirrorDim,
      uBranch: colors.uBranch,
      uBranchRim: colors.uBranchRim,
      uMirror: { value: mirror ? 1 : 0 },
    },
    vertexShader: vertexShaderFor(mirror),
    fragmentShader: /* glsl */ `
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyEnergy;
      uniform vec3 uRimDir;
      uniform vec3 uRimColor;
      uniform vec3 uAmbient;
      uniform float uWet;
      uniform float uStarBranch;
      uniform float uMirrorDim;
      uniform vec3 uBranch;
      uniform vec3 uBranchRim;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      ${GLSL_NOISE}
      ${GLSL_MIRROR_LIGHT}
      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = plumKeyDir();
        vec3 RL = plumRimDir();

        // 纵向树纹 + 低频斑驳 + 节环
        float grain = plumNoise(vec2(vUv.x * 24.0, vUv.y * 7.0)) * 0.58
                    + plumNoise(vec2(vUv.x * 58.0, vUv.y * 17.0)) * 0.42;
        float mott = plumFbm(vec2(vUv.x * 3.2, vUv.y * 2.1 + 1.3));
        vec3 base = uBranch * (0.76 + 0.42 * grain) * (0.82 + 0.36 * mott);
        float knot = smoothstep(0.88, 1.0, sin(vUv.x * 11.0 + sin(vUv.x * 2.3) * 2.4));
        base *= 1.0 - 0.28 * knot;

        float ndl = dot(N, L);
        float wrap = clamp((ndl + 0.34) / 1.34, 0.0, 1.0);
        float hemi = 0.5 + 0.5 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = base * (uAmbient * 1.15 + 0.03) * (0.55 + 0.55 * hemi);
        col += base * uKeyColor * wrap * wrap * uKeyEnergy * 1.15;

        // 冷白描边（水墨双钩）：逆光一侧最亮
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.5);
        float rimFacing = clamp(dot(N, RL) * 0.55 + 0.5, 0.0, 1.0);
        col += uBranchRim * fres * (0.22 + 0.78 * rimFacing) * (0.42 + 0.3 * uKeyEnergy);

        // 湿枝微光
        vec3 H = normalize(L + V);
        float nh = max(dot(N, H), 0.0);
        col += uKeyColor * (pow(nh, 26.0) * 0.24 + pow(nh, 6.0) * 0.04) * uWet * rimFacing;

        // 星枝从下方映上来的暖光
        float down = clamp(dot(N, vec3(0.0, -1.0, 0.25)) * 0.5 + 0.5, 0.0, 1.0);
        col += base * vec3(1.0, 0.86, 0.66) * down * uStarBranch * 0.3;

        col *= mix(1.0, uMirrorDim, uMirror);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
}

// ---------------------------------------------------------------------------
// 梅花（InstancedMesh）
// ---------------------------------------------------------------------------
export function createPlumBlossomMaterial(
  shared: PlumSharedUniforms,
  colors: PlumColorUniforms,
  mirror: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uKeyDir: shared.uKeyDir,
      uKeyColor: shared.uKeyColor,
      uKeyEnergy: shared.uKeyEnergy,
      uRimDir: shared.uRimDir,
      uRimColor: shared.uRimColor,
      uAmbient: shared.uAmbient,
      uWet: shared.uWet,
      uStarBranch: shared.uStarBranch,
      uProgress: shared.uProgress,
      uRipples: shared.uRipples,
      uMirrorDistort: shared.uMirrorDistort,
      uMirrorDim: shared.uMirrorDim,
      uPetalBody: colors.uPetalBody,
      uPetalBlush: colors.uPetalBlush,
      uPetalClaw: colors.uPetalClaw,
      uPetalWarm: colors.uPetalWarm,
      uStamen: colors.uStamen,
      uAnther: colors.uAnther,
      uCalyx: colors.uCalyx,
      uMirror: { value: mirror ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aLocal;
      attribute vec3 aRot;
      attribute float aPart;
      attribute float aOpen;
      attribute float aWarm;
      attribute float aPhase;

      uniform float uMirror;
      uniform float uProgress;
      uniform float uWet;
      ${GLSL_RIPPLE_DISPLACE}

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vPart;
      varying float vWarm;

      void main() {
        vec3 p = aLocal;
        vec3 n = normal;
        if (aRot.z > 0.5) {
          // 花瓣：按含苞度绕自身横轴旋转，再绕花轴均布
          float tilt = mix(1.32, 0.44, clamp(aOpen, 0.0, 1.0)) + aRot.y;
          float ct = cos(tilt);
          float st = sin(tilt);
          vec3 q = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
          q.y += 0.1;
          float c = cos(aRot.x);
          float s = sin(aRot.x);
          p = vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z);
          vec3 m = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
          n = vec3(m.x * c - m.y * s, m.x * s + m.y * c, m.z);
          // 被雨打湿时的极轻微颤动（整数倍频，循环无缝）
          float shiver = sin(uProgress * 6.2831853 * 15.0 + aPhase * 13.0 + aLocal.y * 5.0);
          p += n * shiver * 0.012 * uWet * clamp(aOpen, 0.0, 1.0);
        }

        mat4 im = instanceMatrix;
        vec4 world = modelMatrix * im * vec4(p, 1.0);
        if (uMirror > 0.5) {
          world.xz += plumRippleDisplace(world.xz);
        }
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * mat3(im) * n);
        vUv = uv;
        vPart = aPart;
        vWarm = aWarm;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyEnergy;
      uniform vec3 uRimDir;
      uniform vec3 uRimColor;
      uniform vec3 uAmbient;
      uniform float uWet;
      uniform float uStarBranch;
      uniform float uMirrorDim;
      uniform vec3 uPetalBody;
      uniform vec3 uPetalBlush;
      uniform vec3 uPetalClaw;
      uniform vec3 uPetalWarm;
      uniform vec3 uStamen;
      uniform vec3 uAnther;
      uniform vec3 uCalyx;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vPart;
      varying float vWarm;

      ${GLSL_NOISE}
      ${GLSL_MIRROR_LIGHT}

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = plumKeyDir();
        vec3 col;

        if (vPart < 0.5) {
          // ---- 花瓣：薄瓣、宽圆、逆光透亮 ----
          vec2 uv = vUv;
          float edge = abs(uv.x * 2.0 - 1.0);
          vec3 blushCol = mix(uPetalBlush, uPetalWarm, 0.55 * vWarm);
          vec3 base = mix(uPetalClaw, uPetalBody, smoothstep(0.0, 0.4, uv.y));
          float blushMask = smoothstep(0.42, 1.0, uv.y) * (0.32 + 0.68 * smoothstep(0.18, 0.96, edge));
          base = mix(base, blushCol, blushMask * (0.42 + 0.42 * vWarm));

          // 细纤维 + 色斑（湿了以后更透更绯）
          float fib = plumNoise(vec2(uv.x * 13.0 + vWarm * 2.0, uv.y * 3.0))
                    * 0.6 + plumNoise(vec2(uv.x * 33.0, uv.y * 5.0)) * 0.4;
          base *= 0.93 + 0.14 * fib;
          float mott = plumFbm(uv * 3.0 + vec2(vWarm * 4.0, 1.7));
          base *= 0.95 + 0.1 * mott;
          base *= mix(1.0, 0.9, uWet);
          base = mix(base, blushCol, uWet * 0.12);

          float ao = mix(0.52, 1.0, smoothstep(0.0, 0.36, uv.y));
          float ndl = dot(N, L);
          float wrap = clamp((ndl + 0.5) / 1.5, 0.0, 1.0);
          float hemi = 0.5 + 0.5 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

          // 逆光透射：越靠瓣尖越薄，湿瓣透得更多
          float thin = smoothstep(0.1, 1.0, uv.y);
          float back = pow(clamp(dot(-N, L), 0.0, 1.0), 1.25);
          float trans = back * (0.22 + 0.78 * thin) * uKeyEnergy * (0.72 + 0.5 * uWet);

          col = base * (mix(vec3(0.085), uAmbient, 0.55) * (0.78 + 0.32 * hemi) * ao);
          col += base * 0.05 * (0.4 + 0.6 * hemi);
          col += base * uKeyColor * wrap * wrap * uKeyEnergy * 0.74 * ao;
          col += mix(uKeyColor, blushCol, 0.4) * (0.38 + 0.62 * base) * trans * 0.72;

          // 湿瓣高光：宽而柔，不刺
          vec3 H = normalize(L + V);
          float nh = max(dot(N, H), 0.0);
          float spec = (pow(nh, mix(60.0, 18.0, uWet)) * 0.34 + pow(nh, 6.0) * 0.06) * uKeyEnergy * uWet;
          col += uKeyColor * spec;

          // 冷青菲涅尔边
          float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.0);
          col += uRimColor * fres * (0.16 + 0.3 * uWet);

          // 星枝暖光从水面映上来
          float down = clamp(dot(N, vec3(0.0, -1.0, 0.25)) * 0.5 + 0.5, 0.0, 1.0);
          col += vec3(1.0, 0.86, 0.66) * base * down * uStarBranch * 0.2;
        } else if (vPart < 1.5) {
          // ---- 花萼 / 花托 ----
          float wrap = clamp((dot(N, L) + 0.45) / 1.45, 0.0, 1.0);
          col = uCalyx * (uAmbient * 0.9 + 0.05)
              + uCalyx * uKeyColor * wrap * wrap * uKeyEnergy * 0.85;
          col += uRimColor * pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.0) * 0.16;
        } else if (vPart < 2.5) {
          // ---- 蕊丝 ----
          float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
          col = uStamen * (uAmbient * 1.0 + 0.11)
              + uStamen * uKeyColor * wrap * uKeyEnergy * 0.95
              + uStamen * 0.1;
        } else {
          // ---- 花药：一点暖金 ----
          float wrap = clamp((dot(N, L) + 0.62) / 1.62, 0.0, 1.0);
          col = uAnther * (uAmbient * 1.1 + 0.24)
              + uAnther * uKeyColor * wrap * uKeyEnergy * 1.1
              + uAnther * 0.24;
        }

        col *= mix(1.0, uMirrorDim, uMirror);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
}

// ---------------------------------------------------------------------------
// 梅瓶（素瓷釉面）
// ---------------------------------------------------------------------------
export function createPlumVaseMaterial(
  shared: PlumSharedUniforms,
  colors: PlumColorUniforms,
  mirror: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uKeyDir: shared.uKeyDir,
      uKeyColor: shared.uKeyColor,
      uKeyEnergy: shared.uKeyEnergy,
      uRimDir: shared.uRimDir,
      uRimColor: shared.uRimColor,
      uAmbient: shared.uAmbient,
      uWet: shared.uWet,
      uStarBranch: shared.uStarBranch,
      uProgress: shared.uProgress,
      uRipples: shared.uRipples,
      uMirrorDistort: shared.uMirrorDistort,
      uMirrorDim: shared.uMirrorDim,
      uVase: colors.uVase,
      uVaseRim: colors.uVaseRim,
      uMirror: { value: mirror ? 1 : 0 },
    },
    vertexShader: vertexShaderFor(mirror),
    fragmentShader: /* glsl */ `
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyEnergy;
      uniform vec3 uRimDir;
      uniform vec3 uRimColor;
      uniform vec3 uAmbient;
      uniform float uWet;
      uniform float uStarBranch;
      uniform float uMirrorDim;
      uniform vec3 uVase;
      uniform vec3 uVaseRim;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying float vLocalY;
      ${GLSL_NOISE}
      ${GLSL_MIRROR_LIGHT}
      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = plumKeyDir();

        // 釉色：足部略暗、肩部略亮、极淡釉斑与开片细纹
        vec3 base = uVase * mix(0.78, 1.04, smoothstep(0.0, 0.62, vUv.y));
        float mott = plumFbm(vec2(vUv.x * 5.0, vUv.y * 4.0 + 2.2));
        base *= 0.94 + 0.12 * mott;
        float crackField = plumFbm(vec2(vUv.x * 22.0, vUv.y * 13.0));
        float crack = smoothstep(0.035, 0.0, abs(crackField - 0.5));
        base *= 1.0 - 0.16 * crack;

        // 瓶脚水痕：近底部一圈更深、更润
        float wetBand = smoothstep(0.11, 0.015, vLocalY) * (0.55 + 0.45 * uWet);
        base *= mix(1.0, 0.62, wetBand);

        float ndl = dot(N, L);
        float wrap = clamp((ndl + 0.52) / 1.52, 0.0, 1.0);
        float hemi = 0.5 + 0.5 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = base * (uAmbient * 0.95 + 0.05) * (0.62 + 0.45 * hemi);
        col += base * uKeyColor * wrap * wrap * uKeyEnergy * 0.86;

        // 釉面柔光：宽而弱，避免塑料竖条
        vec3 H = normalize(L + V);
        float nh = max(dot(N, H), 0.0);
        float glaze = pow(nh, 16.0) * 0.15 + pow(nh, 48.0) * 0.06;
        col += uKeyColor * glaze * (0.7 + 0.6 * uWet + 0.5 * wetBand);

        // 冷青菲涅尔（口沿最亮）
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.8);
        float lipBoost = smoothstep(0.82, 0.98, vUv.y);
        col += uVaseRim * fres * (0.28 + 0.5 * lipBoost);

        // 星枝暖光在瓶腹下缘的映照
        float down = clamp(dot(N, vec3(0.0, -1.0, 0.3)) * 0.5 + 0.5, 0.0, 1.0);
        col += uVaseRim * down * uStarBranch * 0.1;

        col *= mix(1.0, uMirrorDim, uMirror);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
}

// ---------------------------------------------------------------------------
// 岸石（青黑湿石）
// ---------------------------------------------------------------------------
export function createPlumStoneMaterial(
  shared: PlumSharedUniforms,
  colors: PlumColorUniforms,
  mirror: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uKeyDir: shared.uKeyDir,
      uKeyColor: shared.uKeyColor,
      uKeyEnergy: shared.uKeyEnergy,
      uRimDir: shared.uRimDir,
      uRimColor: shared.uRimColor,
      uAmbient: shared.uAmbient,
      uWet: shared.uWet,
      uProgress: shared.uProgress,
      uRipples: shared.uRipples,
      uMirrorDistort: shared.uMirrorDistort,
      uMirrorDim: shared.uMirrorDim,
      uStone: colors.uStone,
      uStoneRim: colors.uStoneRim,
      uMirror: { value: mirror ? 1 : 0 },
    },
    vertexShader: vertexShaderFor(mirror),
    fragmentShader: /* glsl */ `
      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform float uKeyEnergy;
      uniform vec3 uRimDir;
      uniform vec3 uRimColor;
      uniform vec3 uAmbient;
      uniform float uWet;
      uniform float uMirrorDim;
      uniform vec3 uStone;
      uniform vec3 uStoneRim;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      ${GLSL_NOISE}
      ${GLSL_MIRROR_LIGHT}
      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = plumKeyDir();
        float n1 = plumFbm(vUv * 6.0);
        float n2 = plumNoise(vUv * 22.0);
        vec3 base = uStone * (0.72 + 0.55 * n1) * (0.86 + 0.28 * n2);
        float wetBand = smoothstep(0.075, 0.0, vWorldPos.y);
        base *= mix(1.0, 0.55, wetBand);
        float wrap = clamp((dot(N, L) + 0.4) / 1.4, 0.0, 1.0);
        float hemi = 0.5 + 0.5 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = base * (uAmbient * 0.9 + 0.03) * (0.5 + 0.55 * hemi);
        col += base * uKeyColor * wrap * wrap * uKeyEnergy * 1.1;
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.4);
        col += uStoneRim * fres * (0.3 + 0.45 * wetBand + 0.2 * uWet);
        vec3 H = normalize(L + V);
        float nh = max(dot(N, H), 0.0);
        col += uKeyColor * pow(nh, 20.0) * (0.1 + 0.3 * wetBand) * (0.6 + 0.6 * uWet);
        col *= mix(1.0, uMirrorDim, uMirror);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });
}

// ---------------------------------------------------------------------------
// 星枝辉光（倒影枝骨架的加法发光层）
// ---------------------------------------------------------------------------
export function createStarBranchGlowMaterial(
  shared: PlumSharedUniforms,
  colors: PlumColorUniforms,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: shared.uProgress,
      uStarBranch: shared.uStarBranch,
      uRipples: shared.uRipples,
      uMirrorDistort: shared.uMirrorDistort,
      uStarBranchColor: colors.uStarBranch,
      uStarCore: colors.uStarCore,
      uMirror: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uMirror;
      ${GLSL_RIPPLE_DISPLACE}
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.xz += plumRippleDisplace(world.xz);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uStarBranch;
      uniform vec3 uStarBranchColor;
      uniform vec3 uStarCore;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        if (uStarBranch <= 0.001) discard;
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.8);
        // 沿枝流动的微光（整数倍频，循环无缝）
        float flow = 0.62 + 0.38 * sin(vUv.x * 5.5 - uProgress * 6.2831853 * 6.0);
        float grain = 0.82 + 0.18 * sin(vUv.x * 31.0 + vUv.y * 6.2831853 * 3.0);
        float glow = (0.3 + 0.7 * fres) * flow * grain * uStarBranch;
        vec3 col = mix(uStarBranchColor, uStarCore, clamp(fres * 0.7, 0.0, 1.0));
        gl_FragColor = vec4(col * glow * 1.35, glow * 0.82);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
}
