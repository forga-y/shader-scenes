import * as THREE from 'three';
import {
  EGG_POS,
  LEAF_Z,
  SILK_PAD,
  SHELL_CENTER,
  buildLeafGeometry,
  buildSilkThreadGeometry,
} from './geometry';
import type { ChrysalisPalette } from './palette';
import { LEAF_FRAG, LEAF_VERT, RIM_VERT, SILK_FRAG } from './shaders';

/**
 * 舞台配角：叶背（逆光墨绿 + 主脉 / 侧脉 + 壳后逆光 + 延时叶影）、丝垫与悬丝、叶背卵点。
 *
 * 叶背是一张带程序化叶脉的哑光大平面，不是贴图；延时摄影段的叶影快扫与光转冷
 * 直接写进叶面着色器（`uSweep` / `uCold`），与场景的曝光、光色一起读作时间流逝。
 * 同一根丝先挂旧蛹、再挂空壳、最后挂新幼虫——丝垫始终留在原处。
 */
export interface ChrysalisBackdropFrame {
  /** 连续时间（秒），只用于叶摆 */
  time: number;
  /** 叶摆幅度系数（1 = ±0.8°） */
  sway: number;
  /** 壳后逆光（叶背被透亮） */
  backlight: number;
  /** 延时叶影相位（0 表示无叶影） */
  sweep: number;
  /** 叶影强度 0..1（延时摄影段内起落，保证闭环） */
  sweepAmount: number;
  /** 延时冷光 0..1 */
  cold: number;
  /** 丝线高光能量 */
  silkEnergy: number;
  /** 卵点不透明度 */
  eggOpacity: number;
}

export interface ChrysalisBackdropSubject {
  readonly object: THREE.Group;
  update(frame: ChrysalisBackdropFrame): void;
  setPalette(palette: ChrysalisPalette): void;
  dispose(): void;
}

export interface ChrysalisBackdropOptions {
  palette: ChrysalisPalette;
}

export function createChrysalisBackdrop(options: ChrysalisBackdropOptions): ChrysalisBackdropSubject {
  const palette = options.palette;
  const root = new THREE.Group();

  const leafGeo = buildLeafGeometry();
  const leafMat = new THREE.ShaderMaterial({
    vertexShader: LEAF_VERT,
    fragmentShader: LEAF_FRAG,
    uniforms: {
      uDeep: { value: new THREE.Color(palette.leafDeep) },
      uMid: { value: new THREE.Color(palette.leafMid) },
      uVein: { value: new THREE.Color(palette.leafVein) },
      uEdge: { value: new THREE.Color(palette.leafEdge) },
      uWarm: { value: new THREE.Color(palette.leafWarm) },
      uBackPos: { value: new THREE.Vector2(SHELL_CENTER[0], SHELL_CENTER[1] - 2.05) },
      uBacklight: { value: 0.5 },
      uSweep: { value: 0 },
      uSweepAmt: { value: 0 },
      uCold: { value: 0 },
    },
    depthWrite: true,
  });
  const leaf = new THREE.Mesh(leafGeo, leafMat);
  leaf.position.set(0, 2.05, LEAF_Z);
  leaf.renderOrder = 0;
  root.add(leaf);

  const silkMat = new THREE.ShaderMaterial({
    vertexShader: RIM_VERT,
    fragmentShader: SILK_FRAG,
    uniforms: {
      uSilk: { value: new THREE.Color(palette.silk) },
      uEnergy: { value: 0.7 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const threadGeo = buildSilkThreadGeometry();
  const thread = new THREE.Mesh(threadGeo, silkMat);
  thread.renderOrder = 1;
  root.add(thread);

  const padGeo = new THREE.SphereGeometry(0.035, 14, 10);
  padGeo.scale(1.3, 0.5, 1.0);
  const pad = new THREE.Mesh(padGeo, silkMat);
  pad.position.set(...SILK_PAD);
  pad.renderOrder = 1;
  root.add(pad);

  const eggGeo = new THREE.SphereGeometry(0.011, 12, 9);
  const eggMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(palette.egg).multiplyScalar(0.5),
    transparent: true,
    opacity: 0.5,
  });
  const egg = new THREE.Mesh(eggGeo, eggMat);
  egg.position.set(...EGG_POS);
  egg.renderOrder = 1;
  root.add(egg);

  return {
    object: root,
    update(frame) {
      leaf.rotation.z = Math.sin(frame.time * 0.55) * 0.014 * frame.sway;
      const u = leafMat.uniforms;
      u.uBacklight.value = frame.backlight;
      u.uSweep.value = frame.sweep;
      u.uSweepAmt.value = frame.sweepAmount;
      u.uCold.value = frame.cold;
      silkMat.uniforms.uEnergy.value = frame.silkEnergy;
      eggMat.opacity = 0.5 * frame.eggOpacity;
      egg.visible = frame.eggOpacity > 0.01;
    },
    setPalette(next) {
      const u = leafMat.uniforms;
      u.uDeep.value.set(next.leafDeep);
      u.uMid.value.set(next.leafMid);
      u.uVein.value.set(next.leafVein);
      u.uEdge.value.set(next.leafEdge);
      u.uWarm.value.set(next.leafWarm);
      silkMat.uniforms.uSilk.value.set(next.silk);
      eggMat.color.set(next.egg);
    },
    dispose() {
      leafGeo.dispose();
      leafMat.dispose();
      threadGeo.dispose();
      padGeo.dispose();
      silkMat.dispose();
      eggGeo.dispose();
      eggMat.dispose();
    },
  };
}
