import * as THREE from 'three';

/**
 * 夜石台（星屑琉璃瓶的地面）：一块薄砚石，不是展台。
 *
 * 它只负责两件事：让瓶真正落在某个地方；把瓶里的光以一圈很软的冷蓝焦散
 * 还给地面。旧版是一块厚 0.16 的圆柱 —— 近景里读成博物馆展台，亮白顶沿
 * 与均匀灰面抢走了瓶子的戏。新版顶面 y = 0、总厚 0.055、边缘倒角，
 * 侧边沉入夜色；顶面只有随 pressure 呼吸的径向光池，没有硬边、没有靶环。
 */

const PLINTH_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, 0.0],
  [0.96, 0.0],
  [0.99, -0.003],
  [1.012, -0.009],
  [1.02, -0.018],
  [1.02, -0.039],
  [1.012, -0.048],
  [0.99, -0.054],
  [0.0, -0.055],
];

const VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDirW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uStone;
  uniform vec3 uLight;
  uniform float uPressure;
  uniform float uEcho;

  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  varying vec3 vLocal;

  void main() {
    vec3 n = normalize(vNormalW);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vViewDirW);
    float ndv = clamp(dot(n, v), 0.0, 1.0);

    // 顶面 / 侧边：侧边更暗，沉进夜色；倒角只留极淡冷边
    float top = smoothstep(0.6, 0.9, n.y);
    float r = length(vLocal.xz);

    // 顶面要"看得见但不抢戏"：近黑青灰里留一点可辨的石面，侧边继续沉进夜色
    vec3 col = uStone * (1.30 + 0.50 * ndv);
    col *= 0.94 + 0.06 * sin(r * 150.0);  // 极弱同心石纹，不做靶环
    col *= mix(0.42, 1.0, top);

    // 瓶脚焦散：顶面径向软光池，跟着压力与回响呼吸
    float caustic = exp(-r * r * 3.2) * (0.25 + 0.75 * uPressure) * (1.0 + 0.3 * uEcho);
    col += uLight * caustic * top * (0.35 + 0.65 * ndv);

    col += uLight * pow(1.0 - ndv, 3.0) * (1.0 - top) * 0.12;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface StarBottlePlinthState {
  /** 光核压力 0..1.3，决定瓶脚焦散亮度 */
  pressure: number;
  /** 回响 0..1.2，焦散再亮一档 */
  echo: number;
}

export interface StarBottlePlinth {
  object: THREE.Mesh;
  update(state: StarBottlePlinthState): void;
  applyPalette(palette: Partial<{ stone: string; light: string }>): void;
  dispose(): void;
}

export function createStarBottlePlinth(options: {
  stone?: string;
  light?: string;
  name?: string;
} = {}): StarBottlePlinth {
  const uniforms = {
    uStone: { value: new THREE.Color(options.stone ?? '#10151c') },
    uLight: { value: new THREE.Color(options.light ?? '#4d86b8') },
    uPressure: { value: 0.35 },
    uEcho: { value: 0 },
  };
  const geometry = new THREE.LatheGeometry(
    PLINTH_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
    96,
  );
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = options.name ?? 'star-bottle-plinth';
  mesh.renderOrder = 0;

  return {
    object: mesh,
    update(state) {
      uniforms.uPressure.value = Math.max(0, Math.min(1.3, state.pressure));
      uniforms.uEcho.value = Math.max(0, Math.min(1.2, state.echo));
    },
    applyPalette(palette) {
      if (palette.stone) uniforms.uStone.value.set(palette.stone);
      if (palette.light) uniforms.uLight.value.set(palette.light);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
