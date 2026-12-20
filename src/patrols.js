// ============================================================
// patrols.js — странствующие отряды врагов на гекс-карте.
// Оценивают свою силу относительно отряда героев (с учётом ранений,
// павших и ночного усиления нежити) и выбирают поведение:
//   flee   — слабее отряда, стараются держаться подальше;
//   wander — примерно равны, патрулируют окрестности;
//   chase  — сильнее отряда, преследуют игрока за богатый трофей.
// ============================================================

import {
  ENEMIES,
  ZONES,
  ZONE_IDS,
  MAX_ZONE,
  BAL,
  NIGHT_UNDEAD_BONUS,
} from "./data.js";
import { hexKey, hexNeighbors, hexDist } from "./hex.js";
import { isNight, addLog } from "./state.js";
import { heroCombatStats } from "./combat.js";

let patrolUid = 0;

// Готовые отряды патрулей
// можно и нужно увеличивать разнообразие при увелчении кол-ва врагов
const PATROL_TEMPLATES = {
  1: [
    { name: "Стая волков", emoji: "🐺", enemies: ["rat", "wolf"] },
    { name: "Волчий выводок", emoji: "🐺", enemies: ["wolf", "wolf"] },
    { name: "Шайка гоблинов", emoji: "👺", enemies: ["goblin", "goblin"] },
    { name: "Ночной дозор", emoji: "💀", enemies: ["skeleton", "skeleton"] },
    {
      name: "Банда тракта",
      emoji: "🗡️",
      enemies: ["bandit", "bandit", "goblin"],
    },
  ],
  2: [
    { name: "Гон вепрей", emoji: "🐗", enemies: ["boar", "boar", "crow"] },
    {
      name: "Стая падальщиков",
      emoji: "🦅",
      enemies: ["crow", "crow", "boar"],
    },
    {
      name: "Осенний дозор",
      emoji: "🦌",
      enemies: ["stag", "bandit", "crow"],
    },
    {
      name: "Ковен топей",
      emoji: "🧙‍♀️",
      enemies: ["bog_witch", "leshy", "boar"],
    },
    {
      name: "Отряд мятежников",
      emoji: "🪓",
      enemies: ["reaver", "reaver", "stag"],
    },
  ],
  3: [
    {
      name: "Гончие праха",
      emoji: "🧟",
      enemies: ["ghoul", "ghoul", "skeleton"],
    },
    {
      name: "Призрачный патруль",
      emoji: "👻",
      enemies: ["wraith", "cultist", "skeleton"],
    },
    {
      name: "Каменный авангард",
      emoji: "👿",
      enemies: ["gargoyle", "gargoyle", "cultist"],
    },
    {
      name: "Свита Цитадели",
      emoji: "🪖",
      enemies: ["death_knight", "cultist", "ghoul", "skeleton"],
    },
  ],
  4: [
    {
      name: "Стая белых волков",
      emoji: "🐺",
      enemies: ["frost_wolf", "frost_wolf", "draugr_archer"],
    },
    {
      name: "Вьюжный ковен",
      emoji: "🧙‍♂️",
      enemies: ["cryomancer", "blizzard_wraith", "frost_wolf"],
    },
    {
      name: "Ледяная фаланга",
      emoji: "🧊",
      enemies: ["frost_golem", "draugr_archer", "cryomancer"],
    },
    {
      name: "Дружина стужи",
      emoji: "👹",
      enemies: ["frost_giant", "frost_golem", "blizzard_wraith"],
    },
  ],
};

function syncPatrolUid(state) {
  for (const p of state.patrols || []) {
    const m = typeof p.id === "string" ? p.id.match(/^pt(\d+)$/) : null;
    if (m) patrolUid = Math.max(patrolUid, Number(m[1]));
  }
}

function zoneTierAt(state, zone) {
  const base = Math.min(MAX_ZONE, 1 + Math.floor((state.turn - 1) / 8));
  const cfg = ZONES[zone] || ZONES[1];
  return Math.min(
    cfg.tier.max,
    Math.max(cfg.tier.min, base + (cfg.tier.bonus || 0)),
  );
}

export function calcPartyPower(state) {
  let total = 0;
  for (const h of state.party || []) {
    if (h.hp <= 0) continue;
    const cs = heroCombatStats(h);
    const avgDmg = (cs.dmg[0] + cs.dmg[1]) / 2 + cs.bonus;
    const hpRatio = Math.max(0.25, h.hp / Math.max(1, h.maxHp));
    const hpScore = h.maxHp * 0.45 * (0.55 + 0.45 * hpRatio);
    const gearScore = avgDmg * 3 + cs.def * 2.5 + (h.level - 1) * 4;
    total += hpScore + gearScore;
  }
  return Math.max(1, Math.round(total));
}

export function calcPatrolPower(state, patrol) {
  const night = isNight(state);
  const tier = zoneTierAt(state, patrol.zone || 1);
  const scale = 1 + BAL.enemyScalePerTier * (tier - 1);
  let total = 0;
  for (const id of patrol.enemies || []) {
    const t = ENEMIES[id];
    if (!t) continue;
    const nightBuff = night && t.undead === true;
    const hp = Math.round(t.hp * scale);
    const bonus = t.bonus + (tier - 1) + (nightBuff ? NIGHT_UNDEAD_BONUS : 0);
    const avgDmg = (t.dmg[0] + t.dmg[1]) / 2 + bonus;
    total += hp * 0.4 + avgDmg * 3 + t.def * 2.5;
  }
  return Math.max(1, Math.round(total));
}

export function threatPressure(state) {
  const t = state.threat || 0;
  return {
    // Каждые 10 Угрозы снижают пороги chase/flee на 0.03 (макс. −0.12)
    aggroShift: Math.min(0.12, Math.floor(t / 10) * 0.03),
    senseBonus: t >= 24 ? 2 : t >= 12 ? 1 : 0,
    respawnEvery: t >= 30 ? 2 : t >= 18 ? 3 : 4,
  };
}

export function patrolMood(state, patrol) {
  const ratio = calcPatrolPower(state, patrol) / calcPartyPower(state);
  const prev = patrol.mood;
  const { aggroShift } = threatPressure(state);
  const chaseAt = Math.max(0.58, 0.75 - aggroShift);
  const fleeAt = Math.max(0.36, 0.5 - aggroShift);
  // Гистерезис: отряд не дёргается между состояниями при мелком изменении ОЗ
  if (prev === "chase") {
    if (ratio < chaseAt - 0.06)
      return ratio < fleeAt - 0.04 ? "flee" : "wander";
    return "chase";
  }
  if (prev === "flee") {
    if (ratio > fleeAt + 0.04)
      return ratio >= chaseAt + 0.03 ? "chase" : "wander";
    return "flee";
  }
  if (ratio >= chaseAt) return "chase";
  if (ratio < fleeAt) return "flee";
  return "wander";
}

export function rewardTierForMood(mood) {
  if (mood === "chase") return "high";
  if (mood === "flee") return "low";
  return "normal";
}

export function patrolAt(state, q, r) {
  return (state.patrols || []).find((p) => p.q === q && p.r === r) || null;
}

function isPassableForPatrol(cell) {
  return (
    !!cell &&
    cell.terrain !== "water" &&
    cell.poi !== "town" &&
    cell.poi !== "boss"
  );
}

function makePatrol(state, zone, cell) {
  syncPatrolUid(state);
  const pool = PATROL_TEMPLATES[zone] || PATROL_TEMPLATES[1];
  const tpl = state.rng.pick(pool);
  const p = {
    id: "pt" + ++patrolUid,
    name: tpl.name,
    emoji: tpl.emoji,
    zone,
    enemies: [...tpl.enemies],
    q: cell.q,
    r: cell.r,
    homeQ: cell.q,
    homeR: cell.r,
    mood: "wander",
    cooldown: 0,
    undead: tpl.enemies.some((id) => ENEMIES[id]?.undead === true),
  };
  p.mood = patrolMood(state, p);
  return p;
}

export function spawnInitialPatrols(state) {
  state.patrols = [];
  const cells = [...state.map.cells.values()];
  const occupied = new Set();

  for (const z of ZONE_IDS) {
    const limit = ZONES[z]?.patrolLimit ?? 2;
    const candidates = cells.filter(
      (c) =>
        c.zone === z &&
        isPassableForPatrol(c) &&
        !c.poi &&
        hexDist(c.q, c.r, state.pos.q, state.pos.r) >= 3,
    );
    const shuffled = state.rng.shuffle(candidates);
    let placed = 0;
    for (const c of shuffled) {
      if (placed >= limit) break;
      const k = hexKey(c.q, c.r);
      if (occupied.has(k)) continue;
      // Держим патрули немного вразброс, чтобы не сбивались в кучу
      const tooClose = state.patrols.some(
        (p) => hexDist(p.q, p.r, c.q, c.r) < 3,
      );
      if (tooClose) continue;
      state.patrols.push(makePatrol(state, z, c));
      occupied.add(k);
      placed++;
    }
  }
}

export function maybeRespawnPatrol(state) {
  if (!Array.isArray(state.patrols)) state.patrols = [];
  const { respawnEvery } = threatPressure(state);
  if (state.turn % respawnEvery !== 0) return null;

  const occupied = new Set(state.patrols.map((p) => hexKey(p.q, p.r)));
  for (const z of ZONE_IDS) {
    const count = state.patrols.filter((p) => p.zone === z).length;
    if (count >= (ZONES[z]?.patrolLimit ?? 2)) continue;

    // Спавним от незачищенного подземелья (в финальной зоне MAX_ZONE подойдёт и Цитадель)
    const anchors = [...state.map.cells.values()].filter(
      (c) =>
        c.zone === z &&
        ((c.poi === "dungeon" && !c.used) ||
          (z === MAX_ZONE && c.poi === "boss")),
    );
    if (!anchors.length) continue;

    const anchor = state.rng.pick(anchors);
    const spawnSpots = hexNeighbors(anchor.q, anchor.r)
      .map(([q, r]) => state.map.cells.get(hexKey(q, r)))
      .filter(
        (c) =>
          isPassableForPatrol(c) &&
          !occupied.has(hexKey(c.q, c.r)) &&
          hexDist(c.q, c.r, state.pos.q, state.pos.r) >= 4,
      );
    if (!spawnSpots.length) continue;

    const spot = state.rng.pick(spawnSpots);
    const patrol = makePatrol(state, z, spot);
    state.patrols.push(patrol);
    return patrol;
  }
  return null;
}

export function stepPatrols(state) {
  const list = state.patrols || [];
  if (!list.length) return null;

  const playerCell = state.map.cells.get(hexKey(state.pos.q, state.pos.r));
  const playerInTown = playerCell?.poi === "town";
  const occupied = new Set(list.map((p) => hexKey(p.q, p.r)));
  const night = isNight(state);
  let caught = null;

  for (const p of list) {
    const oldKey = hexKey(p.q, p.r);
    if (p.cooldown > 0) {
      p.cooldown--;
      p.mood = patrolMood(state, p);
      continue;
    }

    p.mood = patrolMood(state, p);
    const dist = hexDist(p.q, p.r, state.pos.q, state.pos.r);
    const { senseBonus } = threatPressure(state);
    const sense = (night && p.undead ? 5 : 4) + senseBonus;

    const neighbors = hexNeighbors(p.q, p.r)
      .map(([q, r]) => state.map.cells.get(hexKey(q, r)))
      .filter((c) => isPassableForPatrol(c) && !occupied.has(hexKey(c.q, c.r)));

    if (!neighbors.length) continue;

    let next = null;
    if (p.mood === "chase" && dist <= sense && !playerInTown) {
      let best = Infinity;
      for (const n of neighbors) {
        const nd = hexDist(n.q, n.r, state.pos.q, state.pos.r);
        if (nd < best) {
          best = nd;
          next = n;
        }
      }
    } else if (p.mood === "flee" && dist <= sense) {
      let best = dist;
      for (const n of neighbors) {
        const nd = hexDist(n.q, n.r, state.pos.q, state.pos.r);
        if (nd > best) {
          best = nd;
          next = n;
        }
      }
    } else if (state.rng.chance(0.65)) {
      const safe = neighbors.filter(
        (n) =>
          !(n.q === state.pos.q && n.r === state.pos.r) &&
          hexDist(n.q, n.r, p.homeQ, p.homeR) <= 4,
      );
      const pool = safe.length
        ? safe
        : neighbors.filter(
            (n) => !(n.q === state.pos.q && n.r === state.pos.r),
          );
      const sameZone = pool.filter((n) => n.zone === p.zone);
      if (sameZone.length) next = state.rng.pick(sameZone);
      else if (pool.length) next = state.rng.pick(pool);
    }

    if (!next) continue;
    occupied.delete(oldKey);
    p.q = next.q;
    p.r = next.r;
    occupied.add(hexKey(p.q, p.r));

    if (
      !caught &&
      !playerInTown &&
      p.q === state.pos.q &&
      p.r === state.pos.r
    ) {
      caught = p;
    }
  }

  return caught;
}

export function removePatrol(state, patrolId) {
  if (!Array.isArray(state.patrols)) return;
  const idx = state.patrols.findIndex((p) => p.id === patrolId);
  if (idx !== -1) state.patrols.splice(idx, 1);
}

export function onPatrolFled(state, patrolId) {
  const p = (state.patrols || []).find((it) => it.id === patrolId);
  if (!p) return;
  p.cooldown = 2;
  const occupied = new Set(
    state.patrols
      .filter((it) => it.id !== patrolId)
      .map((it) => hexKey(it.q, it.r)),
  );
  const away = hexNeighbors(p.q, p.r)
    .map(([q, r]) => state.map.cells.get(hexKey(q, r)))
    .filter(
      (c) =>
        isPassableForPatrol(c) &&
        !occupied.has(hexKey(c.q, c.r)) &&
        !(c.q === state.pos.q && c.r === state.pos.r),
    )
    .sort(
      (a, b) =>
        hexDist(b.q, b.r, state.pos.q, state.pos.r) -
        hexDist(a.q, a.r, state.pos.q, state.pos.r),
    );
  if (away[0]) {
    p.q = away[0].q;
    p.r = away[0].r;
  }
  addLog(
    state,
    `💨 ${p.name} отстаёт и ненадолго теряет след отряда.`,
    "system",
  );
}
