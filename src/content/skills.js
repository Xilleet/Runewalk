// ============================================================
// content/skills.js — ЕДИНЫЙ реестр боевых навыков.
//
// Здесь живут все боевые приёмы игры: и героев, и врагов.
//
// Общие поля карточки навыка:
//   name        — название для UI/лога;
//   emoji       — иконка;
//   cd          — кулдаун в ходах (герои; врагам не нужен);
//   needTarget  — герою нужно выбрать цель перед применением;
//   owner       — "hero" | "enemy" | "both" — кто может
//                 использовать приём;
//   tags        - для камней поддержки, от них зависит
//                 с какими навыками камни поддержки работают
//   desc        — описание для тултипов.
//
// Новый навык = одна запись здесь + опционально ветка
// поведения в combat.js. Подключение к врагу/классу —
// по id в enemies.js / classes.js.
// ============================================================

export const SKILLS = {
  // ---------- НАВЫКИ ГЕРОЕВ ----------
  shield_bash: {
    name: "Таран",
    emoji: "🔨",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["melee", "attack", "shift"],
    desc: "Пробивает +1 броню и сбивает Блок; толкает врага в тыл (или сталкивает с уроном и оглушением).",
  },
  bulwark: {
    name: "Оплот",
    emoji: "🧱",
    cd: 3,
    needTarget: false,
    owner: "hero",
    tags: ["guard", "heal", "shift"],
    desc: "Лечит себе 5 + ½ Стойкости, снимает Озноб/Ослабление, даёт защиту ×2, прикрывает весь тыл и +1 ⚡ при ударе.",
  },
  harpoon: {
    name: "Гарпун",
    emoji: "🪝",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["ranged", "attack", "shift", "ignore_cover"],
    desc: "Вытягивает врага из тыла в авангард (меняя местами с прикрывающим); по цели в авангарде +20% урона.",
  },
  snipe: {
    name: "Снайпер",
    emoji: "🎯",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["ranged", "attack", "ignore_def", "ignore_cover"],
    desc: "Точный выстрел (+20% крит), полностью игнорирует броню и прикрытие тыла.",
  },
  chain_bolt: {
    name: "По линии",
    emoji: "⚡",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["magic", "attack", "lightning", "ranged", "ignore_cover"],
    desc: "Поражает цель и соседа по линии (Авангард и Тыл) сквозь прикрытие.",
  },
  frost_bolt: {
    name: "Стужа",
    emoji: "❄️",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["magic", "attack", "cold", "debuff", "ranged"],
    desc: "Ослабляет цель (−40% атаки), тушит огонь и вешает 🥶 Озноб (+20% урона по озябшим; под ⚡ Фокусом 🧊 Замораживает).",
  },
  holy_mend: {
    name: "Свет милости",
    emoji: "✨",
    cd: 3,
    needTarget: false,
    owner: "hero",
    tags: ["magic", "holy", "heal"],
    desc: "Лечит самого раненого союзника (+5 + ½ Разума + 10% макс. ОЗ), тушит огонь и снимает холод/ослабление.",
  },
  smite: {
    name: "Кара",
    emoji: "☀️",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["melee", "attack", "holy", "debuff"],
    desc: "Удар с пробитием брони (+2); +40% урона нежити и ослабление при крите или Фокусе.",
  },
  backstab: {
    name: "Удар в спину",
    emoji: "🗡️",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["melee", "attack", "ignore_cover"],
    desc: "Атака сквозь прикрытие (+20% крит); наносит +35% урона, если цель уже ранена.",
  },
  smoke_step: {
    name: "Отскок в тень",
    emoji: "💨",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["melee", "attack", "debuff", "shift"],
    desc: "Ослабляет цель (−40% след. атаки) и отводит Плута из авангарда в тыл.",
  },
  soul_harvest: {
    name: "Жатва",
    emoji: "🩸",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["magic", "attack", "necrotic", "heal", "ranged", "ignore_cover"],
    desc: "Удар сквозь прикрытие: лечит Некроманта на 50% от урона (100% под ⚡ Фокусом).",
  },
  raise_dead: {
    name: "Поднять павшего",
    emoji: "🪦",
    cd: 3,
    needTarget: false,
    owner: "hero",
    tags: ["magic", "summon", "necrotic"],
    desc: "Поднимает 1 стража (45% ОЗ трупа). Если страж уже жив — лечит его (+30% ОЗ), ставит в блок и даёт +2 урона (до 3 раз).",
  },
  // На будущее: готовый огненный навык (пока никому не назначен; можно отдать магу/пироманту или предмету)
  flame_burst: {
    name: "Огненная вспышка",
    emoji: "🔥",
    cd: 2,
    needTarget: true,
    owner: "hero",
    tags: ["magic", "attack", "fire", "ranged"],
    desc: "Обжигает цель огнём сквозь прикрытие и поджигает клетку под ней.",
  },

  // ---------- НАВЫКИ ОРУЖИЯ (без камней поддержки) ----------
  wpn_riposte: {
    name: "Рипост",
    emoji: "⚔️",
    cd: 3,
    needTarget: false,
    owner: "weapon",
    tags: ["melee", "guard"],
    desc: "Защита ×2 до след. хода и контратака (+25% урона, +25% точн., +1 ⚡ при попадании) на первый удар врага.",
  },
  wpn_cleave_row: {
    name: "Широкий размах",
    emoji: "🪓",
    cd: 4,
    needTarget: true,
    owner: "weapon",
    tags: ["melee", "attack"],
    desc: "Бьёт цель и соседа в том же ряду, сбивая Блок с обоих.",
  },
  wpn_sunder: {
    name: "Раскол брони",
    emoji: "🔨",
    cd: 4,
    needTarget: true,
    owner: "weapon",
    tags: ["melee", "attack", "debuff"],
    desc: "Пробивает +4 брони, сбивает Блок и вешает Раскол (+20% входящего урона до конца раунда).",
  },
  wpn_double_stab: {
    name: "Двойной выпад",
    emoji: "🗡️",
    cd: 3,
    needTarget: true,
    owner: "weapon",
    tags: ["melee", "attack"],
    desc: "2 быстрых удара по 60% урона — дважды срабатывают крит, вампиризм и эффекты камней.",
  },
  wpn_hunters_mark: {
    name: "Метка охотника",
    emoji: "🎯",
    cd: 3,
    needTarget: true,
    owner: "weapon",
    tags: ["ranged", "attack", "debuff", "ignore_cover"],
    desc: "Выстрел сквозь прикрытие (85% урона); вешает Метку (+15% точн., +25% крита отряду до конца раунда).",
  },
  wpn_knockback_bolt: {
    name: "Отбрасывающий болт",
    emoji: "🏹",
    cd: 4,
    needTarget: true,
    owner: "weapon",
    tags: ["ranged", "attack", "shift"],
    desc: "Выстрел (90% урона, +1 пробитие): толкает цель в тыл (или сталкивает с уроном и оглушением); в тылу ослабляет.",
  },
  wpn_arcane_rune: {
    name: "Магическая руна",
    emoji: "✨",
    cd: 4,
    needTarget: false,
    owner: "weapon",
    tags: ["magic"],
    desc: "Даёт защиту ×2 до след. хода и ставит под героем Древнюю руну на 4 х. (+15% крита, +1 ур.); на руне — обновляет и даёт +1 ⚡.",
  },
  wpn_polarity_swap: {
    name: "Смена полярности",
    emoji: "🔄",
    cd: 3,
    needTarget: true,
    owner: "weapon",
    tags: ["magic", "attack", "shift", "ranged", "ignore_cover"],
    desc: "Удар сквозь прикрытие (75% урона) и обмен цели местами с другим врагом (при одиночной цели ослабляет на 1 атаку).",
  },

  // ---------- НАВЫКИ ВРАГОВ ----------
  // Вес в карточке врага — вероятность приёма вместо обычной
  // атаки; остаток (1 − сумма весов) — обычная атака.
  // Поведение — combat.js: executeEnemyTurn.
  guard: {
    name: "Блок",
    emoji: "🛡️",
    owner: "enemy",
    desc: "Уходит в оборону (входящий урон ×0.5) и восстанавливает 2 + ярус ОЗ.",
  },
  heavy: {
    name: "Мощный удар",
    emoji: "💥",
    owner: "enemy",
    desc: "Тяжёлая атака ×1.45 урона по одной цели отряда.",
  },
  aoe: {
    name: "Массовая атака",
    emoji: "☠️",
    owner: "enemy",
    desc: "Бьёт по всему отряду и прикрытым союзникам, урон ×0.65, точность +5%.",
  },
  push: {
    name: "Таран",
    emoji: "🔨",
    owner: "enemy",
    desc: "Толкает героя из Авангарда в Тыл (если Тыл занят — сталкивает обоих с уроном).",
  },
  pull: {
    name: "Рывок",
    emoji: "🪝",
    owner: "enemy",
    desc: "Вытягивает героя из Тыла в Авангард (меняя местами с прикрывающим), срывая укрытие.",
  },
  flank_strike: {
    name: "Удар в тыл",
    emoji: "🗡️",
    owner: "enemy",
    desc: "Атака в обход прикрытия — предпочитает тыловых или раненых бойцов.",
  },
  line: {
    name: "Удар по линии",
    emoji: "⚡",
    owner: "enemy",
    desc: "Поражает сразу и Авангард, и Тыл в одной колонке сквозь прикрытие.",
  },
  ignite: {
    name: "Поджог",
    emoji: "🔥",
    owner: "enemy",
    desc: "Наносит урон и поджигает клетку под целью.",
  },
  curse: {
    name: "Порча",
    emoji: "❄️",
    owner: "enemy",
    desc: "Ослабляет цель: её следующая атака нанесёт на 40% меньше урона.",
  },
  drain_focus: {
    name: "Похищение ясности",
    emoji: "🌀",
    owner: "enemy",
    desc: "Бьёт сквозь прикрытие и сжигает 1 ⚡ Фокуса у героя.",
  },
  stun: {
    name: "Оглушающий удар",
    emoji: "💫",
    owner: "enemy",
    desc: "Удар с 55% шансом оглушить героя на 1 ход.",
  },
  summon: {
    name: "Призыв скелета",
    emoji: "🪦",
    owner: "enemy",
    desc: "Поднимает скелета в свободную клетку (максимум 4 живых врага в бою).",
  },
  row_cleave: {
    name: "Размах по ряду",
    emoji: "🪓",
    owner: "enemy",
    desc: "Бьёт двух соседних бойцов в одном ряду (два в Авангарде или два в Тылу).",
  },
  chill_push: {
    name: "Морозный натиск",
    emoji: "🐺",
    owner: "enemy",
    desc: "Наносит урон, отбрасывает цель в тыл (или сталкивает) и вешает 🥶 Озноб.",
  },
  blizzard_aoe: {
    name: "Снежная буря",
    emoji: "🌨️",
    owner: "enemy",
    desc: "Слабый урон по всему отряду и накладывает 🥶 Озноб.",
  },
  freeze_cast: {
    name: "Ледяная гробница",
    emoji: "🧊",
    owner: "enemy",
    desc: "Бьёт сквозь прикрытие: вешает Озноб или 🧊 Замораживает уже озябшую цель на 1 ход.",
  },
  ice_lance: {
    name: "Ледяное копьё",
    emoji: "🏹",
    owner: "enemy",
    desc: "Пробивает 20% прикрытия тыла; наносит +25% урона по озябшему или замороженному.",
  },
  frost_drain: {
    name: "Вьюжное вытягивание",
    emoji: "🌬️",
    owner: "enemy",
    desc: "Бьёт сквозь прикрытие, снимает 1 ⚡ Фокуса и вешает 🥶 Озноб.",
  },
  bomb_lob: {
    name: "Бросок бомбы",
    emoji: "💣",
    owner: "enemy",
    desc: "Кидает бомбу в зону 2×2: бьёт сквозь прикрытие по двум колонкам и поджигает заросли.",
  },
  heal_ally: {
    name: "Тёмное врачевание",
    emoji: "💚",
    owner: "enemy",
    desc: "Лечит самого раненого союзника (+5 + ярус ОЗ) и снимает с него ослабление и озноб.",
  },
  cover_ally: {
    name: "Оплот стража",
    emoji: "🧱",
    owner: "enemy",
    desc: "Встаёт в авангард перед тыловым союзником и уходит в глухую оборону.",
  },
};

// ============================================================
// Камни поддержки навыков (PoE 2 стиль — вставляются в слоты
// самих навыков: 1 слот с 1 ур., 2-й открывается на 10 ур.).
// Если камней поддержки станет больше — вынесем в content/supports.js.
// ============================================================
export const SUPPORT_GEMS = {
  split: {
    id: "split",
    name: "Расщепление",
    emoji: "🔀",
    minZone: 1,
    requireAny: ["attack"],
    forbidAny: [],
    desc: "Поражает 1 соседнего с целью врага на 50% урона (−10% урона навыка).",
  },
  pierce: {
    id: "pierce",
    name: "Пробивание",
    emoji: "🗡️",
    minZone: 1,
    requireAny: ["attack"],
    forbidAny: ["ignore_def"],
    desc: "Игнорирует прикрытие и +3 брони цели, но −15% урона навыка.",
  },
  echo: {
    id: "echo",
    name: "Эхо",
    emoji: "🔁",
    minZone: 2,
    requireAny: ["magic", "debuff"],
    forbidAny: ["summon"],
    desc: "Повторяет удар/лечение навыка на 45% силы (без повторного сдвига), но перезарядка +1 ход.",
  },
  deep_chill: {
    id: "deep_chill",
    name: "Глубокая стужа",
    emoji: "❄️",
    minZone: 1,
    requireAll: ["magic", "attack"],
    forbidAny: ["fire"],
    desc: "Накладывает 🥶 Озноб; на навыках холода продлевает его до 3 х. и даёт +20% урона по озябшим.",
  },
  ignite_sup: {
    id: "ignite_sup",
    name: "Разгорание",
    emoji: "🔥",
    minZone: 1,
    requireAny: ["attack", "fire"],
    forbidAny: ["cold"],
    desc: "Поджигает клетку под целью 🔥 (−10% урона; с огненным навыком или оружием без штрафа).",
  },
  blood_pact: {
    id: "blood_pact",
    name: "Кровавый договор",
    emoji: "🩸",
    minZone: 2,
    requireAny: ["attack"],
    forbidAny: [],
    desc: "+35% урона навыка, но герой теряет 3 ОЗ при применении (мин. до 1 ОЗ).",
  },
  extend: {
    id: "extend",
    name: "Продление",
    emoji: "⏳",
    minZone: 1,
    requireAny: ["debuff", "cold", "guard"],
    forbidAny: [],
    desc: "Ослабление от навыка длится 2 атаки врага, Озноб +1 ход, а Оплот лечит на +3 ОЗ больше.",
  },
  overlord: {
    id: "overlord",
    name: "Повелитель",
    emoji: "👑",
    minZone: 2,
    requireAny: ["summon", "holy", "guard"],
    forbidAny: [],
    desc: "Слуги +40% ОЗ и +1 защ.; Оплот +3 ОЗ; Свет/Кара +20% силы и +1 ⚡ при спасении (<40% ОЗ) или убийстве.",
  },
  momentum: {
    id: "momentum",
    name: "Импульс",
    emoji: "💨",
    minZone: 1,
    requireAny: ["shift"],
    forbidAny: [],
    desc: "+1 пробитие (у Оплота +3 ОЗ); для Тарана +3 урона столкновения, для Гарпуна +3 на опасной клетке.",
  },
  haste: {
    id: "haste",
    name: "Спешка",
    emoji: "⏱️",
    minZone: 1,
    requireAny: ["attack", "heal", "guard"],
    forbidAny: [],
    desc: "Перезарядка навыка −1 ход (мин. 1), но −15% урона/лечения.",
  },
  clarity: {
    id: "clarity",
    name: "Ясность",
    emoji: "⚡",
    minZone: 2,
    requireAny: ["attack", "magic"],
    forbidAny: [],
    desc: "+1 ⚡ при убийстве или крите навыком, но перезарядка +1 ход.",
  },
  ward: {
    id: "ward",
    name: "Магический барьер",
    emoji: "🛡️",
    minZone: 1,
    requireAny: ["magic"],
    forbidAny: [],
    desc: "После применения магического навыка герой получает защиту (урон ÷2) до след. хода, но перезарядка +1 ход.",
  },
};
