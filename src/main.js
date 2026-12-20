// ============================================================
// main.js — точка входа: собирает игру, UI и рендерер карты.
// Сид можно задать через ?seed=... в адресе страницы.
// ?debug=1 — прогон контент-валидатора (validate.js) в консоль.
// ============================================================

import { Game } from "./game.js";
import { createView, randomSeed } from "./ui.js";
import { MapRenderer } from "./render.js";
import { mountFogShader } from "./shaderOverlay.js";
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

const mapShader = document.getElementById("map-shader");
mountFogShader(mapShader, () => {
  const p = dayPhase(game.state);
  const z = currentZone(game.state);
  const fog = (ZONES[z] || ZONES[1]).fog;
  if (p === "night") return fog.night;
  if (p === "dusk" || p === "dawn") return fog.dusk;
  return fog.day;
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

// Справка при первом запуске (в песочнице localStorage может быть недоступен)
try {
  if (!localStorage.getItem("royal-quest-helped")) {
    view.openHelp();
    localStorage.setItem("royal-quest-helped", "1");
  }
} catch (e) {
  /* предпросмотр без localStorage — просто пропускаем */
}

// для отладки из консоли браузера
window.game = game;
