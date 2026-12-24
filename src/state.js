// ============================================================
// state.js — создание/сериализация состояния игры, герои, опыт.
// Состояние — простые данные (Map клеток сериализуется в массив).
// ============================================================

import { makeRng } from "./rng.js";
import { hexKey, hexDist } from "./hex.js";
import {
  CLASSES,
  HERO_NAMES,
  HOURS_PER_TURN,
  START_HOUR,
  BOSS_WARN_TURN,
  BASE_MAX_FOCUS,
  MAP_RADIUS,
  AP_PER_TURN,
  VISION_RADIUS,
  STAT_META,
  PERKS,
  CLASS_PERKS,
  isPerkLevel,
  rollHeroTraits,
} from "./data.js";
import { sfx } from "./sfx.js";
import { syncLootUid } from "./loot.js";
import { generateMap } from "./mapgen.js";
import {
  createInitialWeather,
  normalizeWeather,
  getWeatherVisionModifier,
} from "./weather.js";
import { SAVE_KEY, SAVE_VERSION, MIN_SAVE_VERSION } from "./version.js";

export { SAVE_KEY };

export { AP_PER_TURN, VISION_RADIUS };

export function currentHour(state) {
  return (START_HOUR + (state.turn - 1) * HOURS_PER_TURN) % 24;
}

export function dayPhase(state) {
  const h = currentHour(state);
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 17) return "day";
  if (h >= 17 && h < 20) return "dusk";
  return "night";
}

export function isNight(state) {
  return dayPhase(state) === "night";
}

export function bossWakeTurn(state) {
  return BOSS_WARN_TURN + (state?.lichDelay || 0);
}

export function visionRadius(state) {
  const hasLight = (state.party || []).some(
    (h) =>
      h.hp > 0 && Array.isArray(h.perks) && h.perks.includes("lightbearer"),
  );
  const hasScout = (state.party || []).some(
    (h) =>
      h.hp > 0 && Array.isArray(h.traits) && h.traits.includes("scout_eye"),
  );
  const base =
    (isNight(state) && !hasLight ? 1 : VISION_RADIUS) + (hasScout ? 1 : 0);
  return Math.max(1, base + getWeatherVisionModifier(state));
}

export function makeHero(
  classId,
  rng,
  idx,
  level = 1,
  forcedName = null,
  forcedTraits = null,
) {
  const cls = CLASSES[classId];
  const traits = Array.isArray(forcedTraits)
    ? [...forcedTraits]
    : rollHeroTraits(rng?.seed || "hero", "h" + idx);
  const startHp = Math.max(
    10,
    cls.hp +
      (traits.includes("ascetic") ? 4 : 0) -
      (traits.includes("cursed_blood") ? 4 : 0) -
      (traits.includes("bookworm") ? 4 : 0) -
      (traits.includes("scout_eye") ? 3 : 0),
  );
  const startFocus = Math.max(
    1,
    BASE_MAX_FOCUS +
      (traits.includes("stoic") ? 1 : 0) -
      (traits.includes("impetuous") ? 1 : 0),
  );
  const hero = {
    id: "h" + idx,
    classId,
    name: forcedName || rng.pick(HERO_NAMES[classId]),
    emoji: cls.emoji,
    level: 1,
    xp: 0,
    hp: startHp,
    maxHp: startHp,
    focus: startFocus,
    maxFocus: startFocus,
    stats: { ...cls.stats },
    weapon: cls.weapon,
    armor: cls.armor,
    trinket: null,
    supports: {},
    perks: [],
    pendingLevelUps: [],
    traits,
    defending: false,
  };
  for (let lv = 1; lv < level; lv++) {
    hero.level++;
    const hpGain = 4 + Math.floor(hero.stats.vit / 3);
    hero.maxHp += hpGain;
    hero.hp = hero.maxHp;
    hero.pendingLevelUps.push(hero.level);
  }
  return hero;
}

export function newGameState(
  seedStr,
  partyClasses = ["warrior", "ranger", "mage"],
) {
  const rng = makeRng(seedStr);
  const map = generateMap(rng, MAP_RADIUS);
  const picked = Array.isArray(partyClasses)
    ? partyClasses.filter((id, i, arr) => CLASSES[id] && arr.indexOf(id) === i)
    : [];
  const finalClasses =
    picked.length >= 1 && picked.length <= 3
      ? picked
      : ["warrior", "ranger", "mage"];
  const party = finalClasses.map((c, i) => makeHero(c, rng, i));
  const state = {
    version: SAVE_VERSION,
    seed: String(seedStr),
    rng,
    map,
    party,
    pos: { ...map.start },
    ap: AP_PER_TURN,
    turn: 1,
    gold: 60,
    shards: 0,
    gems: ["ruby"],
    supportGems: [],
    bag: {
      potion: 3,
      elixir: 0,
      bomb: 1,
      tonic: 0,
      scroll_map: 0,
      focus_crystal: 1,
      tent: 0,
      extractor: 0,
      warm_brew: 0,
      salamander_salve: 0,
      clarity_tea: 0,
      holy_oil: 0,
    },
    stash: [],
    contracts: [],
    patrols: [],
    phase: "explore", // explore | combat | event | town | over | won
    combat: null,
    pendingEvent: null,
    townKey: null,
    threat: 0,
    weather: createInitialWeather(),
    bossEmpowered: false,
    lichDelay: 0,
    lichWeakened: 0,
    dungeonRun: null,
    bossRun: null,
    enteredZones: new Set(),
    log: [],
    stats: { kills: 0, steps: 0, events: 0 },
  };
  revealAround(state);
  return state;
}

export function revealAround(state) {
  const { cells } = state.map;
  const radius = visionRadius(state);
  for (const c of cells.values()) {
    if (hexDist(c.q, c.r, state.pos.q, state.pos.r) <= radius) c.seen = true;
  }
}

export function cellAt(state, q, r) {
  return state.map.cells.get(hexKey(q, r)) || null;
}

export function partyAlive(state) {
  return state.party.some((h) => h.hp > 0);
}

export function xpNext(level) {
  return Math.round(30 * Math.pow(level, 1.35));
}

export function gainXp(state, hero, amount) {
  const effXp =
    Array.isArray(hero.traits) && hero.traits.includes("bookworm")
      ? Math.round(amount * 1.2)
      : amount;
  hero.xp += effXp;
  if (!Array.isArray(hero.pendingLevelUps)) hero.pendingLevelUps = [];
  if (!Array.isArray(hero.perks)) hero.perks = [];
  let ups = 0;
  while (hero.xp >= xpNext(hero.level)) {
    hero.xp -= xpNext(hero.level);
    hero.level++;
    ups++;
    const wasDown = hero.hp <= 0;
    const hpGain = 4 + Math.floor(hero.stats.vit / 3);
    hero.maxHp += hpGain;
    // «Второе дыхание»: левел-ап лечит 25% макс. ОЗ; павший встаёт с 1 ОЗ и травмой
    if (wasDown) {
      hero.hp = 1;
      hero.injured = true;
    } else {
      hero.hp = Math.min(hero.maxHp, hero.hp + Math.floor(hero.maxHp * 0.25));
    }
    hero.pendingLevelUps.push(hero.level);
    const kindTxt = isPerkLevel(hero.level)
      ? "доступен выбор таланта"
      : "доступен выбор характеристики";
    addLog(
      state,
      `⭐ ${hero.name} достигает уровня ${hero.level}! (+${hpGain} макс. ОЗ, ${kindTxt}${wasDown ? ", второе дыхание — 1 ОЗ и 🩹 травма" : ""})`,
      "epic",
    );
  }
  if (ups > 0) sfx.lvlup();
  return ups;
}

export function applyLevelStatPick(state, heroId, stat) {
  const hero = state.party.find((h) => h.id === heroId);
  if (!hero || !STAT_META[stat]) return null;
  if (!Array.isArray(hero.pendingLevelUps) || !hero.pendingLevelUps.length) {
    return null;
  }
  const lv = hero.pendingLevelUps[0];
  if (isPerkLevel(lv)) return null;

  hero.pendingLevelUps.shift();
  hero.stats[stat]++;
  if (stat === "vit") {
    hero.maxHp += 2;
    if (hero.hp > 0) hero.hp += 2;
  }
  addLog(
    state,
    `⬆️ ${hero.name} (ур. ${lv}): +1 ${STAT_META[stat].icon} ${STAT_META[stat].name}${stat === "vit" ? " (+2 макс. ОЗ)" : ""}.`,
    "epic",
  );
  return { hero, level: lv, stat };
}

export function applyLevelPerkPick(state, heroId, perkId) {
  const hero = state.party.find((h) => h.id === heroId);
  if (!hero) return null;
  if (!Array.isArray(hero.pendingLevelUps) || !hero.pendingLevelUps.length) {
    return null;
  }
  const lv = hero.pendingLevelUps[0];
  if (!isPerkLevel(lv)) return null;
  const allowed = CLASS_PERKS[hero.classId]?.[lv] || [];
  const perk = PERKS[perkId];
  if (!perk || !allowed.includes(perkId)) return null;
  if (!Array.isArray(hero.perks)) hero.perks = [];
  if (hero.perks.includes(perkId)) return null;

  hero.pendingLevelUps.shift();
  hero.perks.push(perkId);
  if (perk.maxFocusBonus) {
    hero.maxFocus = (hero.maxFocus ?? BASE_MAX_FOCUS) + perk.maxFocusBonus;
    hero.focus = Math.min(
      hero.maxFocus,
      (hero.focus ?? 0) + perk.maxFocusBonus,
    );
  }
  addLog(
    state,
    `🌟 ${hero.name} (ур. ${lv}) изучает талант «${perk.emoji} ${perk.name}» (${perk.branch}).`,
    "epic",
  );
  return { hero, level: lv, perk };
}

export function addLog(state, text, type = "info") {
  state.log.push({ t: state.turn, text, type });
  if (state.log.length > 80) state.log.shift();
}

export function welcomeLog(state) {
  addLog(
    state,
    `Мир «${state.seed}» сотворён. Тьма ползёт с окраин королевства.`,
    "system",
  );
  addLog(
    state,
    `Цель: добраться до Цитадели 👑 и сразить Лича-Короля прежде, чем он обретёт полную силу (ход ${BOSS_WARN_TURN}).`,
    "epic",
  );
  addLog(
    state,
    "Кликайте по подсвеченным гексам, чтобы вести отряд. Пробел — конец хода.",
    "system",
  );
}

// ---------- Сериализация ----------

export function serializeState(state) {
  return JSON.stringify({
    ...state,
    enteredZones: [...(state.enteredZones || [])],
    rng: { seed: state.rng.seed, s: state.rng.s },
    map: { ...state.map, cells: [...state.map.cells.entries()] },
    combat: null,
    pendingEvent: null,
    dungeonRun: null,
    bossRun: null,
    townKey: null,
    phase: "explore",
  });
}

export function deserializeState(json) {
  const raw = JSON.parse(json);
  if (!raw || !Array.isArray(raw.map?.cells)) throw new Error("bad save");
  if (
    typeof raw.version !== "number" ||
    raw.version < MIN_SAVE_VERSION ||
    raw.version > SAVE_VERSION
  ) {
    throw new Error("outdated_save");
  }

  const rng = makeRng(raw.rng.seed);
  rng.s = raw.rng.s | 0;
  const state = {
    ...raw,
    version: SAVE_VERSION,
    rng,
    map: { ...raw.map, cells: new Map(raw.map.cells) },
    combat: null,
    pendingEvent: null,
    dungeonRun: null,
    bossRun: null,
    townKey: null,
    phase: "explore",
  };

  state.lichDelay = raw.lichDelay || 0;
  state.lichWeakened = raw.lichWeakened || 0;
  state.stash = state.stash || [];
  if (!Array.isArray(state.contracts)) state.contracts = [];
  if (!Array.isArray(state.patrols)) state.patrols = [];
  state.weather = normalizeWeather(raw.weather);
  if (state.shards === undefined) state.shards = 0;
  if (!Array.isArray(state.gems)) state.gems = [];
  if (!Array.isArray(state.supportGems)) state.supportGems = [];
  const entered = new Set(state.enteredZones || []);
  if (raw.enteredZone2) entered.add(2);
  if (raw.enteredZone3) entered.add(3);
  state.enteredZones = entered;
  for (const h of state.party) {
    h.defending = false;
    if (!h.supports || typeof h.supports !== "object") h.supports = {};
    if (!Array.isArray(h.perks)) h.perks = [];
    if (!Array.isArray(h.pendingLevelUps)) h.pendingLevelUps = [];
    if (!Array.isArray(h.traits)) h.traits = [];
    if (h.injured === undefined) h.injured = false;
    if (h.trinket === undefined) h.trinket = null;
    if (h.maxFocus === undefined) h.maxFocus = BASE_MAX_FOCUS;
    if (h.focus === undefined) h.focus = h.maxFocus;
  }
  syncLootUid(state);
  return state;
}
