import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../../utils/math';
import { buildSweptTube } from './geometry';
import type { ChrysalisPalette } from './palette';
import { BODY_FRAG, BODY_VERT, WING_FRAG, WING_VERT } from './shaders';
import { createChrysalisSpeck, type ChrysalisSpeckSubject } from './speck';
import { buildVeinGLSL, buildWingGeometry, type WingKind } from './wings';

/**
 * 成蝶主体：四翅（前翅一对 + 后翅一对带眼斑）、蝶身、六足、触角、虹吸口器，以及作为
 * 子节点挂在眼斑中心的旧斑（瞳核）。
 *
 * 翅面三态由顶点着色器解析混合：壳内折拢贴壁 → 出壳湿翅皱缩 → 泵体液完全展开；
 * 干湿只改片元（翅膜亮度 / 鳞粉显色 / 湿高光 / 眼斑显色），不碰时间轴。
 */
export interface ChrysalisButterflyFrame {
  /** 折拢 → 出壳皱缩 0..1 */
  unfold: number;
  /** 皱缩 → 展开 0..1（35% → 100%） */
  expand: number;
  /** 湿 → 干 0..1（晾翅定色） */
  dry: number;
  /** 翅脉显形 0..1（光尘先到脉） */
  veinReveal: number;
  /** 翅膜显形 0..1（鳞粉填满、由线变面） */
  membraneReveal: number;
  /** 整体淡出（离画后为 0） */
  fade: number;
  /** 振翅角（弧度，绕体轴抬起） */
  flap: number;
  /** 蝶身显形 0..1（出壳前不可见，壳内只有翅） */
  bodyReveal: number;
  emerged: boolean;
  pose: { position: [number, number, number]; rotation: [number, number, number] };
  speck: { position: [number, number, number]; glow: number; visible: boolean };
}

export interface ChrysalisButterflySubject {
  readonly object: THREE.Group;
  update(frame: ChrysalisButterflyFrame): void;
  setPalette(palette: ChrysalisPalette): void;
  dispose(): void;
}

export interface ChrysalisButterflyOptions {
  palette: ChrysalisPalette;
}

/**
 * 部位标签（写进 aPart 顶点属性）：0 胸 / 1 头 / 2 腹 / 3 复眼 /
 * 4 触角 / 5 足 / 6 翅基关节（tegula）、口器。片元据此区分绒毛、分节与光泽。
 */
function tagPart(geo: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  }
  const n = g.attributes.position.count;
  const a = new Float32Array(n);
  a.fill(part);
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 1));
  return g;
}

/** 蝶身：胸 + 腹 + 头 + 复眼 + 弯曲棒状触角 + 六足 + 翅基关节 + 口器，合并成一次绘制 */
function buildBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, part: number) => parts.push(tagPart(geo, part));

  // 中胸：粗壮、略带绒毛（aPart=0）
  const thorax = new THREE.SphereGeometry(0.047, 14, 10);
  thorax.scale(0.96, 1.22, 0.94);
  add(thorax, 0);

  // 头（aPart=1）与两侧大复眼（aPart=3，鳞翅目显著特征）
  const head = new THREE.SphereGeometry(0.029, 12, 9);
  head.translate(0, 0.082, 0.008);
  add(head, 1);
  for (const side of [1, -1]) {
    const eye = new THREE.SphereGeometry(0.014, 10, 8);
    eye.scale(0.9, 1.05, 0.95);
    eye.translate(0.022 * side, 0.084, 0.015);
    add(eye, 3);
  }

  // 腹部：10 节渐细，末端收尖（aPart=2）
  add(
    buildSweptTube({
      points: [
        new THREE.Vector3(0, -0.01, 0),
        new THREE.Vector3(0, -0.08, 0),
        new THREE.Vector3(0, -0.16, 0),
        new THREE.Vector3(0, -0.225, 0),
      ],
      rings: 24,
      sides: 10,
      radius: (s) => 0.033 * (1 - 0.62 * s) * (1 + 0.09 * Math.sin(s * Math.PI * 2 * 8)),
    }),
    2,
  );

  for (const side of [1, -1]) {
    // 翅基关节（tegula）：覆在前/后翅根与中胸之间，让四翅「长在胸上」而非贴片
    const tegula = new THREE.SphereGeometry(0.017, 10, 8);
    tegula.scale(1.1, 1.5, 0.7);
    tegula.translate(0.042 * side, 0.055, 0.006);
    add(tegula, 6);

    // 蝶类触角：自头部向外上方优雅弯曲（外弧 + 顶端微收），末端明显棒状膨大
    add(
      buildSweptTube({
        points: [
          new THREE.Vector3(0.014 * side, 0.095, 0.012),
          new THREE.Vector3(0.040 * side, 0.155, 0.024),
          new THREE.Vector3(0.072 * side, 0.215, 0.032),
          new THREE.Vector3(0.092 * side, 0.262, 0.036),
          new THREE.Vector3(0.100 * side, 0.285, 0.037),
        ],
        rings: 22,
        sides: 7,
        radius: (s) => {
          const shaft = 0.0026 * (1 - 0.25 * s);
          const club = 0.0078 * smoothstep(0.66, 0.94, s) * (1 - 0.3 * smoothstep(0.95, 1, s));
          return shaft + club;
        },
      }),
      4,
    );
    // 三对分节足（aPart=5）
    for (let i = 0; i < 3; i++) {
      const y0 = -0.02 + i * 0.014;
      const z0 = 0.016 - i * 0.014;
      add(
        buildSweptTube({
          points: [
            new THREE.Vector3(0.018 * side, y0, z0),
            new THREE.Vector3(0.05 * side, y0 - 0.06, z0 + 0.02),
            new THREE.Vector3(0.072 * side, y0 - 0.12, z0 + 0.04 - i * 0.02),
          ],
          rings: 10,
          sides: 5,
          radius: (s) => 0.0044 * (1 - 0.4 * s),
        }),
        5,
      );
    }
  }
  // 虹吸口器（喙，aPart=6）
  add(
    buildSweptTube({
      points: [
        new THREE.Vector3(0, 0.058, 0.022),
        new THREE.Vector3(0, 0.028, 0.038),
        new THREE.Vector3(0.008, 0.012, 0.044),
      ],
      rings: 10,
      sides: 5,
      radius: () => 0.0022,
    }),
    6,
  );
  return mergeGeometries(parts, false)!;
}

/** 左翅 = 右翅沿 x 镜像（三个位置态一起镜像；aLocal 不变，花纹自然镜像） */
function mirrorGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  for (const name of ['position', 'aCrumple', 'aFolded']) {
    const attr = g.attributes[name] as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) attr.setX(i, -attr.getX(i));
    attr.needsUpdate = true;
  }
  return g;
}

export function createChrysalisButterfly(options: ChrysalisButterflyOptions): ChrysalisButterflySubject {
  const palette = options.palette;
  const group = new THREE.Group();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.ShaderMaterial[] = [];
  const wingMeshes: THREE.Mesh[] = [];
  const wingMats: Record<WingKind, THREE.ShaderMaterial> = {} as Record<WingKind, THREE.ShaderMaterial>;

  const wingFragFor = (kind: WingKind): string =>
    WING_FRAG.replace('// __VEIN_GLSL__', buildVeinGLSL(kind));

  const makeWingMat = (kind: WingKind): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: WING_VERT,
      fragmentShader: wingFragFor(kind),
      uniforms: {
        uMembrane: { value: new THREE.Color(palette.membrane) },
        uMembraneShade: { value: new THREE.Color(palette.membraneShade) },
        uVein: { value: new THREE.Color(palette.vein) },
        uVeinYoung: { value: new THREE.Color(palette.dustVein) },
        uPupil: { value: new THREE.Color(palette.eyespotPupil) },
        uIris: { value: new THREE.Color(palette.eyespotIris) },
        uRing: { value: new THREE.Color(palette.eyespotRing) },
        uCream: { value: new THREE.Color(palette.eyespotCream) },
        uDry: { value: 0 },
        uEyespot: { value: kind === 'hind' ? 1 : 0 },
        uVeinReveal: { value: 0 },
        uMembraneReveal: { value: 0 },
        uFade: { value: 0 },
        uUnfold: { value: 0 },
        uExpand: { value: 0 },
        uFlap: { value: 0 },
      },
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    materials.push(mat);
    return mat;
  };

  for (const kind of ['fore', 'hind'] as WingKind[]) {
    const right = buildWingGeometry(kind);
    const left = mirrorGeometry(right);
    geometries.push(right, left);
    const mat = makeWingMat(kind);
    wingMats[kind] = mat;
    for (const geo of [right, left]) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      wingMeshes.push(mesh);
      group.add(mesh);
    }
  }

  const bodyGeo = buildBodyGeometry();
  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: BODY_VERT,
    fragmentShader: BODY_FRAG,
    uniforms: {
      uBody: { value: new THREE.Color(palette.body) },
      uRim: { value: new THREE.Color(palette.shellRim) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: true,
  });
  materials.push(bodyMat);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.renderOrder = 4;
  body.visible = false;
  group.add(body);

  const speck: ChrysalisSpeckSubject = createChrysalisSpeck({ palette });
  group.add(speck.object);

  return {
    object: group,
    update(frame) {
      group.position.set(...frame.pose.position);
      group.rotation.set(...frame.pose.rotation);
      for (const mat of Object.values(wingMats)) {
        const u = mat.uniforms;
        u.uUnfold.value = frame.unfold;
        u.uExpand.value = frame.expand;
        u.uDry.value = frame.dry;
        u.uVeinReveal.value = frame.veinReveal;
        u.uMembraneReveal.value = frame.membraneReveal;
        u.uFade.value = frame.fade;
        u.uFlap.value = frame.flap;
      }
      const wingOrder = frame.emerged ? 6 : 4;
      for (const mesh of wingMeshes) mesh.renderOrder = wingOrder;
      body.visible = frame.bodyReveal > 0.003 && frame.fade > 0.003;
      bodyMat.uniforms.uOpacity.value = Math.min(1, frame.bodyReveal) * frame.fade;
      body.renderOrder = frame.emerged ? 5 : 4;
      speck.setPosition(...frame.speck.position);
      speck.setGlow(frame.speck.glow);
      speck.setVisible(frame.speck.visible && frame.fade > 0.003);
      speck.object.renderOrder = frame.emerged ? 7 : 2;
    },
    setPalette(next) {
      for (const mat of Object.values(wingMats)) {
        const u = mat.uniforms;
        u.uMembrane.value.set(next.membrane);
        u.uMembraneShade.value.set(next.membraneShade);
        u.uVein.value.set(next.vein);
        u.uVeinYoung.value.set(next.dustVein);
        u.uPupil.value.set(next.eyespotPupil);
        u.uIris.value.set(next.eyespotIris);
        u.uRing.value.set(next.eyespotRing);
        u.uCream.value.set(next.eyespotCream);
      }
      bodyMat.uniforms.uBody.value.set(next.body);
      bodyMat.uniforms.uRim.value.set(next.shellRim);
      speck.setPalette(next);
    },
    dispose() {
      for (const geo of geometries) geo.dispose();
      bodyGeo.dispose();
      for (const mat of materials) mat.dispose();
      speck.dispose();
    },
  };
}
