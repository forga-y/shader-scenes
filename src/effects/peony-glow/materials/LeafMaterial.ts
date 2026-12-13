import * as THREE from 'three';
import { createSeededRandom, randRange } from '../../../utils/random';
import {
  canvasToTexture,
  createHeightField,
  createTextureDisposer,
  heightFieldToNormalCanvas,
} from '../../../sources/procedural/botanical';

export interface PeonyLeafTextures {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface LeafLightRig {
  keyDirection: THREE.Vector3;
  rimDirection: THREE.Vector3;
  keyColor: THREE.Color;
  rimColor: THREE.Color;
}

/**
 * 牡丹叶片程序化贴图：
 * 以主脉 + 侧脉高度场生成法线，并叠加低饱和的叶绿素色差。
 * 贴图管线复用 `botanical/heightFieldTextures`，这里只负责绘制叶脉形态。
 */
export function createPeonyLeafTextures(maxAnisotropy = 4): PeonyLeafTextures {
  const size = 512;
  const rng = createSeededRandom(718204);

  const field = createHeightField(size, 122);
  const hCtx = field.ctx;

  // 低幅度细胞/叶面起伏，避免法线完全平直
  for (let i = 0; i < 900; i++) {
    const x = randRange(rng, 0, size);
    const y = randRange(rng, 0, size);
    const r = randRange(rng, 1, 5);
    hCtx.fillStyle =
      rng() > 0.5
        ? `rgba(150,150,150,${randRange(rng, 0.02, 0.07)})`
        : `rgba(95,95,95,${randRange(rng, 0.02, 0.06)})`;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();
  }

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  if (!cCtx) throw new Error('无法创建叶片色图画布。');

  // 沿叶长（画布自下而上 = v 0→1）的叶绿素渐变：
  // 叶基深、叶身饱和、叶尖略浅。整片纯色是“剪纸感”的主要来源之一。
  //
  // 冷夜色偏移：夜景下叶绿素反射的光谱被冷主光主导，
  // 纯正绿（#174a29 一类）会在蓝色光池前显得像塑料，
  // 因此整体压明度、向蓝绿（teal）方向偏移，让叶片沉进暗部只留冷边。
  const bodyGradient = cCtx.createLinearGradient(0, size, 0, 0);
  bodyGradient.addColorStop(0, '#061a15');
  bodyGradient.addColorStop(0.35, '#0b2b21');
  bodyGradient.addColorStop(0.75, '#123a2b');
  bodyGradient.addColorStop(1, '#194634');
  cCtx.fillStyle = bodyGradient;
  cCtx.fillRect(0, 0, size, size);

  // 低频叶绿素斑驳，打破均匀色块
  for (let i = 0; i < 60; i++) {
    const x = randRange(rng, 0, size);
    const y = randRange(rng, 0, size);
    const r = randRange(rng, 26, 90);
    const blot = cCtx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng() > 0.45;
    blot.addColorStop(0, dark ? 'rgba(4, 18, 14, 0.2)' : 'rgba(40, 96, 78, 0.14)');
    blot.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cCtx.fillStyle = blot;
    cCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const drawVein = (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    controlX: number,
    controlY: number,
    width: number,
    alpha: number,
    color: string,
  ) => {
    hCtx.strokeStyle = `rgba(230,230,230,${alpha})`;
    hCtx.lineWidth = width;
    hCtx.beginPath();
    hCtx.moveTo(startX, startY);
    hCtx.quadraticCurveTo(controlX, controlY, endX, endY);
    hCtx.stroke();

    cCtx.strokeStyle = color;
    cCtx.lineWidth = width;
    cCtx.beginPath();
    cCtx.moveTo(startX, startY);
    cCtx.quadraticCurveTo(controlX, controlY, endX, endY);
    cCtx.stroke();
  };

  // 从叶基向叶尖的主脉
  drawVein(
    size * 0.5,
    size + 10,
    size * 0.5,
    -4,
    size * 0.5 + 10,
    size * 0.56,
    5.0,
    0.85,
    'rgba(92, 142, 128, 0.68)',
  );

  // 7 对侧脉，向叶尖方向斜向展开
  for (let i = 0; i < 7; i++) {
    const v = 0.12 + i * 0.115;
    const startY = size - v * size;
    const length = size * (0.24 - i * 0.017);
    const side = i % 2 === 0 ? 1 : -1;
    const startX = size * 0.5;
    const endX = size * 0.5 + side * length;
    const endY = startY - length * 0.52;
    const controlX = size * 0.5 + side * length * 0.42;
    const controlY = startY - length * 0.08;
    drawVein(
      startX,
      startY,
      endX,
      endY,
      controlX,
      controlY,
      2.4 - i * 0.16,
      0.52 - i * 0.04,
      `rgba(88, 138, 126, ${0.44 - i * 0.03})`,
    );

    // 二级细脉
    for (let j = 0; j < 2; j++) {
      const t = 0.46 + j * 0.25;
      const branchX = startX + (endX - startX) * t;
      const branchY = startY + (endY - startY) * t;
      const branchSide = j % 2 === 0 ? -side : side;
      drawVein(
        branchX,
        branchY,
        branchX + branchSide * length * 0.22,
        branchY - length * 0.2,
        branchX + branchSide * length * 0.1,
        branchY - length * 0.04,
        1.2,
        0.34,
        'rgba(84, 134, 124, 0.30)',
      );
    }
  }

  // 叶缘略浅：边缘细胞层更薄、叶绿素更少
  const margin = cCtx.createLinearGradient(0, 0, size, 0);
  margin.addColorStop(0, 'rgba(70, 120, 116, 0.18)');
  margin.addColorStop(0.2, 'rgba(70, 120, 116, 0)');
  margin.addColorStop(0.8, 'rgba(70, 120, 116, 0)');
  margin.addColorStop(1, 'rgba(70, 120, 116, 0.18)');
  cCtx.fillStyle = margin;
  cCtx.fillRect(0, 0, size, size);

  const colorMap = canvasToTexture(colorCanvas, {
    colorSpace: THREE.SRGBColorSpace,
    anisotropy: maxAnisotropy,
  });
  const normalMap = canvasToTexture(heightFieldToNormalCanvas(field, { strength: 3.0 }), {
    colorSpace: THREE.NoColorSpace,
    anisotropy: maxAnisotropy,
  });

  return {
    colorMap,
    normalMap,
    dispose: createTextureDisposer([colorMap, normalMap]),
  };
}

/**
 * 叶片材质。
 *
 * 叶片与花瓣的关键差别：叶片是**薄而不透光**的，
 * 逆光时应该整体压暗、只在薄缘透出一点绿，而不是像花瓣那样整片发光。
 */
export function createPeonyLeafMaterial(
  textures: PeonyLeafTextures,
  lights: LeafLightRig,
  isSoftwareGl: boolean,
): THREE.MeshPhysicalMaterial {
  const uniforms = {
    uKeyLightDir: { value: lights.keyDirection },
    uRimLightDir: { value: lights.rimDirection },
    uKeyLightColor: { value: lights.keyColor },
    uRimLightColor: { value: lights.rimColor },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.colorMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(isSoftwareGl ? 0.55 : 1.0, isSoftwareGl ? 0.55 : 1.0),
    roughness: isSoftwareGl ? 0.68 : 0.58,
    metalness: 0.0,
    // sheen 过强会在叶面上盖一层灰绿雾，把叶绿素层次抹平
    sheen: 0.08,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#2a5f58'),
    // 叶片在夜景下主要被冷主光/轮廓光统治，环境反射很容易带暖色
    // 破坏蓝调氛围，因此把 envMapIntensity 压到极低，并关闭清漆层。
    envMapIntensity: 0.08,
    clearcoat: 0.0,
    clearcoatRoughness: 0.6,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });

  material.customProgramCacheKey = () => 'botanical-leaf-translucency-v4';

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `
      varying vec3 vLeafWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vLeafWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `,
    );

    shader.fragmentShader =
      `
      uniform vec3 uKeyLightDir;
      uniform vec3 uRimLightDir;
      uniform vec3 uKeyLightColor;
      uniform vec3 uRimLightColor;
      varying vec3 vLeafWorldPos;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      vec3 leafNormal = inverseTransformDirection(normal, viewMatrix);
      vec3 leafViewDir = normalize(cameraPosition - vLeafWorldPos);
      vec3 leafPigment = diffuseColor.rgb;

      // 叶片透光：光从背面穿过时只透出被叶绿素染色的暗绿
      // 冷夜里透出的不是叶绿，而是偏青的“月光绿”，强度压低避免叶片自发光。
      vec3 leafTint = leafPigment * vec3(0.82, 1.0, 1.06);
      vec3 keyH = normalize(uKeyLightDir + leafNormal * 0.5);
      vec3 rimH = normalize(uRimLightDir + leafNormal * 0.4);
      float keyThrough = pow(clamp(dot(leafViewDir, -keyH), 0.0, 1.0), 3.0);
      float rimThrough = pow(clamp(dot(leafViewDir, -rimH), 0.0, 1.0), 2.4);
      vec3 leafTransmit =
        uKeyLightColor * keyThrough * 0.05 + uRimLightColor * rimThrough * 0.115;

      // 薄缘略亮，模拟叶缘细胞层更薄
      float leafEdge = smoothstep(0.62, 1.0, abs(vMapUv.x * 2.0 - 1.0));

      totalEmissiveRadiance += leafTint * leafTransmit * (0.55 + 0.45 * leafEdge);
      `,
    );
  };

  return material;
}
