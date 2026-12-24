// ============================================================
// combat/engine.js — движок хода: старт боя, порядок инициативы,
// начало хода юнита, продвижение боя.
// ============================================================

import { ENEMIES } from "../data.js";
import { addLog, isNight } from "../state.js";
import {
  generateBattlefield,
  onUnitStartTurnTile,
  tickBattlefieldRound,
} from "../battlefield.js";
import { enemyTier, makeEnemy } from "./enemies.js";
import { assignGridPositions } from "./grid.js";
import { rollEnemyIntent } from "./intent.js";
import { heroCombatStats } from "./stats.js";
import { heroHasPerk, partyHasPerk, heroHasTrait } from "./heroes.js";

export function startCombat(state, enemyIds, opts = {}) {
  const tier = enemyTier(state);
  const night = isNight(state);
  const idCounts = {};
  for (const id of enemyIds) idCounts[id] = (idCounts[id] || 0) + 1;
  const idSeen = {};
  const enemies = enemyIds.map((id) => {
    const e = makeEnemy(
      id,
      state.rng,
      tier,
      !!opts.boss && id === "lich" && state.bossEmpowered,
      night,
    );
    if (opts.boss && id === "lich") {
      const pMult = opts.lichHpMult || 1;
      const wMult =
        (state.lichWeakened || 0) > 0
          ? Math.max(0.7, 1 - 0.1 * state.lichWeakened)
          : 1;
      e.maxHp = Math.max(20, Math.round(e.maxHp * pMult * wMult));
      e.hp = e.maxHp;
    } else if (opts.boss && state.bossEmpowered && id === "ice_crystal") {
      e.maxHp = Math.round(e.maxHp * 1.2);
      e.hp = e.maxHp;
      e.bonus += 1;
    } else if (opts.bossGuard && id !== "lich" && id !== "ice_crystal") {
      e.maxHp = Math.round(e.maxHp * 1.2);
      e.hp = e.maxHp;
      e.def += 1;
    }
    if (idCounts[id] > 1) {
      idSeen[id] = (idSeen[id] || 0) + 1;
      e.num = idSeen[id];
      e.name = `${e.name} #${e.num}`;
    }
    return e;
  });
  if (opts.dungeonMod) {
    for (const e of enemies) {
      if (opts.dungeonMod.hpMult && opts.dungeonMod.hpMult < 1) {
        e.hp = Math.max(1, Math.round(e.hp * opts.dungeonMod.hpMult));
      }
      if (opts.dungeonMod.weakened) e.weakened = true;
    }
  }
  if (opts.dungeonGuardian && enemies.length) {
    const guard = enemies[enemies.length - 1];
    guard.elite = true;
    guard.name = `Хранитель (${guard.name})`;
    guard.maxHp = Math.round(guard.maxHp * 1.5);
    guard.hp = guard.maxHp;
    guard.bonus += 3;
    guard.def += 1;
    guard.xp = Math.round(guard.xp * 1.5);
    guard.gold = Math.round(guard.gold * 1.6);
  }
  for (const h of state.party) {
    h.cds = {};
    h.defending = false;
    h.riposte = false;
    h.weakened =
      opts.ambushed && h.hp > 0 && heroHasTrait(h, "coward") ? 1 : false;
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
  }
  state.combat = {
    enemies,
    allies: [],
    round: 1,
    order: [],
    idx: 0,
    over: false,
    busy: false,
    biome: opts.biome || "plains",
    boss: !!opts.boss,
    bossPhase: opts.bossPhase ?? null,
    bossTitle: opts.bossTitle || null,
    dungeonKey: opts.dungeonKey || null,
    dungeonRoom: opts.dungeonRoom ?? null,
    dungeonTotal: opts.dungeonTotal ?? null,
    dungeonGuardian: !!opts.dungeonGuardian,
    patrolId: opts.patrolId || null,
    patrolReward: opts.patrolReward || null,
    weather: opts.weather || null,
    tiles: null,
    pendingTileFx: [],
    log: [],
  };
  assignGridPositions(state.party, "hero", state.rng);
  assignGridPositions(enemies, "enemy", state.rng);
  state.combat.tiles = generateBattlefield(
    state.combat.biome,
    state.rng,
    state.party,
    enemies,
    state.combat.weather,
  );
  if (partyHasPerk(state.party, "permafrost") && enemies.length) {
    const victim = state.rng.pick(enemies);
    victim.chilled = Math.max(victim.chilled || 0, 2);
    state.combat.log.push({
      text: `🧊 Вечная мерзлота: ${victim.name} начинает бой с Ознобом!`,
      cls: "cl-hit",
    });
  }
  for (const h of state.party) {
    if (h.hp > 0 && heroHasTrait(h, "cursed_blood") && enemies.length) {
      const victim = state.rng.pick(enemies);
      victim.weakened = Math.max(Number(victim.weakened) || 0, 1);
      state.combat.log.push({
        text: `🌑 Проклятый (${h.name}): ${victim.name} начинает бой ослабленным (−40%)!`,
        cls: "cl-hit",
      });
    }
  }
  buildOrder(state);
  state.phase = "combat";
  addLog(
    state,
    `⚔️ Бой! ${enemies.map((e) => e.name).join(", ")} преграждают путь.`,
    "combat",
  );
  if (night && enemyIds.some((id) => ENEMIES[id]?.undead === true)) {
    state.combat.log.push({
      text: "🌙 Ночь питает нежить: она быстрее и бьёт больнее.",
      cls: "cl-death",
    });
  }
  return state.combat;
}
function unitSpeed(u, state) {
  const chillPen = (u.ref.chilled || 0) > 0 ? 2 : 0;
  let bonus = 0;
  if (u.kind === "hero") {
    if (heroHasPerk(u.ref, "crimson_shadow") && u.ref.grid?.row === 1) {
      bonus += 2;
    }
    if (state && isNight(state)) {
      if (heroHasPerk(u.ref, "dark_gift")) bonus += 1;
      if (heroHasTrait(u.ref, "fatalist")) bonus += 1;
      if (heroHasTrait(u.ref, "lark")) bonus -= 1;
    }
  } else if (
    u.kind === "ally" &&
    state &&
    isNight(state) &&
    partyHasPerk(state.party, "dark_gift")
  ) {
    bonus += 1;
  }
  const base =
    u.kind === "hero"
      ? u.ref.stats.agi + heroCombatStats(u.ref).spdBonus
      : u.ref.speed;
  return Math.max(1, base + bonus - chillPen);
}

function unitAlive(u) {
  return u.ref.hp > 0;
}

function startUnitTurn(state, u) {
  if (!u) return;
  u.ref.defending = false;
  u.ref.riposte = false;
  u.ref.bulwarkAll = false;
  u.ref._bulwarkFocusReady = false;
  if (u.kind === "hero" && u.ref.cds) {
    for (const k of Object.keys(u.ref.cds)) {
      if (u.ref.cds[k] > 0) u.ref.cds[k]--;
    }
  } else if (u.kind === "enemy" && u.ref.hp > 0) {
    const eRegen = ENEMIES[u.ref.id]?.regen || 0;
    if (eRegen > 0 && u.ref.hp < u.ref.maxHp) {
      const healed = Math.min(u.ref.maxHp - u.ref.hp, eRegen);
      u.ref.hp += healed;
      state.combat?.log.push({
        text: `💚 ${u.ref.name} восстанавливает +${healed} ОЗ.`,
        cls: "cl-hit",
      });
    }
  }
  const resist =
    u.kind === "hero" ? heroCombatStats(u.ref).hazardResist || 0 : 0;
  onUnitStartTurnTile(state, u.kind, u.ref, enemyTier(state), resist);
}

function buildOrder(state) {
  const c = state.combat;
  for (const e of c.enemies) {
    e.marked = false;
    e.sundered = false;
    if (e.hp > 0) e.intent = rollEnemyIntent(state, e);
  }
  const units = [
    ...state.party
      .filter((h) => h.hp > 0)
      .map((h) => ({ kind: "hero", ref: h })),
    ...(c.allies || [])
      .filter((a) => a.hp > 0)
      .map((a) => ({ kind: "ally", ref: a })),
    ...c.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({ kind: "enemy", ref: e })),
  ];
  units.sort(
    (a, b) =>
      unitSpeed(b, state) - unitSpeed(a, state) ||
      ((a.kind !== "enemy") === (b.kind !== "enemy")
        ? 0
        : a.kind !== "enemy"
          ? -1
          : 1),
  );
  c.order = units;
  c.idx = 0;
  if (units[0]) startUnitTurn(state, units[0]);
}

export function activeUnit(state) {
  const c = state.combat;
  if (!c || c.over) return null;
  return c.order[c.idx] || null;
}

export function advanceCombat(state) {
  const c = state.combat;
  const prev = c.order[c.idx];
  if (prev && prev.ref && (prev.ref.chilled || 0) > 0) {
    prev.ref.chilled--;
  }
  let guard = 0;
  while (guard < 50) {
    guard++;
    c.idx++;
    if (c.idx >= c.order.length) {
      c.round++;
      tickBattlefieldRound(state);
      if (c.dungeonGuardian && c.enemies.some((e) => e.elite && e.hp > 0)) {
        let healedAny = false;
        for (const e of c.enemies) {
          if (e.hp > 0 && e.hp < e.maxHp) {
            e.hp = Math.min(e.maxHp, e.hp + 3);
            healedAny = true;
          }
        }
        if (healedAny) {
          c.log.push({
            text: "💀 Аура Хранителя подземелья лечит стражей (+3 ОЗ)!",
            cls: "cl-hit",
          });
        }
      }
      buildOrder(state);
    } else {
      const u = c.order[c.idx];
      if (!u || !unitAlive(u)) continue;
      startUnitTurn(state, u);
    }
    const cur = activeUnit(state);
    if (cur && unitAlive(cur)) return;
    if (checkCombatEnd(state)) return;
  }
}

export function checkCombatEnd(state) {
  const c = state.combat;
  if (!c) return null;
  if (c.enemies.every((e) => e.hp <= 0)) return "victory";
  if (state.party.every((h) => h.hp <= 0)) return "defeat";
  return null;
}
