import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBeam } from '../../rendering/beams/createBeam';
import { createStarField } from '../../rendering/particles/createStarField';
import { createVascularPetalGeometry } from '../../sources/procedural/createVascularPetalGeometry';
import type {
  EffectContext,
  EffectModule,
  EffectParamValue,
  EffectTimelineSpec,
  TimelineSnapshot,
} from '../../types/effect';
import { TAU, easeInOutCubic, easeOutCubic, lerp, phaseBell } from '../../utils/math';
import { createSeededRandom } from '../../utils/random';
import { VESPER_CAMERA_PRESETS, VESPER_PALETTES, type VesperPaletteSpec } from './config';

const VESPER_TIMELINE_SPEC: EffectTimelineSpec = {
  duration: 12,
  phases: [
    { id: 'bloom', label: '暮光初绽', start: 0.0, end: 0.3 },
    { id: 'pulse', label: '息脉微颤', start: 0.3, end: 0.7 },
    { id: 'charge', label: '维管充能', start: 0.7, end: 0.88 },
    { id: 'fold', label: '夜息回环', start: 0.88, end: 1.0 },
  ],
};

interface VesperPetalRecord {
  group: THREE.Group;
  ringIndex: number;
  baseAngle: number;
  phase: number;
  initialScale: number;
  material: THREE.MeshPhysicalMaterial;
  veinMaterial: THREE.MeshBasicMaterial | null;
}

function addVascularVeins(
  parent: THREE.Group,
  length: number,
  color: number,
  opacity: number,
  count = 2,
): THREE.MeshBasicMaterial | null {
  const geometries: THREE.BufferGeometry[] = [];
  const center: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const u = i / 8;
    center.push(
      new THREE.Vector3(0, length * u, 0.065 + Math.sin(Math.PI * u) * 0.43 - u * 0.22),
    );
  }
  geometries.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(center), 24, 0.0065, 3, false));

  for (let side = 0; side < count; side += 1) {
    const u = 0.28 + side * 0.22;
    for (const sign of [-1, 1]) {
      const w = Math.sin(Math.PI * u) * (0.13 + 0.34 * u);
      const z = 0.05 + Math.sin(Math.PI * u) * 0.42 - u * 0.22;
      const points = [
        new THREE.Vector3(0, length * (u - 0.06), z),
        new THREE.Vector3(sign * w * 0.48, length * (u + 0.04), z + 0.045),
        new THREE.Vector3(sign * w * 0.95, length * (u + 0.13), z + 0.025),
      ];
      geometries.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, 0.004, 3, false));
    }
  }

  const merged = mergeGeometries(geometries, false);
  geometries.forEach((geometry) => geometry.dispose());
  if (!merged) return null;

  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  parent.add(new THREE.Mesh(merged, mat));
  return mat;
}

/**
 * 暮光绽放（Vesper Bloom）：
 * 融合程序化脉络花瓣、CatmullRom 发光管状叶脉、实例化黄金花药、
 * 纤细花茎叶片与 760 颗花粉微粒的夜开植物雕塑。
 */
export class VesperBloomEffect implements EffectModule {
  public readonly id = 'vesper-bloom';

  private context: EffectContext | null = null;
  private root: THREE.Group | null = null;
  private backHalo: THREE.Group | null = null;
  private stamenGroup: THREE.Group | null = null;
  private centerMesh: THREE.Mesh | null = null;
  private pollenMat: THREE.PointsMaterial | null = null;
  private pollenPoints: THREE.Points | null = null;
  private keyLight: THREE.PointLight | null = null;
  private rimLight: THREE.PointLight | null = null;
  private petals: VesperPetalRecord[] = [];

  private activePalette: VesperPaletteSpec = VESPER_PALETTES[0];
  private motionAmplitude = 0.65;
  private lightEnergy = 0.85;
  private bloomOpenness = 1.0;
  private motionFactor = 1.0;

  public init(context: EffectContext): void {
    this.context = context;
    this.motionFactor = context.reducedMotion ? 0.25 : 1.0;

    const root = new THREE.Group();
    root.name = 'vesper-bloom-procedural-flower';
    this.root = root;

    root.add(createStarField(850, 17, 37));
    root.add(new THREE.AmbientLight(0x8096b6, 0.85));

    this.keyLight = new THREE.PointLight(this.activePalette.keyLightColor, 24, 13, 2);
    this.keyLight.position.set(-2.5, 1.2, 4.2);
    root.add(this.keyLight);

    this.rimLight = new THREE.PointLight(this.activePalette.rimLightColor, 18, 11, 2);
    this.rimLight.position.set(3.0, -1.5, 1.8);
    root.add(this.rimLight);

    // 背景轨道光环
    const backHalo = new THREE.Group();
    backHalo.position.z = -0.9;
    this.backHalo = backHalo;
    root.add(backHalo);

    [3.15, 3.55, 4.05].forEach((radius, ringIndex) => {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= 100; i += 1) {
        const angle = (i / 100) * Math.PI * 2;
        points.push(
          new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.92, 0),
        );
      }
      backHalo.add(
        createBeam(points, {
          color: ringIndex === 1 ? 0x4a8f9d : 0x8a70bc,
          radius: 0.005,
          opacity: 0.15,
          segments: 120,
          radialSegments: 3,
        }),
      );
    });

    // 三层同心脉络花瓣轮
    this.petals = [];
    const ringConfigs = [
      { count: 9, length: 2.7, scale: 1.0, z: 0.0, color: this.activePalette.ringColors[0], hue: 0.0 },
      { count: 11, length: 2.25, scale: 0.88, z: 0.15, color: this.activePalette.ringColors[1], hue: 0.8 },
      { count: 13, length: 1.78, scale: 0.76, z: 0.3, color: this.activePalette.ringColors[2], hue: 1.5 },
    ];

    ringConfigs.forEach((config, ringIndex) => {
      for (let i = 0; i < config.count; i += 1) {
        const baseAngle = (i / config.count) * Math.PI * 2 + ringIndex * 0.19;
        const petalGroup = new THREE.Group();
        petalGroup.position.z = config.z;
        petalGroup.rotation.z = baseAngle;
        petalGroup.rotation.x = (ringIndex - 1) * 0.045;

        const geometry = createVascularPetalGeometry(config.length, config.hue + i * 0.13);
        const material = new THREE.MeshPhysicalMaterial({
          color: config.color,
          vertexColors: true,
          emissive: config.color,
          emissiveIntensity: 0.32,
          roughness: 0.25,
          metalness: 0.18,
          clearcoat: 1,
          clearcoatRoughness: 0.2,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        });

        petalGroup.add(new THREE.Mesh(geometry, material));
        const veinMaterial = addVascularVeins(
          petalGroup,
          config.length,
          ringIndex === 0 ? this.activePalette.veinColorA : this.activePalette.veinColorB,
          0.33,
          2,
        );
        root.add(petalGroup);

        this.petals.push({
          group: petalGroup,
          ringIndex,
          baseAngle,
          phase: i * 0.63 + ringIndex,
          initialScale: config.scale,
          material,
          veinMaterial,
        });
      }
    });

    // 纤细花茎与两片半透明叶片
    root.add(
      createBeam(
        [
          new THREE.Vector3(0, -0.22, -0.34),
          new THREE.Vector3(0.06, -1.25, -0.32),
          new THREE.Vector3(-0.04, -2.45, -0.28),
          new THREE.Vector3(0.08, -4.05, -0.38),
        ],
        { color: 0x4bba9e, radius: 0.025, opacity: 0.72, segments: 64, radialSegments: 5 },
      ),
    );

    const leafMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x8fb9a4,
      vertexColors: true,
      emissive: 0x174d48,
      emissiveIntensity: 0.48,
      roughness: 0.31,
      metalness: 0.08,
      clearcoat: 0.8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });

    [
      { x: 0.02, y: -1.45, angle: -1.08, scale: 0.72 },
      { x: -0.02, y: -2.4, angle: 1.18, scale: 0.62 },
    ].forEach((leaf, index) => {
      const leafGroup = new THREE.Group();
      leafGroup.position.set(leaf.x, leaf.y, -0.25 - index * 0.04);
      leafGroup.rotation.z = leaf.angle;
      leafGroup.scale.setScalar(leaf.scale);
      leafGroup.add(new THREE.Mesh(createVascularPetalGeometry(1.7, index * 0.7), leafMaterial));
      addVascularVeins(leafGroup, 1.7, 0x78d1ad, 0.28, 1);
      root.add(leafGroup);
    });

    // 中心花托与 38 根实例化花蕊
    this.centerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 36, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0xb97c68,
        emissive: 0x8c4c37,
        emissiveIntensity: 0.95,
        roughness: 0.28,
        metalness: 0.24,
        clearcoat: 1,
      }),
    );
    this.centerMesh.position.z = 0.53;
    this.centerMesh.scale.set(1, 0.93, 0.46);
    root.add(this.centerMesh);

    const random = createSeededRandom(78);
    const stamenGroup = new THREE.Group();
    stamenGroup.position.z = 0.56;
    this.stamenGroup = stamenGroup;
    root.add(stamenGroup);

    const stamenGeometries: THREE.BufferGeometry[] = [];
    const stamenBeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      38,
    );
    const beadTransform = new THREE.Object3D();

    for (let i = 0; i < 38; i += 1) {
      const angle = (i / 38) * Math.PI * 2 + random() * 0.14;
      const radius = 0.16 + random() * 0.34;
      const end = new THREE.Vector3(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        0.18 + random() * 0.32,
      );
      const mid = new THREE.Vector3(end.x * 0.52, end.y * 0.52, end.z * 0.65);
      const filament = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), mid, end]),
        10,
        0.0085,
        4,
        false,
      );
      const vCount = filament.getAttribute('position').count;
      const filamentColors = new Float32Array(vCount * 3);
      const filamentColor = new THREE.Color(i % 3 === 0 ? 0xf2c98a : 0x76dcd1);
      for (let v = 0; v < vCount; v += 1) {
        filamentColors[v * 3] = filamentColor.r;
        filamentColors[v * 3 + 1] = filamentColor.g;
        filamentColors[v * 3 + 2] = filamentColor.b;
      }
      filament.setAttribute('color', new THREE.BufferAttribute(filamentColors, 3));
      stamenGeometries.push(filament);

      beadTransform.position.copy(end);
      beadTransform.scale.setScalar(0.035 + random() * 0.018);
      beadTransform.updateMatrix();
      stamenBeads.setMatrixAt(i, beadTransform.matrix);
      stamenBeads.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xffd08a : 0x9af4e8));
    }

    const mergedStamens = mergeGeometries(stamenGeometries, false);
    stamenGeometries.forEach((g) => g.dispose());
    if (mergedStamens) {
      stamenGroup.add(
        new THREE.Mesh(
          mergedStamens,
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            vertexColors: true,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
    }
    stamenBeads.instanceMatrix.needsUpdate = true;
    if (stamenBeads.instanceColor) stamenBeads.instanceColor.needsUpdate = true;
    stamenBeads.computeBoundingSphere();
    stamenGroup.add(stamenBeads);

    // 花周飘浮花粉微粒场
    const pollenCount = 760;
    const pollenPositions = new Float32Array(pollenCount * 3);
    const pollenColors = new Float32Array(pollenCount * 3);
    for (let i = 0; i < pollenCount; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 0.7 + Math.pow(random(), 0.7) * 3.3;
      pollenPositions[i * 3] = Math.cos(angle) * radius;
      pollenPositions[i * 3 + 1] = Math.sin(angle) * radius * 0.9;
      pollenPositions[i * 3 + 2] = -0.1 + random() * 1.7;
      pollenColors[i * 3] = 0.47 + random() * 0.43;
      pollenColors[i * 3 + 1] = 0.55 + random() * 0.39;
      pollenColors[i * 3 + 2] = 0.68 + random() * 0.3;
    }
    const pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
    pollenGeo.setAttribute('color', new THREE.BufferAttribute(pollenColors, 3));
    pollenGeo.computeBoundingSphere();

    this.pollenMat = new THREE.PointsMaterial({
      size: 0.032,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.pollenPoints = new THREE.Points(pollenGeo, this.pollenMat);
    root.add(this.pollenPoints);

    context.scene.add(root);
    context.disposables.trackObject(root);

    context.setBloom({
      enabled: true,
      strength: 0.78,
      radius: 0.6,
      threshold: 0.58,
    });
    context.setExposure(1.06);
  }

  public getTimelineSpec(): EffectTimelineSpec {
    return VESPER_TIMELINE_SPEC;
  }

  public update(elapsed: number, _delta: number, timeline?: TimelineSnapshot): void {
    if (!this.root || !this.backHalo || !this.stamenGroup || !this.pollenPoints) return;

    const progress = timeline ? timeline.progress : (elapsed % 12) / 12;
    const isLoop = timeline ? timeline.loop : true;
    const m = this.motionAmplitude * this.motionFactor;

    // 让原本一次性播放的 3.6 秒开花过程变为时间轴可拖拽/重播/循环的四幕曲线
    let introOpen = 1.0;
    if (progress < 0.3) {
      introOpen = easeOutCubic(progress / 0.3);
    } else if (isLoop && progress > 0.88) {
      introOpen = lerp(1.0, 0.14, easeInOutCubic((progress - 0.88) / 0.12));
    }

    const open = introOpen * this.bloomOpenness;
    const charge = phaseBell(progress, 0.7, 0.88);
    const cycleAngle = progress * TAU;

    for (const p of this.petals) {
      const breath = 1 + Math.sin(cycleAngle * 2 + p.phase) * 0.02 * m;
      p.group.scale.set(
        p.initialScale,
        p.initialScale * (0.16 + open * 0.84) * breath,
        p.initialScale,
      );
      p.group.rotation.z = p.baseAngle + Math.sin(cycleAngle + p.phase) * 0.015 * m;
      p.group.rotation.x = Math.cos(cycleAngle + p.phase) * 0.02 * m;
      p.material.emissiveIntensity = 0.25 + (0.16 + charge * 0.22) * this.lightEnergy;
      if (p.veinMaterial) {
        p.veinMaterial.opacity = (0.48 + open * 0.38 + charge * 0.24) * Math.min(1.25, this.lightEnergy);
      }
    }

    this.root.rotation.z = Math.sin(cycleAngle) * 0.028 * m;
    this.root.rotation.y = Math.cos(cycleAngle) * 0.04 * m;
    this.backHalo.rotation.z = -cycleAngle * 0.12 * m;
    this.stamenGroup.rotation.z = Math.sin(cycleAngle * 2) * 0.025 * m;
    this.pollenPoints.rotation.z = cycleAngle * 0.08 * m;

    if (this.pollenMat) {
      this.pollenMat.opacity =
        (0.42 + Math.sin(cycleAngle * 3) * 0.1 + charge * 0.22) * this.lightEnergy;
    }
    if (this.centerMesh) {
      (this.centerMesh.material as THREE.MeshPhysicalMaterial).emissiveIntensity =
        0.65 + (0.35 + Math.sin(cycleAngle * 4) * 0.12 + charge * 0.55) * this.lightEnergy;
    }
  }

  public setParam(key: string, value: EffectParamValue): void {
    if (typeof value !== 'number') return;
    switch (key) {
      case 'motionAmplitude':
        this.motionAmplitude = value;
        break;
      case 'lightEnergy':
        this.lightEnergy = value;
        break;
      case 'bloomOpenness':
        this.bloomOpenness = value;
        break;
      case 'bloomStrength':
        this.context?.setBloom({ strength: value });
        break;
    }
  }

  public applyPalette(paletteId: string): void {
    const found = VESPER_PALETTES.find((p) => p.id === paletteId);
    if (!found) return;
    this.activePalette = found;

    for (const p of this.petals) {
      const hex = found.ringColors[p.ringIndex] ?? found.ringColors[0];
      p.material.color.setHex(hex);
      p.material.emissive.setHex(hex);
      p.veinMaterial?.color.setHex(p.ringIndex === 0 ? found.veinColorA : found.veinColorB);
    }
    this.keyLight?.color.setHex(found.keyLightColor);
    this.rimLight?.color.setHex(found.rimLightColor);
  }

  public getCameraPresets() {
    return VESPER_CAMERA_PRESETS;
  }

  public dispose(): void {
    if (this.context && this.root) {
      this.context.scene.remove(this.root);
    }
    this.root = null;
    this.backHalo = null;
    this.stamenGroup = null;
    this.centerMesh = null;
    this.pollenMat = null;
    this.pollenPoints = null;
    this.keyLight = null;
    this.rimLight = null;
    this.petals = [];
    this.context = null;
  }
}

export function createVesperBloomEffect(): EffectModule {
  return new VesperBloomEffect();
}
