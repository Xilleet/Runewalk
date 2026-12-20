// ============================================================
// content/terrains.js — ландшафты карты и их характеристики
// для рендера и боя. Новый ландшафт = одна запись здесь
// (+ классификация в mapgen.js, если он должен генерироваться).
// ============================================================

// Базовая карточка ландшафта: цена хода, цвет, декор.
export const TERRAINS = {
  plains: { name: "Равнина", cost: 1, color: "#46603a", deco: "" },
  forest: { name: "Лес", cost: 1, color: "#2e4c33", deco: "🌲" },
  mountain: { name: "Горы", cost: 2, color: "#66625a", deco: "⛰️" },
  swamp: { name: "Топи", cost: 2, color: "#4c5535", deco: "🍄" },
  autumn_plains: { name: "Золотая степь", cost: 1, color: "#8c6d36", deco: "" },
  autumn_forest: {
    name: "Багровый лес",
    cost: 1,
    color: "#7a3b2a",
    deco: "🍂",
  },
  autumn_mountain: {
    name: "Ржавые горы",
    cost: 2,
    color: "#755240",
    deco: "⛰️",
  },
  autumn_swamp: { name: "Рыжие топи", cost: 2, color: "#6c5928", deco: "🍄" },
  ash: { name: "Пепелище", cost: 1, color: "#4c3e42", deco: "" },
  deadwood: { name: "Мёртвый лес", cost: 1, color: "#342738", deco: "" },
  obsidian: { name: "Чёрные скалы", cost: 2, color: "#3d394a", deco: "" },
  blight: { name: "Чумные топи", cost: 2, color: "#414b29", deco: "" },
  water: { name: "Вода", cost: Infinity, color: "#203a55", deco: "" },
};

// Высота «призмы» гекса в пикселях при отрисовке карты (render.js).
export const TILE_HEIGHTS = {
  water: 2,
  plains: 9,
  forest: 11,
  swamp: 6,
  mountain: 24,
  autumn_plains: 9,
  autumn_forest: 11,
  autumn_swamp: 6,
  autumn_mountain: 24,
  ash: 9,
  deadwood: 11,
  blight: 6,
  obsidian: 26,
};

// Дополнительная высота клетки с точкой интереса (render.js).
export const POI_HEIGHT_BONUS = {
  town: 2,
  dungeon: 4,
  boss: 10,
  shrine: 2,
  lore: 2,
};

// Палитры шейдера тумана боя по биому (ui.js: renderBattle).
// Ключи — id ландшафтов + спец. биомы боя (boss, dungeon).
export const BATTLE_PALETTES = {
  boss: { a: [0.45, 0.08, 0.14], b: [0.22, 0.05, 0.25], strength: 0.45 },
  dungeon: {
    a: [0.2, 0.12, 0.32],
    b: [0.12, 0.08, 0.22],
    strength: 0.35,
  },
  swamp: { a: [0.16, 0.28, 0.12], b: [0.1, 0.2, 0.12], strength: 0.34 },
  forest: { a: [0.1, 0.26, 0.18], b: [0.14, 0.32, 0.22], strength: 0.26 },
  mountain: {
    a: [0.24, 0.28, 0.34],
    b: [0.16, 0.2, 0.28],
    strength: 0.24,
  },
  plains: {
    a: [0.16, 0.24, 0.36],
    b: [0.22, 0.26, 0.34],
    strength: 0.22,
  },
  autumn_plains: {
    a: [0.36, 0.24, 0.12],
    b: [0.28, 0.18, 0.1],
    strength: 0.24,
  },
  autumn_forest: {
    a: [0.36, 0.16, 0.1],
    b: [0.24, 0.1, 0.08],
    strength: 0.28,
  },
  autumn_mountain: {
    a: [0.34, 0.22, 0.16],
    b: [0.22, 0.14, 0.12],
    strength: 0.26,
  },
  autumn_swamp: {
    a: [0.32, 0.24, 0.1],
    b: [0.2, 0.16, 0.08],
    strength: 0.32,
  },
  ash: { a: [0.32, 0.14, 0.16], b: [0.18, 0.12, 0.22], strength: 0.34 },
  deadwood: {
    a: [0.22, 0.12, 0.32],
    b: [0.12, 0.08, 0.22],
    strength: 0.34,
  },
  obsidian: {
    a: [0.28, 0.12, 0.24],
    b: [0.14, 0.1, 0.2],
    strength: 0.36,
  },
  blight: { a: [0.2, 0.28, 0.1], b: [0.18, 0.1, 0.26], strength: 0.38 },
};

// Из каких тактических клеток складывается поле боя в биоме
// (battlefield.js: generateBattlefield). Ключи — id ландшафтов
// + спец. биомы (dungeon, boss); значения — пул типов клеток.
export const BIOME_POOLS = {
  plains: ["bush", "highground"],
  forest: ["bush", "bush", "highground"],
  swamp: ["mire", "mire", "bush"],
  mountain: ["highground", "shards", "shards"],
  autumn_plains: ["bush", "highground"],
  autumn_forest: ["bush", "bush", "shards"],
  autumn_mountain: ["highground", "shards", "shards"],
  autumn_swamp: ["mire", "mire", "bush"],
  ash: ["fire", "shards", "bush"],
  deadwood: ["bush", "mire", "shards"],
  obsidian: ["shards", "highground", "fire"],
  blight: ["mire", "mire", "fire"],
  dungeon: ["rune", "shards", "mire"],
  boss: ["rune", "fire", "shards"],
};
