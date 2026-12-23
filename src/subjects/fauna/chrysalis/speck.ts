import * as THREE from 'three';
import type { ChrysalisPalette } from './palette';
import { RIM_VERT, SPECK_FRAG } from './shaders';

/**
 * 旧斑主体：全程只有 1 粒、直径 0.03 的树脂小粒（深琥珀核 + 暖边）。
 *
 * 它不参与溶解、不进入 1200 粒光尘计数，位置由场景按解析路径驱动：
 * 腹中起点 → 被流带沿后翅主脉移动 → 落进眼斑中心成为瞳核（外圈 0.06 暗环包成视觉瞳孔）。
 * 作为成蝶的子节点挂载，蝶飞走时它随蝶离画。
 */
export interface ChrysalisSpeckSubject {
  readonly object: THREE.Mesh;
  setPalette(palette: ChrysalisPalette): void;
  setGlow(glow: number): void;
  setPosition(x: number, y: number, z: number): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

export interface ChrysalisSpeckOptions {
  palette: ChrysalisPalette;
  /** 半径（默认 0.015 = 直径 0.03） */
  radius?: number;
}

export function createChrysalisSpeck(options: ChrysalisSpeckOptions): ChrysalisSpeckSubject {
  const geo = new THREE.SphereGeometry(options.radius ?? 0.015, 18, 14);
  const mat = new THREE.ShaderMaterial({
    vertexShader: RIM_VERT,
    fragmentShader: SPECK_FRAG,
    uniforms: {
      uCore: { value: new THREE.Color(options.palette.speckCore) },
      uRim: { value: new THREE.Color(options.palette.speckRim) },
      uGlow: { value: 0.2 },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return {
    object: mesh,
    setPalette(next) {
      mat.uniforms.uCore.value.set(next.speckCore);
      mat.uniforms.uRim.value.set(next.speckRim);
    },
    setGlow(glow) {
      mat.uniforms.uGlow.value = glow;
    },
    setPosition(x, y, z) {
      mesh.position.set(x, y, z);
    },
    setVisible(visible) {
      mesh.visible = visible;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
