// ============================================================
// shaderOverlay.js — WebGL-шейдер живого тумана и марева на OGL
// ============================================================

const { Renderer, Program, Mesh, Triangle } = window.ogl || {};

export function mountFogShader(canvas, getConfig) {
  if (!canvas || !Renderer) return () => {};
  try {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const renderer = new Renderer({
      canvas,
      alpha: true,
      premultipliedAlpha: false,
      dpr,
    });
    const gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);

    const resize = () => {
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      renderer.setSize(w, h);
    };
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);
    else window.addEventListener("resize", resize);
    resize();

    const program = new Program(gl, {
      transparent: true,
      depthTest: false,
      vertex: /* glsl */ `
        attribute vec2 position;
        varying vec2 vUv;
        void main() {
          vUv = position * 0.5 + 0.5;
          gl_Position = vec4(position, 0.0, 1.0);
        }
      `,
      fragment: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uStrength;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 uv = vUv * 3.4;
          float n1 = noise(uv + vec2(uTime * 0.07, -uTime * 0.04));
          float n2 = noise(uv * 2.1 - vec2(uTime * 0.11, uTime * 0.06));
          float n = n1 * 0.62 + n2 * 0.38;
          float edge = smoothstep(0.18, 0.85, distance(vUv, vec2(0.5)));
          float alpha = n * uStrength * (0.35 + edge * 1.15);
          vec3 col = mix(uColorA, uColorB, edge * 0.7 + n2 * 0.3);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0.2 },
        uColorA: { value: [0.16, 0.24, 0.34] },
        uColorB: { value: [0.22, 0.3, 0.38] },
      },
    });

    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
    let raf = 0;

    const update = (t) => {
      if (getConfig) {
        const cfg = getConfig();
        if (cfg) {
          const cur = program.uniforms.uStrength.value;
          program.uniforms.uStrength.value = cur + (cfg.strength - cur) * 0.05;
          program.uniforms.uColorA.value = cfg.a;
          program.uniforms.uColorB.value = cfg.b;
        }
      }
      program.uniforms.uTime.value = t * 0.001;
      renderer.render({ scene: mesh });
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", resize);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  } catch {
    return () => {};
  }
}
