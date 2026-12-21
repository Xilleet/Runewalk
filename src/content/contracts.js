// ============================================================
// content/contracts.js — квестодатели (пока что это лекари) и шаблоны
// поручений в городах. Новое поручение = одна запись здесь.
//
// Поля шаблона:
//   kind: "hunt"        — победить N врагов в указанной зоне
//         "dungeon"     — зачистить конкретное подземелье 💀
//         "courier"     — доставить снадобья/депешу в другой город за срок
//         "explore_poi" — посетить отмеченное святилище или камень знаний
//   minZone / maxZone — в городах каких зон появляется
//   need     — сколько целей нужно (для hunt)
//   minRarity — минимальная редкость снаряжения в награде
//   rareTool — добавлять ли 🔧 Клещи ювелира в крафт-награду
// ============================================================

export const MAX_ACTIVE_CONTRACTS = 2;

export const QUEST_GIVERS = [
  {
    id: "marta",
    name: "Травница Марта",
    emoji: "🌿",
    line: "В глуши без шатра тяжело, путники. Но если поможете с делом — отблагодарю как следует.",
  },
  {
    id: "sebastian",
    name: "Лекарь Себастьян",
    emoji: "🌿",
    line: "Дороги нынче неспокойные. Возьмётесь за поручение — и лавка, и сумки станут богаче.",
  },
  {
    id: "ilga",
    name: "Знахарка Ильга",
    emoji: "🌿",
    line: "Огонь, сталь и тьма оставляют разные раны. Принесите вести или трофеи — не обижу.",
  },
  {
    id: "orest",
    name: "Брат Орест",
    emoji: "🌿",
    line: "На тропах к Цитадели даже крепкие падают. У нас в обители всегда найдётся работа для смелых.",
  },
];

export const CONTRACT_TEMPLATES = [
  {
    id: "hunt_border",
    kind: "hunt",
    minZone: 1,
    maxZone: 1,
    title: "Очистить пограничный тракт",
    desc: "Стая тварей мешает обозам у города. Разгоните нападающих в Пограничье.",
    need: 4,
    gold: 36,
    xp: 16,
    minRarity: "uncommon",
  },
  {
    id: "herbs_border",
    kind: "hunt",
    minZone: 1,
    maxZone: 1,
    title: "Кровь и коренья для снадобий",
    desc: "Победите тварей в Пограничье, чтобы собрать алхимические припасы.",
    need: 3,
    gold: 28,
    xp: 14,
    minRarity: "uncommon",
  },
  {
    id: "clear_crypt",
    kind: "dungeon",
    minZone: 1,
    maxZone: 3,
    title: "Зачистить логово тьмы",
    desc: "Из ближайшего подземелья расползается нечисть. Убейте стражей (отметка добавится на карту).",
    gold: 50,
    xp: 22,
    rareTool: true,
  },
  {
    id: "urgent_remedy",
    kind: "courier",
    minZone: 1,
    maxZone: 2,
    title: "Срочные снадобья",
    desc: "Доставьте запечатанный ящик лекарств в соседний город, пока настой не испортился.",
    gold: 44,
    xp: 18,
  },
  {
    id: "hunt_autumn",
    kind: "hunt",
    minZone: 2,
    maxZone: 2,
    title: "Укротить осеннюю нечисть",
    desc: "В Осенних землях стало слишком много засад. Победите врагов в этой зоне.",
    need: 5,
    gold: 62,
    xp: 26,
    minRarity: "rare",
    rareTool: true,
  },
  {
    id: "hunt_cursed",
    kind: "hunt",
    minZone: 3,
    maxZone: 3,
    title: "Проредить авангард Лича",
    desc: "Уничтожьте слуг Цитадели в Проклятых землях, чтобы ослабить натиск на город.",
    need: 5,
    gold: 90,
    xp: 36,
    minRarity: "epic",
    rareTool: true,
  },
  {
    id: "shrine_blessing",
    kind: "explore_poi",
    poiType: "shrine",
    minZone: 1,
    maxZone: 4,
    title: "Освятить забытый алтарь",
    desc: "Доберитесь до отмеченного святилища 🗿 и пробудите его древнюю силу.",
    gold: 34,
    xp: 18,
  },
  {
    id: "lore_chronicle",
    kind: "explore_poi",
    poiType: "lore",
    minZone: 1,
    maxZone: 4,
    title: "Переписать руны обелиска",
    desc: "Прочтите письмена на отмеченном Камне знаний 📜 и вернитесь с вестями.",
    gold: 32,
    xp: 20,
  },
  {
    id: "hunt_autumn_pack",
    kind: "hunt",
    minZone: 2,
    maxZone: 2,
    title: "Засады на багровых тропах",
    desc: "Одолейте 4 противников в Осенних землях, чтобы обезопасить караваны.",
    need: 4,
    gold: 54,
    xp: 22,
    minRarity: "rare",
  },
  {
    id: "courier_autumn",
    kind: "courier",
    minZone: 2,
    maxZone: 4,
    title: "Полевая аптечка для заставы",
    desc: "Срочно переправьте редкие настои в другой город.",
    gold: 64,
    xp: 24,
    rareTool: true,
  },
  {
    id: "hunt_cursed_sweep",
    kind: "hunt",
    minZone: 3,
    maxZone: 3,
    title: "Зачистка пепельных рубежей",
    desc: "Уничтожьте 4 врагов в Проклятых землях перед штурмом Цитадели.",
    need: 4,
    gold: 78,
    xp: 30,
    minRarity: "rare",
    rareTool: true,
  },
  {
    id: "dungeon_deep",
    kind: "dungeon",
    minZone: 2,
    maxZone: 4,
    title: "Прорвать подземный бастион",
    desc: "Уничтожьте стражей отмеченного подземелья 💀 в дальних землях.",
    gold: 68,
    xp: 28,
    minRarity: "rare",
    rareTool: true,
  },
];
