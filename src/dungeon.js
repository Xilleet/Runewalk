// ============================================================
// dungeon.js — система 3-этапных подземелий:
// тематическая разведка-проверка под врагов внутри,
// 3 боя с нарастающей сложностью и срыв ритуала Лича в финале.
// ============================================================

import { ENEMIES, ZONES, MAX_ZONE, CONSUMABLES } from "./data.js";
import { sfx } from "./sfx.js";
import { addLog } from "./state.js";
import { currentZone, enemyTier } from "./combat.js";
import { chestLoot } from "./events.js";
import { rollSkillCheck, eventDiceForHero } from "./dice.js";

const DUNGEON_THEMES = {
  ambush: {
    stat: "agi",
    need: 3,
    dice: 5,
    title: "Катакомбы с ловушками",
    text: "Узкие ходы оплетены паутиной и нитями-растяжками. Проскользнув мимо дозора, можно нанести удар в спину первому залу.",
    checkLabel: "Обезвредить растяжки и подкрасться к первому залу",
    successText:
      "Ловушки сняты бесшумно! Вы сбрасываете часть свода на первый дозор: враги в Зале 1 начнут бой с −30% ОЗ и ослаблением, а отряд получает +1 ⚡!",
    failText:
      "Щелчок пружины! Ловушка ранит отряд (−4 ОЗ каждому), а стражи первого зала уже наготове.",
  },
  arcane: {
    stat: "int",
    need: 3,
    dice: 5,
    title: "Осквернённый склеп",
    text: "Стены исписаны холодными рунами Цитадели. Если погасить входную печать, тёмные стражи у врат потеряют часть силы.",
    checkLabel: "Рассеять входную руну ритуала",
    successText:
      "Руна гаснет с сухим треском! Первый зал охвачен смятением: враги начнут бой с −30% ОЗ и ослаблением, а отряд получает +1 ⚡!",
    failText:
      "Символы вспыхивают тёмным огнём (−4 ОЗ каждому). Стражи склепа уже подняли оружие.",
  },
  bastion: {
    stat: "str",
    need: 3,
    dice: 5,
    title: "Подземный бастион",
    text: "Тяжёлую опускную решётку подземелья расклинило камнями. Внутри слышен звон тяжёлой брони и глухие шаги.",
    checkLabel: "Бесшумно поднять решётку и сбить балку на дозор",
    successText:
      "Тяжёлая балка рушится прямо на входной дозор! Враги Зала 1 начнут бой с −30% ОЗ и ослаблением, а отряд получает +1 ⚡!",
    failText:
      "Решётка с грохотом падает обратно (−4 ОЗ каждому от осколков), поднимая тревогу в первом зале.",
  },
};

const STEALTH_IDS = new Set([
  "spider",
  "bandit",
  "sapper",
  "crow",
  "bog_witch",
  "frost_wolf",
  "draugr_archer",
]);
const ARCANE_IDS = new Set([
  "skeleton",
  "wraith",
  "cultist",
  "death_knight",
  "shaman",
  "cryomancer",
  "blizzard_wraith",
  "ghoul",
]);

function pickDungeonTheme(rooms) {
  const counts = { ambush: 0, arcane: 0, bastion: 0 };
  for (const id of rooms.flat()) {
    if (STEALTH_IDS.has(id)) counts.ambush++;
    else if (ARCANE_IDS.has(id)) counts.arcane++;
    else counts.bastion++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  return { key: best, ...DUNGEON_THEMES[best] };
}

function buildDungeonRooms(rng, zone) {
  const cfg = ZONES[zone] || ZONES[1];
  const dPool = cfg.pools.dungeon;
  const ePool = cfg.pools.early || dPool;

  const pickRoom = (pool, count) =>
    Array.from({ length: count }, () => rng.pick(pool));

  // Зал 1: входной дозор (2 врага)
  const room1 = pickRoom([...ePool, ...dPool], 2);
  // Зал 2: переход (2 в Зоне 1, 3 в Зонах 2–4)
  const room2 = pickRoom(dPool, zone >= 2 ? 3 : 2);
  // Зал 3: Чертог Хранителя (2 в Зоне 1, 3 в Зонах 2–4; последний станет Элитным Хранителем)
  const room3 = pickRoom(dPool, zone >= 2 ? 3 : 2);

  return [room1, room2, room3];
}

export function summarizeEnemies(ids) {
  const counts = new Map();
  for (const id of ids) {
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, n]) => {
      const e = ENEMIES[id];
      return e ? `${e.emoji} ${e.name}${n > 1 ? ` ×${n}` : ""}` : id;
    })
    .join(", ");
}

export function createDungeonRun(state, cellKey) {
  const cell = state.map.cells.get(cellKey);
  const zone = cell?.zone || currentZone(state);
  const rooms = buildDungeonRooms(state.rng, zone);
  const theme = pickDungeonTheme(rooms);

  const run = {
    cellKey,
    zone,
    rooms,
    roomIdx: 0,
    theme,
    room1Mod: null, // { hpMult, weakened }
  };
  state.dungeonRun = run;
  return run;
}

export function resolveDungeonEntryRoll(state, heroId, focusSpent = 0) {
  const pe = state.pendingEvent;
  const run = state.dungeonRun;
  if (!pe || pe.kind !== "dungeon_entry" || !run) return null;
  const hero = state.party.find((h) => h.id === heroId && h.hp > 0);
  if (!hero) return null;

  const { stat, dice, need } = run.theme;
  const diceCount = eventDiceForHero(hero, stat, dice);
  const spent = Math.min(
    hero.focus || 0,
    Math.max(0, focusSpent | 0),
    Math.max(0, need - 1),
    2,
    diceCount,
  );
  hero.focus -= spent;
  pe.heroId = heroId;
  pe.diceCount = diceCount;
  pe.result = rollSkillCheck(state.rng, hero.stats[stat], diceCount, spent);
  pe.passed = pe.result.successes >= need;
  return pe;
}

export function applyDungeonEntryOutcome(state, mode) {
  const run = state.dungeonRun;
  if (!run) return { ok: false };

  if (mode === "check") {
    const passed = !!state.pendingEvent?.passed;
    if (passed) {
      run.room1Mod = { hpMult: 0.7, weakened: true };
      for (const h of state.party) {
        if (h.hp > 0) h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + 1);
      }
      addLog(
        state,
        `💀 Подземелье: разведка удалась! Враги Зала 1 ослаблены (−30% ОЗ), отряд +1 ⚡.`,
        "good",
      );
    } else {
      for (const h of state.party) {
        if (h.hp > 0) h.hp = Math.max(0, h.hp - 4);
      }
      const roller = state.party.find(
        (h) => h.id === state.pendingEvent?.heroId,
      );
      let fatNote = "";
      if (
        roller &&
        Array.isArray(roller.traits) &&
        roller.traits.includes("fatalist") &&
        (roller.focus || 0) > 0
      ) {
        roller.focus--;
        fatNote = ` (${roller.name}: −1 ⚡ Фаталист)`;
      }
      addLog(
        state,
        `💀 Подземелье: сработала ловушка на входе (−4 ОЗ каждому)${fatNote}.`,
        "bad",
      );
    }
    return { ok: state.party.some((h) => h.hp > 0) };
  }

  if (mode === "bomb") {
    if (!(state.bag.bomb > 0)) return { ok: false };
    state.bag.bomb--;
    state.threat++;
    run.room1Mod = { hpMult: 0.65, weakened: true };
    addLog(
      state,
      `💣 Взрыв у входа оглушает первый зал подземелья (−35% ОЗ, +1 💀 Угрозы).`,
      "gold",
    );
    return { ok: true };
  }

  // Прямой штурм
  addLog(state, `⚔️ Отряд с боем врывается в первый зал подземелья.`, "combat");
  return { ok: true };
}

export function getDungeonCombatSetup(state) {
  const run = state.dungeonRun;
  if (!run) return null;
  const idx = run.roomIdx;
  return {
    enemyIds: [...run.rooms[idx]],
    opts: {
      dungeonKey: run.cellKey,
      dungeonRoom: idx,
      dungeonTotal: run.rooms.length,
      dungeonMod: idx === 0 ? run.room1Mod : null,
      dungeonGuardian: idx === run.rooms.length - 1,
    },
  };
}

export function calcDungeonRoomRewards(state, roomIdx, cell) {
  const paidBefore = cell?.paidRooms || 0;
  if (roomIdx < paidBefore) {
    return { gold: 0, xp: 0, alreadyPaid: true };
  }
  if (cell) cell.paidRooms = roomIdx + 1;

  const c = state.combat;
  const gold = Math.max(
    1,
    Math.round(c.enemies.reduce((s, e) => s + e.gold, 0) * 0.65),
  );
  const xpTotal = c.enemies.reduce((s, e) => s + e.xp, 0);
  const xp = Math.ceil(xpTotal / Math.max(1, state.party.length));
  return { gold, xp, alreadyPaid: false };
}

export function completeDungeonRun(state) {
  const run = state.dungeonRun;
  if (!run) return null;
  const cell = state.map.cells.get(run.cellKey);
  if (cell) cell.used = true;

  const z = Math.min(MAX_ZONE, run.zone || currentZone(state));
  const chest = chestLoot(state);

  const threatDrop = 5 + Math.min(2, z - 1);
  state.threat = Math.max(0, state.threat - threatDrop);

  let lichDelayGain = 0;
  let lichWeakenedGain = 0;
  if (!state.bossEmpowered) {
    lichDelayGain = z >= 2 ? 3 : 2;
    state.lichDelay = (state.lichDelay || 0) + lichDelayGain;
  } else {
    state.lichWeakened = Math.min(3, (state.lichWeakened || 0) + 1);
    lichWeakenedGain = 1;
  }

  for (const h of state.party) {
    if (h.hp > 0) h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + 1);
  }

  addLog(
    state,
    lichDelayGain > 0
      ? `🕯️ Подземелье зачищено! −${threatDrop} 💀 Угрозы, пробуждение Лича отложено на +${lichDelayGain} х., +1 ⚡ живым.`
      : `🕯️ Подземелье зачищено! −${threatDrop} 💀 Угрозы, Лич-Король ослаблен в Цитадели, +1 ⚡ живым.`,
    "epic",
  );

  state.dungeonRun = null;
  return {
    chest,
    threatDrop,
    lichDelayGain,
    lichWeakenedGain,
  };
}

// ============================================================
// Оркестраторы подземелий, вынесенные из класса Game
// тонкие функции, принимающие game; делегаты — в game.js.
// ============================================================

export function gameEnterDungeon(game, mode = "check") {
  const s = game.state;
  const pe = s.pendingEvent;
  if (
    s.phase !== "event" ||
    !pe ||
    pe.kind !== "dungeon_entry" ||
    !s.dungeonRun
  )
    return;
  if (mode === "check" && !pe.result) return;
  const res = applyDungeonEntryOutcome(s, mode);
  s.pendingEvent = null;
  if (!res.ok) {
    s.dungeonRun = null;
    s.phase = "over";
    sfx.lose();
    addLog(s, "💀 Отряд пал на пороге подземелья…", "bad");
    game.refresh();
    return;
  }
  const setup = getDungeonCombatSetup(s);
  game.beginCombat(setup.enemyIds, setup.opts);
}

export function gameContinueDungeonRoom(game) {
  const s = game.state;
  const pe = s.pendingEvent;
  if (
    s.phase !== "event" ||
    !pe ||
    pe.kind !== "dungeon_between" ||
    !s.dungeonRun
  ) {
    return;
  }
  s.pendingEvent = null;
  const setup = getDungeonCombatSetup(s);
  game.beginCombat(setup.enemyIds, setup.opts);
}

export function gameRetreatDungeon(game) {
  const s = game.state;
  s.dungeonRun = null;
  s.pendingEvent = null;
  s.phase = "explore";
  addLog(s, "🚪 Отряд отступает из подземелья к выходу.", "system");
  game.refresh();
}

export const BOSS_PHASES = [
  {
    title: "Врата Цитадели",
    enemies: ["frost_golem", "cryomancer", "lich"],
    lichHpMult: 0.65,
    bossGuard: true,
  },
  {
    title: "Зал Вечной Охоты",
    enemies: ["draugr_archer", "draugr_archer", "lich"],
    lichHpMult: 0.8,
    bossGuard: false,
  },
  {
    title: "Трон Ледяной Короны",
    enemies: ["ice_crystal", "ice_crystal", "ice_crystal", "lich"],
    lichHpMult: 1.0,
    bossGuard: false,
  },
];

export function applyBossPhaseBreather(state, healPct = 0.25, focusGain = 1) {
  for (const h of state.party) {
    h.injured = false;
    const heal = Math.max(1, Math.round(h.maxHp * healPct));
    h.hp = Math.min(h.maxHp, h.hp + heal);
    h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + focusGain);
  }
  return { healPct: Math.round(healPct * 100), focusGain };
}

export function createBossRun(state) {
  const run = {
    phaseIdx: 0,
    total: BOSS_PHASES.length,
  };
  state.bossRun = run;
  return run;
}

export function getBossCombatSetup(state) {
  const run = state.bossRun;
  if (!run) return null;
  const idx = run.phaseIdx;
  const ph = BOSS_PHASES[idx] || BOSS_PHASES[0];
  return {
    enemyIds: [...ph.enemies],
    opts: {
      boss: true,
      bossPhase: idx,
      bossTitle: ph.title,
      lichHpMult: ph.lichHpMult,
      bossGuard: ph.bossGuard,
    },
  };
}

export function gameUseDungeonSupply(game, heroId, itemId) {
  const s = game.state;
  const pe = s.pendingEvent;
  if (
    s.phase !== "event" ||
    !pe ||
    (pe.kind !== "dungeon_between" && pe.kind !== "boss_between")
  ) {
    return;
  }
  const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
  const item = CONSUMABLES[itemId];
  if (!hero || !item || !(s.bag[itemId] > 0)) return;
  if (item.kind === "focus") {
    if ((hero.focus ?? 0) >= (hero.maxFocus ?? 3)) return;
    s.bag[itemId]--;
    hero.focus = Math.min(hero.maxFocus ?? 3, (hero.focus ?? 0) + item.focus);
    sfx.defend();
    addLog(
      s,
      `💠 ${hero.name} использует кристалл фокуса (+${item.focus} ⚡).`,
      "good",
    );
  } else if (item.kind === "heal") {
    if (hero.hp >= hero.maxHp) return;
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
      `🧪 ${hero.name} выпивает ${item.name.toLowerCase()} (+${heal} ОЗ).`,
      "good",
    );
  }
  game.refresh();
}
