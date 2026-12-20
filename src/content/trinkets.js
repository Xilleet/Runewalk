// ============================================================
// content/trinkets.js — реликвии (третий слот экипировки).
// Новый предмет = одна запись. Бонусы — в поле bonus
// (ключи — те же, что суммируются в combat.js: heroCombatStats).
// minZone / price — как в weapons.js.
// ============================================================

export const TRINKETS = {
  ring: {
    slot: "trinket",
    name: "Кольцо охотника",
    emoji: "💍",
    price: 40,
    bonus: { crit: 0.07, acc: 0.05 },
  },
  amulet: {
    slot: "trinket",
    name: "Амулет жизни",
    emoji: "📿",
    price: 45,
    bonus: { hpBonus: 6, regen: 2 },
  },
  coin: {
    slot: "trinket",
    name: "Талисман купца",
    emoji: "🪙",
    price: 42,
    bonus: { goldBonus: 0.35 },
  },
  bracer: {
    slot: "trinket",
    name: "Наручи дуэлянта",
    emoji: "🥊",
    price: 46,
    bonus: { eva: 0.07, dmgBonus: 1 },
  },
  tome: {
    slot: "trinket",
    name: "Древний фолиант",
    emoji: "📘",
    price: 48,
    bonus: { stats: { int: 1, agi: 1 } },
  },
  amber_seal: {
    slot: "trinket",
    minZone: 2,
    name: "Янтарная печать",
    emoji: "🟠",
    price: 88,
    bonus: { focusBonus: 1, crit: 0.06 },
  },
  boar_tusk: {
    slot: "trinket",
    minZone: 2,
    name: "Клык вепря",
    emoji: "🐗",
    price: 90,
    bonus: { dmgBonus: 2, knockback: 1 },
  },
  ash_ring: {
    slot: "trinket",
    minZone: 3,
    name: "Кольцо пепла",
    emoji: "🔥",
    price: 115,
    bonus: { ignite: 0.35, hazardResist: 0.5 },
  },
  void_idol: {
    slot: "trinket",
    minZone: 3,
    name: "Печать прозрения",
    emoji: "👁️",
    price: 125,
    bonus: { focusBonus: 1, focusGain: 0.35, acc: 0.08 },
  },
  quicksilver: {
    slot: "trinket",
    name: "Ртутный флакон",
    emoji: "🫧",
    price: 44,
    bonus: { spdBonus: 2, eva: 0.05 },
  },
  thorn_brooch: {
    slot: "trinket",
    name: "Терновая брошь",
    emoji: "🌿",
    price: 42,
    bonus: { thorns: 2, def: 1 },
  },
  blood_chalice: {
    slot: "trinket",
    minZone: 2,
    name: "Кровавая чаша",
    emoji: "🍷",
    price: 92,
    bonus: { lifesteal: 0.18, hpBonus: 4 },
  },
  assassin_mark: {
    slot: "trinket",
    minZone: 2,
    name: "Знак убийцы",
    emoji: "🗡️",
    price: 95,
    bonus: { crit: 0.12, pierce: 1 },
  },
  paladin_crest: {
    slot: "trinket",
    minZone: 2,
    name: "Солнечный герб",
    emoji: "☀️",
    price: 96,
    bonus: { stats: { str: 1, int: 1 }, regen: 2 },
  },
  soul_lantern: {
    slot: "trinket",
    minZone: 3,
    name: "Фонарь душ",
    emoji: "🏮",
    price: 125,
    bonus: { focusGain: 0.35, stats: { int: 2 }, lifesteal: 0.12 },
  },
};
