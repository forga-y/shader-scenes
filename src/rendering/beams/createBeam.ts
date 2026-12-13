import * as THREE from 'three';

export interface BeamOptions {
  color?: number | string;
  radius?: number;
  opacity?: number;
  segments?: number;
  radialSegments?: number;
}

export interface PulseBeamOptions extends BeamOptions {
  pulseSpeed?: number;
  pulseWidth?: number;
}

export interface PulseBeamHandle {
  mesh: THREE.Mesh;
  setColor: (color: number | string) => void;
  update: (time: number, opacityScale?: number) => void;
}

/**
 * 发光丝线 / 轨道光环生成原语：
 * 将一组 3D 路径点平滑插值为 CatmullRom 曲线管道，并以 AdditiveBlending 叠加微光。
 */
export function createBeam(points: THREE.Vector3[], options: BeamOptions = {}): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(
    curve,
    options.segments ?? Math.max(24, points.length * 8),
    options.radius ?? 0.012,
    options.radialSegments ?? 5,
    false,
  );
  const material = new THREE.MeshBasicMaterial({
    color: options.color ?? 0x79e8e2,
    transparent: true,
    opacity: options.opacity ?? 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(geometry, material);
}

/**
 * 带流动光脉冲的 GLSL 能量丝带原语：
 * 沿曲线 UV.x 方向持续行进高光光包，两端自动羽化渐隐，适合极光丝线与全息能量束。
 */
export function createPulseBeam(
  points: THREE.Vector3[],
  options: PulseBeamOptions = {},
): PulseBeamHandle {
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(
    curve,
    options.segments ?? Math.max(36, points.length * 10),
    options.radius ?? 0.012,
    options.radialSegments ?? 5,
    false,
  );

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(options.color ?? 0x79e8e2) },
    uOpacity: { value: options.opacity ?? 0.65 },
    uPulseSpeed: { value: options.pulseSpeed ?? 0.4 },
    uPulseWidth: { value: options.pulseWidth ?? 0.16 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vBeamUv;
      void main() {
        vBeamUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPulseSpeed;
      uniform float uPulseWidth;
      varying vec2 vBeamUv;

      void main() {
        float u = vBeamUv.x;
        // 曲线首尾平滑羽化，消除截断硬边
        float endFade = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
        // 沿曲线流淌的周期能量光包
        float head = fract(uTime * uPulseSpeed);
        float dist = abs(u - head);
        dist = min(dist, 1.0 - dist);
        float pulse = exp(-pow(dist / max(0.02, uPulseWidth), 2.0));

        float alpha = endFade * uOpacity * (0.28 + pulse * 1.45);
        vec3 col = uColor * (0.85 + pulse * 1.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);

  return {
    mesh,
    setColor: (color: number | string) => {
      uniforms.uColor.value.set(color);
    },
    update: (time: number, opacityScale = 1) => {
      uniforms.uTime.value = time;
      uniforms.uOpacity.value = (options.opacity ?? 0.65) * opacityScale;
    },
  };
}
