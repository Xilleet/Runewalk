// ============================================================
// combat/stats.js — боевые характеристики героя из экипировки.
// ============================================================

import { effectiveItem } from "../loot.js";
import { heroHasPerk } from "./heroes.js";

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
  return {
    dmg: w.dmg,
    bonus: Math.floor(h.stats[w.stat] / 3) + sum("dmgBonus") + injDmg,
    acc:
      0.7 +
      h.stats.agi * 0.015 +
      sum("acc") +
      injAcc +
      (w.family === "wand" ? 0.08 : 0),
    eva: h.stats.agi * 0.015 + sum("eva"),
    def: sum("def") + frontDef,
    crit: 0.08 + h.stats.agi * 0.005 + sum("crit"),
    pierce: sum("pierce"),
    lifesteal: sum("lifesteal"),
    stun: sum("stun"),
    chill: sum("chill"),
    cleave: sum("cleave"),
    thorns: sum("thorns"),
    goldBonus: sum("goldBonus"),
    regen: sum("regen"),
    ignite: sum("ignite"),
    knockback: sum("knockback"),
    hazardResist: sum("hazardResist"),
    focusGain: sum("focusGain"),
    focusBonus: sum("focusBonus"),
    spdBonus: sum("spdBonus"),
  };
}
