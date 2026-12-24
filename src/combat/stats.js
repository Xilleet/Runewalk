// ============================================================
// combat/stats.js — боевые характеристики героя из экипировки.
// ============================================================

import { effectiveItem } from "../loot.js";
import { heroHasPerk, heroHasTrait } from "./heroes.js";

// Боевые характеристики героя, выводимые из экипировки и статов
export function heroCombatStats(h) {
  const w = effectiveItem(h.weapon);
  const a = effectiveItem(h.armor);
  const t = effectiveItem(h.trinket);
  const gear = [w, a, t].filter(Boolean);
  const sum = (k) => gear.reduce((s, g) => s + (g[k] || 0), 0);

  const hasStalwart = heroHasPerk(h, "stalwart_stance");
  const injDmg = h.injured && !hasStalwart ? -1 : 0;
  const injAcc = h.injured && !hasStalwart ? -0.1 : 0;
  const frontDef = hasStalwart && h.grid?.row === 0 ? 1 : 0;

  const isFront = h.grid?.row === 0;
  const isBack = h.grid?.row === 1;
  const aDef = a?.def || 0;
  const isSpartan = heroHasTrait(h, "spartan");
  const trBonus =
    (heroHasTrait(h, "brawler") ? (isFront ? 1 : isBack ? -1 : 0) : 0) +
    (heroHasTrait(h, "homebody") && isBack ? 1 : 0) +
    (isSpartan && aDef <= 1 ? 2 : 0);
  const trAcc =
    (heroHasTrait(h, "gambler") ? -0.08 : 0) +
    (heroHasTrait(h, "cautious") ? 0.1 : 0) +
    (heroHasTrait(h, "herbalist") ? -0.05 : 0) +
    (heroHasTrait(h, "brawler") && isBack ? -0.05 : 0) +
    (heroHasTrait(h, "homebody") && isFront ? -0.05 : 0) +
    (isSpartan && aDef >= 3 ? -0.05 : 0);
  const trEva =
    (heroHasTrait(h, "coward") ? 0.1 : 0) +
    (heroHasTrait(h, "homebody") && isBack ? 0.08 : 0) +
    (heroHasTrait(h, "juggernaut") ? -0.05 : 0) +
    (heroHasTrait(h, "lucky") ? -0.05 : 0) +
    (heroHasTrait(h, "captain") ? -0.05 : 0) +
    (isSpartan && aDef <= 1 ? 0.15 : 0);
  const trDef =
    (heroHasTrait(h, "brawler") && isFront ? 1 : 0) +
    (heroHasTrait(h, "homebody") && isFront ? -1 : 0) +
    (heroHasTrait(h, "juggernaut") ? 1 : 0) +
    (heroHasTrait(h, "duelist") ? -1 : 0);
  const trCrit =
    (heroHasTrait(h, "gambler") ? 0.1 : 0) +
    (heroHasTrait(h, "cautious") ? -0.05 : 0) +
    (heroHasTrait(h, "herbalist") ? -0.05 : 0);
  const trLifesteal = heroHasTrait(h, "bloodthirsty") ? 0.12 : 0;
  const trRegen =
    (heroHasTrait(h, "ascetic") ? 1 : 0) +
    (heroHasTrait(h, "herbalist") ? 1 : 0);
  const trSpd =
    (heroHasTrait(h, "cautious") ? -1 : 0) +
    (heroHasTrait(h, "duelist") ? 2 : 0) +
    (heroHasTrait(h, "juggernaut") ? -2 : 0) +
    (heroHasTrait(h, "impetuous") ? 1 : 0) +
    (isSpartan && aDef >= 3 ? -1 : 0);

  const salveDef = h._salveBuff ? 1 : 0;
  const salveResist = h._salveBuff ? 1 : 0;
  const oilBonus = h._oilBuff ? 2 : 0;

  return {
    dmg: w.dmg,
    bonus:
      Math.floor(h.stats[w.stat] / 3) +
      sum("dmgBonus") +
      injDmg +
      trBonus +
      oilBonus,
    acc:
      0.7 +
      h.stats.agi * 0.015 +
      sum("acc") +
      injAcc +
      trAcc +
      (w.family === "wand" ? 0.08 : 0),
    eva: h.stats.agi * 0.015 + sum("eva") + trEva,
    def: Math.max(0, sum("def") + frontDef + trDef + salveDef),
    crit: Math.max(0, 0.08 + h.stats.agi * 0.005 + sum("crit") + trCrit),
    pierce: sum("pierce") + oilBonus,
    lifesteal: sum("lifesteal") + trLifesteal,
    stun: sum("stun"),
    chill: sum("chill"),
    cleave: sum("cleave"),
    thorns: sum("thorns"),
    goldBonus: sum("goldBonus"),
    regen: sum("regen") + trRegen,
    ignite: sum("ignite"),
    knockback: sum("knockback"),
    hazardResist: sum("hazardResist") + salveResist,
    focusGain: sum("focusGain"),
    focusBonus: sum("focusBonus"),
    spdBonus: sum("spdBonus") + trSpd,
  };
}
