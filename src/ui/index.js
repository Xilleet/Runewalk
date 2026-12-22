// ============================================================
// ui/index.js — сборка интерфейса
//
// ctx = { game, els, uiState, api, view, $ } заменяет общее замыкание:
//   els      — кэш DOM (els.js);
//   uiState  — бывшие 38 let-переменных (state.js);
//   api      — поздняя привязка перекрёстных вызовов между модулями
//              (поэтому граф ui-модулей ацикличен по построению);
//   view     — публичный контракт (refresh/afterStateSwap/tileTip/
//              toast/battleFx/openLoot/openHelp/openNewGame/renderer),
//              тот же, что требовали main.js, render.js и dom-smoke.
// ============================================================

import { music } from "../music.js";
import { CLASSES } from "../data.js";
import { randomSeed } from "./util.js";
import { createEls } from "./els.js";
import { createUiState } from "./state.js";
import { createHud } from "./hud.js";
import { createModal } from "./modal.js";
import { createBattleView } from "./battle.js";
import { createBattleFx } from "./battlefx.js";
import { createScenes } from "./scenes.js";
import { createTown } from "./town.js";
import { createTooltips } from "./tooltips.js";
import { createLoot } from "./loot.js";
import { createScreens } from "./screens.js";
import { createFx } from "./fx.js";
import { bindInput } from "./input.js";

export { randomSeed };

export function createView(game) {
  const { $, els } = createEls();
  const uiState = createUiState();
  const api = {};
  const ctx = { game, els, uiState, api, view: null, $ };

  Object.assign(api, createHud(ctx));
  Object.assign(api, createModal(ctx));
  Object.assign(api, createBattleView(ctx));
  Object.assign(api, createBattleFx(ctx));
  Object.assign(api, createScenes(ctx));
  Object.assign(api, createTown(ctx));
  Object.assign(api, createTooltips(ctx));
  Object.assign(api, createLoot(ctx));
  Object.assign(api, createScreens(ctx));
  Object.assign(api, createFx(ctx));

  const view = {
    renderer: null,
    refresh: api.refresh,
    afterStateSwap: api.afterStateSwap,
    tileTip: api.tileTip,
    toast: api.toast,
    battleFx: api.battleFx,
    openLoot: api.openLoot,
    openHelp: () => {
      uiState.returnToNewGame = uiState.localModal === "newgame";
      uiState.helpTab = "explore";
      api.openLocal("help", api.helpHtml());
    },
    openNewGame: (initial = false) => {
      uiState.newGameInitial = initial;
      uiState.newGameSeed = randomSeed();
      uiState.partyRollSeq = 0;
      uiState.pickedClasses = uiState.pickedClasses.filter((id) => CLASSES[id]);
      if (uiState.pickedClasses.length < 1 || uiState.pickedClasses.length > 3)
        uiState.pickedClasses = ["warrior", "ranger", "mage"];
      api.openLocal("newgame", api.newGameHtml());
    },
  };

  ctx.view = view;

  music.unlock(api.desiredTrack);

  // ---------- легенда карты ----------
  els.legend.innerHTML =
    `<span>🏰 город</span><span>💀 подземелье</span><span>👑 босс</span>` +
    `<span>🗿 святилище</span><span>📜 знания</span><span>⛰️🍄 = 2 ОД</span>`;

  bindInput(ctx);
  return view;
}
