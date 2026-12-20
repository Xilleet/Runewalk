// ============================================================
// sockets.js — система гнёзд и камней инкрустации (простых и
// «странных» в духе Path of Exile: меняют механику предмета).
// ============================================================

export const SOCKETS_BY_RARITY = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

export const GEMS = {
  // --- Простые (разный эффект в оружии и броне/реликвии) ---
  ruby: {
    id: "ruby",
    name: "Рубин огня",
    emoji: "🔴",
    kind: "simple",
    minZone: 1,
    weapon: { dmgBonus: 2 },
    other: { hpBonus: 6 },
  },
  emerald: {
    id: "emerald",
    name: "Изумруд точности",
    emoji: "🟢",
    kind: "simple",
    minZone: 1,
    weapon: { acc: 0.08, crit: 0.05 },
    other: { eva: 0.07 },
  },
  sapphire: {
    id: "sapphire",
    name: "Сапфир ясности",
    emoji: "🔵",
    kind: "simple",
    minZone: 1,
    weapon: { pierce: 1, focusGain: 0.15 },
    other: { focusBonus: 1 },
  },
  amber: {
    id: "amber",
    name: "Янтарь стойкости",
    emoji: "🟠",
    kind: "simple",
    minZone: 1,
    weapon: { stun: 0.15 },
    other: { def: 1, hazardResist: 0.25 },
  },

  // --- «Странные» камни (сильный плюс + цена, меняют билд) ---
  glass_eye: {
    id: "glass_eye",
    name: "Око стеклянного мага",
    emoji: "🧿",
    kind: "weird",
    minZone: 2,
    all: { dmgBonus: 5, crit: 0.15, def: -2, hpBonus: -6 },
  },
  cinder_heart: {
    id: "cinder_heart",
    name: "Сердце пепла",
    emoji: "🔥",
    kind: "weird",
    minZone: 2,
    all: { ignite: 0.85, hazardResist: 1, acc: -0.15 },
  },
  chain_coil: {
    id: "chain_coil",
    name: "Катушка шторма",
    emoji: "⚡",
    kind: "weird",
    minZone: 2,
    all: { cleave: 0.55, dmgBonus: -2 },
  },
  heavy_anchor: {
    id: "heavy_anchor",
    name: "Свинцовый якорь",
    emoji: "⚓",
    kind: "weird",
    minZone: 2,
    all: { def: 3, hpBonus: 8, knockback: 1, eva: -0.18, spdBonus: -2 },
  },
  gambler_die: {
    id: "gambler_die",
    name: "Кость шулера",
    emoji: "🎲",
    kind: "weird",
    minZone: 3,
    all: { crit: 0.3, goldBonus: 0.4, focusGain: 0.5, acc: -0.2 },
  },
  soul_reaver: {
    id: "soul_reaver",
    name: "Камень кровавого пакта",
    emoji: "🩸",
    kind: "weird",
    minZone: 3,
    all: { lifesteal: 0.4, pierce: 4, dmgBonus: 2, focusBonus: -1 },
  },
};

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

export function rollGem(rng, zone = 1, boostWeird = false) {
  const all = Object.values(GEMS).filter((g) => g.minZone <= zone);
  const simple = all.filter((g) => g.kind === "simple");
  const weird = all.filter((g) => g.kind === "weird");
  const weirdChance =
    zone >= 3
      ? boostWeird
        ? 0.72
        : 0.58
      : zone === 2
        ? boostWeird
          ? 0.55
          : 0.42
        : 0;
  if (weird.length && weirdChance > 0 && rng.chance(weirdChance)) {
    return rng.pick(weird).id;
  }
  return rng.pick(simple).id;
}
