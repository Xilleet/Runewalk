// ============================================================
// forge.js — Кузница в городах Зоны 2 и Зоны 3:
// разбор лута на осколки, заточка экипировки и перенос аффиксов.
// ============================================================

import { getItem, mergeBonus, cloneItemInstance, swapEquip } from "./loot.js";
import { addLog } from "./state.js";
import { GEMS, rollWeirdGem, socketsForItem } from "./sockets.js";

export const SMELT_COST = { shards: 4, gold: 20 };
export const REFORGE_WEIRD_COST = { shards: 6, gold: 25 };

export const MAX_UPGRADE = 3;
export const MAX_AFFIXES = 3;
export const MAX_SOCKETS = 4;

const SALVAGE_BY_RARITY = {
  common: 2,
  uncommon: 4,
  rare: 8,
  epic: 14,
  legendary: 24,
};

const UPGRADE_COSTS = [
  { shards: 6, gold: 20 },
  { shards: 12, gold: 40 },
  { shards: 20, gold: 70 },
];

export function salvageValue(ref) {
  const item = getItem(ref);
  if (!item) return 0;
  const base = SALVAGE_BY_RARITY[item.rarity || "common"] || 2;
  return base + (item.upgrade || 0) * 2;
}

export function upgradeCost(ref) {
  const item = getItem(ref);
  if (!item || ref === "none") return null;
  if (item.slot !== "weapon" && item.slot !== "armor") return null;
  const cur = item.upgrade || 0;
  if (cur >= MAX_UPGRADE) return null;
  return UPGRADE_COSTS[cur];
}

export function addSocketCost(ref) {
  const item = getItem(ref);
  if (!item || ref === "none") return null;
  if (
    item.slot !== "weapon" &&
    item.slot !== "armor" &&
    item.slot !== "trinket"
  ) {
    return null;
  }
  const cur = socketsForItem(item);
  if (cur >= MAX_SOCKETS) return null;
  if (cur === 0) return 50;
  if (cur === 1) return 100;
  if (cur === 2) return 200;
  return 400;
}

export function addSocket(state, hero, slot) {
  const ref = hero?.[slot];
  const cost = addSocketCost(ref);
  if (!cost || state.gold < cost) return null;
  const next = cloneItemInstance(ref);
  if (!next) return null;

  state.gold -= cost;
  next.sockets = socketsForItem(next) + 1;
  next.price = (next.price || 20) + Math.round(cost * 0.4);
  hero[slot] = next;
  addLog(
    state,
    `🕳️ Кузнец пробивает гнездо для ${hero.name}: ${next.emoji} ${next.name} (${next.sockets}/${MAX_SOCKETS}, −${cost}🪙).`,
    "epic",
  );
  return next;
}

export function transferCost(targetRef) {
  const item = getItem(targetRef);
  if (!item || targetRef === "none") return null;
  const existing = item.affixes?.length || 0;
  return {
    shards: 10 + existing * 4,
    gold: 35 + existing * 15,
  };
}

export function canTransferAffix(targetRef, affix) {
  const item = getItem(targetRef);
  if (!item || targetRef === "none" || !affix) return false;
  if (affix.slots && !affix.slots.includes(item.slot)) return false;
  const affixes = item.affixes || [];
  if (affixes.length >= MAX_AFFIXES) return false;
  if (affixes.some((a) => a.prefix === affix.prefix)) return false;
  return true;
}

export function salvageItem(state, stashIdx) {
  const ref = state.stash[stashIdx];
  const item = getItem(ref);
  if (!item || item.locked) return null;
  const gain = salvageValue(ref);
  state.stash.splice(stashIdx, 1);
  state.shards = (state.shards || 0) + gain;
  addLog(
    state,
    `♻️ Разобрано: ${item.emoji} ${item.name} (+${gain} осколков).`,
    "gold",
  );
  return { item, gain };
}

export function upgradeItem(state, hero, slot) {
  const ref = hero?.[slot];
  const cost = upgradeCost(ref);
  if (!cost) return null;
  if ((state.shards || 0) < cost.shards || state.gold < cost.gold) return null;

  const next = cloneItemInstance(ref);
  if (!next) return null;

  state.shards -= cost.shards;
  state.gold -= cost.gold;

  const baseName = next.name.replace(/\s*\+\d+$/, "");
  next.upgrade = (next.upgrade || 0) + 1;
  next.name = `${baseName} +${next.upgrade}`;
  next.price = (next.price || 20) + 18;

  if (next.slot === "weapon" && next.dmg) {
    next.dmg = [next.dmg[0] + 1, next.dmg[1] + 1];
  } else if (next.slot === "armor") {
    next.def = (next.def || 0) + 1;
  }

  hero[slot] = next;
  addLog(
    state,
    `⚒️ Кузнец затачивает для ${hero.name}: ${next.emoji} ${next.name} (−${cost.shards}🔩, −${cost.gold}🪙).`,
    "epic",
  );
  return next;
}

export function transferAffix(state, hero, slot, stashIdx, affixIdx) {
  const donorRef = state.stash[stashIdx];
  const donor = getItem(donorRef);
  const affix = donor?.affixes?.[affixIdx];
  const targetRef = hero?.[slot];
  if (!donor || donor.locked || !affix || !canTransferAffix(targetRef, affix))
    return null;

  const cost = transferCost(targetRef);
  if (!cost || (state.shards || 0) < cost.shards || state.gold < cost.gold) {
    return null;
  }

  const next = cloneItemInstance(targetRef);
  if (!next) return null;

  state.shards -= cost.shards;
  state.gold -= cost.gold;
  state.stash.splice(stashIdx, 1);

  const affixCopy = {
    ...affix,
    slots: affix.slots ? [...affix.slots] : null,
    bonus: affix.bonus.stats
      ? { ...affix.bonus, stats: { ...affix.bonus.stats } }
      : { ...affix.bonus },
  };
  next.affixes.push(affixCopy);
  mergeBonus(next, affixCopy.bonus);
  next.price = (next.price || 25) + 22;

  swapEquip(hero, next);

  addLog(
    state,
    `✨ Перенесён аффикс «${affix.prefix}» с ${donor.name} на ${next.emoji} ${next.name} (${hero.name}).`,
    "epic",
  );
  return next;
}

export function smeltSimpleGems(state, indices, zone = 2) {
  if (!Array.isArray(indices) || indices.length !== 3) return null;
  const uniq = [...new Set(indices)];
  if (uniq.length !== 3) return null;
  const gems = state.gems || [];
  for (const idx of uniq) {
    const g = GEMS[gems[idx]];
    if (!g || g.kind !== "simple") return null;
  }
  if ((state.shards || 0) < SMELT_COST.shards || state.gold < SMELT_COST.gold) {
    return null;
  }

  state.shards -= SMELT_COST.shards;
  state.gold -= SMELT_COST.gold;
  for (const idx of uniq.sort((a, b) => b - a)) {
    gems.splice(idx, 1);
  }
  const newGemId = rollWeirdGem(state.rng, zone);
  gems.push(newGemId);
  const ng = GEMS[newGemId];
  addLog(
    state,
    `⚗️ Переплавка: 3 простых камня сплавлены в ${ng.emoji} ${ng.name} (−${SMELT_COST.shards}🔩, −${SMELT_COST.gold}🪙).`,
    "epic",
  );
  return newGemId;
}

// перековка 2 странных камней → 1 другой
export function reforgeWeirdGems(state, indices, zone = 2) {
  if (!Array.isArray(indices) || indices.length !== 2) return null;
  const uniq = [...new Set(indices)];
  if (uniq.length !== 2) return null;
  const gems = state.gems || [];
  const usedIds = new Set();
  for (const idx of uniq) {
    const gid = gems[idx];
    const g = GEMS[gid];
    if (!g || g.kind !== "weird") return null;
    usedIds.add(gid);
  }
  if (
    (state.shards || 0) < REFORGE_WEIRD_COST.shards ||
    state.gold < REFORGE_WEIRD_COST.gold
  ) {
    return null;
  }

  state.shards -= REFORGE_WEIRD_COST.shards;
  state.gold -= REFORGE_WEIRD_COST.gold;
  for (const idx of uniq.sort((a, b) => b - a)) {
    gems.splice(idx, 1);
  }

  const pool = Object.values(GEMS).filter(
    (g) => g.kind === "weird" && g.minZone <= zone && !usedIds.has(g.id),
  );
  const newGemId = pool.length
    ? state.rng.pick(pool).id
    : rollWeirdGem(state.rng, zone);
  gems.push(newGemId);
  const ng = GEMS[newGemId];
  addLog(
    state,
    `🔮 Перековка: 2 странных камня обращены в ${ng.emoji} ${ng.name} (−${REFORGE_WEIRD_COST.shards}🔩, −${REFORGE_WEIRD_COST.gold}🪙).`,
    "epic",
  );
  return newGemId;
}
