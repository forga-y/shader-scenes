import * as THREE from 'three';

/**
 * 许愿牌 Subject（可复用的道具物体）。
 *
 * 许愿树上的木牌：圆角木牌 + 顶部红绳 + 底部红穗，牌面有金边与微发光的
 * 竖排「字迹」（程序化笔画纹样，不用字体贴图，避免外部资源依赖）。
 * 坐标约定：object 原点在挂点（枝干上的悬挂点），木牌沿 -Y 垂下；
 * 内部 swing 组负责随时间的轻微摆荡，场景只需摆放 object 的初始位置/朝向。
 */
export interface WishingPlaquePalette {
  wood: number | string;
  woodDark: number | string;
  edge: number | string;
  glyph: number | string;
  cord: number | string;
}

export const DEFAULT_WISHING_PLAQUE_PALETTE: WishingPlaquePalette = {
  wood: '#5b2a18',
  woodDark: '#2c130b',
  edge: '#d6a04a',
  glyph: '#ffd27a',
  cord: '#b12a2c',
};

export interface WishingPlaqueSubjectOptions {
  scale?: number;
  seed?: number;
  palette?: Partial<WishingPlaquePalette>;
  cordLength?: number;
}

export interface WishingPlaqueSubject {
  /** 外层根节点：原点为挂点 */
  object: THREE.Group;
  width: number;
  height: number;
  seed: number;
  update(state: { elapsed: number; energy: number }): void;
  applyPalette(palette: Partial<WishingPlaquePalette>): void;
  dispose(): void;
}

const PLAQUE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PLAQUE_FRAGMENT = /* glsl */ `
  uniform vec3 uWood;
  uniform vec3 uWoodDark;
  uniform vec3 uEdge;
  uniform vec3 uGlyph;
  uniform float uEnergy;
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // 程序化「许愿字」：3×6 竖格内的短横/竖/点笔画
  float glyphMask(vec2 uv) {
    vec2 inner = vec2((uv.x - 0.22) / 0.56, (uv.y - 0.16) / 0.66);
    if (inner.x < 0.0 || inner.x > 1.0 || inner.y < 0.0 || inner.y > 1.0) return 0.0;
    vec2 grid = inner * vec2(2.0, 5.0);
    vec2 cell = floor(grid);
    vec2 f = fract(grid);
    float h = hash21(cell + vec2(uSeed * 7.13, uSeed * 3.71));
    if (h < 0.28) return 0.0;
    float barV = (1.0 - smoothstep(0.07, 0.14, abs(f.x - 0.5)))
               * smoothstep(0.10, 0.16, f.y) * (1.0 - smoothstep(0.84, 0.90, f.y));
    float barH = (1.0 - smoothstep(0.10, 0.17, abs(f.y - 0.5)))
               * smoothstep(0.10, 0.16, f.x) * (1.0 - smoothstep(0.84, 0.90, f.x));
    vec2 cornerA = vec2(0.3, 0.3);
    vec2 cornerB = vec2(0.7, 0.7);
    float dotA = 1.0 - smoothstep(0.10, 0.17, length(f - cornerA));
    float dotB = 1.0 - smoothstep(0.10, 0.17, length(f - cornerB));
    float stroke = 0.0;
    float pick = fract(h * 11.0);
    if (pick < 0.34) stroke = barV;
    else if (pick < 0.64) stroke = barH;
    else if (pick < 0.82) stroke = max(barV, barH);
    else stroke = max(dotA, dotB);
    return stroke;
  }

  void main() {
    vec2 uv = vUv;
    float grain = 0.5 + 0.5 * sin(uv.y * 42.0 + sin(uv.x * 15.0 + uSeed) * 2.2);
    vec3 wood = mix(uWoodDark, uWood, 0.35 + 0.4 * grain);
    // 四周压暗 + 金色描边
    vec2 edgeDist = min(uv, 1.0 - uv);
    float vignette = smoothstep(0.0, 0.12, min(edgeDist.x * 1.5, edgeDist.y));
    wood *= 0.62 + 0.38 * vignette;
    float border = 1.0 - smoothstep(0.025, 0.06, min(edgeDist.x, edgeDist.y));
    // 顶部穿绳孔
    float hole = 1.0 - smoothstep(0.028, 0.045, length((uv - vec2(0.5, 0.925)) * vec2(1.0, 0.6)));
    wood *= 1.0 - hole * 0.8;

    float glyph = glyphMask(uv);
    float glow = glyph * (0.55 + 0.45 * uEnergy) * (0.86 + 0.14 * sin(uTime * 2.1 + uSeed * 9.0));
    vec3 col = wood
             + uEdge * border * (0.42 + 0.25 * uEnergy)
             + uGlyph * glow * 0.95
             + uGlyph * 0.10 * uEnergy * smoothstep(0.55, 0.05, length(uv - 0.5));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createWishingPlaqueSubject(
  options: WishingPlaqueSubjectOptions = {},
): WishingPlaqueSubject {
  const scale = options.scale ?? 1;
  const seed = options.seed ?? 1.23;
  const cordLength = options.cordLength ?? 0.07;
  const palette: WishingPlaquePalette = { ...DEFAULT_WISHING_PLAQUE_PALETTE, ...options.palette };

  const root = new THREE.Group();
  root.name = 'wishing-plaque-subject';
  const swing = new THREE.Group();
  swing.name = 'wishing-plaque-swing';
  swing.scale.setScalar(scale);
  root.add(swing);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const w = 0.06;
  const h = 0.19;
  const depth = 0.01;

  // ---- 木牌几何：圆角矩形挤出，并把 uv 归一化到 0..1 ----
  const shape = new THREE.Shape();
  const r = 0.018;
  shape.moveTo(-w, -h / 2);
  shape.lineTo(w, -h / 2);
  shape.lineTo(w, h / 2 - r);
  shape.quadraticCurveTo(w, h / 2, w - r, h / 2);
  shape.lineTo(-w + r, h / 2);
  shape.quadraticCurveTo(-w, h / 2, -w, h / 2 - r);
  shape.closePath();
  const plaqueGeometry = track(
    new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 1,
      curveSegments: 4,
    }),
  );
  plaqueGeometry.translate(0, 0, -depth / 2);
  const posAttr = plaqueGeometry.attributes.position;
  const uvAttr = plaqueGeometry.attributes.uv;
  for (let i = 0; i < posAttr.count; i += 1) {
    const u = (posAttr.getX(i) + w) / (2 * w);
    const v = (posAttr.getY(i) + h / 2) / h;
    uvAttr.setXY(i, THREE.MathUtils.clamp(u, 0, 1), THREE.MathUtils.clamp(v, 0, 1));
  }
  uvAttr.needsUpdate = true;

  const plaqueUniforms = {
    uWood: { value: new THREE.Color(palette.wood) },
    uWoodDark: { value: new THREE.Color(palette.woodDark) },
    uEdge: { value: new THREE.Color(palette.edge) },
    uGlyph: { value: new THREE.Color(palette.glyph) },
    uEnergy: { value: 0.6 },
    uTime: { value: 0 },
    uSeed: { value: seed },
  };
  const plaqueMaterial = track(
    new THREE.ShaderMaterial({
      uniforms: plaqueUniforms,
      vertexShader: PLAQUE_VERTEX,
      fragmentShader: PLAQUE_FRAGMENT,
      side: THREE.DoubleSide,
    }),
  );
  const cordMaterial = track(new THREE.MeshBasicMaterial({ color: palette.cord }));
  const ribbonMaterial = track(
    new THREE.MeshBasicMaterial({
      color: palette.cord,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    }),
  );

  const plaqueMesh = new THREE.Mesh(plaqueGeometry, plaqueMaterial);
  plaqueMesh.position.y = -(cordLength + h / 2);
  swing.add(plaqueMesh);

  // ---- 红绳（挂点到木牌顶部） ----
  const cordGeometry = track(new THREE.CylinderGeometry(0.0045, 0.0045, cordLength, 5));
  const cord = new THREE.Mesh(cordGeometry, cordMaterial);
  cord.position.y = -cordLength / 2;
  swing.add(cord);
  const knotGeometry = track(new THREE.SphereGeometry(0.012, 8, 6));
  const knot = new THREE.Mesh(knotGeometry, cordMaterial);
  knot.position.y = -cordLength - 0.004;
  knot.scale.set(1, 0.8, 0.7);
  swing.add(knot);

  // ---- 底部红穗（细布条） ----
  const ribbonGeometry = track(new THREE.PlaneGeometry(0.026, 0.075));
  const ribbon = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  ribbon.position.set(0, -(cordLength + h + 0.035), 0);
  swing.add(ribbon);
  // 底部小金珠
  const beadGeometry = track(new THREE.SphereGeometry(0.011, 8, 6));
  const beadMaterial = track(new THREE.MeshBasicMaterial({ color: palette.edge }));
  const bead = new THREE.Mesh(beadGeometry, beadMaterial);
  bead.position.y = -(cordLength + h + 0.006);
  swing.add(bead);

  return {
    object: root,
    width: w * 2 * scale,
    height: (cordLength + h + 0.07) * scale,
    seed,
    update({ elapsed, energy }) {
      plaqueUniforms.uTime.value = elapsed;
      plaqueUniforms.uEnergy.value = energy;
      const phase = seed * 10.0;
      swing.rotation.z =
        Math.sin(elapsed * 0.72 + phase) * 0.065 +
        Math.sin(elapsed * 1.73 + phase * 1.7) * 0.018;
      swing.rotation.x = Math.sin(elapsed * 0.55 + phase * 1.3) * 0.045;
    },
    applyPalette(next) {
      Object.assign(palette, next);
      plaqueUniforms.uWood.value.set(palette.wood);
      plaqueUniforms.uWoodDark.value.set(palette.woodDark);
      plaqueUniforms.uEdge.value.set(palette.edge);
      plaqueUniforms.uGlyph.value.set(palette.glyph);
      cordMaterial.color.set(palette.cord);
      ribbonMaterial.color.set(palette.cord);
      beadMaterial.color.set(palette.edge);
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
