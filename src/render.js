// ============================================================
// render.js — 2.5D карта на Canvas2D без библиотек.
// Приёмы: экструзия гексов в призмы (top face + боковые грани),
// painter's algorithm (сортировка по глубине), billboard-спрайты,
// подъём тайла под курсором, прыжки фишки, блики на воде.
// Наклон камеры — константа TILT, высоты тайлов — TILE_HEIGHTS.
// ============================================================

import { hexKey, hexToPixel, hexDist } from "./hex.js";
import { TERRAINS, POI_META, TILE_HEIGHTS, POI_HEIGHT_BONUS } from "./data.js";
import { dayPhase, visionRadius } from "./state.js";
import { patrolMood } from "./patrols.js";

const TINT_TARGETS = {
  day: { r: 0, g: 0, b: 0, a: 0 },
  dawn: { r: 255, g: 150, b: 90, a: 0.08 },
  dusk: { r: 220, g: 100, b: 70, a: 0.14 },
  night: { r: 10, g: 18, b: 45, a: 0.38 },
};

const TILT = 0.62; // сжатие Y = наклон камеры (1 = вид сверху, 0.5 = сильнее наклон)
// Высоты тайлов и POI — в content/terrains.js (TILE_HEIGHTS, POI_HEIGHT_BONUS).
const HOVER_LIFT = 7; // подъём тайла под курсором, px

// Реестр декораций по id ландшафта (неизвестный ландшафт просто рисуется без декора).
const TERRAIN_DECOR = {
  forest: (r, _ctx, sp, rs, j) => {
    r.drawPine(sp.x - rs * 0.32 + j * rs * 0.12, sp.y + rs * 0.02, rs * 0.95);
    r.drawPine(sp.x + rs * 0.3, sp.y + rs * 0.24, rs * 0.68);
  },
  autumn_forest: (r, _ctx, sp, rs, j) => {
    r.drawAutumnTree(
      sp.x - rs * 0.3 + j * rs * 0.12,
      sp.y + rs * 0.04,
      rs * 0.9,
      j,
    );
    r.drawAutumnTree(
      sp.x + rs * 0.28,
      sp.y + rs * 0.24,
      rs * 0.66,
      (j + 0.37) % 1,
    );
  },
  autumn_mountain: (r, _ctx, sp, rs, j) => r.drawAutumnPeak(sp, rs, j),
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
  deadwood: (r, _ctx, sp, rs, j) => {
    r.drawDeadTree(
      sp.x - rs * 0.28 + j * rs * 0.12,
      sp.y + rs * 0.04,
      rs * 0.85,
    );
    r.drawDeadTree(sp.x + rs * 0.28, sp.y + rs * 0.22, rs * 0.62);
  },
  mountain: (r, _ctx, sp, rs, j) => r.drawPeak(sp, rs, j),
  obsidian: (r, _ctx, sp, rs, j) => r.drawObsidianPeak(sp, rs, j),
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
  snow_forest: (r, _ctx, sp, rs, j) => {
    r.drawSnowPine(
      sp.x - rs * 0.32 + j * rs * 0.12,
      sp.y + rs * 0.02,
      rs * 0.95,
    );
    r.drawSnowPine(sp.x + rs * 0.3, sp.y + rs * 0.24, rs * 0.68);
  },
  snow_mountain: (r, _ctx, sp, rs, j) => r.drawIcePeak(sp, rs, j),
  peaks: (r, _ctx, sp, rs, j) =>
    r.drawHighPeak(sp, rs, j, "#5c5952", "#d6d9dc"),
  autumn_peaks: (r, _ctx, sp, rs, j) =>
    r.drawHighPeak(sp, rs, j, "#593b2f", "#ccb193"),
  obsidian_peaks: (r, _ctx, sp, rs, j) =>
    r.drawHighPeak(sp, rs, j, "#252030", "#7c477f"),
  snow_peaks: (r, _ctx, sp, rs, j) =>
    r.drawHighPeak(sp, rs, j, "#475c73", "#e8f3fc"),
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

function hash2(q, r) {
  let h = (q * 374761393 + r * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(Math.min(255, ((n >> 16) & 255) * f));
  const g = Math.round(Math.min(255, ((n >> 8) & 255) * f));
  const b = Math.round(Math.min(255, (n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function pointInPoly(px, py, pts) {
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

export class MapRenderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.game = game;
    this.size = 36;
    this.zoom = 1;
    this.camera = { x: 0, y: 0 };
    this.hoverKey = null;
    this.drag = null;
    this.dpr = Math.max(1, window.devicePixelRatio || 1);
    this.lifts = new Map(); // анимация подъёма тайлов
    this._orderFor = null; // кэш порядка отрисовки
    this._order = [];
    this._tint = { r: 0, g: 0, b: 0, a: 0 };
    this.partyAnim = null; // плавная позиция фишки
    this.patrolAnims = new Map(); // плавные позиции патрулей (id -> { x, y })
    this.centerOnParty();
    this.bindInput();
    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", () => this.resize());
    }
    const loop = (t) => {
      this.draw(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.w = Math.max(50, rect.width);
    this.h = Math.max(50, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  centerOnParty() {
    const p = this.game.state.pos;
    const px = hexToPixel(p.q, p.r, this.size);
    const ground = this.game.state.map.cells.get(hexKey(p.q, p.r));
    this.camera.x = px.x;
    this.camera.y = px.y;
    this.partyAnim = {
      x: px.x,
      y: px.y,
      z: ground ? this.tileElev(ground) : 9,
    };
    this.hoverKey = null;
    this.lifts.clear();
    this.patrolAnims.clear();
  }

  centerOnHex(q, r) {
    const px = hexToPixel(q, r, this.size);
    this.camera.x = px.x;
    this.camera.y = px.y;
  }

  // ---------- проекция ----------
  proj(wx, wy, elev = 0) {
    return {
      x: (wx - this.camera.x) * this.zoom + this.w / 2,
      y:
        (wy - this.camera.y) * this.zoom * TILT + this.h / 2 - elev * this.zoom,
    };
  }
  screenToWorld(sx, sy) {
    return {
      x: (sx - this.w / 2) / this.zoom + this.camera.x,
      y: (sy - this.h / 2) / (this.zoom * TILT) + this.camera.y,
    };
  }
  corners(wp, elev) {
    const out = [];
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i - 30);
      out.push(
        this.proj(
          wp.x + this.size * Math.cos(ang),
          wp.y + this.size * Math.sin(ang),
          elev,
        ),
      );
    }
    return out;
  }
  tileElev(cell) {
    if (!cell.seen) return 4;
    return (
      (TILE_HEIGHTS[cell.terrain] || 8) +
      (cell.poi ? POI_HEIGHT_BONUS[cell.poi] || 0 : 0)
    );
  }
  orderedCells(s) {
    if (this._orderFor !== s.map) {
      this._orderFor = s.map;
      this.lifts.clear();
      this.patrolAnims.clear();
      this.hoverKey = null;
      this._order = [...s.map.cells.values()].sort(
        (a, b) => a.r - b.r || a.q - b.q,
      );
    }
    return this._order;
  }

  zoomAt(factor, sx, sy) {
    const before = this.screenToWorld(sx, sy);
    this.zoom = Math.min(2.4, Math.max(0.45, this.zoom * factor));
    this.camera.x = before.x - (sx - this.w / 2) / this.zoom;
    this.camera.y = before.y - (sy - this.h / 2) / (this.zoom * TILT);
  }

  // ---------- ввод ----------
  bindInput() {
    const cv = this.canvas;
    cv.addEventListener("pointerdown", (e) => {
      cv.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    cv.addEventListener("pointermove", (e) => {
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left,
        my = e.clientY - rect.top;
      if (this.drag) {
        const dx = e.clientX - this.drag.x,
          dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) this.drag.moved = true;
        if (this.drag.moved) {
          cv.classList.add("dragging");
          this.camera.x -= dx / this.zoom;
          this.camera.y -= dy / (this.zoom * TILT);
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
        }
      }
      this.hoverKey = this.pickAt(mx, my);
      if (this.game.view) this.game.view.tileTip(this.hoverKey, mx, my);
    });
    cv.addEventListener("pointerup", (e) => {
      cv.classList.remove("dragging");
      const wasDrag = this.drag && this.drag.moved;
      this.drag = null;
      if (!wasDrag) {
        const rect = cv.getBoundingClientRect();
        const k = this.pickAt(e.clientX - rect.left, e.clientY - rect.top);
        if (k) {
          const [q, r] = k.split(",").map(Number);
          this.game.tryMoveTo(q, r);
        }
      }
    });
    cv.addEventListener("pointerleave", () => {
      this.hoverKey = null;
      if (this.game.view) this.game.view.tileTip(null, 0, 0);
    });
    cv.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = cv.getBoundingClientRect();
        this.zoomAt(
          Math.pow(1.0015, -e.deltaY),
          e.clientX - rect.left,
          e.clientY - rect.top,
        );
      },
      { passive: false },
    );
  }

  // точный пикинг по силуэту призмы (спереди назад)
  pickAt(mx, my) {
    const s = this.game.state;
    const order = this.orderedCells(s);
    const rs = this.size * this.zoom;
    for (let i = order.length - 1; i >= 0; i--) {
      const cell = order[i];
      const k = hexKey(cell.q, cell.r);
      const wp = hexToPixel(cell.q, cell.r, this.size);
      const elev = this.tileElev(cell) + (this.lifts.get(k) || 0);
      const sp = this.proj(wp.x, wp.y, elev);
      if (Math.abs(mx - sp.x) > rs * 1.2 || my < sp.y - rs * 1.3) continue;
      const T = this.corners(wp, elev);
      const B = this.corners(wp, 0);
      if (my > B[2].y + 2) continue;
      const silhouette = [T[4], T[5], T[0], B[1], B[2], B[3]];
      if (pointInPoly(mx, my, silhouette)) return k;
    }
    return null;
  }

  // ---------- отрисовка ----------
  quad(a, b, c, d, fill) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  poly(pts, fill, stroke, lw) {
    const ctx = this.ctx;
    ctx.beginPath();
    pts.forEach((p, i) =>
      i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
    );
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1;
      ctx.stroke();
    }
  }

  draw(time) {
    const ctx = this.ctx;
    const s = this.game.state;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const order = this.orderedCells(s);
    const reach = this.game.getReachable();
    const hoverPath =
      this.hoverKey && reach.has(this.hoverKey) && !this.game.moving
        ? this.game.pathTo(...this.hoverKey.split(",").map(Number))
        : null;
    const pathSet = new Set(hoverPath || []);

    // анимация подъёма тайлов
    for (const cell of order) {
      const k = hexKey(cell.q, cell.r);
      const target =
        k === this.hoverKey && cell.seen && s.phase === "explore"
          ? HOVER_LIFT
          : 0;
      const cur = this.lifts.get(k) || 0;
      this.lifts.set(k, cur + (target - cur) * 0.18);
    }

    // плавное движение фишки по плоскости и по высоте тайлов
    const target = hexToPixel(s.pos.q, s.pos.r, this.size);
    const targetCell = s.map.cells.get(hexKey(s.pos.q, s.pos.r));
    const targetZ = targetCell ? this.tileElev(targetCell) : 9;
    if (!this.partyAnim) {
      this.partyAnim = { x: target.x, y: target.y, z: targetZ };
    }
    this.partyAnim.x += (target.x - this.partyAnim.x) * 0.25;
    this.partyAnim.y += (target.y - this.partyAnim.y) * 0.25;
    this.partyAnim.z += (targetZ - (this.partyAnim.z ?? targetZ)) * 0.22;

    // painter's algorithm: фишка рисуется между «своим» тайлом и передними
    let pawnDrawn = false;
    for (const cell of order) {
      const wp = hexToPixel(cell.q, cell.r, this.size);
      if (!pawnDrawn && wp.y > this.partyAnim.y + 0.1) {
        this.drawPawn(time);
        pawnDrawn = true;
      }
      this.drawCell(cell, time, reach, pathSet);
    }
    if (!pawnDrawn) this.drawPawn(time);

    this.drawPatrols(time);
    this.drawTimeOfDay(time, order);
    this.drawBossCompass(time);
  }

  drawPatrols(time) {
    const s = this.game.state;
    const patrols = s.patrols || [];
    if (!patrols.length) {
      this.patrolAnims.clear();
      return;
    }

    const ctx = this.ctx;
    const vis = visionRadius(s);
    const pulse = 0.5 + 0.5 * Math.sin(time / 340);
    const aliveIds = new Set();

    for (const p of patrols) {
      aliveIds.add(p.id);
      const target = hexToPixel(p.q, p.r, this.size);
      let anim = this.patrolAnims.get(p.id);
      if (!anim) {
        anim = { x: target.x, y: target.y };
        this.patrolAnims.set(p.id, anim);
      }

      const distPx = Math.hypot(target.x - anim.x, target.y - anim.y);
      if (distPx > this.size * 4) {
        // Если патруль далеко/после телепорта — без перелёта через всю карту
        anim.x = target.x;
        anim.y = target.y;
      } else {
        anim.x += (target.x - anim.x) * 0.18;
        anim.y += (target.y - anim.y) * 0.18;
      }

      if (p.q === s.pos.q && p.r === s.pos.r) continue;
      if (hexDist(p.q, p.r, s.pos.q, s.pos.r) > vis) continue;
      const cell = s.map.cells.get(hexKey(p.q, p.r));
      if (!cell || !cell.seen) continue;

      const moving = distPx > 1.5;
      const hop = moving ? Math.abs(Math.sin(time / 110)) * 5 * this.zoom : 0;
      const sp = this.proj(anim.x, anim.y, this.tileElev(cell));
      const r = this.size * this.zoom * 0.34;
      const mood = patrolMood(s, p);
      const bob = Math.sin(time / 520 + p.q * 1.7 + p.r) * 2.2 * this.zoom;

      const ringColor =
        mood === "chase" ? "#e05850" : mood === "flee" ? "#7cc468" : "#e6bc5a";

      ctx.save();
      // Тень на земле
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + r * 0.12, r * 1.15, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fill();

      // Цветовое кольцо отношения силы
      ctx.beginPath();
      const ringScale = mood === "chase" ? 1.15 + pulse * 0.25 : 1.1;
      ctx.ellipse(
        sp.x,
        sp.y + r * 0.12,
        r * ringScale,
        r * 0.46 * ringScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = Math.max(1.5, 2.2 * this.zoom);
      ctx.stroke();

      // Плашка с иконкой отряда
      const cy = sp.y - r * 1.05 + bob - hop;
      ctx.beginPath();
      ctx.arc(sp.x, cy, r * 0.92, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(18, 22, 32, 0.92)";
      ctx.fill();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = Math.max(1.2, 1.8 * this.zoom);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `${Math.round(r * 1.18)}px serif`;
      ctx.fillText(p.emoji, sp.x, cy + 0.5);

      // Значок намерения (только для охоты и бегства)
      if (mood === "chase" || mood === "flee") {
        const bx = sp.x + r * 0.72;
        const by = cy - r * 0.72;
        const br = Math.max(5.5, r * 0.45);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = mood === "chase" ? "#3b1518" : "#182b18";
        ctx.fill();
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = Math.max(1, 1.2 * this.zoom);
        ctx.stroke();
        ctx.font = `${Math.round(br * 1.2)}px serif`;
        ctx.fillText(mood === "chase" ? "❗" : "🏃", bx, by + 0.5);
      }

      ctx.restore();
    }

    for (const id of this.patrolAnims.keys()) {
      if (!aliveIds.has(id)) this.patrolAnims.delete(id);
    }
  }

  drawBossCompass(time) {
    const s = this.game.state;
    const boss = s.map?.boss;
    if (!boss || s.phase === "over" || s.phase === "won") return;
    const bossCell = s.map.cells.get(hexKey(boss.q, boss.r));
    const bwp = hexToPixel(boss.q, boss.r, this.size);
    const bsp = this.proj(
      bwp.x,
      bwp.y,
      bossCell ? this.tileElev(bossCell) : 18,
    );

    const minX = 48,
      maxX = this.w - 48,
      minY = 44,
      maxY = this.h - 62;
    const onScreen =
      bossCell?.seen &&
      bsp.x >= minX &&
      bsp.x <= maxX &&
      bsp.y >= minY &&
      bsp.y <= maxY;
    if (onScreen) return;

    const boxCx = (minX + maxX) / 2;
    const boxCy = (minY + maxY) / 2;
    const halfW = Math.max(20, (maxX - minX) / 2);
    const halfH = Math.max(20, (maxY - minY) / 2);
    let rx = bsp.x - boxCx;
    let ry = bsp.y - boxCy;
    if (Math.abs(rx) <= 0.001 && Math.abs(ry) <= 0.001) ry = -1;
    const scale = Math.min(
      Math.abs(rx) > 0.001 ? halfW / Math.abs(rx) : Infinity,
      Math.abs(ry) > 0.001 ? halfH / Math.abs(ry) : Infinity,
    );
    const ix = boxCx + rx * scale;
    const iy = boxCy + ry * scale;
    const ang = Math.atan2(ry, rx);
    const dist = hexDist(s.pos.q, s.pos.r, boss.q, boss.r);
    const pulse = 0.5 + 0.5 * Math.sin(time / 420);

    const ctx = this.ctx;
    ctx.save();

    // Направляющая стрелка на внешней кромке
    const tipX = ix + Math.cos(ang) * 24;
    const tipY = iy + Math.sin(ang) * 24;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(ix + Math.cos(ang + 0.42) * 15, iy + Math.sin(ang + 0.42) * 15);
    ctx.lineTo(ix + Math.cos(ang - 0.42) * 15, iy + Math.sin(ang - 0.42) * 15);
    ctx.closePath();
    ctx.fillStyle = s.bossEmpowered
      ? `rgba(220, 82, 74, ${0.75 + pulse * 0.25})`
      : `rgba(242, 201, 107, ${0.75 + pulse * 0.25})`;
    ctx.fill();

    // Круглая плашка с короной
    ctx.beginPath();
    ctx.arc(ix, iy, 16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(16, 20, 30, 0.9)";
    ctx.fill();
    ctx.strokeStyle = s.bossEmpowered ? "#c65b52" : "#d4a94e";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "15px serif";
    ctx.fillText("👑", ix, iy + 0.5);

    // Расстояние в гексах от отряда
    ctx.font = "bold 10px sans-serif";
    ctx.fillStyle = "rgba(12, 16, 24, 0.88)";
    ctx.fillRect(ix - 17, iy + 14, 34, 13);
    ctx.fillStyle = s.bossEmpowered ? "#ff9b93" : "#f2c96b";
    ctx.fillText(`${dist} г.`, ix, iy + 20.5);

    ctx.restore();
  }

  // ---------- время суток: тонировка, факелы, светлячки ----------
  drawTimeOfDay(time, order) {
    const ctx = this.ctx;
    const s = this.game.state;
    const target = TINT_TARGETS[dayPhase(s)];
    const t = this._tint;
    t.r += (target.r - t.r) * 0.03;
    t.g += (target.g - t.g) * 0.03;
    t.b += (target.b - t.b) * 0.03;
    t.a += (target.a - t.a) * 0.03;
    if (t.a > 0.004) {
      ctx.fillStyle = `rgba(${Math.round(t.r)},${Math.round(t.g)},${Math.round(t.b)},${t.a.toFixed(3)})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    const nightness = Math.min(1, Math.max(0, t.a / TINT_TARGETS.night.a));
    if (nightness < 0.55) return;

    const rs = this.size * this.zoom;
    // тёплый свет факелов у городов и святилищ
    for (const cell of order) {
      if (!cell.seen || (cell.poi !== "town" && cell.poi !== "shrine"))
        continue;
      const wp = hexToPixel(cell.q, cell.r, this.size);
      const sp = this.proj(wp.x, wp.y, this.tileElev(cell));
      if (
        sp.x < -rs * 3 ||
        sp.x > this.w + rs * 3 ||
        sp.y < -rs * 3 ||
        sp.y > this.h + rs * 3
      )
        continue;
      const flicker =
        0.14 + 0.03 * Math.sin(time / 160 + cell.q * 3 + cell.r * 7);
      const g = ctx.createRadialGradient(
        sp.x,
        sp.y - rs * 0.4,
        rs * 0.1,
        sp.x,
        sp.y - rs * 0.4,
        rs * 2.3,
      );
      g.addColorStop(0, `rgba(255,180,80,${(flicker * nightness).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,180,80,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - rs * 0.4, rs * 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // светлячки над ландшафтами, у которых задано поле wisp в content/terrains.js
    let count = 0;
    for (const cell of order) {
      if (count >= 14) break;
      const wisp = TERRAINS[cell.terrain]?.wisp;
      if (!cell.seen || !wisp) continue;
      const h = hash2(cell.q, cell.r);
      const wp = hexToPixel(cell.q, cell.r, this.size);
      const fx = wp.x + Math.sin(time / 1300 + h * 40) * this.size * 0.55;
      const fy = wp.y + Math.cos(time / 1700 + h * 60) * this.size * 0.4;
      const sp = this.proj(fx, fy, this.tileElev(cell) + 8);
      if (sp.x < 0 || sp.x > this.w || sp.y < 0 || sp.y > this.h) continue;
      const a =
        (0.25 + 0.45 * Math.max(0, Math.sin(time / 300 + h * 80))) * nightness;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 1.7 * this.zoom, 0, Math.PI * 2);
      ctx.fillStyle = wisp.replace("%s", a.toFixed(3));
      ctx.fill();
      count++;
    }
  }

  drawCell(cell, time, reach, pathSet) {
    const ctx = this.ctx;
    const k = hexKey(cell.q, cell.r);
    const wp = hexToPixel(cell.q, cell.r, this.size);
    const lift = this.lifts.get(k) || 0;
    const elev = this.tileElev(cell) + lift;
    const T = this.corners(wp, elev);
    const B = this.corners(wp, 0);
    const sp = this.proj(wp.x, wp.y, elev);
    const rs = this.size * this.zoom;
    if (
      sp.x < -rs * 2 ||
      sp.x > this.w + rs * 2 ||
      B[2].y < -rs * 2 ||
      sp.y > this.h + rs * 2
    )
      return;

    // неизведанное — тёмная низкая плитка
    if (!cell.seen) {
      this.quad(T[1], T[2], B[2], B[1], "#0b0e15");
      this.quad(T[2], T[3], B[3], B[2], "#080a10");
      this.poly(T, "#10141d", "#1a2030", 1);
      return;
    }

    const color = TERRAINS[cell.terrain]?.color || "#46603a";
    // боковые грани (свет сверху-справа)
    this.quad(T[1], T[2], B[2], B[1], shadeColor(color, 0.62));
    this.quad(T[2], T[3], B[3], B[2], shadeColor(color, 0.45));
    // верхняя грань
    this.poly(T, color, "rgba(8,10,16,0.5)", Math.max(1, 1.2 * this.zoom));

    const jitter = hash2(cell.q, cell.r);

    // вода: блики и рябь
    if (cell.terrain === "water") {
      const a = 0.04 + 0.035 * Math.sin(time / 650 + jitter * 6.28);
      this.poly(T, `rgba(140,190,230,${a.toFixed(3)})`);
      ctx.strokeStyle = "rgba(180,215,240,0.14)";
      ctx.lineWidth = Math.max(1, this.zoom);
      const wy = sp.y + Math.sin(time / 900 + jitter * 9) * rs * 0.08;
      ctx.beginPath();
      ctx.moveTo(sp.x - rs * 0.34, wy);
      ctx.lineTo(sp.x - rs * 0.05, wy);
      ctx.moveTo(sp.x + rs * 0.08, wy + rs * 0.16);
      ctx.lineTo(sp.x + rs * 0.36, wy + rs * 0.16);
      ctx.stroke();
    }

    // декор: реестр TERRAIN_DECOR (неизвестный ландшафт рисуется без декора)
    const decorFn = TERRAIN_DECOR[cell.terrain];
    if (decorFn) decorFn(this, ctx, sp, rs, jitter);

    // точка интереса: тень + emoji-спрайт «стоя» на тайле
    if (cell.poi) {
      const meta = POI_META[cell.poi];
      ctx.beginPath();
      ctx.ellipse(
        sp.x,
        sp.y + rs * 0.08,
        rs * 0.4,
        rs * 0.16,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fill();
      ctx.globalAlpha = cell.used ? 0.45 : 1;
      ctx.font = `${Math.round(rs * 0.95)}px serif`;
      if (cell.poi === "boss") {
        ctx.save();
        const pulse = 0.5 + 0.5 * Math.sin(time / 400);
        ctx.shadowColor = `rgba(198,60,50,${0.5 + pulse * 0.5})`;
        ctx.shadowBlur = 18 * this.zoom;
        ctx.fillText(meta.emoji, sp.x, sp.y - rs * 0.42);
        ctx.restore();
      } else {
        ctx.fillText(meta.emoji, sp.x, sp.y - rs * 0.42);
      }
      ctx.globalAlpha = 1;

      if (cell.used) {
        const bx = sp.x + rs * 0.34;
        const by = sp.y - rs * 0.72;
        const br = Math.max(5, rs * 0.22);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(18, 28, 20, 0.92)";
        ctx.fill();
        ctx.strokeStyle = "#79a862";
        ctx.lineWidth = Math.max(1, 1.3 * this.zoom);
        ctx.stroke();
        ctx.fillStyle = "#9fe07f";
        ctx.font = `bold ${Math.round(br * 1.35)}px sans-serif`;
        ctx.fillText("✓", bx, by + 0.5);
      }

      const ctTarget = this.game.state.contracts?.some(
        (ct) => !ct.ready && ct.targetKey === k,
      );
      if (ctTarget) {
        const qx = sp.x - rs * 0.36;
        const qy = sp.y - rs * 0.72;
        const qr = Math.max(6, rs * 0.23);
        ctx.beginPath();
        ctx.arc(qx, qy, qr, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(32, 24, 10, 0.92)";
        ctx.fill();
        ctx.strokeStyle = "#f2c96b";
        ctx.lineWidth = Math.max(1, 1.4 * this.zoom);
        ctx.stroke();
        ctx.font = `${Math.round(qr * 1.25)}px serif`;
        ctx.fillText("📜", qx, qy + 0.5);
      }
    }

    // достижимость
    if (reach.has(k)) {
      this.poly(T, "rgba(212,169,78,0.10)");
      ctx.setLineDash([5 * this.zoom, 4 * this.zoom]);
      this.poly(T, null, "rgba(232,190,100,0.6)", 1.6 * this.zoom);
      ctx.setLineDash([]);
    }

    // затемнение вне зоны видимости
    const visible =
      hexDist(cell.q, cell.r, this.game.state.pos.q, this.game.state.pos.r) <=
      visionRadius(this.game.state);
    if (!visible) {
      this.poly([T[4], T[5], T[0], B[1], B[2], B[3]], "rgba(8,10,16,0.5)");
    }

    // курсор
    if (k === this.hoverKey) {
      this.poly(T, null, "rgba(240,235,220,0.9)", 2 * this.zoom);
    }

    // точка маршрута
    if (pathSet.has(k)) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 3 * this.zoom, 3.5 * this.zoom, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(242,201,107,0.95)";
      ctx.fill();
    }
  }

  drawPine(x, y, h) {
    const ctx = this.ctx;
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

  drawPeak(sp, rs, jitter) {
    const ctx = this.ctx;
    const px = sp.x + (jitter - 0.5) * rs * 0.2;
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs * 0.95);
    ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
    ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
    ctx.closePath();
    ctx.fillStyle = "#7d7970";
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = Math.max(1, this.zoom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs * 0.95);
    ctx.lineTo(px + rs * 0.17, sp.y - rs * 0.6);
    ctx.lineTo(px - rs * 0.17, sp.y - rs * 0.6);
    ctx.closePath();
    ctx.fillStyle = "#eceef0";
    ctx.fill();
  }

  drawDeadTree(x, y, h) {
    const ctx = this.ctx;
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

  drawAutumnTree(x, y, h, jitter) {
    const ctx = this.ctx;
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

  drawAutumnPeak(sp, rs, jitter) {
    const ctx = this.ctx;
    const px = sp.x + (jitter - 0.5) * rs * 0.2;
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs * 0.95);
    ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
    ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
    ctx.closePath();
    ctx.fillStyle = "#6e5044";
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.28)";
    ctx.lineWidth = Math.max(1, this.zoom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs * 0.95);
    ctx.lineTo(px + rs * 0.18, sp.y - rs * 0.58);
    ctx.lineTo(px - rs * 0.18, sp.y - rs * 0.58);
    ctx.closePath();
    ctx.fillStyle = "#d9c2a3";
    ctx.fill();
  }

  drawObsidianPeak(sp, rs, jitter) {
    const ctx = this.ctx;
    const px = sp.x + (jitter - 0.5) * rs * 0.2;
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs);
    ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
    ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
    ctx.closePath();
    ctx.fillStyle = "#2d2838";
    ctx.fill();
    ctx.strokeStyle = "#6c4875";
    ctx.lineWidth = Math.max(1, this.zoom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs);
    ctx.lineTo(px + rs * 0.08, sp.y - rs * 0.35);
    ctx.strokeStyle = "rgba(215, 85, 110, 0.75)";
    ctx.stroke();
  }

  drawSnowPine(x, y, h) {
    const ctx = this.ctx;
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

  drawIcePeak(sp, rs, jitter) {
    const ctx = this.ctx;
    const px = sp.x + (jitter - 0.5) * rs * 0.2;
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs);
    ctx.lineTo(px + rs * 0.5, sp.y + rs * 0.15);
    ctx.lineTo(px - rs * 0.5, sp.y + rs * 0.15);
    ctx.closePath();
    ctx.fillStyle = "#5a718a";
    ctx.fill();
    ctx.strokeStyle = "rgba(180, 220, 245, 0.35)";
    ctx.lineWidth = Math.max(1, this.zoom);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, sp.y - rs);
    ctx.lineTo(px + rs * 0.22, sp.y - rs * 0.48);
    ctx.lineTo(px - rs * 0.22, sp.y - rs * 0.48);
    ctx.closePath();
    ctx.fillStyle = "#e6f2fa";
    ctx.fill();
  }

  drawHighPeak(sp, rs, jitter, bodyColor, capColor) {
    const ctx = this.ctx;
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
    ctx.lineWidth = Math.max(1, 1.2 * this.zoom);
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

  drawPawn(time) {
    const ctx = this.ctx;
    const s = this.game.state;
    const ground = s.map.cells.get(hexKey(s.pos.q, s.pos.r));
    const elev = this.partyAnim?.z ?? (ground ? this.tileElev(ground) : 9);
    const gp = this.proj(this.partyAnim.x, this.partyAnim.y, elev);
    const pr = this.size * this.zoom * 0.3;
    const hop = this.game.moving
      ? Math.abs(Math.sin(time / 110)) * 8 * this.zoom
      : 0;
    const pulse = 0.5 + 0.5 * Math.sin(time / 400);

    // тень и пульсирующее кольцо на земле
    ctx.beginPath();
    ctx.ellipse(gp.x, gp.y, pr * 1.15, pr * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(
      gp.x,
      gp.y,
      pr * (1.5 + pulse * 0.25),
      pr * (0.6 + pulse * 0.1),
      0,
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = `rgba(242,201,107,${0.3 + pulse * 0.3})`;
    ctx.lineWidth = 2 * this.zoom;
    ctx.stroke();

    const x = gp.x,
      y0 = gp.y - hop;
    // основание
    ctx.beginPath();
    ctx.ellipse(x, y0, pr * 0.85, pr * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#8a6a25";
    ctx.fill();
    // тело
    const grad = ctx.createLinearGradient(x - pr, y0, x + pr, y0);
    grad.addColorStop(0, "#f5d78a");
    grad.addColorStop(1, "#b98a35");
    ctx.beginPath();
    ctx.moveTo(x - pr * 0.72, y0);
    ctx.quadraticCurveTo(x - pr * 0.34, y0 - pr * 1.5, x, y0 - pr * 1.62);
    ctx.quadraticCurveTo(x + pr * 0.34, y0 - pr * 1.5, x + pr * 0.72, y0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "#241a06";
    ctx.lineWidth = Math.max(1, 1.4 * this.zoom);
    ctx.stroke();
    // голова
    const hg = ctx.createRadialGradient(
      x - pr * 0.2,
      y0 - pr * 2.1,
      pr * 0.1,
      x,
      y0 - pr * 1.95,
      pr * 0.6,
    );
    hg.addColorStop(0, "#ffe9b0");
    hg.addColorStop(1, "#c99b3f");
    ctx.beginPath();
    ctx.arc(x, y0 - pr * 1.95, pr * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.stroke();
    // герб
    ctx.font = `${Math.round(pr * 0.95)}px serif`;
    ctx.fillStyle = "#241a06";
    ctx.fillText("⚜", x, y0 - pr * 0.72);
  }
}
