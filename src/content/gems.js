// ============================================================
// content/gems.js — камни инкрустации и гнёзда.
// Новый камень = одна запись: он автоматически попадает в
// rollGem (фильтр по minZone) и отображается везде.
//
// kind: "simple" — эффект зависит от слота предмета
//        (weapon — в оружии, other — в доспехе/реликвии);
//        "weird" — «странный» камень: эффект all на любой слот
//        (сильный плюс + цена, как в Path of Exile).
// WEIRD_GEM_CHANCE — шанс выпадения странного камня по зонам
// ============================================================

// Гнёзда по редкости предмета (sockets.js).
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
  berserk_quartz: {
    id: "berserk_quartz",
    name: "Кварц берсерка",
    emoji: "💢",
    kind: "weird",
    minZone: 2,
    all: { dmgBonus: 4, spdBonus: 2, def: -2, eva: -0.08 },
  },
  mirage_shard: {
    id: "mirage_shard",
    name: "Осколок миража",
    emoji: "💨",
    kind: "weird",
    minZone: 2,
    all: { eva: 0.2, spdBonus: 3, hpBonus: -8 },
  },
  sun_prism: {
    id: "sun_prism",
    name: "Солнечная призма",
    emoji: "☀️",
    kind: "weird",
    minZone: 2,
    all: { focusBonus: 2, regen: 3, dmgBonus: -2 },
  },
  titan_seal: {
    id: "titan_seal",
    name: "Клеймо титана",
    emoji: "🪨",
    kind: "weird",
    minZone: 3,
    all: { def: 4, thorns: 4, hazardResist: 0.5, spdBonus: -3 },
  },
  storm_core: {
    id: "storm_core",
    name: "Ядро бури",
    emoji: "🌀",
    kind: "weird",
    minZone: 3,
    all: { focusGain: 0.65, crit: 0.2, hpBonus: -10 },
  },
};

// Шанс «странного» камня при выпадении (sockets.js: rollGem):
// base — обычный дроп, boosted — из сундука подземелья.
// Зона не описана (1) — шанс 0.
export const WEIRD_GEM_CHANCE = {
  1: { base: 0, boosted: 0 },
  2: { base: 0.42, boosted: 0.55 },
  3: { base: 0.58, boosted: 0.72 },
};
