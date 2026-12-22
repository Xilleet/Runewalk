// ============================================================
// combat.js — пошаговый бой: инициатива по скорости, попадания,
// криты, защита, награды. Чистая логика, UI только отображает.
// ============================================================

import {
  ENEMIES,
  ZONES,
  MAX_ZONE,
  zoneLoot,
  BAL,
  NIGHT_UNDEAD_BONUS,
  CONSUMABLES,
  SKILLS,
  SUPPORT_GEMS,
  CLASSES,
} from "./data.js";
import { addLog, gainXp, isNight } from "./state.js";
import { getItem, effectiveItem, rollLootItem } from "./loot.js";
import { rollGem, rollSupportGem, GEMS } from "./sockets.js";
import {
  generateBattlefield,
  getTileAt,
  getTileMods,
  onUnitEnterTile,
  onUnitStartTurnTile,
  tickBattlefieldRound,
  igniteBushesAt,
  igniteTileAt,
  extinguishTileAt,
  tileKey,
} from "./battlefield.js";

let uidCounter = 0;

export function supportSlotsForHero(hero) {
  return (hero?.level || 1) >= 10 ? 2 : 1;
}

function heroHasUnique(hero, uniqueId) {
  if (!hero || hero.summon) return false;
  return [hero.weapon, hero.armor, hero.trinket].some(
    (ref) => getItem(ref)?.uniqueId === uniqueId,
  );
}

function heroWeaponFamily(hero) {
  if (!hero || hero.summon) return null;
  return getItem(hero.weapon)?.family || null;
}

function triggerSummonDeath(state, ally, splashOut) {
  const c = state.combat;
  if (!c || !ally?.summon) return;
  if (
    !state.party.some((h) => h.hp > 0 && heroHasUnique(h, "bone_lord_staff"))
  ) {
    return;
  }
  const blastDmg = 5 + enemyTier(state);
  const targets = c.enemies
    .filter((e) => e.hp > 0)
    .sort(
      (a, b) =>
        Math.abs((a.grid?.col ?? 0) - (ally.grid?.col ?? 0)) -
          Math.abs((b.grid?.col ?? 0) - (ally.grid?.col ?? 0)) ||
        (a.grid?.row ?? 0) - (b.grid?.row ?? 0),
    )
    .slice(0, 2);
  if (!targets.length) return;
  c.log.push({
    text: `💀 Взрыв ${ally.name} накрывает врагов костяной шрапнелью!`,
    cls: "cl-hit",
  });
  for (const e of targets) {
    const d = Math.max(1, blastDmg - Math.floor(e.def / 2));
    e.hp = Math.max(0, e.hp - d);
    splashOut.push({ uid: e.uid, dmg: d, killed: e.hp <= 0, name: e.name });
  }
}

export function getSkillSupports(hero, skillId) {
  const list = hero?.supports?.[skillId];
  return Array.isArray(list) ? list.filter((id) => SUPPORT_GEMS[id]) : [];
}

export function canSocketSupport(hero, skillId, supportId) {
  const sk = SKILLS[skillId];
  const sup = SUPPORT_GEMS[supportId];
  if (!hero || !sk || !sup) return false;
  if (!CLASSES[hero.classId]?.skills?.includes(skillId)) return false;
  const tags = sk.tags || [];
  if (sup.requireAll && !sup.requireAll.every((t) => tags.includes(t)))
    return false;
  if (sup.requireAny && !sup.requireAny.some((t) => tags.includes(t)))
    return false;
  if (sup.forbidAny && sup.forbidAny.some((t) => tags.includes(t)))
    return false;
  const cur = getSkillSupports(hero, skillId);
  if (cur.includes(supportId)) return false;
  return cur.length < supportSlotsForHero(hero);
}

function consumeWeakened(unit) {
  if (!unit) return;
  if (typeof unit.weakened === "number") {
    unit.weakened = Math.max(0, unit.weakened - 1);
  } else {
    unit.weakened = false;
  }
}

export function currentZone(state) {
  const cell = state.map?.cells?.get(`${state.pos.q},${state.pos.r}`);
  return cell?.zone || 1;
}

export function enemyTier(state) {
  // потолок яруса берётся из MAX_ZONE (zones.js)
  const base = Math.min(MAX_ZONE, 1 + Math.floor((state.turn - 1) / 8));
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  return Math.min(
    cfg.tier.max,
    Math.max(cfg.tier.min, base + (cfg.tier.bonus || 0)),
  );
}

export function makeEnemy(id, rng, tier, empowered = false, night = false) {
  const t = ENEMIES[id];
  const scale = 1 + BAL.enemyScalePerTier * (tier - 1);
  const m = empowered ? BAL.empoweredMult : 1;
  const nightBuff = night && t.undead === true;
  const hp = Math.round(t.hp * scale * m);
  return {
    uid: "e" + ++uidCounter,
    id,
    name: (empowered ? "Пробуждённый " : "") + t.name,
    emoji: t.emoji,
    hp,
    maxHp: hp,
    dmg: [...t.dmg],
    bonus:
      t.bonus +
      (tier - 1) +
      (empowered ? 2 : 0) +
      (nightBuff ? NIGHT_UNDEAD_BONUS : 0),
    def: t.def + (empowered ? 1 : 0),
    acc: Math.min(0.95, t.acc + (tier - 1) * BAL.enemyAccPerTier),
    eva: t.eva,
    speed: t.spd + (nightBuff ? BAL.nightUndeadSpd : 0),
    xp: Math.round(t.xp * scale),
    gold: Math.round(t.gold * scale),
    defending: false,
  };
}

export function pickAmbush(state) {
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  const tier = enemyTier(state);
  const isLate = tier >= cfg.ambush.lateTier;
  const pool = isLate ? cfg.pools.late : cfg.pools.early;
  const [lo, hi] = isLate ? cfg.ambush.lateCount : cfg.ambush.earlyCount;
  return Array.from({ length: state.rng.int(lo, hi) }, () =>
    state.rng.pick(pool),
  );
}

export function dungeonGuardians(state) {
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  const [lo, hi] = cfg.dungeonCount;
  const count = state.rng.int(lo, hi);
  return Array.from({ length: count }, () => state.rng.pick(cfg.pools.dungeon));
}

export function calcHitChance(acc, eva) {
  return Math.min(0.95, Math.max(0.25, acc - eva));
}

function assignGridPositions(units, side, rng) {
  const taken = new Set();
  for (const u of units) {
    if (u.hp <= 0) {
      u.grid = null;
      continue;
    }
    const preferFront =
      side === "hero"
        ? CLASSES[u.classId]?.front === true
          ? rng.chance(0.85)
          : rng.chance(0.15)
        : ENEMIES[u.id]?.front === true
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
  const heroSide = side === "hero" || side === "ally";
  const allies = heroSide
    ? [...state.party, ...(state.combat?.allies || [])]
    : state.combat?.enemies || [];
  const front = allies.find(
    (a) =>
      a.hp > 0 && a.grid && a.grid.row === 0 && a.grid.col === unit.grid.col,
  );
  if (!front) return { covered: false, reduction: 0, guardian: null };

  const frontDef =
    heroSide && !front.summon ? heroCombatStats(front).def : front.def;
  const strong =
    front.defending ||
    frontDef >= 2 ||
    (heroSide && !front.summon && CLASSES[front.classId]?.strongCover === true);
  return {
    covered: true,
    reduction: strong ? BAL.coverStrong : BAL.coverWeak,
    guardian: front,
  };
}

function clearDeadAt(allUnits, row, col, except = null) {
  for (const u of allUnits) {
    if (
      u !== except &&
      u.hp <= 0 &&
      u.grid?.row === row &&
      u.grid?.col === col
    ) {
      u.grid = null;
    }
  }
}

function moveUnitToCell(allUnits, unit, newRow, newCol) {
  const occupant = allUnits.find(
    (u) =>
      u !== unit &&
      u.hp > 0 &&
      u.grid &&
      u.grid.row === newRow &&
      u.grid.col === newCol,
  );
  clearDeadAt(allUnits, newRow, newCol, unit);
  const old = { ...unit.grid };
  unit.grid = { row: newRow, col: newCol };
  if (occupant) occupant.grid = old;
}

function scoreEnemyCell(state, enemy, row, col) {
  const c = state.combat;
  const t = getTileAt(c, "enemy", { grid: { row, col } });
  let score = 0;
  if (t) {
    if (t.type === "fire") score -= 100;
    else if (t.type === "shards") score -= 35;
    else if (t.type === "mire") score -= 30;
    else if (t.type === "ice") score -= 30;
    else if (t.type === "rune") score += 28;
    else if (t.type === "highground") score += 18;
    else if (t.type === "bush" || t.type === "snowdrift") score += 14;
    else if (t.type === "bonfire") score += (enemy.chilled || 0) > 0 ? 22 : 6;
  }

  const isFront = ENEMIES[enemy.id]?.front === true;
  const partnerRow = row === 0 ? 1 : 0;
  const partner = c.enemies.find(
    (e) =>
      e !== enemy &&
      e.hp > 0 &&
      e.grid &&
      e.grid.row === partnerRow &&
      e.grid.col === col,
  );

  if (isFront) {
    if (row === 0) score += 10 + (partner ? 14 : 0);
  } else {
    if (row === 1) score += 12 + (partner ? 16 : 0);
  }
  return score;
}

function pickEnemyMoveDest(state, enemy) {
  const c = state.combat;
  if (!enemy?.grid) return null;
  const curScore = scoreEnemyCell(state, enemy, enemy.grid.row, enemy.grid.col);
  let best = null;
  let bestScore = curScore;

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const busy = c.enemies.some(
        (e) => e.hp > 0 && e.grid && e.grid.row === row && e.grid.col === col,
      );
      if (busy) continue;
      const sc = scoreEnemyCell(state, enemy, row, col);
      if (sc > bestScore) {
        bestScore = sc;
        best = { row, col, gain: sc - curScore };
      }
    }
  }
  return best;
}

const ENEMY_INTENT_MODS = {
  attack: { mult: 1.0, ignoreCover: false },
  heavy: { mult: BAL.heavyMult, ignoreCover: false },
  push: { mult: 0.85, ignoreCover: false },
  pull: { mult: 0.75, ignoreCover: true },
  flank_strike: { mult: 0.9, ignoreCover: true },
  line: { mult: 0.8, ignoreCover: true },
  row_cleave: { mult: 0.8, ignoreCover: false },
  ignite: { mult: 0.7, ignoreCover: false },
  curse: { mult: 0.75, ignoreCover: false },
  drain_focus: { mult: 0.7, ignoreCover: true },
  stun: { mult: 0.85, ignoreCover: false },
  chill_push: { mult: 0.8, ignoreCover: false },
  blizzard_aoe: { mult: 0.55, ignoreCover: true },
  freeze_cast: { mult: 0.7, ignoreCover: true },
  ice_lance: { mult: 0.9, ignoreCover: true },
  frost_drain: { mult: 0.7, ignoreCover: true },
  bomb_lob: { mult: 0.75, ignoreCover: true },
};

function meltUnit(state, unit, reason = "Тепло") {
  if (!unit || (!(unit.chilled > 0) && !unit.frozen)) return false;
  unit.chilled = 0;
  unit.frozen = false;
  state.combat?.log.push({
    text: `🔥 ${reason} растапливает лёд на ${unit.name}!`,
    cls: "cl-heal",
  });
  return true;
}

function applyChill(state, side, unit, canFreeze = false, turns = 2) {
  if (!unit || unit.hp <= 0) return { chilled: false, frozen: false };
  const tile = getTileAt(state.combat, side, unit);
  if (tile?.type === "bonfire") {
    state.combat?.log.push({
      text: `🪔 Жаровня защищает ${unit.name} от стужи!`,
      cls: "cl-heal",
    });
    return { chilled: false, frozen: false };
  }
  if (canFreeze && (unit.chilled || 0) > 0 && !unit.frozen) {
    unit.frozen = true;
    unit.chilled = 0;
    if (side === "enemy") unit.intent = { type: "frozen" };
    state.combat?.log.push({
      text: `🧊 ${unit.name} скован льдом (пропустит ход, +30% входящего урона)!`,
      cls: "cl-death",
    });
    return { chilled: false, frozen: true };
  }
  unit.chilled = Math.max(unit.chilled || 0, turns);
  state.combat?.log.push({
    text: `🥶 ${unit.name} охвачен ознобом (−2 скорости, −15% укл.)!`,
    cls: "cl-hit",
  });
  return { chilled: true, frozen: false };
}

function pickRowCleaveTarget(state, heroSide) {
  const rng = state.rng;
  let bestCount = -1;
  let bestPairs = [];
  for (const row of [0, 1]) {
    for (let c = 0; c <= 2; c++) {
      const cnt = heroSide.filter(
        (u) =>
          u.hp > 0 &&
          u.grid?.row === row &&
          (u.grid.col === c || u.grid.col === c + 1),
      ).length;
      if (cnt <= 0) continue;
      if (cnt > bestCount) {
        bestCount = cnt;
        bestPairs = [{ row, cols: [c, c + 1] }];
      } else if (cnt === bestCount) {
        bestPairs.push({ row, cols: [c, c + 1] });
      }
    }
  }
  return bestPairs.length ? rng.pick(bestPairs) : { row: 0, cols: [0, 1] };
}

export function rollEnemyIntent(state, enemy) {
  if (enemy.hp <= 0) return { type: "done" };
  if (enemy.frozen) return { type: "frozen" };
  if (enemy.stunned) return { type: "stunned" };
  const rng = state.rng;
  const alive = state.party.filter((h) => h.hp > 0);
  if (!alive.length) return { type: "done" };

  if (!enemy.justMoved) {
    const dest = pickEnemyMoveDest(state, enemy);
    if (dest) {
      const onTile = getTileAt(state.combat, "enemy", enemy);
      const onFire = onTile?.type === "fire";
      const onHazard =
        onTile?.type === "mire" ||
        onTile?.type === "shards" ||
        onTile?.type === "ice";
      const moveP = onFire
        ? 0.85
        : onHazard || dest.gain >= 20
          ? 0.45
          : dest.gain >= 12
            ? 0.25
            : 0;
      if (moveP > 0 && rng.chance(moveP)) {
        return {
          type: "move",
          dest: { row: dest.row, col: dest.col },
          fromFire: onFire,
        };
      }
    }
  }

  let type = "attack";
  const enemySkills = ENEMIES[enemy.id]?.skills;
  if (enemySkills) {
    let r = rng.next();
    for (const [k, p] of Object.entries(enemySkills)) {
      if (r < p) {
        type = k;
        break;
      }
      r -= p;
    }
  }

  const c = state.combat;
  const aliveEnemies = (c?.enemies || []).filter((e) => e.hp > 0);
  if (type === "summon" && aliveEnemies.length >= 4) type = "attack";

  if (type === "heal_ally") {
    const wounded = aliveEnemies
      .filter((e) => e.hp < e.maxHp)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    if (wounded.length) {
      return { type: "heal_ally", targetId: wounded[0].uid };
    }
    type = enemySkills?.curse ? "curse" : "attack";
  }

  if (type === "cover_ally") {
    const backAllies = aliveEnemies
      .filter((e) => e !== enemy && e.grid?.row === 1)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    let dest = null;
    let covered = null;
    for (const ally of backAllies) {
      const col = ally.grid.col;
      const frontOccupied = c.enemies.some(
        (e) =>
          e !== enemy && e.hp > 0 && e.grid?.row === 0 && e.grid?.col === col,
      );
      if (
        !frontOccupied &&
        !(enemy.grid?.row === 0 && enemy.grid?.col === col)
      ) {
        const t = getTileAt(c, "enemy", { grid: { row: 0, col } });
        if (t?.type === "fire") continue;
        dest = { row: 0, col };
        covered = ally;
        break;
      }
    }
    if (dest && covered) {
      return { type: "cover_ally", targetId: covered.uid, dest };
    }
    type = enemySkills?.push ? "push" : "guard";
  }

  if (
    type === "guard" ||
    type === "aoe" ||
    type === "blizzard_aoe" ||
    type === "summon"
  ) {
    return { type, targetId: null };
  }

  const aliveAllies = (c?.allies || []).filter((a) => a.hp > 0);
  const allHeroSide = [...alive, ...aliveAllies];

  if (type === "bomb_lob") {
    let bestScore = -1;
    let bestCols = [];
    for (let c0 = 0; c0 <= 2; c0++) {
      const cols = [c0, c0 + 1];
      const cnt = allHeroSide.filter(
        (u) => u.hp > 0 && u.grid && cols.includes(u.grid.col),
      ).length;
      if (cnt <= 0) continue;
      let sc = cnt * 10;
      for (const r of [0, 1]) {
        for (const col of cols) {
          const t = getTileAt(c, "hero", { grid: { row: r, col } });
          if (t?.type === "bush") sc += 3;
        }
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestCols = [cols];
      } else if (sc === bestScore) {
        bestCols.push(cols);
      }
    }
    const cols = bestCols.length ? rng.pick(bestCols) : [0, 1];
    return { type: "bomb_lob", targetCols: cols, targetId: null };
  }

  if (type === "row_cleave") {
    const pair = pickRowCleaveTarget(state, allHeroSide);
    return {
      type,
      targetRow: pair.row,
      targetCols: pair.cols,
      targetId: null,
    };
  }

  if (type === "line") {
    const colCounts = new Map();
    for (const u of allHeroSide) {
      if (!u.grid) continue;
      colCounts.set(u.grid.col, (colCounts.get(u.grid.col) || 0) + 1);
    }
    const cols = [...colCounts.entries()].sort((a, b) => b[1] - a[1]);
    const topCount = cols[0]?.[1] || 0;
    const bestCols = cols.filter(([, n]) => n === topCount).map(([col]) => col);
    const targetCol = bestCols.length ? rng.pick(bestCols) : 0;
    return { type, targetCol, targetId: null };
  }

  let target = null;
  if (type === "drain_focus" || type === "frost_drain") {
    const focused = alive.filter((h) => (h.focus || 0) > 0);
    target = focused.length ? rng.pick(focused) : rng.pick(alive);
  } else if (type === "freeze_cast") {
    const chilled = allHeroSide.filter(
      (u) => (u.chilled || 0) > 0 && !u.frozen,
    );
    target = chilled.length ? rng.pick(chilled) : rng.pick(allHeroSide);
  } else if (type === "ice_lance") {
    const cold = allHeroSide.filter((u) => (u.chilled || 0) > 0 || u.frozen);
    const back = alive.filter((h) => h.grid?.row === 1);
    target = cold.length
      ? rng.pick(cold)
      : back.length
        ? rng.pick(back)
        : alive.reduce((a, b) => (a.hp <= b.hp ? a : b));
  } else if (type === "push" || type === "chill_push") {
    const front = allHeroSide.filter((u) => u.grid?.row === 0);
    target = front.length ? rng.pick(front) : rng.pick(allHeroSide);
  } else if (type === "pull") {
    const back = allHeroSide.filter((u) => u.grid?.row === 1);
    target = back.length ? rng.pick(back) : rng.pick(allHeroSide);
  } else if (type === "flank_strike") {
    const back = alive.filter((h) => h.grid?.row === 1);
    target = back.length
      ? rng.pick(back)
      : alive.reduce((a, b) => (a.hp <= b.hp ? a : b));
  } else if (type === "ignite") {
    const notBurning = allHeroSide.filter(
      (u) => getTileAt(c, "hero", u)?.type !== "fire",
    );
    target = notBurning.length ? rng.pick(notBurning) : rng.pick(allHeroSide);
  } else if (aliveAllies.length && rng.chance(0.7)) {
    target = rng.pick(aliveAllies);
  } else if (rng.chance(0.6)) {
    target = alive.reduce((a, b) => (a.hp <= b.hp ? a : b));
  } else {
    target = rng.pick(alive);
  }

  return { type, targetId: target ? target.uid || target.id : null };
}

function findHeroSideTarget(state, targetId) {
  const ally = (state.combat?.allies || []).find(
    (a) => a.uid === targetId && a.hp > 0,
  );
  if (ally) return ally;
  return (
    state.party.find((h) => h.id === targetId && h.hp > 0) ||
    (state.combat?.allies || []).find((a) => a.hp > 0) ||
    state.party.find((h) => h.hp > 0) ||
    null
  );
}

export function getIntentPreview(state, enemy) {
  const intent = enemy.intent;
  if (!intent || intent.type === "done") return null;
  if (enemy.frozen || intent.type === "frozen") return { type: "frozen" };
  if (enemy.stunned || intent.type === "stunned") return { type: "stunned" };
  if (intent.type === "guard") return { type: "guard" };
  if (intent.type === "summon") return { type: "summon" };
  if (intent.type === "heal_ally") {
    const patient = state.combat.enemies.find(
      (e) => e.uid === intent.targetId && e.hp > 0,
    );
    const heal = 5 + enemyTier(state);
    return patient
      ? { type: "heal_ally", heal, target: patient }
      : { type: "guard" };
  }
  if (intent.type === "cover_ally") {
    const ally = state.combat.enemies.find(
      (e) => e.uid === intent.targetId && e.hp > 0,
    );
    return ally ? { type: "cover_ally", target: ally } : { type: "guard" };
  }
  if (intent.type === "move") {
    const label = intent.fromFire
      ? "🔥 Уйдёт с огня"
      : intent.dest?.row === 0
        ? "👣 В авангард"
        : "👣 В тыл";
    return { type: "move", label };
  }

  const weak = enemy.weakened ? BAL.weakenedMult : 1.0;
  const eTile = getTileMods(state.combat, "enemy", enemy);

  if (intent.type === "aoe" || intent.type === "blizzard_aoe") {
    const mult =
      intent.type === "blizzard_aoe"
        ? ENEMY_INTENT_MODS.blizzard_aoe.mult
        : BAL.aoeMult;
    const min = Math.max(
      1,
      Math.round((enemy.dmg[0] + enemy.bonus + eTile.dmgBonus) * mult * weak),
    );
    const max = Math.max(
      1,
      Math.round((enemy.dmg[1] + enemy.bonus + eTile.dmgBonus) * mult * weak),
    );
    return { type: intent.type, min, max };
  }

  const mod = ENEMY_INTENT_MODS[intent.type] || ENEMY_INTENT_MODS.attack;
  if (intent.type === "line") {
    const min = Math.max(
      1,
      Math.round(
        (enemy.dmg[0] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    const max = Math.max(
      1,
      Math.round(
        (enemy.dmg[1] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    return { type: "line", min, max, col: intent.targetCol ?? 0 };
  }

  if (intent.type === "bomb_lob") {
    const min = Math.max(
      1,
      Math.round(
        (enemy.dmg[0] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    const max = Math.max(
      1,
      Math.round(
        (enemy.dmg[1] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    return { type: "bomb_lob", min, max, cols: intent.targetCols || [0, 1] };
  }

  if (intent.type === "row_cleave") {
    const min = Math.max(
      1,
      Math.round(
        (enemy.dmg[0] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    const max = Math.max(
      1,
      Math.round(
        (enemy.dmg[1] + enemy.bonus + eTile.dmgBonus) * mod.mult * weak,
      ),
    );
    return {
      type: "row_cleave",
      min,
      max,
      row: intent.targetRow ?? 0,
      cols: intent.targetCols || [0, 1],
    };
  }

  const target = findHeroSideTarget(state, intent.targetId);
  if (!target) return null;

  const pierce = ENEMIES[enemy.id]?.pierce || 0;
  const tTile = getTileMods(state.combat, "hero", target);
  const d = target.summon ? { def: target.def } : heroCombatStats(target);
  const effDef = Math.max(0, d.def + tTile.def - pierce);
  const cover = mod.ignoreCover
    ? { covered: false, reduction: 0 }
    : getCoverInfo(state, "hero", target);
  const isCold = (target.chilled || 0) > 0 || !!target.frozen;
  const lanceBonus = intent.type === "ice_lance" && isCold ? 1.4 : 1.0;
  const frozenMult = target.frozen ? BAL.frozenDmgMult : 1.0;
  const calc = (raw) => {
    let val = Math.max(
      1,
      Math.round(
        (raw + eTile.dmgBonus) * mod.mult * lanceBonus * weak * frozenMult,
      ) - effDef,
    );
    if (target.defending) val = Math.ceil(val / 2);
    if (cover.covered)
      val = Math.max(1, Math.round(val * (1 - cover.reduction)));
    return val;
  };
  return {
    type: intent.type,
    min: calc(enemy.dmg[0] + enemy.bonus),
    max: calc(enemy.dmg[1] + enemy.bonus),
    target,
    willFreeze:
      intent.type === "freeze_cast" &&
      (target.chilled || 0) > 0 &&
      !target.frozen,
    lanceBoosted: intent.type === "ice_lance" && isCold,
  };
}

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
    if (opts.boss && id === "lich" && (state.lichWeakened || 0) > 0) {
      const wMult = Math.max(0.55, 1 - 0.15 * state.lichWeakened);
      e.maxHp = Math.max(20, Math.round(e.maxHp * wMult));
      e.hp = e.maxHp;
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
    guard.maxHp = Math.round(guard.maxHp * 1.35);
    guard.hp = guard.maxHp;
    guard.bonus += 2;
    guard.def += 1;
    guard.xp = Math.round(guard.xp * 1.5);
    guard.gold = Math.round(guard.gold * 1.6);
  }
  for (const h of state.party) {
    h.cds = {};
    h.defending = false;
    h.weakened = false;
    h.stunned = false;
    h.chilled = 0;
    h.frozen = false;
    h._oathCharge = 0;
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

function unitSpeed(u) {
  const chillPen = (u.ref.chilled || 0) > 0 ? 2 : 0;
  const base =
    u.kind === "hero"
      ? u.ref.stats.agi + heroCombatStats(u.ref).spdBonus
      : u.ref.speed;
  return Math.max(1, base - chillPen);
}

function unitAlive(u) {
  return u.ref.hp > 0;
}

function startUnitTurn(state, u) {
  if (!u) return;
  u.ref.defending = false;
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
      unitSpeed(b) - unitSpeed(a) ||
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
            e.hp = Math.min(e.maxHp, e.hp + 2);
            healedAny = true;
          }
        }
        if (healedAny) {
          c.log.push({
            text: "💀 Аура Хранителя подземелья лечит стражей (+2 ОЗ)!",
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

// Боевые характеристики героя, выводимые из экипировки и статов
export function heroCombatStats(h) {
  const w = effectiveItem(h.weapon);
  const a = effectiveItem(h.armor);
  const t = effectiveItem(h.trinket);
  const gear = [w, a, t].filter(Boolean);
  const sum = (k) => gear.reduce((s, g) => s + (g[k] || 0), 0);

  const injDmg = h.injured ? -1 : 0;
  const injAcc = h.injured ? -0.1 : 0;
  return {
    dmg: w.dmg,
    bonus: Math.floor(h.stats[w.stat] / 3) + sum("dmgBonus") + injDmg,
    acc:
      0.7 +
      h.stats.agi * 0.015 +
      sum("acc") +
      injAcc +
      (w.family === "wand" ? 0.08 : 0),
    eva: h.stats.agi * 0.015 + sum("eva"),
    def: sum("def"),
    crit: 0.08 + h.stats.agi * 0.005 + sum("crit"),
    pierce: sum("pierce"),
    lifesteal: sum("lifesteal"),
    stun: sum("stun"),
    chill: sum("chill"),
    cleave: sum("cleave"),
    thorns: sum("thorns"),
    goldBonus: sum("goldBonus"),
    regen: sum("regen"),
    ignite: sum("ignite"),
    knockback: sum("knockback"),
    hazardResist: sum("hazardResist"),
    focusGain: sum("focusGain"),
    focusBonus: sum("focusBonus"),
    spdBonus: sum("spdBonus"),
  };
}

export function previewHeroAction(
  state,
  hero,
  targetEnemy,
  skillId = null,
  focused = false,
) {
  const c = state.combat;
  if (!c || !hero) return null;
  const sups = skillId ? getSkillSupports(hero, skillId) : [];
  if (skillId === "bulwark") {
    let heal = 3 + Math.floor(hero.stats.vit / 3) + (focused ? 4 : 0);
    if (sups.includes("extend")) heal += 3;
    if (sups.includes("overlord")) heal += 3;
    return { kind: "heal", heal };
  }
  if (skillId === "holy_mend") {
    let heal = 5 + Math.floor(hero.stats.int / 2) + (focused ? 4 : 0);
    if (sups.includes("overlord")) heal = Math.round(heal * 1.25);
    if (sups.includes("echo")) heal += Math.max(1, Math.round(heal * 0.45));
    return { kind: "heal", heal };
  }
  if (skillId === "raise_dead") {
    const count = (c.allies || []).filter((a) => a.hp > 0).length;
    return { kind: "summon", count, max: 2 };
  }
  if (!targetEnemy || targetEnemy.hp <= 0) return null;

  const a = heroCombatStats(hero);
  const aTile = getTileMods(c, "hero", hero);
  const dTile = getTileMods(c, "enemy", targetEnemy);

  let dmgMult = 1;
  let accBonus = 0;
  let critBonus = 0;
  let skillPierce = 0;
  let ignoreCover = false;
  let ignoreDef = false;

  if (skillId === "shield_bash") {
    dmgMult = 0.85;
    accBonus = 0.1;
  } else if (skillId === "harpoon") {
    dmgMult = 0.85;
    accBonus = 0.1;
    ignoreCover = true;
  } else if (skillId === "snipe") {
    dmgMult = 1.05;
    accBonus = 0.15;
    critBonus = 0.2;
    ignoreCover = true;
    ignoreDef = true;
  } else if (skillId === "chain_bolt") {
    dmgMult = 0.85;
    ignoreCover = true;
  } else if (skillId === "frost_bolt") {
    dmgMult = 0.8;
    accBonus = 0.1;
  } else if (skillId === "smite") {
    dmgMult = ENEMIES[targetEnemy.id]?.undead === true ? 1.4 : 1.0;
    accBonus = 0.1;
    skillPierce = 2;
  } else if (skillId === "backstab") {
    dmgMult = targetEnemy.hp < targetEnemy.maxHp ? 1.35 : 1.0;
    critBonus = 0.2;
    ignoreCover = true;
  } else if (skillId === "smoke_step") {
    dmgMult = 0.85;
    accBonus = 0.1;
  } else if (skillId === "soul_harvest") {
    accBonus = 0.1;
    ignoreCover = true;
  } else if (skillId === "flame_burst") {
    accBonus = 0.05;
    ignoreCover = true;
  }

  if (skillId) {
    const skTags = SKILLS[skillId]?.tags || [];
    if (sups.includes("pierce")) {
      dmgMult *= 0.85;
      skillPierce += 3;
      ignoreCover = true;
    }
    if (sups.includes("split")) dmgMult *= 0.9;
    if (sups.includes("ignite_sup") && !skTags.includes("fire")) dmgMult *= 0.9;
    if (sups.includes("blood_pact")) dmgMult *= 1.35;
    if (
      sups.includes("deep_chill") &&
      skTags.includes("cold") &&
      ((targetEnemy.chilled || 0) > 0 || targetEnemy.frozen)
    ) {
      dmgMult *= 1.2;
    }
    if (sups.includes("overlord") && skTags.includes("holy")) dmgMult *= 1.2;
  }

  const wFam = heroWeaponFamily(hero);
  if (wFam === "sword" && targetEnemy.grid?.row === 0) dmgMult *= 1.15;
  if (wFam === "dagger" && targetEnemy.hp < targetEnemy.maxHp) dmgMult *= 1.25;
  if (wFam === "bow" && targetEnemy.grid?.row === 1) {
    accBonus += 0.1;
    critBonus += 0.1;
  }
  if (wFam === "staff" && skillId && SKILLS[skillId]?.tags?.includes("magic")) {
    dmgMult *= 1.15;
  }
  if (!skillId && heroHasUnique(hero, "whisper_dagger")) dmgMult *= 0.75;
  if (skillId === "shield_bash" && heroHasUnique(hero, "titan_ram"))
    dmgMult *= 1.4;
  if (skillId === "harpoon" && heroHasUnique(hero, "hawk_mark_bow"))
    dmgMult *= 1.25;
  if (targetEnemy.marked) {
    accBonus += 0.15;
    critBonus += 0.25;
  }
  const useOath =
    (hero._oathCharge || 0) > 0 &&
    (skillId === "smite" ||
      (!skillId && !CLASSES[hero.classId]?.skills?.includes("smite")));
  const oathBonus = useOath ? hero._oathCharge : 0;

  const pierceBonus = skillPierce + (focused ? 2 : 0);
  if (focused) {
    accBonus += 0.25;
    critBonus += 0.15;
  }

  const targetChillEva = (targetEnemy.chilled || 0) > 0 ? -0.15 : 0;
  const fogEva =
    targetEnemy.grid?.row === 1 ? c.weather?.backlineEvaBonus || 0 : 0;
  const hitChance = calcHitChance(
    a.acc + aTile.acc + accBonus,
    targetEnemy.eva + dTile.eva + targetChillEva + fogEva,
  );
  const critChance = Math.min(1, Math.max(0, a.crit + aTile.crit + critBonus));
  const effDef = ignoreDef
    ? 0
    : Math.max(
        0,
        targetEnemy.def + dTile.def - ((a.pierce || 0) + pierceBonus),
      );
  const cover = ignoreCover
    ? { covered: false, reduction: 0 }
    : getCoverInfo(state, "enemy", targetEnemy);
  const effCoverRed =
    cover.covered && wFam === "axe"
      ? Math.max(0.1, cover.reduction - 0.15)
      : cover.reduction;

  const weakMult = hero.weakened ? BAL.weakenedMult : 1.0;
  const frozenMult = targetEnemy.frozen
    ? BAL.frozenDmgMult + (heroHasUnique(hero, "eternal_winter") ? 0.25 : 0)
    : 1.0;
  const calcDmg = (baseVal) => {
    let dmg = Math.max(
      1,
      Math.round(
        (baseVal + a.bonus + oathBonus + aTile.dmgBonus) *
          dmgMult *
          weakMult *
          frozenMult,
      ) - effDef,
    );
    if (targetEnemy.defending) dmg = Math.ceil(dmg / 2);
    if (cover.covered) dmg = Math.max(1, Math.round(dmg * (1 - effCoverRed)));
    return dmg;
  };

  const minDmg = calcDmg(a.dmg[0]);
  const maxDmg = calcDmg(a.dmg[1]);
  const lethal =
    minDmg >= targetEnemy.hp
      ? "sure"
      : maxDmg >= targetEnemy.hp
        ? "maybe"
        : "no";

  return {
    kind: "attack",
    minDmg,
    maxDmg,
    hitChance,
    critChance,
    covered: cover.covered,
    coverPct: cover.covered ? Math.round(cover.reduction * 100) : 0,
    effDef,
    lethal,
  };
}

export function performAttack(state, attacker, target, opts = {}) {
  const rng = state.rng;
  const c = state.combat;
  const aMeta = attacker.kind === "enemy" ? ENEMIES[attacker.ref.id] : null;
  const dMeta = target.kind === "enemy" ? ENEMIES[target.ref.id] : null;
  const a =
    attacker.kind === "hero"
      ? heroCombatStats(attacker.ref)
      : {
          dmg: attacker.ref.dmg,
          bonus: attacker.ref.bonus,
          acc: attacker.ref.acc,
          eva: attacker.ref.eva,
          def: attacker.ref.def,
          crit: BAL.enemyBaseCrit,
          pierce: aMeta?.pierce || 0,
          lifesteal: aMeta?.lifesteal || 0,
          stun: 0,
          cleave: 0,
        };
  const d =
    target.kind === "hero"
      ? heroCombatStats(target.ref)
      : {
          def: target.ref.def,
          eva: target.ref.eva,
          thorns: dMeta?.thorns || 0,
        };

  const wFam = attacker.kind === "hero" ? heroWeaponFamily(attacker.ref) : null;
  let famDmgMult = opts.dmgMult || 1;
  let famAcc = opts.accBonus || 0;
  let famCrit = opts.critBonus || 0;
  let oathBonus = 0;

  if (attacker.kind === "hero" && target.kind === "enemy") {
    if (wFam === "sword" && target.ref.grid?.row === 0) famDmgMult *= 1.15;
    if (wFam === "dagger" && target.ref.hp < target.ref.maxHp)
      famDmgMult *= 1.25;
    if (wFam === "bow" && target.ref.grid?.row === 1) {
      famAcc += 0.1;
      famCrit += 0.1;
    }
    if (opts.normalAttack && heroHasUnique(attacker.ref, "whisper_dagger")) {
      famDmgMult *= 0.75;
    }
    if (target.ref.marked) {
      famAcc += 0.15;
      famCrit += 0.25;
    }
    if (
      (attacker.ref._oathCharge || 0) > 0 &&
      (opts.useOath ||
        (opts.normalAttack &&
          !CLASSES[attacker.ref.classId]?.skills?.includes("smite")))
    ) {
      oathBonus = attacker.ref._oathCharge;
      attacker.ref._oathCharge = 0;
    }
  }

  const aTile = getTileMods(c, attacker.kind, attacker.ref);
  const dTile = getTileMods(c, target.kind, target.ref);
  const targetChillEva = (target.ref.chilled || 0) > 0 ? -0.15 : 0;
  const fogEva =
    target.ref.grid?.row === 1 ? c.weather?.backlineEvaBonus || 0 : 0;
  const hitChance = calcHitChance(
    a.acc + aTile.acc + famAcc,
    d.eva + dTile.eva + targetChillEva + fogEva,
  );
  const hit = rng.next() < hitChance;
  const cover = opts.ignoreCover
    ? { covered: false, reduction: 0, guardian: null }
    : getCoverInfo(state, target.kind, target.ref);
  const result = {
    hit,
    crit: false,
    dmg: 0,
    killed: false,
    healed: 0,
    stunned: false,
    focusGained: 0,
    splash: [],
    thornsDmg: 0,
    covered: cover.covered,
  };

  let targetKilledByTile = false;
  if (hit) {
    const cleaveOrigin = target.ref.grid ? { ...target.ref.grid } : null;
    let dmg = Math.round(
      (rng.int(a.dmg[0], a.dmg[1]) + a.bonus + oathBonus + aTile.dmgBonus) *
        famDmgMult,
    );
    if (attacker.ref.weakened) {
      dmg = Math.max(1, Math.round(dmg * BAL.weakenedMult));
    }
    result.crit = rng.chance(a.crit + aTile.crit + famCrit);
    if (result.crit) dmg = Math.round(dmg * BAL.critMult);
    if (target.ref.frozen) {
      const fMult =
        BAL.frozenDmgMult +
        (attacker.kind === "hero" &&
        heroHasUnique(attacker.ref, "eternal_winter")
          ? 0.25
          : 0);
      dmg = Math.round(dmg * fMult);
    }
    const effDef = opts.ignoreDef
      ? 0
      : Math.max(
          0,
          d.def + dTile.def - ((a.pierce || 0) + (opts.pierceBonus || 0)),
        );
    dmg = Math.max(1, dmg - effDef);
    if (target.ref.defending) dmg = Math.ceil(dmg / 2);
    const effCoverRed =
      cover.covered && wFam === "axe"
        ? Math.max(0.1, cover.reduction - 0.15)
        : cover.reduction;
    if (cover.covered) dmg = Math.max(1, Math.round(dmg * (1 - effCoverRed)));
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

    // Оглушение (архетип «Булава» даёт +15% только обычной атаке)
    const maceStun =
      attacker.kind === "hero" && opts.normalAttack && wFam === "mace"
        ? 0.15
        : 0;
    const stunChance = (a.stun || 0) + maceStun;
    if (
      !result.killed &&
      target.kind === "enemy" &&
      stunChance > 0 &&
      rng.chance(stunChance)
    ) {
      target.ref.stunned = true;
      target.ref.intent = { type: "stunned" };
      result.stunned = true;
    }

    // Пиромантический аффикс: поджог клетки цели
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      a.ignite > 0 &&
      rng.chance(Math.min(1, a.ignite))
    ) {
      igniteTileAt(state, "enemy", target.ref.grid, "Пламя оружия");
      if (meltUnit(state, target.ref, "Пламя оружия")) result.melted = true;
    }

    // Морозный аффикс / камень: озноб при попадании; при крите или chill >= 100% замораживает озябшего
    if (
      !result.killed &&
      target.kind === "enemy" &&
      a.chill > 0 &&
      !result.melted &&
      getTileAt(c, "enemy", target.ref)?.type !== "fire" &&
      rng.chance(Math.min(1, a.chill))
    ) {
      const cr = applyChill(
        state,
        "enemy",
        target.ref,
        result.crit || a.chill >= 1,
      );
      if (cr.frozen) result.frozen = true;
      else if (cr.chilled) result.chilled = true;
    }

    // Таранный аффикс: отбрасывание при крите
    if (
      result.crit &&
      !result.killed &&
      !opts.noKnockback &&
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      target.ref.grid?.row === 0 &&
      a.knockback > 0 &&
      rng.chance(Math.min(1, a.knockback))
    ) {
      const col = target.ref.grid.col;
      const back = c.enemies.find(
        (e) => e.hp > 0 && e.grid?.row === 1 && e.grid?.col === col,
      );
      if (!back) {
        moveUnitToCell(c.enemies, target.ref, 1, col);
        c.log.push({
          text: `💥 Крит отбрасывает ${target.ref.name} в тыл!`,
          cls: "cl-hit",
        });
        const wasAlive = target.ref.hp > 0;
        onUnitEnterTile(state, "enemy", target.ref, enemyTier(state));
        if (wasAlive && target.ref.hp <= 0) {
          result.killed = true;
          targetKilledByTile = true;
        }
      } else {
        const colDmg = 3 + enemyTier(state);
        target.ref.hp = Math.max(0, target.ref.hp - colDmg);
        back.hp = Math.max(0, back.hp - colDmg);
        result.dmg += colDmg;
        result.splash.push({
          uid: back.uid,
          dmg: colDmg,
          killed: back.hp <= 0,
          name: back.name,
        });
        if (target.ref.hp <= 0) result.killed = true;
        c.log.push({
          text: `💥 Крит сталкивает ${target.ref.name} с ${back.name} (−${colDmg} ОЗ обоим)!`,
          cls: "cl-hit",
        });
      }
    }

    // Фокусный аффикс: шанс вернуть +1 Фокуса при крите или убийстве
    if (
      attacker.kind === "hero" &&
      a.focusGain > 0 &&
      (result.crit || result.killed) &&
      (attacker.ref.focus ?? 0) < (attacker.ref.maxFocus ?? 3) &&
      rng.chance(Math.min(1, a.focusGain))
    ) {
      attacker.ref.focus = (attacker.ref.focus ?? 0) + 1;
      result.focusGained = 1;
      c.log.push({
        text: `⚡ ${attacker.ref.name} восстанавливает +1 Фокуса!`,
        cls: "cl-heal",
      });
    }

    // Рассечение (урон соседям по сетке 2×4 только от обычной атаки оружием)
    if (
      attacker.kind === "hero" &&
      a.cleave > 0 &&
      !opts.noCleave &&
      cleaveOrigin
    ) {
      for (const other of c.enemies) {
        if (other === target.ref || other.hp <= 0 || !other.grid) continue;
        if (
          Math.abs(other.grid.row - cleaveOrigin.row) +
            Math.abs(other.grid.col - cleaveOrigin.col) !==
          1
        ) {
          continue;
        }
        let spDmg = Math.max(1, Math.round(dmg * a.cleave) - other.def);
        if (other.defending) spDmg = Math.ceil(spDmg / 2);
        const spCover = getCoverInfo(state, "enemy", other);
        if (spCover.covered) {
          spDmg = Math.max(1, Math.round(spDmg * (1 - spCover.reduction)));
        }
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

    // Архетип «Жезл»: крит поджигает или остужает (если жезл холодный)
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      wFam === "wand" &&
      result.crit &&
      !result.killed
    ) {
      if ((a.chill || 0) > 0) {
        const cr = applyChill(state, "enemy", target.ref, true);
        if (cr.frozen) result.frozen = true;
        else if (cr.chilled) result.chilled = true;
      } else if (target.ref.grid) {
        igniteTileAt(state, "enemy", target.ref.grid, "Искра жезла");
        if (meltUnit(state, target.ref, "Искра жезла")) result.melted = true;
      }
    }

    // Архетип «Арбалет»: 35% урона пробивает во врага в тылу за целью
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      wFam === "crossbow" &&
      cleaveOrigin?.row === 0
    ) {
      const behind = c.enemies.find(
        (e) =>
          e !== target.ref &&
          e.hp > 0 &&
          e.grid?.row === 1 &&
          e.grid?.col === cleaveOrigin.col,
      );
      if (behind) {
        let boltDmg = Math.max(1, Math.round(dmg * 0.35) - behind.def);
        if (behind.defending) boltDmg = Math.ceil(boltDmg / 2);
        behind.hp = Math.max(0, behind.hp - boltDmg);
        result.splash.push({
          uid: behind.uid,
          dmg: boltDmg,
          killed: behind.hp <= 0,
          name: behind.name,
        });
        c.log.push({
          text: `🏹 Болт арбалета пробивает насквозь в ${behind.name}: −${boltDmg} ОЗ!`,
          cls: "cl-hit",
        });
      }
    }

    // Уник «Сердце вечной зимы»: убитый замороженный обращает клетку в Лёд
    if (
      result.killed &&
      target.kind === "enemy" &&
      target.ref.frozen &&
      attacker.kind === "hero" &&
      heroHasUnique(attacker.ref, "eternal_winter") &&
      cleaveOrigin &&
      c.tiles?.enemy
    ) {
      c.tiles.enemy[tileKey(cleaveOrigin.row, cleaveOrigin.col)] = {
        type: "ice",
        ttl: 4,
      };
      c.log.push({
        text: `❄️ Сердце вечной зимы сковывает клетку в 🧊 Лёд!`,
        cls: "cl-hit",
      });
    }

    // Уник «Обет последнего защитника»: копит заряд при получении удара
    if (attacker.kind === "enemy") {
      const charger =
        target.kind === "hero" && heroHasUnique(target.ref, "oath_defender")
          ? target.ref
          : cover.covered &&
              cover.guardian &&
              heroHasUnique(cover.guardian, "oath_defender")
            ? cover.guardian
            : null;
      if (charger) {
        charger._oathCharge = Math.min(12, (charger._oathCharge || 0) + 3);
        c.log.push({
          text: `☀️ ${charger.name} копит заряд Обетa (теперь +${charger._oathCharge})!`,
          cls: "cl-heal",
        });
      }
    }

    // Уник «Посох костяного владыки»: взрыв призванного стража при гибели
    if (target.kind === "ally" && result.killed) {
      triggerSummonDeath(state, target.ref, result.splash);
    }
  }

  const aName = attacker.ref.name,
    tName = target.ref.name;
  const coverTag = cover.covered
    ? ` (🧱 −${Math.round(cover.reduction * 100)}%)`
    : "";
  const focusTag = opts.focused ? "⚡ " : "";
  const line = !hit
    ? `${focusTag}${aName} промахивается по ${tName}.`
    : `${focusTag}${aName} ${result.crit ? "💥 критически бьёт" : "бьёт"} ${tName}: −${result.dmg} ОЗ.${coverTag}${result.stunned ? " 💫 Оглушение!" : ""}`;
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

  if (result.killed && !targetKilledByTile) {
    const isHero = target.kind === "hero";
    const death = !isHero
      ? `☠️ ${tName} повержен!`
      : `💔 ${tName} без сознания!`;
    c.log.push({ text: death, cls: "cl-death" });
    if (target.kind !== "ally") {
      addLog(state, death, !isHero ? "good" : "bad");
    }
  }

  // Шипы на броне героя или каменном панцире врага
  if (hit && d.thorns > 0 && attacker.ref.hp > 0) {
    attacker.ref.hp = Math.max(0, attacker.ref.hp - d.thorns);
    result.thornsDmg = d.thorns;
    c.log.push({
      text: `🌵 Шипы ранят ${aName}: −${d.thorns} ОЗ.`,
      cls: "cl-hit",
    });
    if (attacker.ref.hp <= 0) {
      const isHeroAttacker = attacker.kind === "hero";
      const death = isHeroAttacker
        ? `💔 ${aName} теряет сознание от шипов!`
        : `☠️ ${aName} погибает о шипы!`;
      c.log.push({ text: death, cls: "cl-death" });
      if (attacker.kind !== "ally") {
        addLog(state, death, isHeroAttacker ? "bad" : "good");
      }
    }
  }

  // Морозная корка врага (аналог шипов, но вешает Озноб)
  if (hit && dMeta?.frost_armor && attacker.ref.hp > 0) {
    const cr = applyChill(state, attacker.kind, attacker.ref, false);
    if (cr.chilled) result.attackerChilled = true;
  }

  if (attacker.kind === "hero" || attacker.kind === "ally") {
    consumeWeakened(attacker.ref);
  }

  if (c.log.length > 30) c.log.shift();
  return result;
}

const BAD_MOVE_TILES = new Set(["fire", "shards", "mire", "ice"]);

function pickSmokeStepCol(state, hero, allHeroSide) {
  const c = state.combat;
  const freeCols = [0, 1, 2, 3].filter(
    (col) =>
      !allHeroSide.some(
        (h) => h.hp > 0 && h.grid && h.grid.row === 1 && h.grid.col === col,
      ),
  );
  // Не прыгаем на плохие клетки (огонь, камни, трясина, лёд)
  const safeCols = freeCols.filter((col) => {
    const t = getTileAt(c, "hero", { grid: { row: 1, col } });
    return !t || !BAD_MOVE_TILES.has(t.type);
  });
  if (!safeCols.length) return undefined;

  let bestCol = safeCols[0];
  let bestScore = -Infinity;
  for (const col of safeCols) {
    let sc = 0;
    // Приоритет: встать за спину живому союзнику в авангарде (сильное прикрытие ценим выше)
    const frontAlly = allHeroSide.find(
      (h) => h !== hero && h.hp > 0 && h.grid?.row === 0 && h.grid?.col === col,
    );
    if (frontAlly) {
      const fDef = frontAlly.summon
        ? frontAlly.def
        : heroCombatStats(frontAlly).def;
      const strong =
        frontAlly.defending ||
        fDef >= 2 ||
        (!frontAlly.summon && CLASSES[frontAlly.classId]?.strongCover === true);
      sc += strong ? 110 : 100;
    }
    // Полезные клетки получают небольшой бонус
    const t = getTileAt(c, "hero", { grid: { row: 1, col } });
    if (t) {
      if (t.type === "rune") sc += 18;
      else if (t.type === "bush" || t.type === "snowdrift") sc += 15;
      else if (t.type === "highground") sc += 12;
      else if (t.type === "bonfire") {
        sc += (hero.chilled || 0) > 0 || hero.frozen ? 20 : 6;
      }
    }
    // При прочих равных — ближе к текущей колонке
    if (col === hero.grid.col) sc += 3;
    sc -= Math.abs(col - hero.grid.col) * 0.5;
    if (sc > bestScore) {
      bestScore = sc;
      bestCol = col;
    }
  }
  return bestCol;
}

export function performSkill(
  state,
  attacker,
  skillId,
  targetEnemy,
  optsIn = {},
) {
  const hero = attacker.ref;
  const c = state.combat;
  const sk = SKILLS[skillId];
  const sups = getSkillSupports(hero, skillId);
  const focused = !!optsIn.focused;
  hero.cds = hero.cds || {};
  const setCd = () => {
    hero.cds[skillId] = sk.cd + (sups.includes("echo") ? 1 : 0);
  };

  if (skillId === "bulwark") {
    setCd();
    hero.defending = true;
    let rawHeal = 3 + Math.floor(hero.stats.vit / 3) + (focused ? 4 : 0);
    if (sups.includes("extend")) rawHeal += 3;
    if (sups.includes("overlord")) rawHeal += 3;
    const heal = Math.min(hero.maxHp - hero.hp, rawHeal);
    hero.hp += heal;
    const allHeroSide = [...state.party, ...(c.allies || [])];
    const backAllies = state.party
      .filter((h) => h.hp > 0 && h !== hero && h.grid?.row === 1)
      .sort((a, b) => a.hp - b.hp);
    let movedTo = null;
    for (const ally of backAllies) {
      const frontBusy = allHeroSide.some(
        (h) =>
          h !== hero &&
          h.hp > 0 &&
          h.grid?.row === 0 &&
          h.grid?.col === ally.grid.col,
      );
      if (!frontBusy) {
        moveUnitToCell(allHeroSide, hero, 0, ally.grid.col);
        movedTo = ally;
        break;
      }
    }
    if (!movedTo && hero.grid?.row === 1) {
      const freeCol = [0, 1, 2, 3].find(
        (col) =>
          !allHeroSide.some(
            (h) => h.hp > 0 && h.grid?.row === 0 && h.grid?.col === col,
          ),
      );
      if (freeCol !== undefined) moveUnitToCell(allHeroSide, hero, 0, freeCol);
    }
    c.log.push({
      text: `🧱 ${hero.name} занимает Оплот${movedTo ? ` перед ${movedTo.name}` : ""}: защита ×2${heal > 0 ? `, +${heal} ОЗ` : ""}.`,
      cls: "cl-heal",
    });
    onUnitEnterTile(
      state,
      "hero",
      hero,
      enemyTier(state),
      heroCombatStats(hero).hazardResist || 0,
    );
    return { hit: true, healed: heal };
  }

  if (skillId === "holy_mend") {
    setCd();
    const living = state.party.filter((h) => h.hp > 0);
    const patient =
      living.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || hero;
    const wasCritical = patient.hp / patient.maxHp < 0.4;
    let baseHeal = 5 + Math.floor(hero.stats.int / 2) + (focused ? 4 : 0);
    if (heroWeaponFamily(hero) === "staff") baseHeal += 2;
    if (sups.includes("overlord")) baseHeal = Math.round(baseHeal * 1.25);
    if (sups.includes("echo"))
      baseHeal += Math.max(1, Math.round(baseHeal * 0.45));
    const healed = Math.min(patient.maxHp - patient.hp, baseHeal);
    patient.hp += healed;
    const putOut = extinguishTileAt(state, "hero", patient);
    const thawed = meltUnit(state, patient, "Свет милости");
    let focusBack = 0;
    if (
      sups.includes("overlord") &&
      wasCritical &&
      (hero.focus ?? 0) < (hero.maxFocus ?? 3)
    ) {
      hero.focus = (hero.focus ?? 0) + 1;
      focusBack = 1;
    }
    c.log.push({
      text: `✨ ${hero.name} обращает Свет к ${patient.name}${healed > 0 ? `: +${healed} ОЗ` : ""}${putOut ? " (пламя погашено)" : ""}${thawed ? " (холод снят)" : ""}${focusBack ? " (+1 ⚡)" : ""}.`,
      cls: "cl-heal",
    });
    return { hit: true, healed, healedTargetId: patient.id };
  }

  if (skillId === "raise_dead") {
    c.allies = (c.allies || []).filter((a) => a.hp > 0);
    if (c.allies.length >= 2) return { hit: false };

    const occupied = new Set(
      [...state.party, ...c.allies]
        .filter((u) => u.hp > 0 && u.grid)
        .map((u) => `${u.grid.row},${u.grid.col}`),
    );
    const cellScore = (row, col) => {
      let sc = row === 0 ? 30 : 0;
      const t = getTileAt(c, "hero", { grid: { row, col } });
      if (t?.type === "fire") sc -= 40;
      else if (t?.type === "shards") sc -= 15;
      else if (t?.type === "highground" || t?.type === "rune") sc += 8;
      if (
        row === 0 &&
        state.party.some(
          (h) => h.hp > 0 && h.grid?.row === 1 && h.grid?.col === col,
        )
      ) {
        sc += 25; // приоритет — прикрыть союзника в тылу!
      }
      return sc;
    };

    let bestCell = null;
    let bestScore = -Infinity;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        if (occupied.has(`${row},${col}`)) continue;
        const sc = cellScore(row, col);
        if (sc > bestScore) {
          bestScore = sc;
          bestCell = { row, col };
        }
      }
    }
    if (!bestCell) return { hit: false };
    setCd();

    const corpses = c.enemies
      .filter((e) => e.hp <= 0 && !e.raised)
      .sort((a, b) => b.maxHp - a.maxHp);
    const corpse = corpses[0] || null;
    const tier = enemyTier(state);
    let ally;

    if (corpse) {
      corpse.raised = true;
      const cleanName = corpse.name.replace(/\s+#\d+$/, "");
      let hp = Math.max(8, Math.round(corpse.maxHp * (focused ? 0.85 : 0.65)));
      if (sups.includes("overlord")) hp = Math.round(hp * 1.4);
      if (heroHasUnique(hero, "bone_lord_staff")) hp = Math.round(hp * 1.5);
      ally = {
        uid: "a" + ++uidCounter,
        id: corpse.id,
        name: `Восставший ${cleanName}`,
        emoji: corpse.emoji,
        hp,
        maxHp: hp,
        dmg: [...corpse.dmg],
        bonus: Math.max(1, corpse.bonus + (focused ? 1 : 0)),
        def:
          corpse.def + (focused ? 1 : 0) + (sups.includes("overlord") ? 1 : 0),
        acc: corpse.acc,
        eva: corpse.eva,
        speed: Math.max(4, corpse.speed),
        defending: false,
        summon: true,
        grid: bestCell,
      };
    } else {
      let hp = (focused ? 18 : 13) + (tier - 1) * 3;
      if (sups.includes("overlord")) hp = Math.round(hp * 1.4);
      if (heroHasUnique(hero, "bone_lord_staff")) hp = Math.round(hp * 1.5);
      ally = {
        uid: "a" + ++uidCounter,
        id: "skeleton",
        name: "Костяной страж",
        emoji: "💀",
        hp,
        maxHp: hp,
        dmg: [2, 5],
        bonus: 1 + (tier - 1) + (focused ? 1 : 0),
        def: 1 + (focused ? 1 : 0) + (sups.includes("overlord") ? 1 : 0),
        acc: 0.72,
        eva: 0.08,
        speed: 5,
        defending: false,
        summon: true,
        grid: bestCell,
      };
    }

    clearDeadAt(
      [...state.party, ...c.allies],
      bestCell.row,
      bestCell.col,
      ally,
    );
    c.allies.push(ally);
    c.order.push({ kind: "ally", ref: ally });
    c.log.push({
      text: `🪦 ${hero.name} поднимает ${ally.emoji} ${ally.name} (${ally.hp} ОЗ) в ${bestCell.row === 0 ? "авангард" : "тыл"}!`,
      cls: "cl-heal",
    });
    // Часть врагов в этом раунде сразу переключается на нового стража (с «Повелителем» — 100%)
    const aggroP = sups.includes("overlord") ? 1.0 : 0.65;
    for (const e of c.enemies) {
      if (
        e.hp > 0 &&
        e.intent &&
        (e.intent.type === "attack" || e.intent.type === "heavy") &&
        state.rng.chance(aggroP)
      ) {
        e.intent.targetId = ally.uid;
      }
    }
    onUnitEnterTile(state, "ally", ally, tier, 0);
    return { hit: true, summonedUid: ally.uid };
  }

  if (!targetEnemy || targetEnemy.hp <= 0) return { hit: false };
  setCd();
  const target = { kind: "enemy", ref: targetEnemy };
  let opts = {};
  if (skillId === "shield_bash")
    opts = {
      dmgMult: 0.85,
      accBonus: 0.1,
      noCleave: true,
      noKnockback: true,
    };
  else if (skillId === "harpoon")
    opts = { dmgMult: 0.85, accBonus: 0.1, ignoreCover: true, noCleave: true };
  else if (skillId === "snipe")
    opts = {
      dmgMult: 1.05,
      accBonus: 0.15,
      critBonus: 0.2,
      ignoreCover: true,
      ignoreDef: true,
      noCleave: true,
    };
  else if (skillId === "chain_bolt")
    opts = { dmgMult: 0.85, ignoreCover: true, noCleave: true };
  else if (skillId === "frost_bolt")
    opts = { dmgMult: 0.8, accBonus: 0.1, noCleave: true };
  else if (skillId === "smite")
    opts = {
      dmgMult: ENEMIES[targetEnemy.id]?.undead === true ? 1.4 : 1.0,
      accBonus: 0.1,
      pierceBonus: 2,
      noCleave: true,
    };
  else if (skillId === "backstab")
    opts = {
      dmgMult: targetEnemy.hp < targetEnemy.maxHp ? 1.35 : 1.0,
      critBonus: 0.2,
      ignoreCover: true,
      noCleave: true,
    };
  else if (skillId === "smoke_step")
    opts = { dmgMult: 0.85, accBonus: 0.1, noCleave: true };
  else if (skillId === "soul_harvest")
    opts = { accBonus: 0.1, ignoreCover: true, noCleave: true };
  else if (skillId === "flame_burst")
    opts = { dmgMult: 1.0, accBonus: 0.05, ignoreCover: true, noCleave: true };

  if (heroWeaponFamily(hero) === "staff" && (sk.tags || []).includes("magic")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.15;
  }
  if (skillId === "smite" && heroHasUnique(hero, "oath_defender")) {
    opts.useOath = true;
  }
  if (skillId === "shield_bash" && heroHasUnique(hero, "titan_ram")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.4;
  }
  if (skillId === "harpoon" && heroHasUnique(hero, "hawk_mark_bow")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.25;
  }

  if (sups.includes("pierce")) {
    opts.dmgMult = (opts.dmgMult || 1) * 0.85;
    opts.pierceBonus = (opts.pierceBonus || 0) + 3;
    opts.ignoreCover = true;
  }
  if (sups.includes("split")) opts.dmgMult = (opts.dmgMult || 1) * 0.9;
  if (sups.includes("ignite_sup") && !(sk.tags || []).includes("fire"))
    opts.dmgMult = (opts.dmgMult || 1) * 0.9;
  if (sups.includes("blood_pact")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.35;
    const hpCost = Math.min(3, Math.max(0, hero.hp - 1));
    if (hpCost > 0) {
      hero.hp -= hpCost;
      c.log.push({
        text: `🩸 Кровавый договор забирает −${hpCost} ОЗ у ${hero.name}.`,
        cls: "cl-hit",
      });
    }
  }
  if (
    sups.includes("deep_chill") &&
    (sk.tags || []).includes("cold") &&
    ((targetEnemy.chilled || 0) > 0 || targetEnemy.frozen)
  ) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.2;
  }
  if (sups.includes("overlord") && (sk.tags || []).includes("holy")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.2;
  }

  if (focused) {
    opts.accBonus = (opts.accBonus || 0) + 0.25;
    opts.critBonus = (opts.critBonus || 0) + 0.15;
    opts.pierceBonus = (opts.pierceBonus || 0) + 2;
    opts.focused = true;
  }

  const origGrid = targetEnemy.grid ? { ...targetEnemy.grid } : null;
  const res = performAttack(state, attacker, target, opts);
  const isColdSkill = (sk.tags || []).includes("cold");
  const chillTurns =
    2 +
    (isColdSkill && sups.includes("deep_chill") ? 1 : 0) +
    (sups.includes("extend") ? 1 : 0);
  const weakenCharges = sups.includes("extend") ? 2 : 1;

  if (res.hit) {
    if (skillId === "flame_burst") {
      igniteTileAt(state, "enemy", origGrid, sk.name);
      if (meltUnit(state, targetEnemy, sk.name)) res.melted = true;
    }
    if (sups.includes("ignite_sup") && origGrid) {
      igniteTileAt(state, "enemy", origGrid, `🔥 ${sk.name}`);
      if ((sk.tags || []).includes("fire")) {
        igniteBushesAt(state, "enemy", [origGrid], `🔥 ${sk.name}`);
      }
      if (meltUnit(state, targetEnemy, `🔥 ${sk.name}`)) res.melted = true;
    }
    if (
      sups.includes("deep_chill") &&
      skillId !== "frost_bolt" &&
      targetEnemy.hp > 0 &&
      !res.melted
    ) {
      const cr = applyChill(state, "enemy", targetEnemy, false, chillTurns);
      if (cr.chilled) res.chilled = true;
    }
    if (sups.includes("split") && origGrid) {
      const adj = c.enemies.filter(
        (e) =>
          e !== targetEnemy &&
          e.hp > 0 &&
          e.grid &&
          Math.abs(e.grid.row - origGrid.row) +
            Math.abs(e.grid.col - origGrid.col) ===
            1,
      );
      if (adj.length) {
        const other = state.rng.pick(adj);
        let spDmg = Math.max(1, Math.round(res.dmg * 0.5) - other.def);
        if (other.defending) spDmg = Math.ceil(spDmg / 2);
        const spCover = getCoverInfo(state, "enemy", other);
        if (spCover.covered) {
          spDmg = Math.max(1, Math.round(spDmg * (1 - spCover.reduction)));
        }
        other.hp = Math.max(0, other.hp - spDmg);
        res.splash.push({
          uid: other.uid,
          dmg: spDmg,
          killed: other.hp <= 0,
          name: other.name,
        });
        c.log.push({
          text: `🔀 Расщепление задевает ${other.name}: −${spDmg} ОЗ!`,
          cls: "cl-hit",
        });
        if (other.hp <= 0) {
          const death = `☠️ ${other.name} повержен!`;
          c.log.push({ text: death, cls: "cl-death" });
          addLog(state, death, "good");
        }
      }
    }
    if (
      sups.includes("overlord") &&
      (sk.tags || []).includes("holy") &&
      res.killed &&
      (hero.focus ?? 0) < (hero.maxFocus ?? 3)
    ) {
      hero.focus = (hero.focus ?? 0) + 1;
      res.focusGained = (res.focusGained || 0) + 1;
      c.log.push({
        text: `👑 Повелитель: кара возвращает +1 ⚡ ${hero.name}!`,
        cls: "cl-heal",
      });
    }
  }

  // Эхо: повторный ослабленный удар (даже если первый промахнулся)
  if (sups.includes("echo") && targetEnemy.hp > 0) {
    const echoOpts = {
      ...opts,
      dmgMult: (opts.dmgMult || 1) * 0.45,
      noCleave: true,
      noKnockback: true,
    };
    const echoRes = performAttack(state, attacker, target, echoOpts);
    if (echoRes.hit) {
      if (!res.hit) {
        res.hit = true;
        res.dmg = echoRes.dmg;
        res.crit = echoRes.crit;
      } else {
        res.dmg += echoRes.dmg;
      }
      if (echoRes.killed) res.killed = true;
      if (echoRes.healed) res.healed = (res.healed || 0) + echoRes.healed;
      if (echoRes.thornsDmg)
        res.thornsDmg = (res.thornsDmg || 0) + echoRes.thornsDmg;
    }
  }

  if (!res.hit) return res;

  // Уник «Шёпот последнего вздоха» (Удар в спину) и «Лук соколиной метки» (Снайпер)
  if (
    skillId === "backstab" &&
    res.killed &&
    heroHasUnique(hero, "whisper_dagger")
  ) {
    hero.cds[skillId] = 0;
    if ((hero.focus ?? 0) < (hero.maxFocus ?? 3)) {
      hero.focus = (hero.focus ?? 0) + 1;
      res.focusGained = (res.focusGained || 0) + 1;
    }
    c.log.push({
      text: `🗡️ Шёпот последнего вздоха: откат «Удара в спину» и +1 ⚡!`,
      cls: "cl-heal",
    });
  }
  if (
    skillId === "snipe" &&
    res.crit &&
    heroHasUnique(hero, "hawk_mark_bow") &&
    (hero.focus ?? 0) < (hero.maxFocus ?? 3)
  ) {
    hero.focus = (hero.focus ?? 0) + 1;
    res.focusGained = (res.focusGained || 0) + 1;
    c.log.push({
      text: `🦅 Лук соколиной метки возвращает +1 ⚡ ${hero.name}!`,
      cls: "cl-heal",
    });
  }
  if (
    skillId === "harpoon" &&
    targetEnemy.hp > 0 &&
    heroHasUnique(hero, "hawk_mark_bow")
  ) {
    targetEnemy.marked = true;
    c.log.push({
      text: `🎯 ${targetEnemy.name} помечен (+15% точн., +25% крита до конца раунда)!`,
      cls: "cl-hit",
    });
  }

  if (skillId === "shield_bash" && targetEnemy.hp > 0) {
    if (heroHasUnique(hero, "titan_ram")) {
      targetEnemy.stunned = true;
      targetEnemy.intent = { type: "stunned" };
      res.stunned = true;
    }
    if (targetEnemy.grid.row === 0) {
      const col = targetEnemy.grid.col;
      const back = c.enemies.find(
        (e) => e.hp > 0 && e.grid?.row === 1 && e.grid?.col === col,
      );
      if (!back) {
        moveUnitToCell(c.enemies, targetEnemy, 1, col);
        c.log.push({
          text: `🔨 Таран отбрасывает ${targetEnemy.name} в тыл!`,
          cls: "cl-hit",
        });
        onUnitEnterTile(state, "enemy", targetEnemy, enemyTier(state));
        if (targetEnemy.hp <= 0) res.killed = true;
      } else {
        const colDmg =
          (4 + enemyTier(state)) * (heroHasUnique(hero, "titan_ram") ? 2 : 1);
        targetEnemy.hp = Math.max(0, targetEnemy.hp - colDmg);
        back.hp = Math.max(0, back.hp - colDmg);
        res.dmg += colDmg;
        res.splash.push({
          uid: back.uid,
          dmg: colDmg,
          killed: back.hp <= 0,
          name: back.name,
        });
        if (targetEnemy.hp > 0) {
          targetEnemy.stunned = true;
          targetEnemy.intent = { type: "stunned" };
          res.stunned = true;
        } else {
          res.killed = true;
        }
        c.log.push({
          text: `💥 Столкновение! ${targetEnemy.name} врезается в ${back.name} (−${colDmg} ОЗ обоим)!`,
          cls: "cl-hit",
        });
        if (targetEnemy.hp <= 0) {
          c.log.push({
            text: `☠️ ${targetEnemy.name} повержен!`,
            cls: "cl-death",
          });
          addLog(state, `☠️ ${targetEnemy.name} повержен!`, "good");
        }
        if (back.hp <= 0) {
          c.log.push({ text: `☠️ ${back.name} повержен!`, cls: "cl-death" });
          addLog(state, `☠️ ${back.name} повержен!`, "good");
        }
      }
    } else if (state.rng.chance(0.45)) {
      targetEnemy.stunned = true;
      targetEnemy.intent = { type: "stunned" };
      res.stunned = true;
      c.log.push({
        text: `💫 Таран оглушает ${targetEnemy.name}!`,
        cls: "cl-hit",
      });
    }
  } else if (
    skillId === "harpoon" &&
    targetEnemy.hp > 0 &&
    targetEnemy.grid.row === 1
  ) {
    const col = targetEnemy.grid.col;
    const front = c.enemies.find(
      (e) => e.hp > 0 && e.grid?.row === 0 && e.grid?.col === col,
    );
    moveUnitToCell(c.enemies, targetEnemy, 0, col);
    c.log.push({
      text: front
        ? `🪝 Гарпун вытаскивает ${targetEnemy.name} в авангард (вместо ${front.name})!`
        : `🪝 Гарпун вытаскивает ${targetEnemy.name} в авангард!`,
      cls: "cl-hit",
    });
    const tier = enemyTier(state);
    onUnitEnterTile(state, "enemy", targetEnemy, tier);
    if (targetEnemy.hp <= 0) res.killed = true;
    if (front) onUnitEnterTile(state, "enemy", front, tier);
  } else if (skillId === "chain_bolt") {
    const col = targetEnemy.grid.col;
    const secondary =
      c.enemies.find(
        (e) => e.hp > 0 && e !== targetEnemy && e.grid?.col === col,
      ) ||
      c.enemies.find(
        (e) =>
          e.hp > 0 && e !== targetEnemy && e.grid?.row === targetEnemy.grid.row,
      );
    if (secondary) {
      const a = heroCombatStats(hero);
      const sTile = getTileMods(c, "enemy", secondary);
      const baseArc = Math.max(
        c.biome === "swamp" ? 0.85 : 0.65,
        c.weather?.lightningMult || 0,
      );
      const mult = baseArc * sTile.lightningMult;
      let arcDmg = Math.max(
        1,
        Math.round((state.rng.int(a.dmg[0], a.dmg[1]) + a.bonus) * mult) -
          (secondary.def + sTile.def),
      );
      if (secondary.defending) arcDmg = Math.max(1, Math.ceil(arcDmg / 2));
      secondary.hp = Math.max(0, secondary.hp - arcDmg);
      res.splash.push({
        uid: secondary.uid,
        dmg: arcDmg,
        killed: secondary.hp <= 0,
        name: secondary.name,
      });
      c.log.push({
        text: `⚡ Молния бьёт и по ${secondary.name}: −${arcDmg} ОЗ!`,
        cls: "cl-hit",
      });
      if (secondary.hp <= 0) {
        c.log.push({ text: `☠️ ${secondary.name} повержен!`, cls: "cl-death" });
        addLog(state, `☠️ ${secondary.name} повержен!`, "good");
      }
    }
    igniteBushesAt(
      state,
      "enemy",
      [targetEnemy.grid, secondary?.grid],
      "Молния",
    );
  } else if (skillId === "frost_bolt") {
    extinguishTileAt(state, "enemy", targetEnemy);
    if (targetEnemy.hp > 0) {
      targetEnemy.weakened = Math.max(
        Number(targetEnemy.weakened) || 0,
        weakenCharges,
      );
      c.log.push({
        text: `❄️ ${targetEnemy.name} охвачен стужей (−40% на ${weakenCharges} ат.)!`,
        cls: "cl-hit",
      });
      const canFreeze = !!(
        focused ||
        c.weather?.frostBoltChills ||
        sups.includes("echo")
      );
      const cr = applyChill(state, "enemy", targetEnemy, canFreeze, chillTurns);
      if (cr.frozen) res.frozen = true;
      else if (cr.chilled) res.chilled = true;
    }
  } else if (skillId === "smite") {
    if (targetEnemy.hp > 0 && (res.crit || focused)) {
      targetEnemy.weakened = Math.max(
        Number(targetEnemy.weakened) || 0,
        weakenCharges,
      );
      c.log.push({
        text: `☀️ Кара ослепляет ${targetEnemy.name} (−40% на ${weakenCharges} ат.)!`,
        cls: "cl-hit",
      });
    }
  } else if (skillId === "smoke_step") {
    if (targetEnemy.hp > 0) {
      targetEnemy.weakened = Math.max(
        Number(targetEnemy.weakened) || 0,
        weakenCharges,
      );
      c.log.push({
        text: `💨 ${hero.name} бросает дым в ${targetEnemy.name} (−40% на ${weakenCharges} ат.)!`,
        cls: "cl-hit",
      });
    }
    if (hero.grid?.row === 0) {
      const allHeroSide = [...state.party, ...(c.allies || [])];
      const freeBackCol = pickSmokeStepCol(state, hero, allHeroSide);
      if (freeBackCol !== undefined) {
        clearDeadAt(allHeroSide, 1, freeBackCol, hero);
        hero.grid = { row: 1, col: freeBackCol };
        c.log.push({
          text: `💨 ${hero.name} отскакивает в тыл!`,
          cls: "cl-heal",
        });
        onUnitEnterTile(
          state,
          "hero",
          hero,
          enemyTier(state),
          heroCombatStats(hero).hazardResist || 0,
        );
      }
    }
  } else if (skillId === "soul_harvest" && res.dmg > 0 && hero.hp > 0) {
    const ratio = focused ? 1.0 : 0.5;
    const drain = Math.min(
      hero.maxHp - hero.hp,
      Math.max(1, Math.round(res.dmg * ratio)),
    );
    if (drain > 0) {
      hero.hp += drain;
      res.healed = (res.healed || 0) + drain;
      c.log.push({
        text: `🩸 ${hero.name} вытягивает +${drain} ОЗ!`,
        cls: "cl-heal",
      });
    }
  }

  return res;
}

export function performMove(state, unitWrapper, row, col) {
  const c = state.combat;
  const side = unitWrapper.kind;
  const unit = unitWrapper.ref;
  const allUnits =
    side === "hero" || side === "ally"
      ? [...state.party, ...(c.allies || [])]
      : c.enemies;
  const occupant = allUnits.find(
    (u) =>
      u !== unit &&
      u.hp > 0 &&
      u.grid &&
      u.grid.row === row &&
      u.grid.col === col,
  );
  clearDeadAt(allUnits, row, col, unit);
  const old = unit.grid ? { ...unit.grid } : { row, col };
  unit.grid = { row, col };
  if (occupant) occupant.grid = old;

  const tile = getTileAt(c, side, unit);
  if (occupant) {
    const occTile = getTileAt(c, side, occupant);
    c.log.push({
      text: `🔄 ${unit.name} меняется местами с ${occupant.name}${tile ? ` (${tile.meta.emoji} ${tile.meta.name})` : ""}${occTile ? ` · ${occupant.name}: ${occTile.meta.emoji} ${occTile.meta.name}` : ""}.`,
      cls: "cl-heal",
    });
  } else {
    c.log.push({
      text: `👣 ${unit.name} переходит в ${row === 0 ? "авангард" : "тыл"}${tile ? ` (${tile.meta.emoji} ${tile.meta.name})` : ""}.`,
      cls: "cl-heal",
    });
  }

  const tier = enemyTier(state);
  const resist =
    side === "hero" && !unit.summon
      ? heroCombatStats(unit).hazardResist || 0
      : 0;
  onUnitEnterTile(state, side, unit, tier, resist);
  if (occupant && occupant.hp > 0) {
    const occResist =
      !occupant.summon && (side === "hero" || side === "ally")
        ? heroCombatStats(occupant).hazardResist || 0
        : 0;
    onUnitEnterTile(
      state,
      occupant.summon ? "ally" : side,
      occupant,
      tier,
      occResist,
    );
  }
  return {
    swappedId: occupant ? occupant.uid || occupant.id : null,
  };
}

export function executeAllyTurn(state, ally) {
  const c = state.combat;
  const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
  if (!aliveEnemies.length) return null;

  const col = ally.grid?.col;
  const sameLineFront = aliveEnemies.find(
    (e) => e.grid?.col === col && e.grid?.row === 0,
  );
  const frontLowest = aliveEnemies
    .filter((e) => e.grid?.row === 0)
    .sort((a, b) => a.hp - b.hp)[0];
  const target =
    sameLineFront ||
    frontLowest ||
    aliveEnemies.slice().sort((a, b) => a.hp - b.hp)[0];

  const res = performAttack(
    state,
    { kind: "ally", ref: ally },
    { kind: "enemy", ref: target },
  );
  return { action: "attack", targetId: target.uid, ...res };
}

export function executeEnemyTurn(state, enemy) {
  const c = state.combat;
  const intent = enemy.intent || { type: "attack" };

  if (enemy.frozen || intent.type === "frozen") {
    enemy.frozen = false;
    enemy.chilled = 0;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🧊 ${enemy.name} скован льдом и пропускает ход!`,
      cls: "cl-miss",
    });
    return { action: "frozen" };
  }
  if (enemy.stunned || intent.type === "stunned") {
    enemy.stunned = false;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `💫 ${enemy.name} оглушён и пропускает ход!`,
      cls: "cl-miss",
    });
    return { action: "stunned" };
  }
  if (intent.type === "done") {
    return { action: "done" };
  }

  if (intent.type === "move") {
    let dest = intent.dest;
    const taken =
      !dest ||
      c.enemies.some(
        (e) =>
          e.hp > 0 &&
          e.grid &&
          e.grid.row === dest.row &&
          e.grid.col === dest.col,
      );
    if (taken) dest = pickEnemyMoveDest(state, enemy);
    if (dest) {
      enemy.justMoved = true;
      enemy.intent = { type: "done" };
      performMove(state, { kind: "enemy", ref: enemy }, dest.row, dest.col);
      return { action: "move" };
    }
    enemy.justMoved = false;
    enemy.defending = true;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} не находит места для маневра и уходит в оборону.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal: 0 };
  }
  enemy.justMoved = false;

  if (intent.type === "guard") {
    enemy.defending = true;
    const heal = Math.min(enemy.maxHp - enemy.hp, 2 + enemyTier(state));
    enemy.hp += heal;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} уходит в оборону${heal > 0 ? ` (+${heal} ОЗ)` : ""}.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal };
  }

  if (intent.type === "heal_ally") {
    const wounded = c.enemies
      .filter((e) => e.hp > 0 && e.hp < e.maxHp)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    const patient =
      c.enemies.find(
        (e) => e.uid === intent.targetId && e.hp > 0 && e.hp < e.maxHp,
      ) || wounded[0];
    if (patient) {
      const amount = Math.min(patient.maxHp - patient.hp, 5 + enemyTier(state));
      patient.hp += amount;
      patient.weakened = false;
      patient.chilled = 0;
      enemy.intent = { type: "done" };
      c.log.push({
        text: `💚 ${enemy.name} врачует ${patient.name}: +${amount} ОЗ!`,
        cls: "cl-hit",
      });
      return { action: "heal", targetId: patient.uid, amount };
    }
    enemy.defending = true;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} уходит в оборону.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal: 0 };
  }

  if (intent.type === "cover_ally") {
    enemy.defending = true;
    const dest = intent.dest;
    const occupied =
      !dest ||
      c.enemies.some(
        (e) =>
          e !== enemy &&
          e.hp > 0 &&
          e.grid?.row === dest.row &&
          e.grid?.col === dest.col,
      );
    let moved = false;
    if (
      !occupied &&
      !(enemy.grid?.row === dest.row && enemy.grid?.col === dest.col)
    ) {
      clearDeadAt(c.enemies, dest.row, dest.col, enemy);
      enemy.grid = { row: dest.row, col: dest.col };
      moved = true;
      onUnitEnterTile(state, "enemy", enemy, enemyTier(state));
    }
    const heal = Math.min(enemy.maxHp - enemy.hp, 2 + enemyTier(state));
    enemy.hp += heal;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🧱 ${enemy.name} встаёт в авангард и поднимает щит${heal > 0 ? ` (+${heal} ОЗ)` : ""}!`,
      cls: "cl-heal",
    });
    return { action: "guard", heal, moved };
  }

  if (intent.type === "summon") {
    const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
    const occupied = new Set(
      c.enemies
        .filter((e) => e.hp > 0 && e.grid)
        .map((e) => `${e.grid.row},${e.grid.col}`),
    );
    let freeCell = null;
    for (const row of [0, 1]) {
      const cols = state.rng.shuffle([0, 1, 2, 3]);
      for (const col of cols) {
        if (occupied.has(`${row},${col}`)) continue;
        const tile = getTileAt(c, "enemy", { grid: { row, col } });
        if (tile?.type === "fire") continue;
        freeCell = { row, col };
        break;
      }
      if (freeCell) break;
    }
    if (aliveEnemies.length < 4 && freeCell) {
      const minion = makeEnemy(
        "skeleton",
        state.rng,
        enemyTier(state),
        false,
        isNight(state),
      );
      const sameCount = c.enemies.filter((e) => e.id === "skeleton").length;
      if (sameCount > 0) {
        minion.num = sameCount + 1;
        minion.name = `${minion.name} #${minion.num}`;
      }
      minion.summoned = true;
      minion.xp = 0;
      minion.gold = 0;
      clearDeadAt(c.enemies, freeCell.row, freeCell.col, minion);
      minion.grid = freeCell;
      minion.intent = rollEnemyIntent(state, minion);
      c.enemies.push(minion);
      c.order.push({ kind: "enemy", ref: minion });
      enemy.intent = { type: "done" };
      c.log.push({
        text: `🪦 ${enemy.name} поднимает ${minion.emoji} ${minion.name}!`,
        cls: "cl-death",
      });
      return { action: "summon", summonedUid: minion.uid };
    }
  }

  if (intent.type === "aoe" || intent.type === "blizzard_aoe") {
    const isBlizz = intent.type === "blizzard_aoe";
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0)
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0)
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: isBlizz ? ENEMY_INTENT_MODS.blizzard_aoe.mult : BAL.aoeMult,
        ignoreCover: isBlizz,
        accBonus: 0.05,
      });
      if (isBlizz && res.hit && tw.ref.hp > 0) {
        const cr = applyChill(state, tw.kind, tw.ref, false);
        if (cr.chilled) res.chilled = true;
      }
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "line") {
    const col = intent.targetCol ?? 0;
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0 && h.grid?.col === col)
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0 && a.grid?.col === col)
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `⚡ ${enemy.name} рассекает линию ${col + 1}!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.line.mult,
        ignoreCover: true,
        accBonus: 0.05,
      });
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "bomb_lob") {
    const cols = intent.targetCols || [0, 1];
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0 && cols.includes(h.grid?.col))
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0 && cols.includes(a.grid?.col))
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `💣 ${enemy.name} швыряет бомбу в колонки ${cols[0] + 1}–${cols[1] + 1}!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.bomb_lob.mult,
        ignoreCover: true,
        accBonus: 0.08,
      });
      if (res.hit && tw.ref.hp > 0) meltUnit(state, tw.ref, "Взрыв бомбы");
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    const coords = [];
    for (const row of [0, 1]) {
      for (const col of cols) coords.push({ row, col });
    }
    igniteBushesAt(state, "hero", coords, "Бомба врага");
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "row_cleave") {
    const row = intent.targetRow ?? 0;
    const cols = intent.targetCols || [0, 1];
    const hits = [];
    const targets = [
      ...state.party
        .filter(
          (h) => h.hp > 0 && h.grid?.row === row && cols.includes(h.grid.col),
        )
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter(
          (a) => a.hp > 0 && a.grid?.row === row && cols.includes(a.grid.col),
        )
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `🪓 ${enemy.name} сметает ${row === 0 ? "авангард" : "тыл"} (${cols[0] + 1}–${cols[1] + 1})!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.row_cleave.mult,
        accBonus: 0.05,
      });
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  const target = findHeroSideTarget(state, intent.targetId);
  if (!target) {
    enemy.intent = { type: "done" };
    return { action: "done" };
  }
  const mod = ENEMY_INTENT_MODS[intent.type] || ENEMY_INTENT_MODS.attack;
  const targetKind = target.summon ? "ally" : "hero";
  const isColdTarget = (target.chilled || 0) > 0 || !!target.frozen;
  const lanceBonus = intent.type === "ice_lance" && isColdTarget ? 1.4 : 1.0;
  const res = performAttack(
    state,
    { kind: "enemy", ref: enemy },
    { kind: targetKind, ref: target },
    { dmgMult: mod.mult * lanceBonus, ignoreCover: mod.ignoreCover },
  );

  const heroSide = [
    ...state.party,
    ...(c.allies || []).filter((a) => a.hp > 0),
  ];
  const tier = enemyTier(state);

  if (res.hit && target.hp > 0) {
    if (
      (intent.type === "push" || intent.type === "chill_push") &&
      target.grid?.row === 0
    ) {
      const col = target.grid.col;
      const back = heroSide.find(
        (u) => u.hp > 0 && u.grid?.row === 1 && u.grid?.col === col,
      );
      if (!back) {
        moveUnitToCell(heroSide, target, 1, col);
        res.movedId = target.uid || target.id;
        c.log.push({
          text: `🔨 ${enemy.name} отбрасывает ${target.name} в тыл!`,
          cls: "cl-hit",
        });
        onUnitEnterTile(
          state,
          targetKind,
          target,
          tier,
          target.summon ? 0 : heroCombatStats(target).hazardResist || 0,
        );
      } else {
        const colDmg = 3 + tier;
        target.hp = Math.max(0, target.hp - colDmg);
        back.hp = Math.max(0, back.hp - colDmg);
        res.dmg += colDmg;
        res.splash.push({
          uid: back.uid || back.id,
          dmg: colDmg,
          killed: back.hp <= 0,
          name: back.name,
        });
        c.log.push({
          text: `💥 Столкновение! ${target.name} врезается в ${back.name} (−${colDmg} ОЗ обоим)!`,
          cls: "cl-hit",
        });
        if (target.hp <= 0) {
          const msg = `💔 ${target.name} без сознания!`;
          c.log.push({ text: msg, cls: "cl-death" });
          if (!target.summon) addLog(state, msg, "bad");
        }
        if (back.hp <= 0) {
          const msg = `💔 ${back.name} без сознания!`;
          c.log.push({ text: msg, cls: "cl-death" });
          if (!back.summon) addLog(state, msg, "bad");
        }
      }
    } else if (intent.type === "pull" && target.grid?.row === 1) {
      const col = target.grid.col;
      const front = heroSide.find(
        (u) => u.hp > 0 && u.grid?.row === 0 && u.grid?.col === col,
      );
      moveUnitToCell(heroSide, target, 0, col);
      res.movedId = target.uid || target.id;
      if (front) res.swappedId = front.uid || front.id;
      c.log.push({
        text: front
          ? `🪝 ${enemy.name} вытягивает ${target.name} в авангард (вместо ${front.name})!`
          : `🪝 ${enemy.name} вытягивает ${target.name} в авангард!`,
        cls: "cl-hit",
      });
      onUnitEnterTile(
        state,
        targetKind,
        target,
        tier,
        target.summon ? 0 : heroCombatStats(target).hazardResist || 0,
      );
      if (front) {
        onUnitEnterTile(
          state,
          front.summon ? "ally" : "hero",
          front,
          tier,
          front.summon ? 0 : heroCombatStats(front).hazardResist || 0,
        );
      }
    } else if (intent.type === "ignite") {
      igniteTileAt(state, "hero", target.grid, enemy.name);
      if (meltUnit(state, target, enemy.name)) res.melted = true;
    } else if (intent.type === "curse") {
      target.weakened = true;
      c.log.push({
        text: `❄️ ${target.name} ослаблен (−40% к след. атаке)!`,
        cls: "cl-hit",
      });
    } else if (
      (intent.type === "drain_focus" || intent.type === "frost_drain") &&
      !target.summon &&
      (target.focus || 0) > 0
    ) {
      target.focus--;
      res.focusDrained = 1;
      c.log.push({
        text: `🌀 ${enemy.name} вытягивает −1 ⚡ Фокуса у ${target.name}!`,
        cls: "cl-hit",
      });
    } else if (intent.type === "freeze_cast") {
      const cr = applyChill(state, targetKind, target, true);
      if (cr.frozen) res.frozen = true;
      else if (cr.chilled) res.chilled = true;
    } else if (
      intent.type === "stun" &&
      !target.summon &&
      state.rng.chance(0.55)
    ) {
      target.stunned = true;
      res.stunned = true;
      c.log.push({
        text: `💫 ${enemy.name} оглушает ${target.name}!`,
        cls: "cl-death",
      });
    }
    if (intent.type === "chill_push" || intent.type === "frost_drain") {
      const cr = applyChill(state, targetKind, target, false);
      if (cr.chilled) res.chilled = true;
    }
  }

  consumeWeakened(enemy);
  enemy.intent = { type: "done" };
  return { action: "attack", targetId: target.uid || target.id, ...res };
}

export function combatRewards(state) {
  const c = state.combat;
  const baseEnemies = c.enemies.filter((e) => !e.summoned);
  const pReward = c.patrolReward;
  const goldMult =
    (1 +
      state.party
        .filter((h) => h.hp > 0)
        .reduce((s, h) => s + heroCombatStats(h).goldBonus, 0)) *
    (pReward === "high" ? 1.4 : pReward === "low" ? 0.8 : 1);
  const gold = Math.max(
    1,
    Math.round(baseEnemies.reduce((s, e) => s + e.gold, 0) * goldMult),
  );
  const xpTotal = baseEnemies.reduce((s, e) => s + e.xp, 0);
  const share = Math.ceil(
    (xpTotal / state.party.length) * (pReward === "high" ? 1.3 : 1),
  );
  state.gold += gold;
  for (const h of state.party) gainXp(state, h, share);

  let drop = null;
  if (state.rng.chance(pReward === "high" ? 0.65 : 0.4)) {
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
  const gemChance =
    pReward === "high"
      ? Math.min(0.85, baseGemChance + 0.25)
      : pReward === "low"
        ? Math.max(0.05, baseGemChance - 0.08)
        : baseGemChance;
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
  const p = Math.min(0.9, 0.45 + avgAgi * 0.02);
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
    h.weakened = false;
    h.stunned = false;
    h.chilled = 0;
    h.frozen = false;
    h._oathCharge = 0;
    delete h.cds;
  }
}
