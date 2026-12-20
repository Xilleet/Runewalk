// ============================================================
// events.js — события на клетках: случайные встречи, исходы
// кубиковых проверок, святилища, сундуки, камни знаний.
// ============================================================

import {
  DICE_EVENTS,
  CONSUMABLES,
  LORE_TEXTS,
  NIGHT_AMBUSH_BONUS,
} from "./data.js";
import { addLog, gainXp, partyAlive, isNight } from "./state.js";
import { rollLootItem } from "./loot.js";
import { enemyTier, currentZone } from "./combat.js";
import { rollGem, GEMS } from "./sockets.js";

// Что случается, когда отряд встаёт на пустую клетку суши
export function pickArrivalEvent(state) {
  const r = state.rng.next();
  const ambushP = Math.min(
    0.35,
    0.14 + state.threat * 0.004 + (isNight(state) ? NIGHT_AMBUSH_BONUS : 0),
  );
  if (r < ambushP) return { kind: "combat" };
  if (r < ambushP + 0.12)
    return { kind: "dice", def: state.rng.pick(DICE_EVENTS) };
  return null;
}

// Применение исхода кубикового события. Возвращает true, если отряд жив.
export function applyEventOutcome(state, def, passed) {
  state.stats.events++;
  if (passed) {
    const s = def.success || {};
    const parts = [];
    if (s.gold) {
      state.gold += s.gold;
      parts.push(`+${s.gold} золота`);
    }
    if (s.xp) {
      for (const h of state.party) if (h.hp > 0) gainXp(state, h, s.xp);
      parts.push(`+${s.xp} опыта`);
    }
    if (s.item) {
      state.bag[s.item] = (state.bag[s.item] || 0) + 1;
      parts.push(CONSUMABLES[s.item].name);
    }
    addLog(state, `🎲 ${def.title}: успех! ${parts.join(", ")}.`, "good");
  } else {
    const f = def.fail || {};
    const parts = [];
    if (f.hpEach) {
      for (const h of state.party)
        if (h.hp > 0) h.hp = Math.max(0, h.hp - f.hpEach);
      parts.push(`каждый герой −${f.hpEach} ОЗ`);
    }
    if (f.gold) {
      state.gold = Math.max(0, state.gold - f.gold);
      parts.push(`−${f.gold} золота`);
    }
    addLog(state, `🎲 ${def.title}: провал… ${parts.join(", ")}.`, "bad");
  }
  return partyAlive(state);
}

export function shrineBless(state, hero, stat) {
  hero.stats[stat]++;
  if (stat === "vit") {
    hero.maxHp += 2;
    hero.hp += 2;
  }
  hero.focus = hero.maxFocus;
  addLog(
    state,
    `🗿 Святилище озаряет ${hero.name}: +1 ${stat === "str" ? "Силы" : stat === "agi" ? "Ловкости" : stat === "int" ? "Разума" : "Стойкости"} и полный Фокус ⚡.`,
    "epic",
  );
}

export function chestLoot(state) {
  const gold = state.rng.int(20, 48);
  const potions = state.rng.int(1, 2);
  const bonusDrop = state.rng.pick([
    "bomb",
    "tonic",
    "scroll_map",
    "elixir",
    "focus_crystal",
    "extractor",
  ]);
  const xp = 12;
  const z = currentZone(state);
  const item = rollLootItem(
    state.rng,
    Math.min(3, enemyTier(state) + 1),
    z === 3 ? "epic" : "rare",
    z,
  );

  let gem = null;
  if (z === 3 || state.rng.chance(0.75)) {
    gem = rollGem(state.rng, z, true);
    state.gems = state.gems || [];
    state.gems.push(gem);
  }

  state.gold += gold;
  state.bag.potion += potions;
  state.bag[bonusDrop] = (state.bag[bonusDrop] || 0) + 1;
  state.stash.push(item);
  for (const h of state.party) gainXp(state, h, xp);

  const gemTxt = gem ? `, ${GEMS[gem].emoji} ${GEMS[gem].name}` : "";
  addLog(
    state,
    `🎁 Сундук: +${gold} золота, ${item.emoji} ${item.name}${gemTxt}, расходники и +${xp} опыта.`,
    "gold",
  );
  return { gold, potions, bonusDrop, item, xp, gem };
}

export function loreStone(state) {
  const text = state.rng.pick(LORE_TEXTS);
  const xp = 8;
  for (const h of state.party) gainXp(state, h, xp);
  addLog(state, `📜 ${text}`, "epic");
  addLog(state, `Отряд получает +${xp} опыта.`, "good");
  return { text, xp };
}
