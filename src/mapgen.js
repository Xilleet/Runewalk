// ============================================================
// mapgen.js — процедурная гекс-карта по сиду.
// Шум высоты/влажности + сглаживание, вода по краям, проверка
// связности, расстановка точек интереса (POI).
// ============================================================

import { hexesInRadius, hexKey, hexNeighbors, hexDist } from "./hex.js";
import { TOWN_NAMES } from "./data.js";

export function generateMap(rng, radius = 6) {
  const cells = new Map();
  for (const [q, r] of hexesInRadius(radius)) {
    cells.set(hexKey(q, r), {
      q,
      r,
      terrain: "plains",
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

  // --- Расстановка POI ---
  const land = [...reachable].map((k) => cells.get(k));
  const start =
    pickCell(
      land,
      (c) => c.terrain === "plains",
      (c) => hexDist(c.q, c.r, 0, 0),
      rng,
    ) || land[0];
  start.terrain = "plains";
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
  boss.terrain = "plains";
  boss.poi = "boss";

  const taken = [start, boss];
  const placePoi = (poi, count, minFromStart, minSpread, nameFn) => {
    for (let i = 0; i < count; i++) {
      let cand = land.filter(
        (c) =>
          !c.poi &&
          hexDist(c.q, c.r, start.q, start.r) >= minFromStart &&
          taken.every((t) => hexDist(c.q, c.r, t.q, t.r) >= minSpread),
      );
      if (!cand.length)
        cand = land.filter(
          (c) => !c.poi && hexDist(c.q, c.r, start.q, start.r) >= 1,
        );
      if (!cand.length) return;
      const c = rng.pick(cand);
      c.terrain = "plains";
      c.poi = poi;
      if (nameFn) c.name = nameFn(i);
      taken.push(c);
    }
  };

  placePoi(
    "town",
    1,
    4,
    3,
    () => TOWN_NAMES[1 + rng.int(0, TOWN_NAMES.length - 2)],
  );
  placePoi("dungeon", 3, 2, 2);
  placePoi("shrine", 2, 2, 2);
  placePoi("lore", 3, 1, 2);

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
