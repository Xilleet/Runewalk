// ============================================================
// persist.js — сохранение/загрузка/новая игра. Вынесено из класса Game
// Класс делегирует: game.save() → persistSave(game) и т.д.
// ============================================================

import {
  newGameState,
  serializeState,
  deserializeState,
  addLog,
  welcomeLog,
  cellAt,
  SAVE_KEY,
} from "./state.js";
import { spawnInitialPatrols } from "./patrols.js";
import { hexKey } from "./hex.js";

export function persistSave(game) {
  const s = game.state;
  if (s.phase !== "explore") {
    game.toast("Сохраняться можно только во время путешествия.");
    return;
  }
  try {
    localStorage.setItem(SAVE_KEY, serializeState(s));
    game.toast("💾 Поход сохранён.");
  } catch (e) {
    game.toast("Не удалось сохранить поход (хранилище недоступно).");
  }
}

export function persistLoad(game) {
  let json = null;
  try {
    json = localStorage.getItem(SAVE_KEY);
  } catch (e) {
    /* ignore */
  }
  if (!json) {
    game.toast("Сохранений пока нет.");
    return;
  }
  try {
    const state = deserializeState(json);
    game.clearTimers();
    game.state = state;
    if (!Array.isArray(JSON.parse(json).patrols)) spawnInitialPatrols(state);
    addLog(state, "📂 Поход продолжается из сохранения.", "system");
    if (game.view) game.view.afterStateSwap();
    game.refresh();
  } catch (e) {
    game.toast(
      e?.message === "outdated_save"
        ? "Сохранение от старой версии игры — начните новый поход."
        : "Сохранение повреждено.",
    );
  }
}

export function persistRestart(game, seed, partyClasses) {
  game.clearTimers();
  game.state = newGameState(seed, partyClasses);
  spawnInitialPatrols(game.state);
  welcomeLog(game.state);
  if (game.view) game.view.afterStateSwap();
  const startCell = cellAt(game.state, game.state.pos.q, game.state.pos.r);
  game.state.pendingEvent = {
    kind: "traits_reveal",
    rolled: false,
    dice: [],
    startTownKey:
      startCell?.poi === "town" ? hexKey(startCell.q, startCell.r) : null,
  };
  game.state.phase = "event";
  game.refresh();
}
