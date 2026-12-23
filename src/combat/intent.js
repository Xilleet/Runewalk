// ============================================================
// combat/intent.js — намерения врагов: выбор действия и цели
// (rollEnemyIntent) и предпросмотр для подсказок в UI
// (getIntentPreview). Меняется с каждым новым врагом.
// ============================================================

import { ENEMIES, BAL } from "../data.js";
import { getTileAt, getTileMods } from "../battlefield.js";
import { enemyTier } from "./enemies.js";
import { pickEnemyMoveDest, ENEMY_INTENT_MODS, getCoverInfo } from "./grid.js";
import { heroCombatStats } from "./stats.js";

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
    type = enemySkills?.curse
      ? "curse"
      : enemySkills?.blizzard_aoe
        ? "blizzard_aoe"
        : "attack";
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
  } else if (aliveAllies.length && rng.chance(0.38)) {
    target = rng.pick(aliveAllies);
  } else if (rng.chance(0.6)) {
    target = alive.reduce((a, b) => (a.hp <= b.hp ? a : b));
  } else {
    target = rng.pick(alive);
  }

  return { type, targetId: target ? target.uid || target.id : null };
}
export function findHeroSideTarget(state, targetId) {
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
    const heal =
      enemy.id === "ice_crystal"
        ? state.bossEmpowered
          ? 4
          : 3
        : 5 + enemyTier(state);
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
  const effCoverRed = cover.covered
    ? Math.max(0, cover.reduction - (mod.coverPierce || 0))
    : 0;
  const isCold = (target.chilled || 0) > 0 || !!target.frozen;
  const lanceBonus = intent.type === "ice_lance" && isCold ? 1.25 : 1.0;
  const frozenMult = target.frozen ? BAL.frozenDmgMult : 1.0;
  const calc = (raw) => {
    let val = Math.max(
      1,
      Math.round(
        (raw + eTile.dmgBonus) * mod.mult * lanceBonus * weak * frozenMult,
      ) - effDef,
    );
    if (target.defending) val = Math.ceil(val / 2);
    if (effCoverRed > 0) val = Math.max(1, Math.round(val * (1 - effCoverRed)));
    return val;
  };
  let clashDmg = 0;
  let clashTarget = null;
  if (
    (intent.type === "push" || intent.type === "chill_push") &&
    target.grid?.row === 0
  ) {
    const heroSide = [
      ...state.party,
      ...(state.combat?.allies || []).filter((a) => a.hp > 0),
    ];
    const back = heroSide.find(
      (u) => u.hp > 0 && u.grid?.row === 1 && u.grid?.col === target.grid.col,
    );
    if (back) {
      clashDmg = 3 + enemyTier(state);
      clashTarget = back;
    }
  }
  return {
    type: intent.type,
    min: calc(enemy.dmg[0] + enemy.bonus),
    max: calc(enemy.dmg[1] + enemy.bonus),
    target,
    clashDmg,
    clashTarget,
    willFreeze:
      intent.type === "freeze_cast" &&
      (target.chilled || 0) > 0 &&
      !target.frozen,
    lanceBoosted: intent.type === "ice_lance" && isCold,
  };
}
