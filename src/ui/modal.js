export function createModal(ctx) {
  const { game, els, uiState, api } = ctx;

  function syncModalLogo(show) {
    const logoEl = els.modalLogo;
    if (!logoEl) return;
    if (!show) {
      logoEl.classList.add("hidden");
      logoEl.classList.remove("animate");
      return;
    }
    if (!logoEl.getAttribute("src")) {
      const src = document.querySelector(".brand-logo")?.getAttribute("src");
      if (src) logoEl.setAttribute("src", src);
    }
    const wasHidden = logoEl.classList.contains("hidden");
    logoEl.classList.remove("hidden");
    if (wasHidden) {
      logoEl.classList.remove("animate");
      void logoEl.offsetWidth;
      logoEl.classList.add("animate");
    }
  }

  function showModal(html, wide = false) {
    api.hideShopTip();
    syncModalLogo(uiState.localModal === "newgame");
    els.modalBox.classList.toggle("town-modal", wide);
    els.modalRoot.classList.remove("hidden");
    els.modalBox.innerHTML = html;
    const cl = els.modalBox.querySelector(".combat-log");
    if (cl) cl.scrollTop = cl.scrollHeight;
  }

  function hideModal() {
    api.hideShopTip();
    syncModalLogo(false);
    els.modalBox.classList.remove("town-modal");
    els.modalRoot.classList.add("hidden");
  }

  function renderPhaseModal(s) {
    if (s.phase === "combat") {
      hideModal();
      api.renderBattle(s);
      return;
    }
    if (uiState.stopBattleShader) {
      uiState.stopBattleShader();
      uiState.stopBattleShader = null;
    }
    els.battleRoot.classList.add("hidden");
    els.battleRoot.innerHTML = "";
    uiState.lastCombatRef = null;
    uiState.lastGridSig = "";

    if (s.phase !== "town") {
      uiState.equipFor = null;
      uiState.townEquipIdx = null;
      uiState.claimContractId = null;
      uiState.townTab = "shop";
      uiState.forgeTab = "upgrade";
      uiState.forgeHelpOpen = false;
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.forgeGemIdx = null;
      uiState.forgeSmeltPicks = [];
      uiState.forgeWeirdPicks = [];
    }
    switch (s.phase) {
      case "event":
        if (!uiState.diceAnimating) showModal(api.eventHtml(s));
        break;
      case "town":
        showModal(api.townHtml(s), true);
        break;
      case "over":
        showModal(api.endHtml(s, false));
        break;
      case "won":
        showModal(api.endHtml(s, true));
        break;
      default:
        hideModal();
    }
  }

  function openLocal(name, html) {
    uiState.localModal = name;
    showModal(html);
  }

  function closeLocal() {
    if (uiState.localModal === "help" && uiState.returnToNewGame) {
      uiState.returnToNewGame = false;
      openLocal("newgame", api.newGameHtml());
      return;
    }
    uiState.localModal = null;
    uiState.lootState = null;
    uiState.equipFor = null;
    hideModal();
    api.refresh();
  }

  return {
    showModal,
    hideModal,
    renderPhaseModal,
    openLocal,
    closeLocal,
  };
}
