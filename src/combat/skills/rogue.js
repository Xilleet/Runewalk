// ============================================================
// skills/rogue.js — приёмы Плута: 🗡️ Удар в спину и 💨 Отскок в тень.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique, heroHasPerk } from "../heroes.js";
import { clearDeadAt } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { heroCombatStats } from "../stats.js";
import { getTileAt, onUnitEnterTile } from "../../battlefield.js";
import { pickSmokeStepCol } from "../attacks.js";

export function performBackstab(ctx) {
  if (!ctx.targetEnemy) return { hit: false };
  const t = ctx.targetEnemy;
  const coldCond =
    heroHasPerk(ctx.hero, "cold_blood") &&
    (!!t.weakened || (t.chilled || 0) > 0 || !!t.frozen || !!t.stunned);
  const backPierce =
    heroHasPerk(ctx.hero, "crimson_shadow") && ctx.hero.grid?.row === 1 ? 2 : 0;
  return attackPipeline(
    ctx,
    {
      dmgMult: t.hp < t.maxHp || coldCond ? 1.35 : 1.0,
      critBonus: 0.2,
      pierceBonus: backPierce,
      ignoreCover: true,
      noCleave: true,
    },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { hero, c, skillId } = ctx;
        if (res.killed && heroHasUnique(hero, "whisper_dagger")) {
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
      },
    },
  );
}

export function performSmokeStep(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, accBonus: 0.1, noCleave: true },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy } = ctx;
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
        if (heroHasPerk(hero, "smoke_dance")) {
          hero.defending = true;
          hero._smokeCrit = true;
          c.log.push({
            text: `💨 Танец дыма: ${hero.name} получает защиту и +15% крита на след. удар!`,
            cls: "cl-heal",
          });
        }
        const allHeroSide = [...state.party, ...(c.allies || [])];
        if (hero.grid?.row === 0) {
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
        } else if (hero.grid?.row === 1) {
          const curTile = getTileAt(c, "hero", hero);
          const badHere =
            !!curTile &&
            (curTile.type === "fire" ||
              curTile.type === "shards" ||
              curTile.type === "mire" ||
              curTile.type === "ice");
          const hasCover = allHeroSide.some(
            (u) =>
              u !== hero &&
              u.hp > 0 &&
              u.grid?.row === 0 &&
              u.grid?.col === hero.grid.col,
          );
          if (badHere || !hasCover) {
            const bestCol = pickSmokeStepCol(state, hero, allHeroSide);
            if (bestCol !== undefined && bestCol !== hero.grid.col) {
              const destHasCover = allHeroSide.some(
                (u) =>
                  u !== hero &&
                  u.hp > 0 &&
                  u.grid?.row === 0 &&
                  u.grid?.col === bestCol,
              );
              if (badHere || destHasCover) {
                clearDeadAt(allHeroSide, 1, bestCol, hero);
                hero.grid = { row: 1, col: bestCol };
                c.log.push({
                  text: `💨 ${hero.name} смещается в безопасный тыл!`,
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
          }
        }
      },
    },
  );
}
