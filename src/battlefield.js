// ============================================================
// battlefield.js — тактические свойства клеток боевой сетки 2×4,
// привязка к биомам и стихийные взаимодействия (огонь, трясина, камни).
// ============================================================

import { addLog } from "./state.js";

export const TILE_META = {
  bush: {
    name: "Заросли",
    emoji: "🌿",
    cls: "tile-bush",
    eva: 0.15,
    desc: "+15% уклонения. Вспыхивает от Бомбы и Молнии.",
  },
  fire: {
    name: "Пожар",
    emoji: "🔥",
    cls: "tile-fire",
    desc: "Урон огнём в начале хода и при сдвиге сюда. Тушится Стужей.",
  },
  mire: {
    name: "Трясина",
    emoji: "🫧",
    cls: "tile-mire",
    eva: -0.15,
    lightningMult: 1.25,
    desc: "−15% уклонения, +25% урона от Молнии; сдвиг сюда ослабляет врага.",
  },
  highground: {
    name: "Уступ",
    emoji: "⛰️",
    cls: "tile-high",
    acc: 0.1,
    def: 1,
    desc: "+10% точности и +1 защиты стоящему на клетке.",
  },
  shards: {
    name: "Острые камни",
    emoji: "🪨",
    cls: "tile-shards",
    eva: -0.05,
    desc: "−5% уклонения. При сдвиге сюда наносит доп. урон.",
  },
  rune: {
    name: "Древняя руна",
    emoji: "✨",
    cls: "tile-rune",
    crit: 0.15,
    dmgBonus: 1,
    desc: "+15% крита и +1 к урону (действует и на врагов).",
  },
};

const BIOME_POOLS = {
  plains: ["bush", "highground"],
  forest: ["bush", "bush", "highground"],
  swamp: ["mire", "mire", "bush"],
  mountain: ["highground", "shards", "shards"],
  autumn_plains: ["bush", "highground"],
  autumn_forest: ["bush", "bush", "shards"],
  autumn_mountain: ["highground", "shards", "shards"],
  autumn_swamp: ["mire", "mire", "bush"],
  ash: ["fire", "shards", "bush"],
  deadwood: ["bush", "mire", "shards"],
  obsidian: ["shards", "highground", "fire"],
  blight: ["mire", "mire", "fire"],
  dungeon: ["rune", "shards", "mire"],
  boss: ["rune", "fire", "shards"],
};

const SAFE_HERO_TILES = new Set(["bush", "highground", "rune"]);

export const tileKey = (row, col) => `${row},${col}`;

export function generateBattlefield(biome, rng, heroes, enemies) {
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
      : pool.filter((t) => t !== "fire");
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
    const candidates = busy
      ? pool.filter((t) => t !== "fire" && t !== "shards")
      : pool;
    const type = candidates.length ? rng.pick(candidates) : "bush";
    tiles.enemy[tileKey(r, c)] = { type, ttl: null };
    placed++;
  }

  return tiles;
}

export function getTileAt(combat, side, unit) {
  if (!combat?.tiles || !unit?.grid) return null;
  const raw = combat.tiles[side]?.[tileKey(unit.grid.row, unit.grid.col)];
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
  const r = Math.min(1, Math.max(0, resist));
  if (r >= 1) {
    c.log.push({
      text: `🛡️ ${unit.name} невосприимчив к ${kind === "fire" ? "огню" : "камням"}!`,
      cls: "cl-heal",
    });
    return;
  }
  const dmg = r > 0 ? Math.max(1, Math.round(rawDmg * (1 - r))) : rawDmg;
  unit.hp = Math.max(0, unit.hp - dmg);
  c.log.push({ text: msgFn(dmg), cls: "cl-hit" });
  c.pendingTileFx = c.pendingTileFx || [];
  c.pendingTileFx.push({
    uid: side === "hero" ? unit.id : unit.uid,
    dmg,
    kind,
  });

  if (unit.hp <= 0) {
    const death =
      side === "enemy"
        ? `☠️ ${unit.name} повержен!`
        : `💔 ${unit.name} без сознания!`;
    c.log.push({ text: death, cls: "cl-death" });
    addLog(state, death, side === "enemy" ? "good" : "bad");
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
    unit.weakened = true;
    state.combat.log.push({
      text: `🫧 ${unit.name} вязнет в трясине (−40% к след. атаке)!`,
      cls: "cl-hit",
    });
  }
}

export function onUnitStartTurnTile(state, side, unit, tier, resist = 0) {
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
      (d) => `🔥 Пламя обжигает ${unit.name}: −${d} ОЗ!`,
      resist,
    );
  }
}

export function igniteTileAt(state, side, pos, reason = "Пламя") {
  const c = state.combat;
  if (!c?.tiles?.[side] || !pos) return false;
  const k = tileKey(pos.row, pos.col);
  const cur = c.tiles[side][k];
  if (cur?.type === "fire" || cur?.type === "mire") return false;
  c.tiles[side][k] = { type: "fire", ttl: 3 };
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
  for (const pos of coords) {
    if (!pos) continue;
    const k = tileKey(pos.row, pos.col);
    if (c.tiles[side][k]?.type === "bush") {
      c.tiles[side][k] = { type: "fire", ttl: 3 };
      ignited = true;
    }
  }
  if (ignited) {
    c.log.push({
      text: `🔥 ${reason} воспламеняет заросли!`,
      cls: "cl-hit",
    });
  }
  return ignited;
}

export function igniteAllBushes(state, side = "enemy", reason = "Взрыв бомбы") {
  const c = state.combat;
  if (!c?.tiles?.[side]) return false;
  let ignited = false;
  for (const [k, cell] of Object.entries(c.tiles[side])) {
    if (cell.type === "bush") {
      c.tiles[side][k] = { type: "fire", ttl: 3 };
      ignited = true;
    }
  }
  if (ignited) {
    c.log.push({
      text: `🔥 ${reason} поджигает все заросли!`,
      cls: "cl-hit",
    });
  }
  return ignited;
}

export function extinguishTileAt(state, side, unit) {
  const c = state.combat;
  if (!c?.tiles?.[side] || !unit?.grid) return false;
  const k = tileKey(unit.grid.row, unit.grid.col);
  if (c.tiles[side][k]?.type === "fire") {
    delete c.tiles[side][k];
    c.log.push({
      text: `❄️ Стужа гасит пламя под ${unit.name}!`,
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
