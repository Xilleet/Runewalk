// ============================================================
// combat/enemies.js — зона боя и ярус врагов,
// засады на карте и стражи данжей.
// ============================================================

import { ENEMIES, ZONES, MAX_ZONE, BAL, NIGHT_UNDEAD_BONUS } from "../data.js";
import { nextUid } from "./uid.js";

export function currentZone(state) {
  const cell = state.map?.cells?.get(`${state.pos.q},${state.pos.r}`);
  return cell?.zone || 1;
}

export function enemyTier(state) {
  // потолок яруса берётся из MAX_ZONE (zones.js)
  const base = Math.min(MAX_ZONE, 1 + Math.floor((state.turn - 1) / 8));
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  return Math.min(
    cfg.tier.max,
    Math.max(cfg.tier.min, base + (cfg.tier.bonus || 0)),
  );
}

export function makeEnemy(id, rng, tier, empowered = false, night = false) {
  const t = ENEMIES[id];
  const scale = 1 + BAL.enemyScalePerTier * (tier - 1);
  const m = empowered ? BAL.empoweredMult : 1;
  const nightBuff = night && t.undead === true;
  const hp = Math.round(t.hp * scale * m);
  return {
    uid: nextUid("e"),
    id,
    name: (empowered ? "Пробуждённый " : "") + t.name,
    emoji: t.emoji,
    hp,
    maxHp: hp,
    dmg: [...t.dmg],
    bonus:
      t.bonus +
      (tier - 1) +
      (empowered ? 2 : 0) +
      (nightBuff ? NIGHT_UNDEAD_BONUS : 0),
    def: t.def + (empowered ? 1 : 0),
    acc: Math.min(0.95, t.acc + (tier - 1) * BAL.enemyAccPerTier),
    eva: t.eva,
    speed: t.spd + (nightBuff ? BAL.nightUndeadSpd : 0),
    xp: Math.round(t.xp * scale),
    gold: Math.round(t.gold * scale),
    defending: false,
  };
}

export function pickAmbush(state) {
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  const tier = enemyTier(state);
  const isLate = tier >= cfg.ambush.lateTier;
  const pool = isLate ? cfg.pools.late : cfg.pools.early;
  const [lo, hi] = isLate ? cfg.ambush.lateCount : cfg.ambush.earlyCount;
  return Array.from({ length: state.rng.int(lo, hi) }, () =>
    state.rng.pick(pool),
  );
}

export function dungeonGuardians(state) {
  const cfg = ZONES[currentZone(state)] || ZONES[1];
  const [lo, hi] = cfg.dungeonCount;
  const count = state.rng.int(lo, hi);
  return Array.from({ length: count }, () => state.rng.pick(cfg.pools.dungeon));
}
