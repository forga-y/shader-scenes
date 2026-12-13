import * as THREE from 'three';

export interface RibbonTrailsOptions {
  trailCount: number;
  segmentsPerTrail?: number;
  width?: number;
  headColor?: number | string;
  tailColor?: number | string;
  opacity?: number;
}

export interface RibbonTrailsHandle {
  mesh: THREE.Mesh;
  /**
   * 零 GC 原地更新全部丝带拖尾顶点：
   * sampler(trailIndex, segRatio 0..1 尾到头, outPos) 返回该点位置并由调用方返回整条拖尾可见度 (0..1)。
   */
  updateTrails: (
    sampler: (trailIndex: number, segRatio: number, outPos: THREE.Vector3) => number,
    activeCount?: number,
    widthScale?: number,
  ) => void;
  setColors: (headHex: number | string, tailHex: number | string) => void;
  setWidth: (width: number) => void;
}

const vertexShader = /* glsl */ `
  attribute vec3 aTangent;
  attribute float aSide;
  attribute float aProgress;
  attribute float aVisibility;

  uniform float uWidth;
  uniform float uWidthScale;

  varying float vProgress;
  varying float vSide;
  varying float vVisibility;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vec3 tangentWorld = normalize((modelMatrix * vec4(aTangent, 0.0)).xyz + vec3(1e-5));
    vec3 sideDir = normalize(cross(tangentWorld, viewDir) + vec3(0.0, 1e-5, 0.0));

    // 尾部细锐收尖，头部饱满并轻微向末梢收敛，呈现流动光带形态
    float taper = smoothstep(0.0, 0.85, aProgress) * (1.0 - smoothstep(0.92, 1.0, aProgress) * 0.35);
    float halfWidth = uWidth * uWidthScale * taper * aVisibility;

    vec3 extrudedWorld = worldPos.xyz + sideDir * (aSide * halfWidth);
    gl_Position = projectionMatrix * viewMatrix * vec4(extrudedWorld, 1.0);

    vProgress = aProgress;
    vSide = aSide;
    vVisibility = aVisibility;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uHeadColor;
  uniform vec3 uTailColor;
  uniform float uOpacity;

  varying float vProgress;
  varying float vSide;
  varying float vVisibility;

  void main() {
    if (vVisibility <= 0.004) discard;

    // 横向边缘高斯羽化，彻底消除多边形锯齿边
    float radial = abs(vSide);
    float edgeSoft = pow(max(0.0, 1.0 - radial), 1.55);

    // 纵向尾淡头亮能量分布
    float alongFade = pow(vProgress, 1.65);
    vec3 col = mix(uTailColor, uHeadColor, smoothstep(0.15, 0.95, vProgress));
    // 头部微高亮核，触发高阈值 Bloom
    col *= (0.75 + smoothstep(0.75, 1.0, vProgress) * 0.85);

    float alpha = edgeSoft * alongFade * vVisibility * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

/**
 * 体积丝带粒子拖尾原语（Volumetric Ribbon Trail Buffer）：
 * 突破 WebGL LineBasicMaterial 固定 1px 线宽限制，采用单次 Indexed Triangle-Strip 合批 +
 * 顶点着色器相机面向挤出（Billboarding），支持任意多段曲线拖尾与时间轴双向回溯。
 */
export function createParticleRibbonTrails(
  options: RibbonTrailsOptions,
): RibbonTrailsHandle {
  const trailCount = options.trailCount;
  const segs = Math.max(4, options.segmentsPerTrail ?? 14);
  const vertsPerTrail = segs * 2;
  const totalVerts = trailCount * vertsPerTrail;

  const positions = new Float32Array(totalVerts * 3);
  const tangents = new Float32Array(totalVerts * 3);
  const sides = new Float32Array(totalVerts);
  const progress = new Float32Array(totalVerts);
  const visibility = new Float32Array(totalVerts);

  const indicesPerTrail = (segs - 1) * 6;
  const indices = new Uint32Array(trailCount * indicesPerTrail);

  for (let t = 0; t < trailCount; t++) {
    const vBase = t * vertsPerTrail;
    const iBase = t * indicesPerTrail;
    for (let s = 0; s < segs; s++) {
      const ratio = s / (segs - 1);
      const vIdx = vBase + s * 2;
      sides[vIdx] = -1;
      sides[vIdx + 1] = 1;
      progress[vIdx] = ratio;
      progress[vIdx + 1] = ratio;

      if (s < segs - 1) {
        const quadIdx = iBase + s * 6;
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices[quadIdx] = a;
        indices[quadIdx + 1] = b;
        indices[quadIdx + 2] = c;
        indices[quadIdx + 3] = b;
        indices[quadIdx + 4] = d;
        indices[quadIdx + 5] = c;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const tanAttr = new THREE.BufferAttribute(tangents, 3);
  const visAttr = new THREE.BufferAttribute(visibility, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  tanAttr.setUsage(THREE.DynamicDrawUsage);
  visAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aTangent', tanAttr);
  geometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
  geometry.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
  geometry.setAttribute('aVisibility', visAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const uniforms = {
    uWidth: { value: options.width ?? 0.036 },
    uWidthScale: { value: 1.0 },
    uHeadColor: { value: new THREE.Color(options.headColor ?? 0xe0f2fe) },
    uTailColor: { value: new THREE.Color(options.tailColor ?? 0x38bdf8) },
    uOpacity: { value: options.opacity ?? 0.85 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'volumetric-particle-ribbon-trails';
  mesh.frustumCulled = false;

  // 预分配每段采样缓存，确保逐帧更新零堆分配
  const sampleBuf = Array.from({ length: segs }, () => new THREE.Vector3());
  const tmpTan = new THREE.Vector3();

  const updateTrails = (
    sampler: (trailIndex: number, segRatio: number, outPos: THREE.Vector3) => number,
    activeCount = trailCount,
    widthScale = 1.0,
  ) => {
    uniforms.uWidthScale.value = widthScale;

    for (let t = 0; t < trailCount; t++) {
      const vBase = t * vertsPerTrail;
      if (t >= activeCount) {
        for (let s = 0; s < segs; s++) {
          const vIdx = vBase + s * 2;
          visibility[vIdx] = 0;
          visibility[vIdx + 1] = 0;
        }
        continue;
      }

      let trailVis = 1.0;
      for (let s = 0; s < segs; s++) {
        const ratio = s / (segs - 1);
        const vis = sampler(t, ratio, sampleBuf[s]);
        if (s === segs - 1) trailVis = vis;
      }

      for (let s = 0; s < segs; s++) {
        const curr = sampleBuf[s];
        const prev = sampleBuf[Math.max(0, s - 1)];
        const next = sampleBuf[Math.min(segs - 1, s + 1)];
        tmpTan.subVectors(next, prev);
        if (tmpTan.lengthSq() < 1e-8) {
          tmpTan.set(0, 1, 0);
        }

        const vIdx = vBase + s * 2;
        const pIdx0 = vIdx * 3;
        const pIdx1 = (vIdx + 1) * 3;

        positions[pIdx0] = curr.x;
        positions[pIdx0 + 1] = curr.y;
        positions[pIdx0 + 2] = curr.z;
        positions[pIdx1] = curr.x;
        positions[pIdx1 + 1] = curr.y;
        positions[pIdx1 + 2] = curr.z;

        tangents[pIdx0] = tmpTan.x;
        tangents[pIdx0 + 1] = tmpTan.y;
        tangents[pIdx0 + 2] = tmpTan.z;
        tangents[pIdx1] = tmpTan.x;
        tangents[pIdx1 + 1] = tmpTan.y;
        tangents[pIdx1 + 2] = tmpTan.z;

        visibility[vIdx] = trailVis;
        visibility[vIdx + 1] = trailVis;
      }
    }

    posAttr.needsUpdate = true;
    tanAttr.needsUpdate = true;
    visAttr.needsUpdate = true;
  };

  return {
    mesh,
    updateTrails,
    setColors: (headHex, tailHex) => {
      uniforms.uHeadColor.value.set(headHex);
      uniforms.uTailColor.value.set(tailHex);
    },
    setWidth: (width) => {
      uniforms.uWidth.value = width;
    },
  };
}
