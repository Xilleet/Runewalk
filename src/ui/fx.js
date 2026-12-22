// fx

import { currentZone } from "../combat.js";
import { ZONES } from "../data.js";
import { hide3dDice } from "../dice3d.js";
import { hexKey, hexNeighbors } from "../hex.js";

export function createFx(ctx) {
  const { game, els, uiState, api } = ctx;

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    if (uiState.toastTimer) clearTimeout(uiState.toastTimer);
    uiState.toastTimer = setTimeout(
      () => els.toast.classList.add("hidden"),
      2600,
    );
  }

  function afterStateSwap() {
    uiState.localModal = null;
    uiState.newGameInitial = false;
    uiState.returnToNewGame = false;
    uiState.lootState = null;
    uiState.diceAnimating = false;
    uiState.selectedTarget = null;
    uiState.moveMode = false;
    uiState.focusMode = false;
    uiState.eventHeroId = null;
    uiState.eventFocus = 0;
    uiState.shrineHeroId = null;
    uiState.equipFor = null;
    uiState.townEquipIdx = null;
    uiState.claimContractId = null;
    uiState.lvlHeroId = null;
    uiState.townTab = "shop";
    uiState.forgeTab = "upgrade";
    uiState.forgeHelpOpen = false;
    uiState.forgeDonorIdx = null;
    uiState.forgeAffixIdx = null;
    uiState.forgeGemIdx = null;
    uiState.forgeSmeltPicks = [];
    uiState.forgeWeirdPicks = [];
    uiState.lastEventRef = null;
    uiState.lastCombatRef = null;
    uiState.lastGridSig = "";
    uiState.shownGold = null;
    const cell = game.state.map.cells.get(
      hexKey(game.state.pos.q, game.state.pos.r),
    );
    uiState.exploreTrack = zoneExploreTrack(cell?.zone || 1);
    hide3dDice();
    if (uiState.stopBattleShader) {
      uiState.stopBattleShader();
      uiState.stopBattleShader = null;
    }
    els.battleRoot.classList.add("hidden");
    els.battleRoot.innerHTML = "";
    api.hideModal();
    if (ctx.view.renderer) ctx.view.renderer.centerOnParty();
  }

  const touchesOtherZone = (s, q, r, myZone) =>
    hexNeighbors(q, r).some(([nq, nr]) => {
      const n = s.map.cells.get(hexKey(nq, nr));
      return n && n.terrain !== "water" && n.zone !== myZone;
    });

  const zoneExploreTrack = (zone) => ZONES[zone]?.music.explore || "explore";

  const desiredTrack = () => {
    const s = game.state;
    if (s.phase === "combat") {
      if (s.combat?.boss) return "boss";
      return ZONES[currentZone(s)]?.music.combat || "combat";
    }
    const cell = s.map.cells.get(hexKey(s.pos.q, s.pos.r));
    if (s.phase === "town") {
      if (cell) uiState.exploreTrack = zoneExploreTrack(cell.zone || 1);
      return "town";
    }
    if (!game.moving && cell) {
      const z = cell.zone || 1;
      if (!touchesOtherZone(s, s.pos.q, s.pos.r, z)) {
        uiState.exploreTrack = zoneExploreTrack(z);
      }
    }
    return uiState.exploreTrack;
  };

  return {
    toast,
    afterStateSwap,
    desiredTrack,
  };
}
