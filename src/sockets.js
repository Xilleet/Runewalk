// ============================================================
// sockets.js — логика гнёзд и камней инкрустации (простых и
// «странных» в духе Path of Exile: меняют механику предмета).
// Контент камней (карточки, гнёзда по редкости, шансы
// «странных») — в content/gems.js; здесь только поведение.
// ============================================================

import {
  GEMS,
  SOCKETS_BY_RARITY,
  WEIRD_GEM_CHANCE,
  SUPPORT_GEMS,
  SKILLS,
  CLASSES,
} from "./data.js";
export { GEMS, SOCKETS_BY_RARITY };

export function socketsForItem(item) {
  if (!item) return 0;
  if (typeof item.sockets === "number") return item.sockets;
  return SOCKETS_BY_RARITY[item.rarity || "common"] || 0;
}

export function gemBonusForSlot(gemId, slot) {
  const g = GEMS[gemId];
  if (!g) return {};
  if (g.all) return g.all;
  return slot === "weapon" ? g.weapon || {} : g.other || {};
}

export function applyGemsToItem(item) {
  if (!item || !item.gems?.length) return item;
  const out = {
    ...item,
    stats: item.stats ? { ...item.stats } : undefined,
  };
  for (const gemId of item.gems) {
    const bonus = gemBonusForSlot(gemId, item.slot);
    for (const [k, v] of Object.entries(bonus)) {
      if (k === "stats") {
        out.stats = out.stats || {};
        for (const [sk, sv] of Object.entries(v)) {
          out.stats[sk] = (out.stats[sk] || 0) + sv;
        }
      } else if (typeof v === "number") {
        out[k] = (out[k] || 0) + v;
      }
    }
  }
  return out;
}

function pickWeightedGem(rng, pool, zone) {
  const weighted = [];
  for (const g of pool) {
    const w = g.minZone === zone && zone >= 2 ? 3 : g.minZone >= 2 ? 2 : 1;
    for (let i = 0; i < w; i++) weighted.push(g);
  }
  return rng.pick(weighted).id;
}

export function rollGem(rng, zone = 1, boostWeird = false) {
  const all = Object.values(GEMS).filter((g) => g.minZone <= zone);
  const simple = all.filter((g) => g.kind === "simple");
  const weird = all.filter((g) => g.kind === "weird");
  const wc = WEIRD_GEM_CHANCE[zone] || WEIRD_GEM_CHANCE[1];
  const weirdChance = boostWeird ? wc.boosted : wc.base;
  if (weird.length && weirdChance > 0 && rng.chance(weirdChance)) {
    return pickWeightedGem(rng, weird, zone);
  }
  return pickWeightedGem(rng, simple, zone);
}

export function rollWeirdGem(rng, zone = 1) {
  const weird = Object.values(GEMS).filter(
    (g) => g.kind === "weird" && g.minZone <= zone,
  );
  if (weird.length) return rng.pick(weird).id;
  const allWeird = Object.values(GEMS).filter((g) => g.kind === "weird");
  return allWeird.length ? rng.pick(allWeird).id : rollGem(rng, zone, false);
}

export function isSupportCompatible(skillId, supportId) {
  const sk = SKILLS[skillId];
  const sup = SUPPORT_GEMS[supportId];
  if (!sk || !sup) return false;
  const tags = sk.tags || [];
  if (sup.requireAll && !sup.requireAll.every((t) => tags.includes(t)))
    return false;
  if (sup.requireAny && !sup.requireAny.some((t) => tags.includes(t)))
    return false;
  if (sup.forbidAny && sup.forbidAny.some((t) => tags.includes(t)))
    return false;
  return true;
}

export function rollSupportGem(
  rng,
  party = [],
  zone = 1,
  preferParty = true,
  exclude = [],
) {
  const ex = new Set(exclude);
  const basePool = Object.values(SUPPORT_GEMS).filter(
    (sg) => (sg.minZone || 1) <= zone,
  );
  const pool = basePool.filter((sg) => !ex.has(sg.id));
  const finalPool = pool.length ? pool : basePool;
  if (!finalPool.length) return null;
  if (preferParty && party?.length) {
    const partySkills = [];
    for (const h of party) {
      for (const sid of CLASSES[h.classId]?.skills || []) {
        partySkills.push(sid);
      }
    }
    const compat = finalPool.filter((sg) =>
      partySkills.some((sid) => isSupportCompatible(sid, sg.id)),
    );
    if (compat.length && rng.chance(0.85)) {
      return rng.pick(compat).id;
    }
  }
  return rng.pick(finalPool).id;
}
