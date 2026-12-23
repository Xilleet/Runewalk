// ============================================================
// skills/paladin.js — приёмы Паладина: ✨ Свет милости и ☀️ Кара.
// ============================================================

import { attackPipeline } from "./shared.js";
import { ENEMIES } from "../../data.js";
import { heroWeaponFamily, heroHasUnique, heroHasPerk } from "../heroes.js";
import { meltUnit } from "../status.js";
import { extinguishTileAt, igniteTileAt } from "../../battlefield.js";

export function performHolyMend(ctx) {
  const { state, hero, c, sups, focused, setCd } = ctx;
  setCd();
  const living = state.party.filter((h) => h.hp > 0);
  const patient =
    living.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || hero;
  const wasCritical = patient.hp / patient.maxHp < 0.4;
  let baseHeal =
    5 +
    Math.floor(hero.stats.int / 2) +
    Math.round(patient.maxHp * 0.1) +
    (focused ? 4 : 0) +
    (heroHasPerk(hero, "lightbearer") ? 2 : 0);
  if (heroWeaponFamily(hero) === "staff") baseHeal += 2;
  if (sups.includes("overlord")) baseHeal = Math.round(baseHeal * 1.25);
  if (sups.includes("haste"))
    baseHeal = Math.max(1, Math.round(baseHeal * 0.85));
  if (sups.includes("echo"))
    baseHeal += Math.max(1, Math.round(baseHeal * 0.45));
  const healed = Math.min(patient.maxHp - patient.hp, baseHeal);
  patient.hp += healed;
  const putOut = extinguishTileAt(state, "hero", patient);
  const thawed = meltUnit(state, patient, "Свет милости");
  const calmed = !!patient.weakened;
  patient.weakened = false;
  if (heroHasPerk(hero, "mercy_vow")) {
    patient.stunned = false;
    patient.defending = true;
  }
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
    text: `✨ ${hero.name} обращает Свет к ${patient.name}${healed > 0 ? `: +${healed} ОЗ` : ""}${putOut ? " (пламя погашено)" : ""}${thawed ? " (холод снят)" : ""}${calmed ? " (ослабление снято)" : ""}${focusBack ? " (+1 ⚡)" : ""}.`,
    cls: "cl-heal",
  });
  if (sups.includes("ward") && hero.hp > 0) {
    hero.defending = true;
    c.log.push({
      text: `🛡️ Магический барьер укрывает ${hero.name} до след. хода!`,
      cls: "cl-heal",
    });
  }
  return { hit: true, healed, healedTargetId: patient.id };
}

export function performSmite(ctx) {
  if (!ctx.targetEnemy) return { hit: false };
  return attackPipeline(
    ctx,
    {
      dmgMult:
        ENEMIES[ctx.targetEnemy.id]?.undead === true ||
        (heroHasPerk(ctx.hero, "righteous_wrath") && !!ctx.targetEnemy.weakened)
          ? 1.4
          : 1.0,
      accBonus: 0.1,
      pierceBonus: 2,
      noCleave: true,
    },
    {
      tune(ctx, opts) {
        if (heroHasUnique(ctx.hero, "oath_defender")) opts.useOath = true;
        if (heroHasPerk(ctx.hero, "dawn_seal")) opts.ignoreDefending = true;
      },
      onHit(ctx, res, origGrid) {
        const { state, hero, targetEnemy } = ctx;
        if (heroHasPerk(hero, "dawn_seal")) {
          targetEnemy.defending = false;
          if (ENEMIES[targetEnemy.id]?.undead === true && origGrid) {
            igniteTileAt(state, "enemy", origGrid, "Печать рассвета");
          }
        }
      },
      post(ctx, res, origGrid, chillTurns, weakenCharges) {
        const { state, hero, c, targetEnemy, focused } = ctx;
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
        if (
          res.killed &&
          ENEMIES[targetEnemy.id]?.undead === true &&
          heroHasPerk(hero, "flame_of_faith") &&
          (hero.focus ?? 0) < (hero.maxFocus ?? 3)
        ) {
          hero.focus = (hero.focus ?? 0) + 1;
          res.focusGained = (res.focusGained || 0) + 1;
          c.log.push({
            text: `🔥 Пламя веры возвращает +1 ⚡ ${hero.name}!`,
            cls: "cl-heal",
          });
        }
        if (res.crit && heroHasPerk(hero, "righteous_wrath")) {
          const patient = state.party
            .filter((h) => h.hp > 0 && h.hp < h.maxHp)
            .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (patient) {
            const gh = Math.min(patient.maxHp - patient.hp, 4);
            patient.hp += gh;
            c.pendingTileFx = c.pendingTileFx || [];
            c.pendingTileFx.push({ uid: patient.id, dmg: gh, kind: "heal" });
            c.log.push({
              text: `⚖️ Праведный гнев лечит ${patient.name}: +${gh} ОЗ!`,
              cls: "cl-heal",
            });
          }
        }
      },
    },
  );
}
