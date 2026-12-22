// ============================================================
// skills/necromancer.js — приёмы Некроманта: 🩸 Жатва и
// 🪦 Поднять павшего.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique } from "../heroes.js";
import { clearDeadAt } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { getTileAt, onUnitEnterTile } from "../../battlefield.js";
import { nextUid } from "../uid.js";

export function performSoulHarvest(ctx) {
  return attackPipeline(
    ctx,
    { accBonus: 0.1, ignoreCover: true, noCleave: true },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { hero, c, targetEnemy, focused } = ctx;
        if (res.dmg > 0 && hero.hp > 0) {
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
      },
    },
  );
}

export function performRaiseDead(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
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
      uid: nextUid("a"),
      id: corpse.id,
      name: `Восставший ${cleanName}`,
      emoji: corpse.emoji,
      hp,
      maxHp: hp,
      dmg: [...corpse.dmg],
      bonus: Math.max(1, corpse.bonus + (focused ? 1 : 0)),
      def: corpse.def + (focused ? 1 : 0) + (sups.includes("overlord") ? 1 : 0),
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
      uid: nextUid("a"),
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

  clearDeadAt([...state.party, ...c.allies], bestCell.row, bestCell.col, ally);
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
