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
};
