// input.js — все слушатели событий и реестр действий ACTIONS

import { activeUnit, canSocketSupport, getHeroWeaponSkill } from "../combat.js";
import { CLASSES, CONSUMABLES, SKILLS } from "../data.js";
import { hide3dDice } from "../dice3d.js";
import { getItem } from "../loot.js";
import { music } from "../music.js";
import { makeRng } from "../rng.js";
import { sfx } from "../sfx.js";
import { GEMS } from "../sockets.js";
import { randomSeed } from "./util.js";

export function bindInput(ctx) {
  const { game, els, uiState, api, view } = ctx;

  els.party.addEventListener("mousemove", (e) => {
    if (!els.modalRoot.classList.contains("hidden") || uiState.localModal)
      return;
    const node = e.target.closest("[data-party-tip]");
    if (!node) {
      api.hideShopTip();
      return;
    }
    api.showPartyTip(node, e.clientX, e.clientY);
  });
  els.party.addEventListener("mouseleave", api.hideShopTip);

  els.modalBox.addEventListener("mousemove", (e) => {
    if (game.state.phase !== "town" || uiState.localModal) {
      api.hideShopTip();
      return;
    }
    const card = e.target.closest(
      "[data-compare-shop], [data-compare-stash], [data-compare-contract]",
    );
    if (!card) {
      api.hideShopTip();
      return;
    }
    api.showShopTip(card, e.clientX, e.clientY);
  });
  els.modalBox.addEventListener("mouseleave", api.hideShopTip);
  els.modalBox.addEventListener("input", (e) => {
    if (e.target?.id === "seed-input") {
      uiState.newGameSeed = e.target.value;
      uiState.partyRollSeq = 0;
    }
  });

  const setTlHighlight = (uid, on) => {
    if (!uid) return;
    els.battleRoot
      .querySelectorAll(`[data-uid="${uid}"], [data-tl-uid="${uid}"]`)
      .forEach((node) => node.classList.toggle("tl-hover", on));
  };

  const setLaneHighlight = (cell, on) => {
    const lane = cell?.dataset?.lane;
    const grid = cell?.closest?.(".battle-grid");
    if (lane === undefined || !grid) return;
    grid
      .querySelectorAll(`[data-lane="${lane}"]`)
      .forEach((node) => node.classList.toggle("lane-hover", on));
  };

  els.battleRoot.addEventListener("mouseover", (e) => {
    const tlNode = e.target.closest("[data-tl-uid], .battle-unit[data-uid]");
    if (tlNode) {
      setTlHighlight(tlNode.dataset.tlUid || tlNode.dataset.uid, true);
    }
    const laneNode = e.target.closest("[data-lane]");
    if (laneNode) setLaneHighlight(laneNode, true);
    const enemyLine = e.target.closest("[data-target-lane]");
    if (enemyLine) {
      els.battleRoot
        .querySelectorAll(
          `.battle-grid.heroes [data-lane="${enemyLine.dataset.targetLane}"]`,
        )
        .forEach((node) => node.classList.add("danger-lane"));
    }
    const enemyCells = e.target.closest("[data-target-cells]");
    if (enemyCells) {
      for (const coord of enemyCells.dataset.targetCells.split(";")) {
        const node = els.battleRoot.querySelector(
          `.battle-grid.heroes [data-cell="${coord}"]`,
        );
        if (node) node.classList.add("danger-lane");
      }
    }
    const enemySingle = e.target.closest("[data-target-uid]");
    if (enemySingle) {
      const targetNode = els.battleRoot.querySelector(
        `.battle-grid.heroes .battle-unit[data-uid="${enemySingle.dataset.targetUid}"]:not(.dead)`,
      );
      if (targetNode) targetNode.classList.add("danger-target");
    }
    const enemyAll = e.target.closest("[data-target-all]");
    if (enemyAll) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .battle-unit:not(.dead)")
        .forEach((node) => node.classList.add("danger-target"));
    }
    const shiftBtn = e.target.closest("[data-shift-cells]");
    if (shiftBtn && !shiftBtn.disabled) {
      for (const part of shiftBtn.dataset.shiftCells.split(";")) {
        const [coord, kind] = part.split(":");
        const node = els.battleRoot.querySelector(
          `.battle-grid.enemies [data-cell="${coord}"]`,
        );
        if (node) node.classList.add(`shift-${kind || "dest"}`);
      }
    }
    const hinted = e.target.closest("[data-hint]");
    const statusEl = els.battleRoot.querySelector(".battle-status");
    if (!statusEl || !hinted?.dataset.hint) return;
    statusEl.textContent = hinted.dataset.hint;
    statusEl.classList.add("is-hint");
  });

  els.battleRoot.addEventListener("mouseout", (e) => {
    const fromTl = e.target.closest("[data-tl-uid], .battle-unit[data-uid]");
    const toTl = e.relatedTarget?.closest?.(
      "[data-tl-uid], .battle-unit[data-uid]",
    );
    if (fromTl && fromTl !== toTl) {
      setTlHighlight(fromTl.dataset.tlUid || fromTl.dataset.uid, false);
    }
    const fromLane = e.target.closest("[data-lane]");
    const toLane = e.relatedTarget?.closest?.("[data-lane]");
    if (fromLane && fromLane !== toLane) {
      setLaneHighlight(fromLane, false);
    }
    const fromLine = e.target.closest("[data-target-lane]");
    const toLine = e.relatedTarget?.closest?.("[data-target-lane]");
    if (fromLine && fromLine !== toLine) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-lane")
        .forEach((node) => node.classList.remove("danger-lane"));
    }
    const fromCells = e.target.closest("[data-target-cells]");
    const toCells = e.relatedTarget?.closest?.("[data-target-cells]");
    if (fromCells && fromCells !== toCells) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-lane")
        .forEach((node) => node.classList.remove("danger-lane"));
    }
    const fromSingle = e.target.closest("[data-target-uid]");
    const toSingle = e.relatedTarget?.closest?.("[data-target-uid]");
    if (fromSingle && fromSingle !== toSingle) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-target")
        .forEach((node) => node.classList.remove("danger-target"));
    }
    const fromAll = e.target.closest("[data-target-all]");
    const toAll = e.relatedTarget?.closest?.("[data-target-all]");
    if (fromAll && fromAll !== toAll) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-target")
        .forEach((node) => node.classList.remove("danger-target"));
    }
    const fromShift = e.target.closest("[data-shift-cells]");
    const toShift = e.relatedTarget?.closest?.("[data-shift-cells]");
    if (fromShift && fromShift !== toShift) {
      els.battleRoot
        .querySelectorAll(
          ".battle-grid.enemies .shift-dest, .battle-grid.enemies .shift-clash, .battle-grid.enemies .shift-swap, .battle-grid.enemies .shift-cleave",
        )
        .forEach((node) =>
          node.classList.remove(
            "shift-dest",
            "shift-clash",
            "shift-swap",
            "shift-cleave",
          ),
        );
    }
    const fromHint = e.target.closest("[data-hint]");
    const toHint = e.relatedTarget?.closest?.("[data-hint]");
    if (!fromHint || fromHint === toHint) return;
    const statusEl = els.battleRoot.querySelector(".battle-status");
    if (!statusEl) return;
    if (toHint?.dataset.hint) {
      statusEl.textContent = toHint.dataset.hint;
      statusEl.classList.add("is-hint");
    } else {
      statusEl.textContent = uiState.battleDefaultStatus;
      statusEl.classList.remove("is-hint");
    }
  });

  // Реестр действий делегированного клика (бывший switch на 97 веток):
  // новая кнопка = новая запись здесь (data-action → обработчик).
  const ACTIONS = {
    "focus-ap": (el, s) => {
      game.spendFocusForAp(el.dataset.hero);
    },
    "combat-focus-toggle": (el, s) => {
      uiState.focusMode = !uiState.focusMode;
      api.refresh();
    },
    "combat-skill": (el, s) => {
      const useFocus = uiState.focusMode;
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("skill", {
        skillId: el.dataset.skill,
        targetUid: uiState.selectedTarget,
        focused: useFocus,
      });
    },
    "end-turn": (el, s) => {
      game.endTurn();
    },
    "toggle-bag": (el, s) => {
      if (!els.bagPanel) return;
      const collapsed = els.bagPanel.classList.toggle("collapsed");
      if (els.bagToggle) els.bagToggle.textContent = collapsed ? "▸" : "▾";
    },
    "bag-tab": (el, s) => {
      uiState.bagTab = el.dataset.tab || "cons";
      api.renderBag(s);
    },
    save: (el, s) => {
      game.save();
    },
    load: (el, s) => {
      game.load();
    },
    "enter-here": (el, s) => {
      game.tryMoveTo(s.pos.q, s.pos.r);
    },
    "skip-dice": (el, s) => {
      api.skipCurrentDiceRoll();
    },
    help: (el, s) => {
      if (uiState.localModal === "help") api.closeLocal();
      else {
        uiState.returnToNewGame = uiState.localModal === "newgame";
        uiState.helpTab = "explore";
        api.openLocal("help", api.helpHtml());
      }
    },
    "help-tab": (el, s) => {
      uiState.helpTab = el.dataset.tab || "explore";
      api.showModal(api.helpHtml());
    },
    "new-game": (el, s) => {
      ctx.view.openNewGame(false);
    },
    "toggle-class": (el, s) => {
      const cid = el.dataset.class;
      if (!CLASSES[cid]) return;
      const idx = uiState.pickedClasses.indexOf(cid);
      if (idx !== -1) {
        uiState.pickedClasses.splice(idx, 1);
      } else if (uiState.pickedClasses.length < 3) {
        uiState.pickedClasses.push(cid);
      } else {
        uiState.pickedClasses.shift();
        uiState.pickedClasses.push(cid);
      }
      api.showModal(api.newGameHtml());
    },
    "random-party": (el, s) => {
      const input = document.getElementById("seed-input");
      const curSeed =
        (input && input.value.trim()) || uiState.newGameSeed || "party";
      const rng = makeRng(`${curSeed}:party:${uiState.partyRollSeq++}`);
      uiState.pickedClasses = rng.shuffle(Object.keys(CLASSES)).slice(0, 3);
      api.showModal(api.newGameHtml());
    },
    "close-local": (el, s) => {
      api.closeLocal();
    },
    "loot-equip": (el, s) => {
      if (!uiState.lootState) return;
      const idx = Number(el.dataset.lootIdx);
      const entry = uiState.lootState.entries[idx];
      if (!entry || entry.equippedTo || entry.keptInBag) return;
      const stashIdx = s.stash.indexOf(entry.item);
      if (stashIdx === -1) return;
      const hero = s.party.find((h) => h.id === el.dataset.hero);
      if (!hero) return;
      const prevRef = hero[entry.item.slot];
      const prevItem = prevRef && prevRef !== "none" ? getItem(prevRef) : null;
      game.equipFromStash(stashIdx, hero.id);
      entry.equippedTo = hero.id;
      entry.replacedItem = prevItem;
      api.renderLootModal(false);
    },
    "loot-keep": (el, s) => {
      if (!uiState.lootState) return;
      const idx = Number(el.dataset.lootIdx);
      const entry = uiState.lootState.entries[idx];
      if (!entry || entry.equippedTo || entry.keptInBag) return;
      entry.keptInBag = true;
      api.renderLootModal(false);
    },
    "restart-seed": (el, s) => {
      if (uiState.pickedClasses.length < 1 || uiState.pickedClasses.length > 3)
        return;
      const input = document.getElementById("seed-input");
      const seed =
        (input && input.value.trim()) || uiState.newGameSeed || randomSeed();
      uiState.newGameInitial = false;
      uiState.returnToNewGame = false;
      uiState.localModal = null;
      game.restart(seed, [...uiState.pickedClasses]);
    },
    "random-seed": (el, s) => {
      uiState.newGameSeed = randomSeed();
      uiState.partyRollSeq = 0;
      const input = document.getElementById("seed-input");
      if (input) input.value = uiState.newGameSeed;
    },
    "zoom-in": (el, s) => {
      if (ctx.view.renderer)
        ctx.view.renderer.zoomAt(
          1.25,
          ctx.view.renderer.w / 2,
          ctx.view.renderer.h / 2,
        );
    },
    "zoom-out": (el, s) => {
      if (ctx.view.renderer)
        ctx.view.renderer.zoomAt(
          0.8,
          ctx.view.renderer.w / 2,
          ctx.view.renderer.h / 2,
        );
    },
    "center-map": (el, s) => {
      if (ctx.view.renderer) ctx.view.renderer.centerOnParty();
    },
    "combat-target": (el, s) => {
      if (s.combat?.busy) return;
      const uid = el.dataset.uid;
      const targetAlive = s.combat?.enemies?.some(
        (en) => en.uid === uid && en.hp > 0,
      );
      if (!targetAlive) return;
      if (uiState.moveMode) {
        uiState.moveMode = false;
        uiState.selectedTarget = uid;
        api.refresh();
        return;
      }
      const act = activeUnit(s);
      const heroTurn =
        act &&
        act.kind === "hero" &&
        !act.ref.stunned &&
        !act.ref.frozen &&
        !s.combat?.over;
      if (heroTurn && uiState.selectedTarget === uid) {
        const useFocus = uiState.focusMode;
        uiState.focusMode = false;
        game.combatAction("attack", {
          targetUid: uiState.selectedTarget,
          focused: useFocus,
        });
      } else {
        uiState.selectedTarget = uid;
        api.refresh();
      }
    },
    "combat-move-toggle": (el, s) => {
      uiState.moveMode = !uiState.moveMode;
      api.refresh();
    },
    "combat-move": (el, s) => {
      const useFocus = uiState.focusMode;
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("move", {
        row: Number(el.dataset.row),
        col: Number(el.dataset.col),
        focused: useFocus,
      });
    },
    "combat-attack": (el, s) => {
      const useFocus = uiState.focusMode;
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("attack", {
        targetUid: uiState.selectedTarget,
        focused: useFocus,
      });
    },
    "combat-defend": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("defend");
    },
    "combat-speed": (el, s) => {
      game.fastBattle = !game.fastBattle;
      api.refresh();
    },
    "combat-potion": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction(
        "potion",
        el.dataset.item || ((s.bag.potion || 0) > 0 ? "potion" : "elixir"),
      );
    },
    "combat-crystal": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("focus_crystal");
    },
    "combat-flee": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("flee");
    },
    "event-choice": (el, s) => {
      uiState.eventHeroId = null;
      uiState.eventFocus = 0;
      game.pickEventChoice(Number(el.dataset.idx));
    },
    "event-choice-back": (el, s) => {
      uiState.eventHeroId = null;
      uiState.eventFocus = 0;
      game.backEventChoice();
    },
    "event-hero": (el, s) => {
      uiState.eventHeroId = el.dataset.hero;
      uiState.eventFocus = 0;
      api.refresh();
    },
    "event-focus": (el, s) => {
      uiState.eventFocus = Math.max(
        0,
        uiState.eventFocus + Number(el.dataset.delta || 0),
      );
      api.refresh();
    },
    "event-roll": (el, s) => {
      game.resolveDice(uiState.eventHeroId, uiState.eventFocus);
    },
    "event-continue": (el, s) => {
      uiState.diceAnimating = false;
      hide3dDice();
      game.finishEvent();
    },
    "traits-roll": (el, s) => {
      game.rollTraitsReveal();
    },
    "traits-continue": (el, s) => {
      uiState.diceAnimating = false;
      hide3dDice();
      game.finishTraitsReveal();
    },
    "shrine-hero": (el, s) => {
      uiState.shrineHeroId = el.dataset.hero;
      api.refresh();
    },
    "shrine-stat": (el, s) => {
      game.resolveShrine(uiState.shrineHeroId, el.dataset.stat);
    },
    "dungeon-roll": (el, s) => {
      game.resolveDungeonCheck(uiState.eventHeroId, uiState.eventFocus);
    },
    "dungeon-enter-check": (el, s) => {
      uiState.diceAnimating = false;
      hide3dDice();
      game.enterDungeon("check");
    },
    "dungeon-bomb": (el, s) => {
      game.enterDungeon("bomb");
    },
    "dungeon-storm": (el, s) => {
      game.enterDungeon("storm");
    },
    "dungeon-retreat": (el, s) => {
      uiState.diceAnimating = false;
      hide3dDice();
      game.retreatDungeon();
    },
    "dungeon-next": (el, s) => {
      game.continueDungeonRoom();
    },
    "boss-next": (el, s) => {
      game.continueBossPhase();
    },
    "dungeon-supply": (el, s) => {
      game.useDungeonSupply(el.dataset.hero, el.dataset.item);
    },
    "buy-consumable": (el, s) => {
      game.buyConsumable(el.dataset.item);
    },
    "buy-equip": (el, s) => {
      const idx = Number(el.dataset.idx);
      uiState.equipFor =
        Number.isInteger(idx) && uiState.equipFor !== idx ? idx : null;
      api.refresh();
    },
    "buy-support": (el, s) => {
      game.buySupportGem(Number(el.dataset.idx));
    },
    "reroll-shop": (el, s) => {
      uiState.equipFor = null;
      game.rerollShop();
    },
    "open-supports": (el, s) => {
      uiState.supGemIdx = s.supportGems?.length === 1 ? 0 : null;
      api.openLocal("supports", api.supportsModalHtml(s, el.dataset.hero));
    },
    "bag-support": (el, s) => {
      const idx = Number(el.dataset.idx);
      const sgId = (s.supportGems || [])[idx];
      let pickH = s.party[0]?.id;
      if (sgId) {
        const fitHero = s.party.find((h) =>
          (CLASSES[h.classId]?.skills || []).some((sid) =>
            canSocketSupport(h, sid, sgId),
          ),
        );
        if (fitHero) pickH = fitHero.id;
      }
      uiState.supGemIdx = Number.isInteger(idx) ? idx : null;
      api.openLocal("supports", api.supportsModalHtml(s, pickH));
    },
    "pick-support-hero": (el, s) => {
      api.showModal(api.supportsModalHtml(s, el.dataset.hero));
    },
    "pick-support-gem": (el, s) => {
      const idx = Number(el.dataset.idx);
      uiState.supGemIdx = uiState.supGemIdx === idx ? null : idx;
      api.showModal(api.supportsModalHtml(s, uiState.supHeroId));
    },
    "socket-support": (el, s) => {
      const gi = uiState.supGemIdx;
      uiState.supGemIdx = null;
      if (gi !== null) {
        game.socketSupport(uiState.supHeroId, el.dataset.skill, gi);
      }
      if (game.state.supportGems?.length === 1) uiState.supGemIdx = 0;
      api.showModal(api.supportsModalHtml(game.state, uiState.supHeroId));
    },
    "unsocket-support": (el, s) => {
      game.unsocketSupport(
        el.dataset.hero,
        el.dataset.skill,
        Number(el.dataset.slot),
      );
      if (uiState.supGemIdx === null && game.state.supportGems?.length === 1) {
        uiState.supGemIdx = 0;
      }
      api.showModal(api.supportsModalHtml(game.state, el.dataset.hero));
    },
    "open-levelup": (el, s) => {
      if (!game.canLevelUp()) return;
      const html = api.levelUpHtml(s, el.dataset.hero);
      if (html) api.openLocal("levelup", html);
    },
    "pick-level-stat": (el, s) => {
      const hid = uiState.lvlHeroId;
      if (!hid) return;
      const res = game.pickLevelStat(hid, el.dataset.stat);
      if (!res) return;
      const html = api.levelUpHtml(game.state, hid);
      if (html) api.showModal(html);
      else api.closeLocal();
    },
    "pick-level-perk": (el, s) => {
      const hid = uiState.lvlHeroId;
      if (!hid) return;
      const res = game.pickLevelPerk(hid, el.dataset.perk);
      if (!res) return;
      const html = api.levelUpHtml(game.state, hid);
      if (html) api.showModal(html);
      else api.closeLocal();
    },
    "combat-bomb": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("bomb");
    },
    "combat-buff": (el, s) => {
      uiState.moveMode = false;
      uiState.focusMode = false;
      game.combatAction("combat_buff", el.dataset.item);
    },
    "equip-hero": (el, s) => {
      const idx = uiState.equipFor;
      uiState.equipFor = null;
      if (idx !== null) game.buyEquip(idx, el.dataset.hero);
    },
    "stash-item": (el, s) => {
      if (s.phase === "explore" || s.phase === "town") {
        api.openLocal("stash", api.stashModalHtml(s, Number(el.dataset.idx)));
      }
    },
    "stash-equip": (el, s) => {
      uiState.localModal = null;
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.townEquipIdx = null;
      game.equipFromStash(Number(el.dataset.idx), el.dataset.hero);
      api.hideModal();
    },
    "town-tab": (el, s) => {
      uiState.townTab = [
        "shop",
        "healer",
        "stash",
        "forge",
        "recruit",
      ].includes(el.dataset.tab)
        ? el.dataset.tab
        : "shop";
      uiState.equipFor = null;
      uiState.townEquipIdx = null;
      uiState.claimContractId = null;
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.forgeGemIdx = null;
      uiState.forgeSmeltPicks = [];
      uiState.forgeWeirdPicks = [];
      api.hideShopTip();
      api.refresh();
    },
    "town-stash-pick": (el, s) => {
      uiState.townEquipIdx =
        uiState.townEquipIdx === Number(el.dataset.idx)
          ? null
          : Number(el.dataset.idx);
      api.refresh();
    },
    "town-stash-cancel": (el, s) => {
      uiState.townEquipIdx = null;
      api.refresh();
    },
    "town-stash-equip": (el, s) => {
      const idx = uiState.townEquipIdx;
      uiState.townEquipIdx = null;
      if (idx !== null) game.equipFromStash(idx, el.dataset.hero);
    },
    "forge-tab": (el, s) => {
      uiState.forgeTab = ["upgrade", "affix", "gems"].includes(el.dataset.tab)
        ? el.dataset.tab
        : "upgrade";
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.forgeGemIdx = null;
      uiState.forgeSmeltPicks = [];
      uiState.forgeWeirdPicks = [];
      api.refresh();
    },
    "forge-help-toggle": (el, s) => {
      uiState.forgeHelpOpen = !uiState.forgeHelpOpen;
      api.refresh();
    },
    "forge-pick-gem": (el, s) => {
      uiState.forgeGemIdx = Number(el.dataset.idx);
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.forgeSmeltPicks = [];
      api.refresh();
    },
    "forge-cancel-gem": (el, s) => {
      uiState.forgeGemIdx = null;
      api.refresh();
    },
    "forge-socket-gem": (el, s) => {
      const gi = uiState.forgeGemIdx;
      uiState.forgeGemIdx = null;
      uiState.forgeSmeltPicks = [];
      if (gi !== null) {
        game.socketGemToHero(el.dataset.hero, el.dataset.slot, gi);
      }
    },
    "forge-smelt-toggle": (el, s) => {
      const gi = Number(el.dataset.idx);
      const pos = uiState.forgeSmeltPicks.indexOf(gi);
      if (pos !== -1) {
        uiState.forgeSmeltPicks.splice(pos, 1);
      } else {
        if (uiState.forgeSmeltPicks.length >= 3)
          uiState.forgeSmeltPicks.shift();
        uiState.forgeSmeltPicks.push(gi);
      }
      api.refresh();
    },
    "forge-smelt-auto": (el, s) => {
      const simpleIdxs = (s.gems || [])
        .map((gid, i) => (GEMS[gid]?.kind === "simple" ? i : -1))
        .filter((i) => i !== -1);
      uiState.forgeSmeltPicks = simpleIdxs.slice(0, 3);
      api.refresh();
    },
    "forge-smelt-run": (el, s) => {
      const picks = [...uiState.forgeSmeltPicks];
      uiState.forgeSmeltPicks = [];
      game.smeltGems(picks);
    },
    "forge-weird-toggle": (el, s) => {
      const gi = Number(el.dataset.idx);
      const pos = uiState.forgeWeirdPicks.indexOf(gi);
      if (pos !== -1) {
        uiState.forgeWeirdPicks.splice(pos, 1);
      } else {
        if (uiState.forgeWeirdPicks.length >= 2)
          uiState.forgeWeirdPicks.shift();
        uiState.forgeWeirdPicks.push(gi);
      }
      api.refresh();
    },
    "forge-weird-run": (el, s) => {
      const picks = [...uiState.forgeWeirdPicks];
      uiState.forgeWeirdPicks = [];
      game.reforgeWeirdGems(picks);
    },
    "forge-unsocket-break": (el, s) => {
      game.unsocketGemFromHero(
        el.dataset.hero,
        el.dataset.slot,
        Number(el.dataset.gidx),
        false,
      );
    },
    "forge-unsocket-keep": (el, s) => {
      game.unsocketGemFromHero(
        el.dataset.hero,
        el.dataset.slot,
        Number(el.dataset.gidx),
        true,
      );
    },
    "forge-salvage": (el, s) => {
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.townEquipIdx = null;
      game.salvageStashItem(Number(el.dataset.idx));
    },
    "forge-upgrade": (el, s) => {
      game.upgradeHeroItem(el.dataset.hero, el.dataset.slot);
    },
    "forge-add-socket": (el, s) => {
      game.addSocketToHero(el.dataset.hero, el.dataset.slot);
    },
    "forge-pick-affix": (el, s) => {
      uiState.forgeDonorIdx = Number(el.dataset.idx);
      uiState.forgeAffixIdx = Number(el.dataset.af);
      api.refresh();
    },
    "forge-cancel-affix": (el, s) => {
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      api.refresh();
    },
    "forge-apply-affix": (el, s) => {
      const dIdx = uiState.forgeDonorIdx;
      const aIdx = uiState.forgeAffixIdx;
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      if (dIdx !== null && aIdx !== null) {
        game.transferAffixToHero(el.dataset.hero, el.dataset.slot, dIdx, aIdx);
      }
    },
    "stash-lock": (el, s) => {
      const idx = Number(el.dataset.idx);
      game.toggleStashLock(idx);
      if (uiState.localModal === "stash") {
        api.showModal(api.stashModalHtml(game.state, idx));
      }
    },
    "stash-sell": (el, s) => {
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.townEquipIdx = null;
      game.sellStashItem(Number(el.dataset.idx));
    },
    "stash-drop": (el, s) => {
      uiState.localModal = null;
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
      uiState.townEquipIdx = null;
      game.dropStashItem(Number(el.dataset.idx));
      api.hideModal();
    },
    "equip-cancel": (el, s) => {
      uiState.equipFor = null;
      api.refresh();
    },
    rest: (el, s) => {
      game.rest();
    },
    "healer-revive": (el, s) => {
      game.healerRevive(el.dataset.hero);
    },
    "healer-mend": (el, s) => {
      game.healerMend(el.dataset.hero);
    },
    "hire-recruit": (el, s) => {
      game.hireRecruit(Number(el.dataset.idx));
    },
    "accept-contract": (el, s) => {
      game.acceptTownContract();
    },
    "abandon-contract": (el, s) => {
      game.abandonActiveContract(el.dataset.id);
    },
    "focus-contract": (el, s) => {
      if (ctx.view.renderer && el.dataset.key) {
        const [q, r] = el.dataset.key.split(",").map(Number);
        ctx.view.renderer.centerOnHex(q, r);
      }
    },
    "open-claim-contract": (el, s) => {
      uiState.claimContractId = el.dataset.id;
      api.refresh();
    },
    "cancel-claim-contract": (el, s) => {
      uiState.claimContractId = null;
      api.refresh();
    },
    "pick-contract-reward": (el, s) => {
      const cid = el.dataset.id;
      uiState.claimContractId = null;
      game.claimTownContract(cid, Number(el.dataset.idx));
    },
    "leave-town": (el, s) => {
      uiState.equipFor = null;
      uiState.townEquipIdx = null;
      game.leaveTown();
    },
    "bag-item": (el, s) => {
      const id = el.dataset.item;
      const item = CONSUMABLES[id];
      if (!item || !(s.bag[id] || 0)) return;
      if (item.kind === "bomb") {
        if (s.phase === "combat") game.combatAction("bomb");
        else api.toast("Бомбу можно бросить только в бою!");
      } else if (item.kind === "combat_buff") {
        if (s.phase === "combat") game.combatAction("combat_buff", id);
        else api.toast("Этот настой применяется только в бою!");
      } else if (item.kind === "tool") {
        api.toast(
          "Клещи ювелира используются в Кузнице, чтобы достать камень целым.",
        );
      } else if (s.phase === "explore") {
        if (item.kind === "heal" || item.kind === "focus") {
          uiState.potionItem = id;
          api.openLocal("potion", api.potionHtml(s));
        } else {
          game.useExploreItem(id);
        }
      }
    },
    "potion-hero": (el, s) => {
      uiState.localModal = null;
      game.usePotion(el.dataset.hero, uiState.potionItem);
      api.hideModal();
    },
    "toggle-music": (el, s) => {
      const on = music.toggle();
      sfx.muted = !on;
      if (on) music.play(api.desiredTrack());
      if (els.musicBtn) els.musicBtn.textContent = on ? "🎵" : "🔇";
    },
  };

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const action = el.dataset.action;
    const s = game.state;
    const handler = ACTIONS[action];
    if (handler) handler(el, s);
  });

  document.addEventListener("keydown", (e) => {
    if (
      e.target &&
      (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
    )
      return;
    const s = game.state;

    if (s.phase === "combat" && !uiState.localModal) {
      const c = s.combat;
      const act = activeUnit(s);
      const heroTurn = !!(
        c &&
        !c.over &&
        !c.busy &&
        act &&
        act.kind === "hero" &&
        !act.ref.stunned &&
        !act.ref.frozen
      );
      if (e.code === "Escape") {
        if (uiState.moveMode) {
          uiState.moveMode = false;
          api.refresh();
        } else if (uiState.focusMode) {
          uiState.focusMode = false;
          api.refresh();
        }
        return;
      }
      if (!heroTurn) return;

      if (e.code === "Tab") {
        e.preventDefault();
        const alive = c.enemies.filter((en) => en.hp > 0);
        if (alive.length > 1) {
          const curIdx = alive.findIndex(
            (en) => en.uid === uiState.selectedTarget,
          );
          uiState.selectedTarget = alive[(curIdx + 1) % alive.length].uid;
          api.refresh();
        }
        return;
      }
      if (e.code === "KeyF") {
        if ((act.ref.focus || 0) > 0) {
          uiState.focusMode = !uiState.focusMode;
          api.refresh();
        }
        return;
      }
      if (e.code === "Digit1") {
        if (uiState.selectedTarget) {
          const useFocus = uiState.focusMode;
          uiState.moveMode = false;
          uiState.focusMode = false;
          game.combatAction("attack", {
            targetUid: uiState.selectedTarget,
            focused: useFocus,
          });
        }
        return;
      }
      if (e.code === "Digit2" || e.code === "Digit3") {
        const idx = e.code === "Digit2" ? 0 : 1;
        const sid = (CLASSES[act.ref.classId].skills || [])[idx];
        const sk = sid ? SKILLS[sid] : null;
        const cd = sid && act.ref.cds ? act.ref.cds[sid] || 0 : 0;
        if (sk && cd <= 0 && (!sk.needTarget || uiState.selectedTarget)) {
          const useFocus = uiState.focusMode;
          uiState.moveMode = false;
          uiState.focusMode = false;
          game.combatAction("skill", {
            skillId: sid,
            targetUid: uiState.selectedTarget,
            focused: useFocus,
          });
        }
        return;
      }
      if (e.code === "KeyQ") {
        const wSid = getHeroWeaponSkill(act.ref);
        const sk = wSid ? SKILLS[wSid] : null;
        const cd = wSid && act.ref.cds ? act.ref.cds[wSid] || 0 : 0;
        if (sk && cd <= 0 && (!sk.needTarget || uiState.selectedTarget)) {
          const useFocus = uiState.focusMode;
          uiState.moveMode = false;
          uiState.focusMode = false;
          game.combatAction("skill", {
            skillId: wSid,
            targetUid: uiState.selectedTarget,
            focused: useFocus,
          });
        }
        return;
      }
      if (e.code === "Digit4") {
        uiState.moveMode = !uiState.moveMode;
        api.refresh();
        return;
      }
      if (e.code === "Digit5") {
        uiState.moveMode = false;
        uiState.focusMode = false;
        game.combatAction("defend");
        return;
      }
      return;
    }

    if (s.phase === "event" && uiState.diceAnimating && !uiState.localModal) {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        api.skipCurrentDiceRoll();
      }
      return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      if (!uiState.localModal && s.phase === "explore") game.endTurn();
    } else if (e.code === "KeyH") {
      if (uiState.localModal === "help") api.closeLocal();
      else if (!uiState.localModal && s.phase === "explore") {
        uiState.helpTab = "explore";
        api.openLocal("help", api.helpHtml());
      }
    } else if (e.code === "Escape") {
      if (uiState.localModal === "newgame" && uiState.newGameInitial) return;
      if (uiState.localModal) api.closeLocal();
      else if (s.phase === "town") {
        uiState.equipFor = null;
        game.leaveTown();
      }
    }
  });
}
