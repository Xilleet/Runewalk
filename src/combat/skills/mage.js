// ============================================================
// skills/mage.js — приёмы Чародея: ⚡ По линии, ❄️ Стужа и
// 🔥 Огненная вспышка (готовый навык «на будущее» из content/skills.js).
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroCombatStats } from "../stats.js";
import { heroHasPerk } from "../heroes.js";
import { meltUnit, applyChill } from "../status.js";
import {
  getTileMods,
  igniteBushesAt,
  igniteTileAt,
  extinguishTileAt,
} from "../../battlefield.js";
import { addLog } from "../../state.js";

const WET_BIOMES = new Set(["swamp", "autumn_swamp", "blight"]);

export function performChainBolt(ctx) {
  const hasResonance = heroHasPerk(ctx.hero, "storm_resonance");
  return attackPipeline(
    ctx,
    {
      dmgMult: 0.9,
      accBonus: 0.1,
      pierceBonus: hasResonance ? 1 : 0,
      ignoreCover: true,
      noCleave: true,
    },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy } = ctx;
        const col = targetEnemy.grid.col;
        const sameCol = c.enemies.filter(
          (e) => e.hp > 0 && e !== targetEnemy && e.grid?.col === col,
        );
        const sameRow = c.enemies.filter(
          (e) =>
            e.hp > 0 &&
            e !== targetEnemy &&
            e.grid?.col !== col &&
            e.grid?.row === targetEnemy.grid.row,
        );
        const maxExtra = heroHasPerk(hero, "tempest_volley") ? 2 : 1;
        const secondaries = [...sameCol, ...sameRow].slice(0, maxExtra);
        const a = heroCombatStats(hero);
        const baseArc =
          Math.max(
            WET_BIOMES.has(c.biome) ? 0.85 : 0.65,
            c.weather?.lightningMult || 0,
          ) + (hasResonance ? 0.2 : 0);

        for (const secondary of secondaries) {
          const sTile = getTileMods(c, "enemy", secondary);
          const mult = baseArc * sTile.lightningMult;
          const effDef = Math.max(
            0,
            secondary.def + sTile.def - (hasResonance ? 1 : 0),
          );
          let arcDmg = Math.max(
            1,
            Math.round((state.rng.int(a.dmg[0], a.dmg[1]) + a.bonus) * mult) -
              effDef,
          );
          if (secondary.defending) arcDmg = Math.max(1, Math.ceil(arcDmg / 2));
          if (secondary.id === "lich") {
            const crystals = c.enemies.filter(
              (e) => e.id === "ice_crystal" && e.hp > 0,
            ).length;
            const sh = Math.min(0.9, crystals * 0.3);
            if (sh > 0) arcDmg = Math.max(1, Math.round(arcDmg * (1 - sh)));
          }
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
          [targetEnemy.grid, ...secondaries.map((e) => e.grid)],
          "Молния",
        );
      },
    },
  );
}

export function performFrostBolt(ctx) {
  const alreadyCold =
    !!ctx.targetEnemy &&
    ((ctx.targetEnemy.chilled || 0) > 0 || !!ctx.targetEnemy.frozen);
  return attackPipeline(
    ctx,
    {
      dmgMult: alreadyCold ? 0.9 * 1.2 : 0.9,
      accBonus: 0.15,
      noCleave: true,
      isFrostBolt: true,
    },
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
            sups.includes("echo") ||
            heroHasPerk(hero, "permafrost")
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
