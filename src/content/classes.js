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
    stats: { str: 8, agi: 4, int: 3, vit: 7 },
    weapon: "sword",
    armor: "leather",
    skills: ["shield_bash", "bulwark"],
    desc: "Крепкая сталь и щит. Держит строй.",
  },
  ranger: {
    name: "Следопыт",
    emoji: "🏹",
    hp: 28,
    primary: "agi",
    stats: { str: 5, agi: 8, int: 4, vit: 5 },
    weapon: "bow",
    armor: "leather",
    skills: ["harpoon", "snipe"],
    desc: "Меткий глаз и лёгкая поступь.",
  },
  mage: {
    name: "Чародей",
    emoji: "🔮",
    hp: 22,
    primary: "int",
    stats: { str: 3, agi: 5, int: 9, vit: 4 },
    weapon: "staff",
    armor: "none",
    skills: ["chain_bolt", "frost_bolt"],
    desc: "Хрупкий, но испепеляет разумом.",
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
    desc: "Поражает цель и соседа по колонке (и авангард, и тыл) сквозь прикрытие.",
  },
  frost_bolt: {
    name: "Стужа",
    emoji: "❄️",
    cd: 2,
    needTarget: true,
    desc: "Урон и ослабление цели: её следующая атака нанесёт на 40% меньше урона.",
  },
};

// Пул имён по классам (state.js: makeHero).
export const HERO_NAMES = {
  warrior: ["Бран", "Кадор", "Ульрик"],
  ranger: ["Аэла", "Талин", "Фенна"],
  mage: ["Морвен", "Элиас", "Исолда"],
};

// Базовый максимум Фокуса у героя (state.js: makeHero).
export const BASE_MAX_FOCUS = 3;
