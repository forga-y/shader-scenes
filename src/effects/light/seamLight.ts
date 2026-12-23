import * as THREE from 'three';
import type { EffectLayer, EffectLayerFrame } from '../types';

/**
 * 亮缝与壳内光：沿胸背 Y 形缝推进的窄光带（宽 ≤ 1.5% 蛹长）+ 壳内暖光晕。
 *
 * 光带贴在壳面上（壳局部坐标，由场景挂到带倾角的壳根下），按进度从缝交点向壳顶推进，
 * 前沿最亮、身后留一条窄尾；裂开后让位给壳内暖光外泄（`crack` 把它压暗）。
 * 壳内光是始终面向相机的加法柔光斑，只照亮壳内壁与壳口，不外溢成光柱。
 */
export interface SeamLightFrame extends EffectLayerFrame {
  /** 沿缝推进 0..1 */
  progress: number;
  /** 整体亮度倍率 */
  energy?: number;
  /** 裂壳量 0..1（缝光让位） */
  crack?: number;
  /** 壳内暖光 0..1.5 */
  interior?: number;
}

export interface SeamLightPalette {
  seam: string;
  spill: string;
  interior: string;
}

export interface SeamLightLayer extends Omit<EffectLayer<THREE.Group>, 'update' | 'setColor'> {
  update(frame: SeamLightFrame): void;
  setPalette(palette: SeamLightPalette): void;
}

export interface SeamLightOptions {
  palette: SeamLightPalette;
  /** 缝在壳局部坐标的起止高度 */
  baseY: number;
  topY: number;
  /** 壳半径剖面（壳局部 y → 半径），用来把光带贴在壳面上 */
  radiusAt: (y: number) => number;
  /** 壳内光斑位置（壳局部）与尺寸 */
  interiorPosition?: [number, number, number];
  interiorScale?: number;
  name?: string;
}

const SEAM_VERT = /* glsl */ `
  attribute float aArc;
  attribute float aAcross;
  varying float vArc;
  varying float vAcross;
  void main() {
    vArc = aArc;
    vAcross = aAcross;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SEAM_FRAG = /* glsl */ `
  uniform vec3 uSeam;
  uniform vec3 uSpill;
  uniform float uProgress;
  uniform float uEnergy;
  uniform float uCrack;
  varying float vArc;
  varying float vAcross;

  void main() {
    float front = uProgress * 1.1 - 0.05;
    float lit = smoothstep(0.0, 0.05, front - vArc);
    float tip = smoothstep(0.12, 0.0, front - vArc) * lit;
    float across = exp(-vAcross * vAcross * 3.4);
    float glow = (lit * 0.55 + tip * 0.95) * across * (0.6 + 0.4 * tip);
    glow *= 1.0 - 0.82 * uCrack;
    vec3 col = mix(uSeam, uSpill, tip * 0.4);
    gl_FragColor = vec4(col * glow * uEnergy * 2.1, glow * uEnergy * 0.6);
  }
`;

function buildSeamRibbon(baseY: number, topY: number, radiusAt: (y: number) => number): THREE.BufferGeometry {
  const samples = 56;
  const halfWidth = 0.011;
  const positions: number[] = [];
  const arcs: number[] = [];
  const across: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const y = baseY + (topY - baseY) * t;
    const z = radiusAt(y) * 1.02 + 0.004;
    for (const side of [-1, 1]) {
      positions.push(side * halfWidth, y, z);
      arcs.push(t);
      across.push(side);
    }
  }
  for (let i = 0; i < samples - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aArc', new THREE.Float32BufferAttribute(arcs, 1));
  g.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  g.setIndex(indices);
  return g;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSeamLight(options: SeamLightOptions): SeamLightLayer {
  const group = new THREE.Group();
  const geo = buildSeamRibbon(options.baseY, options.topY, options.radiusAt);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SEAM_VERT,
    fragmentShader: SEAM_FRAG,
    uniforms: {
      uSeam: { value: new THREE.Color(options.palette.seam) },
      uSpill: { value: new THREE.Color(options.palette.spill) },
      uProgress: { value: 0 },
      uEnergy: { value: 0 },
      uCrack: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const ribbon = new THREE.Mesh(geo, mat);
  ribbon.renderOrder = 7;
  ribbon.frustumCulled = false;
  group.add(ribbon);

  const glowTex = makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: new THREE.Color(options.palette.interior),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
  });
  const glow = new THREE.Sprite(glowMat);
  const ip = options.interiorPosition ?? [0, 0, 0.02];
  glow.position.set(...ip);
  const scale = options.interiorScale ?? 0.8;
  glow.scale.set(scale, scale, 1);
  glow.renderOrder = 6;
  group.add(glow);

  return {
    object: group,
    update(frame) {
      const energy = frame.energy ?? 0;
      const crack = frame.crack ?? 0;
      const interior = frame.interior ?? 0;
      mat.uniforms.uProgress.value = frame.progress;
      mat.uniforms.uEnergy.value = energy;
      mat.uniforms.uCrack.value = crack;
      glowMat.opacity = Math.max(0, Math.min(1, interior * 0.36));
      glow.scale.setScalar(scale * (0.85 + 0.15 * Math.min(1, interior)));
      group.visible = energy > 0.001 || interior > 0.001;
    },
    setPalette(palette) {
      mat.uniforms.uSeam.value.set(palette.seam);
      mat.uniforms.uSpill.value.set(palette.spill);
      glowMat.color.set(palette.interior);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      glowTex.dispose();
      glowMat.dispose();
    },
  };
}
