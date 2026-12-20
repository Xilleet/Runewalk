// ============================================================
// content/battlefield.js — тактические клетки боевой сетки 2×4.
// Новый тип клетки = запись TILE_META (+ при желании попадание
// в BIOME_POOLS нужных ландшафтов в terrains.js).
// ============================================================

// Свойства и характеристики тактических клеток.
// Модификаторы (acc/eva/def/crit/dmgBonus/lightningMult) применяются
// в battlefield.js: getTileMods.
export const TILE_META = {
  bush: {
    name: "Заросли",
    emoji: "🌿",
    cls: "tile-bush",
    eva: 0.15,
    desc: "+15% уклонения. Вспыхивает от Бомбы и Молнии.",
  },
  fire: {
    name: "Пожар",
    emoji: "🔥",
    cls: "tile-fire",
    desc: "Урон огнём в начале хода и при сдвиге сюда. Тушится Стужей.",
  },
  mire: {
    name: "Трясина",
    emoji: "🫧",
    cls: "tile-mire",
    eva: -0.15,
    lightningMult: 1.25,
    desc: "−15% уклонения, +25% урона от Молнии; сдвиг сюда ослабляет врага.",
  },
  highground: {
    name: "Уступ",
    emoji: "⛰️",
    cls: "tile-high",
    acc: 0.1,
    def: 1,
    desc: "+10% точности и +1 защиты стоящему на клетке.",
  },
  shards: {
    name: "Острые камни",
    emoji: "🪨",
    cls: "tile-shards",
    eva: -0.05,
    desc: "−5% уклонения. При сдвиге сюда наносит доп. урон.",
  },
  rune: {
    name: "Древняя руна",
    emoji: "✨",
    cls: "tile-rune",
    crit: 0.15,
    dmgBonus: 1,
    desc: "+15% крита и +1 к урону (действует и на врагов).",
  },
  snowdrift: {
    name: "Сугроб",
    emoji: "❄️",
    cls: "tile-snowdrift",
    eva: 0.15,
    desc: "+15% уклонения, тает от огня (+25% от Молнии).",
  },
  ice: {
    name: "Лёд",
    emoji: "🧊",
    cls: "tile-ice",
    eva: -0.15,
    desc: "−15% уклонения. Вход или сдвиг сюда накладывает 🥶 Озноб.",
  },
  bonfire: {
    name: "Жаровня",
    emoji: "🪔",
    cls: "tile-bonfire",
    desc: "Защищает от холода: снимает 🥶 Озноб и 🧊 Заморозку.",
  },
};

// Клетки без урона — только их можно класть под стартовую
// позицию героя (battlefield.js: generateBattlefield).
export const SAFE_HERO_TILES = new Set([
  "bush",
  "highground",
  "rune",
  "snowdrift",
  "bonfire",
]);
