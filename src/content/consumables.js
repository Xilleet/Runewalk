// ============================================================
// content/consumables.js — расходники. Новый предмет = одна
// запись; поведение определяется полем kind (game.js):
//   heal — лечение (поле heal);
//   bomb — урон всем врагам в бою (dmg [min,max]);
//   ap   — +ОД на ход в пути (ap);
//   vision — раскрыть карту (radius);
//   focus — +Фокус герою (focus);
//   tool — предмет-инструмент без прямого использования
//          (extractor: вынуть камень целым в Кузнице).
// ============================================================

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
  focus_crystal: {
    name: "Кристалл фокуса",
    emoji: "💠",
    kind: "focus",
    focus: 2,
    price: 22,
    desc: "+2 Фокуса герою",
  },
  extractor: {
    name: "Клещи ювелира",
    emoji: "🔧",
    kind: "tool",
    price: 55,
    desc: "В Кузнице: достаёт 1 вставленный камень целым",
  },
};
