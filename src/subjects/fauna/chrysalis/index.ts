import * as THREE from 'three';
import { degToRad } from '../../../utils/math';
import { createChrysalisBackdrop, type ChrysalisBackdropFrame, type ChrysalisBackdropSubject } from './backdrop';
import { createChrysalisButterfly, type ChrysalisButterflyFrame, type ChrysalisButterflySubject } from './butterfly';
import {
  SHELL_CENTER,
  SHELL_TILT_DEG,
  SPECK_START,
  THORAX_LOCAL,
} from './geometry';
import { createChrysalisGrub, type ChrysalisGrubFrame, type ChrysalisGrubSubject } from './grub';
import type { ChrysalisPalette } from './palette';
import { createChrysalisShell, type ChrysalisShellFrame, type ChrysalisShellSubject } from './shell';
import { createChrysalisSpeck, type ChrysalisSpeckSubject } from './speck';

/**
 * 《化蛹》主体总装：同一枚蛹的「这一代」与「下一代」两套完整装配，共用一根壳根节点。
 *
 * 壳根：位置 (0, 1.45, 0)、倾角 8°；壳内一切都挂在它下面（壳、虫影、翅原基、成蝶、旧斑），
 * 于是「壳内」坐标即壳局部坐标。主装配演完（空壳坠落、蝶离画）后由后继装配接棒：
 * 新幼虫挂下 → 硬化 → 新蛹成形，姿态与开场逐项相同，保证 F1801 ≡ F0001。
 */
export interface ChrysalisPrimaryFrame {
  shell: ChrysalisShellFrame;
  grub: ChrysalisGrubFrame;
  primordia: { reveal: number; glow: number };
  butterfly: ChrysalisButterflyFrame;
  /** 空壳脱丝后的刚体运动（壳局部） */
  detach: { position: [number, number, number]; rotation: [number, number, number]; visible: boolean };
  /** 蛹体微摆（弧度，叠加在 8° 倾角上） */
  flutter: number;
}

export interface ChrysalisSuccessorFrame {
  visible: boolean;
  larva: ChrysalisGrubFrame;
  shell: ChrysalisShellFrame;
  grub: ChrysalisGrubFrame;
  primordia: { reveal: number; glow: number };
  speck: { glow: number; visible: boolean };
}

export interface ChrysalisSubjectFrame {
  time: number;
  primary: ChrysalisPrimaryFrame;
  successor: ChrysalisSuccessorFrame;
  backdrop: ChrysalisBackdropFrame;
}

export interface ChrysalisSubject {
  readonly object: THREE.Group;
  update(frame: ChrysalisSubjectFrame): void;
  setPalette(palette: ChrysalisPalette): void;
  dispose(): void;
}

export interface ChrysalisSubjectOptions {
  palette: ChrysalisPalette;
  /** 表面 → 主光方向（世界空间，已归一化） */
  lightDir: [number, number, number];
}

export function createChrysalisSubject(options: ChrysalisSubjectOptions): ChrysalisSubject {
  const { palette, lightDir } = options;
  const root = new THREE.Group();
  const shellRoot = new THREE.Group();
  shellRoot.position.set(...SHELL_CENTER);
  const baseTilt = degToRad(SHELL_TILT_DEG);
  shellRoot.rotation.z = baseTilt;
  root.add(shellRoot);

  const backdrop: ChrysalisBackdropSubject = createChrysalisBackdrop({ palette });
  root.add(backdrop.object);

  // ---- 这一代：壳 + 虫影（带 4 处翅原基）+ 成蝶（含旧斑）----
  const shellA: ChrysalisShellSubject = createChrysalisShell({ palette, lightDir });
  const grubA: ChrysalisGrubSubject = createChrysalisGrub({ palette, form: 'curled', primordia: true });
  const butterfly: ChrysalisButterflySubject = createChrysalisButterfly({ palette });
  shellRoot.add(shellA.object, grubA.object, butterfly.object);

  // ---- 下一代：J 形幼虫 + 新蛹（壳 / 虫影 / 翅原基 / 旧斑）----
  const successorGroup = new THREE.Group();
  shellRoot.add(successorGroup);
  const larvaB: ChrysalisGrubSubject = createChrysalisGrub({ palette, form: 'larva' });
  const shellB: ChrysalisShellSubject = createChrysalisShell({ palette, lightDir });
  const grubB: ChrysalisGrubSubject = createChrysalisGrub({ palette, form: 'curled', primordia: true });
  const speckB: ChrysalisSpeckSubject = createChrysalisSpeck({ palette });
  speckB.setPosition(...SPECK_START);
  successorGroup.add(larvaB.object, shellB.object, grubB.object, speckB.object);

  const detachPos = new THREE.Vector3();
  const detachRot = new THREE.Euler();

  return {
    object: root,
    update(frame) {
      const p = frame.primary;
      shellRoot.rotation.z = baseTilt + p.flutter;

      shellA.setVisible(p.detach.visible);
      shellA.update(p.shell);
      detachPos.set(...p.detach.position);
      detachRot.set(...p.detach.rotation);
      shellA.setDetach(detachPos, detachRot);

      grubA.update(p.grub);
      grubA.setPrimordia(p.primordia.reveal, p.primordia.glow);
      butterfly.update(p.butterfly);

      const s = frame.successor;
      successorGroup.visible = s.visible;
      if (s.visible) {
        larvaB.update(s.larva);
        shellB.update(s.shell);
        grubB.update(s.grub);
        grubB.setPrimordia(s.primordia.reveal, s.primordia.glow);
        speckB.setGlow(s.speck.glow);
        speckB.setVisible(s.speck.visible);
      }

      backdrop.update(frame.backdrop);
    },
    setPalette(next) {
      backdrop.setPalette(next);
      shellA.setPalette(next);
      shellB.setPalette(next);
      grubA.setPalette(next);
      grubB.setPalette(next);
      larvaB.setPalette(next);
      butterfly.setPalette(next);
      speckB.setPalette(next);
    },
    dispose() {
      backdrop.dispose();
      shellA.dispose();
      shellB.dispose();
      grubA.dispose();
      grubB.dispose();
      larvaB.dispose();
      butterfly.dispose();
      speckB.dispose();
    },
  };
}

export { THORAX_LOCAL };
export type { ChrysalisPalette } from './palette';
export { DEFAULT_CHRYSALIS_PALETTE } from './palette';
export { buildCellSlots, eyespotFoldedLocal, foldWingPoint, EYESPOT_LOCAL } from './wings';
export {
  EGG_POS,
  LEAF_Z,
  SHELL_CENTER,
  SHELL_TILT_DEG,
  SILK_PAD,
  SPECK_START,
  THORAX_LOCAL as CHRYSALIS_THORAX_LOCAL,
  buildGrubGeometry,
  grubSpine,
  shellRadius,
  shellTopWorld,
} from './geometry';
export type { ChrysalisGrubFrame, GrubForm } from './grub';
export type { ChrysalisShellFrame } from './shell';
export type { ChrysalisBackdropFrame } from './backdrop';
export type { ChrysalisButterflyFrame } from './butterfly';
