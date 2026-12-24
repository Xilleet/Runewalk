// ============================================================
// combat/index.js — сборка боевого модуля: реэкспорт публичного
// API под старыми именами. Старый src/combat.js стал шимом
//
// Порядок зависимостей (ациклический, этого требует build.mjs):
// uid → enemies → heroes → status → stats → grid → attacks →
// intent → engine → skills → ai → rewards.
// ============================================================

export {
  supportSlotsForHero,
  getSkillSupports,
  canSocketSupport,
  heroHasPerk,
  partyHasPerk,
  heroHasTrait,
  partyHasTrait,
} from "./heroes.js";
export {
  currentZone,
  enemyTier,
  makeEnemy,
  pickAmbush,
  dungeonGuardians,
} from "./enemies.js";
export { calcHitChance, getCoverInfo } from "./grid.js";
export { rollEnemyIntent, getIntentPreview } from "./intent.js";
export {
  startCombat,
  activeUnit,
  advanceCombat,
  checkCombatEnd,
} from "./engine.js";
export { heroCombatStats } from "./stats.js";
export { previewHeroAction, performAttack, performMove } from "./attacks.js";
export { performSkill } from "./skills/index.js";
export {
  getHeroWeaponSkill,
  findPolaritySwapPartner,
} from "./skills/weapons.js";
export { executeAllyTurn, executeEnemyTurn } from "./ai.js";
export { combatRewards, attemptFlee, reviveDowned } from "./rewards.js";
