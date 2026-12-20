// ============================================================
// mapgen.js — процедурная гекс-карта по сиду.
// Шум высоты/влажности + сглаживание, вода по краям, проверка
// связности, расстановка точек интереса (POI).
// ============================================================

import { hexesInRadius, hexKey, hexNeighbors, hexDist } from "./hex.js";
import { TOWN_NAMES } from "./data.js";

export const ZONE2_TERRAIN = {
  plains: "autumn_plains",
  forest: "autumn_forest",
  mountain: "autumn_mountain",
  swamp: "autumn_swamp",
};

export const ZONE3_TERRAIN = {
  plains: "ash",
  forest: "deadwood",
  mountain: "obsidian",
  swamp: "blight",
};

export function applyZones(cells, start) {
  let maxD = -1;
  for (const c of cells.values()) {
    if (c.terrain !== "water") {
      maxD = Math.max(maxD, hexDist(c.q, c.r, start.q, start.r));
    }
  }
  const z1Max = Math.max(5, Math.floor(maxD * 0.34));
  const z2Max = Math.max(z1Max + 4, Math.floor(maxD * 0.68));
  for (const c of cells.values()) {
    const ds = hexDist(c.q, c.r, start.q, start.r);
    if (ds <= z1Max) {
      c.zone = 1;
    } else if (ds <= z2Max) {
      c.zone = 2;
      if (ZONE2_TERRAIN[c.terrain]) c.terrain = ZONE2_TERRAIN[c.terrain];
    } else {
      c.zone = 3;
      if (ZONE3_TERRAIN[c.terrain]) c.terrain = ZONE3_TERRAIN[c.terrain];
    }
  }
  return maxD;
}

export function generateMap(rng, radius = 12) {
  const cells = new Map();
  for (const [q, r] of hexesInRadius(radius)) {
    cells.set(hexKey(q, r), {
      q,
      r,
      terrain: "plains",
      zone: 1,
      poi: null,
      name: null,
      seen: false,
      used: false,
      shop: null,
      elev: rng.next(),
      moist: rng.next(),
    });
  }

  // Сглаживание шума (2 прохода усреднения с соседями)
  for (let pass = 0; pass < 2; pass++) {
    const updates = [];
    for (const c of cells.values()) {
      const ns = hexNeighbors(c.q, c.r)
        .map(([q, r]) => cells.get(hexKey(q, r)))
        .filter(Boolean);
      const avgE = ns.reduce((s, n) => s + n.elev, 0) / ns.length;
      const avgM = ns.reduce((s, n) => s + n.moist, 0) / ns.length;
      updates.push([
        c,
        (c.elev + avgE * 1.5) / 2.5,
        (c.moist + avgM * 1.5) / 2.5,
      ]);
    }
    for (const [c, e, m] of updates) {
      c.elev = e;
      c.moist = m;
    }
  }

  // Классификация ландшафта
  for (const c of cells.values()) {
    const d = hexDist(c.q, c.r, 0, 0);
    if (d >= radius) c.terrain = "water";
    else if (d === radius - 1 && rng.chance(0.5)) c.terrain = "water";
    else if (c.elev > 0.58) c.terrain = "mountain";
    else if (c.moist > 0.62 && c.elev < 0.48) c.terrain = "swamp";
    else if (c.moist > 0.52) c.terrain = "forest";
    else c.terrain = "plains";
  }
  cells.get(hexKey(0, 0)).terrain = "plains";

  // Связность: оставляем только сушу, достижимую из центра
  const reachable = floodLand(cells, 0, 0);
  for (const c of cells.values()) {
    if (c.terrain !== "water" && !reachable.has(hexKey(c.q, c.r)))
      c.terrain = "water";
  }

  // --- Старт в юго-западном углу, Босс — на противоположном краю ---
  const land = [...reachable].map((k) => cells.get(k));
  const cornerQ = -Math.round(radius * 0.67);
  const cornerR = Math.round(radius * 0.33);
  const start =
    pickCell(
      land,
      (c) => {
        const dc = hexDist(c.q, c.r, 0, 0);
        return dc >= Math.max(4, radius - 5) && dc <= radius - 2;
      },
      (c) => hexDist(c.q, c.r, cornerQ, cornerR),
      rng,
    ) || land[0];
  start.terrain = "plains";
  start.zone = 1;
  start.poi = "town";
  start.name = TOWN_NAMES[0];

  // Босс — самая дальняя точка от старта
  let maxD = -1;
  for (const c of land)
    maxD = Math.max(maxD, hexDist(c.q, c.r, start.q, start.r));
  const far = land.filter(
    (c) => hexDist(c.q, c.r, start.q, start.r) >= maxD - 1 && !c.poi,
  );
  const boss = rng.pick(far);

  // Делим карту на Зону 1 (угол старта) и Зону 2 (остальная территория к Цитадели)
  applyZones(cells, start);

  boss.terrain =
    boss.zone === 3 ? "ash" : boss.zone === 2 ? "autumn_plains" : "plains";
  boss.poi = "boss";

  const taken = [start, boss];
  const placePoi = (poi, count, zoneFilter, minSpread, nameFn) => {
    for (let i = 0; i < count; i++) {
      let cand = land.filter(
        (c) =>
          !c.poi &&
          zoneFilter(c) &&
          taken.every((t) => hexDist(c.q, c.r, t.q, t.r) >= minSpread),
      );
      if (!cand.length) cand = land.filter((c) => !c.poi && zoneFilter(c));
      if (!cand.length) return;
      const c = rng.pick(cand);
      c.terrain =
        c.zone === 3 ? "ash" : c.zone === 2 ? "autumn_plains" : "plains";
      c.poi = poi;
      if (nameFn) c.name = nameFn(i);
      taken.push(c);
    }
  };

  placePoi(
    "town",
    2,
    (c) => c.zone === 2,
    4,
    (i) => TOWN_NAMES[1 + i],
  );
  placePoi(
    "town",
    1,
    (c) => c.zone === 3 && hexDist(c.q, c.r, boss.q, boss.r) >= 3,
    4,
    () => TOWN_NAMES[3],
  );
  placePoi("dungeon", 2, (c) => c.zone === 1, 2);
  placePoi("dungeon", 2, (c) => c.zone === 2, 3);
  placePoi("dungeon", 2, (c) => c.zone === 3, 3);
  placePoi("shrine", 2, (c) => c.zone === 1, 2);
  placePoi("shrine", 2, (c) => c.zone === 2, 3);
  placePoi("shrine", 2, (c) => c.zone === 3, 3);
  placePoi("lore", 2, (c) => c.zone === 1, 2);
  placePoi("lore", 2, (c) => c.zone === 2, 3);
  placePoi("lore", 2, (c) => c.zone === 3, 3);

  // Служебные поля шума больше не нужны
  for (const c of cells.values()) {
    delete c.elev;
    delete c.moist;
  }

  return {
    cells,
    radius,
    start: { q: start.q, r: start.r },
    boss: { q: boss.q, r: boss.r },
  };
}

function floodLand(cells, q, r) {
  const seen = new Set([hexKey(q, r)]);
  const queue = [[q, r]];
  while (queue.length) {
    const [cq, cr] = queue.pop();
    for (const [nq, nr] of hexNeighbors(cq, cr)) {
      const k = hexKey(nq, nr);
      const c = cells.get(k);
      if (c && c.terrain !== "water" && !seen.has(k)) {
        seen.add(k);
        queue.push([nq, nr]);
      }
    }
  }
  return seen;
}

function pickCell(list, filter, scoreFn, rng) {
  const filtered = list.filter(filter);
  if (!filtered.length) return null;
  let best = Infinity;
  for (const c of filtered) best = Math.min(best, scoreFn(c));
  const top = filtered.filter((c) => scoreFn(c) <= best + 1);
  return rng.pick(top);
}
