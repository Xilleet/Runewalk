// ============================================================
// combat/rewards.js — награды за победу: золото, опыт, расходники,
// трофеи, камни и камни поддержки; попытка побега; подъём павших.
// ============================================================

import { BAL, zoneLoot, CONSUMABLES, SUPPORT_GEMS } from "../data.js";
import { gainXp, addLog } from "../state.js";
import { rollLootItem } from "../loot.js";
import { rollGem, rollSupportGem, GEMS } from "../sockets.js";
import { heroCombatStats } from "./stats.js";
import { enemyTier, currentZone } from "./enemies.js";
import { partyHasPerk, partyHasTrait } from "./heroes.js";

export function combatRewards(state) {
  const c = state.combat;
  const baseEnemies = c.enemies.filter((e) => !e.summoned);
  const pReward = c.patrolReward;
  const bountyBonus = partyHasPerk(state.party, "bounty_hunter") ? 0.25 : 0;
  const traitGoldMod =
    (partyHasTrait(state.party, "greedy") ? 0.2 : 0) +
    (partyHasTrait(state.party, "ascetic") ? -0.15 : 0);
  const goldMult = Math.max(
    0.2,
    (1 +
      bountyBonus +
      traitGoldMod +
      state.party
        .filter((h) => h.hp > 0)
        .reduce((s, h) => s + heroCombatStats(h).goldBonus, 0)) *
      (pReward === "high" ? 1.4 : pReward === "low" ? 0.8 : 1),
  );
  const gold = Math.max(
    1,
    Math.round(baseEnemies.reduce((s, e) => s + e.gold, 0) * goldMult * 0.65),
  );
  const xpTotal = baseEnemies.reduce((s, e) => s + e.xp, 0);
  const share = Math.ceil(
    (xpTotal / state.party.length) * (pReward === "high" ? 1.3 : 1),
  );
  state.gold += gold;
  for (const h of state.party) gainXp(state, h, share);

  const huntsmanBonus = partyHasPerk(state.party, "huntsman") ? 0.15 : 0;
  let drop = null;
  if (
    state.rng.chance(
      Math.min(0.95, (pReward === "high" ? 0.65 : 0.4) + huntsmanBonus),
    )
  ) {
    drop = state.rng.pick([
      "potion",
      "bomb",
      "tonic",
      "scroll_map",
      "elixir",
      "focus_crystal",
    ]);
    state.bag[drop] = (state.bag[drop] || 0) + 1;
  }

  const items = [];
  const tier = enemyTier(state);
  const z = currentZone(state);
  const zLoot = zoneLoot(z);
  const baseGearChance = Math.min(
    BAL.gearDrop.cap,
    zLoot.gear + baseEnemies.length * BAL.gearDrop.perEnemy,
  );
  const gearChance =
    pReward === "high"
      ? Math.min(0.95, baseGearChance + 0.25)
      : pReward === "low"
        ? Math.max(0.15, baseGearChance - 0.15)
        : baseGearChance;
  const minRarity =
    pReward === "high"
      ? zLoot.highRarity
      : zLoot.minRarity === "common" && tier >= 3
        ? "uncommon"
        : zLoot.minRarity;
  if (state.rng.chance(gearChance)) {
    const it = rollLootItem(state.rng, tier, minRarity, z, state.party);
    state.stash.push(it);
    items.push(it);
  }

  let gem = null;
  const baseGemChance = zLoot.gem;
  const gemChance = Math.min(
    0.95,
    (pReward === "high"
      ? Math.min(0.85, baseGemChance + 0.25)
      : pReward === "low"
        ? Math.max(0.05, baseGemChance - 0.08)
        : baseGemChance) + huntsmanBonus,
  );
  if (state.rng.chance(gemChance)) {
    gem = rollGem(state.rng, z, pReward === "high" || baseEnemies.length >= 3);
    state.gems = state.gems || [];
    state.gems.push(gem);
  }

  let supportGem = null;
  const supChance = pReward === "high" ? 0.45 : z >= 2 ? 0.14 : 0.06;
  if (state.rng.chance(supChance)) {
    supportGem = rollSupportGem(state.rng, state.party, z, true);
    if (supportGem) {
      state.supportGems = state.supportGems || [];
      state.supportGems.push(supportGem);
    }
  }

  let shards = 0;
  if (pReward === "high") {
    shards = 3 + z * 2;
    state.shards = (state.shards || 0) + shards;
  }

  const dropTxt = drop
    ? `, найден ${CONSUMABLES[drop].emoji} ${CONSUMABLES[drop].name}`
    : "";
  const gearTxt = items.length
    ? `, трофей: ${items[0].emoji} ${items[0].name}`
    : "";
  const gemTxt = gem ? `, камень: ${GEMS[gem].emoji} ${GEMS[gem].name}` : "";
  const supTxt =
    supportGem && SUPPORT_GEMS[supportGem]
      ? `, поддержка: ${SUPPORT_GEMS[supportGem].emoji} ${SUPPORT_GEMS[supportGem].name}`
      : "";
  const shardTxt = shards ? `, +${shards}🔩 осколков` : "";
  addLog(
    state,
    `🏆 Победа! +${gold} золота, +${share} опыта${dropTxt}${gearTxt}${gemTxt}${supTxt}${shardTxt}.`,
    "gold",
  );
  return { gold, xp: share, drop, items, gem, supportGem, shards };
}
export function attemptFlee(state) {
  const alive = state.party.filter((h) => h.hp > 0);
  const avgAgi =
    alive.reduce((s, h) => s + h.stats.agi, 0) / Math.max(1, alive.length);
  const bonus =
    (partyHasPerk(state.party, "quick_hands") ? 0.15 : 0) +
    (partyHasTrait(state.party, "coward") ? 0.15 : 0) +
    (partyHasTrait(state.party, "brave") ? -0.15 : 0);
  const p = Math.max(0.15, Math.min(0.95, 0.45 + avgAgi * 0.02 + bonus));
  return state.rng.chance(p);
}
export function reviveDowned(state) {
  for (const h of state.party) {
    if (h.hp <= 0) {
      h.hp = Math.max(1, Math.floor(h.maxHp * 0.15));
      h.injured = true;
      addLog(
        state,
        `🩹 ${h.name} приходит в себя с травмой (15% ОЗ, −1 к урону, −10% точности). Снимается ночлегом, у Лекаря или в шатре.`,
        "bad",
      );
    } else {
      const { regen } = heroCombatStats(h);
      if (regen > 0 && h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + regen);
      }
    }
    h.defending = false;
    h.riposte = false;
    h.weakened = false;
    h.stunned = false;
    h.chilled = 0;
    h.frozen = false;
    h._oathCharge = 0;
    h._smokeCrit = false;
    h._bountyUsed = false;
    h.bulwarkAll = false;
    h._bulwarkFocusReady = false;
    h._salveBuff = false;
    h._oilBuff = false;
    delete h.cds;
  }
}
