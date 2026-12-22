// ============================================================
// skills/paladin.js — приёмы Паладина: ✨ Свет милости и ☀️ Кара.
// ============================================================

import { attackPipeline } from "./shared.js";
import { ENEMIES } from "../../data.js";
import { heroWeaponFamily, heroHasUnique } from "../heroes.js";
import { meltUnit } from "../status.js";
import { extinguishTileAt } from "../../battlefield.js";

export function performHolyMend(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
  setCd();
  const living = state.party.filter((h) => h.hp > 0);
  const patient =
    living.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || hero;
  const wasCritical = patient.hp / patient.maxHp < 0.4;
  let baseHeal = 5 + Math.floor(hero.stats.int / 2) + (focused ? 4 : 0);
  if (heroWeaponFamily(hero) === "staff") baseHeal += 2;
  if (sups.includes("overlord")) baseHeal = Math.round(baseHeal * 1.25);
  if (sups.includes("echo"))
    baseHeal += Math.max(1, Math.round(baseHeal * 0.45));
  const healed = Math.min(patient.maxHp - patient.hp, baseHeal);
  patient.hp += healed;
  const putOut = extinguishTileAt(state, "hero", patient);
  const thawed = meltUnit(state, patient, "Свет милости");
  let focusBack = 0;
  if (
    sups.includes("overlord") &&
    wasCritical &&
    (hero.focus ?? 0) < (hero.maxFocus ?? 3)
  ) {
    hero.focus = (hero.focus ?? 0) + 1;
    focusBack = 1;
  }
  c.log.push({
    text: `✨ ${hero.name} обращает Свет к ${patient.name}${healed > 0 ? `: +${healed} ОЗ` : ""}${putOut ? " (пламя погашено)" : ""}${thawed ? " (холод снят)" : ""}${focusBack ? " (+1 ⚡)" : ""}.`,
    cls: "cl-heal",
  });
  return { hit: true, healed, healedTargetId: patient.id };
}

export function performSmite(ctx) {
  if (!ctx.targetEnemy) return { hit: false };
  return attackPipeline(
    ctx,
    {
      dmgMult: ENEMIES[ctx.targetEnemy.id]?.undead === true ? 1.4 : 1.0,
      accBonus: 0.1,
      pierceBonus: 2,
      noCleave: true,
    },
    {
      tune(ctx, opts) {
        if (heroHasUnique(ctx.hero, "oath_defender")) opts.useOath = true;
      },
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { hero, c, targetEnemy, focused } = ctx;
        if (targetEnemy.hp > 0 && (res.crit || focused)) {
          targetEnemy.weakened = Math.max(
            Number(targetEnemy.weakened) || 0,
            weakenCharges,
          );
          c.log.push({
            text: `☀️ Кара ослепляет ${targetEnemy.name} (−40% на ${weakenCharges} ат.)!`,
            cls: "cl-hit",
          });
        }
      },
    },
  );
}
