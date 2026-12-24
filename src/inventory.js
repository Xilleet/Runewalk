// ============================================================
// inventory.js — сумка, экипировка, камни и камни поддержки,
// кузница и использование предметов на карте. Вынесено из класса
// Game (§5): большинство методов уже делегировали в forge.js/
// loot.js и были обёртками по 10–20 строк.
// ============================================================

import { addLog } from "./state.js";
import { SKILLS, SUPPORT_GEMS, ZONES, CONSUMABLES } from "./data.js";
import { canSocketSupport, partyHasPerk } from "./combat.js";
import {
  getItem,
  swapEquip,
  cloneItemInstance,
  canHeroEquip,
  itemValue,
} from "./loot.js";
import { GEMS, socketsForItem } from "./sockets.js";
import {
  salvageItem,
  upgradeItem,
  addSocket,
  transferAffix,
  smeltSimpleGems,
  reforgeWeirdGems,
} from "./forge.js";
import { sfx } from "./sfx.js";
import { hexDist } from "./hex.js";

// Проверка фазы, когда разрешено управлять камнями поддержки
// (класс Game делегирует сюда из canManageSupports()).
export function canManageSupports(state) {
  return (
    state.phase === "explore" ||
    state.phase === "town" ||
    (state.phase === "event" && state.pendingEvent?.kind === "dungeon_between")
  );
}

export function inventorySocketSupport(game, heroId, skillId, supportIdx) {
  if (!game.canManageSupports()) return;
  const s = game.state;
  const hero = s.party.find((h) => h.id === heroId);
  const sgId = s.supportGems?.[supportIdx];
  if (!hero || !sgId || !canSocketSupport(hero, skillId, sgId)) return;
  s.supportGems.splice(supportIdx, 1);
  hero.supports = hero.supports || {};
  hero.supports[skillId] = hero.supports[skillId] || [];
  hero.supports[skillId].push(sgId);
  const sg = SUPPORT_GEMS[sgId];
  sfx.loot();
  addLog(
    s,
    `💠 ${hero.name} вставляет поддержку «${sg.name}» в «${SKILLS[skillId].name}».`,
    "epic",
  );
  game.refresh();
}

export function inventoryUnsocketSupport(game, heroId, skillId, slotIdx) {
  if (!game.canManageSupports()) return;
  const s = game.state;
  const hero = s.party.find((h) => h.id === heroId);
  const list = hero?.supports?.[skillId];
  if (!hero || !Array.isArray(list) || !list[slotIdx]) return;
  const [sgId] = list.splice(slotIdx, 1);
  s.supportGems = s.supportGems || [];
  s.supportGems.push(sgId);
  sfx.defend();
  game.refresh();
}

export function inventoryEquipFromStash(game, stashIdx, heroId) {
  const s = game.state;
  if (s.phase !== "explore" && s.phase !== "town") return;
  const ref = s.stash[stashIdx];
  const item = getItem(ref);
  const hero = s.party.find((h) => h.id === heroId);
  if (!item || !hero) return;
  if (!canHeroEquip(hero, item)) {
    game.toast(`${hero.name} не может использовать это оружие.`);
    return;
  }
  s.stash.splice(stashIdx, 1);
  const oldRef = swapEquip(hero, ref);
  if (oldRef) s.stash.splice(stashIdx, 0, oldRef);
  addLog(s, `🎒 ${hero.name} надевает ${item.emoji} ${item.name}.`, "info");
  game.refresh();
}

export function inventoryToggleStashLock(game, stashIdx) {
  const s = game.state;
  const ref = s.stash[stashIdx];
  if (!ref) return null;
  const item = typeof ref === "object" ? ref : cloneItemInstance(ref);
  if (!item) return null;
  item.locked = !item.locked;
  s.stash[stashIdx] = item;
  game.refresh();
  return item.locked;
}

export function inventorySellStashItem(game, stashIdx) {
  const s = game.state;
  if (s.phase !== "town") return;
  const ref = s.stash[stashIdx];
  const item = getItem(ref);
  if (!item) return;
  if (item.locked) {
    game.toast("🔒 Предмет заблокирован — сначала снимите замок.");
    return;
  }
  const price = itemValue(item);
  s.stash.splice(stashIdx, 1);
  s.gold += price;
  sfx.gold();
  addLog(
    s,
    `🪙 Продано: ${item.emoji} ${item.name} (+${price} золота).`,
    "gold",
  );
  game.refresh();
}

export function inventoryDropStashItem(game, stashIdx) {
  const s = game.state;
  const ref = s.stash[stashIdx];
  const item = getItem(ref);
  if (!item) return;
  if (item.locked) {
    game.toast("🔒 Предмет заблокирован — сначала снимите замок.");
    return;
  }
  s.stash.splice(stashIdx, 1);
  game.toast(`Предмет «${item.name}» выброшен.`);
  game.refresh();
}

export function inventoryHasForge(game) {
  const s = game.state;
  const cell = s.map.cells.get(s.townKey);
  return (
    s.phase === "town" && !!cell && ZONES[cell.zone || 1]?.hasForge === true
  );
}

export function inventorySalvageStashItem(game, stashIdx) {
  if (!game.hasForge()) return;
  const res = salvageItem(game.state, stashIdx);
  if (!res) return;
  sfx.gold();
  game.toast(`♻️ Получено +${res.gain} осколков`);
  game.refresh();
}

export function inventoryUpgradeHeroItem(game, heroId, slot) {
  if (!game.hasForge()) return;
  const hero = game.state.party.find((h) => h.id === heroId);
  if (!hero) return;
  const res = upgradeItem(game.state, hero, slot);
  if (!res) return;
  sfx.defend();
  game.toast(`⚒️ Заточено: ${res.name}`);
  game.refresh();
}

export function inventoryAddSocketToHero(game, heroId, slot) {
  if (!game.hasForge()) return;
  const hero = game.state.party.find((h) => h.id === heroId);
  if (!hero) return;
  const res = addSocket(game.state, hero, slot);
  if (!res) return;
  sfx.defend();
  game.toast(`🕳️ Новое гнездо: ${res.name} (${res.sockets})`);
  game.refresh();
}

export function inventoryTransferAffixToHero(
  game,
  heroId,
  slot,
  stashIdx,
  affixIdx,
) {
  if (!game.hasForge()) return;
  const hero = game.state.party.find((h) => h.id === heroId);
  if (!hero) return;
  const res = transferAffix(game.state, hero, slot, stashIdx, affixIdx);
  if (!res) return;
  sfx.lvlup();
  game.toast(`✨ Аффикс перенесён на ${res.name}`);
  game.refresh();
}

export function inventorySocketGemToHero(game, heroId, slot, gemIdx) {
  if (!game.hasForge()) return;
  const s = game.state;
  const hero = s.party.find((h) => h.id === heroId);
  const gemId = s.gems?.[gemIdx];
  const gem = GEMS[gemId];
  if (!hero || !gem) return;
  const ref = hero[slot];
  const curItem = getItem(ref);
  if (!curItem || ref === "none") return;
  const maxS = socketsForItem(curItem);
  const curGems = curItem.gems || [];
  if (curGems.length >= maxS) return;

  const next = cloneItemInstance(ref);
  next.gems.push(gemId);
  s.gems.splice(gemIdx, 1);
  swapEquip(hero, next);

  sfx.loot();
  addLog(
    s,
    `💎 ${hero.name} вставляет ${gem.emoji} ${gem.name} в ${next.emoji} ${next.name}.`,
    "epic",
  );
  game.toast(`💎 Инкрустировано: ${gem.name}`);
  game.refresh();
}

export function inventoryUnsocketGemFromHero(
  game,
  heroId,
  slot,
  gemSlotIdx,
  keep = false,
) {
  if (!game.hasForge()) return;
  const s = game.state;
  const hero = s.party.find((h) => h.id === heroId);
  if (!hero) return;
  const ref = hero[slot];
  const curItem = getItem(ref);
  const gemId = curItem?.gems?.[gemSlotIdx];
  const gem = GEMS[gemId];
  if (!curItem || !gem) return;

  if (keep && !(s.bag.extractor > 0)) {
    game.toast("Нужны 🔧 Клещи ювелира, чтобы вынуть камень целым!");
    return;
  }

  const next = cloneItemInstance(ref);
  next.gems.splice(gemSlotIdx, 1);
  swapEquip(hero, next);

  if (keep) {
    s.bag.extractor--;
    s.gems.push(gemId);
    sfx.defend();
    addLog(
      s,
      `🔧 Извлечён целый камень ${gem.emoji} ${gem.name} из ${next.name}.`,
      "good",
    );
    game.toast(`🔧 Камень спасён: ${gem.name}`);
  } else {
    sfx.hit();
    addLog(
      s,
      `💥 Камень ${gem.emoji} ${gem.name} раскололся при извлечении из ${next.name}.`,
      "bad",
    );
    game.toast(`💥 Камень раскололся: ${gem.name}`);
  }
  game.refresh();
}

export function inventorySmeltGems(game, indices) {
  if (!game.hasForge()) return;
  const cell = game.state.map.cells.get(game.state.townKey);
  const res = smeltSimpleGems(game.state, indices, cell?.zone || 2);
  if (!res) return;
  const g = GEMS[res];
  sfx.lvlup();
  game.toast(`⚗️ Получен странный камень: ${g.emoji} ${g.name}!`);
  game.refresh();
}

export function inventoryReforgeWeirdGems(game, indices) {
  if (!game.hasForge()) return;
  const cell = game.state.map.cells.get(game.state.townKey);
  const res = reforgeWeirdGems(game.state, indices, cell?.zone || 2);
  if (!res) return;
  const g = GEMS[res];
  sfx.lvlup();
  game.toast(`🔮 Выкован новый странный камень: ${g.emoji} ${g.name}!`);
  game.refresh();
}

export function inventoryUseExploreItem(game, itemId) {
  const s = game.state;
  if (s.phase !== "explore" || !s.bag[itemId]) return;
  const item = CONSUMABLES[itemId];
  if (!item) return;
  if (item.kind === "ap") {
    s.bag[itemId]--;
    s.ap += item.ap;
    sfx.loot();
    addLog(s, `⚡ Тоник бодрости: +${item.ap} ОД на этот ход.`, "good");
    game.refresh();
  } else if (item.kind === "vision") {
    s.bag[itemId]--;
    sfx.loot();
    for (const c of s.map.cells.values()) {
      if (hexDist(c.q, c.r, s.pos.q, s.pos.r) <= item.radius) c.seen = true;
    }
    addLog(
      s,
      `🦅 Свиток орла раскрывает окрестности на ${item.radius} гекса!`,
      "good",
    );
    game.refresh();
  } else if (item.kind === "camp") {
    if (game.moving) return;
    if (s.ap < 2) {
      game.toast("⛺ Для разбивки лагеря нужно минимум 2 ОД — завершите ход.");
      return;
    }
    const needCamp = s.party.some(
      (h) => h.hp < h.maxHp || (h.focus ?? 0) < (h.maxFocus ?? 3) || h.injured,
    );
    if (!needCamp) {
      game.toast("Отряд полон сил и Фокуса — лагерь не нужен.");
      return;
    }
    s.bag[itemId]--;
    let revived = 0;
    for (const h of s.party) {
      if (h.hp <= 0) {
        h.hp = Math.max(1, Math.round(h.maxHp * 0.5));
        revived++;
      } else {
        h.hp = Math.min(h.maxHp, h.hp + Math.max(2, Math.round(h.maxHp * 0.4)));
      }
      h.injured = false;
    }
    const focusGain = partyHasPerk(s.party, "shield_of_light") ? 2 : 1;
    for (const h of s.party) {
      h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + focusGain);
    }
    sfx.heal();
    addLog(
      s,
      `⛺ Отряд разбивает походный шатёр${revived ? ` (поднято: ${revived})` : ""}: ОЗ и +${focusGain} ⚡ восстановлены, ход завершён.`,
      "good",
    );
    game.toast("⛺ Привал окончен: силы восстановлены, начинается новый ход.");
    game.endTurn();
  }
}

export function inventorySpendFocusForAp(game, heroId) {
  const s = game.state;
  if (s.phase !== "explore" || game.moving) return;
  const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
  if (!hero || hero.focus <= 0) return;
  hero.focus--;
  s.ap += 1;
  sfx.loot();
  addLog(s, `⚡ ${hero.name} тратит 1 Фокус: +1 ОД на этот ход.`, "good");
  game.refresh();
}

export function inventoryUsePotion(game, heroId, itemId) {
  const s = game.state;
  if (s.phase !== "explore") return;
  const hero = s.party.find((h) => h.id === heroId);
  const item = CONSUMABLES[itemId];
  if (!hero || !item || !s.bag[itemId]) return;
  if (hero.hp <= 0) {
    game.toast("Герой без сознания — его поднимут после ближайшей победы.");
    return;
  }
  if (item.kind === "focus") {
    if (hero.focus >= hero.maxFocus) {
      game.toast(`У ${hero.name} уже полный Фокус.`);
      return;
    }
    s.bag[itemId]--;
    hero.focus = Math.min(hero.maxFocus, hero.focus + item.focus);
    sfx.defend();
    addLog(
      s,
      `💠 ${hero.name} использует кристалл фокуса: +${item.focus} ⚡.`,
      "good",
    );
    game.refresh();
    return;
  }
  if (hero.hp >= hero.maxHp) {
    game.toast(`${hero.name} уже полон сил.`);
    return;
  }
  s.bag[itemId]--;
  const healMult =
    1 +
    (hero.traits?.includes("herbalist") ? 0.35 : 0) +
    (hero.traits?.includes("bloodthirsty") ? -0.25 : 0);
  const heal = Math.max(1, Math.round(item.heal * healMult));
  hero.hp = Math.min(hero.maxHp, hero.hp + heal);
  sfx.heal();
  addLog(
    s,
    `🧪 ${hero.name} выпивает ${item.name.toLowerCase()}: +${heal} ОЗ.`,
    "good",
  );
  game.refresh();
}
