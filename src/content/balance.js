// ============================================================
// content/balance.js — весь игровой баланс и «магические числа»
// в одном месте. Правите баланс — правите только этот файл.
//
// Именованные константы ниже (AP_PER_TURN, BOSS_WARN_TURN, …)
// сохраняют исторические имена, чтобы потребители
// (state.js, game.js, events.js) не менялись.
// ============================================================

export const MAP_RADIUS = 18; // радиус гекс-карты (при 18 maxD обычно ~30–33 гекса)
export const AP_PER_TURN = 4; // ОД на ход
export const VISION_RADIUS = 2; // базовый обзор на карте (ночью — 1)
export const BOSS_WARN_TURN = 42; // на этом ходу Лич обретает полную силу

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

// Собранные с разных модулей коэффициенты (в скобках — откуда)
export const BAL = {
  // --- масштабирование врагов (combat.js: makeEnemy) ---
  enemyScalePerTier: 0.25, // множитель ОЗ/опыта за ярус: 1 + 0.25*(tier-1)
  enemyAccPerTier: 0.018, // прибавка к точности врагов за ярус
  empoweredMult: 1.5, // множитель ОЗ «Пробуждённого» (босс после BOSS_WARN_TURN)
  enemyBaseCrit: 0.06, // базовый шанс крита у врагов

  // --- множители атак (combat.js: performAttack / getIntentPreview / executeEnemyTurn) ---
  critMult: 1.7,
  heavyMult: 1.45,
  aoeMult: 0.65,
  weakenedMult: 0.6, // «Стужа»/трясина: след. атака слабее
  frozenDmgMult: 1.3, // хрупкость: замороженная цель получает +30% урона

  // --- прикрытие тыла (combat.js: getCoverInfo) ---
  coverStrong: 0.5, // урон сквозь сильное прикрытие
  coverWeak: 0.35,

  // --- ночная нежить (combat.js: makeEnemy) ---
  nightUndeadSpd: 1, // +скорости нежити ночью (урон = NIGHT_UNDEAD_BONUS)

  // --- дроп за победу (combat.js: combatRewards) ---
  gearDrop: { 1: 0.35, 2: 0.45, 3: 0.58, 4: 0.7, perEnemy: 0.14, cap: 0.92 },
  gemDrop: { 1: 0.15, 2: 0.25, 3: 0.35, 4: 0.45 },

  // --- финальный бой (game.js: handleArrival "boss") ---
  bossParty: ["frost_golem", "cryomancer", "lich"],

  // --- город (game.js: handleArrival "town") ---
  townTierBonus: { 2: 1, 3: 2, 4: 3 }, // добавка к ярусу товаров лавки по зоне
};
