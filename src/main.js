// ============================================================
// main.js — точка входа: собирает игру, UI и рендерер карты.
// Сид можно задать через ?seed=... в адресе страницы.
// ============================================================

import { Game } from "./game.js";
import { createView, randomSeed } from "./ui.js";
import { MapRenderer } from "./render.js";
import { mountFogShader } from "./shaderOverlay.js";
import { dayPhase } from "./state.js";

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
  if (p === "night")
    return { a: [0.08, 0.16, 0.38], b: [0.25, 0.12, 0.45], strength: 0.42 };
  if (p === "dusk" || p === "dawn")
    return { a: [0.38, 0.18, 0.14], b: [0.48, 0.22, 0.18], strength: 0.24 };
  return { a: [0.16, 0.24, 0.34], b: [0.22, 0.32, 0.4], strength: 0.12 };
});

view.refresh();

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
