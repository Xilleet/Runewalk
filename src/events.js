// ============================================================
// events.js — события на клетках: случайные встречи, исходы
// кубиковых проверок, святилища, сундуки, камни знаний.
// ============================================================

import {
  DICE_EVENTS,
  CONSUMABLES,
  LORE_TEXTS,
  NIGHT_AMBUSH_BONUS,
  CLASSES,
  STAT_META,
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
  if (r < ambushP + 0.14) {
    const z = currentZone(state);
    const pool = DICE_EVENTS.filter((ev) => !ev.minZone || ev.minZone <= z);
    return { kind: "dice", def: state.rng.pick(pool) };
  }
  return null;
}

export function checkEventChoice(state, choice) {
  const req = choice?.req;
  if (!req) return { ok: true, reason: "" };
  if (req.item && !(state.bag[req.item] > 0)) {
    const item = CONSUMABLES[req.item];
    return {
      ok: false,
      reason: `Нужен расходник: ${item ? `${item.emoji} ${item.name}` : req.item}`,
    };
  }
  if (req.gold && state.gold < req.gold) {
    return { ok: false, reason: `Нужно ${req.gold}🪙 золота` };
  }
  const allowedClasses = req.classIds || (req.classId ? [req.classId] : null);
  if (
    allowedClasses &&
    !state.party.some((h) => allowedClasses.includes(h.classId) && h.hp > 0)
  ) {
    const labels = allowedClasses
      .map((id) => {
        const cls = CLASSES[id];
        return cls ? `${cls.emoji} ${cls.name}` : id;
      })
      .join(" или ");
    return {
      ok: false,
      reason: `Нужен живой ${labels}`,
    };
  }
  return { ok: true, reason: "" };
}

function applyRewardBundle(state, bundle) {
  const parts = [];
  if (!bundle) return parts;

  if (bundle.gold) {
    const before = state.gold;
    state.gold = Math.max(0, state.gold + bundle.gold);
    const diff = state.gold - before;
    if (diff > 0) parts.push(`+${diff}🪙 золота`);
    else if (diff < 0) parts.push(`−${Math.abs(diff)}🪙 золота`);
  }
  if (bundle.xp) {
    for (const h of state.party) gainXp(state, h, bundle.xp);
    parts.push(`+${bundle.xp} опыта`);
  }
  if (bundle.item && CONSUMABLES[bundle.item]) {
    const it = CONSUMABLES[bundle.item];
    state.bag[bundle.item] = (state.bag[bundle.item] || 0) + 1;
    parts.push(`${it.emoji} ${it.name}`);
  }
  if (bundle.gear) {
    const minR = typeof bundle.gear === "string" ? bundle.gear : "uncommon";
    const gear = rollLootItem(
      state.rng,
      enemyTier(state),
      minR,
      currentZone(state),
    );
    state.stash.push(gear);
    parts.push(`${gear.emoji} ${gear.name}`);
  }
  if (bundle.gem) {
    const z = currentZone(state);
    const gemId = rollGem(state.rng, z, z >= 2);
    state.gems = state.gems || [];
    state.gems.push(gemId);
    const g = GEMS[gemId];
    if (g) parts.push(`${g.emoji} ${g.name}`);
  }
  if (bundle.healEach) {
    for (const h of state.party) {
      if (h.hp > 0) h.hp = Math.min(h.maxHp, h.hp + bundle.healEach);
    }
    parts.push(`+${bundle.healEach} ОЗ живым`);
  }
  if (bundle.hpEach) {
    for (const h of state.party) {
      if (h.hp > 0) h.hp = Math.max(0, h.hp - bundle.hpEach);
    }
    parts.push(`каждый −${bundle.hpEach} ОЗ`);
  }
  if (bundle.focusEach) {
    for (const h of state.party) {
      if (h.hp > 0)
        h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + bundle.focusEach);
    }
    parts.push(`+${bundle.focusEach} ⚡ всем`);
  }
  if (bundle.threat) {
    state.threat = Math.max(0, state.threat + bundle.threat);
    parts.push(
      `${bundle.threat > 0 ? `+${bundle.threat}` : `−${Math.abs(bundle.threat)}`} 💀 Угрозы`,
    );
  }
  if (bundle.statPlus) {
    const living = state.party.filter((h) => h.hp > 0);
    if (living.length) {
      const hero = state.rng.pick(living);
      const st =
        bundle.statPlus.stat === "primary"
          ? CLASSES[hero.classId].primary
          : bundle.statPlus.stat;
      const amt = bundle.statPlus.amount || 1;
      hero.stats[st] += amt;
      if (st === "vit") {
        hero.maxHp += 2 * amt;
        hero.hp += 2 * amt;
      }
      parts.push(
        `${hero.name}: +${amt} ${STAT_META[st].icon} ${STAT_META[st].name}`,
      );
    }
  }
  return parts;
}

export function applyAutoChoice(state, def, choice) {
  state.stats.events++;
  const costParts = [];
  const req = choice.req;
  if (req?.item && CONSUMABLES[req.item]) {
    state.bag[req.item]--;
    const it = CONSUMABLES[req.item];
    costParts.push(`−1 ${it.emoji} ${it.name}`);
  }
  if (req?.gold) {
    state.gold = Math.max(0, state.gold - req.gold);
    costParts.push(`−${req.gold}🪙 золота`);
  }

  const gainParts = applyRewardBundle(state, choice.reward);
  const allParts = [...costParts, ...gainParts];
  const tone =
    choice.tone ||
    (gainParts.length === 0 && costParts.length === 0 ? "system" : "good");
  const summary = allParts.length ? ` (${allParts.join(", ")})` : "";
  addLog(
    state,
    `🎲 ${def.title}: ${choice.label}${summary}.`,
    tone === "bad"
      ? "bad"
      : tone === "gold"
        ? "gold"
        : tone === "heal"
          ? "good"
          : "system",
  );
  return {
    text: choice.outcomeText || "",
    parts: allParts,
    tone,
  };
}

// Применение исхода кубикового события. Возвращает true, если отряд жив.
export function applyEventOutcome(state, def, passed, choice = null) {
  state.stats.events++;
  const src = choice || def;
  if (passed) {
    const parts = applyRewardBundle(state, src.success || {});
    addLog(state, `🎲 ${def.title}: успех! ${parts.join(", ")}.`, "good");
    return partyAlive(state);
  }
  const f = src.fail || {};
  // Поддержка старого формата fail.gold (положительное число = потеря) и отрицательного
  const failBundle =
    typeof f.gold === "number" && f.gold > 0 ? { ...f, gold: -f.gold } : f;
  const parts = applyRewardBundle(state, failBundle);
  addLog(state, `🎲 ${def.title}: провал… ${parts.join(", ")}.`, "bad");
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
