// ============================================================
// loot.js — редкости, процедурная генерация снаряжения с аффиксами,
// уникальные легендарки, подсчёт цены и описания предметов.
// ============================================================

import {
  RARITIES,
  WEAPONS,
  WEAPON_FAMILIES,
  WEAPON_FAMILY_SKILLS,
  SKILLS,
  rollWeaponSkill,
  ARMORS,
  TRINKETS,
  AFFIXES,
  UNIQUES,
  STAT_META,
  CLASSES,
} from "./data.js";
import {
  GEMS,
  SOCKETS_BY_RARITY,
  socketsForItem,
  applyGemsToItem,
} from "./sockets.js";

let lootUid = 0;

export function syncLootUid(state) {
  let maxId = lootUid;
  const scan = (ref) => {
    if (ref && typeof ref === "object" && typeof ref.uid === "string") {
      const m = ref.uid.match(/^it(\d+)$/);
      if (m) maxId = Math.max(maxId, Number(m[1]));
    }
  };
  for (const ref of state.stash || []) scan(ref);
  for (const ct of state.contracts || []) {
    for (const ch of ct.rewardChoices || []) scan(ch.item);
  }
  for (const h of state.party || []) {
    scan(h.weapon);
    scan(h.armor);
    scan(h.trinket);
  }
  if (state.map?.cells) {
    for (const c of state.map.cells.values()) {
      for (const ref of c.shop || []) scan(ref);
    }
  }
  lootUid = maxId;
}

export function nextLootUid() {
  return "it" + ++lootUid;
}

export function getItem(ref) {
  if (!ref) return null;
  if (typeof ref === "object") return ref;
  return WEAPONS[ref] || ARMORS[ref] || TRINKETS[ref] || null;
}

export function effectiveItem(ref) {
  const item = getItem(ref);
  if (!item || !item.gems?.length) return item;
  return applyGemsToItem(item);
}

export function cloneItemInstance(ref) {
  const src = getItem(ref);
  if (!src || ref === "none") return null;
  return {
    ...src,
    uid: nextLootUid(),
    dmg: src.dmg ? [...src.dmg] : undefined,
    stats: src.stats ? { ...src.stats } : undefined,
    sockets: socketsForItem(src),
    gems: src.gems ? [...src.gems] : [],
    affixes: src.affixes
      ? src.affixes.map((af) => ({
          ...af,
          slots: af.slots ? [...af.slots] : null,
          bonus: af.bonus.stats
            ? { ...af.bonus, stats: { ...af.bonus.stats } }
            : { ...af.bonus },
        }))
      : [],
  };
}

export function slotLabel(slot) {
  return slot === "weapon"
    ? "Оружие"
    : slot === "armor"
      ? "Доспех"
      : "Реликвия";
}

export function allowedWeaponClasses(ref) {
  const item = getItem(ref);
  if (!item || item.slot !== "weapon" || !item.stat) return [];
  return Object.values(CLASSES).filter((cls) => {
    const allowed = cls.weaponStats || [cls.primary];
    return allowed.includes(item.stat);
  });
}

export function canHeroEquip(hero, ref) {
  const item = getItem(ref);
  if (!hero || !item) return false;
  if (item.slot !== "weapon" || !item.stat) return true;
  const cls = CLASSES[hero.classId];
  if (!cls) return true;
  const allowed = cls.weaponStats || [cls.primary];
  return allowed.includes(item.stat);
}

export function itemValue(ref) {
  const item = getItem(ref);
  return item ? Math.max(3, Math.round((item.price || 15) * 0.25)) : 0;
}

const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"];

function rollRarity(
  rng,
  tier = 1,
  minRarity = "common",
  allowLegendary = true,
) {
  const safeMin =
    !allowLegendary && minRarity === "legendary" ? "epic" : minRarity;
  const minIdx = RARITY_ORDER.indexOf(safeMin);
  const w = {
    common: Math.max(10, 58 - tier * 14),
    uncommon: 28 + tier * 4,
    rare: 10 + tier * 7,
    epic: 2 + tier * 4,
    legendary: !allowLegendary
      ? 0
      : tier >= 3
        ? tier * 0.45
        : tier >= 2
          ? 0.4
          : 0.1,
  };
  const pool = RARITY_ORDER.slice(minIdx).map((r) => [r, w[r]]);
  const total = pool.reduce((s, [, v]) => s + v, 0);
  let roll = rng.next() * total;
  for (const [r, v] of pool) {
    roll -= v;
    if (roll <= 0) return r;
  }
  return safeMin;
}

export function mergeBonus(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (k === "stats") {
      dst.stats = dst.stats || {};
      for (const [sk, sv] of Object.entries(v)) {
        dst.stats[sk] = (dst.stats[sk] || 0) + sv;
      }
    } else if (typeof v === "number") {
      dst[k] = (dst[k] || 0) + v;
    }
  }
}

export function rollLootItem(
  rng,
  tier = 1,
  minRarity = "common",
  zone = 1,
  party = null,
  allowLegendary = true,
) {
  const rarity = rollRarity(rng, tier, minRarity, allowLegendary);
  if (rarity === "legendary") {
    return rollPartyUnique(rng, party || [], zone);
  }

  const meta = RARITIES[rarity];
  const slot = rng.pick(["weapon", "weapon", "armor", "trinket"]);
  const rawBases =
    slot === "weapon"
      ? Object.entries(WEAPONS).filter(
          ([k, b]) => k !== "rusty" && (!b.minZone || b.minZone <= zone),
        )
      : slot === "armor"
        ? Object.entries(ARMORS).filter(
            ([k, b]) => k !== "none" && (!b.minZone || b.minZone <= zone),
          )
        : Object.entries(TRINKETS).filter(
            ([, b]) => !b.minZone || b.minZone <= zone,
          );

  const weightedBases = [];
  for (const entry of rawBases) {
    const mz = entry[1].minZone || 1;
    const w = mz === zone && zone >= 2 ? 3 : mz >= 2 ? 2 : 1;
    for (let i = 0; i < w; i++) weightedBases.push(entry);
  }

  const [baseId, base] = rng.pick(weightedBases);
  const item = {
    uid: nextLootUid(),
    baseId,
    slot,
    rarity,
    emoji: base.emoji,
    name: base.name,
    price: Math.round((base.price || 25) * meta.priceMult),
    sockets: SOCKETS_BY_RARITY[rarity] || 0,
    gems: [],
    affixes: [],
  };

  if (slot === "weapon") {
    item.stat = base.stat;
    if (base.family) {
      item.family = base.family;
      const wSkill = rollWeaponSkill(rng, base.family, rarity);
      if (wSkill) item.weaponSkill = wSkill;
    }
    item.dmg = [
      base.dmg[0] + Math.floor(meta.power / 2),
      base.dmg[1] + meta.power,
    ];
    for (const k of [
      "crit",
      "pierce",
      "cleave",
      "acc",
      "ignite",
      "knockback",
      "focusGain",
      "spdBonus",
      "lifesteal",
      "stun",
      "chill",
    ]) {
      if (base[k]) item[k] = base[k];
    }
    if (base.stats) mergeBonus(item, { stats: base.stats });
  } else if (slot === "armor") {
    item.def = (base.def || 0) + Math.ceil(meta.power / 2);
    for (const k of [
      "eva",
      "hpBonus",
      "thorns",
      "focusBonus",
      "hazardResist",
      "regen",
      "crit",
      "spdBonus",
      "ignite",
    ]) {
      if (base[k]) item[k] = base[k];
    }
    if (base.stats) mergeBonus(item, { stats: base.stats });
  } else {
    mergeBonus(item, base.bonus || {});
  }

  // Накидываем процедурные аффиксы по редкости и зоне
  const affixPool = rng.shuffle(
    AFFIXES.filter(
      (a) =>
        (!a.slots || a.slots.includes(slot)) &&
        (!a.minZone || a.minZone <= zone),
    ),
  );
  const chosen = affixPool.slice(0, meta.affixes);
  item.affixes = chosen.map((af) => ({
    prefix: af.prefix,
    suffix: af.suffix,
    slots: af.slots ? [...af.slots] : null,
    bonus: af.bonus.stats
      ? { ...af.bonus, stats: { ...af.bonus.stats } }
      : { ...af.bonus },
  }));
  for (const af of chosen) {
    mergeBonus(item, af.bonus);
  }
  if (chosen.length === 1)
    item.name = `${chosen[0].prefix} ${item.name.toLowerCase()}`;
  else if (chosen.length >= 2)
    item.name = `${chosen[0].prefix} ${item.name.toLowerCase()} ${chosen[1].suffix}`;

  return item;
}
export function swapEquip(hero, newRef) {
  const newItem = effectiveItem(newRef);
  const slot =
    newItem.slot ||
    (WEAPONS[newRef] ? "weapon" : ARMORS[newRef] ? "armor" : "trinket");
  const oldRef = hero[slot];
  const oldItem = oldRef ? effectiveItem(oldRef) : null;

  if (oldItem?.stats) {
    for (const [k, v] of Object.entries(oldItem.stats)) {
      hero.stats[k] = Math.max(1, hero.stats[k] - v);
    }
  }

  hero[slot] = newRef;

  if (newItem.stats) {
    for (const [k, v] of Object.entries(newItem.stats)) hero.stats[k] += v;
  }

  const prevMaxHp = Math.max(1, hero.maxHp);
  const oldHpBonus = oldItem?.hpBonus || 0;
  const newHpBonus = newItem.hpBonus || 0;
  if (oldHpBonus) hero.maxHp = Math.max(1, hero.maxHp - oldHpBonus);
  if (newHpBonus) hero.maxHp = Math.max(1, hero.maxHp + newHpBonus);
  if (hero.hp > 0) {
    if (oldHpBonus < 0 || newHpBonus < 0) {
      hero.hp = Math.min(
        hero.maxHp,
        Math.max(1, Math.round((hero.hp / prevMaxHp) * hero.maxHp)),
      );
    } else {
      hero.hp = Math.min(
        hero.maxHp,
        Math.max(1, hero.hp - oldHpBonus + newHpBonus),
      );
    }
  }

  const oldFocusBonus = oldItem?.focusBonus || 0;
  const newFocusBonus = newItem.focusBonus || 0;
  if (oldFocusBonus || newFocusBonus) {
    const curMax = hero.maxFocus ?? 3;
    const curF = hero.focus ?? curMax;
    const nextMax = Math.max(1, curMax - oldFocusBonus + newFocusBonus);
    hero.maxFocus = nextMax;
    hero.focus = Math.min(
      nextMax,
      Math.max(0, curF - oldFocusBonus + newFocusBonus),
    );
  }

  if (!oldItem || oldRef === "none") return null;
  return oldRef;
}

export function itemDesc(ref, includeSockets = true) {
  const item = effectiveItem(ref);
  if (!item) return "";
  const fmt = (v, sfx = "") => (v > 0 ? "+" : "−") + Math.abs(v) + sfx;
  const parts = [];
  if (item.dmg)
    parts.push(
      `урон ${item.dmg[0]}–${item.dmg[1]} (${STAT_META[item.stat].icon})`,
    );
  if (item.family && WEAPON_FAMILIES[item.family]) {
    const wf = WEAPON_FAMILIES[item.family];
    parts.push(`${wf.label}: ${wf.desc}`);
  }
  if (item.weaponSkill && SKILLS[item.weaponSkill]) {
    const sk = SKILLS[item.weaponSkill];
    parts.push(`навык: ${sk.emoji} ${sk.name} (откат ${sk.cd} х.)`);
  }
  if (item.dmgBonus) parts.push(`${fmt(item.dmgBonus)} к урону`);
  if (item.def) parts.push(`защита ${fmt(item.def)}`);
  if (item.hpBonus) parts.push(`${fmt(item.hpBonus)} макс. ОЗ`);
  if (item.stats) {
    for (const [k, v] of Object.entries(item.stats))
      if (v) parts.push(`${fmt(v)} ${STAT_META[k].name}`);
  }
  if (item.acc) parts.push(`${fmt(Math.round(item.acc * 100), "%")} точность`);
  if (item.eva) parts.push(`${fmt(Math.round(item.eva * 100), "%")} уклонение`);
  if (item.crit) parts.push(`${fmt(Math.round(item.crit * 100), "%")} крит`);
  if (item.pierce) parts.push(`пробитие брони ${item.pierce}`);
  if (item.lifesteal)
    parts.push(`вампиризм ${Math.round(item.lifesteal * 100)}%`);
  if (item.cleave)
    parts.push(`урон соседям (${Math.round(item.cleave * 100)}%)`);
  if (item.stun) parts.push(`${Math.round(item.stun * 100)}% оглушение`);
  if (item.chill)
    parts.push(`холод ${Math.round(Math.min(1, item.chill) * 100)}%`);
  if (item.thorns) parts.push(`шипы ${item.thorns}`);
  if (item.regen) parts.push(`+${item.regen} ОЗ после боя`);
  if (item.goldBonus)
    parts.push(`+${Math.round(item.goldBonus * 100)}% золота`);
  if (item.ignite)
    parts.push(`поджог ${Math.round(Math.min(1, item.ignite) * 100)}%`);
  if (item.knockback)
    parts.push(
      item.knockback >= 1
        ? "отбрасывание при крите"
        : `отбрасывание при крите (${Math.round(item.knockback * 100)}%)`,
    );
  if (item.hazardResist)
    parts.push(
      item.hazardResist >= 1
        ? "иммунитет к огню/камням"
        : `−${Math.round(item.hazardResist * 100)}% урона от огня/камней`,
    );
  if (item.focusGain)
    parts.push(
      `+1 ⚡ при крите/убийстве (${Math.round(Math.min(1, item.focusGain) * 100)}%)`,
    );
  if (item.focusBonus) parts.push(`${fmt(item.focusBonus)} макс. Фокус`);
  if (item.spdBonus) parts.push(`${fmt(item.spdBonus)} скорость`);

  if (item.uniqueDesc) parts.push(`⭐ ${item.uniqueDesc}`);
  const sc = socketsForItem(item);
  if (includeSockets && sc > 0) {
    const filled = (item.gems || []).map((id) => GEMS[id]?.emoji || "◆");
    const empty = Array(Math.max(0, sc - filled.length)).fill("◇");
    parts.push(`гнёзда: ${[...filled, ...empty].join("")}`);
  }
  return parts.join(" · ") || "без эффектов";
}

const CMP_PCT_FIELDS = [
  ["acc", "точность"],
  ["eva", "уклонение"],
  ["crit", "крит"],
  ["lifesteal", "вампиризм"],
  ["cleave", "рассечение"],
  ["stun", "оглушение"],
  ["chill", "холод"],
  ["ignite", "поджог"],
  ["knockback", "отбрасывание"],
  ["hazardResist", "защ. от огня/камней"],
  ["focusGain", "шанс +⚡"],
  ["goldBonus", "золото"],
];

const CMP_INT_FIELDS = [
  ["dmgBonus", "бонус урона"],
  ["def", "защита"],
  ["hpBonus", "макс. ОЗ"],
  ["pierce", "пробитие"],
  ["thorns", "шипы"],
  ["regen", "реген ОЗ"],
  ["focusBonus", "макс. Фокус"],
  ["spdBonus", "скорость"],
];

export function compareItems(newRef, oldRef) {
  const n = effectiveItem(newRef);
  const o = oldRef ? effectiveItem(oldRef) : null;
  if (!n) return [];

  const diffs = [];
  const fmtSigned = (v, suffix = "") =>
    (v > 0 ? "+" : "−") +
    (Number.isInteger(v) ? Math.abs(v) : Math.abs(v).toFixed(1)) +
    suffix;

  if (n.dmg || o?.dmg) {
    const nAvg = n.dmg ? (n.dmg[0] + n.dmg[1]) / 2 : 0;
    const oAvg = o?.dmg ? (o.dmg[0] + o.dmg[1]) / 2 : 0;
    const d = nAvg - oAvg;
    const range = n.dmg ? `${n.dmg[0]}–${n.dmg[1]}` : "0";
    diffs.push({
      label: `урон ${range}`,
      delta: d === 0 ? "=" : `${fmtSigned(d)} ср.`,
      dir: d > 0 ? "up" : d < 0 ? "down" : "eq",
    });
  }

  for (const [k, label] of CMP_INT_FIELDS) {
    const nv = n[k] || 0;
    const ov = o?.[k] || 0;
    if (nv === 0 && ov === 0) continue;
    const d = nv - ov;
    diffs.push({
      label: `${label} ${nv}`,
      delta: d === 0 ? "=" : fmtSigned(d),
      dir: d > 0 ? "up" : d < 0 ? "down" : "eq",
    });
  }

  for (const [k, label] of CMP_PCT_FIELDS) {
    const nv = Math.round((n[k] || 0) * 100);
    const ov = Math.round((o?.[k] || 0) * 100);
    if (nv === 0 && ov === 0) continue;
    const d = nv - ov;
    diffs.push({
      label: `${label} ${nv}%`,
      delta: d === 0 ? "=" : fmtSigned(d, "%"),
      dir: d > 0 ? "up" : d < 0 ? "down" : "eq",
    });
  }

  for (const k of Object.keys(STAT_META)) {
    const nv = n.stats?.[k] || 0;
    const ov = o?.stats?.[k] || 0;
    if (nv === 0 && ov === 0) continue;
    const d = nv - ov;
    diffs.push({
      label: `${STAT_META[k].icon} ${STAT_META[k].name} +${nv}`,
      delta: d === 0 ? "=" : fmtSigned(d),
      dir: d > 0 ? "up" : d < 0 ? "down" : "eq",
    });
  }

  return diffs;
}

export function rollPartyUnique(rng, party = [], zone = 1) {
  const pool = UNIQUES.filter((u) => !u.minZone || u.minZone <= zone);
  if (!pool.length) return null;
  const partyFit = party?.length
    ? pool.filter(
        (u) => u.slot !== "weapon" || party.some((h) => canHeroEquip(h, u)),
      )
    : pool;
  const chosen = rng.pick(partyFit.length ? partyFit : pool);
  const cloned = cloneItemInstance(chosen);
  if (
    cloned &&
    cloned.slot === "weapon" &&
    cloned.family &&
    !cloned.weaponSkill &&
    WEAPON_FAMILY_SKILLS[cloned.family]
  ) {
    cloned.weaponSkill = WEAPON_FAMILY_SKILLS[cloned.family];
  }
  return cloned;
}
