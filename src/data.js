// ============================================================
// data.js — весь игровой контент в одном месте.
// Хотите новый класс, врага, предмет или событие? Добавляйте сюда.
// ============================================================

export const TERRAINS = {
  plains: { name: "Равнина", cost: 1, color: "#46603a", deco: "" },
  forest: { name: "Лес", cost: 1, color: "#2e4c33", deco: "🌲" },
  mountain: { name: "Горы", cost: 2, color: "#66625a", deco: "⛰️" },
  swamp: { name: "Топи", cost: 2, color: "#4c5535", deco: "🍄" },
  water: { name: "Вода", cost: Infinity, color: "#203a55", deco: "" },
};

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

export const HERO_NAMES = {
  warrior: ["Бран", "Кадор", "Ульрик"],
  ranger: ["Аэла", "Талин", "Фенна"],
  mage: ["Морвен", "Элиас", "Исолда"],
};

// Оружие: урон = кубик dmg + бонус floor(профильная_характеристика / 3)
export const RARITIES = {
  common: {
    name: "Обычный",
    color: "#9a937f",
    affixes: 0,
    power: 0,
    priceMult: 1.0,
  },
  uncommon: {
    name: "Добротный",
    color: "#79a862",
    affixes: 1,
    power: 1,
    priceMult: 1.5,
  },
  rare: {
    name: "Редкий",
    color: "#6b93b8",
    affixes: 2,
    power: 2,
    priceMult: 2.3,
  },
  epic: {
    name: "Эпический",
    color: "#a98be8",
    affixes: 2,
    power: 3,
    priceMult: 3.4,
  },
  legendary: {
    name: "Легендарный",
    color: "#f2c96b",
    affixes: 0,
    power: 4,
    priceMult: 5.0,
  },
};

// Оружие: урон = кубик dmg + бонус floor(профильная_характеристика / 3)
export const WEAPONS = {
  rusty: {
    slot: "weapon",
    rarity: "common",
    name: "Ржавый меч",
    emoji: "🗡️",
    dmg: [1, 4],
    stat: "str",
    price: 12,
  },
  sword: {
    slot: "weapon",
    rarity: "common",
    name: "Меч",
    emoji: "⚔️",
    dmg: [1, 6],
    stat: "str",
    price: 35,
  },
  axe: {
    slot: "weapon",
    rarity: "uncommon",
    name: "Боевой топор",
    emoji: "🪓",
    dmg: [2, 7],
    stat: "str",
    cleave: 0.4,
    price: 55,
  },
  mace: {
    slot: "weapon",
    rarity: "uncommon",
    name: "Булава",
    emoji: "🔨",
    dmg: [1, 7],
    stat: "str",
    pierce: 1,
    price: 50,
  },
  greatsword: {
    slot: "weapon",
    rarity: "rare",
    name: "Двуручный меч",
    emoji: "⚔️",
    dmg: [2, 8],
    stat: "str",
    price: 80,
  },
  bow: {
    slot: "weapon",
    rarity: "common",
    name: "Короткий лук",
    emoji: "🏹",
    dmg: [1, 6],
    stat: "agi",
    price: 35,
  },
  dagger: {
    slot: "weapon",
    rarity: "uncommon",
    name: "Кинжал убийцы",
    emoji: "🗡️",
    dmg: [1, 5],
    stat: "agi",
    crit: 0.14,
    price: 48,
  },
  crossbow: {
    slot: "weapon",
    rarity: "uncommon",
    name: "Арбалет",
    emoji: "🏹",
    dmg: [2, 6],
    stat: "agi",
    pierce: 2,
    price: 62,
  },
  longbow: {
    slot: "weapon",
    rarity: "rare",
    name: "Длинный лук",
    emoji: "🏹",
    dmg: [2, 7],
    stat: "agi",
    crit: 0.08,
    price: 80,
  },
  staff: {
    slot: "weapon",
    rarity: "common",
    name: "Посох ученика",
    emoji: "🪄",
    dmg: [1, 6],
    stat: "int",
    price: 35,
  },
  wand: {
    slot: "weapon",
    rarity: "uncommon",
    name: "Жезл искр",
    emoji: "⚡",
    dmg: [1, 6],
    stat: "int",
    cleave: 0.45,
    price: 58,
  },
  stormstaff: {
    slot: "weapon",
    rarity: "rare",
    name: "Посох бури",
    emoji: "🪄",
    dmg: [2, 8],
    stat: "int",
    cleave: 0.35,
    price: 85,
  },
};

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
};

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
};

export const AFFIXES = [
  {
    prefix: "Вампирский",
    suffix: "крови",
    slots: ["weapon"],
    bonus: { lifesteal: 0.25 },
  },
  {
    prefix: "Смертоносный",
    suffix: "казни",
    slots: ["weapon", "trinket"],
    bonus: { crit: 0.09, dmgBonus: 1 },
  },
  {
    prefix: "Бронебойный",
    suffix: "пробития",
    slots: ["weapon"],
    bonus: { pierce: 2 },
  },
  {
    prefix: "Громовой",
    suffix: "бури",
    slots: ["weapon"],
    bonus: { stun: 0.25 },
  },
  {
    prefix: "Вихревой",
    suffix: "волны",
    slots: ["weapon"],
    bonus: { cleave: 0.45 },
  },
  {
    prefix: "Меткий",
    suffix: "сокола",
    slots: ["weapon", "trinket"],
    bonus: { acc: 0.1 },
  },
  {
    prefix: "Шипастый",
    suffix: "шипов",
    slots: ["armor", "trinket"],
    bonus: { thorns: 2 },
  },
  {
    prefix: "Призрачный",
    suffix: "тени",
    slots: ["armor", "trinket"],
    bonus: { eva: 0.08 },
  },
  {
    prefix: "Живучий",
    suffix: "стойкости",
    slots: ["armor", "trinket"],
    bonus: { hpBonus: 5, regen: 2 },
  },
  {
    prefix: "Алчный",
    suffix: "удачи",
    slots: ["trinket", "armor"],
    bonus: { goldBonus: 0.25 },
  },
  {
    prefix: "Могучий",
    suffix: "титана",
    bonus: { stats: { str: 1 }, dmgBonus: 1 },
  },
  {
    prefix: "Стремительный",
    suffix: "ветра",
    bonus: { stats: { agi: 1 }, eva: 0.03 },
  },
  {
    prefix: "Мудрый",
    suffix: "арканы",
    bonus: { stats: { int: 1 }, crit: 0.04 },
  },
  {
    prefix: "Закалённый",
    suffix: "скалы",
    bonus: { stats: { vit: 1 }, hpBonus: 4 },
  },
];

export const UNIQUES = [
  {
    slot: "weapon",
    rarity: "legendary",
    name: "Клинок Рассвета",
    emoji: "🌟",
    dmg: [4, 10],
    stat: "str",
    pierce: 2,
    lifesteal: 0.25,
    crit: 0.1,
    price: 220,
  },
  {
    slot: "weapon",
    rarity: "legendary",
    name: "Лук Призрачной Луны",
    emoji: "🌙",
    dmg: [3, 9],
    stat: "agi",
    crit: 0.2,
    acc: 0.15,
    stun: 0.25,
    price: 220,
  },
  {
    slot: "weapon",
    rarity: "legendary",
    name: "Скипетр Архимага",
    emoji: "🔮",
    dmg: [3, 9],
    stat: "int",
    cleave: 0.7,
    stats: { int: 2 },
    price: 230,
  },
  {
    slot: "armor",
    rarity: "legendary",
    name: "Эгида Короля",
    emoji: "👑",
    def: 5,
    hpBonus: 12,
    thorns: 3,
    regen: 3,
    price: 240,
  },
  {
    slot: "trinket",
    rarity: "legendary",
    name: "Печать Лича",
    emoji: "💀",
    lifesteal: 0.2,
    dmgBonus: 2,
    crit: 0.12,
    stats: { int: 2, str: 1 },
    price: 250,
  },
  {
    slot: "trinket",
    rarity: "legendary",
    name: "Сердце Горы",
    emoji: "💎",
    def: 2,
    hpBonus: 10,
    regen: 4,
    stats: { vit: 2 },
    price: 240,
  },
];

export const CONSUMABLES = {
  potion: {
    name: "Зелье лечения",
    emoji: "🧪",
    kind: "heal",
    heal: 15,
    price: 12,
    desc: "+15 ОЗ герою",
  },
  elixir: {
    name: "Большое зелье",
    emoji: "⚗️",
    kind: "heal",
    heal: 35,
    price: 30,
    desc: "+35 ОЗ герою",
  },
  bomb: {
    name: "Алхимическая бомба",
    emoji: "💣",
    kind: "bomb",
    dmg: [9, 14],
    price: 22,
    desc: "В бою: 9–14 урона всем врагам",
  },
  tonic: {
    name: "Тоник бодрости",
    emoji: "⚡",
    kind: "ap",
    ap: 2,
    price: 18,
    desc: "В пути: +2 ОД на этот ход",
  },
  scroll_map: {
    name: "Свиток орла",
    emoji: "🦅",
    kind: "vision",
    radius: 4,
    price: 16,
    desc: "В пути: открывает карту на 4 гекса",
  },
};

// Враги. tier — ярус сложности (растёт с ходами).
export const ENEMIES = {
  rat: {
    name: "Гигантская крыса",
    emoji: "🐀",
    hp: 9,
    dmg: [1, 3],
    bonus: 1,
    def: 0,
    acc: 0.65,
    eva: 0.1,
    spd: 6,
    xp: 4,
    gold: 2,
    tier: 1,
  },
  wolf: {
    name: "Волк",
    emoji: "🐺",
    hp: 12,
    dmg: [1, 4],
    bonus: 1,
    def: 0,
    acc: 0.7,
    eva: 0.12,
    spd: 7,
    xp: 6,
    gold: 3,
    tier: 1,
  },
  goblin: {
    name: "Гоблин",
    emoji: "👺",
    hp: 14,
    dmg: [1, 5],
    bonus: 1,
    def: 1,
    acc: 0.68,
    eva: 0.1,
    spd: 5,
    xp: 7,
    gold: 7,
    tier: 1,
  },
  spider: {
    name: "Паук-ткач",
    emoji: "🕷️",
    hp: 16,
    dmg: [1, 5],
    bonus: 2,
    def: 0,
    acc: 0.72,
    eva: 0.15,
    spd: 6,
    xp: 9,
    gold: 5,
    tier: 2,
  },
  skeleton: {
    name: "Скелет",
    emoji: "💀",
    hp: 18,
    dmg: [1, 6],
    bonus: 2,
    def: 1,
    acc: 0.7,
    eva: 0.05,
    spd: 4,
    xp: 11,
    gold: 8,
    tier: 2,
  },
  bandit: {
    name: "Разбойник",
    emoji: "🗡️",
    hp: 20,
    dmg: [1, 6],
    bonus: 2,
    def: 1,
    acc: 0.75,
    eva: 0.12,
    spd: 6,
    xp: 12,
    gold: 14,
    tier: 2,
  },
  wraith: {
    name: "Призрак",
    emoji: "👻",
    hp: 22,
    dmg: [1, 8],
    bonus: 3,
    def: 0,
    acc: 0.8,
    eva: 0.2,
    spd: 8,
    xp: 18,
    gold: 15,
    tier: 3,
  },
  troll: {
    name: "Пещерный тролль",
    emoji: "🧌",
    hp: 30,
    dmg: [2, 7],
    bonus: 3,
    def: 2,
    acc: 0.7,
    eva: 0.02,
    spd: 3,
    xp: 20,
    gold: 18,
    tier: 3,
  },
  lich: {
    name: "Лич-Король",
    emoji: "👑",
    hp: 60,
    dmg: [2, 9],
    bonus: 4,
    def: 2,
    acc: 0.82,
    eva: 0.1,
    spd: 6,
    xp: 100,
    gold: 200,
    tier: 9,
  },
};

export const AMBUSH_POOLS = {
  1: ["rat", "wolf", "goblin"],
  2: ["wolf", "spider", "skeleton", "bandit"],
  3: ["skeleton", "bandit", "wraith", "troll"],
};

// Кубиковые события (фирменная механика FTK): бросаем `dice` кубов d6,
// каждый куб успешен при значении <= порога, зависящего от характеристики.
// Нужно >= need успехов.
export const DICE_EVENTS = [
  {
    id: "bridge",
    title: "Ветхий мост",
    stat: "agi",
    dice: 5,
    need: 3,
    text: "Через ущелье перекинут мост из гнилых досок. Пройти можно лишь по одной скользкой балке.",
    success: { gold: 15, xp: 6 },
    successText:
      "Отряд перебирается на ту сторону. Под мостом блестит чей-то оброненный кошель.",
    fail: { hpEach: 4 },
    failText:
      "Доски ломаются — герои с грохотом проваливаются в овраг и карабкаются обратно, ободранные и злые.",
  },
  {
    id: "boulder",
    title: "Валун на тропе",
    stat: "str",
    dice: 5,
    need: 3,
    text: "Тропу перегородил огромный валун. Под ним виднеется край старого сундучка. Сдвинуть камень — задача для сильных рук.",
    success: { xp: 8 },
    successText:
      "Камень сдвинут! Сундучок пуст, но сама победа над скалой закалила отряд.",
    fail: { hpEach: 5 },
    failText:
      "Валун срывается и катится по склону, задевая героев. Синяки будут цвести неделю.",
  },
  {
    id: "riddle",
    title: "Каменный страж",
    stat: "int",
    dice: 5,
    need: 3,
    text: "Ожившая статуя преграждает путь и загадывает загадку на забытом языке. Ответ неверный — кулаки каменные.",
    success: { item: "potion", xp: 8 },
    successText:
      "Страж удовлетворённо кивает и вручает флакон из ниши в постаменте.",
    fail: { hpEach: 4 },
    failText:
      "Статуя не впечатлена рифмой «кровь — морковь» и раздаёт подзатыльники.",
  },
  {
    id: "miasma",
    title: "Ядовитый туман",
    stat: "vit",
    dice: 5,
    need: 3,
    text: "Лощину затягивает зелёная дымка. В её глубине видны останки телеги с поклажей. Пройти насквозь сможет лишь выносливый.",
    success: { gold: 12 },
    successText:
      "Задержав дыхание, отряд пересекает туман и снимает кошель с возницы. Ему он уже не нужен.",
    fail: { hpEach: 6 },
    failText:
      "Туман обжигает лёгкие. Отряд выбирается назад, кашляя и проклиная всё на свете.",
  },
  {
    id: "cart",
    title: "Заброшенная повозка",
    stat: "agi",
    dice: 5,
    need: 3,
    text: "На обочине стоит повозка, накрытая холстом. Из-под ткани доносится тихое тиканье. Ловушка? Или подарок судьбы?",
    success: { gold: 22 },
    successText:
      "Ловкие пальцы обезвреживают пружинный механизм. Под холстом — купеческая выручка!",
    fail: { hpEach: 5 },
    failText:
      "Щелчок — и рой стальных игл! Повозка была припрятана разбойниками не просто так.",
  },
  {
    id: "stranger",
    title: "Странник у костра",
    stat: "int",
    dice: 5,
    need: 3,
    text: "У костра сидит старик в лохмотьях и предлагает сыграть в загадки на интерес. Глаза его поблёскивают слишком мудро.",
    success: { xp: 10 },
    successText:
      "Старик смеётся, признаёт поражение и делится вековой мудростью. Отряд многому научился.",
    fail: { gold: 10 },
    failText:
      "Старик оказывается плутом первой руки: пока герои чесали репу, он облегчил их кошель.",
  },
];

export const TOWN_NAMES = ["Брантфорд", "Ольхольм", "Вейлмур", "Тихая Гавань"];

export const LORE_TEXTS = [
  "Письмена гласят: «Корона пожирает того, кто её носит. Лич был королём прежде, чем стал тенью».",
  "Камень хранит карту звёзд. Отряд чувствует, как древние знания оседают в памяти.",
  "«Тьма боится не стали, а тех, кто идёт рядом», — выцарапано на камне.",
  "Барельеф изображает трёх путников у врат цитадели. Очень знакомые силуэты…",
];

export const NIGHT_FLAVOR = [
  "Вдалеке воют волки. Костёр потрескивает.",
  "Над лесом поднимается бледная луна.",
  "Ветер доносит запах гари со стороны цитадели.",
  "Кто-то видел огни на горизонте. Или показалось.",
  "Ночь тиха. Слишком тиха.",
];

export const BOSS_WARN_TURN = 30; // на этом ходу Лич обретает полную силу

// Время суток: 1 ход = 3 часа, старт в 08:00, полные сутки = 8 ходов
export const TIME_META = {
  day: { name: "День", icon: "☀️" },
  dawn: { name: "Рассвет", icon: "🌅" },
  dusk: { name: "Закат", icon: "🌇" },
  night: { name: "Ночь", icon: "🌙" },
};
export const HOURS_PER_TURN = 3;
export const START_HOUR = 8;
export const NIGHT_UNDEAD_BONUS = 2; // бонус урона нежити ночью
export const NIGHT_AMBUSH_BONUS = 0.08;
