// ============================================================
// skills/ranger.js — приёмы Следопыта: 🪝 Гарпун и 🎯 Снайпер.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique } from "../heroes.js";
import { moveUnitToCell } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { onUnitEnterTile } from "../../battlefield.js";

export function performHarpoon(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, accBonus: 0.1, ignoreCover: true, noCleave: true },
    {
      tune(ctx, opts) {
        if (heroHasUnique(ctx.hero, "hawk_mark_bow")) {
          opts.dmgMult = (opts.dmgMult || 1) * 1.25;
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
        const { hero, c } = ctx;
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
      },
    },
  );
}
