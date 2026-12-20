// ============================================================
// content/classes.js — классы героев, их скиллы и имена.
// Новый класс = запись CLASSES + карточка скиллов (SKILLS).
// ВАЖНО: поведение скиллов (урон/сдвиги/столкновения) —
// в combat.js: performSkill; здесь только описание и кулдауны.
// Состав стартовой партии — в state.js: newGameState.
// ============================================================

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
    hp: 22,
    primary: "int",
    weaponStats: ["int"],
    front: false,
    strongCover: false,
    stats: { str: 3, agi: 5, int: 9, vit: 4 },
    weapon: "staff",
    armor: "none",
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

export const SKILLS = {
  shield_bash: {
    name: "Таран",
    emoji: "🔨",
    cd: 2,
    needTarget: true,
    desc: "Толкает врага в тыл; если тыл занят — сталкивает обоих с уроном и оглушением.",
  },
  bulwark: {
    name: "Оплот",
    emoji: "🧱",
    cd: 3,
    needTarget: false,
    desc: "Лечит себя, уходит в защиту ×2 и встаёт в авангард перед раненым союзником.",
  },
  harpoon: {
    name: "Гарпун",
    emoji: "🪝",
    cd: 2,
    needTarget: true,
    desc: "Вытягивает врага из тыла в авангард (меняя местами с прикрывающим), срывая укрытие.",
  },
  snipe: {
    name: "Снайпер",
    emoji: "🎯",
    cd: 2,
    needTarget: true,
    desc: "Точный выстрел (+20% крит), полностью игнорирует броню и прикрытие тыла.",
  },
  chain_bolt: {
    name: "По линии",
    emoji: "⚡",
    cd: 2,
    needTarget: true,
    desc: "Поражает цель и соседа по линии (Авангард и Тыл) сквозь прикрытие.",
  },
  frost_bolt: {
    name: "Стужа",
    emoji: "❄️",
    cd: 2,
    needTarget: true,
    desc: "Урон и ослабление цели: её следующая атака нанесёт на 40% меньше урона.",
  },
  holy_mend: {
    name: "Свет милости",
    emoji: "✨",
    cd: 3,
    needTarget: false,
    desc: "Лечит самого раненого живого союзника (+5 + ½ Разума ОЗ) и тушит огонь под ним.",
  },
  smite: {
    name: "Кара",
    emoji: "☀️",
    cd: 2,
    needTarget: true,
    desc: "Удар с пробитием брони (+2); +40% урона нежити и ослабление при крите или Фокусе.",
  },
  backstab: {
    name: "Удар в спину",
    emoji: "🗡️",
    cd: 2,
    needTarget: true,
    desc: "Атака сквозь прикрытие (+20% крит); наносит +35% урона, если цель уже ранена.",
  },
  smoke_step: {
    name: "Отскок в тень",
    emoji: "💨",
    cd: 2,
    needTarget: true,
    desc: "Ослабляет цель (−40% след. атаки) и отводит Плута из авангарда в тыл.",
  },
  soul_harvest: {
    name: "Жатва",
    emoji: "🩸",
    cd: 2,
    needTarget: true,
    desc: "Удар сквозь прикрытие: лечит Некроманта на 50% от урона (100% под ⚡ Фокусом).",
  },
  raise_dead: {
    name: "Поднять павшего",
    emoji: "🪦",
    cd: 3,
    needTarget: false,
    desc: "Оживляет павшего врага (~65% ОЗ) или Костяного стража в Авангард; перетягивает удары (макс. 2 стража).",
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
