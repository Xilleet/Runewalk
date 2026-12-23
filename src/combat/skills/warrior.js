// ============================================================
// skills/warrior.js — приёмы Рыцаря: 🧱 Оплот и 🔨 Таран.
// ============================================================

import { attackPipeline } from "./shared.js";
import { heroHasUnique, heroHasPerk } from "../heroes.js";
import { moveUnitToCell } from "../grid.js";
import { enemyTier } from "../enemies.js";
import { heroCombatStats } from "../stats.js";
import { onUnitEnterTile } from "../../battlefield.js";
import { addLog } from "../../state.js";

export function performBulwark(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
  setCd();
  hero.defending = true;
  hero.bulwarkAll = true;
  hero._bulwarkFocusReady = true;
  hero.weakened = false;
  hero.chilled = 0;
  let rawHeal = 5 + Math.floor(hero.stats.vit / 2) + (focused ? 4 : 0);
  if (sups.includes("extend")) rawHeal += 3;
  if (sups.includes("overlord")) rawHeal += 3;
  if (sups.includes("momentum")) rawHeal += 3;
  if (sups.includes("haste")) rawHeal = Math.max(1, Math.round(rawHeal * 0.85));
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
    text: `🧱 ${hero.name} встаёт в Оплот${movedTo ? ` перед ${movedTo.name}` : ""}: защита ×2 и прикрытие всего тыла${heal > 0 ? `, +${heal} ОЗ` : ""}.`,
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
    {
      dmgMult: 1.0,
      accBonus: 0.15,
      pierceBonus: 1,
      noCleave: true,
      noKnockback: true,
    },
    {
      tune(ctx, opts) {
        if (heroHasUnique(ctx.hero, "titan_ram")) {
          opts.dmgMult = (opts.dmgMult || 1) * 1.4;
        }
        if (heroHasPerk(ctx.hero, "crushing_blow")) {
          opts.pierceBonus = (opts.pierceBonus || 0) + 2;
        }
      },
      onHit(ctx, res) {
        const { c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0 && targetEnemy.defending) {
          targetEnemy.defending = false;
          c.log.push({
            text: `💥 Таран сбивает блок с ${targetEnemy.name}!`,
            cls: "cl-hit",
          });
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
              if (heroHasPerk(hero, "steel_charge")) {
                targetEnemy.weakened = Math.max(
                  Number(targetEnemy.weakened) || 0,
                  1,
                );
              }
              c.log.push({
                text: `🔨 Таран отбрасывает ${targetEnemy.name} в тыл${heroHasPerk(hero, "steel_charge") ? " и ослабляет (−40%)" : ""}!`,
                cls: "cl-hit",
              });
              onUnitEnterTile(state, "enemy", targetEnemy, enemyTier(state));
              if (targetEnemy.hp <= 0) res.killed = true;
            } else {
              const colDmg =
                (4 +
                  enemyTier(state) +
                  (heroHasPerk(hero, "steel_charge") ? 3 : 0) +
                  (ctx.sups.includes("momentum") ? 3 : 0)) *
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
              if (heroHasPerk(hero, "thunder_breach")) {
                if (ctx.focused && back.hp > 0) {
                  back.stunned = true;
                  back.intent = { type: "stunned" };
                }
                if ((hero.focus ?? 0) < (hero.maxFocus ?? 3)) {
                  hero.focus = (hero.focus ?? 0) + 1;
                  res.focusGained = (res.focusGained || 0) + 1;
                }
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
          } else if (state.rng.chance(0.65)) {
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
