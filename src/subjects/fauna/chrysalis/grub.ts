import * as THREE from 'three';
import {
  PRIMORDIA_POSITIONS,
  PRIMORDIA_RADIUS,
  buildGrubGeometry,
  buildLarvaGeometry,
} from './geometry';
import type { ChrysalisPalette } from './palette';
import { GRUB_FRAG, GRUB_VERT, PRIMORDIA_FRAG, RIM_VERT } from './shaders';

/**
 * 虫影 / 新幼虫主体，以及胸节里 4 处翅原基（成虫盘）。
 *
 * - `form: 'curled'`：蜷曲虫影（头胸 3 节 + 腹 8 节），溶解波前自尾向头（aArc 0 → 1）；
 * - `form: 'larva'`：沿旧丝挂下的 J 形新幼虫，`harden` 自尾向头转为琥珀壳。
 * 翅原基是淡青蜡片，比虫影亮一档但不发光；不参与溶解，也不计入光尘数量。
 */
export type GrubForm = 'curled' | 'larva';

export interface ChrysalisGrubFrame {
  /** 溶解波前 0..1（尾 → 头） */
  dissolve: number;
  /** 硬化 0..1（新幼虫化蛹：尾 → 头） */
  harden?: number;
  /** 整体不透明度（新幼虫挂下 / 收起） */
  opacity: number;
}

export interface ChrysalisGrubSubject {
  readonly object: THREE.Group;
  update(frame: ChrysalisGrubFrame): void;
  setPrimordia(reveal: number, glow: number): void;
  setPalette(palette: ChrysalisPalette): void;
  dispose(): void;
}

export interface ChrysalisGrubOptions {
  palette: ChrysalisPalette;
  form: GrubForm;
  /** 是否带 4 处翅原基（仅虫影主体需要；新幼虫体内不画） */
  primordia?: boolean;
}

export function createChrysalisGrub(options: ChrysalisGrubOptions): ChrysalisGrubSubject {
  const palette = options.palette;
  const root = new THREE.Group();
  const geo = options.form === 'curled' ? buildGrubGeometry() : buildLarvaGeometry();
  const mat = new THREE.ShaderMaterial({
    vertexShader: GRUB_VERT,
    fragmentShader: GRUB_FRAG,
    uniforms: {
      uGrub: { value: new THREE.Color(palette.grub) },
      uEdge: { value: new THREE.Color(palette.grubEdge) },
      uAmber: { value: new THREE.Color(palette.shell) },
      uDissolve: { value: 0 },
      uHarden: { value: 0 },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  const body = new THREE.Mesh(geo, mat);
  body.renderOrder = 1;
  root.add(body);

  // 4 处翅原基：4 颗压扁的小椭球，共用一份几何与材质
  const primordia: THREE.Mesh[] = [];
  let primordiaGeo: THREE.SphereGeometry | null = null;
  let primordiaMat: THREE.ShaderMaterial | null = null;
  if (options.primordia) {
    primordiaGeo = new THREE.SphereGeometry(PRIMORDIA_RADIUS, 16, 12);
    primordiaMat = new THREE.ShaderMaterial({
      vertexShader: RIM_VERT,
      fragmentShader: PRIMORDIA_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(palette.primordia) },
        uReveal: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const [x, y, z] of PRIMORDIA_POSITIONS) {
      const plate = new THREE.Mesh(primordiaGeo, primordiaMat);
      plate.position.set(x, y, z);
      // 翅芽：细长斜贴的成虫盘，不是两对圆眼
      plate.scale.set(0.55, 1.15, 0.32);
      plate.rotation.z = x > 0 ? -0.42 : 0.42;
      plate.renderOrder = 1;
      root.add(plate);
      primordia.push(plate);
    }
  }

  return {
    object: root,
    update(frame) {
      const u = mat.uniforms;
      u.uDissolve.value = frame.dissolve;
      u.uHarden.value = frame.harden ?? 0;
      u.uOpacity.value = frame.opacity;
      // 只隐藏虫体本身：翅原基不参与溶解，虫影化尽后仍留在胸节里
      body.visible = frame.opacity > 0.002 && frame.dissolve < 0.995;
    },
    setPrimordia(reveal, glow) {
      if (!primordiaMat) return;
      primordiaMat.uniforms.uReveal.value = reveal;
      primordiaMat.uniforms.uColor.value
        .set(palette.primordia)
        .lerp(new THREE.Color(palette.grubEdge), Math.min(0.35, glow * 0.35));
      for (const plate of primordia) plate.visible = reveal > 0.004;
    },
    setPalette(next) {
      const u = mat.uniforms;
      u.uGrub.value.set(next.grub);
      u.uEdge.value.set(next.grubEdge);
      u.uAmber.value.set(next.shell);
      if (primordiaMat) primordiaMat.uniforms.uColor.value.set(next.primordia);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      primordiaGeo?.dispose();
      primordiaMat?.dispose();
    },
  };
}
