// ============================================================
// skills/mage.js — приёмы Чародея: ⚡ По линии, ❄️ Стужа и
// 🔥 Огненная вспышка (готовый навык «на будущее» из content/skills.js).
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroCombatStats } from "../stats.js";
import { meltUnit, applyChill } from "../status.js";
import {
  getTileMods,
  igniteBushesAt,
  igniteTileAt,
  extinguishTileAt,
} from "../../battlefield.js";
import { addLog } from "../../state.js";

export function performChainBolt(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, ignoreCover: true, noCleave: true },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy } = ctx;
        const col = targetEnemy.grid.col;
        const secondary =
          c.enemies.find(
            (e) => e.hp > 0 && e !== targetEnemy && e.grid?.col === col,
          ) ||
          c.enemies.find(
            (e) =>
              e.hp > 0 &&
              e !== targetEnemy &&
              e.grid?.row === targetEnemy.grid.row,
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
            c.log.push({
              text: `☠️ ${secondary.name} повержен!`,
              cls: "cl-death",
            });
            addLog(state, `☠️ ${secondary.name} повержен!`, "good");
          }
        }
        igniteBushesAt(
          state,
          "enemy",
          [targetEnemy.grid, secondary?.grid],
          "Молния",
        );
      },
    },
  );
}

export function performFrostBolt(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.8, accBonus: 0.1, noCleave: true },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy, sups, focused } = ctx;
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
          const cr = applyChill(
            state,
            "enemy",
            targetEnemy,
            canFreeze,
            chillTurns,
          );
          if (cr.frozen) res.frozen = true;
          else if (cr.chilled) res.chilled = true;
        }
      },
    },
  );
}

export function performFlameBurst(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 1.0, accBonus: 0.05, ignoreCover: true, noCleave: true },
    {
      onHit(ctx, res, origGrid) {
        const { state, targetEnemy, sk } = ctx;
        igniteTileAt(state, "enemy", origGrid, sk.name);
        if (meltUnit(state, targetEnemy, sk.name)) res.melted = true;
      },
    },
  );
}
