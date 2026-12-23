import * as THREE from 'three';
import { buildShellGeometry, SEAM_BASE_Y } from './geometry';
import type { ChrysalisPalette } from './palette';
import { SHELL_FRAG, SHELL_VERT } from './shaders';

/**
 * 蛹壳主体：外壳（DoubleSide 半透琥珀）+ 内壁薄层（BackSide，补厚度与壳内暖光）。
 *
 * 不用 `MeshPhysicalMaterial.transmission`：壳内还有一批加法光尘与翅面，
 * 透射 pass 与透明排序会互相打架。这里走自定义半透 + 分层 renderOrder：
 * 壳内物体先画，内壁 3、外壳 5，壳永远盖在它们上面。
 */
export interface ChrysalisShellFrame {
  /** 壳本体透明度 0.55（开场）→ 0.85（高潮最透）→ 0.9（裂后） */
  opacity: number;
  /** 背缝裂开量 0..1 */
  crack: number;
  /** 裂后下半壳淡出 0..1（只留上半壳挂丝） */
  lowerFade: number;
  /** 壳内暖光 0..1.5 */
  interior: number;
  /** 自尾向头显形 0..1（新蛹成形用；1 = 完整） */
  grow?: number;
  /** 裂口前沿 0..1（与亮缝推进同步：缝走到哪，壳裂到哪） */
  crackFront?: number;
}

export interface ChrysalisShellSubject {
  readonly object: THREE.Group;
  update(frame: ChrysalisShellFrame): void;
  setPalette(palette: ChrysalisPalette): void;
  /** 空壳脱丝后的刚体运动（壳局部坐标）：位置偏移 + 旋转 */
  setDetach(position: THREE.Vector3, rotation: THREE.Euler): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

export interface ChrysalisShellOptions {
  palette: ChrysalisPalette;
  /** 表面 → 主光方向（世界空间，已归一化），壳用逆光透射近似 */
  lightDir: [number, number, number];
}

export function createChrysalisShell(options: ChrysalisShellOptions): ChrysalisShellSubject {
  const palette = options.palette;
  const root = new THREE.Group();
  const detachGroup = new THREE.Group();
  root.add(detachGroup);

  const outerGeo = buildShellGeometry(1);
  const innerGeo = buildShellGeometry(0.94);

  const makeUniforms = (inner: boolean) => ({
    uShell: { value: new THREE.Color(inner ? palette.shellInner : palette.shell) },
    uRim: { value: new THREE.Color(palette.shellRim) },
    uDark: { value: new THREE.Color(palette.shellDark) },
    uInner: { value: new THREE.Color(palette.interior) },
    uLightDir: { value: new THREE.Vector3(...options.lightDir).normalize() },
    uOpacity: { value: inner ? 0.32 : 0.55 },
    uCrack: { value: 0 },
    uLowerFade: { value: 0 },
    uInterior: { value: 0 },
    uSeamBase: { value: SEAM_BASE_Y },
    uGrow: { value: 1 },
    uCrackFront: { value: 1 },
  });

  const outerMat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    uniforms: makeUniforms(false),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    uniforms: makeUniforms(true),
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });

  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.renderOrder = 3;
  const outer = new THREE.Mesh(outerGeo, outerMat);
  outer.renderOrder = 5;
  detachGroup.add(inner, outer);

  return {
    object: root,
    update(frame) {
      const grow = frame.grow ?? 1;
      const uo = outerMat.uniforms;
      uo.uOpacity.value = frame.opacity;
      uo.uCrack.value = frame.crack;
      uo.uLowerFade.value = frame.lowerFade;
      uo.uInterior.value = frame.interior;
      uo.uGrow.value = grow;
      uo.uCrackFront.value = frame.crackFront ?? 1;
      const ui = innerMat.uniforms;
      // 内壁更薄更透，裂口只切外壳
      ui.uOpacity.value = frame.opacity * 0.42;
      ui.uCrack.value = 0;
      ui.uLowerFade.value = frame.lowerFade;
      ui.uInterior.value = frame.interior;
      ui.uGrow.value = grow;
    },
    setPalette(next) {
      const uo = outerMat.uniforms;
      uo.uShell.value.set(next.shell);
      uo.uRim.value.set(next.shellRim);
      uo.uDark.value.set(next.shellDark);
      uo.uInner.value.set(next.interior);
      const ui = innerMat.uniforms;
      ui.uShell.value.set(next.shellInner);
      ui.uRim.value.set(next.shellRim);
      ui.uDark.value.set(next.shellDark);
      ui.uInner.value.set(next.interior);
    },
    setDetach(position, rotation) {
      detachGroup.position.copy(position);
      detachGroup.rotation.copy(rotation);
    },
    setVisible(visible) {
      root.visible = visible;
    },
    dispose() {
      outerGeo.dispose();
      innerGeo.dispose();
      outerMat.dispose();
      innerMat.dispose();
    },
  };
}
