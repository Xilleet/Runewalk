// ============================================================
// combat/attacks.js — атаки героя и всех юнитов: расчёт характеристик
// попадания, предпросмотр действия (previewHeroAction), сам удар
// performAttack со всеми аффиксами/архетипами/униками
// и перемещение performMove.
// ============================================================

import { ENEMIES, SKILLS, CLASSES, BAL } from "../data.js";
import { addLog, dayPhase, isNight } from "../state.js";
import {
  getTileMods,
  getTileAt,
  igniteTileAt,
  onUnitEnterTile,
  tileKey,
} from "../battlefield.js";
import {
  heroHasUnique,
  heroHasPerk,
  partyHasPerk,
  heroHasTrait,
  heroWeaponFamily,
  triggerSummonDeath,
  getSkillSupports,
} from "./heroes.js";

const HAWK_TILES = new Set(["highground", "bush", "snowdrift"]);

function hasColumnPartner(state, hero) {
  if (!hero?.grid) return false;
  const sideUnits = [...state.party, ...(state.combat?.allies || [])];
  return sideUnits.some(
    (u) => u !== hero && u.hp > 0 && u.grid && u.grid.col === hero.grid.col,
  );
}

export function lichCrystalShield(combat, targetEnemy) {
  if (!combat || targetEnemy?.id !== "lich") return 0;
  const crystals = combat.enemies.filter(
    (e) => e.id === "ice_crystal" && e.hp > 0,
  ).length;
  return Math.min(0.9, crystals * 0.3);
}
import { enemyTier } from "./enemies.js";
import {
  calcHitChance,
  getCoverInfo,
  moveUnitToCell,
  clearDeadAt,
} from "./grid.js";
import { meltUnit, applyChill, consumeWeakened } from "./status.js";
import { heroCombatStats } from "./stats.js";

export function previewHeroAction(
  state,
  hero,
  targetEnemy,
  skillId = null,
  focused = false,
) {
  const c = state.combat;
  if (!c || !hero) return null;
  const sups = skillId ? getSkillSupports(hero, skillId) : [];
  if (skillId === "bulwark") {
    let heal = 5 + Math.floor(hero.stats.vit / 2) + (focused ? 4 : 0);
    if (sups.includes("extend")) heal += 3;
    if (sups.includes("overlord")) heal += 3;
    if (sups.includes("momentum")) heal += 3;
    if (sups.includes("haste")) heal = Math.max(1, Math.round(heal * 0.85));
    return { kind: "heal", heal };
  }
  if (skillId === "holy_mend") {
    const living = state.party.filter((h) => h.hp > 0);
    const patient =
      living.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || hero;
    let heal =
      5 +
      Math.floor(hero.stats.int / 2) +
      Math.round(patient.maxHp * 0.1) +
      (focused ? 4 : 0) +
      (heroHasPerk(hero, "lightbearer") ? 2 : 0) +
      (heroWeaponFamily(hero) === "staff" ? 2 : 0);
    if (sups.includes("overlord")) heal = Math.round(heal * 1.25);
    if (sups.includes("haste")) heal = Math.max(1, Math.round(heal * 0.85));
    if (sups.includes("echo")) heal += Math.max(1, Math.round(heal * 0.45));
    return { kind: "heal", heal };
  }
  if (skillId === "raise_dead") {
    const aliveAllies = (c.allies || []).filter((a) => a.hp > 0);
    if (aliveAllies.length >= 1) {
      const ally = aliveAllies[0];
      return {
        kind: "summon_buff",
        ally,
        heal: Math.max(2, Math.round(ally.maxHp * 0.3)),
        stacks: ally._buffStacks || 0,
      };
    }
    return { kind: "summon", count: 0, max: 1 };
  }
  if (skillId === "wpn_riposte") {
    return { kind: "riposte" };
  }
  if (skillId === "wpn_arcane_rune") {
    const cur = getTileAt(c, "hero", hero);
    return { kind: "rune", refresh: cur?.type === "rune" };
  }
  if (!targetEnemy || targetEnemy.hp <= 0) return null;

  const a = heroCombatStats(hero);
  const aTile = getTileMods(c, "hero", hero);
  const dTile = getTileMods(c, "enemy", targetEnemy);

  let dmgMult = 1;
  let accBonus = 0;
  let critBonus = 0;
  let skillPierce = 0;
  let ignoreCover = false;
  let ignoreDef = false;

  if (skillId === "shield_bash") {
    dmgMult = 1.0;
    accBonus = 0.15;
    skillPierce = 1;
  } else if (skillId === "harpoon") {
    dmgMult = targetEnemy.grid?.row === 0 ? 0.85 * 1.2 : 0.85;
    accBonus = 0.1;
    ignoreCover = true;
  } else if (skillId === "snipe") {
    dmgMult = 1.05;
    accBonus = 0.15;
    critBonus = 0.2;
    ignoreCover = true;
    ignoreDef = true;
  } else if (skillId === "chain_bolt") {
    dmgMult = 0.9;
    accBonus = 0.1;
    ignoreCover = true;
  } else if (skillId === "frost_bolt") {
    const alreadyCold = (targetEnemy.chilled || 0) > 0 || !!targetEnemy.frozen;
    dmgMult = alreadyCold ? 0.9 * 1.2 : 0.9;
    accBonus = 0.15;
  } else if (skillId === "smite") {
    const smiteBonus =
      ENEMIES[targetEnemy.id]?.undead === true ||
      (heroHasPerk(hero, "righteous_wrath") && !!targetEnemy.weakened);
    dmgMult = smiteBonus ? 1.4 : 1.0;
    accBonus = 0.1;
    skillPierce = 2;
  } else if (skillId === "backstab") {
    const coldCond =
      heroHasPerk(hero, "cold_blood") &&
      (!!targetEnemy.weakened ||
        (targetEnemy.chilled || 0) > 0 ||
        !!targetEnemy.frozen ||
        !!targetEnemy.stunned);
    dmgMult = targetEnemy.hp < targetEnemy.maxHp || coldCond ? 1.35 : 1.0;
    critBonus = 0.2;
    if (heroHasPerk(hero, "crimson_shadow") && hero.grid?.row === 1) {
      skillPierce += 2;
    }
    ignoreCover = true;
  } else if (skillId === "smoke_step") {
    dmgMult = 0.85;
    accBonus = 0.1;
  } else if (skillId === "soul_harvest") {
    accBonus = 0.1;
    ignoreCover = true;
  } else if (skillId === "flame_burst") {
    accBonus = 0.05;
    ignoreCover = true;
  } else if (skillId === "wpn_cleave_row") {
    dmgMult = 0.9;
    accBonus = 0.05;
  } else if (skillId === "wpn_sunder") {
    dmgMult = 0.95;
    accBonus = 0.1;
    skillPierce = 4;
  } else if (skillId === "wpn_double_stab") {
    dmgMult = 0.6;
    accBonus = 0.08;
  } else if (skillId === "wpn_hunters_mark") {
    dmgMult = 0.85;
    accBonus = 0.15;
    ignoreCover = true;
  } else if (skillId === "wpn_knockback_bolt") {
    dmgMult = 0.9;
    accBonus = 0.08;
    skillPierce = 1;
  } else if (skillId === "wpn_polarity_swap") {
    dmgMult = 0.75;
    accBonus = 0.15;
    ignoreCover = true;
  }

  if (skillId) {
    const skTags = SKILLS[skillId]?.tags || [];
    if (sups.includes("pierce")) {
      dmgMult *= 0.85;
      skillPierce += 3;
      ignoreCover = true;
    }
    if (sups.includes("split")) dmgMult *= 0.9;
    if (sups.includes("haste")) dmgMult *= 0.85;
    if (sups.includes("momentum")) skillPierce += 1;
    if (
      sups.includes("ignite_sup") &&
      !skTags.includes("fire") &&
      !(a.ignite > 0)
    ) {
      dmgMult *= 0.9;
    }
    if (sups.includes("blood_pact")) dmgMult *= 1.35;
    if (
      sups.includes("deep_chill") &&
      skTags.includes("cold") &&
      ((targetEnemy.chilled || 0) > 0 || targetEnemy.frozen)
    ) {
      dmgMult *= 1.2;
    }
    if (sups.includes("overlord") && skTags.includes("holy")) dmgMult *= 1.2;
  }

  const wFam = heroWeaponFamily(hero);
  if (wFam === "sword" && targetEnemy.grid?.row === 0) dmgMult *= 1.15;
  if (wFam === "dagger" && targetEnemy.hp < targetEnemy.maxHp) dmgMult *= 1.25;
  if (wFam === "bow" && targetEnemy.grid?.row === 1) {
    accBonus += 0.1;
    critBonus += 0.1;
  }
  if (wFam === "staff" && skillId && SKILLS[skillId]?.tags?.includes("magic")) {
    dmgMult *= 1.15;
  }
  if (!skillId && heroHasUnique(hero, "whisper_dagger")) dmgMult *= 0.75;
  if (skillId === "shield_bash" && heroHasUnique(hero, "titan_ram"))
    dmgMult *= 1.4;
  if (skillId === "harpoon" && heroHasUnique(hero, "hawk_mark_bow"))
    dmgMult *= 1.25;
  if (skillId === "shield_bash" && heroHasPerk(hero, "crushing_blow"))
    skillPierce += 2;
  if (skillId === "chain_bolt" && heroHasPerk(hero, "storm_resonance"))
    skillPierce += 1;
  if ((!skillId || skillId === "harpoon") && heroHasPerk(hero, "armor_tip")) {
    skillPierce += 2;
  }
  const hTileObj = getTileAt(c, "hero", hero);
  let perkDmgBonus = 0;
  if (
    hTileObj &&
    HAWK_TILES.has(hTileObj.type) &&
    heroHasPerk(hero, "hawk_eye")
  ) {
    critBonus += 0.15;
    perkDmgBonus += 1;
  }
  if (
    skillId &&
    hTileObj?.type === "rune" &&
    heroHasPerk(hero, "arcane_focus")
  ) {
    perkDmgBonus += 1;
  }
  if (isNight(state) && heroHasPerk(hero, "dark_gift")) perkDmgBonus += 1;
  if (isNight(state) && partyHasPerk(state.party, "flame_of_faith")) {
    accBonus += 0.05;
  }
  const aliveHeroesPv = state.party.filter((h) => h.hp > 0).length;
  const aliveEnemiesPv = c.enemies.filter((e) => e.hp > 0).length;
  const dpPv = dayPhase(state);
  if (heroHasTrait(hero, "brave") && aliveEnemiesPv > aliveHeroesPv) {
    perkDmgBonus += 1;
    accBonus += 0.05;
  }
  if (heroHasTrait(hero, "fatalist") && dpPv === "night") perkDmgBonus += 1;
  if (heroHasTrait(hero, "lark") && (dpPv === "day" || dpPv === "dawn")) {
    accBonus += 0.05;
    critBonus += 0.05;
  }
  if (
    heroHasTrait(hero, "pyro") &&
    getTileAt(c, "enemy", targetEnemy)?.type === "fire"
  ) {
    perkDmgBonus += 1;
  }
  if (
    heroHasTrait(hero, "pyro") &&
    (hTileObj?.type === "ice" || c.weather?.type === "snow")
  ) {
    accBonus -= 0.1;
  }
  if (heroHasTrait(hero, "greedy") && state.gold < 40) perkDmgBonus -= 1;
  if (heroHasTrait(hero, "duelist") && aliveEnemiesPv === 1) {
    critBonus += 0.15;
    perkDmgBonus += 1;
  }
  if (heroHasTrait(hero, "stoic") && (hero.focus || 0) < 2) perkDmgBonus -= 1;
  if (c.round === 1 && skillId && heroHasTrait(hero, "impetuous")) {
    critBonus += 0.15;
    perkDmgBonus += 2;
  }
  if (heroHasTrait(hero, "exorcist")) {
    if (ENEMIES[targetEnemy.id]?.undead === true) {
      perkDmgBonus += 2;
      accBonus += 0.05;
    } else {
      perkDmgBonus -= 1;
    }
  }
  if (
    heroHasTrait(hero, "cursed_blood") &&
    (!!targetEnemy.weakened ||
      (targetEnemy.chilled || 0) > 0 ||
      !!targetEnemy.frozen)
  ) {
    critBonus += 0.1;
  }
  if (heroHasTrait(hero, "tinker")) {
    if (skillId && SKILLS[skillId]?.owner === "weapon") {
      dmgMult *= 1.15;
      accBonus += 0.1;
    } else if (!skillId) {
      dmgMult *= 0.9;
    }
  }
  if (c.round === 1 && heroHasTrait(hero, "bookworm")) dmgMult *= 0.9;
  if (
    state.party.some(
      (u) => u.hp > 0 && u.grid?.row === 0 && heroHasTrait(u, "captain"),
    )
  ) {
    accBonus += 0.05;
    critBonus += 0.05;
  }
  if (heroHasTrait(hero, "lone_wolf")) {
    if (!hasColumnPartner(state, hero)) perkDmgBonus += 2;
    else accBonus -= 0.05;
  }
  if (heroHasTrait(hero, "scout_eye")) {
    const dt = getTileAt(c, "enemy", targetEnemy);
    if (dt?.type === "bush" || dt?.type === "snowdrift") accBonus += 0.1;
  }
  if (heroHasTrait(hero, "stubborn")) {
    if (hero.hp < hero.maxHp * 0.5) perkDmgBonus += 2;
    else if (hero.hp > hero.maxHp * 0.75) perkDmgBonus -= 1;
  }
  if (hero._smokeCrit) critBonus += 0.15;
  if (
    heroHasPerk(hero, "brittle_ice") &&
    (!skillId || skillId === "frost_bolt") &&
    ((targetEnemy.chilled || 0) > 0 || targetEnemy.frozen)
  ) {
    dmgMult *= (targetEnemy.chilled || 0) > 0 ? 1.2 : 1.15;
  }
  if (targetEnemy.stunned && partyHasPerk(state.party, "crushing_blow")) {
    dmgMult *= 1.2;
  }
  if (targetEnemy.marked) {
    accBonus += 0.15;
    critBonus += 0.25;
  }
  const useOath =
    (hero._oathCharge || 0) > 0 &&
    (skillId === "smite" ||
      (!skillId && !CLASSES[hero.classId]?.skills?.includes("smite")));
  const oathBonus = useOath ? hero._oathCharge : 0;

  if (hero._oilBuff && ENEMIES[targetEnemy.id]?.undead === true) {
    critBonus += 0.1;
  }

  const pierceBonus = skillPierce + (focused ? 2 : 0);
  if (focused) {
    accBonus += 0.25;
    critBonus += 0.15;
  }

  const targetChillEva =
    (targetEnemy.chilled || 0) > 0
      ? heroHasPerk(hero, "biting_wind")
        ? -0.2
        : -0.15
      : 0;
  const fogEva =
    targetEnemy.grid?.row === 1 &&
    !heroHasPerk(hero, "armor_tip") &&
    !heroHasTrait(hero, "hardened")
      ? c.weather?.backlineEvaBonus || 0
      : 0;
  const hitChance = calcHitChance(
    a.acc + aTile.acc + accBonus,
    targetEnemy.eva + dTile.eva + targetChillEva + fogEva,
  );
  const critChance = Math.min(1, Math.max(0, a.crit + aTile.crit + critBonus));
  const effDef = ignoreDef
    ? 0
    : Math.max(
        0,
        targetEnemy.def + dTile.def - ((a.pierce || 0) + pierceBonus),
      );
  const cover = ignoreCover
    ? { covered: false, reduction: 0 }
    : getCoverInfo(state, "enemy", targetEnemy);
  const effCoverRed =
    cover.covered && wFam === "axe"
      ? Math.max(0.1, cover.reduction - 0.15)
      : cover.reduction;

  const weakMult =
    hero.weakened && !heroHasTrait(hero, "stubborn") ? BAL.weakenedMult : 1.0;
  const frozenMult = targetEnemy.frozen
    ? BAL.frozenDmgMult + (heroHasUnique(hero, "eternal_winter") ? 0.25 : 0)
    : 1.0;
  const sunderMult = targetEnemy.sundered ? 1.2 : 1.0;
  const calcDmg = (baseVal) => {
    let dmg = Math.max(
      1,
      Math.round(
        (baseVal + a.bonus + oathBonus + aTile.dmgBonus + perkDmgBonus) *
          dmgMult *
          weakMult *
          frozenMult *
          sunderMult,
      ) - effDef,
    );
    const breaksBlock =
      skillId === "wpn_sunder" ||
      (skillId === "smite" && heroHasPerk(hero, "dawn_seal"));
    if (targetEnemy.defending && !breaksBlock) dmg = Math.ceil(dmg / 2);
    if (cover.covered) dmg = Math.max(1, Math.round(dmg * (1 - effCoverRed)));
    const cShield = lichCrystalShield(c, targetEnemy);
    if (cShield > 0) dmg = Math.max(1, Math.round(dmg * (1 - cShield)));
    return dmg;
  };

  const minDmg = calcDmg(a.dmg[0]);
  const maxDmg = calcDmg(a.dmg[1]);
  const hits = skillId === "wpn_double_stab" ? 2 : 1;
  const lethal =
    minDmg * hits >= targetEnemy.hp
      ? "sure"
      : maxDmg * hits >= targetEnemy.hp
        ? "maybe"
        : "no";

  return {
    kind: "attack",
    minDmg,
    maxDmg,
    hits,
    hitChance,
    critChance,
    covered: cover.covered,
    coverPct: cover.covered ? Math.round(cover.reduction * 100) : 0,
    effDef,
    crystalShieldPct: Math.round(lichCrystalShield(c, targetEnemy) * 100),
    lethal,
  };
}
export function performAttack(state, attacker, target, opts = {}) {
  const rng = state.rng;
  const c = state.combat;
  const aMeta = attacker.kind === "enemy" ? ENEMIES[attacker.ref.id] : null;
  const dMeta = target.kind === "enemy" ? ENEMIES[target.ref.id] : null;
  const a =
    attacker.kind === "hero"
      ? heroCombatStats(attacker.ref)
      : {
          dmg: attacker.ref.dmg,
          bonus: attacker.ref.bonus,
          acc: attacker.ref.acc,
          eva: attacker.ref.eva,
          def: attacker.ref.def,
          crit: BAL.enemyBaseCrit,
          pierce: aMeta?.pierce || 0,
          lifesteal: aMeta?.lifesteal || 0,
          stun: 0,
          cleave: 0,
        };
  const d =
    target.kind === "hero"
      ? heroCombatStats(target.ref)
      : {
          def: target.ref.def,
          eva: target.ref.eva,
          thorns: dMeta?.thorns || 0,
        };

  const wFam = attacker.kind === "hero" ? heroWeaponFamily(attacker.ref) : null;
  let famDmgMult = opts.dmgMult || 1;
  let famAcc = opts.accBonus || 0;
  let famCrit = opts.critBonus || 0;
  let oathBonus = 0;

  if (attacker.kind === "hero" && target.kind === "enemy") {
    if (wFam === "sword" && target.ref.grid?.row === 0) famDmgMult *= 1.15;
    if (wFam === "dagger" && target.ref.hp < target.ref.maxHp)
      famDmgMult *= 1.25;
    if (wFam === "bow" && target.ref.grid?.row === 1) {
      famAcc += 0.1;
      famCrit += 0.1;
    }
    if (opts.normalAttack && heroHasUnique(attacker.ref, "whisper_dagger")) {
      famDmgMult *= 0.75;
    }
    if (attacker.ref._oilBuff && dMeta?.undead === true) {
      famCrit += 0.1;
    }
    if (target.ref.marked) {
      famAcc += 0.15;
      famCrit += 0.25;
    }
    if (
      (attacker.ref._oathCharge || 0) > 0 &&
      (opts.useOath ||
        (opts.normalAttack &&
          !CLASSES[attacker.ref.classId]?.skills?.includes("smite")))
    ) {
      oathBonus = attacker.ref._oathCharge;
      attacker.ref._oathCharge = 0;
    }
  }

  let perkDmgBonus = 0;
  let perkPierce = 0;
  if (attacker.kind === "hero") {
    const h = attacker.ref;
    const hTileObj = getTileAt(c, "hero", h);
    if (
      hTileObj &&
      HAWK_TILES.has(hTileObj.type) &&
      heroHasPerk(h, "hawk_eye")
    ) {
      famCrit += 0.15;
      perkDmgBonus += 1;
    }
    if (
      opts.isSkill &&
      hTileObj?.type === "rune" &&
      heroHasPerk(h, "arcane_focus")
    ) {
      perkDmgBonus += 1;
    }
    if (opts.normalAttack && heroHasPerk(h, "armor_tip")) perkPierce += 2;
    if (isNight(state) && heroHasPerk(h, "dark_gift")) perkDmgBonus += 1;
    if (isNight(state) && partyHasPerk(state.party, "flame_of_faith")) {
      famAcc += 0.05;
    }
    const aliveHeroes = state.party.filter((u) => u.hp > 0).length;
    const aliveEnemies = c.enemies.filter((e) => e.hp > 0).length;
    const dp = dayPhase(state);
    if (heroHasTrait(h, "brave") && aliveEnemies > aliveHeroes) {
      perkDmgBonus += 1;
      famAcc += 0.05;
    }
    if (heroHasTrait(h, "fatalist") && dp === "night") perkDmgBonus += 1;
    if (heroHasTrait(h, "lark") && (dp === "day" || dp === "dawn")) {
      famAcc += 0.05;
      famCrit += 0.05;
    }
    if (
      target.kind === "enemy" &&
      heroHasTrait(h, "pyro") &&
      getTileAt(c, "enemy", target.ref)?.type === "fire"
    ) {
      perkDmgBonus += 1;
    }
    if (
      heroHasTrait(h, "pyro") &&
      (hTileObj?.type === "ice" || c.weather?.type === "snow")
    ) {
      famAcc -= 0.1;
    }
    if (heroHasTrait(h, "greedy") && state.gold < 40) perkDmgBonus -= 1;
    if (heroHasTrait(h, "duelist") && aliveEnemies === 1) {
      famCrit += 0.15;
      perkDmgBonus += 1;
    }
    if (heroHasTrait(h, "stoic") && (h.focus || 0) < 2) perkDmgBonus -= 1;
    if (
      c.round === 1 &&
      (opts.isSkill || opts.isWeaponSkill) &&
      heroHasTrait(h, "impetuous")
    ) {
      famCrit += 0.15;
      perkDmgBonus += 2;
    }
    if (target.kind === "enemy" && heroHasTrait(h, "exorcist")) {
      if (dMeta?.undead === true) {
        perkDmgBonus += 2;
        famAcc += 0.05;
      } else {
        perkDmgBonus -= 1;
      }
    }
    if (
      target.kind === "enemy" &&
      heroHasTrait(h, "cursed_blood") &&
      (!!target.ref.weakened ||
        (target.ref.chilled || 0) > 0 ||
        !!target.ref.frozen)
    ) {
      famCrit += 0.1;
    }
    if (heroHasTrait(h, "tinker")) {
      if (opts.isWeaponSkill) {
        famDmgMult *= 1.15;
        famAcc += 0.1;
      } else if (opts.normalAttack) {
        famDmgMult *= 0.9;
      }
    }
    if (c.round === 1 && heroHasTrait(h, "bookworm")) famDmgMult *= 0.9;
    if (
      state.party.some(
        (u) => u.hp > 0 && u.grid?.row === 0 && heroHasTrait(u, "captain"),
      )
    ) {
      famAcc += 0.05;
      famCrit += 0.05;
    }
    if (heroHasTrait(h, "lone_wolf")) {
      if (!hasColumnPartner(state, h)) perkDmgBonus += 2;
      else famAcc -= 0.05;
    }
    if (target.kind === "enemy" && heroHasTrait(h, "scout_eye")) {
      const dt = getTileAt(c, "enemy", target.ref);
      if (dt?.type === "bush" || dt?.type === "snowdrift") famAcc += 0.1;
    }
    if (heroHasTrait(h, "stubborn")) {
      if (h.hp < h.maxHp * 0.5) perkDmgBonus += 2;
      else if (h.hp > h.maxHp * 0.75) perkDmgBonus -= 1;
    }
    if (h._smokeCrit) {
      famCrit += 0.15;
      h._smokeCrit = false;
    }
    if (
      target.kind === "enemy" &&
      heroHasPerk(h, "brittle_ice") &&
      (opts.normalAttack || opts.isFrostBolt) &&
      ((target.ref.chilled || 0) > 0 || target.ref.frozen)
    ) {
      famDmgMult *= (target.ref.chilled || 0) > 0 ? 1.2 : 1.15;
    }
  } else if (
    attacker.kind === "ally" &&
    isNight(state) &&
    partyHasPerk(state.party, "dark_gift")
  ) {
    perkDmgBonus += 1;
  }
  if (
    target.kind === "enemy" &&
    target.ref.stunned &&
    partyHasPerk(state.party, "crushing_blow")
  ) {
    famDmgMult *= 1.2;
  }

  const aTile = getTileMods(c, attacker.kind, attacker.ref);
  const dTile = getTileMods(c, target.kind, target.ref);
  const loneWolfSolo =
    target.kind === "hero" && heroHasTrait(target.ref, "lone_wolf")
      ? !hasColumnPartner(state, target.ref)
      : null;
  const targetPerkEva =
    target.kind === "hero"
      ? (heroHasPerk(target.ref, "crimson_shadow") && target.ref.grid?.row === 1
          ? 0.1
          : 0) +
        (heroHasTrait(target.ref, "lark") && isNight(state) ? -0.05 : 0) +
        (loneWolfSolo === true ? 0.08 : 0)
      : 0;
  const targetChillEva =
    (target.ref.chilled || 0) > 0
      ? attacker.kind === "hero" && heroHasPerk(attacker.ref, "biting_wind")
        ? -0.2
        : -0.15
      : 0;
  const fogEva =
    target.ref.grid?.row === 1 &&
    !(
      attacker.kind === "hero" &&
      (heroHasPerk(attacker.ref, "armor_tip") ||
        heroHasTrait(attacker.ref, "hardened"))
    )
      ? c.weather?.backlineEvaBonus || 0
      : 0;
  const hitChance = calcHitChance(
    a.acc + aTile.acc + famAcc,
    d.eva + dTile.eva + targetPerkEva + targetChillEva + fogEva,
  );
  const hit = rng.next() < hitChance;
  const cover = opts.ignoreCover
    ? { covered: false, reduction: 0, guardian: null }
    : getCoverInfo(state, target.kind, target.ref);
  const result = {
    hit,
    crit: false,
    dmg: 0,
    killed: false,
    healed: 0,
    stunned: false,
    focusGained: 0,
    splash: [],
    thornsDmg: 0,
    covered: cover.covered,
  };

  let targetKilledByTile = false;
  if (hit) {
    const cleaveOrigin = target.ref.grid ? { ...target.ref.grid } : null;
    let dmg = Math.round(
      (rng.int(a.dmg[0], a.dmg[1]) +
        a.bonus +
        oathBonus +
        aTile.dmgBonus +
        perkDmgBonus) *
        famDmgMult,
    );
    if (
      attacker.ref.weakened &&
      !(attacker.kind === "hero" && heroHasTrait(attacker.ref, "stubborn"))
    ) {
      dmg = Math.max(1, Math.round(dmg * BAL.weakenedMult));
    }
    result.crit = rng.chance(a.crit + aTile.crit + famCrit);
    if (result.crit) dmg = Math.round(dmg * BAL.critMult);
    if (target.ref.frozen) {
      const fMult =
        BAL.frozenDmgMult +
        (attacker.kind === "hero" &&
        heroHasUnique(attacker.ref, "eternal_winter")
          ? 0.25
          : 0);
      dmg = Math.round(dmg * fMult);
    }
    if (target.ref.sundered) {
      dmg = Math.round(dmg * 1.2);
    }
    const cautiousDef =
      target.kind === "hero" &&
      c.round === 1 &&
      heroHasTrait(target.ref, "cautious")
        ? 1
        : 0;
    const loneWolfDefPen = loneWolfSolo === false ? -1 : 0;
    const effDef = opts.ignoreDef
      ? 0
      : Math.max(
          0,
          d.def +
            dTile.def +
            cautiousDef +
            loneWolfDefPen -
            ((a.pierce || 0) + (opts.pierceBonus || 0) + perkPierce),
        );
    dmg = Math.max(1, dmg - effDef);
    if (target.ref.defending && !opts.ignoreDefending) dmg = Math.ceil(dmg / 2);
    const effCoverRed = cover.covered
      ? Math.max(
          wFam === "axe" ? 0.1 : 0,
          cover.reduction -
            (wFam === "axe" ? 0.15 : 0) -
            (opts.coverPierce || 0),
        )
      : 0;
    if (effCoverRed > 0) dmg = Math.max(1, Math.round(dmg * (1 - effCoverRed)));
    const cShield =
      target.kind === "enemy" ? lichCrystalShield(c, target.ref) : 0;
    if (cShield > 0) dmg = Math.max(1, Math.round(dmg * (1 - cShield)));
    result.dmg = dmg;
    target.ref.hp = Math.max(0, target.ref.hp - dmg);
    result.killed = target.ref.hp <= 0;

    // Вампиризм
    if (a.lifesteal > 0 && attacker.ref.hp < attacker.ref.maxHp) {
      const heal = Math.min(
        attacker.ref.maxHp - attacker.ref.hp,
        Math.max(1, Math.round(dmg * a.lifesteal)),
      );
      if (heal > 0) {
        attacker.ref.hp += heal;
        result.healed = heal;
      }
    }

    // Оглушение (архетип «Булава» даёт +15% только обычной атаке)
    const maceStun =
      attacker.kind === "hero" && opts.normalAttack && wFam === "mace"
        ? 0.15
        : 0;
    const stunChance = (a.stun || 0) + maceStun;
    if (
      !result.killed &&
      target.kind === "enemy" &&
      stunChance > 0 &&
      rng.chance(stunChance)
    ) {
      target.ref.stunned = true;
      target.ref.intent = { type: "stunned" };
      result.stunned = true;
    }

    // Пиромантический аффикс: поджог клетки цели
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      a.ignite > 0 &&
      rng.chance(Math.min(1, a.ignite))
    ) {
      igniteTileAt(state, "enemy", target.ref.grid, "Пламя оружия");
      if (meltUnit(state, target.ref, "Пламя оружия")) result.melted = true;
    }

    // Морозный аффикс / камень: озноб при попадании; при крите или chill >= 100% замораживает озябшего
    if (
      !result.killed &&
      target.kind === "enemy" &&
      a.chill > 0 &&
      !result.melted &&
      getTileAt(c, "enemy", target.ref)?.type !== "fire" &&
      rng.chance(Math.min(1, a.chill))
    ) {
      const cr = applyChill(
        state,
        "enemy",
        target.ref,
        result.crit || a.chill >= 1,
      );
      if (cr.frozen) result.frozen = true;
      else if (cr.chilled) result.chilled = true;
    }

    // Таранный аффикс: отбрасывание при крите
    if (
      result.crit &&
      !result.killed &&
      !opts.noKnockback &&
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      target.ref.grid?.row === 0 &&
      a.knockback > 0 &&
      rng.chance(Math.min(1, a.knockback))
    ) {
      const col = target.ref.grid.col;
      const back = c.enemies.find(
        (e) => e.hp > 0 && e.grid?.row === 1 && e.grid?.col === col,
      );
      if (!back) {
        moveUnitToCell(c.enemies, target.ref, 1, col);
        c.log.push({
          text: `💥 Крит отбрасывает ${target.ref.name} в тыл!`,
          cls: "cl-hit",
        });
        const wasAlive = target.ref.hp > 0;
        onUnitEnterTile(state, "enemy", target.ref, enemyTier(state));
        if (wasAlive && target.ref.hp <= 0) {
          result.killed = true;
          targetKilledByTile = true;
        }
      } else {
        const colDmg = 3 + enemyTier(state);
        target.ref.hp = Math.max(0, target.ref.hp - colDmg);
        back.hp = Math.max(0, back.hp - colDmg);
        result.dmg += colDmg;
        result.splash.push({
          uid: back.uid,
          dmg: colDmg,
          killed: back.hp <= 0,
          name: back.name,
        });
        if (target.ref.hp <= 0) result.killed = true;
        c.log.push({
          text: `💥 Крит сталкивает ${target.ref.name} с ${back.name} (−${colDmg} ОЗ обоим)!`,
          cls: "cl-hit",
        });
      }
    }

    // Первое убийство Плута с перком «Охотник за головами» даёт +1 ⚡
    if (
      result.killed &&
      attacker.kind === "hero" &&
      heroHasPerk(attacker.ref, "bounty_hunter") &&
      !attacker.ref._bountyUsed
    ) {
      attacker.ref._bountyUsed = true;
      if ((attacker.ref.focus ?? 0) < (attacker.ref.maxFocus ?? 3)) {
        attacker.ref.focus = (attacker.ref.focus ?? 0) + 1;
        result.focusGained = (result.focusGained || 0) + 1;
        c.log.push({
          text: `🪙 Охотник за головами: ${attacker.ref.name} получает +1 ⚡ за первое убийство!`,
          cls: "cl-heal",
        });
      }
    }

    // Азартный: 25% шанс вернуть +1 ⚡ при крите
    if (
      result.crit &&
      attacker.kind === "hero" &&
      heroHasTrait(attacker.ref, "gambler") &&
      (attacker.ref.focus ?? 0) < (attacker.ref.maxFocus ?? 3) &&
      rng.chance(0.25)
    ) {
      attacker.ref.focus = (attacker.ref.focus ?? 0) + 1;
      result.focusGained = (result.focusGained || 0) + 1;
      c.log.push({
        text: `🎲 Азартный: ${attacker.ref.name} ловит удачу и получает +1 ⚡!`,
        cls: "cl-heal",
      });
    }

    // Фокусный аффикс: шанс вернуть +1 Фокуса при крите или убийстве
    if (
      attacker.kind === "hero" &&
      a.focusGain > 0 &&
      (result.crit || result.killed) &&
      (attacker.ref.focus ?? 0) < (attacker.ref.maxFocus ?? 3) &&
      rng.chance(Math.min(1, a.focusGain))
    ) {
      attacker.ref.focus = (attacker.ref.focus ?? 0) + 1;
      result.focusGained = 1;
      c.log.push({
        text: `⚡ ${attacker.ref.name} восстанавливает +1 Фокуса!`,
        cls: "cl-heal",
      });
    }

    // Рассечение (урон соседям по сетке 2×4 только от обычной атаки оружием)
    if (
      attacker.kind === "hero" &&
      a.cleave > 0 &&
      !opts.noCleave &&
      cleaveOrigin
    ) {
      for (const other of c.enemies) {
        if (other === target.ref || other.hp <= 0 || !other.grid) continue;
        if (
          Math.abs(other.grid.row - cleaveOrigin.row) +
            Math.abs(other.grid.col - cleaveOrigin.col) !==
          1
        ) {
          continue;
        }
        let spDmg = Math.max(1, Math.round(dmg * a.cleave) - other.def);
        if (other.defending) spDmg = Math.ceil(spDmg / 2);
        const spCover = getCoverInfo(state, "enemy", other);
        if (spCover.covered) {
          spDmg = Math.max(1, Math.round(spDmg * (1 - spCover.reduction)));
        }
        const spShield = lichCrystalShield(c, other);
        if (spShield > 0)
          spDmg = Math.max(1, Math.round(spDmg * (1 - spShield)));
        other.hp = Math.max(0, other.hp - spDmg);
        const spKilled = other.hp <= 0;
        result.splash.push({
          uid: other.uid,
          dmg: spDmg,
          killed: spKilled,
          name: other.name,
        });
      }
    }

    // Архетип «Жезл»: крит поджигает или остужает (если жезл холодный)
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      wFam === "wand" &&
      result.crit &&
      !result.killed
    ) {
      if ((a.chill || 0) > 0) {
        const cr = applyChill(state, "enemy", target.ref, true);
        if (cr.frozen) result.frozen = true;
        else if (cr.chilled) result.chilled = true;
      } else if (target.ref.grid) {
        igniteTileAt(state, "enemy", target.ref.grid, "Искра жезла");
        if (meltUnit(state, target.ref, "Искра жезла")) result.melted = true;
      }
    }

    // Архетип «Арбалет»: 35% урона пробивает во врага в тылу за целью
    if (
      attacker.kind === "hero" &&
      target.kind === "enemy" &&
      wFam === "crossbow" &&
      cleaveOrigin?.row === 0
    ) {
      const behind = c.enemies.find(
        (e) =>
          e !== target.ref &&
          e.hp > 0 &&
          e.grid?.row === 1 &&
          e.grid?.col === cleaveOrigin.col,
      );
      if (behind) {
        let boltDmg = Math.max(1, Math.round(dmg * 0.35) - behind.def);
        if (behind.defending) boltDmg = Math.ceil(boltDmg / 2);
        const bShield = lichCrystalShield(c, behind);
        if (bShield > 0)
          boltDmg = Math.max(1, Math.round(boltDmg * (1 - bShield)));
        behind.hp = Math.max(0, behind.hp - boltDmg);
        result.splash.push({
          uid: behind.uid,
          dmg: boltDmg,
          killed: behind.hp <= 0,
          name: behind.name,
        });
        c.log.push({
          text: `🏹 Болт арбалета пробивает насквозь в ${behind.name}: −${boltDmg} ОЗ!`,
          cls: "cl-hit",
        });
      }
    }

    // Уник «Сердце вечной зимы»: убитый замороженный обращает клетку в Лёд
    if (
      result.killed &&
      target.kind === "enemy" &&
      target.ref.frozen &&
      attacker.kind === "hero" &&
      heroHasUnique(attacker.ref, "eternal_winter") &&
      cleaveOrigin &&
      c.tiles?.enemy
    ) {
      c.tiles.enemy[tileKey(cleaveOrigin.row, cleaveOrigin.col)] = {
        type: "ice",
        ttl: 4,
      };
      c.log.push({
        text: `❄️ Сердце вечной зимы сковывает клетку в 🧊 Лёд!`,
        cls: "cl-hit",
      });
    }

    // Уник «Обет последнего защитника»: копит заряд при получении удара
    if (attacker.kind === "enemy") {
      const charger =
        target.kind === "hero" && heroHasUnique(target.ref, "oath_defender")
          ? target.ref
          : cover.covered &&
              cover.guardian &&
              heroHasUnique(cover.guardian, "oath_defender")
            ? cover.guardian
            : null;
      if (charger) {
        charger._oathCharge = Math.min(12, (charger._oathCharge || 0) + 3);
        c.log.push({
          text: `☀️ ${charger.name} копит заряд Обета (теперь +${charger._oathCharge})!`,
          cls: "cl-heal",
        });
      }
      if (
        cover.covered &&
        cover.guardian &&
        !cover.guardian.summon &&
        cover.guardian.hp > 0 &&
        heroHasPerk(cover.guardian, "unbreakable_bulwark") &&
        cover.guardian.hp < cover.guardian.maxHp
      ) {
        const gh = Math.min(cover.guardian.maxHp - cover.guardian.hp, 2);
        cover.guardian.hp += gh;
        c.pendingTileFx = c.pendingTileFx || [];
        c.pendingTileFx.push({
          uid: cover.guardian.id,
          dmg: gh,
          kind: "heal",
        });
        c.log.push({
          text: `🏰 Несокрушимый оплот: ${cover.guardian.name} восстанавливает +${gh} ОЗ при прикрытии!`,
          cls: "cl-heal",
        });
      }
      const bGuard =
        target.kind === "hero" && target.ref.bulwarkAll
          ? target.ref
          : cover.covered && cover.guardian?.bulwarkAll
            ? cover.guardian
            : null;
      if (bGuard && bGuard._bulwarkFocusReady && bGuard.hp > 0) {
        bGuard._bulwarkFocusReady = false;
        if ((bGuard.focus ?? 0) < (bGuard.maxFocus ?? 3)) {
          bGuard.focus = (bGuard.focus ?? 0) + 1;
          c.pendingTileFx = c.pendingTileFx || [];
          c.pendingTileFx.push({ uid: bGuard.id, dmg: 1, kind: "focus" });
          c.log.push({
            text: `🧱 Оплот заряжает ${bGuard.name}: +1 ⚡ Фокуса!`,
            cls: "cl-heal",
          });
        }
      }
    }

    // Уник «Посох костяного владыки»: взрыв призванного стража при гибели
    if (target.kind === "ally" && result.killed) {
      triggerSummonDeath(state, target.ref, result.splash);
    }
  }

  const aName = attacker.ref.name,
    tName = target.ref.name;
  const coverTag = cover.covered
    ? ` (🧱 −${Math.round(cover.reduction * 100)}%)`
    : "";
  const focusTag = opts.focused ? "⚡ " : "";
  const line = !hit
    ? `${focusTag}${aName} промахивается по ${tName}.`
    : `${focusTag}${aName} ${result.crit ? "💥 критически бьёт" : "бьёт"} ${tName}: −${result.dmg} ОЗ.${coverTag}${result.stunned ? " 💫 Оглушение!" : ""}`;
  c.log.push({ text: line, cls: hit ? "cl-hit" : "cl-miss" });

  for (const sp of result.splash) {
    c.log.push({
      text: `🌪️ Задевает ${sp.name}: −${sp.dmg} ОЗ.`,
      cls: "cl-hit",
    });
    if (sp.killed) {
      const death = `☠️ ${sp.name} повержен!`;
      c.log.push({ text: death, cls: "cl-death" });
      addLog(state, death, "good");
    }
  }

  if (result.killed && !targetKilledByTile) {
    const isHero = target.kind === "hero";
    const death = !isHero
      ? `☠️ ${tName} повержен!`
      : `💔 ${tName} без сознания!`;
    c.log.push({ text: death, cls: "cl-death" });
    if (target.kind !== "ally") {
      addLog(state, death, !isHero ? "good" : "bad");
    }
  }

  // Шипы на броне героя или каменном панцире врага
  if (hit && d.thorns > 0 && attacker.ref.hp > 0) {
    attacker.ref.hp = Math.max(0, attacker.ref.hp - d.thorns);
    result.thornsDmg = d.thorns;
    c.log.push({
      text: `🌵 Шипы ранят ${aName}: −${d.thorns} ОЗ.`,
      cls: "cl-hit",
    });
    if (attacker.ref.hp <= 0) {
      const isHeroAttacker = attacker.kind === "hero";
      const death = isHeroAttacker
        ? `💔 ${aName} теряет сознание от шипов!`
        : `☠️ ${aName} погибает о шипы!`;
      c.log.push({ text: death, cls: "cl-death" });
      if (attacker.kind !== "ally") {
        addLog(state, death, isHeroAttacker ? "bad" : "good");
      }
    }
  }

  // Морозная корка врага (аналог шипов, но вешает Озноб)
  if (hit && dMeta?.frost_armor && attacker.ref.hp > 0) {
    const cr = applyChill(state, attacker.kind, attacker.ref, false);
    if (cr.chilled) result.attackerChilled = true;
  }

  // Стойка Рипоста (Клинок): контратака на первый попавший удар врага
  if (
    hit &&
    !opts._isRiposte &&
    attacker.kind === "enemy" &&
    target.kind === "hero" &&
    target.ref.riposte &&
    target.ref.hp > 0 &&
    attacker.ref.hp > 0
  ) {
    target.ref.riposte = false;
    c.log.push({
      text: `⚔️ ${target.ref.name} контратакует (Рипост)!`,
      cls: "cl-heal",
    });
    const repRes = performAttack(
      state,
      { kind: "hero", ref: target.ref },
      { kind: "enemy", ref: attacker.ref },
      {
        _isRiposte: true,
        dmgMult: 1.25,
        accBonus: 0.25,
        noCleave: true,
        noKnockback: true,
      },
    );
    if (
      repRes.hit &&
      target.ref.hp > 0 &&
      (target.ref.focus ?? 0) < (target.ref.maxFocus ?? 3)
    ) {
      target.ref.focus = (target.ref.focus ?? 0) + 1;
      repRes.focusGained = (repRes.focusGained || 0) + 1;
      c.log.push({
        text: `⚡ Рипост возвращает +1 Фокуса ${target.ref.name}!`,
        cls: "cl-heal",
      });
    }
    result.riposte = {
      a: target.ref.id,
      t: attacker.ref.uid,
      res: repRes,
    };
  }

  if (attacker.kind === "hero" || attacker.kind === "ally") {
    consumeWeakened(attacker.ref);
  }

  if (c.log.length > 30) c.log.shift();
  return result;
}
const BAD_MOVE_TILES = new Set(["fire", "shards", "mire", "ice"]);

export function pickSmokeStepCol(state, hero, allHeroSide) {
  const c = state.combat;
  const freeCols = [0, 1, 2, 3].filter(
    (col) =>
      !allHeroSide.some(
        (h) => h.hp > 0 && h.grid && h.grid.row === 1 && h.grid.col === col,
      ),
  );
  // Не прыгаем на плохие клетки (огонь, камни, трясина, лёд)
  const safeCols = freeCols.filter((col) => {
    const t = getTileAt(c, "hero", { grid: { row: 1, col } });
    return !t || !BAD_MOVE_TILES.has(t.type);
  });
  if (!safeCols.length) return undefined;

  let bestCol = safeCols[0];
  let bestScore = -Infinity;
  for (const col of safeCols) {
    let sc = 0;
    // Приоритет: встать за спину живому союзнику в авангарде (сильное прикрытие ценим выше)
    const frontAlly = allHeroSide.find(
      (h) => h !== hero && h.hp > 0 && h.grid?.row === 0 && h.grid?.col === col,
    );
    if (frontAlly) {
      const fDef = frontAlly.summon
        ? frontAlly.def
        : heroCombatStats(frontAlly).def;
      const strong =
        frontAlly.defending ||
        fDef >= 2 ||
        (!frontAlly.summon && CLASSES[frontAlly.classId]?.strongCover === true);
      sc += strong ? 110 : 100;
    }
    // Полезные клетки получают небольшой бонус
    const t = getTileAt(c, "hero", { grid: { row: 1, col } });
    if (t) {
      if (t.type === "rune") sc += 18;
      else if (t.type === "bush" || t.type === "snowdrift") sc += 15;
      else if (t.type === "highground") sc += 12;
      else if (t.type === "bonfire") {
        sc += (hero.chilled || 0) > 0 || hero.frozen ? 20 : 6;
      }
    }
    // При прочих равных — ближе к текущей колонке
    if (col === hero.grid.col) sc += 3;
    sc -= Math.abs(col - hero.grid.col) * 0.5;
    if (sc > bestScore) {
      bestScore = sc;
      bestCol = col;
    }
  }
  return bestCol;
}
export function performMove(state, unitWrapper, row, col) {
  const c = state.combat;
  const side = unitWrapper.kind;
  const unit = unitWrapper.ref;
  const allUnits =
    side === "hero" || side === "ally"
      ? [...state.party, ...(c.allies || [])]
      : c.enemies;
  const occupant = allUnits.find(
    (u) =>
      u !== unit &&
      u.hp > 0 &&
      u.grid &&
      u.grid.row === row &&
      u.grid.col === col,
  );
  clearDeadAt(allUnits, row, col, unit);
  const old = unit.grid ? { ...unit.grid } : { row, col };
  unit.grid = { row, col };
  if (occupant) occupant.grid = old;

  const tile = getTileAt(c, side, unit);
  if (occupant) {
    const occTile = getTileAt(c, side, occupant);
    c.log.push({
      text: `🔄 ${unit.name} меняется местами с ${occupant.name}${tile ? ` (${tile.meta.emoji} ${tile.meta.name})` : ""}${occTile ? ` · ${occupant.name}: ${occTile.meta.emoji} ${occTile.meta.name}` : ""}.`,
      cls: "cl-heal",
    });
  } else {
    c.log.push({
      text: `👣 ${unit.name} переходит в ${row === 0 ? "авангард" : "тыл"}${tile ? ` (${tile.meta.emoji} ${tile.meta.name})` : ""}.`,
      cls: "cl-heal",
    });
  }

  const tier = enemyTier(state);
  const resist =
    side === "hero" && !unit.summon
      ? heroCombatStats(unit).hazardResist || 0
      : 0;
  onUnitEnterTile(state, side, unit, tier, resist);
  if (occupant && occupant.hp > 0) {
    const occResist =
      !occupant.summon && (side === "hero" || side === "ally")
        ? heroCombatStats(occupant).hazardResist || 0
        : 0;
    onUnitEnterTile(
      state,
      occupant.summon ? "ally" : side,
      occupant,
      tier,
      occResist,
    );
  }
  return {
    swappedId: occupant ? occupant.uid || occupant.id : null,
  };
}
