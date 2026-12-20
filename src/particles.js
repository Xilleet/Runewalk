// ============================================================
// particles.js — атмосферные частицы на tsParticles
// ============================================================

const { tsParticles, loadBasic } = window;

let ready = false;
let currentMode = null;
let container = null;
let reqId = 0;

const PRESETS = {
  snow: {
    background: { opacity: 0 },
    fullScreen: { enable: false },
    fpsLimit: 60,
    particles: {
      number: { value: 55, density: { enable: true } },
      color: { value: ["#eef6ff", "#cfe3ff"] },
      shape: { type: "circle" },
      opacity: { value: { min: 0.25, max: 0.7 } },
      size: { value: { min: 1.5, max: 3.8 } },
      move: {
        enable: true,
        speed: 1.4,
        direction: "bottom",
        random: true,
        outModes: "out",
      },
    },
  },
  ash: {
    background: { opacity: 0 },
    fullScreen: { enable: false },
    fpsLimit: 60,
    particles: {
      number: { value: 26, density: { enable: true } },
      color: { value: ["#8c8578", "#5c5852", "#c78950"] },
      shape: { type: "circle" },
      opacity: { value: { min: 0.15, max: 0.45 } },
      size: { value: { min: 1, max: 2.6 } },
      move: {
        enable: true,
        speed: 0.7,
        direction: "bottom-right",
        random: true,
        outModes: "out",
      },
    },
  },
  sparks: {
    background: { opacity: 0 },
    fullScreen: { enable: false },
    fpsLimit: 60,
    particles: {
      number: { value: 45, density: { enable: true } },
      color: { value: ["#ffd35c", "#ff7b3b", "#e0483e"] },
      shape: { type: "circle" },
      opacity: { value: { min: 0.3, max: 0.85 } },
      size: { value: { min: 1, max: 3 } },
      move: {
        enable: true,
        speed: { min: 1.2, max: 2.8 },
        direction: "top",
        random: true,
        outModes: "out",
      },
    },
  },
  spores: {
    background: { opacity: 0 },
    fullScreen: { enable: false },
    fpsLimit: 60,
    particles: {
      number: { value: 28, density: { enable: true } },
      color: { value: ["#b6e67a", "#f2c96b"] },
      shape: { type: "circle" },
      opacity: { value: { min: 0.15, max: 0.55 } },
      size: { value: { min: 1.2, max: 2.5 } },
      move: {
        enable: true,
        speed: 0.45,
        direction: "none",
        random: true,
        outModes: "out",
      },
    },
  },
  leaves: {
    background: { opacity: 0 },
    fullScreen: { enable: false },
    fpsLimit: 60,
    particles: {
      number: { value: 34, density: { enable: true } },
      color: { value: ["#d96a2b", "#c93b2b", "#e8a838", "#a84420"] },
      shape: { type: "circle" },
      opacity: { value: { min: 0.35, max: 0.85 } },
      size: { value: { min: 2, max: 4.2 } },
      move: {
        enable: true,
        speed: { min: 0.7, max: 1.5 },
        direction: "bottom-right",
        random: true,
        outModes: "out",
      },
    },
  },
};

export async function setParticleMode(mode) {
  if (mode === currentMode) return;
  const myReq = ++reqId;
  try {
    if (!tsParticles || !loadBasic) return;
    if (!ready) {
      await loadBasic(tsParticles);
      ready = true;
    }
    if (myReq !== reqId) return;
    if (container) {
      container.destroy();
      container = null;
    }
    if (!mode || !PRESETS[mode]) {
      currentMode = mode;
      return;
    }
    const next = await tsParticles.load({
      id: "particles-layer",
      options: PRESETS[mode],
    });
    if (myReq !== reqId) {
      next?.destroy();
      return;
    }
    container = next;
    currentMode = mode;
  } catch {
    if (myReq === reqId) currentMode = null;
    /* если библиотека недоступна — игра спокойно работает без частиц */
  }
}
