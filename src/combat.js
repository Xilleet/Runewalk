// ============================================================
// combat.js — пошаговый бой: инициатива по скорости, попадания,
// криты, защита, награды. Чистая логика, UI только отображает.
// ============================================================

import {
  ENEMIES,
  AMBUSH_POOLS,
  NIGHT_UNDEAD_BONUS,
  CONSUMABLES,
} from "./data.js";
import { addLog, gainXp, isNight } from "./state.js";
import { getItem, rollLootItem } from "./loot.js";

const UNDEAD = new Set(["skeleton", "wraith", "lich"]);

let uidCounter = 0;

export function enemyTier(state) {
  return Math.min(3, 1 + Math.floor((state.turn - 1) / 8));
}

export function makeEnemy(id, rng, tier, empowered = false, night = false) {
  const t = ENEMIES[id];
  const scale = 1 + 0.18 * (tier - 1);
  const m = empowered ? 1.5 : 1;
  const nightBuff = night && UNDEAD.has(id);
  const hp = Math.round(t.hp * scale * m);
  return {
    uid: "e" + ++uidCounter,
    id,
    name: (empowered ? "Пробуждённый " : "") + t.name,
    emoji: t.emoji,
    hp,
    maxHp: hp,
    dmg: t.dmg,
    bonus:
      t.bonus +
      (tier - 1) +
      (empowered ? 2 : 0) +
      (nightBuff ? NIGHT_UNDEAD_BONUS : 0),
    def: t.def + (empowered ? 1 : 0),
    acc: t.acc,
    eva: t.eva,
    speed: t.spd + (nightBuff ? 1 : 0),
    xp: Math.round(t.xp * scale),
    gold: Math.round(t.gold * scale),
    defending: false,
  };
}

export function pickAmbush(state) {
  const tier = enemyTier(state);
  const pool = AMBUSH_POOLS[tier];
  const count =
    tier === 1 ? state.rng.int(1, 2) : tier === 2 ? 2 : state.rng.int(2, 3);
  return Array.from({ length: count }, () => state.rng.pick(pool));
}

export function dungeonGuardians(state) {
  const tier = Math.min(3, enemyTier(state) + 1);
  const pool = AMBUSH_POOLS[tier];
  return Array.from({ length: 2 }, () => state.rng.pick(pool));
}

const FRONT_ENEMIES = new Set([
  "rat",
  "wolf",
  "goblin",
  "skeleton",
  "bandit",
  "troll",
]);

export function calcHitChance(acc, eva) {
  return Math.min(0.95, Math.max(0.25, acc - eva));
}

function assignGridPositions(units, side, rng) {
  const taken = new Set();
  for (const u of units) {
    const preferFront =
      side === "hero"
        ? u.classId === "warrior"
          ? rng.chance(0.85)
          : rng.chance(0.15)
        : FRONT_ENEMIES.has(u.id)
          ? rng.chance(0.82)
          : rng.chance(0.15);

    const rows = preferFront ? [0, 1] : [1, 0];
    let placed = null;
    for (const row of rows) {
      const freeCols = rng
        .shuffle([0, 1, 2, 3])
        .filter((c) => !taken.has(`${row},${c}`));
      if (freeCols.length) {
        placed = { row, col: freeCols[0] };
        break;
      }
    }
    if (placed) {
      taken.add(`${placed.row},${placed.col}`);
      u.grid = placed;
    }
  }
}

export function getCoverInfo(state, side, unit) {
  if (!unit?.grid || unit.grid.row !== 1 || unit.hp <= 0) {
    return { covered: false, reduction: 0, guardian: null };
  }
  const allies = side === "hero" ? state.party : state.combat?.enemies || [];
  const front = allies.find(
    (a) =>
      a.hp > 0 && a.grid && a.grid.row === 0 && a.grid.col === unit.grid.col,
  );
  if (!front) return { covered: false, reduction: 0, guardian: null };

  const frontDef = side === "hero" ? heroCombatStats(front).def : front.def;
  const strong =
    front.defending || frontDef >= 2 || front.classId === "warrior";
  return { covered: true, reduction: strong ? 0.5 : 0.35, guardian: front };
}

export function startCombat(state, enemyIds, opts = {}) {
  const tier = enemyTier(state);
  const night = isNight(state);
  const enemies = enemyIds.map((id) =>
    makeEnemy(
      id,
      state.rng,
      tier,
      !!opts.boss && id === "lich" && state.bossEmpowered,
      night,
    ),
  );
  state.combat = {
    enemies,
    round: 1,
    order: [],
    idx: 0,
    over: false,
    busy: false,
    biome: opts.biome || "plains",
    boss: !!opts.boss,
    dungeonKey: opts.dungeonKey || null,
    log: [],
  };
  state.combat = {
    enemies,
    round: 1,
    order: [],
    idx: 0,
    over: false,
    boss: !!opts.boss,
    dungeonKey: opts.dungeonKey || null,
    log: [],
  };
  assignGridPositions(state.party, "hero", state.rng);
  assignGridPositions(enemies, "enemy", state.rng);
  buildOrder(state);
  state.phase = "combat";
  addLog(
    state,
    `⚔️ Бой! ${enemies.map((e) => e.name).join(", ")} преграждают путь.`,
    "combat",
  );
  if (night && enemyIds.some((id) => UNDEAD.has(id))) {
    state.combat.log.push({
      text: "🌙 Ночь питает нежить: она быстрее и бьёт больнее.",
      cls: "cl-death",
    });
  }
  return state.combat;
}

function unitSpeed(u) {
  return u.kind === "hero" ? u.ref.stats.agi : u.ref.speed;
}

function unitAlive(u) {
  return u.ref.hp > 0;
}

function buildOrder(state) {
  const c = state.combat;
  const units = [
    ...state.party
      .filter((h) => h.hp > 0)
      .map((h) => ({ kind: "hero", ref: h })),
    ...c.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({ kind: "enemy", ref: e })),
  ];
  units.sort(
    (a, b) =>
      unitSpeed(b) - unitSpeed(a) ||
      (a.kind === b.kind ? 0 : a.kind === "hero" ? -1 : 1),
  );
  c.order = units;
  c.idx = 0;
  if (units[0]) units[0].ref.defending = false;
}

export function activeUnit(state) {
  const c = state.combat;
  if (!c || c.over) return null;
  return c.order[c.idx] || null;
}

export function advanceCombat(state) {
  const c = state.combat;
  let guard = 0;
  do {
    c.idx++;
    if (c.idx >= c.order.length) {
      c.round++;
      buildOrder(state);
      return;
    }
    guard++;
  } while (!unitAlive(c.order[c.idx]) && guard < 50);
  const u = c.order[c.idx];
  if (u) u.ref.defending = false;
}

export function checkCombatEnd(state) {
  const c = state.combat;
  if (!c) return null;
  if (c.enemies.every((e) => e.hp <= 0)) return "victory";
  if (state.party.every((h) => h.hp <= 0)) return "defeat";
  return null;
}

// Боевые характеристики героя, выводимые из экипировки и статов
export function heroCombatStats(h) {
  const w = getItem(h.weapon);
  const a = getItem(h.armor);
  const t = getItem(h.trinket);
  const gear = [w, a, t].filter(Boolean);
  const sum = (k) => gear.reduce((s, g) => s + (g[k] || 0), 0);

  return {
    dmg: w.dmg,
    bonus: Math.floor(h.stats[w.stat] / 3) + sum("dmgBonus"),
    acc: 0.7 + h.stats.agi * 0.015 + sum("acc"),
    eva: h.stats.agi * 0.015 + sum("eva"),
    def: sum("def"),
    crit: 0.08 + h.stats.agi * 0.005 + sum("crit"),
    pierce: sum("pierce"),
    lifesteal: sum("lifesteal"),
    stun: sum("stun"),
    cleave: sum("cleave"),
    thorns: sum("thorns"),
    goldBonus: sum("goldBonus"),
    regen: sum("regen"),
  };
}

export function performAttack(state, attacker, target) {
  const rng = state.rng;
  const c = state.combat;
  const a =
    attacker.kind === "hero"
      ? heroCombatStats(attacker.ref)
      : {
          dmg: attacker.ref.dmg,
          bonus: attacker.ref.bonus,
          acc: attacker.ref.acc,
          eva: attacker.ref.eva,
          def: attacker.ref.def,
          crit: 0.06,
          pierce: 0,
          lifesteal: 0,
          stun: 0,
          cleave: 0,
        };
  const d =
    target.kind === "hero"
      ? heroCombatStats(target.ref)
      : {
          def: target.ref.def,
          eva: target.ref.eva,
          thorns: 0,
        };

  const hitChance = calcHitChance(a.acc, d.eva);
  const hit = rng.next() < hitChance;
  const cover = getCoverInfo(state, target.kind, target.ref);
  const result = {
    hit,
    crit: false,
    dmg: 0,
    killed: false,
    healed: 0,
    stunned: false,
    splash: [],
    thornsDmg: 0,
    covered: cover.covered,
  };

  if (hit) {
    let dmg = rng.int(a.dmg[0], a.dmg[1]) + a.bonus;
    result.crit = rng.chance(a.crit);
    if (result.crit) dmg = Math.round(dmg * 1.7);
    const effDef = Math.max(0, d.def - (a.pierce || 0));
    dmg = Math.max(1, dmg - effDef);
    if (target.ref.defending) dmg = Math.ceil(dmg / 2);
    if (cover.covered)
      dmg = Math.max(1, Math.round(dmg * (1 - cover.reduction)));
    result.dmg = dmg;
    target.ref.hp = Math.max(0, target.ref.hp - dmg);
    result.killed = target.ref.hp <= 0;

    // Вампиризм
    if (a.lifesteal > 0 && attacker.ref.hp < attacker.ref.maxHp) {
      const heal = Math.min(
        attacker.ref.maxHp - attacker.ref.hp,
        Math.max(1, Math.round(dmg * a.lifesteal)),
      );
      if (heal > 0) {
        attacker.ref.hp += heal;
        result.healed = heal;
      }
    }

    // Оглушение
    if (
      !result.killed &&
      target.kind === "enemy" &&
      a.stun > 0 &&
      rng.chance(a.stun)
    ) {
      target.ref.stunned = true;
      result.stunned = true;
    }

    // Рассечение (урон остальным врагам)
    if (attacker.kind === "hero" && a.cleave > 0) {
      for (const other of c.enemies) {
        if (other === target.ref || other.hp <= 0) continue;
        const spDmg = Math.max(1, Math.round(dmg * a.cleave) - other.def);
        other.hp = Math.max(0, other.hp - spDmg);
        const spKilled = other.hp <= 0;
        result.splash.push({
          uid: other.uid,
          dmg: spDmg,
          killed: spKilled,
          name: other.name,
        });
      }
    }
  }

  const aName = attacker.ref.name,
    tName = target.ref.name;
  const coverTag = cover.covered
    ? ` (🧱 −${Math.round(cover.reduction * 100)}%)`
    : "";
  const line = !hit
    ? `${aName} промахивается по ${tName}.`
    : `${aName} ${result.crit ? "💥 критически бьёт" : "бьёт"} ${tName}: −${result.dmg} ОЗ.${coverTag}${result.stunned ? " 💫 Оглушение!" : ""}`;
  c.log.push({ text: line, cls: hit ? "cl-hit" : "cl-miss" });

  for (const sp of result.splash) {
    c.log.push({
      text: `🌪️ Задевает ${sp.name}: −${sp.dmg} ОЗ.`,
      cls: "cl-hit",
    });
    if (sp.killed) {
      const death = `☠️ ${sp.name} повержен!`;
      c.log.push({ text: death, cls: "cl-death" });
      addLog(state, death, "good");
    }
  }

  if (result.killed) {
    const death =
      target.kind === "enemy"
        ? `☠️ ${tName} повержен!`
        : `💔 ${tName} без сознания!`;
    c.log.push({ text: death, cls: "cl-death" });
    addLog(state, death, target.kind === "enemy" ? "good" : "bad");
  }

  // Шипы на броне героя
  if (
    hit &&
    attacker.kind === "enemy" &&
    target.kind === "hero" &&
    d.thorns > 0 &&
    attacker.ref.hp > 0
  ) {
    attacker.ref.hp = Math.max(0, attacker.ref.hp - d.thorns);
    result.thornsDmg = d.thorns;
    c.log.push({
      text: `🌵 Шипы ранят ${aName}: −${d.thorns} ОЗ.`,
      cls: "cl-hit",
    });
    if (attacker.ref.hp <= 0) {
      const death = `☠️ ${aName} погибает о шипы!`;
      c.log.push({ text: death, cls: "cl-death" });
      addLog(state, death, "good");
    }
  }

  if (c.log.length > 30) c.log.shift();
  return result;
}

export function combatRewards(state) {
  const c = state.combat;
  const goldMult =
    1 +
    state.party
      .filter((h) => h.hp > 0)
      .reduce((s, h) => s + heroCombatStats(h).goldBonus, 0);
  const gold = Math.round(c.enemies.reduce((s, e) => s + e.gold, 0) * goldMult);
  const xpTotal = c.enemies.reduce((s, e) => s + e.xp, 0);
  const share = Math.ceil(xpTotal / state.party.length);
  state.gold += gold;
  for (const h of state.party) gainXp(state, h, share);

  let drop = null;
  if (state.rng.chance(0.4)) {
    drop = state.rng.pick(["potion", "bomb", "tonic", "scroll_map", "elixir"]);
    state.bag[drop] = (state.bag[drop] || 0) + 1;
  }

  const items = [];
  const tier = enemyTier(state);
  const gearChance = Math.min(0.85, 0.35 + c.enemies.length * 0.14);
  if (state.rng.chance(gearChance)) {
    const it = rollLootItem(state.rng, tier, tier >= 3 ? "uncommon" : "common");
    state.stash.push(it);
    items.push(it);
  }

  const dropTxt = drop
    ? `, найден ${CONSUMABLES[drop].emoji} ${CONSUMABLES[drop].name}`
    : "";
  const gearTxt = items.length
    ? `, трофей: ${items[0].emoji} ${items[0].name}`
    : "";
  addLog(
    state,
    `🏆 Победа! +${gold} золота, +${share} опыта${dropTxt}${gearTxt}.`,
    "gold",
  );
  return { gold, xp: share, drop, items };
}

export function attemptFlee(state) {
  const alive = state.party.filter((h) => h.hp > 0);
  const avgAgi =
    alive.reduce((s, h) => s + h.stats.agi, 0) / Math.max(1, alive.length);
  const p = Math.min(0.9, 0.45 + avgAgi * 0.02);
  return state.rng.chance(p);
}

export function reviveDowned(state) {
  for (const h of state.party) {
    if (h.hp <= 0) {
      h.hp = Math.max(1, Math.floor(h.maxHp * 0.3));
      addLog(state, `✨ ${h.name} приходит в себя после боя.`, "good");
    } else {
      const { regen } = heroCombatStats(h);
      if (regen > 0 && h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + regen);
      }
    }
    h.defending = false;
  }
}
