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
    tip: { cls: "z1", label: "Пограничье (Ур. 1)", color: "#9ad182" },
    terrainMap: null,
    poiTerrain: "plains",
    pools: {
      early: ["rat", "wolf", "goblin"],
      late: ["wolf", "spider", "skeleton", "bandit", "sapper"],
      dungeon: ["spider", "skeleton", "bandit", "sapper"],
    },
    tier: { min: 1, max: 2, bonus: 0 },
    ambush: { lateTier: 2, earlyCount: [1, 2], lateCount: [2, 2] },
    dungeonCount: [2, 2],
    patrolLimit: 5,
    towns: { count: 0 }, // стартовый город ставится в mapgen.js напрямую
    patrols: [
      { name: "Стая волков", emoji: "🐺", enemies: ["rat", "wolf"] },
      { name: "Волчий выводок", emoji: "🐺", enemies: ["wolf", "wolf"] },
      { name: "Шайка гоблинов", emoji: "👺", enemies: ["goblin", "goblin"] },
      { name: "Ночной дозор", emoji: "💀", enemies: ["skeleton", "skeleton"] },
      {
        name: "Банда тракта",
        emoji: "🗡️",
        enemies: ["bandit", "bandit", "goblin"],
      },
      {
        name: "Подрывной дозор",
        emoji: "🧨",
        enemies: ["goblin", "sapper"],
      },
    ],
    loot: { gear: 0.35, gem: 0.15, minRarity: "common", highRarity: "rare" },
    shop: { tierBonus: 0, baseRarity: "uncommon", topRarity: "rare" },
    weatherProfile: { weights: { clear: 55, rain: 30, fog: 15 } },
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
    tip: { cls: "z2", label: "🍂 Осенние земли (Ур. 2)", color: "#f0b667" },
    terrainMap: {
      plains: "autumn_plains",
      forest: "autumn_forest",
      mountain: "autumn_mountain",
      swamp: "autumn_swamp",
      peaks: "autumn_peaks",
    },
    poiTerrain: "autumn_plains",
    pools: {
      early: ["boar", "crow", "stag", "bandit", "sapper"],
      late: [
        "boar",
        "crow",
        "stag",
        "leshy",
        "bog_witch",
        "reaver",
        "shaman",
        "ironclad",
      ],
      dungeon: ["leshy", "bog_witch", "reaver", "shaman", "ironclad"],
    },
    tier: { min: 2, max: 3, bonus: 0 },
    ambush: { lateTier: 3, earlyCount: [2, 2], lateCount: [2, 2] },
    dungeonCount: [2, 3],
    patrolLimit: 6,
    towns: { count: 2 },
    patrols: [
      { name: "Гон вепрей", emoji: "🐗", enemies: ["boar", "boar", "crow"] },
      {
        name: "Стая падальщиков",
        emoji: "🦅",
        enemies: ["crow", "crow", "boar"],
      },
      {
        name: "Осенний дозор",
        emoji: "🦌",
        enemies: ["stag", "bandit", "crow"],
      },
      {
        name: "Ковен топей",
        emoji: "🧙‍♀️",
        enemies: ["bog_witch", "leshy", "boar"],
      },
      {
        name: "Отряд мятежников",
        emoji: "🪓",
        enemies: ["reaver", "reaver", "stag"],
      },
      {
        name: "Подрывная шайка",
        emoji: "🧨",
        enemies: ["bandit", "sapper", "crow"],
      },
      {
        name: "Железная фаланга",
        emoji: "🧱",
        enemies: ["ironclad", "shaman", "reaver"],
      },
    ],
    loot: { gear: 0.45, gem: 0.25, minRarity: "uncommon", highRarity: "rare" },
    shop: { tierBonus: 1, baseRarity: "rare", topRarity: "rare" },
    weatherProfile: { weights: { clear: 40, rain: 40, fog: 20 } },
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
    tip: { cls: "z3", label: "⚠️ Проклятые земли (Ур. 3)", color: "#d69bf0" },
    terrainMap: {
      plains: "ash",
      forest: "deadwood",
      mountain: "obsidian",
      swamp: "blight",
      peaks: "obsidian_peaks",
    },
    poiTerrain: "ash",
    pools: {
      early: ["skeleton", "ghoul", "cultist", "wraith", "shaman"],
      late: [
        "ghoul",
        "gargoyle",
        "cultist",
        "wraith",
        "troll",
        "death_knight",
        "ironclad",
      ],
      dungeon: [
        "gargoyle",
        "cultist",
        "troll",
        "death_knight",
        "shaman",
        "ironclad",
      ],
    },
    tier: { min: 3, max: 4, bonus: 1 },
    ambush: { lateTier: 4, earlyCount: [2, 3], lateCount: [2, 3] },
    dungeonCount: [3, 3],
    patrolLimit: 7,
    towns: { count: 1 },
    patrols: [
      {
        name: "Гончие праха",
        emoji: "🧟",
        enemies: ["ghoul", "ghoul", "skeleton"],
      },
      {
        name: "Призрачный патруль",
        emoji: "👻",
        enemies: ["wraith", "cultist", "skeleton"],
      },
      {
        name: "Каменный авангард",
        emoji: "👿",
        enemies: ["gargoyle", "gargoyle", "cultist"],
      },
      {
        name: "Свита Цитадели",
        emoji: "🪖",
        enemies: ["death_knight", "cultist", "ghoul", "skeleton"],
      },
      {
        name: "Бастион праха",
        emoji: "🧱",
        enemies: ["ironclad", "shaman", "cultist"],
      },
    ],
    loot: {
      gear: 0.58,
      gem: 0.35,
      minRarity: "rare",
      highRarity: "epic",
      guaranteedGem: true,
    },
    shop: { tierBonus: 2, baseRarity: "rare", topRarity: "epic" },
    weatherProfile: { weights: { clear: 40, fog: 35, rain: 25 } },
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
    tip: { cls: "z4", label: "❄️ Морозный предел (Ур. 4)", color: "#bfe4ff" },
    terrainMap: {
      plains: "snow_plains",
      forest: "snow_forest",
      mountain: "snow_mountain",
      swamp: "frozen_lake",
      peaks: "snow_peaks",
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
        "frost_priest",
        "frost_guard",
      ],
      dungeon: [
        "frost_golem",
        "cryomancer",
        "draugr_archer",
        "frost_giant",
        "frost_priest",
        "frost_guard",
      ],
    },
    tier: { min: 4, max: 5, bonus: 1 },
    ambush: { lateTier: 5, earlyCount: [2, 3], lateCount: [3, 3] },
    dungeonCount: [3, 3],
    patrolLimit: 8,
    towns: { count: 1, awayFromBoss: 3 },
    patrols: [
      {
        name: "Стая белых волков",
        emoji: "🐺",
        enemies: ["frost_wolf", "frost_wolf", "draugr_archer"],
      },
      {
        name: "Вьюжный ковен",
        emoji: "🧙‍♂️",
        enemies: ["cryomancer", "blizzard_wraith", "frost_wolf"],
      },
      {
        name: "Ледяная фаланга",
        emoji: "🧊",
        enemies: ["frost_golem", "draugr_archer", "cryomancer"],
      },
      {
        name: "Дружина стужи",
        emoji: "👹",
        enemies: ["frost_giant", "frost_golem", "blizzard_wraith"],
      },
      {
        name: "Ледяной заслон",
        emoji: "🛡️",
        enemies: ["frost_guard", "frost_priest", "draugr_archer"],
      },
      {
        name: "Хор вьюги",
        emoji: "❄️",
        enemies: ["frost_priest", "cryomancer", "frost_guard"],
      },
    ],
    loot: {
      gear: 0.7,
      gem: 0.45,
      minRarity: "epic",
      highRarity: "epic",
      guaranteedGem: true,
    },
    shop: { tierBonus: 3, baseRarity: "rare", topRarity: "epic" },
    weatherProfile: { weights: { clear: 35, snow: 45, fog: 20 } },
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

// Единые геттеры настроек лута и лавки зоны — без дублей лестниц редкостей в движке.
export const zoneLoot = (z) =>
  ZONES[z]?.loot ?? {
    gear: 0.3,
    gem: 0.1,
    minRarity: "common",
    highRarity: "rare",
  };
export const zoneShop = (z) =>
  ZONES[z]?.shop ?? {
    tierBonus: 0,
    baseRarity: "uncommon",
    topRarity: "rare",
  };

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
