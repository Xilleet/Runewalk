// ============================================================
// mapgen.js — процедурная гекс-карта по сиду.
// Шум высоты/влажности + сглаживание, вода по краям, проверка
// связности, расстановка точек интереса (POI).
// ============================================================

import {
  hexesInRadius,
  hexKey,
  hexNeighbors,
  hexDist,
  hexToPixel,
} from "./hex.js";
import { TERRAINS, ZONES, ZONE_IDS, MAP_RADIUS, TOWN_NAMES } from "./data.js";
import { makeRng } from "./rng.js";
import { createNoise2D } from "../vendor/simplex-noise.js";

const isPassableTerrain = (terrain) => Number.isFinite(TERRAINS[terrain]?.cost);

export function applyZones(cells, start) {
  let maxD = -1;
  for (const c of cells.values()) {
    if (isPassableTerrain(c.terrain)) {
      maxD = Math.max(maxD, hexDist(c.q, c.r, start.q, start.r));
    }
  }
  // Равномерно делим maxD между всеми зонами из ZONE_IDS
  const n = ZONE_IDS.length;
  const cuts = [];
  let prev = 0;
  for (let i = 0; i < n - 1; i++) {
    const cMax = Math.max(prev + 5, Math.floor((maxD * (i + 1)) / n));
    cuts.push(cMax);
    prev = cMax;
  }
  for (const c of cells.values()) {
    const ds = hexDist(c.q, c.r, start.q, start.r);
    let zone = ZONE_IDS[n - 1];
    for (let i = 0; i < cuts.length; i++) {
      if (ds <= cuts[i]) {
        zone = ZONE_IDS[i];
        break;
      }
    }
    c.zone = zone;
    const terrainMap = ZONES[zone]?.terrainMap;
    if (terrainMap && terrainMap[c.terrain]) c.terrain = terrainMap[c.terrain];
  }
  return maxD;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function buildTerrainCandidate(baseSeed, radius, attempt, softMode = false) {
  // Отдельные sub-seed генераторы — основной state.rng не расходуется
  const elevRng = makeRng(`${baseSeed}:elev:${attempt}`);
  const ridgeRng = makeRng(`${baseSeed}:ridge:${attempt}`);
  const moistRng = makeRng(`${baseSeed}:moist:${attempt}`);
  const edgeRng = makeRng(`${baseSeed}:edge:${attempt}`);

  const elevNoise = createNoise2D(() => elevRng.next());
  const ridgeNoise = createNoise2D(() => ridgeRng.next());
  const moistNoise = createNoise2D(() => moistRng.next());

  const cells = new Map();
  const peakThreshold = softMode ? 0.74 : 0.665;
  const lakeThreshold = softMode ? 0.24 : 0.29;

  for (const [q, r] of hexesInRadius(radius)) {
    const p = hexToPixel(q, r, 1);

    const e1 = elevNoise(p.x * 0.085, p.y * 0.085);
    const e2 = elevNoise(p.x * 0.21 + 31.7, p.y * 0.21 - 19.3);
    const baseElev = (e1 * 0.72 + e2 * 0.28) * 0.5 + 0.5;

    const r1 = ridgeNoise(p.x * 0.075 - 14.2, p.y * 0.075 + 22.8);
    const r2 = ridgeNoise(p.x * 0.17 + 7.5, p.y * 0.17 - 11.4);
    const ridgeRaw = 1 - Math.abs(r1 * 0.8 + r2 * 0.2);
    const ridgeSharp = Math.pow(clamp01(ridgeRaw), 2.8);

    const elev = clamp01(baseElev * 0.64 + ridgeSharp * 0.48);

    const m1 = moistNoise(p.x * 0.095, p.y * 0.095);
    const m2 = moistNoise(p.x * 0.24 - 11.1, p.y * 0.24 + 41.4);
    const moist = clamp01((m1 * 0.72 + m2 * 0.28) * 0.68 + 0.5);

    const d = hexDist(q, r, 0, 0);
    let terrain = "plains";
    if (d >= radius) terrain = "water";
    else if (d === radius - 1 && (elev < 0.52 || edgeRng.chance(0.42)))
      terrain = "water";
    else if (elev < lakeThreshold) terrain = "water";
    else if (elev > peakThreshold) terrain = "peaks";
    else if (elev > 0.56) terrain = "mountain";
    else if (moist > 0.6 && elev < 0.48) terrain = "swamp";
    else if (moist > 0.5) terrain = "forest";

    cells.set(hexKey(q, r), {
      q,
      r,
      terrain,
      zone: 1,
      poi: null,
      name: null,
      seen: false,
      used: false,
      shop: null,
      elev,
      moist,
    });
  }

  // Находим все связные компоненты проходимых клеток и выбираем крупнейшую
  const comps = findPassableComponents(cells);
  if (!comps.length)
    return {
      cells,
      reachable: new Set(),
      land: [],
      start: null,
      boss: null,
      pathCost: Infinity,
    };

  comps.sort((a, b) => b.size - a.size);
  const mainSet = comps[0];

  // Отрезанные карманы: к крупным (≥10) пробиваем перевал, мелкие зашиваем преградой
  for (let i = 1; i < comps.length; i++) {
    const pocket = comps[i];
    if (pocket.size >= 10) {
      carvePassToMain(cells, pocket, mainSet);
    } else {
      for (const k of pocket) {
        const c = cells.get(k);
        const nearWater = hexNeighbors(c.q, c.r).some(
          ([nq, nr]) => cells.get(hexKey(nq, nr))?.terrain === "water",
        );
        c.terrain = nearWater ? "water" : "peaks";
      }
    }
  }

  const anyMainKey = [...mainSet][0];
  const [mq, mr] = anyMainKey.split(",").map(Number);
  const reachable = floodLand(cells, mq, mr);
  for (const c of cells.values()) {
    if (isPassableTerrain(c.terrain) && !reachable.has(hexKey(c.q, c.r))) {
      c.terrain = "peaks";
    }
  }

  const land = [...reachable].map((k) => cells.get(k));
  const cornerQ = -Math.round(radius * 0.67);
  const cornerR = Math.round(radius * 0.33);
  const startRng = makeRng(`${baseSeed}:start:${attempt}`);
  const start =
    pickCell(
      land,
      (c) => {
        const dc = hexDist(c.q, c.r, 0, 0);
        return dc >= Math.max(4, radius - 5) && dc <= radius - 2;
      },
      (c) => hexDist(c.q, c.r, cornerQ, cornerR),
      startRng,
    ) || land[0];

  // Босс — самая дальняя точка от старта в достижимой компоненте
  let maxD = -1;
  for (const c of land)
    maxD = Math.max(maxD, hexDist(c.q, c.r, start.q, start.r));
  const far = land.filter(
    (c) =>
      hexDist(c.q, c.r, start.q, start.r) >= maxD - 1 &&
      (c.q !== start.q || c.r !== start.r),
  );
  const boss = far.length ? startRng.pick(far) : land[land.length - 1];

  const pathCost = shortestApCost(cells, start, boss);
  return { cells, reachable, land, start, boss, pathCost };
}

export function generateMap(rng, radius = MAP_RADIUS) {
  const baseSeed = rng.seed || "map";
  const minLand = Math.max(60, Math.round(radius * radius * 1.1));
  const maxPathCost = Math.max(24, Math.round(radius * 3.1));

  let chosen = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cand = buildTerrainCandidate(baseSeed, radius, attempt, false);
    if (
      cand.start &&
      cand.boss &&
      cand.land.length >= minLand &&
      cand.pathCost <= maxPathCost
    ) {
      chosen = cand;
      break;
    }
    if (
      !chosen ||
      (Number.isFinite(cand.pathCost) && cand.land.length > chosen.land.length)
    ) {
      chosen = cand;
    }
  }
  if (
    !chosen ||
    !chosen.start ||
    !chosen.boss ||
    !Number.isFinite(chosen.pathCost)
  ) {
    chosen = buildTerrainCandidate(baseSeed, radius, 99, true);
  }

  const { cells, land, start, boss } = chosen;

  start.terrain = "plains";
  start.zone = 1;
  start.poi = "town";
  start.name = TOWN_NAMES[0];

  // Делим карту на зоны по расстоянию от старта
  applyZones(cells, start);

  const poiTerrainOf = (zone) => ZONES[zone]?.poiTerrain || "plains";

  boss.terrain = poiTerrainOf(boss.zone);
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
      c.terrain = poiTerrainOf(c.zone);
      c.poi = poi;
      if (nameFn) c.name = nameFn(i);
      taken.push(c);
    }
  };

  let townNameIdx = 1; // индекс 0 занят стартовым городом
  const nextTownName = () =>
    TOWN_NAMES[townNameIdx++] || `Застава ${townNameIdx}`;
  for (const z of ZONE_IDS) {
    const t = ZONES[z]?.towns;
    if (!t?.count) continue;
    const minBossDist = t.awayFromBoss ?? 0;
    placePoi(
      "town",
      t.count,
      (c) =>
        c.zone === z &&
        (minBossDist <= 0 || hexDist(c.q, c.r, boss.q, boss.r) >= minBossDist),
      4,
      nextTownName,
    );
  }
  for (const z of ZONE_IDS) {
    const spread = z === 1 ? 2 : 3;
    placePoi("dungeon", 2, (c) => c.zone === z, spread);
    placePoi("shrine", 2, (c) => c.zone === z, spread);
    placePoi("lore", 2, (c) => c.zone === z, spread);
  }

  // Округляем рельеф и влажность — используются системой погоды (сильный дождь в низинах)
  for (const c of cells.values()) {
    c.elev = Math.round(c.elev * 100) / 100;
    c.moist = Math.round(c.moist * 100) / 100;
  }

  return {
    cells,
    radius,
    start: { q: start.q, r: start.r },
    boss: { q: boss.q, r: boss.r },
  };
}

function floodLand(cells, q, r) {
  const startKey = hexKey(q, r);
  const startCell = cells.get(startKey);
  if (!startCell || !isPassableTerrain(startCell.terrain)) return new Set();
  const seen = new Set([startKey]);
  const queue = [[q, r]];
  while (queue.length) {
    const [cq, cr] = queue.pop();
    for (const [nq, nr] of hexNeighbors(cq, cr)) {
      const k = hexKey(nq, nr);
      const c = cells.get(k);
      if (c && isPassableTerrain(c.terrain) && !seen.has(k)) {
        seen.add(k);
        queue.push([nq, nr]);
      }
    }
  }
  return seen;
}

function findPassableComponents(cells) {
  const visited = new Set();
  const comps = [];
  for (const [k, cell] of cells.entries()) {
    if (visited.has(k) || !isPassableTerrain(cell.terrain)) continue;
    const comp = floodLand(cells, cell.q, cell.r);
    for (const ck of comp) visited.add(ck);
    comps.push(comp);
  }
  return comps;
}

function carvePassToMain(cells, pocket, mainSet) {
  let bestA = null;
  let bestB = null;
  let bestD = Infinity;
  for (const ak of pocket) {
    const a = cells.get(ak);
    for (const bk of mainSet) {
      const b = cells.get(bk);
      const d = hexDist(a.q, a.r, b.q, b.r);
      if (d < bestD) {
        bestD = d;
        bestA = a;
        bestB = b;
      }
    }
  }
  if (!bestA || !bestB || bestD > 5) return;
  let cur = bestA;
  let guard = 10;
  while ((cur.q !== bestB.q || cur.r !== bestB.r) && guard-- > 0) {
    let next = null;
    let nd = Infinity;
    for (const [nq, nr] of hexNeighbors(cur.q, cur.r)) {
      const nc = cells.get(hexKey(nq, nr));
      if (!nc) continue;
      const d = hexDist(nc.q, nc.r, bestB.q, bestB.r);
      if (d < nd) {
        nd = d;
        next = nc;
      }
    }
    if (!next) break;
    if (!isPassableTerrain(next.terrain)) {
      next.terrain = "mountain";
      mainSet.add(hexKey(next.q, next.r));
    }
    cur = next;
  }
  for (const k of pocket) mainSet.add(k);
}

function shortestApCost(cells, start, goal) {
  const startKey = hexKey(start.q, start.r);
  const goalKey = hexKey(goal.q, goal.r);
  const dist = new Map([[startKey, 0]]);
  const queue = [[0, startKey]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, k] = queue.shift();
    if (k === goalKey) return d;
    if (d > (dist.get(k) ?? Infinity)) continue;
    const c = cells.get(k);
    for (const [nq, nr] of hexNeighbors(c.q, c.r)) {
      const nk = hexKey(nq, nr);
      const nc = cells.get(nk);
      if (!nc) continue;
      const step = TERRAINS[nc.terrain]?.cost;
      if (!Number.isFinite(step)) continue;
      const nd = d + step;
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        queue.push([nd, nk]);
      }
    }
  }
  return Infinity;
}

function pickCell(list, filter, scoreFn, rng) {
  const filtered = list.filter(filter);
  if (!filtered.length) return null;
  let best = Infinity;
  for (const c of filtered) best = Math.min(best, scoreFn(c));
  const top = filtered.filter((c) => scoreFn(c) <= best + 1);
  return rng.pick(top);
}
