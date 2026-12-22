// ============================================================
// skills/ranger.js — приёмы Следопыта: 🪝 Гарпун и 🎯 Снайпер.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique, heroHasPerk } from "../heroes.js";
import { moveUnitToCell } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { getTileAt, onUnitEnterTile } from "../../battlefield.js";

export function performHarpoon(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, accBonus: 0.1, ignoreCover: true, noCleave: true },
    {
      tune(ctx, opts) {
        if (ctx.targetEnemy?.grid?.row === 0) {
          opts.dmgMult = (opts.dmgMult || 1) * 1.2;
        }
        if (heroHasUnique(ctx.hero, "hawk_mark_bow")) {
          opts.dmgMult = (opts.dmgMult || 1) * 1.25;
        }
        if (heroHasPerk(ctx.hero, "armor_tip")) {
          opts.pierceBonus = (opts.pierceBonus || 0) + 2;
        }
      },
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0 && heroHasUnique(hero, "hawk_mark_bow")) {
          targetEnemy.marked = true;
          c.log.push({
            text: `🎯 ${targetEnemy.name} помечен (+15% точн., +25% крита до конца раунда)!`,
            cls: "cl-hit",
          });
        }
        if (targetEnemy.hp > 0 && targetEnemy.grid.row === 1) {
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
          const dt = getTileAt(c, "enemy", targetEnemy);
          const isHazardTile =
            !!dt &&
            (dt.type === "shards" || dt.type === "fire" || dt.type === "ice");
          let pullBonus = 0;
          if (heroHasPerk(hero, "trapper_hook")) {
            targetEnemy.weakened = Math.max(
              Number(targetEnemy.weakened) || 0,
              1,
            );
            if (isHazardTile) pullBonus += 3;
          }
          if (isHazardTile && ctx.sups.includes("momentum")) pullBonus += 3;
          if (pullBonus > 0) {
            targetEnemy.hp = Math.max(0, targetEnemy.hp - pullBonus);
            res.dmg += pullBonus;
            c.log.push({
              text: `🪝 +${pullBonus} доп. урона на «${dt.meta.name}»!`,
              cls: "cl-hit",
            });
          }
          if (front && heroHasPerk(hero, "huntsman")) {
            front.weakened = Math.max(Number(front.weakened) || 0, 1);
          }
          onUnitEnterTile(state, "enemy", targetEnemy, tier);
          if (targetEnemy.hp <= 0) res.killed = true;
          if (front) onUnitEnterTile(state, "enemy", front, tier);
        }
      },
    },
  );
}

export function performSnipe(ctx) {
  return attackPipeline(
    ctx,
    {
      dmgMult: 1.05,
      accBonus: 0.15,
      critBonus: 0.2,
      ignoreCover: true,
      ignoreDef: true,
      noCleave: true,
    },
    {
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { hero, c, skillId } = ctx;
        if (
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
        if (res.killed && heroHasPerk(hero, "no_miss")) {
          hero.cds[skillId] = 0;
          if ((hero.focus ?? 0) < (hero.maxFocus ?? 3)) {
            hero.focus = (hero.focus ?? 0) + 1;
            res.focusGained = (res.focusGained || 0) + 1;
          }
          c.log.push({
            text: `🎯 Без промаха: перезарядка «Снайпера» сброшена и +1 ⚡!`,
            cls: "cl-heal",
          });
        }
      },
    },
  );
}
