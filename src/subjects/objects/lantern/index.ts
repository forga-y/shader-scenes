import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createHalo, type HaloHandle } from '../shared/halo';

/**
 * 灯笼 Subject（可复用的道具物体，不属于任何场景）。
 *
 * 采用程序化建模而不是下载外部模型：仓库是纯程序化/无二进制资产的渲染管线，
 * 而中式宫灯结构非常常见且规则（六角纸罩 + 顶盖屋檐 + 竖框 + 流苏），
 * 程序化生成可以做到确定性、零许可风险、与夜间自发光风格一致；
 * 若将来要换 glTF 写实灯笼，只需替换本 subject 内部实现，场景接口不变。
 *
 * 坐标约定：object 原点在挂点（枝干上的悬挂点），灯笼主体沿 -Y 垂下，
 * 场景直接旋转 object 即可产生摆荡；subject 不依赖 scene/effects。
 */
export interface LanternPalette {
  paper: number | string;
  core: number | string;
  frame: number | string;
  accent: number | string;
  tassel: number | string;
}

export const DEFAULT_LANTERN_PALETTE: LanternPalette = {
  paper: '#ff8f2a',
  core: '#ffe3a0',
  frame: '#2f1b0f',
  accent: '#b97a34',
  tassel: '#b02a25',
};

export interface LanternSubjectOptions {
  /** 整体缩放，默认 0.95（主体高度约 0.75 世界单位） */
  scale?: number;
  palette?: Partial<LanternPalette>;
  seed?: number;
}

export interface LanternSubject {
  /** 外层根节点：原点为挂点，场景可自由定位/旋转做摆荡 */
  object: THREE.Group;
  /** 灯芯中心（object 局部坐标，供场景挂外部光晕/光源） */
  glowAnchor: THREE.Vector3;
  height: number;
  radius: number;
  update(state: { elapsed: number; energy: number }): void;
  applyPalette(palette: Partial<LanternPalette>): void;
  dispose(): void;
}

const PAPER_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PAPER_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    // 六角纸罩：每个面中间亮、边缘被竖框压暗
    float panel = fract(vUv.x * 6.0);
    float edge = min(panel, 1.0 - panel);
    float rib = 1.0 - smoothstep(0.0, 0.10, edge);
    float center = 1.0 - abs(panel - 0.5) * 2.0;
    float heightGlow = 0.62 + 0.38 * sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    float core = smoothstep(0.02, 0.8, center) * heightGlow;

    float grain = 0.92 + 0.08 * sin(vUv.y * 46.0 + panel * 11.0 + uTime * 2.1 + uSeed * 5.0);
    float flicker = 0.93 + 0.07 * sin(uTime * 2.7 + uSeed * 6.2831);
    vec3 col = mix(uColor * 0.74, uCoreColor, core * 0.64);
    col *= grain * (1.0 - rib * 0.58) * flicker;
    col += uCoreColor * core * 0.32 * uEnergy;
    float alpha = (0.72 - rib * 0.34) * clamp(uEnergy, 0.0, 1.5);
    gl_FragColor = vec4(col * uEnergy, alpha);
  }
`;

export function createLanternSubject(options: LanternSubjectOptions = {}): LanternSubject {
  const scale = options.scale ?? 0.95;
  const seed = options.seed ?? 1.7;
  const palette: LanternPalette = { ...DEFAULT_LANTERN_PALETTE, ...options.palette };

  const root = new THREE.Group();
  root.name = 'lantern-subject';
  const body = new THREE.Group();
  body.name = 'lantern-body';
  body.scale.setScalar(scale);
  root.add(body);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // ---- 材质 ----
  const paperUniforms = {
    uColor: { value: new THREE.Color(palette.paper) },
    uCoreColor: { value: new THREE.Color(palette.core) },
    uEnergy: { value: 1 },
    uTime: { value: 0 },
    uSeed: { value: seed },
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
  const frameMaterial = track(new THREE.MeshBasicMaterial({ color: palette.frame }));
  const accentMaterial = track(new THREE.MeshBasicMaterial({ color: palette.accent }));
  const tasselMaterial = track(new THREE.MeshBasicMaterial({ color: palette.tassel }));

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    y: number,
    opts: { x?: number; z?: number; rotY?: number; rotX?: number; rotZ?: number } = {},
  ): THREE.Mesh => {
    track(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(opts.x ?? 0, y, opts.z ?? 0);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    if (opts.rotX) mesh.rotation.x = opts.rotX;
    if (opts.rotZ) mesh.rotation.z = opts.rotZ;
    body.add(mesh);
    return mesh;
  };

  // ---- 挂绳 ----
  addMesh(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5), accentMaterial, -0.055);

  // ---- 顶饰 / 屋檐 / 顶盖 ----
  addMesh(new THREE.SphereGeometry(0.022, 10, 8), accentMaterial, -0.112);
  addMesh(new THREE.ConeGeometry(0.23, 0.1, 6), frameMaterial, -0.16, { rotY: Math.PI / 6 });
  addMesh(new THREE.CylinderGeometry(0.185, 0.205, 0.035, 6), accentMaterial, -0.225, {
    rotY: Math.PI / 6,
  });

  // ---- 六角鼓腹纸罩 ----
  const bodyHeight = 0.36;
  const bodyGeometry = new THREE.CylinderGeometry(0.17, 0.155, bodyHeight, 6, 8, true);
  const posAttr = bodyGeometry.attributes.position;
  for (let i = 0; i < posAttr.count; i += 1) {
    const y = posAttr.getY(i) / (bodyHeight / 2);
    const bulge = 1 + 0.13 * Math.cos(y * Math.PI * 0.5);
    posAttr.setX(i, posAttr.getX(i) * bulge);
    posAttr.setZ(i, posAttr.getZ(i) * bulge);
  }
  bodyGeometry.computeVertexNormals();
  track(bodyGeometry);
  const paperMesh = new THREE.Mesh(bodyGeometry, paperMaterial);
  paperMesh.position.y = -0.42;
  paperMesh.renderOrder = 1;
  body.add(paperMesh);

  // 六根竖框
  const barGeometry = track(new THREE.BoxGeometry(0.016, bodyHeight, 0.016));
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * TAU;
    const bar = new THREE.Mesh(barGeometry, accentMaterial);
    bar.position.set(Math.sin(angle) * 0.186, -0.42, Math.cos(angle) * 0.186);
    bar.rotation.y = angle;
    body.add(bar);
  }

  // ---- 底盖 / 底珠 / 流苏 ----
  addMesh(new THREE.CylinderGeometry(0.145, 0.16, 0.028, 6), accentMaterial, -0.612, {
    rotY: Math.PI / 6,
  });
  addMesh(new THREE.SphereGeometry(0.02, 10, 8), accentMaterial, -0.635);
  addMesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12), accentMaterial, -0.655, {
    rotX: Math.PI / 2,
  });
  addMesh(new THREE.CylinderGeometry(0.016, 0.034, 0.17, 10, 1, true), tasselMaterial, -0.75);
  // 流苏分股：几根更细的穗线，增加轮廓细节
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * TAU;
    addMesh(
      new THREE.CylinderGeometry(0.004, 0.008, 0.2, 5, 1, true),
      tasselMaterial,
      -0.745,
      {
        x: Math.sin(angle) * 0.018,
        z: Math.cos(angle) * 0.018,
        rotZ: Math.sin(angle) * 0.08,
        rotX: Math.cos(angle) * 0.08,
      },
    );
  }

  // ---- 自发光晕（随灯笼一起移动） ----
  const glowAnchor = new THREE.Vector3(0, -0.42 * scale, 0);
  const halo: HaloHandle = createHalo({
    color: palette.core,
    size: 1.15 * scale,
    energy: 0.45,
    falloff: 3.0,
    name: 'lantern-halo',
  });
  halo.mesh.position.copy(glowAnchor);
  root.add(halo.mesh);

  const height = 0.82 * scale;
  const radius = 0.23 * scale;

  return {
    object: root,
    glowAnchor,
    height,
    radius,
    update({ elapsed, energy }) {
      paperUniforms.uTime.value = elapsed;
      paperUniforms.uEnergy.value = energy;
      const flicker = 0.9 + 0.1 * Math.sin(elapsed * 2.4 + seed * 4.0);
      halo.uniforms.uEnergy.value = energy * 0.42 * flicker;
    },
    applyPalette(next) {
      Object.assign(palette, next);
      paperUniforms.uColor.value.set(palette.paper);
      paperUniforms.uCoreColor.value.set(palette.core);
      frameMaterial.color.set(palette.frame);
      accentMaterial.color.set(palette.accent);
      tasselMaterial.color.set(palette.tassel);
      halo.uniforms.uColor.value.set(palette.core);
    },
    dispose() {
      for (const item of disposables) item.dispose();
      halo.dispose();
    },
  };
}
