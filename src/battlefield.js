// ============================================================
// battlefield.js — тактические свойства клеток боевой сетки 2×4,
// привязка к биомам и стихийные взаимодействия (огонь, трясина, камни).
// Контент (TILE_META, BIOME_POOLS, SAFE_HERO_TILES) — в content/;
// здесь только поведение клеток в бою.
// ============================================================

import { addLog } from "./state.js";
import { TILE_META, BIOME_POOLS, SAFE_HERO_TILES } from "./data.js";

// Реэкспорт для прежних потребителей (валидатор и др.).
export { TILE_META };

export const tileKey = (row, col) => `${row},${col}`;

export function generateBattlefield(
  biome,
  rng,
  heroes,
  enemies,
  weather = null,
) {
  const pool = BIOME_POOLS[biome] || BIOME_POOLS.plains;
  const tiles = { hero: {}, enemy: {} };

  const occupied = (units, r, c) =>
    units.some((u) => u.grid && u.grid.row === r && u.grid.col === c);

  const allCoords = () => {
    const list = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) list.push([r, c]);
    }
    return rng.shuffle(list);
  };

  // Сторона героев: 1–2 тактические клетки (без урона под стартовой позицией)
  const heroCount = rng.int(1, 2);
  let placed = 0;
  for (const [r, c] of allCoords()) {
    if (placed >= heroCount) break;
    const busy = occupied(heroes, r, c);
    const candidates = busy
      ? pool.filter((t) => SAFE_HERO_TILES.has(t))
      : pool.filter((t) => t !== "fire" && t !== "ice");
    if (!candidates.length) continue;
    tiles.hero[tileKey(r, c)] = { type: rng.pick(candidates), ttl: null };
    placed++;
  }

  // Сторона врагов: 2–3 клетки; fire/shards кладём на пустые клетки под сдвиги
  const enemyCount = rng.int(2, 3);
  placed = 0;
  for (const [r, c] of allCoords()) {
    if (placed >= enemyCount) break;
    const busy = occupied(enemies, r, c);
    const suppressFire = !!weather?.suppressNaturalFire;
    const candidates = busy
      ? pool.filter((t) => t !== "fire" && t !== "shards")
      : suppressFire
        ? pool.filter((t) => t !== "fire")
        : pool;
    const type = candidates.length ? rng.pick(candidates) : "bush";
    tiles.enemy[tileKey(r, c)] = { type, ttl: null };
    placed++;
  }

  return tiles;
}

const normSide = (side) => (side === "ally" ? "hero" : side);

export function getTileAt(combat, side, unit) {
  const s = normSide(side);
  if (!combat?.tiles || !unit?.grid) return null;
  const raw = combat.tiles[s]?.[tileKey(unit.grid.row, unit.grid.col)];
  if (!raw || !TILE_META[raw.type]) return null;
  return { ...raw, meta: TILE_META[raw.type] };
}

export function getTileMods(combat, side, unit) {
  const t = getTileAt(combat, side, unit);
  if (!t) {
    return {
      acc: 0,
      eva: 0,
      def: 0,
      crit: 0,
      dmgBonus: 0,
      lightningMult: 1,
    };
  }
  const m = t.meta;
  return {
    acc: m.acc || 0,
    eva: m.eva || 0,
    def: m.def || 0,
    crit: m.crit || 0,
    dmgBonus: m.dmgBonus || 0,
    lightningMult: m.lightningMult || 1,
  };
}

function applyTileDamage(state, side, unit, rawDmg, kind, msgFn, resist = 0) {
  const c = state.combat;
  let r = Math.min(1, Math.max(0, resist));
  let baseRaw = rawDmg;
  if (kind === "fire" && side === "hero" && Array.isArray(unit?.traits)) {
    if (unit.traits.includes("pyro")) r = Math.min(1, r + 0.5);
    if (unit.traits.includes("hardened")) baseRaw += 2;
  }
  if (r >= 1) {
    c.log.push({
      text: `🛡️ ${unit.name} невосприимчив к ${kind === "fire" ? "огню" : "камням"}!`,
      cls: "cl-heal",
    });
    return;
  }
  const dmg = r > 0 ? Math.max(1, Math.round(baseRaw * (1 - r))) : baseRaw;
  unit.hp = Math.max(0, unit.hp - dmg);
  c.log.push({ text: msgFn(dmg), cls: "cl-hit" });
  c.pendingTileFx = c.pendingTileFx || [];
  c.pendingTileFx.push({
    uid: unit.uid || unit.id,
    dmg,
    kind,
  });

  if (unit.hp <= 0) {
    const isHero = side === "hero" && !unit.summon;
    const death = !isHero
      ? `☠️ ${unit.name} повержен!`
      : `💔 ${unit.name} без сознания!`;
    c.log.push({ text: death, cls: "cl-death" });
    addLog(state, death, !isHero ? "good" : "bad");
  }
}

export function onUnitEnterTile(state, side, unit, tier, resist = 0) {
  if (!unit || unit.hp <= 0) return;
  const t = getTileAt(state.combat, side, unit);
  if (!t) return;

  if (t.type === "fire") {
    applyTileDamage(
      state,
      side,
      unit,
      3 + tier,
      "fire",
      (d) => `🔥 ${unit.name} попадает в огонь: −${d} ОЗ!`,
      resist,
    );
  } else if (t.type === "shards") {
    applyTileDamage(
      state,
      side,
      unit,
      4 + tier,
      "shards",
      (d) => `🪨 ${unit.name} налетает на острые камни: −${d} ОЗ!`,
      resist,
    );
  } else if (t.type === "mire" && side === "enemy") {
    unit.weakened = Math.max(Number(unit.weakened) || 0, 1);
    state.combat.log.push({
      text: `🫧 ${unit.name} вязнет в трясине (−40% к след. атаке)!`,
      cls: "cl-hit",
    });
  } else if (t.type === "ice") {
    unit.chilled = Math.max(unit.chilled || 0, 2);
    state.combat.log.push({
      text: `🧊 ${unit.name} скользит по льду и получает 🥶 Озноб!`,
      cls: "cl-hit",
    });
  } else if (t.type === "bonfire" && (unit.chilled > 0 || unit.frozen)) {
    unit.chilled = 0;
    unit.frozen = false;
    state.combat.log.push({
      text: `🪔 Жаровня согревает ${unit.name}: холод снят!`,
      cls: "cl-heal",
    });
  }
}

export function onUnitStartTurnTile(state, side, unit, tier, resist = 0) {
  if (!unit || unit.hp <= 0) return;
  const t = getTileAt(state.combat, side, unit);
  if (!t) return;

  if (t.type === "fire") {
    if (unit.chilled > 0 || unit.frozen) {
      unit.chilled = 0;
      unit.frozen = false;
      state.combat.log.push({
        text: `🔥 Пламя растапливает лёд на ${unit.name}!`,
        cls: "cl-heal",
      });
    }
    applyTileDamage(
      state,
      side,
      unit,
      3 + tier,
      "fire",
      (d) => `🔥 Пламя обжигает ${unit.name}: −${d} ОЗ!`,
      resist,
    );
  } else if (t.type === "bonfire" && (unit.chilled > 0 || unit.frozen)) {
    unit.chilled = 0;
    unit.frozen = false;
    state.combat.log.push({
      text: `🪔 Жаровня согревает ${unit.name}: холод снят!`,
      cls: "cl-heal",
    });
  }
}

export function igniteTileAt(state, side, pos, reason = "Пламя") {
  const c = state.combat;
  if (!c?.tiles?.[side] || !pos) return false;
  const k = tileKey(pos.row, pos.col);
  const cur = c.tiles[side][k];
  if (cur?.type === "fire" || cur?.type === "mire" || cur?.type === "bonfire")
    return false;
  if (cur?.type === "snowdrift") {
    c.tiles[side][k] = { type: "mire", ttl: 4 };
    c.log.push({
      text: `💧 ${reason} растапливает сугроб в трясину!`,
      cls: "cl-hit",
    });
    return true;
  }
  const fireTtl = c.weather?.fireTtl || 3;
  c.tiles[side][k] = { type: "fire", ttl: fireTtl };
  c.log.push({
    text: `🔥 ${reason} поджигает клетку!`,
    cls: "cl-hit",
  });
  return true;
}

export function tickBattlefieldRound(state) {
  const tiles = state.combat?.tiles;
  if (!tiles) return;
  for (const side of ["hero", "enemy"]) {
    for (const [k, cell] of Object.entries(tiles[side])) {
      if (cell.ttl !== null && cell.ttl !== undefined) {
        cell.ttl--;
        if (cell.ttl <= 0) delete tiles[side][k];
      }
    }
  }
}

export function igniteBushesAt(state, side, coords, reason = "Молния") {
  const c = state.combat;
  if (!c?.tiles?.[side]) return false;
  let ignited = false;
  let melted = false;
  for (const pos of coords) {
    if (!pos) continue;
    const k = tileKey(pos.row, pos.col);
    if (c.tiles[side][k]?.type === "bush" && !c.weather?.suppressNaturalFire) {
      c.tiles[side][k] = { type: "fire", ttl: c.weather?.fireTtl || 3 };
      ignited = true;
    } else if (c.tiles[side][k]?.type === "snowdrift") {
      c.tiles[side][k] = { type: "mire", ttl: 4 };
      melted = true;
    }
  }
  if (ignited) {
    c.log.push({
      text: `🔥 ${reason} воспламеняет заросли!`,
      cls: "cl-hit",
    });
  }
  if (melted) {
    c.log.push({
      text: `💧 ${reason} растапливает сугроб!`,
      cls: "cl-hit",
    });
  }
  return ignited || melted;
}

export function igniteAllBushes(state, side = "enemy", reason = "Взрыв бомбы") {
  const c = state.combat;
  if (!c?.tiles?.[side]) return false;
  let ignited = false;
  let melted = false;
  for (const [k, cell] of Object.entries(c.tiles[side])) {
    if (cell.type === "bush" && !c.weather?.suppressNaturalFire) {
      c.tiles[side][k] = { type: "fire", ttl: c.weather?.fireTtl || 3 };
      ignited = true;
    } else if (cell.type === "snowdrift") {
      c.tiles[side][k] = { type: "mire", ttl: 4 };
      melted = true;
    }
  }
  if (ignited) {
    c.log.push({
      text: `🔥 ${reason} поджигает все заросли!`,
      cls: "cl-hit",
    });
  }
  if (melted) {
    c.log.push({
      text: `💧 ${reason} растапливает сугробы!`,
      cls: "cl-hit",
    });
  }
  return ignited || melted;
}

export function extinguishTileAt(state, side, unit, reason = null) {
  const c = state.combat;
  const s = normSide(side);
  if (!c?.tiles?.[s] || !unit?.grid) return false;
  const k = tileKey(unit.grid.row, unit.grid.col);
  if (c.tiles[s][k]?.type === "fire") {
    delete c.tiles[s][k];
    c.log.push({
      text: reason
        ? `🧴 ${reason} гасит пламя под ${unit.name}!`
        : `❄️ Стужа гасит пламя под ${unit.name}!`,
      cls: "cl-heal",
    });
    return true;
  }
  return false;
}

export function battlefieldSig(combat) {
  if (!combat?.tiles) return "";
  const fmt = (side) =>
    Object.entries(combat.tiles[side] || {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v.type}:${v.ttl ?? ""}`)
      .join(",");
  return fmt("hero") + "|" + fmt("enemy");
}
