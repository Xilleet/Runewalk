// ============================================================
// combat/status.js — статус-эффекты: ослабление, таянье льда,
// озноб/заморозка и тд
// ============================================================

import { getTileAt } from "../battlefield.js";

export function consumeWeakened(unit) {
  if (!unit) return;
  if (typeof unit.weakened === "number") {
    unit.weakened = Math.max(0, unit.weakened - 1);
  } else {
    unit.weakened = false;
  }
}
export function meltUnit(state, unit, reason = "Тепло") {
  if (!unit || (!(unit.chilled > 0) && !unit.frozen)) return false;
  unit.chilled = 0;
  unit.frozen = false;
  state.combat?.log.push({
    text: `🔥 ${reason} растапливает лёд на ${unit.name}!`,
    cls: "cl-heal",
  });
  return true;
}
export function applyChill(state, side, unit, canFreeze = false, turns = 2) {
  if (!unit || unit.hp <= 0) return { chilled: false, frozen: false };
  const tile = getTileAt(state.combat, side, unit);
  if (tile?.type === "bonfire") {
    state.combat?.log.push({
      text: `🪔 Жаровня защищает ${unit.name} от стужи!`,
      cls: "cl-heal",
    });
    return { chilled: false, frozen: false };
  }
  if (canFreeze && (unit.chilled || 0) > 0 && !unit.frozen) {
    unit.frozen = true;
    unit.chilled = 0;
    if (side === "enemy") unit.intent = { type: "frozen" };
    state.combat?.log.push({
      text: `🧊 ${unit.name} скован льдом (пропустит ход, +30% входящего урона)!`,
      cls: "cl-death",
    });
    return { chilled: false, frozen: true };
  }
  const effTurns =
    side === "hero" &&
    Array.isArray(unit.traits) &&
    unit.traits.includes("hardened")
      ? Math.max(1, turns - 1)
      : turns;
  unit.chilled = Math.max(unit.chilled || 0, effTurns);
  state.combat?.log.push({
    text: `🥶 ${unit.name} охвачен ознобом (−2 скорости, −15% укл.)!`,
    cls: "cl-hit",
  });
  return { chilled: true, frozen: false };
}
