// ============================================================
// main.js — точка входа: собирает игру, UI и рендерер карты.
// Сид можно задать через ?seed=... в адресе страницы.
// ?debug=1 — прогон контент-валидатора (validate.js) в консоль.
// ============================================================

import { Game } from "./game.js";
import { createView, randomSeed } from "./ui.js";
import { MapRenderer } from "./render.js";
import { mountFogShader } from "./shaderOverlay.js";
import { mountWeatherFx } from "./weatherFx.js";
import { dayPhase } from "./state.js";
import { currentZone } from "./combat.js";
import { ZONES } from "./data.js";
import { validateContent } from "./validate.js";

const params = new URLSearchParams(location.search);
const seed = params.get("seed") || randomSeed();

const game = new Game(seed);
const view = createView(game);
game.view = view;

const canvas = document.getElementById("map-canvas");
view.renderer = new MapRenderer(canvas, game);

mountWeatherFx(document.getElementById("weather-canvas"));

const mapShader = document.getElementById("map-shader");
mountFogShader(mapShader, () => {
  const p = dayPhase(game.state);
  const z = currentZone(game.state);
  const fog = (ZONES[z] || ZONES[1]).fog;
  const base =
    p === "night"
      ? fog.night
      : p === "dusk" || p === "dawn"
        ? fog.dusk
        : fog.day;
  const w = game.state.weather;
  // Возвращаем новый объект, чтобы не мутировать палитру внутри ZONES
  if (!w || w.type === "clear") return base;
  if (w.type === "fog") {
    return {
      a: [0.5, 0.56, 0.64],
      b: [0.38, 0.44, 0.52],
      strength: Math.min(0.62, base.strength + 0.2),
    };
  }
  if (w.type === "rain") {
    const boost = w.intensity === "heavy" ? 0.12 : 0.05;
    return {
      a: [0.16, 0.26, 0.4],
      b: [0.12, 0.18, 0.3],
      strength: Math.min(0.55, base.strength + boost),
    };
  }
  if (w.type === "snow") {
    return {
      a: base.a,
      b: [0.45, 0.58, 0.74],
      strength: Math.min(0.55, base.strength + 0.08),
    };
  }
  return base;
});

view.refresh();

// Контент-валидатор (замена тестам на первое время):
// ?debug=1 печатает отчёт в консоль; всегда доступен как
// window.__validate() из консоли браузера.
window.__validate = validateContent;
if (params.get("debug") === "1") {
  const errs = validateContent();
  if (errs.length) {
    console.warn("[validate] Проблемы контента:\n" + errs.join("\n"));
  } else {
    console.info("[validate] Контент цел: битых ссылок нет.");
  }
}

// При первом запуске (если не передан ?seed=...) открываем экран сбора отряда
if (!params.has("seed")) {
  view.openNewGame(true);
}

// для отладки из консоли браузера
window.game = game;
