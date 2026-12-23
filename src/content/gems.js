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
  aquamarine: {
    id: "aquamarine",
    name: "Аквамарин мороза",
    emoji: "🧊",
    kind: "simple",
    minZone: 2,
    weapon: { chill: 0.35 },
    other: { def: 1, spdBonus: 1 },
  },
  garnet: {
    id: "garnet",
    name: "Гранат крови",
    emoji: "♦️",
    kind: "simple",
    minZone: 1,
    weapon: { lifesteal: 0.12 },
    other: { regen: 2 },
  },
  opal: {
    id: "opal",
    name: "Лунный опал",
    emoji: "⚪",
    kind: "simple",
    minZone: 1,
    weapon: { crit: 0.06, spdBonus: 1 },
    other: { goldBonus: 0.2, eva: 0.03 },
  },
  jade: {
    id: "jade",
    name: "Нефрит духа",
    emoji: "❇️",
    kind: "simple",
    minZone: 1,
    weapon: { stats: { int: 1 }, acc: 0.05 },
    other: { stats: { vit: 1 }, regen: 1 },
  },
  onyx: {
    id: "onyx",
    name: "Оникс мощи",
    emoji: "♠️",
    kind: "simple",
    minZone: 1,
    weapon: { stats: { str: 1 }, pierce: 1 },
    other: { stats: { agi: 1 }, spdBonus: 1 },
  },
  topaz: {
    id: "topaz",
    name: "Топаз бури",
    emoji: "💛",
    kind: "simple",
    minZone: 2,
    weapon: { cleave: 0.22 },
    other: { spdBonus: 2, eva: 0.04 },
  },
  citrine: {
    id: "citrine",
    name: "Огненный цитрин",
    emoji: "🔶",
    kind: "simple",
    minZone: 2,
    weapon: { ignite: 0.28 },
    other: { hazardResist: 0.35, thorns: 2 },
  },
  tigereye: {
    id: "tigereye",
    name: "Тигровый глаз",
    emoji: "🟡",
    kind: "simple",
    minZone: 2,
    weapon: { knockback: 0.65, dmgBonus: 1 },
    other: { def: 1, thorns: 2 },
  },
  glacier_diamond: {
    id: "glacier_diamond",
    name: "Ледниковый алмаз",
    emoji: "💎",
    kind: "simple",
    minZone: 4,
    weapon: { dmgBonus: 3, chill: 0.4 },
    other: { def: 2, hpBonus: 8 },
  },
  amethyst: {
    id: "amethyst",
    name: "Аметист заслона",
    emoji: "💜",
    kind: "simple",
    minZone: 1,
    weapon: { acc: 0.08, focusGain: 0.18 },
    other: { hpBonus: 5, def: 1 },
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
  permafrost_heart: {
    id: "permafrost_heart",
    name: "Осколок вечной стужи",
    emoji: "❄️",
    kind: "weird",
    minZone: 2,
    all: { chill: 1, crit: 0.1, spdBonus: -2, dmgBonus: -1 },
  },
  crown_shard: {
    id: "crown_shard",
    name: "Осколок короны Лича",
    emoji: "👑",
    kind: "weird",
    minZone: 4,
    all: { dmgBonus: 4, pierce: 3, chill: 0.45, hpBonus: -10 },
  },
};

// Шанс «странного» камня при выпадении (sockets.js: rollGem):
// base — обычный дроп, boosted — из сундука подземелья.
// Зона не описана (1) — шанс 0.
export const WEIRD_GEM_CHANCE = {
  1: { base: 0, boosted: 0 },
  2: { base: 0.12, boosted: 0.2 },
  3: { base: 0.16, boosted: 0.28 },
  4: { base: 0.22, boosted: 0.35 },
};
