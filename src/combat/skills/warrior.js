// ============================================================
// skills/warrior.js — приёмы Рыцаря: 🧱 Оплот и 🔨 Таран.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique } from "../heroes.js";
import { moveUnitToCell } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { heroCombatStats } from "../stats.js";
import { onUnitEnterTile } from "../../battlefield.js";
import { addLog } from "../../state.js";

export function performBulwark(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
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

export function performShieldBash(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, accBonus: 0.1, noCleave: true, noKnockback: true },
    {
      tune(ctx, opts) {
        if (heroHasUnique(ctx.hero, "titan_ram")) {
          opts.dmgMult = (opts.dmgMult || 1) * 1.4;
        }
      },
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0) {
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
                (4 + enemyTier(state)) *
                (heroHasUnique(hero, "titan_ram") ? 2 : 1);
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
                c.log.push({
                  text: `☠️ ${back.name} повержен!`,
                  cls: "cl-death",
                });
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
        }
      },
    },
  );
}
