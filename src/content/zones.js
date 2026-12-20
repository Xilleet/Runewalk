// ============================================================
// content/zones.js — зоны карты: полный конфиг «зона знает о
// себе всё». Добавить зону 4 = один объект здесь (+ при новом
// ландшафте запись в terrains.js; генерация в mapgen.js сама
// распределит радиусы).
//
// Поля зоны:
//   name / tip        — название и плашка в тултипе карты
//   terrainMap        — перекраска базовых ландшафтов внутри зоны (null = базовые)
//   poiTerrain        — ландшафт, вычищаемый под точки интереса
//   tier              — вилка яруса врагов: min/max/bonus
//   ambush            — засады: ярус перехода на «поздний» пул + счётчики
//   dungeonCount      — [min,max] стражей подземелья
//   music             — треки explore/combat (id из music.js: TRACKS)
//   mapParticles      — частицы на карте (id из particles.js: PRESETS; null = по ландшафту)
//   hasForge          — есть ли Кузница в городах зоны
//   fog               — палитры тумана карты: day/dusk/night (main.js)
//   entry             — текст/тост при первом входе в зону (game.js)
// ============================================================

export const ZONES = {
  1: {
    name: "Пограничье",
    tip: { cls: "z1", label: "Пограничье (Ур. 1)" },
    terrainMap: null,
    poiTerrain: "plains",
    pools: {
      early: ["rat", "wolf", "goblin"],
      late: ["wolf", "spider", "skeleton", "bandit"],
      dungeon: ["spider", "skeleton", "bandit"],
    },
    tier: { min: 1, max: 2, bonus: 0 },
    ambush: { lateTier: 2, earlyCount: [1, 2], lateCount: [2, 2] },
    dungeonCount: [2, 2],
    patrolLimit: 3,
    music: { explore: "explore", combat: "combat" },
    mapParticles: null,
    hasForge: false,
    fog: {
      day: { a: [0.16, 0.24, 0.34], b: [0.22, 0.32, 0.4], strength: 0.12 },
      dusk: { a: [0.38, 0.18, 0.14], b: [0.48, 0.22, 0.18], strength: 0.24 },
      night: { a: [0.08, 0.16, 0.38], b: [0.25, 0.12, 0.45], strength: 0.42 },
    },
  },
  2: {
    name: "Осенние земли",
    tip: { cls: "z2", label: "🍂 Осенние земли (Ур. 2)" },
    terrainMap: {
      plains: "autumn_plains",
      forest: "autumn_forest",
      mountain: "autumn_mountain",
      swamp: "autumn_swamp",
    },
    poiTerrain: "autumn_plains",
    pools: {
      early: ["boar", "crow", "stag", "bandit"],
      late: ["boar", "crow", "stag", "leshy", "bog_witch", "reaver"],
      dungeon: ["leshy", "bog_witch", "reaver", "stag"],
    },
    tier: { min: 2, max: 3, bonus: 0 },
    ambush: { lateTier: 3, earlyCount: [2, 2], lateCount: [2, 2] },
    dungeonCount: [2, 3],
    patrolLimit: 3,
    music: { explore: "explore_autumn", combat: "combat_autumn" },
    mapParticles: "leaves",
    hasForge: true,
    fog: {
      day: { a: [0.38, 0.24, 0.12], b: [0.32, 0.16, 0.1], strength: 0.18 },
      dusk: { a: [0.48, 0.26, 0.12], b: [0.55, 0.22, 0.1], strength: 0.28 },
      night: { a: [0.22, 0.14, 0.1], b: [0.28, 0.12, 0.16], strength: 0.4 },
    },
    entry: {
      log: "🍂 Отряд ступает в Осенние земли (Уровень 2). Багровая листва кружит над тропами, враги крепче, а добыча богаче!",
      toast: "🍂 Вы вошли в Осенние земли (Уровень 2)!",
      cls: "epic",
    },
  },
  3: {
    name: "Проклятые земли",
    tip: { cls: "z3", label: "⚠️ Проклятые земли (Ур. 3)" },
    terrainMap: {
      plains: "ash",
      forest: "deadwood",
      mountain: "obsidian",
      swamp: "blight",
    },
    poiTerrain: "ash",
    pools: {
      early: ["skeleton", "ghoul", "cultist", "wraith"],
      late: ["ghoul", "gargoyle", "cultist", "wraith", "troll", "death_knight"],
      dungeon: ["gargoyle", "cultist", "troll", "death_knight"],
    },
    tier: { min: 3, max: 4, bonus: 1 },
    ambush: { lateTier: 4, earlyCount: [2, 3], lateCount: [2, 3] },
    dungeonCount: [3, 3],
    patrolLimit: 2,
    music: { explore: "explore2", combat: "combat" },
    mapParticles: "ash",
    hasForge: true,
    fog: {
      day: { a: [0.28, 0.14, 0.24], b: [0.22, 0.1, 0.28], strength: 0.26 },
      dusk: { a: [0.38, 0.16, 0.18], b: [0.46, 0.18, 0.22], strength: 0.34 },
      night: { a: [0.22, 0.08, 0.28], b: [0.36, 0.1, 0.24], strength: 0.46 },
    },
    entry: {
      log: "🌋 Отряд пересекает чёрную границу и входит в Проклятые земли (Уровень 3). За ними лежат ледяные рубежи Цитадели.",
      toast: "⚠️ Вы вошли в Проклятые земли (Уровень 3)!",
      cls: "epic",
    },
  },
  4: {
    name: "Морозный предел",
    tip: { cls: "z4", label: "❄️ Морозный предел (Ур. 4)" },
    terrainMap: {
      plains: "snow_plains",
      forest: "snow_forest",
      mountain: "snow_mountain",
      swamp: "frozen_lake",
    },
    poiTerrain: "snow_plains",
    pools: {
      early: ["frost_wolf", "draugr_archer", "blizzard_wraith"],
      late: [
        "frost_wolf",
        "frost_golem",
        "cryomancer",
        "draugr_archer",
        "blizzard_wraith",
        "frost_giant",
      ],
      dungeon: ["frost_golem", "cryomancer", "draugr_archer", "frost_giant"],
    },
    tier: { min: 4, max: 5, bonus: 1 },
    ambush: { lateTier: 5, earlyCount: [2, 3], lateCount: [3, 3] },
    dungeonCount: [3, 3],
    patrolLimit: 2,
    music: { explore: "explore2", combat: "combat" },
    mapParticles: "snow",
    hasForge: true,
    fog: {
      day: { a: [0.42, 0.56, 0.72], b: [0.3, 0.42, 0.58], strength: 0.22 },
      dusk: { a: [0.34, 0.42, 0.62], b: [0.24, 0.3, 0.5], strength: 0.32 },
      night: { a: [0.14, 0.22, 0.44], b: [0.08, 0.16, 0.36], strength: 0.46 },
    },
    entry: {
      log: "❄️ Ледяной ветер бьёт в лицо: отряд вступает в Морозный предел (Уровень 4). Цитадель Лича ждёт среди снегов!",
      toast: "❄️ Вы вошли в Морозный предел (Уровень 4)!",
      cls: "epic",
    },
  },
};

// Единый источник списка и числа зон — вычисляется из ZONES автоматически.
// При добавлении следующей зоны (5, 6, …) просто допишите запись в ZONES выше:
// mapgen.js, combat.js, patrols.js, contracts.js, events.js и game.js подхватят её сами.
export const ZONE_IDS = Object.keys(ZONES)
  .map(Number)
  .sort((a, b) => a - b);
export const MAX_ZONE = Math.max(...ZONE_IDS);

// Пулы врагов по зонам (ранее ZONE_POOLS в data.js) — собран из ZONES
// для обратной совместимости: combat.js и валидатор читают ZONES напрямую.
export const ZONE_POOLS = Object.fromEntries(
  Object.entries(ZONES).map(([z, cfg]) => [z, cfg.pools]),
);

// Точки интереса на карте: название, эмодзи, описание тултипа.
// Поведение каждой POI — в game.js: handleArrival.
export const POI_META = {
  town: {
    name: "Город",
    emoji: "🏰",
    desc: "Лавка, отдых и пополнение припасов.",
  },
  dungeon: {
    name: "Подземелье",
    emoji: "💀",
    desc: "Стражи и сундук с сокровищами.",
  },
  boss: {
    name: "Цитадель Лича",
    emoji: "👑",
    desc: "Лич-Король ждёт здесь. Финальная битва.",
  },
  shrine: {
    name: "Святилище",
    emoji: "🗿",
    desc: "Благословение: +1 к характеристике героя.",
  },
  lore: {
    name: "Камень знаний",
    emoji: "📜",
    desc: "Древние письмена даруют опыт отряду.",
  },
};

// Имена городов при генерации карты (mapgen.js).
export const TOWN_NAMES = [
  "Брантфорд",
  "Ольхольм",
  "Вейлмур",
  "Тихая Гавань",
  "Северный Дозор",
];
