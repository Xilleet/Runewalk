// ============================================================
// skills/necromancer.js — приёмы Некроманта: 🩸 Жатва и
// 🪦 Поднять павшего.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique, heroHasPerk } from "../heroes.js";
import { isNight } from "../../state.js";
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
        const { state, hero, c, focused } = ctx;
        if (res.dmg > 0 && hero.hp > 0) {
          const ratio = focused ? 1.0 : 0.5;
          const rawDrain = Math.max(1, Math.round(res.dmg * ratio));
          const drain = Math.min(hero.maxHp - hero.hp, rawDrain);
          if (drain > 0) {
            hero.hp += drain;
            res.healed = (res.healed || 0) + drain;
            c.log.push({
              text: `🩸 ${hero.name} вытягивает +${drain} ОЗ!`,
              cls: "cl-heal",
            });
          }
          if (heroHasPerk(hero, "life_siphon")) {
            const ally = state.party
              .filter((h) => h !== hero && h.hp > 0 && h.hp < h.maxHp)
              .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
            if (ally) {
              const share = Math.max(
                1,
                Math.round(
                  (drain === 0 ? rawDrain : drain) * (drain === 0 ? 1.0 : 0.5),
                ),
              );
              const ah = Math.min(ally.maxHp - ally.hp, share);
              if (ah > 0) {
                ally.hp += ah;
                c.pendingTileFx = c.pendingTileFx || [];
                c.pendingTileFx.push({ uid: ally.id, dmg: ah, kind: "heal" });
                c.log.push({
                  text: `🩸 Переливание жизни: ${ally.name} получает +${ah} ОЗ!`,
                  cls: "cl-heal",
                });
              }
            }
          }
        }
        if (
          res.killed &&
          heroHasPerk(hero, "soul_reaper") &&
          (hero.focus ?? 0) < (hero.maxFocus ?? 3)
        ) {
          hero.focus = (hero.focus ?? 0) + 1;
          res.focusGained = (res.focusGained || 0) + 1;
          c.log.push({
            text: `👁️ Жатва душ возвращает +1 ⚡ ${hero.name}!`,
            cls: "cl-heal",
          });
        }
      },
    },
  );
}

export function performRaiseDead(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
  c.allies = (c.allies || []).filter((a) => a.hp > 0);
  if (c.allies.length >= 1) {
    setCd();
    const ally = c.allies[0];
    const rawHeal = Math.max(2, Math.round(ally.maxHp * 0.3));
    const healed = Math.min(ally.maxHp - ally.hp, rawHeal);
    ally.hp += healed;
    ally.defending = true;
    let dmgBoost = 0;
    if ((ally._buffStacks || 0) < 3) {
      ally._buffStacks = (ally._buffStacks || 0) + 1;
      ally.bonus += 2;
      dmgBoost = 2;
    }
    c.log.push({
      text: `🪦 ${hero.name} усиливает ${ally.name}:${healed > 0 ? ` +${healed} ОЗ,` : ""} 🛡️ защита${dmgBoost ? ` и +${dmgBoost} урона` : ""}!`,
      cls: "cl-heal",
    });
    if (sups.includes("ward") && hero.hp > 0) {
      hero.defending = true;
      c.log.push({
        text: `🛡️ Магический барьер укрывает ${hero.name} до след. хода!`,
        cls: "cl-heal",
      });
    }
    return { hit: true, healed, healedTargetId: ally.uid };
  }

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
    const hpCap = 18 + tier * 5;
    let hp = Math.min(
      hpCap,
      Math.max(8, Math.round(corpse.maxHp * (focused ? 0.55 : 0.45))),
    );
    if (sups.includes("overlord")) hp = Math.round(hp * 1.4);
    if (heroHasPerk(hero, "bone_shield")) hp = Math.round(hp * 1.3);
    if (heroHasUnique(hero, "bone_lord_staff")) hp = Math.round(hp * 1.5);
    ally = {
      uid: nextUid("a"),
      id: corpse.id,
      name: `Восставший ${cleanName}`,
      emoji: corpse.emoji,
      hp,
      maxHp: hp,
      dmg: [...corpse.dmg],
      bonus:
        Math.max(1, corpse.bonus + (focused ? 1 : 0)) +
        (heroHasPerk(hero, "cursed_phalanx") ? 2 : 0),
      def:
        corpse.def +
        (focused ? 1 : 0) +
        (sups.includes("overlord") ? 1 : 0) +
        (heroHasPerk(hero, "cursed_phalanx") ? 1 : 0),
      acc: corpse.acc,
      eva: corpse.eva,
      speed: Math.max(4, corpse.speed),
      defending: heroHasPerk(hero, "bone_shield"),
      summon: true,
      grid: bestCell,
    };
  } else {
    let hp = (focused ? 18 : 13) + (tier - 1) * 3;
    if (sups.includes("overlord")) hp = Math.round(hp * 1.4);
    if (heroHasPerk(hero, "bone_shield")) hp = Math.round(hp * 1.3);
    if (heroHasUnique(hero, "bone_lord_staff")) hp = Math.round(hp * 1.5);
    ally = {
      uid: nextUid("a"),
      id: "skeleton",
      name: "Костяной страж",
      emoji: "💀",
      hp,
      maxHp: hp,
      dmg: [2, 5],
      bonus:
        1 +
        (tier - 1) +
        (focused ? 1 : 0) +
        (heroHasPerk(hero, "cursed_phalanx") ? 2 : 0),
      def:
        1 +
        (focused ? 1 : 0) +
        (sups.includes("overlord") ? 1 : 0) +
        (heroHasPerk(hero, "cursed_phalanx") ? 1 : 0),
      acc: 0.72,
      eva: 0.08,
      speed: 5,
      defending: heroHasPerk(hero, "bone_shield"),
      summon: true,
      grid: bestCell,
    };
  }

  clearDeadAt([...state.party, ...c.allies], bestCell.row, bestCell.col, ally);
  c.allies.push(ally);
  c.order.push({ kind: "ally", ref: ally });
  c.log.push({
    text: `🪦 ${hero.name} поднимает ${ally.emoji} ${ally.name} (${ally.hp} ОЗ${ally.defending ? ", 🛡️ в защите" : ""}) в ${bestCell.row === 0 ? "авангард" : "тыл"}!`,
    cls: "cl-heal",
  });
  // Часть врагов сразу переключается на нового стража (с «Повелителем» — 100%, с «Проклятой фалангой» — 85%)
  const aggroP = sups.includes("overlord")
    ? 1.0
    : heroHasPerk(hero, "cursed_phalanx")
      ? 0.85
      : 0.65;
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
  if (sups.includes("ward") && hero.hp > 0) {
    hero.defending = true;
    c.log.push({
      text: `🛡️ Магический барьер укрывает ${hero.name} до след. хода!`,
      cls: "cl-heal",
    });
  }
  return { hit: true, summonedUid: ally.uid };
}
