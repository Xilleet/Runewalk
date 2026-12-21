// ============================================================
// weatherFx.js — независимый Canvas2D-слой осадков и тумана.
// Работает поверх карты и наружных боёв одновременно с particles.js.
// ============================================================

const wfx = {
  cv: null,
  ctx: null,
  raf: 0,
  mode: null, // null | "rain_light" | "rain_heavy" | "fog" | "snow"
  w: 0,
  h: 0,
  dpr: 1,
  drops: [],
  lastTime: 0,
};

function wfxSeedParticles() {
  wfx.drops = [];
  if (!wfx.mode || !wfx.w || !wfx.h) return;

  if (wfx.mode === "rain_light" || wfx.mode === "rain_heavy") {
    const count = wfx.mode === "rain_heavy" ? 130 : 52;
    for (let i = 0; i < count; i++) {
      wfx.drops.push({
        x: Math.random() * (wfx.w + 180) - 90,
        y: Math.random() * wfx.h,
        len: (wfx.mode === "rain_heavy" ? 18 : 12) + Math.random() * 14,
        spd: (wfx.mode === "rain_heavy" ? 680 : 470) + Math.random() * 200,
        alpha: (wfx.mode === "rain_heavy" ? 0.24 : 0.16) + Math.random() * 0.22,
      });
    }
  } else if (wfx.mode === "fog") {
    for (let i = 0; i < 8; i++) {
      wfx.drops.push({
        x: Math.random() * wfx.w,
        y: (i / 8) * wfx.h + Math.random() * (wfx.h * 0.12),
        rx: 180 + Math.random() * 220,
        ry: 55 + Math.random() * 55,
        spd: 14 + Math.random() * 16,
        alpha: 0.05 + Math.random() * 0.055,
      });
    }
  } else if (wfx.mode === "snow") {
    for (let i = 0; i < 42; i++) {
      wfx.drops.push({
        x: Math.random() * wfx.w,
        y: Math.random() * wfx.h,
        r: 1.4 + Math.random() * 2.4,
        spd: 42 + Math.random() * 48,
        drift: 16 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.28 + Math.random() * 0.42,
      });
    }
  }
}

function wfxResize() {
  if (!wfx.cv) return;
  wfx.dpr = Math.min(2, window.devicePixelRatio || 1);
  wfx.w = Math.max(1, window.innerWidth);
  wfx.h = Math.max(1, window.innerHeight);
  wfx.cv.width = Math.round(wfx.w * wfx.dpr);
  wfx.cv.height = Math.round(wfx.h * wfx.dpr);
  wfxSeedParticles();
}

function wfxFrame(now) {
  if (!wfx.mode || !wfx.ctx) {
    wfx.raf = 0;
    return;
  }
  const dt = Math.min(
    0.05,
    Math.max(0.001, (now - wfx.lastTime) / 1000 || 0.016),
  );
  wfx.lastTime = now;

  const c = wfx.ctx;
  c.setTransform(wfx.dpr, 0, 0, wfx.dpr, 0, 0);
  c.clearRect(0, 0, wfx.w, wfx.h);

  if (wfx.mode === "rain_light" || wfx.mode === "rain_heavy") {
    const slope = wfx.mode === "rain_heavy" ? 0.28 : 0.2;
    c.lineWidth = wfx.mode === "rain_heavy" ? 1.4 : 1.0;
    c.lineCap = "round";
    for (const d of wfx.drops) {
      d.x -= d.spd * slope * dt;
      d.y += d.spd * dt;
      if (d.y > wfx.h + d.len || d.x < -120) {
        d.x = Math.random() * (wfx.w + 180);
        d.y = -d.len - Math.random() * 60;
      }
      c.strokeStyle = `rgba(176, 210, 240, ${d.alpha.toFixed(3)})`;
      c.beginPath();
      c.moveTo(d.x, d.y);
      c.lineTo(d.x + d.len * slope, d.y - d.len);
      c.stroke();
    }
  } else if (wfx.mode === "fog") {
    for (const d of wfx.drops) {
      d.x += d.spd * dt;
      if (d.x - d.rx > wfx.w) d.x = -d.rx;
      const g = c.createRadialGradient(d.x, d.y, 10, d.x, d.y, d.rx);
      g.addColorStop(0, `rgba(205, 218, 232, ${d.alpha.toFixed(3)})`);
      g.addColorStop(1, "rgba(205, 218, 232, 0)");
      c.save();
      c.translate(d.x, d.y);
      c.scale(1, d.ry / d.rx);
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, d.rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  } else if (wfx.mode === "snow") {
    for (const d of wfx.drops) {
      d.phase += dt * 1.4;
      d.x += (d.drift + Math.sin(d.phase) * 14) * dt;
      d.y += d.spd * dt;
      if (d.y > wfx.h + 8) {
        d.y = -8;
        d.x = Math.random() * wfx.w;
      }
      if (d.x > wfx.w + 10) d.x = -10;
      c.fillStyle = `rgba(232, 244, 255, ${d.alpha.toFixed(3)})`;
      c.beginPath();
      c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      c.fill();
    }
  }

  wfx.raf = requestAnimationFrame(wfxFrame);
}

export function mountWeatherFx(canvasEl) {
  wfx.cv = canvasEl;
  if (!wfx.cv) return;
  wfx.ctx = wfx.cv.getContext("2d");
  wfxResize();
  window.addEventListener("resize", wfxResize);
}

export function setWeatherFxMode(weather) {
  let next = null;
  if (weather?.type === "rain") {
    next = weather.intensity === "heavy" ? "rain_heavy" : "rain_light";
  } else if (weather?.type === "fog") {
    next = "fog";
  } else if (weather?.type === "snow") {
    next = "snow";
  }

  if (next === wfx.mode) return;
  wfx.mode = next;

  if (!wfx.mode) {
    if (wfx.raf) {
      cancelAnimationFrame(wfx.raf);
      wfx.raf = 0;
    }
    if (wfx.ctx) {
      wfx.ctx.setTransform(wfx.dpr, 0, 0, wfx.dpr, 0, 0);
      wfx.ctx.clearRect(0, 0, wfx.w, wfx.h);
    }
    wfx.drops = [];
    return;
  }

  wfxSeedParticles();
  if (!wfx.raf) {
    wfx.lastTime = performance.now();
    wfx.raf = requestAnimationFrame(wfxFrame);
  }
}
