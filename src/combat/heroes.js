// ============================================================
// combat/heroes.js — хелперы героя в бою: слоты камней поддержки,
// уники экипировки, семейство оружия, хелперы поддержки навыков.
// ============================================================

import { getItem } from "../loot.js";
import { SKILLS, SUPPORT_GEMS, CLASSES } from "../data.js";
import { enemyTier } from "./enemies.js";

export function supportSlotsForHero(hero) {
  return (hero?.level || 1) >= 10 ? 2 : 1;
}

export function heroHasUnique(hero, uniqueId) {
  if (!hero || hero.summon) return false;
  return [hero.weapon, hero.armor, hero.trinket].some(
    (ref) => getItem(ref)?.uniqueId === uniqueId,
  );
}

export function heroHasPerk(hero, perkId) {
  if (!hero || hero.summon || !Array.isArray(hero.perks)) return false;
  return hero.perks.includes(perkId);
}

export function partyHasPerk(party, perkId) {
  return (party || []).some((h) => h.hp > 0 && heroHasPerk(h, perkId));
}

export function heroHasTrait(hero, traitId) {
  if (!hero || hero.summon || !Array.isArray(hero.traits)) return false;
  return hero.traits.includes(traitId);
}

export function partyHasTrait(party, traitId) {
  return (party || []).some((h) => h.hp > 0 && heroHasTrait(h, traitId));
}

export function heroWeaponFamily(hero) {
  if (!hero || hero.summon) return null;
  return getItem(hero.weapon)?.family || null;
}

export function triggerSummonDeath(state, ally, splashOut) {
  const c = state.combat;
  if (!c || !ally?.summon) return;
  const hasStaff = state.party.some(
    (h) => h.hp > 0 && heroHasUnique(h, "bone_lord_staff"),
  );
  const hasBurst = partyHasPerk(state.party, "death_burst");
  if (!hasStaff && !hasBurst) return;

  const aliveSorted = c.enemies
    .filter((e) => e.hp > 0)
    .sort(
      (a, b) =>
        Math.abs((a.grid?.col ?? 0) - (ally.grid?.col ?? 0)) -
          Math.abs((b.grid?.col ?? 0) - (ally.grid?.col ?? 0)) ||
        (a.grid?.row ?? 0) - (b.grid?.row ?? 0),
    );
  if (!aliveSorted.length) return;

  const tier = enemyTier(state);
  const hits = new Map();
  if (hasStaff) {
    for (const e of aliveSorted.slice(0, 2)) {
      hits.set(e, (hits.get(e) || 0) + (5 + tier));
    }
  }
  if (hasBurst) {
    const closest = aliveSorted[0];
    hits.set(closest, (hits.get(closest) || 0) + (4 + tier));
  }

  c.log.push({
    text: `💀 Взрыв ${ally.name} накрывает врагов костяной шрапнелью!`,
    cls: "cl-hit",
  });
  for (const [e, raw] of hits.entries()) {
    const d = Math.max(1, raw - Math.floor(e.def / 2));
    e.hp = Math.max(0, e.hp - d);
    splashOut.push({ uid: e.uid, dmg: d, killed: e.hp <= 0, name: e.name });
  }
}

export function getSkillSupports(hero, skillId) {
  const list = hero?.supports?.[skillId];
  return Array.isArray(list) ? list.filter((id) => SUPPORT_GEMS[id]) : [];
}

export function canSocketSupport(hero, skillId, supportId) {
  const sk = SKILLS[skillId];
  const sup = SUPPORT_GEMS[supportId];
  if (!hero || !sk || !sup) return false;
  if (sk.owner === "weapon") return false;
  if (!CLASSES[hero.classId]?.skills?.includes(skillId)) return false;
  const tags = sk.tags || [];
  if (sup.requireAll && !sup.requireAll.every((t) => tags.includes(t)))
    return false;
  if (sup.requireAny && !sup.requireAny.some((t) => tags.includes(t)))
    return false;
  if (sup.forbidAny && sup.forbidAny.some((t) => tags.includes(t)))
    return false;
  const cur = getSkillSupports(hero, skillId);
  if (cur.includes(supportId)) return false;
  return cur.length < supportSlotsForHero(hero);
}
