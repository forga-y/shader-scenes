import * as THREE from 'three';
import { createSeededRandom } from '../../utils/random';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 真实泪滴火焰层（`createFireFlame`）：双层火舌网格 + 上升火星 + 轻烟丝。
 *
 * 可复用于油灯、烛火、火塘芯；场景传 `position`（火焰根部）与 `height`（火舌高度，0 即完全熄灭）。
 * 所有噪声与火星寿命都是 `progress` 的整数倍频函数（`uPhase = 2πp` 的整数倍三角函数、
 * `fract(p * 整数 + seed)`），因此 p=0 与 p=1 严格相等，seek / 暂停不漂移。
 */

export interface FireFlameOptions {
  position?: [number, number, number] | THREE.Vector3;
  /** 旺盛燃烧时的火舌基准高度（世界米），默认 0.24 */
  baseHeight?: number;
  count?: number;
  seed?: number;
  outerColor?: string;
  coreColor?: string;
  tipColor?: string;
  smokeColor?: string;
}

export interface FireFlameFrame extends EffectLayerFrame {
  /** 火舌高度系数：0 = 完全熄灭（灯灭低谷）；1 = 旺盛燃烧 */
  flame?: number;
  /** 上升火星强度 0..1 */
  emberEnergy?: number;
  /** 烟丝强度 0..1 */
  smokeEnergy?: number;
  /** 火星托举高度倍率（星图升起时可放大火星上升高度） */
  riseScale?: number;
}

export interface FireFlameLayer extends EffectLayer<THREE.Group> {
  update(frame: FireFlameFrame): void;
  setColors(outer: string, core: string, tip: string): void;
}

const TAU = Math.PI * 2;

function createFlameGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const r = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9) * (1 - 0.36 * t) * 0.055 + (i === 0 || i === steps ? 0 : 0.0004);
    pts.push(new THREE.Vector2(Math.max(0, r), t));
  }
  return new THREE.LatheGeometry(pts, 28);
}

const FLAME_VERTEX = /* glsl */ `
  uniform float uPhase;
  uniform float uHeight;
  uniform float uWidth;
  uniform float uFlicker;
  varying float vY;
  varying float vAngle;
  varying vec3 vNormalW;
  varying vec3 vViewW;

  void main() {
    vY = uv.y;
    vAngle = atan(position.z, position.x);
    vec3 p = position;
    p.xz *= uWidth;
    p.y *= uHeight;

    float h = position.y;
    // 火尖舔动：横向摆动随高度增大，频率全部为整数倍 uPhase，闭环严格
    float swayA = sin(uPhase * 23.0 + h * 8.0) * 0.22 + sin(uPhase * 41.0 - h * 15.0) * 0.1;
    float swayB = cos(uPhase * 19.0 + h * 11.0) * 0.16;
    p.x += swayA * h * uHeight * uFlicker;
    p.z += swayB * h * uHeight * uFlicker;

    vec4 world = modelMatrix * vec4(p, 1.0);
    // 车削面端点可能出现退化法线，补一个极小量避免 normalize(0) 产生 NaN
    vNormalW = normalize(mat3(modelMatrix) * normal + vec3(1e-6));
    vViewW = normalize(cameraPosition - world.xyz + vec3(1e-6));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FLAME_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform vec3 uTipColor;
  uniform float uPhase;
  uniform float uOpacity;
  uniform float uCoreMix;
  varying float vY;
  varying float vAngle;
  varying vec3 vNormalW;
  varying vec3 vViewW;

  void main() {
    float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewW))), 0.0, 1.0);
    // 中心最亮、边缘软下去，避免球壳轮廓线；pow 底数全部 clamp 防插值越界生成 NaN
    float softBody = pow(ndv, 1.35);
    float lick = 0.82 + 0.18 * sin(vY * 26.0 - uPhase * 48.0 + vAngle * 3.0) * sin(vY * 13.0 - uPhase * 31.0);
    float vertical = smoothstep(0.0, 0.08, vY) * pow(max(0.0, 1.0 - vY), 1.25);

    vec3 col = mix(uCoreColor, uColor, smoothstep(0.04, 0.58, vY));
    col = mix(col, uTipColor, smoothstep(0.58, 0.96, vY) * 0.7);
    col = mix(col, uCoreColor, uCoreMix * pow(ndv, 3.0));

    float a = vertical * softBody * lick * uOpacity;
    if (a < 0.002) discard;
    gl_FragColor = vec4(col * (1.15 + 0.5 * uCoreMix), a);
  }
`;

const EMBER_VERTEX = /* glsl */ `
  attribute vec4 aRand;
  uniform float uPhase;
  uniform float uProgress;
  uniform float uHeight;
  uniform float uEmberEnergy;
  uniform float uRiseScale;
  uniform float uPixelScale;
  varying float vAlpha;
  varying float vHeat;

  void main() {
    // aRand.z 取整数周期数 9 / 12 / 15，p 回绕时寿命连续
    float life = fract(uProgress * aRand.z + aRand.x);
    float baseY = 0.05 * uHeight;
    float riseH = (0.42 + 0.45 * aRand.y) * uRiseScale;
    float y = baseY + life * riseH;
    float spread = (0.02 + 0.14 * life) * (0.35 + aRand.w);
    float ang = aRand.x * 6.2831853 + life * 4.2 + sin(uPhase * 3.0 + aRand.y * 12.0) * 0.6;

    vec3 local = vec3(cos(ang) * spread, y, sin(ang) * spread * 0.8);
    vec4 world = modelMatrix * vec4(local, 1.0);
    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;

    float fade = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.55, 1.0, life));
    float twinkle = 0.72 + 0.28 * sin(uPhase * 53.0 + aRand.w * 40.0);
    vAlpha = fade * uEmberEnergy * twinkle;
    vHeat = 1.0 - life * 0.75;

    float sizePx = (2.0 + 2.8 * aRand.w) * uPixelScale / max(0.5, -mv.z * 0.22);
    gl_PointSize = clamp(sizePx, 1.2, 12.0);
    if (vAlpha < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const EMBER_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  varying float vAlpha;
  varying float vHeat;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0 || vAlpha < 0.002) discard;
    float glow = pow(max(0.0, 1.0 - d), 2.0);
    vec3 col = mix(uColor, uCoreColor, vHeat * 0.65);
    gl_FragColor = vec4(col, glow * vAlpha);
  }
`;

export function createFireFlame(options: FireFlameOptions = {}): FireFlameLayer {
  const group = new THREE.Group();
  group.name = 'fire-flame';
  if (options.position instanceof THREE.Vector3) group.position.copy(options.position);
  else group.position.set(...(options.position ?? [0, 1, 0]));

  const palette = {
    outer: options.outerColor ?? '#ff8f33',
    core: options.coreColor ?? '#fff0cf',
    tip: options.tipColor ?? '#e8511d',
    smoke: options.smokeColor ?? '#75849a',
  };
  const baseHeight = options.baseHeight ?? 0.24;

  const flameGeometry = createFlameGeometry();

  const outerUniforms = {
    uPhase: { value: 0 },
    uHeight: { value: baseHeight },
    uWidth: { value: 1 },
    uFlicker: { value: 1 },
    uColor: { value: new THREE.Color(palette.outer) },
    uCoreColor: { value: new THREE.Color(palette.core) },
    uTipColor: { value: new THREE.Color(palette.tip) },
    uOpacity: { value: 0 },
    uCoreMix: { value: 0 },
  };
  const outerMaterial = new THREE.ShaderMaterial({
    uniforms: outerUniforms,
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const outerMesh = new THREE.Mesh(flameGeometry, outerMaterial);
  outerMesh.frustumCulled = false;
  outerMesh.renderOrder = 7;
  group.add(outerMesh);

  const innerUniforms = {
    uPhase: outerUniforms.uPhase,
    uHeight: { value: baseHeight * 0.62 },
    uWidth: { value: 0.52 },
    uFlicker: { value: 0.7 },
    uColor: outerUniforms.uCoreColor,
    uCoreColor: { value: new THREE.Color('#fffbe8') },
    uTipColor: { value: new THREE.Color(palette.outer) },
    uOpacity: { value: 0 },
    uCoreMix: { value: 1 },
  };
  const innerMaterial = new THREE.ShaderMaterial({
    uniforms: innerUniforms,
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const innerMesh = new THREE.Mesh(flameGeometry, innerMaterial);
  innerMesh.position.y = 0.003;
  innerMesh.frustumCulled = false;
  innerMesh.renderOrder = 8;
  group.add(innerMesh);

  // 上升火星
  const count = options.count ?? 180;
  const random = createSeededRandom(options.seed ?? 20261224);
  const positions = new Float32Array(count * 3);
  const rands = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    rands[i * 4] = random();
    rands[i * 4 + 1] = random();
    rands[i * 4 + 2] = random() > 0.66 ? 15 : random() > 0.5 ? 12 : 9;
    rands[i * 4 + 3] = random();
  }
  const emberGeometry = new THREE.BufferGeometry();
  emberGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  emberGeometry.setAttribute('aRand', new THREE.BufferAttribute(rands, 4));
  const emberUniforms = {
    uPhase: { value: 0 },
    uProgress: { value: 0 },
    uHeight: { value: baseHeight },
    uEmberEnergy: { value: 0 },
    uRiseScale: { value: 1 },
    uPixelScale: { value: 2 },
    uColor: { value: new THREE.Color(palette.outer) },
    uCoreColor: { value: new THREE.Color(palette.core) },
  };
  const emberMaterial = new THREE.ShaderMaterial({
    uniforms: emberUniforms,
    vertexShader: EMBER_VERTEX,
    fragmentShader: EMBER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const embers = new THREE.Points(emberGeometry, emberMaterial);
  embers.frustumCulled = false;
  embers.renderOrder = 9;
  group.add(embers);

  // 轻烟：三片交叉软面片，从火焰上方升起卷曲
  const smokeMaterials: THREE.ShaderMaterial[] = [];
  const smokeMeshes: THREE.Mesh[] = [];
  const smokeGeometry = new THREE.PlaneGeometry(0.2, 0.9, 1, 16);
  smokeGeometry.translate(0, 0.45, 0);
  for (let i = 0; i < 3; i += 1) {
    const smokeUniforms = {
      uPhase: { value: 0 },
      uSmokeEnergy: { value: 0 },
      uColor: { value: new THREE.Color(palette.smoke) },
      uOffset: { value: i * 2.1 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: smokeUniforms,
      vertexShader: /* glsl */ `
        uniform float uPhase;
        uniform float uOffset;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float h = uv.y;
          p.x += (sin(uPhase * 7.0 - h * 6.0 + uOffset) * 0.07 + sin(uPhase * 13.0 - h * 11.0) * 0.03) * h;
          p.x *= (0.5 + h * 1.8);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uPhase;
        uniform float uSmokeEnergy;
        uniform vec3 uColor;
        uniform float uOffset;
        varying vec2 vUv;
        void main() {
          float n = 0.5 + 0.5 * sin(vUv.x * 11.0 + sin(vUv.y * 9.0 - uPhase * 9.0 + uOffset) * 2.0) * cos(vUv.y * 15.0 - uPhase * 12.0);
          float edge = smoothstep(0.0, 0.42, vUv.x) * (1.0 - smoothstep(0.58, 1.0, vUv.x));
          float vert = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.6);
          float a = edge * vert * n * uSmokeEnergy * 0.12;
          if (a < 0.001) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(smokeGeometry, material);
    mesh.position.y = 0.12;
    mesh.rotation.y = (i / 3) * Math.PI;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    smokeMaterials.push(material);
    smokeMeshes.push(mesh);
    group.add(mesh);
  }

  return {
    object: group,

    update(frame: FireFlameFrame): void {
      const progress = frame.progress;
      const phase = progress * TAU;
      const flame = Math.max(0, frame.flame ?? frame.energy ?? 1);
      // 火舌高度：flame 0 → 0；小火苗 → 低而稳；旺盛火苗 → 长高
      const height = baseHeight * (flame <= 0.0005 ? 0 : (0.28 + 0.72 * flame) * flame);
      outerUniforms.uPhase.value = phase;
      outerUniforms.uHeight.value = height;
      outerUniforms.uWidth.value = 0.75 + 0.25 * Math.min(1.3, flame);
      outerUniforms.uFlicker.value = 0.85 + 0.25 * Math.min(1, flame);
      outerUniforms.uOpacity.value = Math.min(1.2, flame * 1.8) * 0.72;

      innerUniforms.uHeight.value = height * 0.62;
      innerUniforms.uOpacity.value = Math.min(1.3, flame * 2.2) * 0.85;

      emberUniforms.uPhase.value = phase;
      emberUniforms.uProgress.value = progress;
      emberUniforms.uHeight.value = height;
      emberUniforms.uEmberEnergy.value = (frame.emberEnergy ?? 0) * 0.85;
      emberUniforms.uRiseScale.value = frame.riseScale ?? 1;
      emberUniforms.uPixelScale.value = 1.8;

      const smokeE = Math.max(0, frame.smokeEnergy ?? 0);
      for (let i = 0; i < smokeMaterials.length; i += 1) {
        smokeMaterials[i].uniforms.uPhase.value = phase;
        smokeMaterials[i].uniforms.uSmokeEnergy.value = smokeE;
        smokeMeshes[i].position.y = 0.06 + height * 0.55;
      }
    },

    setColors(outer: string, core: string, tip: string): void {
      palette.outer = outer;
      palette.core = core;
      palette.tip = tip;
      outerUniforms.uColor.value.set(outer);
      outerUniforms.uCoreColor.value.set(core);
      outerUniforms.uTipColor.value.set(tip);
      innerUniforms.uTipColor.value.set(outer);
      emberUniforms.uColor.value.set(outer);
      emberUniforms.uCoreColor.value.set(core);
    },

    dispose(): void {
      flameGeometry.dispose();
      outerMaterial.dispose();
      innerMaterial.dispose();
      emberGeometry.dispose();
      emberMaterial.dispose();
      smokeGeometry.dispose();
      smokeMaterials.forEach((m) => m.dispose());
      group.clear();
    },
  };
}
