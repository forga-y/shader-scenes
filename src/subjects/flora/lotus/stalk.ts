import * as THREE from 'three';
import { createTaperedTubeGeometry } from '../../../sources/procedural/createTaperedTubeGeometry';
import type { LotusFlowerPalette } from './palette';
import type { LotusLightState } from './petalMaterial';

/**
 * 荷梗（莲花花梗 / 花茎）：把花托托出水面的一小段挺水茎。
 *
 * 为什么必须有它：荷花是挺水植物，花由荷梗托出水面；没有梗、花托直接坐在水面上，
 * 低机位下会读成「浮在水面的碗 / 睡莲」。加一段 0.2 左右的出水荷梗后：
 * - 花与水面有了支撑关系，花脚弯月面收到梗与水的交界处（半径 ~0.07 而不是 0.26）；
 * - 花脚处的涟漪、倒影柱、受光池仍然以 (0, 0) 为心，语义不变。
 *
 * 几何：沿一条轻微 S 形曲线做渐细管（`createTaperedTubeGeometry`），
 * 底端埋入水下 0.34，顶端插进花托内部。着色器复用花瓣的灯光状态（同一套天光/暖芯），
 * 底色由水线处的深墨青过渡到近花托处的青灰绿，带纵向纤维、冷青边缘与湿光。
 */

export interface LotusStalkOptions {
  lights: LotusLightState;
  palette: LotusFlowerPalette;
  /** 花头抬离水面的高度（世界单位）；荷梗顶端会插到花托内部 */
  lift: number;
}

export interface LotusStalk {
  mesh: THREE.Mesh;
  applyPalette(palette: LotusFlowerPalette): void;
  dispose(): void;
}

export function createLotusStalk(options: LotusStalkOptions): LotusStalk {
  const { lights, palette, lift } = options;

  // 局部坐标：水面 y = 0，花头在 y = lift；底端埋进水下
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, -0.4, 0.026),
    new THREE.Vector3(0.026, -0.12, 0.012),
    new THREE.Vector3(-0.02, 0.12, -0.012),
    new THREE.Vector3(0.014, lift * 0.7, 0.01),
    new THREE.Vector3(0.0, lift + 0.16, 0.0),
  ]);
  // 荷梗不是等粗吸管：水线附近略细、越靠花托越粗（顶端 0.082 直接吞掉花托细颈），
  // 这样从侧逆光看花脚是「花托漏斗 → 梗」的连续过渡，而不是一根钉进花底的细钉。
  const geometry = createTaperedTubeGeometry(curve, 36, 0.056, 0.082, 16);

  const uniforms = {
    // 共享灯光状态（与花瓣同一份引用）
    uBeamDir: lights.beamDir,
    uBeamColor: lights.beamColor,
    uBeamEnergy: lights.beamEnergy,
    uBeamSweep: lights.beamSweep,
    uBeamWidth: lights.beamWidth,
    uAmbientColor: lights.ambientColor,
    uCorePos: lights.corePos,
    uCoreColor: lights.coreColor,
    uCoreEnergy: lights.coreEnergy,
    uProgress: lights.progress,
    uMotion: lights.motion,
    // 本株配色
    uInk: { value: new THREE.Color(palette.ink) },
    uPod: { value: new THREE.Color(palette.pod) },
    uRim: { value: new THREE.Color(palette.rim) },
    uCoreTint: { value: new THREE.Color(palette.core) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uProgress;
      uniform float uMotion;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec3 p = position;
        // 极轻的水流摆动：根部不动、越往上越明显，整数倍频保证循环连续
        float sway = smoothstep(0.0, 1.0, uv.x);
        p.x += sin(uProgress * 6.2831853 * 2.0 + uv.x * 2.4) * 0.012 * sway * uMotion;
        p.z += cos(uProgress * 6.2831853 * 2.0 + 0.8 + uv.x * 1.8) * 0.008 * sway * uMotion;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBeamDir;
      uniform vec3 uBeamColor;
      uniform float uBeamEnergy;
      uniform float uBeamSweep;
      uniform float uBeamWidth;
      uniform vec3 uAmbientColor;
      uniform vec3 uCorePos;
      uniform vec3 uCoreColor;
      uniform float uCoreEnergy;
      uniform vec3 uInk;
      uniform vec3 uPod;
      uniform vec3 uRim;
      uniform vec3 uCoreTint;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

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

      void main() {
        // uv.x: 沿梗从水下(0)到花托(1)；uv.y: 周向
        float along = vUv.x;
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // 底色：水线处深墨青绿 → 近花托青灰绿；纵向纤维 + 细点
        vec3 base = mix(mix(uPod, uInk, 0.5), mix(uPod, uInk, 0.22), smoothstep(0.1, 0.85, along));
        float fiber = valueNoise(vec2(vUv.y * 26.0 + along * 1.5, along * 7.0));
        float speck = valueNoise(vec2(vUv.y * 70.0, along * 34.0));
        base *= 0.78 + 0.34 * fiber;
        base *= 0.94 + 0.12 * speck;

        // 天光：wrap diffuse + 光束扫掠
        float sweep = exp(-pow((vWorldPos.x - uBeamSweep) / max(uBeamWidth, 0.05), 2.0));
        float gate = (0.2 + 0.8 * uBeamEnergy) * (0.3 + 0.7 * sweep);
        float ndl = dot(N, uBeamDir);
        float wrap = clamp((ndl + 0.35) / 1.35, 0.0, 1.0);
        float diffuse = wrap * wrap;

        // 薄梗透光
        float back = pow(clamp(dot(-N, uBeamDir), 0.0, 1.0), 1.5);
        // 冷青边缘
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.4);
        // 花心暖光沿梗往下衰减
        float coreDist = length(uCorePos - vWorldPos);
        float coreFall = exp(-coreDist * 3.2);
        // 湿光
        vec3 H = normalize(uBeamDir + V);
        float sheen = pow(max(dot(N, H), 0.0), 22.0);

        vec3 col = base * uAmbientColor * 1.6;
        col += base * uBeamColor * diffuse * gate * 0.95;
        col += uBeamColor * (0.35 + 0.65 * base) * back * (0.25 + 0.75 * along) * uBeamEnergy * 0.55;
        col += uRim * fres * clamp(ndl * 0.6 + 0.4, 0.0, 1.0) * (0.18 + 0.82 * uBeamEnergy) * 0.65;
        col += mix(uCoreColor, uCoreTint, 0.4) * base * coreFall * uCoreEnergy * 0.22;
        col += uBeamColor * sheen * 0.1 * uBeamEnergy * sweep;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'lotus-stalk';
  mesh.frustumCulled = false;

  return {
    mesh,
    applyPalette(next) {
      uniforms.uInk.value.set(next.ink);
      uniforms.uPod.value.set(next.pod);
      uniforms.uRim.value.set(next.rim);
      uniforms.uCoreTint.value.set(next.core);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
