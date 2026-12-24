// ============================================================
// skills/index.js — реестр исполнителей навыков.
// performSkill — диспетчер на ~10 строк: новый навык больше не
// удлиняет общую функцию, а получает свою именованную в файле
// своего класса. Навык без исполнителя бьёт обычной атакой.
//
// Карточки навыков — content/skills.js; общий конвейер — shared.js.
// ============================================================

import { makeSkillCtx, performDefaultSkill } from "./shared.js";
import { performBulwark, performShieldBash } from "./warrior.js";
import { performHolyMend, performSmite } from "./paladin.js";
import { performHarpoon, performSnipe } from "./ranger.js";
import { performBackstab, performSmokeStep } from "./rogue.js";
import {
  performChainBolt,
  performFrostBolt,
  performFlameBurst,
} from "./mage.js";
import { performSoulHarvest, performRaiseDead } from "./necromancer.js";
import {
  performRiposte,
  performCleaveRow,
  performSunder,
  performDoubleStab,
  performHuntersMark,
  performKnockbackBolt,
  performArcaneRune,
  performPolaritySwap,
} from "./weapons.js";

export const SKILL_PERFORMERS = {
  bulwark: performBulwark,
  holy_mend: performHolyMend,
  raise_dead: performRaiseDead,
  shield_bash: performShieldBash,
  harpoon: performHarpoon,
  snipe: performSnipe,
  chain_bolt: performChainBolt,
  frost_bolt: performFrostBolt,
  smite: performSmite,
  backstab: performBackstab,
  smoke_step: performSmokeStep,
  soul_harvest: performSoulHarvest,
  flame_burst: performFlameBurst,
  wpn_riposte: performRiposte,
  wpn_cleave_row: performCleaveRow,
  wpn_sunder: performSunder,
  wpn_double_stab: performDoubleStab,
  wpn_hunters_mark: performHuntersMark,
  wpn_knockback_bolt: performKnockbackBolt,
  wpn_arcane_rune: performArcaneRune,
  wpn_polarity_swap: performPolaritySwap,
};

export function performSkill(
  state,
  attacker,
  skillId,
  targetEnemy,
  optsIn = {},
) {
  const ctx = makeSkillCtx(state, attacker, skillId, targetEnemy, optsIn);
  const performer = SKILL_PERFORMERS[skillId] || performDefaultSkill;
  return performer(ctx);
}
