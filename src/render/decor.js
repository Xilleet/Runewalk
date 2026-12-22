// ============================================================
// render/decor.js — «художники» декора тайлов и их реестр.
// Все функции чистые: рисуют только через переданный ctx,
// состояние не трогают — поэтому вынесены из MapRenderer.
//
// Реестр TERRAIN_DECOR — таблица диспетчеризации: drawCell зовёт
// decorFn(renderer, ctx, sp, rs, jitter) через словарь, и новая
// зона означает новые записи здесь (при необходимости — в новом
// файле-«паке»), а не правку drawCell.
// ============================================================

// ---------- утилиты ----------
export function hash2(q, r) {
  let h = (q * 374761393 + r * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(Math.min(255, ((n >> 16) & 255) * f));
  const g = Math.round(Math.min(255, ((n >> 8) & 255) * f));
  const b = Math.round(Math.min(255, (n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

export function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x,
      yi = pts[i].y,
      xj = pts[j].x,
      yj = pts[j].y;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

// ---------- художники ----------
export function drawPine(ctx, x, y, h) {
  ctx.fillStyle = "#3a2b1a";
  ctx.fillRect(x - h * 0.06, y - h * 0.16, h * 0.12, h * 0.18);
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + h * 0.34, y - h * 0.32);
  ctx.lineTo(x - h * 0.34, y - h * 0.32);
  ctx.closePath();
  ctx.fillStyle = "#275030";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.72);
  ctx.lineTo(x + h * 0.4, y - h * 0.1);
  ctx.lineTo(x - h * 0.4, y - h * 0.1);
  ctx.closePath();
  ctx.fillStyle = "#1d3f25";
  ctx.fill();
}

export function drawPeak(ctx, zoom, sp, rs, jitter) {
  const px = sp.x + (jitter - 0.5) * rs * 0.2;
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs * 0.95);
  ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
  ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
  ctx.closePath();
  ctx.fillStyle = "#7d7970";
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = Math.max(1, zoom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs * 0.95);
  ctx.lineTo(px + rs * 0.17, sp.y - rs * 0.6);
  ctx.lineTo(px - rs * 0.17, sp.y - rs * 0.6);
  ctx.closePath();
  ctx.fillStyle = "#eceef0";
  ctx.fill();
}

export function drawDeadTree(ctx, x, y, h) {
  ctx.strokeStyle = "#221826";
  ctx.lineWidth = Math.max(1.5, h * 0.08);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h * 0.75);
  ctx.moveTo(x, y - h * 0.48);
  ctx.lineTo(x - h * 0.26, y - h * 0.72);
  ctx.moveTo(x, y - h * 0.56);
  ctx.lineTo(x + h * 0.24, y - h * 0.8);
  ctx.stroke();
}

export function drawAutumnTree(ctx, x, y, h, jitter) {
  ctx.fillStyle = "#3d2618";
  ctx.fillRect(x - h * 0.07, y - h * 0.38, h * 0.14, h * 0.4);
  const palette =
    jitter > 0.66
      ? ["#a82f24", "#d95b2b"]
      : jitter > 0.33
        ? ["#c96420", "#eb9e34"]
        : ["#b87d1e", "#f0c24c"];
  ctx.fillStyle = palette[0];
  ctx.beginPath();
  ctx.arc(x, y - h * 0.6, h * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette[1];
  ctx.beginPath();
  ctx.arc(x - h * 0.12, y - h * 0.68, h * 0.24, 0, Math.PI * 2);
  ctx.fill();
}

export function drawAutumnPeak(ctx, zoom, sp, rs, jitter) {
  const px = sp.x + (jitter - 0.5) * rs * 0.2;
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs * 0.95);
  ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
  ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
  ctx.closePath();
  ctx.fillStyle = "#6e5044";
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = Math.max(1, zoom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs * 0.95);
  ctx.lineTo(px + rs * 0.18, sp.y - rs * 0.58);
  ctx.lineTo(px - rs * 0.18, sp.y - rs * 0.58);
  ctx.closePath();
  ctx.fillStyle = "#d9c2a3";
  ctx.fill();
}

export function drawObsidianPeak(ctx, zoom, sp, rs, jitter) {
  const px = sp.x + (jitter - 0.5) * rs * 0.2;
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs);
  ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
  ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
  ctx.closePath();
  ctx.fillStyle = "#2d2838";
  ctx.fill();
  ctx.strokeStyle = "#6c4875";
  ctx.lineWidth = Math.max(1, zoom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs);
  ctx.lineTo(px + rs * 0.08, sp.y - rs * 0.35);
  ctx.strokeStyle = "rgba(215, 85, 110, 0.75)";
  ctx.stroke();
}

export function drawSnowPine(ctx, x, y, h) {
  ctx.fillStyle = "#362b26";
  ctx.fillRect(x - h * 0.06, y - h * 0.16, h * 0.12, h * 0.18);
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + h * 0.34, y - h * 0.32);
  ctx.lineTo(x - h * 0.34, y - h * 0.32);
  ctx.closePath();
  ctx.fillStyle = "#2b4b59";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.72);
  ctx.lineTo(x + h * 0.4, y - h * 0.1);
  ctx.lineTo(x - h * 0.4, y - h * 0.1);
  ctx.closePath();
  ctx.fillStyle = "#213c47";
  ctx.fill();
  // Снежная шапка на верхушке
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + h * 0.18, y - h * 0.62);
  ctx.lineTo(x - h * 0.18, y - h * 0.62);
  ctx.closePath();
  ctx.fillStyle = "#dce8f2";
  ctx.fill();
}

export function drawIcePeak(ctx, zoom, sp, rs, jitter) {
  const px = sp.x + (jitter - 0.5) * rs * 0.2;
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs);
  ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
  ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
  ctx.closePath();
  ctx.fillStyle = "#5a718a";
  ctx.fill();
  ctx.strokeStyle = "rgba(180, 220, 245, 0.35)";
  ctx.lineWidth = Math.max(1, zoom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px, sp.y - rs);
  ctx.lineTo(px + rs * 0.22, sp.y - rs * 0.48);
  ctx.lineTo(px - rs * 0.22, sp.y - rs * 0.48);
  ctx.closePath();
  ctx.fillStyle = "#e6f2fa";
  ctx.fill();
}

export function drawHighPeak(ctx, zoom, sp, rs, jitter, bodyColor, capColor) {
  const px = sp.x + (jitter - 0.5) * rs * 0.16;
  const h = rs * 1.38;
  // Задний отрог
  ctx.beginPath();
  ctx.moveTo(px + rs * 0.24, sp.y - h * 0.72);
  ctx.lineTo(px + rs * 0.58, sp.y + rs * 0.16);
  ctx.lineTo(px - rs * 0.1, sp.y + rs * 0.16);
  ctx.closePath();
  ctx.fillStyle = shadeColor(bodyColor, 0.78);
  ctx.fill();
  // Главный острый пик
  ctx.beginPath();
  ctx.moveTo(px - rs * 0.08, sp.y - h);
  ctx.lineTo(px + rs * 0.44, sp.y + rs * 0.18);
  ctx.lineTo(px - rs * 0.56, sp.y + rs * 0.18);
  ctx.closePath();
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = Math.max(1, 1.2 * zoom);
  ctx.stroke();
  // Гребень / шапка
  ctx.beginPath();
  ctx.moveTo(px - rs * 0.08, sp.y - h);
  ctx.lineTo(px + rs * 0.14, sp.y - h * 0.48);
  ctx.lineTo(px - rs * 0.25, sp.y - h * 0.54);
  ctx.closePath();
  ctx.fillStyle = capColor;
  ctx.fill();
}

// ---------- реестр декораций по id ландшафта ----------
// (неизвестный ландшафт просто рисуется без декора).
// drawCell вызывает decorFn(renderer, ctx, sp, rs, jitter).
export const TERRAIN_DECOR = {
  forest: (_r, ctx, sp, rs, j) => {
    drawPine(
      ctx,
      sp.x - rs * 0.32 + j * rs * 0.12,
      sp.y + rs * 0.02,
      rs * 0.95,
    );
    drawPine(ctx, sp.x + rs * 0.3, sp.y + rs * 0.24, rs * 0.68);
  },
  autumn_forest: (_r, ctx, sp, rs, j) => {
    drawAutumnTree(
      ctx,
      sp.x - rs * 0.3 + j * rs * 0.12,
      sp.y + rs * 0.04,
      rs * 0.9,
      j,
    );
    drawAutumnTree(
      ctx,
      sp.x + rs * 0.28,
      sp.y + rs * 0.24,
      rs * 0.66,
      (j + 0.37) % 1,
    );
  },
  autumn_mountain: (r, ctx, sp, rs, j) =>
    drawAutumnPeak(ctx, r.zoom, sp, rs, j),
  autumn_swamp: (r, ctx, sp, rs) => {
    ctx.globalAlpha = 0.9;
    ctx.font = `${Math.round(rs * 0.48)}px serif`;
    ctx.fillText("🍄", sp.x + rs * 0.2, sp.y - rs * 0.12);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(225, 130, 50, 0.65)";
    ctx.beginPath();
    ctx.arc(sp.x - rs * 0.22, sp.y + rs * 0.04, 2.2 * r.zoom, 0, Math.PI * 2);
    ctx.fill();
  },
  autumn_plains: (_r, ctx, sp, rs, j) => {
    if (j <= 0.38) return;
    ctx.fillStyle =
      j > 0.7 ? "rgba(215, 100, 42, 0.55)" : "rgba(232, 175, 62, 0.55)";
    ctx.beginPath();
    ctx.arc(
      sp.x + (j - 0.68) * rs * 0.8,
      sp.y + rs * 0.04,
      2 * _r.zoom,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  },
  deadwood: (_r, ctx, sp, rs, j) => {
    drawDeadTree(
      ctx,
      sp.x - rs * 0.28 + j * rs * 0.12,
      sp.y + rs * 0.04,
      rs * 0.85,
    );
    drawDeadTree(ctx, sp.x + rs * 0.28, sp.y + rs * 0.22, rs * 0.62);
  },
  mountain: (r, ctx, sp, rs, j) => drawPeak(ctx, r.zoom, sp, rs, j),
  obsidian: (r, ctx, sp, rs, j) => drawObsidianPeak(ctx, r.zoom, sp, rs, j),
  swamp: (_r, ctx, sp, rs) => {
    ctx.globalAlpha = 0.9;
    ctx.font = `${Math.round(rs * 0.5)}px serif`;
    ctx.fillText("🍄", sp.x + rs * 0.2, sp.y - rs * 0.12);
    ctx.globalAlpha = 1;
  },
  blight: (_r, ctx, sp, rs) => {
    ctx.fillStyle = "rgba(180, 110, 235, 0.75)";
    ctx.beginPath();
    ctx.arc(sp.x - rs * 0.18, sp.y - rs * 0.04, rs * 0.11, 0, Math.PI * 2);
    ctx.arc(sp.x + rs * 0.22, sp.y + rs * 0.1, rs * 0.08, 0, Math.PI * 2);
    ctx.fill();
  },
  ash: (r, ctx, sp, rs, j) => {
    if (j <= 0.45) return;
    ctx.fillStyle = "rgba(235, 105, 65, 0.45)";
    ctx.beginPath();
    ctx.arc(sp.x + (j - 0.7) * rs * 0.7, sp.y, 1.8 * r.zoom, 0, Math.PI * 2);
    ctx.fill();
  },
  snow_forest: (_r, ctx, sp, rs, j) => {
    drawSnowPine(
      ctx,
      sp.x - rs * 0.32 + j * rs * 0.12,
      sp.y + rs * 0.02,
      rs * 0.95,
    );
    drawSnowPine(ctx, sp.x + rs * 0.3, sp.y + rs * 0.24, rs * 0.68);
  },
  snow_mountain: (r, ctx, sp, rs, j) => drawIcePeak(ctx, r.zoom, sp, rs, j),
  peaks: (r, ctx, sp, rs, j) =>
    drawHighPeak(ctx, r.zoom, sp, rs, j, "#5c5952", "#d6d9dc"),
  autumn_peaks: (r, ctx, sp, rs, j) =>
    drawHighPeak(ctx, r.zoom, sp, rs, j, "#593b2f", "#ccb193"),
  obsidian_peaks: (r, ctx, sp, rs, j) =>
    drawHighPeak(ctx, r.zoom, sp, rs, j, "#252030", "#7c477f"),
  snow_peaks: (r, ctx, sp, rs, j) =>
    drawHighPeak(ctx, r.zoom, sp, rs, j, "#475c73", "#e8f3fc"),
  frozen_lake: (r, ctx, sp, rs) => {
    ctx.strokeStyle = "rgba(220, 240, 255, 0.38)";
    ctx.lineWidth = Math.max(1, 1.1 * r.zoom);
    ctx.beginPath();
    ctx.moveTo(sp.x - rs * 0.28, sp.y - rs * 0.06);
    ctx.lineTo(sp.x - rs * 0.02, sp.y + rs * 0.04);
    ctx.lineTo(sp.x + rs * 0.24, sp.y - rs * 0.04);
    ctx.moveTo(sp.x - rs * 0.02, sp.y + rs * 0.04);
    ctx.lineTo(sp.x + rs * 0.12, sp.y + rs * 0.18);
    ctx.stroke();
  },
  snow_plains: (_r, ctx, sp, rs, j) => {
    if (j <= 0.42) return;
    ctx.fillStyle = "rgba(235, 245, 255, 0.45)";
    ctx.beginPath();
    ctx.ellipse(
      sp.x + (j - 0.7) * rs * 0.75,
      sp.y + rs * 0.02,
      rs * 0.18,
      rs * 0.07,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  },
};
