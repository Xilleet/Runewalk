// ============================================================
// content/index.js — агрегатор контента. Единственный файл,
// через который системы получают данные: `from "../data.js"`
// (шим) или напрямую `from "./content/index.js"`.
//
// Добавили новый контент-файл — подключите его тут.
// ============================================================

export {
  TERRAINS,
  TILE_HEIGHTS,
  POI_HEIGHT_BONUS,
  BATTLE_PALETTES,
  BIOME_POOLS,
} from "./terrains.js";
export { TILE_META, SAFE_HERO_TILES } from "./battlefield.js";
export {
  ZONES,
  ZONE_IDS,
  MAX_ZONE,
  zoneLoot,
  zoneShop,
  ZONE_POOLS,
  POI_META,
  TOWN_NAMES,
} from "./zones.js";
export { ENEMIES } from "./enemies.js";
export { SKILLS, SUPPORT_GEMS } from "./skills.js";
export {
  WEAPONS,
  WEAPON_FAMILIES,
  WEAPON_FAMILY_SKILLS,
  WEAPON_SKILL_CHANCE,
  rollWeaponSkill,
} from "./weapons.js";
export { ARMORS } from "./armors.js";
export { TRINKETS } from "./trinkets.js";
export { GEMS, SOCKETS_BY_RARITY, WEIRD_GEM_CHANCE } from "./gems.js";
export { RARITIES, AFFIXES, UNIQUES } from "./affixes.js";
export { CONSUMABLES } from "./consumables.js";
export { CLASSES, HERO_NAMES, STAT_META, BASE_MAX_FOCUS } from "./classes.js";
export { DICE_EVENTS, LORE_TEXTS, NIGHT_FLAVOR } from "./events.js";
export {
  BAL,
  MAP_RADIUS,
  AP_PER_TURN,
  VISION_RADIUS,
  BOSS_WARN_TURN,
  TIME_META,
  HOURS_PER_TURN,
  START_HOUR,
  NIGHT_UNDEAD_BONUS,
} from "./balance.js";
export {
  QUEST_GIVERS,
  CONTRACT_TEMPLATES,
  MAX_ACTIVE_CONTRACTS,
} from "./contracts.js";
export { WEATHER, WEATHER_CONFIG, DEFAULT_WEATHER_WEIGHTS } from "./weather.js";
export {
  PERKS,
  CLASS_PERKS,
  PERK_TIERS,
  isPerkLevel,
  getPerkOptions,
} from "./perks.js";
export { TRAITS, TRAIT_IDS, rollHeroTraits } from "./traits.js";
