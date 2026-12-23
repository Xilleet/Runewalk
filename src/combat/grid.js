// ============================================================
// combat/grid.js — тактическая сетка 2×4: расстановка, прикрытие,
// перестановки, оценка клеток для ИИ, таблица модификаторов
// намерений ENEMY_INTENT_MODS.
// ============================================================

import { ENEMIES, CLASSES, BAL } from "../data.js";
import { getTileAt } from "../battlefield.js";
import { heroCombatStats } from "./stats.js";
import { heroHasPerk } from "./heroes.js";

export function calcHitChance(acc, eva) {
  return Math.min(0.95, Math.max(0.25, acc - eva));
}

export function assignGridPositions(units, side, rng) {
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
  const bulwarkGuard = heroSide
    ? allies.find((a) => a.hp > 0 && a.bulwarkAll && !a.summon)
    : null;
  if (!front && !bulwarkGuard) {
    return { covered: false, reduction: 0, guardian: null };
  }

  const calcRed = (g) => {
    if (!g) return 0;
    const gDef = heroSide && !g.summon ? heroCombatStats(g).def : g.def;
    const strong =
      g.defending ||
      gDef >= 2 ||
      (heroSide && !g.summon && CLASSES[g.classId]?.strongCover === true);
    const sw = heroSide && !g.summon && heroHasPerk(g, "shield_wall");
    return sw ? 0.6 : strong ? BAL.coverStrong : BAL.coverWeak;
  };

  const fRed = calcRed(front);
  const bRed = calcRed(bulwarkGuard);
  const guardian = bRed >= fRed && bulwarkGuard ? bulwarkGuard : front;
  return {
    covered: true,
    reduction: Math.max(fRed, bRed),
    guardian,
  };
}
export function clearDeadAt(allUnits, row, col, except = null) {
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

export function moveUnitToCell(allUnits, unit, newRow, newCol) {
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

export function pickEnemyMoveDest(state, enemy) {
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
export const ENEMY_INTENT_MODS = {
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
  ice_lance: { mult: 0.85, ignoreCover: false, coverPierce: 0.2 },
  frost_drain: { mult: 0.7, ignoreCover: true },
  bomb_lob: { mult: 0.75, ignoreCover: true },
};
