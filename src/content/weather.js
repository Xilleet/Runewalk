// ============================================================
// content/weather.js — определения погодных состояний,
// базовых весов и порогов эффектов.
// Новый тип погоды = одна запись в WEATHER (+ при желании
// вес в DEFAULT_WEATHER_WEIGHTS или ZONES[z].weatherProfile).
// ============================================================

export const WEATHER_CONFIG = {
  initialType: "clear",
  initialIntensity: "normal",
  initialTurns: 2,
  // Пороги «влажной низины» для сильного дождя (близко к порогам топей в mapgen.js)
  wetElevMax: 0.48,
  wetMoistMin: 0.62,
  heavyRainChance: 0.45,
};

export const DEFAULT_WEATHER_WEIGHTS = {
  clear: 50,
  rain: 32,
  fog: 18,
};

export const WEATHER = {
  clear: {
    name: "Ясно",
    icon: "☀️",
    duration: [2, 3],
    allowRepeat: false,
    effects: {},
    enterText: {
      default: "☀️ Небо прояснилось.",
    },
  },
  rain: {
    name: "Дождь",
    icon: "🌧️",
    duration: [1, 3],
    allowRepeat: false,
    intensities: ["light", "heavy"],
    effects: {
      heavyWetGroundCost: 1,
      suppressNaturalFire: true,
      lightningBoostLight: 0.85,
      lightningBoostHeavy: 1.0,
      heavyFireTtl: 1,
    },
    enterText: {
      light: "🌦️ Накрапывает мелкий дождь.",
      heavy: "🌧️ Хлынул сильный дождь — низины размывает.",
      default: "🌧️ Начался дождь.",
    },
  },
  fog: {
    name: "Туман",
    icon: "🌫️",
    duration: [1, 2],
    allowRepeat: false,
    effects: {
      visionDelta: -1,
      patrolSenseDelta: -1,
      backlineEvaBonus: 0.12,
    },
    enterText: {
      default: "🌫️ Земли окутал густой туман.",
    },
  },
  snow: {
    name: "Снегопад",
    icon: "❄️",
    duration: [1, 3],
    allowRepeat: false,
    effects: {
      frostBoltChills: true,
      fireTtl: 2,
    },
    enterText: {
      default: "❄️ Поднялся холодный снегопад.",
    },
  },
};
