// ============================================================
// content/classes.js — классы героев и их имена.
// Новый класс = запись CLASSES + карточка приёма в
// content/skills.js (id — в skills: [...]).
// ВАЖНО: поведение скиллов (урон/сдвиги/столкновения) —
// в combat.js: performSkill; здесь только состав.
// Состав стартовой партии — в state.js: newGameState.
// ============================================================

export { SKILLS } from "./skills.js";

// Метаданные характеристик (порядок = порядок на карточках).
export const STAT_META = {
  str: { name: "Сила", icon: "💪" },
  agi: { name: "Ловкость", icon: "🏃" },
  int: { name: "Разум", icon: "🧠" },
  vit: { name: "Стойкость", icon: "❤️" },
};

export const CLASSES = {
  warrior: {
    name: "Рыцарь",
    emoji: "🛡️",
    hp: 36,
    primary: "str",
    weaponStats: ["str"],
    front: true,
    strongCover: true,
    stats: { str: 8, agi: 4, int: 3, vit: 7 },
    weapon: "sword",
    armor: "leather",
    skills: ["shield_bash", "bulwark"],
    desc: "Крепкая сталь и щит. Держит авангард и даёт −50% прикрытие тылу.",
  },
  paladin: {
    name: "Паладин",
    emoji: "⚜️",
    hp: 32,
    primary: "str",
    weaponStats: ["str", "int"],
    front: true,
    strongCover: true,
    stats: { str: 7, agi: 4, int: 6, vit: 7 },
    weapon: "mace",
    armor: "leather",
    skills: ["holy_mend", "smite"],
    desc: "Гибрид Силы и Разума: носит булавы и посохи, лечит отряд и карает нежить.",
  },
  ranger: {
    name: "Следопыт",
    emoji: "🏹",
    hp: 28,
    primary: "agi",
    weaponStats: ["agi"],
    front: false,
    strongCover: false,
    stats: { str: 5, agi: 8, int: 4, vit: 5 },
    weapon: "bow",
    armor: "leather",
    skills: ["harpoon", "snipe"],
    desc: "Меткий стрелок из тыла: вытягивает врагов гарпуном и пробивает броню.",
  },
  rogue: {
    name: "Плут",
    emoji: "🗡️",
    hp: 26,
    primary: "agi",
    weaponStats: ["agi"],
    front: true,
    strongCover: false,
    stats: { str: 4, agi: 9, int: 4, vit: 5 },
    weapon: "dagger",
    armor: "leather",
    skills: ["backstab", "smoke_step"],
    desc: "Быстрый боец Ловкости: добивает раненых сквозь прикрытие и отскакивает в тыл.",
  },
  mage: {
    name: "Чародей",
    emoji: "🔮",
    hp: 28,
    primary: "int",
    weaponStats: ["int"],
    front: false,
    strongCover: false,
    stats: { str: 3, agi: 5, int: 9, vit: 4 },
    weapon: "staff",
    armor: "apprentice_cloak",
    skills: ["chain_bolt", "frost_bolt"],
    desc: "Хрупкий, но испепеляет линию врагов и гасит пламя стужей.",
  },
  necromancer: {
    name: "Некромант",
    emoji: "💀",
    hp: 24,
    primary: "int",
    weaponStats: ["int"],
    front: false,
    strongCover: false,
    stats: { str: 3, agi: 4, int: 9, vit: 5 },
    weapon: "staff",
    armor: "none",
    skills: ["soul_harvest", "raise_dead"],
    desc: "Повелитель нежити: вытягивает жизнь и поднимает павших врагов на сторону отряда.",
  },
};

// Пул имён по классам (state.js: makeHero).
export const HERO_NAMES = {
  warrior: ["Бран", "Кадор", "Ульрик"],
  paladin: ["Роланд", "Селеста", "Тарн"],
  ranger: ["Аэла", "Талин", "Фенна"],
  rogue: ["Векс", "Кира", "Никс"],
  mage: ["Морвен", "Элиас", "Исолда"],
  necromancer: ["Малакор", "Вейра", "Кассиан"],
};

// Базовый максимум Фокуса у героя (state.js: makeHero).
export const BASE_MAX_FOCUS = 3;
