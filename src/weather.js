// ============================================================
// weather.js — чистая логика погоды (без DOM, UI и render).
// Детерминирована по seed + номер хода: основной state.rng
// НЕ расходуется, поэтому последовательности боёв/лута не сдвигаются.
// ============================================================

import { makeRng } from "./rng.js";
import {
  WEATHER,
  WEATHER_CONFIG,
  DEFAULT_WEATHER_WEIGHTS,
  ZONES,
  TERRAINS,
} from "./data.js";

export function createInitialWeather() {
  return {
    type: WEATHER_CONFIG.initialType,
    intensity: WEATHER_CONFIG.initialIntensity,
    turnsLeft: WEATHER_CONFIG.initialTurns,
  };
}

export function normalizeWeather(raw) {
  if (!raw || typeof raw !== "object" || !WEATHER[raw.type]) {
    return createInitialWeather();
  }
  const def = WEATHER[raw.type];
  const intensity =
    def.intensities && def.intensities.includes(raw.intensity)
      ? raw.intensity
      : "normal";
  const turnsLeft =
    typeof raw.turnsLeft === "number" &&
    Number.isFinite(raw.turnsLeft) &&
    raw.turnsLeft >= 1
      ? Math.floor(raw.turnsLeft)
      : def.duration[0];
  return { type: raw.type, intensity, turnsLeft };
}

function getZoneWeights(zone) {
  const custom = ZONES[zone]?.weatherProfile?.weights;
  if (custom && Object.keys(custom).length) return custom;
  return DEFAULT_WEATHER_WEIGHTS;
}

function pickWeightedWeather(rng, weights, currentType) {
  const entries = Object.entries(weights).filter(
    ([type, w]) => WEATHER[type] && typeof w === "number" && w > 0,
  );
  if (!entries.length) return "clear";
  const noRepeat = entries.filter(
    ([type]) => type !== currentType || WEATHER[type].allowRepeat,
  );
  const pool = noRepeat.length ? noRepeat : entries;
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [type, w] of pool) {
    r -= w;
    if (r <= 0) return type;
  }
  return pool[pool.length - 1][0];
}

// Вызывается ровно один раз в Game.endTurn().
// Возвращает { changed, weather, text, tone } — запись в хронику делает caller.
export function advanceWeather(state) {
  state.weather = normalizeWeather(state.weather);
  const cur = state.weather;
  cur.turnsLeft--;
  if (cur.turnsLeft > 0) {
    return { changed: false, weather: cur, text: null, tone: null };
  }

  const wrng = makeRng(`${state.seed}:weather:${state.turn}`);
  const cell = state.map?.cells?.get(`${state.pos.q},${state.pos.r}`);
  const zone = cell?.zone || 1;
  const weights = getZoneWeights(zone);
  const nextType = pickWeightedWeather(wrng, weights, cur.type);
  const def = WEATHER[nextType];
  const nextIntensity =
    nextType === "rain"
      ? wrng.chance(WEATHER_CONFIG.heavyRainChance)
        ? "heavy"
        : "light"
      : "normal";
  const nextTurns = wrng.int(def.duration[0], def.duration[1]);

  state.weather = {
    type: nextType,
    intensity: nextIntensity,
    turnsLeft: nextTurns,
  };
  const text =
    def.enterText?.[nextIntensity] ||
    def.enterText?.default ||
    `${def.icon} Погода изменилась: ${def.name}.`;
  return {
    changed: true,
    weather: state.weather,
    text,
    tone: "system",
  };
}

export function getWeatherMovementModifier(state, cell) {
  if (!cell || !state?.weather) return 0;
  const w = state.weather;
  const def = WEATHER[w.type];
  if (!def?.effects?.heavyWetGroundCost || w.intensity !== "heavy") return 0;
  if (typeof cell.elev !== "number" || typeof cell.moist !== "number") return 0;
  if (
    cell.elev < WEATHER_CONFIG.wetElevMax &&
    cell.moist > WEATHER_CONFIG.wetMoistMin
  ) {
    return def.effects.heavyWetGroundCost;
  }
  return 0;
}

// Единая стоимость перехода для getReachable() и tryMoveTo().
const SWAMP_TERRAINS = new Set(["swamp", "autumn_swamp", "blight"]);

export function getMovementCost(state, cell) {
  if (!cell) return Infinity;
  let base = TERRAINS[cell.terrain]?.cost;
  if (base === undefined || base === Infinity) return Infinity;
  const hasPathfinder = (state?.party || []).some(
    (h) => h.hp > 0 && Array.isArray(h.perks) && h.perks.includes("pathfinder"),
  );
  if (hasPathfinder && SWAMP_TERRAINS.has(cell.terrain)) base = 1;
  const wMod = hasPathfinder ? 0 : getWeatherMovementModifier(state, cell);
  return base + wMod;
}

// Подписанная поправка к радиусу обзора (например, −1 в туман).
export function getWeatherVisionModifier(state) {
  const w = state?.weather;
  if (!w) return 0;
  return WEATHER[w.type]?.effects?.visionDelta || 0;
}

// Снимок наружной погоды для старта боя (подземелья и босс по умолчанию игнорируют погоду).
export function getWeatherCombatSnapshot(state, opts = {}) {
  if (opts.boss || opts.dungeonKey) return null;
  const w = normalizeWeather(state?.weather);
  const def = WEATHER[w.type];
  const fx = def?.effects || {};
  const isHeavyRain = w.type === "rain" && w.intensity === "heavy";
  return {
    type: w.type,
    intensity: w.intensity,
    suppressNaturalFire: !!(fx.suppressNaturalFire && isHeavyRain),
    fireTtl: isHeavyRain && fx.heavyFireTtl ? fx.heavyFireTtl : fx.fireTtl || 3,
    backlineEvaBonus: fx.backlineEvaBonus || 0,
    lightningMult:
      w.type === "rain"
        ? isHeavyRain
          ? fx.lightningBoostHeavy || 1.0
          : fx.lightningBoostLight || 0.85
        : null,
    frostBoltChills: !!fx.frostBoltChills,
  };
}

export function getWeatherDescription(weather) {
  const w = normalizeWeather(weather);
  const def = WEATHER[w.type];
  const isHeavyRain = w.type === "rain" && w.intensity === "heavy";
  const isLightRain = w.type === "rain" && w.intensity === "light";
  const label = isHeavyRain
    ? "Сильный дождь"
    : isLightRain
      ? "Лёгкий дождь"
      : def.name;
  const icon = isLightRain ? "🌦️" : def.icon;
  const effects = [];
  if (isHeavyRain && def.effects.heavyWetGroundCost) {
    effects.push(
      `Влажные низины требуют +${def.effects.heavyWetGroundCost} ОД.`,
    );
  }
  if (w.type === "rain") {
    const lPct = Math.round(
      ((isHeavyRain
        ? def.effects.lightningBoostHeavy
        : def.effects.lightningBoostLight) || 0.85) * 100,
    );
    effects.push(`⚡ «По линии» бьёт на ${lPct}% урона по второй цели.`);
  }
  if (isHeavyRain && def.effects.suppressNaturalFire) {
    effects.push(
      "В бою нет природного огня, а новый пожар гаснет через 1 ход и не зажигает заросли.",
    );
  }
  if (def.effects.visionDelta) {
    effects.push(
      `Обзор отряда и чутье патрулей снижены на ${Math.abs(def.effects.visionDelta)} гекс.`,
    );
  }
  if (def.effects.backlineEvaBonus) {
    effects.push(
      `В открытом бою тыл получает +${Math.round(def.effects.backlineEvaBonus * 100)}% уклонения.`,
    );
  }
  if (def.effects.frostBoltChills) {
    effects.push(
      "❄️ «Стужа» дополнительно вешает 🥶 Озноб; пожар гаснет за 2 хода.",
    );
  }
  return {
    type: w.type,
    intensity: w.intensity,
    turnsLeft: w.turnsLeft,
    icon,
    label,
    effects,
  };
}
