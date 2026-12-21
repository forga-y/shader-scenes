import * as THREE from 'three';
import { createHalo, type HaloHandle } from '../shared/halo';

/**
 * 漂流瓶 Subject（可复用的道具物体）。
 *
 * 漂在湖面的玻璃瓶：车削瓶身 + 软木塞 + 瓶颈麻绳 + 瓶内卷起的信笺（微微透光）。
 * 坐标约定：object 原点在瓶身中心（贴水线放置），场景定位/缩放/朝向；
 * 内部 pivot 负责随水面的轻微起伏与摇晃。
 * 主体是几何与材质身份（subject），波纹/倒影/雾化属于场景效果层。
 */
export interface DriftBottlePalette {
  glass: number | string;
  highlight: number | string;
  paper: number | string;
  cork: number | string;
  rope: number | string;
}

export const DEFAULT_DRIFT_BOTTLE_PALETTE: DriftBottlePalette = {
  glass: '#7fd2e6',
  highlight: '#e6fbff',
  paper: '#ffbe68',
  cork: '#6d4529',
  rope: '#a87a42',
};

export interface DriftBottleSubjectOptions {
  scale?: number;
  seed?: number;
  palette?: Partial<DriftBottlePalette>;
}

export interface DriftBottleSubject {
  /** 外层根节点：原点为瓶身中心 */
  object: THREE.Group;
  length: number;
  radius: number;
  /**
   * @param state.energy 玻璃轮廓的可见度（始终有值：夜色里靠边缘菲涅尔读出瓶形）
   * @param state.glow   瓶内信笺与暖光晕的亮度（缺省 = energy；传 0 则只剩玻璃冷边）
   */
  update(state: { elapsed: number; energy: number; glow?: number }): void;
  applyPalette(palette: Partial<DriftBottlePalette>): void;
  dispose(): void;
}

const GLASS_VERTEX = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mv.xyz);
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const GLASS_FRAGMENT = /* glsl */ `
  uniform vec3 uGlass;
  uniform vec3 uHighlight;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uSeed;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
    // 轮廓只留一道细边：整圈发白的菲涅尔会让远景里的瓶子读成"胶囊 / 药丸"，
    // 瓶肩与瓶颈的转折被白边吃掉。
    float fres = pow(1.0 - ndv, 2.6);
    // 沿瓶身中段的一道冷色高光（玻璃厚度感）
    float streak = smoothstep(0.18, 0.34, vUv.y) * (1.0 - smoothstep(0.46, 0.68, vUv.y));
    float shoulder = 1.0 - smoothstep(0.72, 0.92, vUv.y);
    vec3 col = mix(uGlass * 0.5, uHighlight, fres * 0.42);
    col += uHighlight * streak * 0.14 * shoulder;
    float shimmer = 0.9 + 0.1 * sin(uTime * 1.4 + vUv.y * 12.0 + uSeed * 5.0);
    // 玻璃轮廓在夜色里靠边缘菲涅尔读出来（不能随内部信笺亮度一起熄灭）
    float alpha = clamp(0.04 + fres * 0.46 + streak * 0.05, 0.0, 0.8);
    alpha *= (0.78 + 0.22 * clamp(uEnergy, 0.0, 1.2)) * shimmer;
    col *= (0.62 + fres * 0.85) * (0.7 + 0.3 * clamp(uEnergy, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

const PAPER_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PAPER_FRAGMENT = /* glsl */ `
  uniform vec3 uPaper;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    float rows = smoothstep(0.55, 0.92, sin(vUv.y * 46.0 + sin(vUv.x * 9.0 + uSeed) * 2.4) * 0.5 + 0.5);
    float inside = smoothstep(0.12, 0.28, vUv.x) * (1.0 - smoothstep(0.72, 0.9, vUv.x));
    float lines = rows * inside;
    float glow = 0.62 + 0.38 * sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    float flicker = 0.9 + 0.1 * sin(uTime * 2.0 + uSeed * 6.2831);
    vec3 col = uPaper * (glow + lines * 0.4) * flicker * 0.85;
    float alpha = (0.62 + lines * 0.2) * clamp(uEnergy, 0.0, 1.3);
    gl_FragColor = vec4(col * uEnergy, alpha);
  }
`;

export function createDriftBottleSubject(
  options: DriftBottleSubjectOptions = {},
): DriftBottleSubject {
  const scale = options.scale ?? 1;
  const seed = options.seed ?? 1.1;
  const palette: DriftBottlePalette = { ...DEFAULT_DRIFT_BOTTLE_PALETTE, ...options.palette };
  const bottleLength = 0.42;

  const root = new THREE.Group();
  root.name = 'drift-bottle-subject';
  const pivot = new THREE.Group();
  pivot.name = 'drift-bottle-pivot';
  pivot.scale.setScalar(scale);
  root.add(pivot);

  // 瓶身沿 +Y 建造，再整体绕 Z 旋转 -90° → 横躺，瓶口朝 +X
  const axis = new THREE.Group();
  axis.name = 'drift-bottle-axis';
  axis.rotation.z = -Math.PI / 2;
  axis.position.y = 0;
  pivot.add(axis);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // ---- 玻璃瓶身（车削轮廓） ----
  const profile: Array<[number, number]> = [
    [0.052, 0.0],
    [0.074, 0.0],
    [0.087, 0.024],
    [0.09, 0.06],
    [0.09, 0.21],
    [0.084, 0.248],
    [0.058, 0.286],
    [0.036, 0.312],
    [0.031, 0.355],
    [0.031, 0.392],
    [0.036, 0.397],
    [0.036, 0.41],
  ];
  const latheGeometry = track(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      20,
    ),
  );
  latheGeometry.translate(0, -bottleLength / 2, 0);
  const glassUniforms = {
    uGlass: { value: new THREE.Color(palette.glass) },
    uHighlight: { value: new THREE.Color(palette.highlight) },
    uEnergy: { value: 0.6 },
    uTime: { value: 0 },
    uSeed: { value: seed },
  };
  const glassMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: glassUniforms,
      vertexShader: GLASS_VERTEX,
      fragmentShader: GLASS_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const glassMesh = new THREE.Mesh(latheGeometry, glassMaterial);
  glassMesh.renderOrder = 2;
  axis.add(glassMesh);

  // ---- 瓶内信笺卷 ----
  const paperGeometry = track(new THREE.CylinderGeometry(0.024, 0.024, 0.17, 10, 1, true));
  paperGeometry.translate(0, -0.08, 0);
  const paperUniforms = {
    uPaper: { value: new THREE.Color(palette.paper) },
    uEnergy: { value: 0.6 },
    uTime: { value: 0 },
    uSeed: { value: seed + 0.6 },
  };
  const paperMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: paperUniforms,
      vertexShader: PAPER_VERTEX,
      fragmentShader: PAPER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const paperMesh = new THREE.Mesh(paperGeometry, paperMaterial);
  paperMesh.renderOrder = 1;
  axis.add(paperMesh);

  // ---- 软木塞 / 瓶颈麻绳：实体，不发光 ----
  // MeshBasicMaterial 是平涂色：暗场里必须跟着环境压暗，否则黑底上会留下两块常亮的色块
  // （开场"只有火种"的画面里它们会变成悬浮的亮色）。
  const corkBase = new THREE.Color(palette.cork);
  const ropeBase = new THREE.Color(palette.rope);
  const corkMaterial = track(new THREE.MeshBasicMaterial({ color: corkBase.clone() }));
  const ropeMaterial = track(new THREE.MeshBasicMaterial({ color: ropeBase.clone() }));
  let lit = 1;
  const applyLit = (): void => {
    const k = 0.1 + 0.9 * lit;
    corkMaterial.color.copy(corkBase).multiplyScalar(k);
    ropeMaterial.color.copy(ropeBase).multiplyScalar(k);
  };
  const corkGeometry = track(new THREE.CylinderGeometry(0.028, 0.033, 0.05, 10));
  const cork = new THREE.Mesh(corkGeometry, corkMaterial);
  cork.position.y = 0.192;
  axis.add(cork);

  // ---- 瓶颈麻绳 ----
  const ropeGeometry = track(new THREE.TorusGeometry(0.036, 0.0042, 6, 16));
  const rope = new THREE.Mesh(ropeGeometry, ropeMaterial);
  rope.position.y = 0.152;
  rope.rotation.x = Math.PI / 2;
  axis.add(rope);

  // ---- 瓶内暖光晕 ----
  // 只比信笺大一圈：0.36 的光晕和瓶身差不多长，远景里整只瓶会读成一枚发光的胶囊。
  const halo: HaloHandle = createHalo({
    color: palette.paper,
    size: 0.22 * scale,
    energy: 0.1,
    falloff: 3.2,
    name: 'drift-bottle-halo',
  });
  pivot.add(halo.mesh);

  return {
    object: root,
    length: bottleLength * scale,
    radius: 0.09 * scale,
    update({ elapsed, energy, glow }) {
      const glassEnergy = Math.min(Math.max(energy, 0), 1.2);
      const paperGlow = Math.min(Math.max(glow ?? energy, 0), 1.3);
      glassUniforms.uTime.value = elapsed;
      glassUniforms.uEnergy.value = 0.6 + 0.4 * glassEnergy;
      paperUniforms.uTime.value = elapsed;
      paperUniforms.uEnergy.value = paperGlow;
      lit = Math.min(Math.max(glassEnergy, paperGlow, 0), 1);
      applyLit();
      const phase = seed * 7.0;
      pivot.position.y = Math.sin(elapsed * 0.8 + phase) * 0.012;
      pivot.rotation.x = Math.sin(elapsed * 0.56 + phase * 1.4) * 0.085;
      pivot.rotation.z = Math.sin(elapsed * 0.44 + phase) * 0.065;
      halo.uniforms.uEnergy.value = paperGlow * (0.2 + 0.05 * Math.sin(elapsed * 1.9 + phase));
    },
    applyPalette(next) {
      Object.assign(palette, next);
      glassUniforms.uGlass.value.set(palette.glass);
      glassUniforms.uHighlight.value.set(palette.highlight);
      paperUniforms.uPaper.value.set(palette.paper);
      corkBase.set(palette.cork);
      ropeBase.set(palette.rope);
      applyLit();
      halo.uniforms.uColor.value.set(palette.paper);
    },
    dispose() {
      for (const item of disposables) item.dispose();
      halo.dispose();
    },
  };
}
