// ============================================================
// content/armors.js — доспехи. Новый предмет = одна запись.
//
// Поля: slot ("armor"), rarity, def — защита; спец. эффекты
// опциональны: eva/hpBonus/thorns/focusBonus/hazardResist.
// minZone / price — как в weapons.js. Запись "none" — пустой
// слот.
// ============================================================

export const ARMORS = {
  none: {
    slot: "armor",
    rarity: "common",
    name: "Без доспеха",
    emoji: "👕",
    def: 0,
    price: 0,
  },
  robe: {
    slot: "armor",
    rarity: "uncommon",
    name: "Мантия мага",
    emoji: "👘",
    def: 1,
    hpBonus: 4,
    price: 34,
  },
  leather: {
    slot: "armor",
    rarity: "common",
    name: "Кожаный доспех",
    emoji: "🧥",
    def: 1,
    eva: 0.04,
    price: 24,
  },
  cloak: {
    slot: "armor",
    rarity: "uncommon",
    name: "Плащ следопыта",
    emoji: "🧣",
    def: 1,
    eva: 0.09,
    price: 44,
  },
  chain: {
    slot: "armor",
    rarity: "uncommon",
    name: "Кольчуга",
    emoji: "⛓️",
    def: 2,
    price: 50,
  },
  plate: {
    slot: "armor",
    rarity: "rare",
    name: "Латы",
    emoji: "🛡️",
    def: 3,
    hpBonus: 6,
    price: 90,
  },
  bark_mail: {
    slot: "armor",
    rarity: "rare",
    minZone: 2,
    name: "Кора лешего",
    emoji: "🪵",
    def: 3,
    hpBonus: 5,
    thorns: 1,
    price: 92,
  },
  autumn_mantle: {
    slot: "armor",
    rarity: "rare",
    minZone: 2,
    name: "Багровая мантия",
    emoji: "🧣",
    def: 2,
    eva: 0.1,
    focusBonus: 1,
    price: 96,
  },
  obsidian_plate: {
    slot: "armor",
    rarity: "epic",
    minZone: 3,
    name: "Обсидиановые латы",
    emoji: "⬛",
    def: 4,
    hpBonus: 10,
    hazardResist: 0.5,
    price: 145,
  },
  wraith_shroud: {
    slot: "armor",
    rarity: "epic",
    minZone: 3,
    name: "Покров призрака",
    emoji: "👻",
    def: 2,
    eva: 0.16,
    focusBonus: 1,
    price: 138,
  },
};
