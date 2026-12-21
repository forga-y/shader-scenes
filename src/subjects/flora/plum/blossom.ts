import * as THREE from 'three';
import {
  createPetalGeometryFromProfile,
  createPetalProfile,
} from '../../../sources/procedural/botanical/petalProfile';
import { createSeededRandom, randRange } from '../../../utils/random';

/**
 * 一朵梅花的合并几何（单位花，半径约 1.0；实例按 size 缩放）。
 *
 * 花朝向 +Z（花轴），五瓣圆瓣绕 Z 均布，瓣略内扣成浅杯。
 * 每片花瓣的顶点保留**花瓣局部坐标**（`aLocal`）与旋转参数（`aRot = (θ, 倾角抖动, 是否花瓣)`），
 * 由顶点着色器按每朵花的含苞度 `aOpen` 实时旋转——这样 108 朵花共用一份几何，
 * 却能各自开合、各自落花。
 *
 * `aPart`：0 花瓣 / 1 花萼与花托 / 2 蕊丝 / 3 花药。
 */

export const PLUM_PETAL_CLAW_OFFSET = 0.1;
export const PLUM_PETAL_OPEN_TILT = 0.44;
export const PLUM_PETAL_CLOSED_TILT = 1.32;

const PETAL_PROFILE = createPetalProfile({
  width: 0.98,
  length: 0.94,
  clawWidth: 0.24,
  bellyPosition: 0.62,
  bellySharpness: 0.62,
  apexTaper: 0.3,
  shoulder: 0.24,
  shoulderPower: 2.3,
  notchCount: 0,
  notchDepth: 0,
  marginWave: 0.012,
  marginWaveFreq: 1.2,
  asymmetry: 0.03,
  cupDepth: 0.2,
  cupBias: 0.25,
  edgeCurl: 0.1,
  tipRecurve: 0.03,
  ruffleAmp: 0.008,
  ruffleFreq: 1.4,
  twist: 0.02,
  phase: 0,
});

const SEPAL_PROFILE = createPetalProfile({
  width: 0.54,
  length: 0.52,
  clawWidth: 0.32,
  bellyPosition: 0.5,
  bellySharpness: 0.7,
  apexTaper: 0.45,
  shoulder: 0.1,
  shoulderPower: 2.0,
  notchCount: 0,
  notchDepth: 0,
  marginWave: 0,
  marginWaveFreq: 1,
  asymmetry: 0,
  cupDepth: 0.12,
  cupBias: 0.2,
  edgeCurl: 0.06,
  tipRecurve: 0.1,
  ruffleAmp: 0,
  ruffleFreq: 1,
  twist: 0,
  phase: 0,
});

class BlossomBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private locals: number[] = [];
  private rots: number[] = [];
  private parts: number[] = [];
  private indices: number[] = [];

  private pushVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    part: number,
  ): number {
    const index = this.positions.length / 3;
    this.positions.push(px, py, pz);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.locals.push(lx, ly, lz);
    this.rots.push(rx, ry, rz);
    this.parts.push(part);
    return index;
  }

  /** 花瓣：保留局部坐标，由着色器按含苞度旋转 */
  pushPetal(geo: THREE.BufferGeometry, theta: number, tiltJitter: number): void {
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const index = geo.getIndex();
    const base = this.positions.length / 3;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      this.pushVertex(
        x,
        y,
        z,
        nrm.getX(i),
        nrm.getY(i),
        nrm.getZ(i),
        uv.getX(i),
        uv.getY(i),
        x,
        y,
        z,
        theta,
        tiltJitter,
        1,
        0,
      );
    }
    if (index) {
      for (let i = 0; i < index.count; i += 1) this.indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i += 1) this.indices.push(base + i);
    }
  }

  /** 静态部件：已变换到花坐标系（花萼、花托、蕊丝、花药） */
  pushStatic(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, part: number): void {
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const index = geo.getIndex();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const base = this.positions.length / 3;
    for (let i = 0; i < pos.count; i += 1) {
      p.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(matrix);
      n.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).applyMatrix3(normalMatrix).normalize();
      const u = uv ? uv.getX(i) : 0.5;
      const v = uv ? uv.getY(i) : 0.5;
      this.pushVertex(p.x, p.y, p.z, n.x, n.y, n.z, u, v, p.x, p.y, p.z, 0, 0, 0, part);
    }
    if (index) {
      for (let i = 0; i < index.count; i += 1) this.indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i += 1) this.indices.push(base + i);
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('aLocal', new THREE.Float32BufferAttribute(this.locals, 3));
    geometry.setAttribute('aRot', new THREE.Float32BufferAttribute(this.rots, 3));
    geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(this.parts, 1));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** 细丝/小棱柱：沿一条二次贝塞尔曲线生成 3 边细管 */
function createFilamentGeometry(
  from: THREE.Vector3,
  control: THREE.Vector3,
  to: THREE.Vector3,
  radiusBase: number,
  radiusTip: number,
): THREE.BufferGeometry {
  const rings = 4;
  const sides = 3;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i <= rings; i += 1) {
    const u = i / rings;
    const inv = 1 - u;
    p.set(
      inv * inv * from.x + 2 * inv * u * control.x + u * u * to.x,
      inv * inv * from.y + 2 * inv * u * control.y + u * u * to.y,
      inv * inv * from.z + 2 * inv * u * control.z + u * u * to.z,
    );
    // 切线
    t.set(
      2 * inv * (control.x - from.x) + 2 * u * (to.x - control.x),
      2 * inv * (control.y - from.y) + 2 * u * (to.y - control.y),
      2 * inv * (control.z - from.z) + 2 * u * (to.z - control.z),
    ).normalize();
    if (i === 0) {
      n.crossVectors(t, up);
      if (n.lengthSq() < 1e-4) n.set(1, 0, 0);
      n.normalize();
    } else {
      n.subVectors(prev, t.clone().multiplyScalar(prev.dot(t)));
      if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
      n.normalize();
    }
    b.crossVectors(t, n).normalize();
    prev.copy(n);
    const radius = THREE.MathUtils.lerp(radiusBase, radiusTip, u);
    for (let j = 0; j <= sides; j += 1) {
      const angle = (j / sides) * Math.PI * 2;
      offset.copy(n).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
      positions.push(p.x + offset.x * radius, p.y + offset.y * radius, p.z + offset.z * radius);
      normals.push(offset.x, offset.y, offset.z);
      uvs.push(u, j / sides);
    }
  }
  for (let i = 1; i <= rings; i += 1) {
    for (let j = 1; j <= sides; j += 1) {
      const a = (sides + 1) * (i - 1) + (j - 1);
      const b2 = (sides + 1) * i + (j - 1);
      const c = (sides + 1) * i + j;
      const d = (sides + 1) * (i - 1) + j;
      indices.push(a, b2, d, b2, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * 构建一朵梅花的合并几何。
 * 尺寸约定：花瓣长 ≈ 0.94、瓣宽 ≈ 0.98、花冠半径 ≈ 1.04；实例 size 取 0.085–0.112。
 */
export function createPlumBlossomGeometry(): THREE.BufferGeometry {
  const rng = createSeededRandom(20260708);
  const builder = new BlossomBuilder();

  // ---- 五瓣圆瓣 ----
  const petalGeo = createPetalGeometryFromProfile(PETAL_PROFILE, {
    uSegments: 10,
    vSegments: 12,
    thickness: 0,
  });
  for (let p = 0; p < 5; p += 1) {
    const theta = (p / 5) * Math.PI * 2 + (p % 2 === 0 ? 0.05 : -0.05);
    const tiltJitter = (p - 2) * 0.02;
    builder.pushPetal(petalGeo, theta, tiltJitter);
  }
  petalGeo.dispose();

  // ---- 五枚花萼：在花瓣背后，向后反卷 ----
  const sepalGeo = createPetalGeometryFromProfile(SEPAL_PROFILE, {
    uSegments: 6,
    vSegments: 7,
    thickness: 0,
  });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let s = 0; s < 5; s += 1) {
    const theta = ((s + 0.5) / 5) * Math.PI * 2;
    e.set(-0.62, 0, theta, 'ZXY');
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(0, 0, -0.02), q, new THREE.Vector3(1, 1, 1));
    const local = new THREE.Matrix4().makeTranslation(0, 0.075, -0.03);
    builder.pushStatic(sepalGeo, m.clone().multiply(local), 1);
  }
  sepalGeo.dispose();

  // ---- 花托 ----
  const receptacle = new THREE.SphereGeometry(0.115, 10, 7);
  receptacle.scale(1, 1, 0.58);
  receptacle.translate(0, 0, 0.015);
  builder.pushStatic(receptacle, new THREE.Matrix4(), 1);
  receptacle.dispose();

  // ---- 一圈暖金蕊丝 + 小花药 ----
  const filamentCount = 15;
  const antherGeo = new THREE.SphereGeometry(0.048, 6, 4);
  antherGeo.scale(1, 1, 0.82);
  for (let s = 0; s < filamentCount; s += 1) {
    const ang = s * 2.399963 + 0.35;
    const spread = randRange(rng, 0.24, 0.68);
    const len = randRange(rng, 0.34, 0.56);
    const baseR = 0.055;
    const from = new THREE.Vector3(Math.cos(ang) * baseR, Math.sin(ang) * baseR, 0.03);
    const to = new THREE.Vector3(
      from.x + Math.cos(ang) * spread * len * 0.82,
      from.y + Math.sin(ang) * spread * len * 0.82,
      0.05 + len * (0.92 - spread * 0.32),
    );
    const control = new THREE.Vector3(
      (from.x + to.x) * 0.5 + Math.cos(ang) * 0.02,
      (from.y + to.y) * 0.5 + Math.sin(ang) * 0.02,
      (from.z + to.z) * 0.5 + 0.03,
    );
    const filament = createFilamentGeometry(from, control, to, 0.011, 0.0065);
    builder.pushStatic(filament, new THREE.Matrix4(), 2);
    filament.dispose();

    const dir = to.clone().sub(control).normalize();
    const antherPos = to.clone().addScaledVector(dir, 0.035);
    const antherMatrix = new THREE.Matrix4().makeTranslation(antherPos.x, antherPos.y, antherPos.z);
    builder.pushStatic(antherGeo, antherMatrix, 3);
  }
  antherGeo.dispose();

  return builder.build();
}
