// ============================================================
// loot.js — редкости, процедурная генерация снаряжения с аффиксами,
// уникальные легендарки, подсчёт цены и описания предметов.
// ============================================================

import {
  RARITIES,
  WEAPONS,
  ARMORS,
  TRINKETS,
  AFFIXES,
  UNIQUES,
  STAT_META,
} from "./data.js";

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

export function getItem(ref) {
  if (!ref) return null;
  if (typeof ref === "object") return ref;
  return WEAPONS[ref] || ARMORS[ref] || TRINKETS[ref] || null;
}

export function slotLabel(slot) {
  return slot === "weapon"
    ? "Оружие"
    : slot === "armor"
      ? "Доспех"
      : "Реликвия";
}

export function itemValue(ref) {
  const item = getItem(ref);
  return item ? Math.max(4, Math.round((item.price || 15) * 0.5)) : 0;
}

const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"];

function rollRarity(rng, tier = 1, minRarity = "common") {
  const minIdx = RARITY_ORDER.indexOf(minRarity);
  const w = {
    common: Math.max(10, 58 - tier * 14),
    uncommon: 28 + tier * 4,
    rare: 10 + tier * 7,
    epic: 2 + tier * 4,
    legendary: tier >= 2 ? tier * 1.5 : 0.4,
  };
  const pool = RARITY_ORDER.slice(minIdx).map((r) => [r, w[r]]);
  const total = pool.reduce((s, [, v]) => s + v, 0);
  let roll = rng.next() * total;
  for (const [r, v] of pool) {
    roll -= v;
    if (roll <= 0) return r;
  }
  return minRarity;
}

function mergeBonus(dst, src) {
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

export function rollLootItem(rng, tier = 1, minRarity = "common") {
  const rarity = rollRarity(rng, tier, minRarity);
  if (rarity === "legendary") {
    const u = rng.pick(UNIQUES);
    return {
      ...u,
      stats: u.stats ? { ...u.stats } : undefined,
      uid: "it" + ++lootUid,
    };
  }

  const meta = RARITIES[rarity];
  const slot = rng.pick(["weapon", "weapon", "armor", "trinket"]);
  const bases =
    slot === "weapon"
      ? Object.entries(WEAPONS).filter(([k]) => k !== "rusty")
      : slot === "armor"
        ? Object.entries(ARMORS).filter(([k]) => k !== "none")
        : Object.entries(TRINKETS);

  const [baseId, base] = rng.pick(bases);
  const item = {
    uid: "it" + ++lootUid,
    baseId,
    slot,
    rarity,
    emoji: base.emoji,
    name: base.name,
    price: Math.round((base.price || 25) * meta.priceMult),
  };

  if (slot === "weapon") {
    item.stat = base.stat;
    item.dmg = [
      base.dmg[0] + Math.floor(meta.power / 2),
      base.dmg[1] + meta.power,
    ];
    if (base.crit) item.crit = base.crit;
    if (base.pierce) item.pierce = base.pierce;
    if (base.cleave) item.cleave = base.cleave;
  } else if (slot === "armor") {
    item.def = (base.def || 0) + Math.ceil(meta.power / 2);
    if (base.eva) item.eva = base.eva;
    if (base.hpBonus) item.hpBonus = base.hpBonus;
  } else {
    mergeBonus(item, base.bonus || {});
  }

  // Накидываем процедурные аффиксы по редкости
  const affixPool = rng.shuffle(
    AFFIXES.filter((a) => !a.slots || a.slots.includes(slot)),
  );
  const chosen = affixPool.slice(0, meta.affixes);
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
  const newItem = getItem(newRef);
  const slot =
    newItem.slot ||
    (WEAPONS[newRef] ? "weapon" : ARMORS[newRef] ? "armor" : "trinket");
  const oldRef = hero[slot];
  const oldItem = oldRef ? getItem(oldRef) : null;

  if (oldItem?.stats) {
    for (const [k, v] of Object.entries(oldItem.stats)) {
      hero.stats[k] = Math.max(1, hero.stats[k] - v);
    }
  }

  hero[slot] = newRef;

  if (newItem.stats) {
    for (const [k, v] of Object.entries(newItem.stats)) hero.stats[k] += v;
  }

  const oldHpBonus = oldItem?.hpBonus || 0;
  const newHpBonus = newItem.hpBonus || 0;
  if (oldHpBonus) hero.maxHp = Math.max(1, hero.maxHp - oldHpBonus);
  if (newHpBonus) hero.maxHp += newHpBonus;
  if (hero.hp > 0) {
    hero.hp = Math.min(
      hero.maxHp,
      Math.max(1, hero.hp - oldHpBonus + newHpBonus),
    );
  }

  if (!oldItem || oldRef === "none") return null;
  return oldRef;
}

export function itemDesc(ref) {
  const item = getItem(ref);
  if (!item) return "";
  const parts = [];
  if (item.dmg)
    parts.push(
      `урон ${item.dmg[0]}–${item.dmg[1]} (${STAT_META[item.stat].icon})`,
    );
  if (item.dmgBonus) parts.push(`+${item.dmgBonus} к урону`);
  if (item.def) parts.push(`защита +${item.def}`);
  if (item.hpBonus) parts.push(`+${item.hpBonus} макс. ОЗ`);
  if (item.stats) {
    for (const [k, v] of Object.entries(item.stats))
      parts.push(`+${v} ${STAT_META[k].name}`);
  }
  if (item.acc) parts.push(`+${Math.round(item.acc * 100)}% точность`);
  if (item.eva) parts.push(`+${Math.round(item.eva * 100)}% уклонение`);
  if (item.crit) parts.push(`+${Math.round(item.crit * 100)}% крит`);
  if (item.pierce) parts.push(`пробитие брони ${item.pierce}`);
  if (item.lifesteal)
    parts.push(`вампиризм ${Math.round(item.lifesteal * 100)}%`);
  if (item.cleave)
    parts.push(`урон по всем (${Math.round(item.cleave * 100)}%)`);
  if (item.stun) parts.push(`${Math.round(item.stun * 100)}% оглушение`);
  if (item.thorns) parts.push(`шипы ${item.thorns}`);
  if (item.regen) parts.push(`+${item.regen} ОЗ после боя`);
  if (item.goldBonus)
    parts.push(`+${Math.round(item.goldBonus * 100)}% золота`);
  return parts.join(" · ") || "без эффектов";
}

const CMP_PCT_FIELDS = [
  ["acc", "точность"],
  ["eva", "уклонение"],
  ["crit", "крит"],
  ["lifesteal", "вампиризм"],
  ["cleave", "рассечение"],
  ["stun", "оглушение"],
  ["goldBonus", "золото"],
];

const CMP_INT_FIELDS = [
  ["dmgBonus", "бонус урона"],
  ["def", "защита"],
  ["hpBonus", "макс. ОЗ"],
  ["pierce", "пробитие"],
  ["thorns", "шипы"],
  ["regen", "реген ОЗ"],
];

export function compareItems(newRef, oldRef) {
  const n = getItem(newRef);
  const o = oldRef ? getItem(oldRef) : null;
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
