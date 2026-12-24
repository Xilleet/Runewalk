// ============================================================
// sim.mjs — headless-симулятор баланса Runewalk.
// Профили игры: optimizer | explorer | speedrunner | all
//
// Запуск:
//   node sim.mjs                          (240 походов + сохранение в sim/N.json и diff с прошлым)
//   node sim.mjs --seeds 10 --tag "patch" (600 походов с пометкой)
//   node sim.mjs --compare 1,3,5          (динамика по прогонам 1, 3, 5 и текущему)
//   node sim.mjs --compare all            (динамика по всем сохранённым в sim/)
//   node sim.mjs --diff 1,2               (сравнить сохранённые прогоны без симуляции)
//   node sim.mjs --no-save                (без сохранения в sim/)
//   node sim.mjs --tag "до правок"        можно называть снимки
// ============================================================

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SIM_DIR = join(dirname(fileURLToPath(import.meta.url)), "sim");
const MAX_SIM_FILES = 10;

if (typeof globalThis.AudioContext === "undefined") {
  globalThis.AudioContext = class {
    constructor() {
      this.state = "suspended";
    }
    resume() {}
  };
}

const [
  {
    AP_PER_TURN,
    bossWakeTurn,
    cellAt,
    gainXp,
    newGameState,
    partyAlive,
    revealAround,
    visionRadius,
    applyLevelPerkPick,
    applyLevelStatPick,
  },
  {
    BAL,
    CLASSES,
    CONSUMABLES,
    ENEMIES,
    MAX_ACTIVE_CONTRACTS,
    MAX_ZONE,
    PERKS,
    SKILLS,
    ZONES,
    getPerkOptions,
    isPerkLevel,
    zoneShop,
  },
  {
    activeUnit,
    advanceCombat,
    attemptFlee,
    canSocketSupport,
    checkCombatEnd,
    combatRewards,
    currentZone,
    executeAllyTurn,
    executeEnemyTurn,
    getHeroWeaponSkill,
    performAttack,
    performSkill,
    previewHeroAction,
    reviveDowned,
    startCombat,
  },
  {
    applyDungeonEntryOutcome,
    calcDungeonRoomRewards,
    completeDungeonRun,
    createBossRun,
    createDungeonRun,
    applyBossPhaseBreather,
    getBossCombatSetup,
    getDungeonCombatSetup,
    resolveDungeonEntryRoll,
  },
  {
    applyAutoChoice,
    applyEventOutcome,
    checkEventChoice,
    loreStone,
    pickArrivalEvent,
    shrineBless,
  },
  {
    acceptContract,
    canTurnInContract,
    claimContract,
    ensureTownContract,
    onCombatVictory,
    onDungeonCleared,
    onPoiUsed,
    onTownVisit,
    onTurnAdvance,
  },
  {
    maybeRespawnPatrol,
    onPatrolFled,
    patrolAt,
    patrolMood,
    removePatrol,
    rewardTierForMood,
    spawnInitialPatrols,
    stepPatrols,
  },
  { advanceWeather, getMovementCost, getWeatherCombatSnapshot },
  {
    canHeroEquip,
    cloneItemInstance,
    getItem,
    itemValue,
    rollLootItem,
    swapEquip,
  },
  { addSocket, addSocketCost, salvageItem, upgradeCost, upgradeItem },
  { rollSupportGem, socketsForItem },
  { extinguishTileAt, getTileAt, igniteAllBushes },
  { shopRerollPrice },
  { eventDiceForHero, rollSkillCheck },
  { hexDist, hexKey, hexNeighbors },
  { makeRng },
  { sfx },
] = await Promise.all([
  import("./src/state.js"),
  import("./src/data.js"),
  import("./src/combat/index.js"),
  import("./src/dungeon.js"),
  import("./src/events.js"),
  import("./src/contracts.js"),
  import("./src/patrols.js"),
  import("./src/weather.js"),
  import("./src/loot.js"),
  import("./src/forge.js"),
  import("./src/sockets.js"),
  import("./src/battlefield.js"),
  import("./src/town.js"),
  import("./src/dice.js"),
  import("./src/hex.js"),
  import("./src/rng.js"),
  import("./src/sfx.js"),
]);

sfx.muted = true;

const PROFILES = ["optimizer", "explorer", "speedrunner"];

function parseArgs(argv) {
  const opts = {
    seeds: null,
    awakeSeeds: null,
    forceAwake: false,
    seedPrefix: "sim",
    maxTurns: 75,
    profile: "all",
    compare: "prev",
    diff: null,
    noSave: false,
    tag: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--seeds" && argv[i + 1])
      opts.seeds = Math.max(1, Number(argv[++i]) || 4);
    else if (a === "--awake-seeds" && argv[i + 1])
      opts.awakeSeeds = Math.max(0, Number(argv[++i]) || 0);
    else if (a === "--force-awake") opts.forceAwake = true;
    else if (a === "--seed" && argv[i + 1]) opts.seedPrefix = String(argv[++i]);
    else if (a === "--max-turns" && argv[i + 1])
      opts.maxTurns = Math.max(20, Number(argv[++i]) || 75);
    else if (a === "--profile" && argv[i + 1]) {
      const p = String(argv[++i]).toLowerCase();
      if (p === "all" || PROFILES.includes(p)) opts.profile = p;
    } else if (a === "--compare" && argv[i + 1]) {
      opts.compare = String(argv[++i]);
    } else if (a === "--diff" && argv[i + 1]) {
      opts.diff = String(argv[++i]);
    } else if (a === "--no-save") {
      opts.noSave = true;
    } else if (a === "--tag" && argv[i + 1]) {
      opts.tag = String(argv[++i]);
    }
  }
  if (opts.seeds === null) opts.seeds = opts.profile === "all" ? 4 : 10;
  if (opts.awakeSeeds === null) {
    opts.awakeSeeds = opts.forceAwake ? 0 : opts.profile === "all" ? 2 : 5;
  }
  return opts;
}

function allTrios() {
  const ids = Object.keys(CLASSES);
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      for (let k = j + 1; k < ids.length; k++) {
        out.push([ids[i], ids[j], ids[k]]);
      }
    }
  }
  return out;
}

function itemScore(ref) {
  const it = getItem(ref);
  if (!it) return 0;
  let s = 0;
  if (it.dmg) s += ((it.dmg[0] + it.dmg[1]) / 2) * 3;
  s += (it.dmgBonus || 0) * 3;
  s += (it.def || 0) * 2.6;
  s += (it.hpBonus || 0) * 0.35;
  s += (it.pierce || 0) * 1.8;
  s += (it.crit || 0) * 22;
  s += (it.acc || 0) * 18;
  s += (it.eva || 0) * 16;
  s += (it.lifesteal || 0) * 18;
  s += (it.cleave || 0) * 14;
  s += (it.stun || 0) * 14;
  s += (it.chill || 0) * 10;
  s += (it.ignite || 0) * 9;
  s += (it.regen || 0) * 1.5;
  s += (it.thorns || 0) * 1.2;
  s += (it.focusBonus || 0) * 3;
  s += (it.focusGain || 0) * 8;
  s += (it.spdBonus || 0) * 1.2;
  if (it.stats) {
    for (const v of Object.values(it.stats)) s += v * 2.2;
  }
  if (it.uniqueId) s += 5;
  return s;
}

// ---------- Быстрая навигация (бинарная куча) ----------
function pushHeap(heap, item) {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p][0] <= heap[i][0]) break;
    [heap[p], heap[i]] = [heap[i], heap[p]];
    i = p;
  }
}

function popHeap(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const n = heap.length;
    while (true) {
      let sm = i;
      const l = i * 2 + 1;
      const r = l + 1;
      if (l < n && heap[l][0] < heap[sm][0]) sm = l;
      if (r < n && heap[r][0] < heap[sm][0]) sm = r;
      if (sm === i) break;
      [heap[i], heap[sm]] = [heap[sm], heap[i]];
      i = sm;
    }
  }
  return top;
}

function findNearestTargets(state, avoidPatrols = false, avoidChase = false) {
  const startKey = hexKey(state.pos.q, state.pos.r);
  const vis = visionRadius(state);
  const dist = new Map([[startKey, 0]]);
  const prev = new Map();
  const queue = [[0, startKey]];
  while (queue.length) {
    const [d, k] = popHeap(queue);
    if (d > (dist.get(k) ?? Infinity)) continue;
    const [q, r] = k.split(",").map(Number);
    for (const [nq, nr] of hexNeighbors(q, r)) {
      const cell = cellAt(state, nq, nr);
      if (!cell || !cell.seen) continue;
      let step = getMovementCost(state, cell);
      if (!Number.isFinite(step)) continue;
      if (hexDist(nq, nr, state.pos.q, state.pos.r) <= vis) {
        const pat = patrolAt(state, nq, nr);
        if (pat) {
          if (avoidPatrols) step += 6;
          else if (avoidChase && patrolMood(state, pat) === "chase") step += 8;
        }
      }
      const nd = d + step;
      const nk = hexKey(nq, nr);
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        prev.set(nk, k);
        pushHeap(queue, [nd, nk]);
      }
    }
  }
  return { dist, prev };
}

function reconstructPath(prev, goalKey) {
  const path = [];
  let cur = goalKey;
  while (prev.has(cur)) {
    path.unshift(cur);
    cur = prev.get(cur);
  }
  return path;
}

// ---------- Хелперы метрик навыков ----------
function ensureSkillMetric(metrics, sid) {
  if (!metrics.skillStats[sid]) {
    metrics.skillStats[sid] = {
      available: 0,
      uses: 0,
      skippedForAttack: 0,
      dmgTotal: 0,
      healTotal: 0,
      dmgPrevented: 0,
      wasted: 0,
    };
  }
  return metrics.skillStats[sid];
}

function ensurePerkMetric(metrics, pid) {
  if (!metrics.perkStats[pid]) {
    metrics.perkStats[pid] = {
      offered: 0,
      picked: 0,
      wins: 0,
      byProfile: {
        optimizer: { picked: 0, wins: 0 },
        explorer: { picked: 0, wins: 0 },
        speedrunner: { picked: 0, wins: 0 },
      },
    };
  }
  return metrics.perkStats[pid];
}

// ---------- Прокачка, экипировка, лечение вне боя ----------
function manageParty(state, botRng, metrics, runState, profile) {
  for (const h of state.party) {
    while (h.pendingLevelUps?.length) {
      const lv = h.pendingLevelUps[0];
      if (isPerkLevel(lv)) {
        const opts = getPerkOptions(h.classId, lv);
        for (const pk of opts) ensurePerkMetric(metrics, pk.id).offered++;
        let pick = botRng.pick(opts);
        if (profile === "speedrunner" && opts.length === 2) {
          const rushPerk = opts.find((p) =>
            p.tags.some((t) => t === "Поход" || t === "Экономика"),
          );
          if (rushPerk && botRng.chance(0.7)) pick = rushPerk;
        }
        if (pick) {
          applyLevelPerkPick(state, h.id, pick.id);
          ensurePerkMetric(metrics, pick.id).picked++;
          runState.pickedPerks.add(pick.id);
        } else {
          h.pendingLevelUps.shift();
        }
      } else {
        const cls = CLASSES[h.classId];
        const r = botRng.next();
        const stat = r < 0.6 ? cls.primary : r < 0.82 ? "vit" : "agi";
        applyLevelStatPick(state, h.id, stat);
      }
    }
  }

  for (let i = state.stash.length - 1; i >= 0; i--) {
    const ref = state.stash[i];
    const item = getItem(ref);
    if (!item) continue;
    let bestHero = null;
    let bestGain = 0.5;
    for (const h of state.party) {
      if (!canHeroEquip(h, item)) continue;
      const gain = itemScore(item) - itemScore(getItem(h[item.slot]));
      if (gain > bestGain) {
        bestGain = gain;
        bestHero = h;
      }
    }
    if (bestHero) {
      state.stash.splice(i, 1);
      const old = swapEquip(bestHero, ref);
      if (old) state.stash.push(old);
    }
  }

  for (let si = (state.supportGems || []).length - 1; si >= 0; si--) {
    const sgId = state.supportGems[si];
    let placed = false;
    for (const h of state.party) {
      for (const sid of CLASSES[h.classId]?.skills || []) {
        if (canSocketSupport(h, sid, sgId)) {
          state.supportGems.splice(si, 1);
          h.supports = h.supports || {};
          h.supports[sid] = h.supports[sid] || [];
          h.supports[sid].push(sgId);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }

  const healThreshold = profile === "speedrunner" ? 0.45 : 0.6;
  for (const h of state.party) {
    if (h.hp <= 0) continue;
    if (h.hp < h.maxHp * healThreshold) {
      const itemId =
        (state.bag.potion || 0) > 0
          ? "potion"
          : (state.bag.elixir || 0) > 0
            ? "elixir"
            : null;
      if (itemId) {
        state.bag[itemId]--;
        if (itemId === "potion") runState.potionsUsed++;
        else runState.elixirsUsed++;
        const mult =
          1 +
          (h.traits?.includes("herbalist") ? 0.35 : 0) +
          (h.traits?.includes("bloodthirsty") ? -0.25 : 0);
        const heal = Math.max(1, Math.round(CONSUMABLES[itemId].heal * mult));
        h.hp = Math.min(h.maxHp, h.hp + heal);
      }
    }
  }
}

// ---------- Боевой бот + трекинг эффективности навыков ----------
function runCombat(
  state,
  enemyIds,
  opts,
  metrics,
  runState,
  profile,
  onVictory = null,
) {
  const cell = cellAt(state, state.pos.q, state.pos.r);
  const biome = opts.boss
    ? "boss"
    : opts.dungeonKey
      ? "dungeon"
      : cell
        ? cell.terrain
        : "plains";
  const weather = getWeatherCombatSnapshot(state, opts);
  startCombat(state, enemyIds, { ...opts, biome, weather });

  const c = state.combat;
  const zone = currentZone(state);
  metrics.totalFights++;
  metrics.fightsByZone[zone] = (metrics.fightsByZone[zone] || 0) + 1;
  const seenEnemyTypes = new Set(c.enemies.map((e) => e.id));
  for (const eid of seenEnemyTypes) {
    metrics.enemyEncounters[eid] = (metrics.enemyEncounters[eid] || 0) + 1;
  }
  if (zone >= 3) {
    for (const h of state.party) {
      if (h.hp > 0) {
        metrics.classFightsZ34[h.classId] =
          (metrics.classFightsZ34[h.classId] || 0) + 1;
      }
    }
  }

  let guard = 0;
  let end = null;
  const downedSeen = new Set();

  // Временные метки источников щитов / ослаблений / оглушений внутри боя
  const defSource = new Map();
  const weakSource = new Map();
  const ccSource = new Map();
  const bulwarkPending = new Map();

  const snapshotTeamHp = () => state.party.reduce((s, h) => s + h.hp, 0);
  const snapshotEnemiesHp = () => c.enemies.reduce((s, e) => s + e.hp, 0);

  const recordKnockouts = (killerId = "hazard", infoMap = null) => {
    for (const h of state.party) {
      if (h.hp <= 0 && !downedSeen.has(h.id)) {
        downedSeen.add(h.id);
        metrics.totalKOs++;
        metrics.classKOs[h.classId] = (metrics.classKOs[h.classId] || 0) + 1;
        metrics.koByZone[zone] = (metrics.koByZone[zone] || 0) + 1;
        if (zone >= 3) {
          metrics.koClassZ34[h.classId] =
            (metrics.koClassZ34[h.classId] || 0) + 1;
        }
        metrics.enemyKOs[killerId] = (metrics.enemyKOs[killerId] || 0) + 1;
        if (opts.dungeonKey) metrics.dungeonKnockouts++;

        const inf = infoMap?.get(h.id);
        metrics.lethalLog.push({
          killerId,
          killerName:
            killerId === "hazard"
              ? "Тайл / Шипы"
              : ENEMIES[killerId]?.name || killerId,
          skill: inf?.skill || (killerId === "hazard" ? "hazard" : "attack"),
          dmg: inf?.dmg ?? 0,
          hpBefore: inf?.hpBefore ?? 0,
          maxHp: h.maxHp,
          round: c.round,
          zone,
          heroClass: h.classId,
          isBoss: !!opts.boss,
          isDungeon: !!opts.dungeonKey,
          profile,
        });
      }
    }
  };

  while (!end && c.round <= 40 && guard++ < 500) {
    const act = activeUnit(state);
    if (!act) break;

    let turnLethalInfo = null;
    if (act.kind === "enemy") {
      const e = act.ref;
      if (e.hp > 0) {
        if (e.frozen || e.stunned) {
          const src = ccSource.get(e.uid);
          if (src) {
            const avg = Math.round((e.dmg[0] + e.dmg[1]) / 2 + e.bonus);
            ensureSkillMetric(metrics, src).dmgPrevented += avg;
            ccSource.delete(e.uid);
          }
          executeEnemyTurn(state, e);
        } else {
          const intentType = e.intent?.type || "attack";
          const partyBefore = new Map(state.party.map((h) => [h.id, h.hp]));
          const alliesBefore = new Map(
            (c.allies || []).map((a) => [a.uid, a.hp]),
          );
          const wasWeak = !!e.weakened;
          const wSrc = weakSource.get(e.uid);

          const res = executeEnemyTurn(state, e);
          if (res?.riposte?.res?.dmg > 0) {
            ensureSkillMetric(metrics, "wpn_riposte").dmgTotal +=
              res.riposte.res.dmg;
          }
          if (res?.action === "aoe" && Array.isArray(res.hits)) {
            for (const x of res.hits) {
              if (x.riposte?.res?.dmg > 0) {
                ensureSkillMetric(metrics, "wpn_riposte").dmgTotal +=
                  x.riposte.res.dmg;
              }
            }
          }
          turnLethalInfo = new Map();
          for (const h of state.party) {
            const prevHp = partyBefore.get(h.id) ?? 0;
            if (prevHp > 0 && h.hp <= 0) {
              let rawDmg = prevHp - h.hp;
              let skUsed = intentType;
              if (res?.action === "attack") {
                if (res.targetId === h.id) {
                  rawDmg = res.dmg || rawDmg;
                } else {
                  const sp = res.splash?.find((s) => s.uid === h.id);
                  if (sp) {
                    rawDmg = sp.dmg;
                    skUsed = `${intentType} (столкн.)`;
                  }
                }
              } else if (res?.action === "aoe" && Array.isArray(res.hits)) {
                const hit = res.hits.find((x) => x.targetId === h.id);
                if (hit?.dmg) rawDmg = hit.dmg;
              }
              turnLethalInfo.set(h.id, {
                skill: skUsed,
                dmg: rawDmg,
                hpBefore: prevHp,
              });
            }
          }

          // Урон, впитанный призванными слугами
          for (const a of c.allies || []) {
            const prev = alliesBefore.get(a.uid) ?? a.hp;
            const lost = prev - a.hp;
            if (lost > 0) {
              ensureSkillMetric(metrics, "raise_dead").dmgPrevented += lost;
            }
          }

          // Урон, срезанный защитой (Оплот / Милосердный обет / Танец дыма) или Ослаблением
          let totalHeroLoss = 0;
          for (const h of state.party) {
            const prev = partyBefore.get(h.id) ?? h.hp;
            const lost = prev - h.hp;
            if (lost > 0) {
              totalHeroLoss += lost;
              const dSrc = defSource.get(h.id);
              if (dSrc && h.defending) {
                ensureSkillMetric(metrics, dSrc).dmgPrevented += lost;
                if (dSrc === "bulwark") bulwarkPending.set(h.id, true);
              }
            }
          }
          if (wasWeak && wSrc && totalHeroLoss > 0) {
            const saved = Math.max(
              1,
              Math.round(totalHeroLoss * (1 / BAL.weakenedMult - 1)),
            );
            ensureSkillMetric(metrics, wSrc).dmgPrevented += saved;
            if (!e.weakened) weakSource.delete(e.uid);
          }
        }
      }
    } else if (act.kind === "ally") {
      if (act.ref.hp > 0) executeAllyTurn(state, act.ref);
    } else if (act.kind === "hero") {
      const hero = act.ref;
      if (bulwarkPending.has(hero.id)) {
        if (!bulwarkPending.get(hero.id)) {
          // Оплот сработал, но ни одного удара по герою не было — если ещё и 0 хила, значит впустую
        }
        bulwarkPending.delete(hero.id);
      }

      if (hero.frozen || hero.stunned) {
        hero.stunned = false;
        hero.frozen = false;
        if (hero.frozen) hero.chilled = 0;
      } else {
        const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
        if (!aliveEnemies.length) break;

        const wSid = getHeroWeaponSkill(hero);
        const heroSkills = CLASSES[hero.classId]?.skills || [];
        const allSkills = wSid ? [...heroSkills, wSid] : heroSkills;
        const activeAlly = (c.allies || []).find((a) => a.hp > 0) || null;
        const wantRaiseOrBuff =
          !activeAlly ||
          activeAlly.hp < activeAlly.maxHp * 0.65 ||
          (activeAlly._buffStacks || 0) < 2;
        const canCast = (sid) =>
          !hero.cds?.[sid] && (sid !== "raise_dead" || wantRaiseOrBuff);

        const availSkills = allSkills.filter(canCast);
        for (const sid of availSkills) {
          ensureSkillMetric(metrics, sid).available++;
        }

        const lowAlly = state.party.some(
          (h) => h.hp > 0 && h.hp < h.maxHp * 0.58,
        );
        const livingHeroes = state.party.filter((h) => h.hp > 0);
        const chilledCount = livingHeroes.filter(
          (h) => (h.chilled || 0) > 0,
        ).length;
        const hasFrozen = livingHeroes.some((h) => h.frozen);
        const hasStunned = livingHeroes.some((h) => h.stunned);
        const weakCount = livingHeroes.filter((h) => h.weakened).length;
        const onFireHero = livingHeroes.some(
          (h) => getTileAt(c, "hero", h)?.type === "fire",
        );
        const hasUndead = aliveEnemies.some(
          (e) => ENEMIES[e.id]?.undead === true,
        );

        let chosenAction = null;

        if (
          (state.bag.warm_brew || 0) > 0 &&
          (hasFrozen ||
            chilledCount >= 2 ||
            (chilledCount >= 1 && (opts.boss || zone >= 4)))
        ) {
          state.bag.warm_brew--;
          runState.buffsUsed++;
          for (const h of livingHeroes) {
            h.chilled = 0;
            h.frozen = false;
          }
          chosenAction = { kind: "item" };
        } else if (
          (state.bag.clarity_tea || 0) > 0 &&
          (hasStunned ||
            weakCount >= 2 ||
            (weakCount >= 1 && (opts.boss || opts.dungeonGuardian)))
        ) {
          state.bag.clarity_tea--;
          runState.buffsUsed++;
          for (const h of livingHeroes) {
            h.weakened = false;
            h.stunned = false;
          }
          chosenAction = { kind: "item" };
        } else if (
          heroSkills.includes("holy_mend") &&
          canCast("holy_mend") &&
          lowAlly
        ) {
          chosenAction = {
            kind: "skill",
            skillId: "holy_mend",
            target: null,
            focused: (hero.focus || 0) > 1,
          };
        } else if (heroSkills.includes("raise_dead") && canCast("raise_dead")) {
          chosenAction = {
            kind: "skill",
            skillId: "raise_dead",
            target: null,
            focused: (hero.focus || 0) > 1 && opts.boss,
          };
        } else if (
          heroSkills.includes("bulwark") &&
          canCast("bulwark") &&
          (hero.hp < hero.maxHp * 0.6 ||
            (aliveEnemies.length >= 2 &&
              state.party.some((h) => h.hp > 0 && h.grid?.row === 1)))
        ) {
          chosenAction = {
            kind: "skill",
            skillId: "bulwark",
            target: null,
            focused: false,
          };
        } else if (hero.hp < hero.maxHp * 0.35 && (state.bag.potion || 0) > 0) {
          state.bag.potion--;
          runState.potionsUsed++;
          const mult =
            1 +
            (hero.traits?.includes("herbalist") ? 0.35 : 0) +
            (hero.traits?.includes("bloodthirsty") ? -0.25 : 0);
          hero.hp = Math.min(
            hero.maxHp,
            hero.hp + Math.max(1, Math.round(CONSUMABLES.potion.heal * mult)),
          );
          chosenAction = { kind: "item" };
        } else if (
          aliveEnemies.length >= 3 &&
          (state.bag.bomb || 0) > 0 &&
          (opts.boss || opts.dungeonKey)
        ) {
          state.bag.bomb--;
          runState.bombsUsed++;
          const [lo, hi] = CONSUMABLES.bomb.dmg;
          const cr = c.enemies.filter(
            (e) => e.id === "ice_crystal" && e.hp > 0,
          ).length;
          const lShield = Math.min(0.9, cr * 0.3);
          for (const e of aliveEnemies) {
            let bDmg = state.rng.int(lo, hi);
            if (e.id === "lich" && lShield > 0) {
              bDmg = Math.max(1, Math.round(bDmg * (1 - lShield)));
            }
            e.hp = Math.max(0, e.hp - bDmg);
            if (e.hp > 0) {
              e.chilled = 0;
              e.frozen = false;
            }
          }
          igniteAllBushes(state, "enemy", "Бомба");
          chosenAction = { kind: "item" };
        } else if (
          (state.bag.holy_oil || 0) > 0 &&
          c.round <= 2 &&
          livingHeroes.some((h) => !h._oilBuff) &&
          (opts.boss || opts.dungeonGuardian || hasUndead)
        ) {
          state.bag.holy_oil--;
          runState.buffsUsed++;
          for (const h of livingHeroes) h._oilBuff = true;
          chosenAction = { kind: "item" };
        } else if (
          (state.bag.salamander_salve || 0) > 0 &&
          livingHeroes.some((h) => !h._salveBuff) &&
          (onFireHero || ((opts.boss || opts.dungeonGuardian) && c.round <= 2))
        ) {
          state.bag.salamander_salve--;
          runState.buffsUsed++;
          for (const h of livingHeroes) {
            extinguishTileAt(state, "hero", h, "Мазь саламандры");
            h._salveBuff = true;
          }
          chosenAction = { kind: "item" };
        } else if (
          wSid === "wpn_riposte" &&
          canCast("wpn_riposte") &&
          !hero.defending &&
          c.enemies.some((e) => e.hp > 0 && e.intent?.targetId === hero.id)
        ) {
          chosenAction = {
            kind: "skill",
            skillId: "wpn_riposte",
            target: null,
            focused: false,
          };
        } else if (
          wSid === "wpn_arcane_rune" &&
          canCast("wpn_arcane_rune") &&
          c.round === 1 &&
          getTileAt(c, "hero", hero)?.type !== "rune" &&
          (aliveEnemies.length >= 3 || opts.boss || opts.dungeonGuardian)
        ) {
          chosenAction = {
            kind: "skill",
            skillId: "wpn_arcane_rune",
            target: null,
            focused: false,
          };
        } else {
          let bestAct = {
            kind: "attack",
            target: aliveEnemies[0],
            score: -1,
            focused: false,
          };
          const candidates = [
            null,
            ...availSkills.filter((sid) => SKILLS[sid]?.needTarget),
          ];

          for (const e of aliveEnemies) {
            for (const sid of candidates) {
              const useFocus =
                profile !== "speedrunner" &&
                (hero.focus || 0) > 0 &&
                (opts.boss ||
                  opts.dungeonGuardian ||
                  (hero.focus || 0) >= (hero.maxFocus || 3));
              const pv = previewHeroAction(state, hero, e, sid, useFocus);
              if (!pv || pv.kind !== "attack") continue;
              const singleExpDmg =
                ((pv.minDmg + pv.maxDmg) / 2) *
                pv.hitChance *
                (1 + pv.critChance * 0.5);
              const expDmg = singleExpDmg * (pv.hits || 1);
              let wpnBonus = 0;
              if (sid === "wpn_cleave_row" && e.grid) {
                const hasAdj = aliveEnemies.some(
                  (o) =>
                    o !== e &&
                    o.grid?.row === e.grid.row &&
                    Math.abs(o.grid.col - e.grid.col) === 1,
                );
                if (hasAdj) wpnBonus += singleExpDmg * 0.7;
              } else if (
                sid === "wpn_sunder" &&
                (e.defending || e.def >= 2 || e.hp >= e.maxHp * 0.5)
              ) {
                wpnBonus += 3.5;
              } else if (
                sid === "wpn_hunters_mark" &&
                !e.marked &&
                e.hp >= 16
              ) {
                wpnBonus += 3.5;
              } else if (sid === "wpn_knockback_bolt" && e.grid?.row === 0) {
                wpnBonus += 3.5;
              } else if (
                sid === "wpn_polarity_swap" &&
                e.grid?.row === 1 &&
                !e.weakened
              ) {
                wpnBonus += 2.0;
              }
              const killBonus =
                pv.lethal === "sure" ? 8 : pv.lethal === "maybe" ? 3 : 0;
              const crystalBonus = e.id === "ice_crystal" ? 9 : 0;
              const skillBonus = sid ? 1.5 : 0;
              const sc =
                expDmg + wpnBonus + killBonus + crystalBonus + skillBonus;
              if (sc > bestAct.score) {
                bestAct = {
                  kind: sid ? "skill" : "attack",
                  skillId: sid,
                  target: e,
                  score: sc,
                  focused: useFocus,
                };
              }
            }
          }
          chosenAction = bestAct;
        }

        if (chosenAction && chosenAction.kind === "attack") {
          for (const sid of availSkills) {
            ensureSkillMetric(metrics, sid).skippedForAttack++;
          }
          if (chosenAction.focused && (hero.focus || 0) > 0) hero.focus--;
          performAttack(
            state,
            act,
            { kind: "enemy", ref: chosenAction.target },
            {
              focused: chosenAction.focused,
              accBonus: chosenAction.focused ? 0.25 : 0,
              critBonus: chosenAction.focused ? 0.15 : 0,
              pierceBonus: chosenAction.focused ? 2 : 0,
              normalAttack: true,
            },
          );
        } else if (chosenAction && chosenAction.kind === "skill") {
          const sid = chosenAction.skillId;
          const sm = ensureSkillMetric(metrics, sid);
          if (chosenAction.focused && (hero.focus || 0) > 0) hero.focus--;

          const partyHpBefore = snapshotTeamHp();
          const enemyHpBefore = snapshotEnemiesHp();
          const wasWeakMap = new Map(
            c.enemies.map((e) => [e.uid, !!e.weakened]),
          );
          const wasStunMap = new Map(
            c.enemies.map((e) => [e.uid, !!(e.stunned || e.frozen)]),
          );

          const res = performSkill(state, act, sid, chosenAction.target, {
            focused: chosenAction.focused,
          });

          const healDone = Math.max(0, snapshotTeamHp() - partyHpBefore);
          const dmgDone = Math.max(0, enemyHpBefore - snapshotEnemiesHp());
          sm.uses++;
          sm.healTotal += healDone;
          sm.dmgTotal += dmgDone;

          if (sid === "bulwark") {
            defSource.set(hero.id, "bulwark");
            bulwarkPending.set(hero.id, false);
          } else if (sid === "wpn_riposte") {
            defSource.set(hero.id, "wpn_riposte");
          } else if (sid === "wpn_arcane_rune") {
            defSource.set(hero.id, "wpn_arcane_rune");
          } else if (sid === "holy_mend") {
            const shielded = state.party.find((h) => h.defending);
            if (shielded) defSource.set(shielded.id, "holy_mend");
          } else if (sid === "smoke_step" && hero.defending) {
            defSource.set(hero.id, "smoke_step");
          } else if (hero.supports?.[sid]?.includes("ward") && hero.defending) {
            defSource.set(hero.id, sid);
          }

          for (const e of c.enemies) {
            if (e.weakened && !wasWeakMap.get(e.uid))
              weakSource.set(e.uid, sid);
            if ((e.stunned || e.frozen) && !wasStunMap.get(e.uid)) {
              ccSource.set(e.uid, sid);
            }
          }

          const anyEffect =
            res?.hit &&
            (dmgDone > 0 ||
              healDone > 0 ||
              res.summonedUid ||
              res.stunned ||
              res.frozen ||
              res.chilled ||
              res.riposte ||
              res.runePlaced ||
              sid === "bulwark" ||
              sid === "raise_dead" ||
              sid === "wpn_riposte" ||
              sid === "wpn_arcane_rune");
          if (!anyEffect) sm.wasted++;
        }
      }
    }

    recordKnockouts(
      act.kind === "enemy" ? act.ref.id : "hazard",
      turnLethalInfo,
    );
    end = checkCombatEnd(state);
    if (end) break;
    advanceCombat(state);
    recordKnockouts("hazard");
    end = checkCombatEnd(state);
  }

  if (!end) end = attemptFlee(state) ? "fled" : "defeat";

  let result = end;
  if (end === "victory") {
    const baseKills = c.enemies.filter((e) => !e.summoned).length;
    state.stats.kills += baseKills;
    if (c.patrolId) removePatrol(state, c.patrolId);
    if (onVictory) {
      onVictory(state, baseKills);
    } else {
      onCombatVictory(state, baseKills, zone);
    }
  } else if (end === "fled") {
    if (c.patrolId) onPatrolFled(state, c.patrolId);
    for (const h of state.party) {
      h.defending = false;
      h.weakened = false;
      h.stunned = false;
      h.chilled = 0;
      h.frozen = false;
      h._oathCharge = 0;
      h._salveBuff = false;
      h._oilBuff = false;
      delete h.cds;
    }
  } else if (end === "defeat") {
    const cause = opts.boss
      ? "boss"
      : opts.dungeonKey
        ? "dungeon"
        : opts.patrolId
          ? "patrol"
          : "combat";
    metrics.wipeCauses[cause] = (metrics.wipeCauses[cause] || 0) + 1;
  }

  state.combat = null;
  if (result === "victory" && opts.boss) {
    state.phase = "won";
  } else if (result === "defeat") {
    state.phase = "over";
  } else {
    state.phase = "explore";
  }
  return result;
}

// ---------- Посещение города ----------
function visitTown(state, cell, key, botRng, metrics, runState, profile) {
  runState.townVisits++;
  if (runState._detourGoal === key) {
    runState.townDetours++;
    runState._detourGoal = null;
  }
  const z = cell.zone || 1;
  if (!cell.shop) {
    const zShop = zoneShop(z);
    const tier = Math.min(
      MAX_ZONE + 1,
      1 + Math.floor((state.turn - 1) / 8) + zShop.tierBonus,
    );
    cell.shop = [
      rollLootItem(state.rng, tier, zShop.baseRarity, z, state.party, false),
      rollLootItem(state.rng, tier, zShop.topRarity, z, state.party, false),
      rollLootItem(state.rng, tier, zShop.baseRarity, z, state.party, false),
      rollLootItem(
        state.rng,
        tier + 1,
        zShop.baseRarity,
        z,
        state.party,
        false,
      ),
    ];
  }
  if (!cell.supportShop) {
    const cnt = z >= 2 ? 2 : 1;
    const list = [];
    for (let i = 0; i < cnt; i++) {
      const sgId = rollSupportGem(state.rng, state.party, z, true, list);
      if (sgId && !list.includes(sgId)) list.push(sgId);
    }
    cell.supportShop = list;
  }
  ensureTownContract(state, cell);
  onTownVisit(state, key);

  for (const ct of [...(state.contracts || [])]) {
    if (canTurnInContract(ct, key)) claimContract(state, ct.id, 0, key);
  }
  if (
    profile !== "speedrunner" &&
    cell.contract &&
    !cell.contractTaken &&
    (state.contracts || []).length < MAX_ACTIVE_CONTRACTS
  ) {
    acceptContract(state, key);
  }

  for (const h of state.party) {
    if (h.hp <= 0 && state.gold >= 30) {
      state.gold -= 30;
      runState.goldSpentRest += 30;
      h.hp = h.maxHp;
      h.injured = false;
    }
  }
  const needRest = state.party.some(
    (h) => h.hp > 0 && (h.hp < h.maxHp || h.focus < h.maxFocus || h.injured),
  );
  if (needRest && state.gold >= 15) {
    state.gold -= 15;
    runState.goldSpentRest += 15;
    for (const h of state.party) {
      if (h.hp > 0) {
        h.hp = h.maxHp;
        h.focus = h.maxFocus;
        h.injured = false;
      }
    }
  }

  const hasForge = ZONES[z]?.hasForge === true;
  manageParty(state, botRng, metrics, runState, profile);

  const buyBestShopGear = () => {
    let bought = 0;
    for (let i = (cell.shop || []).length - 1; i >= 0; i--) {
      const ref = cell.shop[i];
      const it = getItem(ref);
      if (!it || state.gold < it.price) continue;
      let bestH = null;
      let bestGain = 3;
      for (const h of state.party) {
        if (!canHeroEquip(h, it)) continue;
        const g = itemScore(it) - itemScore(getItem(h[it.slot]));
        if (g > bestGain) {
          bestGain = g;
          bestH = h;
        }
      }
      if (bestH) {
        state.gold -= it.price;
        runState.goldSpentShop += it.price;
        runState.shopBuys++;
        runState.shopScoreGain += bestGain;
        cell.shop.splice(i, 1);
        const old = swapEquip(bestH, ref);
        if (old) state.stash.push(old);
        bought++;
      }
    }
    return bought;
  };

  if (profile !== "speedrunner") {
    let bought = buyBestShopGear();
    let rerollsHere = 0;
    while (rerollsHere < 2 && (cell.rerolls || 0) < 3) {
      const rPrice = shopRerollPrice(cell);
      const hasWeakSlot = state.party.some(
        (h) =>
          itemScore(getItem(h.weapon)) < 16 || itemScore(getItem(h.armor)) < 10,
      );
      if (state.gold < rPrice + 140 || (bought > 0 && !hasWeakSlot)) break;

      state.gold -= rPrice;
      runState.shopRerolls++;
      runState.goldSpentReroll += rPrice;
      const n = (cell.rerolls || 0) + 1;
      cell.rerolls = n;
      const rrng = makeRng(`${state.seed}:reroll:${key}:${n}`);
      const zShop = zoneShop(z);
      const tier = Math.min(
        MAX_ZONE + 1,
        1 + Math.floor((state.turn - 1) / 8) + zShop.tierBonus,
      );
      cell.shop = [
        rollLootItem(rrng, tier, zShop.baseRarity, z, state.party, false),
        rollLootItem(rrng, tier, zShop.topRarity, z, state.party, false),
        rollLootItem(rrng, tier, zShop.baseRarity, z, state.party, false),
        rollLootItem(rrng, tier + 1, zShop.baseRarity, z, state.party, false),
      ];
      const cnt = z >= 2 ? 2 : 1;
      const list = [];
      for (let i = 0; i < cnt; i++) {
        const sgId = rollSupportGem(rrng, state.party, z, true, list);
        if (sgId && !list.includes(sgId)) list.push(sgId);
      }
      cell.supportShop = list;
      rerollsHere++;
      bought = buyBestShopGear();
    }
  }

  for (let i = state.stash.length - 1; i >= 0; i--) {
    const it = getItem(state.stash[i]);
    if (!it || it.locked) continue;
    if (hasForge && i > 0) {
      salvageItem(state, i);
    } else if (itemValue(it) > 0) {
      state.gold += itemValue(it);
      state.stash.splice(i, 1);
    }
  }

  const targetPotions = profile === "speedrunner" ? 2 : 4;
  while (
    (state.bag.potion || 0) < targetPotions &&
    state.gold >= CONSUMABLES.potion.price + 20
  ) {
    state.gold -= CONSUMABLES.potion.price;
    runState.goldSpentShop += CONSUMABLES.potion.price;
    state.bag.potion = (state.bag.potion || 0) + 1;
  }
  while (
    profile !== "speedrunner" &&
    (state.bag.bomb || 0) < 2 &&
    state.gold >= CONSUMABLES.bomb.price + 30
  ) {
    state.gold -= CONSUMABLES.bomb.price;
    runState.goldSpentShop += CONSUMABLES.bomb.price;
    state.bag.bomb = (state.bag.bomb || 0) + 1;
  }

  if (profile !== "speedrunner") {
    const avgLvl =
      state.party.reduce((sum, h) => sum + h.level, 0) / state.party.length;
    const buyBuffStock = (id, target, reserve) => {
      const price = CONSUMABLES[id].price;
      while ((state.bag[id] || 0) < target && state.gold >= price + reserve) {
        state.gold -= price;
        runState.goldSpentShop += price;
        state.bag[id] = (state.bag[id] || 0) + 1;
      }
    };
    if (z >= 3 || avgLvl >= 4) buyBuffStock("warm_brew", 2, 60);
    if (z >= 2 || avgLvl >= 3) buyBuffStock("holy_oil", 2, 60);
    if (z >= 2) buyBuffStock("clarity_tea", 1, 70);
    if (z >= 3) buyBuffStock("salamander_salve", 1, 70);
  }

  if (hasForge && profile !== "speedrunner") {
    for (const h of state.party) {
      for (const slot of ["weapon", "armor"]) {
        const cost = upgradeCost(h[slot]);
        if (
          cost &&
          (state.shards || 0) >= cost.shards &&
          state.gold >= cost.gold
        ) {
          runState.goldSpentForge += cost.gold;
          upgradeItem(state, h, slot);
        }
      }
      for (const slot of ["weapon", "armor", "trinket"]) {
        while ((state.gems || []).length > 0) {
          const cur = getItem(h[slot]);
          if (!cur || h[slot] === "none") break;
          if ((cur.gems?.length || 0) >= socketsForItem(cur)) {
            const sCost = addSocketCost(h[slot]);
            if (sCost && state.gold >= sCost + 80) {
              if (addSocket(state, h, slot)) {
                runState.goldSpentForge += sCost;
                continue;
              }
            }
            break;
          }
          const gid = state.gems.shift();
          const next = cloneItemInstance(h[slot]);
          next.gems.push(gid);
          swapEquip(h, next);
        }
      }
    }
  }

  manageParty(state, botRng, metrics, runState, profile);
}

// ---------- Подземелье ----------
function runDungeon(state, key, botRng, metrics, runState, profile) {
  metrics.dungeonEntries++;
  const run = createDungeonRun(state, key);

  const th = run.theme;
  const bestHero = state.party
    .filter((h) => h.hp > 0)
    .sort((a, b) => b.stats[th.stat] - a.stats[th.stat])[0];
  if (!bestHero) return;

  if ((state.bag.bomb || 0) > 0 && bestHero.stats[th.stat] < 7) {
    runState.bombsUsed++;
    applyDungeonEntryOutcome(state, "bomb");
  } else {
    state.pendingEvent = { kind: "dungeon_entry", cellKey: key };
    const focusUse = (bestHero.focus || 0) >= 2 ? 1 : 0;
    resolveDungeonEntryRoll(state, bestHero.id, focusUse);
    const res = applyDungeonEntryOutcome(state, "check");
    state.pendingEvent = null;
    if (!res.ok) {
      state.dungeonRun = null;
      state.phase = "over";
      metrics.dungeonWipes++;
      metrics.wipeCauses.dungeon = (metrics.wipeCauses.dungeon || 0) + 1;
      return;
    }
  }

  while (state.dungeonRun && state.phase !== "over") {
    const setup = getDungeonCombatSetup(state);
    const outcome = runCombat(
      state,
      setup.enemyIds,
      setup.opts,
      metrics,
      runState,
      profile,
      (st, baseKills) => {
        if (st.dungeonRun.roomIdx < 2) {
          const cell = st.map.cells.get(key);
          const roomRew = calcDungeonRoomRewards(
            st,
            st.dungeonRun.roomIdx,
            cell,
          );
          if (!roomRew.alreadyPaid) {
            st.gold += roomRew.gold;
            for (const h of st.party) gainXp(st, h, roomRew.xp);
          }
          onCombatVictory(st, baseKills, currentZone(st));
          reviveDowned(st);
          st.dungeonRun.roomIdx++;
        } else {
          combatRewards(st);
          reviveDowned(st);
          completeDungeonRun(st);
          onDungeonCleared(st, key);
          onCombatVictory(st, baseKills, currentZone(st));
          metrics.dungeonClears++;
          runState.dungeonsCleared++;
        }
      },
    );
    if (outcome === "defeat") {
      state.dungeonRun = null;
      metrics.dungeonWipes++;
      return;
    }
    if (outcome === "fled") {
      state.dungeonRun = null;
      return;
    }
    manageParty(state, botRng, metrics, runState, profile);
  }
}

// ---------- Прибытие на клетку ----------
function resolveArrival(state, cell, botRng, metrics, runState, profile) {
  const key = hexKey(cell.q, cell.r);
  const patrol = patrolAt(state, cell.q, cell.r);
  if (patrol) {
    runState.patrolsFought++;
    const mood = patrolMood(state, patrol);
    const out = runCombat(
      state,
      [...patrol.enemies],
      { patrolId: patrol.id, patrolReward: rewardTierForMood(mood) },
      metrics,
      runState,
      profile,
      (st, baseKills) => {
        combatRewards(st);
        reviveDowned(st);
        onCombatVictory(st, baseKills, currentZone(st));
      },
    );
    if (out === "victory")
      manageParty(state, botRng, metrics, runState, profile);
    return;
  }

  switch (cell.poi) {
    case "town":
      visitTown(state, cell, key, botRng, metrics, runState, profile);
      return;
    case "dungeon":
      if (!cell.used && profile !== "speedrunner") {
        runDungeon(state, key, botRng, metrics, runState, profile);
      }
      return;
    case "shrine":
      if (!cell.used) {
        const hero = state.party.find((h) => h.hp > 0);
        if (hero) {
          shrineBless(state, hero, CLASSES[hero.classId].primary);
          cell.used = true;
          onPoiUsed(state, key);
        }
      }
      return;
    case "lore":
      if (!cell.used) {
        cell.used = true;
        loreStone(state);
        onPoiUsed(state, key);
      }
      return;
    case "boss": {
      if (runState.forceAwake) state.bossEmpowered = true;
      metrics.bossReached++;
      runState.reachedBoss = true;
      runState.bossGoldLeft = state.gold;
      runState.bossGearScore =
        state.party.reduce(
          (s, h) =>
            s + itemScore(h.weapon) + itemScore(h.armor) + itemScore(h.trinket),
          0,
        ) / state.party.length;
      metrics.bossTurnSum += state.turn;
      metrics.bossTurnMin = Math.min(metrics.bossTurnMin, state.turn);
      metrics.bossTurnMax = Math.max(metrics.bossTurnMax, state.turn);
      if (state.bossEmpowered) metrics.bossEmpoweredRuns++;
      else metrics.bossNormalRuns++;
      const hpPct =
        state.party.reduce((s, h) => s + Math.max(0, h.hp), 0) /
        Math.max(
          1,
          state.party.reduce((s, h) => s + h.maxHp, 0),
        );
      metrics.bossEntryHpPctSum += hpPct;
      metrics.bossFocusSum += state.party.reduce(
        (s, h) => s + (h.hp > 0 ? h.focus || 0 : 0),
        0,
      );
      metrics.bossMaxFocusSum += state.party.reduce(
        (s, h) => s + (h.hp > 0 ? h.maxFocus || 3 : 0),
        0,
      );

      createBossRun(state);
      let bossWon = false;
      while (state.bossRun && state.phase !== "over") {
        const setup = getBossCombatSetup(state);
        const out = runCombat(
          state,
          setup.enemyIds,
          setup.opts,
          metrics,
          runState,
          profile,
        );
        if (out === "victory") {
          if (state.bossRun.phaseIdx < state.bossRun.total - 1) {
            reviveDowned(state);
            applyBossPhaseBreather(state);
            state.bossRun.phaseIdx++;
            manageParty(state, botRng, metrics, runState, profile);
          } else {
            state.bossRun = null;
            bossWon = true;
            break;
          }
        } else {
          state.bossRun = null;
          break;
        }
      }
      if (bossWon) {
        state.phase = "won";
        if (state.bossEmpowered) metrics.bossEmpoweredWins++;
        else metrics.bossNormalWins++;
      }
      return;
    }
    default: {
      const ev = pickArrivalEvent(state);
      if (!ev) return;
      const def = ev.def;
      if (def.choices) {
        const avail = def.choices
          .map((ch, idx) => ({ ch, idx }))
          .filter(({ ch }) => checkEventChoice(state, ch).ok);
        const autoGood = avail.find(
          ({ ch }) => ch.kind === "auto" && ch.tone !== "bad",
        );
        const diceCh = avail.find(({ ch }) => ch.kind === "dice");
        const picked = autoGood || diceCh || avail[0];
        if (!picked) return;
        if (picked.ch.kind === "auto") {
          applyAutoChoice(state, def, picked.ch);
          if (!partyAlive(state)) {
            state.phase = "over";
            metrics.wipeCauses.event = (metrics.wipeCauses.event || 0) + 1;
          }
        } else if (picked.ch.kind === "combat") {
          const out = runCombat(
            state,
            picked.ch.enemies || ["bandit", "goblin"],
            {},
            metrics,
            runState,
            profile,
            (st, baseKills) => {
              combatRewards(st);
              reviveDowned(st);
              onCombatVictory(st, baseKills, currentZone(st));
            },
          );
          if (out === "victory")
            manageParty(state, botRng, metrics, runState, profile);
        } else {
          const ch = picked.ch;
          const hero = state.party
            .filter((h) => h.hp > 0)
            .sort((a, b) => b.stats[ch.stat] - a.stats[ch.stat])[0];
          if (!hero) return;
          const dice = eventDiceForHero(hero, ch.stat, ch.dice);
          const focus =
            profile !== "speedrunner" && (hero.focus || 0) >= 2 && ch.need >= 4
              ? 1
              : 0;
          hero.focus -= focus;
          state.pendingEvent = { kind: "dice", heroId: hero.id };
          const roll = rollSkillCheck(
            state.rng,
            hero.stats[ch.stat],
            dice,
            focus,
          );
          const alive = applyEventOutcome(
            state,
            def,
            roll.successes >= ch.need,
            ch,
          );
          state.pendingEvent = null;
          if (!alive) {
            state.phase = "over";
            metrics.wipeCauses.event = (metrics.wipeCauses.event || 0) + 1;
          }
        }
      }
    }
  }
}

// ---------- Выбор цели маршрута по профилю игрока ----------
function chooseGoal(state, dist, profile, runState) {
  runState._detourGoal = null;
  const avgLvl =
    state.party.reduce((s, h) => s + h.level, 0) / state.party.length;
  const avgHp =
    state.party.reduce((s, h) => s + h.hp / h.maxHp, 0) / state.party.length;
  const hasDowned = state.party.some((h) => h.hp <= 0);
  const vis = visionRadius(state);
  const bossPos = state.map.boss;
  const bossKey = hexKey(bossPos.q, bossPos.r);
  const bossCell = state.map.cells.get(bossKey);
  const bossKnown = !!(bossCell?.seen && dist.has(bossKey));
  const bossDist = bossKnown
    ? dist.get(bossKey)
    : Math.round(hexDist(state.pos.q, state.pos.r, bossPos.q, bossPos.r) * 1.4);
  const turnsLeftToWake = bossWakeTurn(state) - state.turn;

  // Лечение только в уже открытых городах
  const healCut = profile === "speedrunner" ? 0.4 : 0.58;
  if (hasDowned || avgHp < healCut) {
    let bestTown = null;
    let bestD = Infinity;
    for (const [k, c] of state.map.cells.entries()) {
      if (!c.seen || c.poi !== "town") continue;
      const d = dist.get(k) ?? Infinity;
      if (d < bestD) {
        bestD = d;
        bestTown = k;
      }
    }
    if (bestTown && bestD <= (profile === "speedrunner" ? 6 : 16)) {
      runState._detourGoal = bestTown;
      return bestTown;
    }
  }

  // Граница тумана: открытые достижимые клетки рядом с неоткрытыми
  const frontiers = [];
  for (const [k, d] of dist.entries()) {
    if (d === 0) continue;
    const c = state.map.cells.get(k);
    if (!c || !c.seen) continue;
    const hasUnseenNb = hexNeighbors(c.q, c.r).some(([nq, nr]) => {
      const nb = state.map.cells.get(hexKey(nq, nr));
      return nb && !nb.seen;
    });
    if (hasUnseenNb) frontiers.push({ k, c, d });
  }

  const pickCompassFrontier = () => {
    if (!frontiers.length) return bossKey;
    let bestF = frontiers[0].k;
    let bestScore = -Infinity;
    for (const f of frontiers) {
      const dBoss = hexDist(f.c.q, f.c.r, bossPos.q, bossPos.r);
      const sc = -dBoss * 2.5 - f.d * 0.45;
      if (sc > bestScore) {
        bestScore = sc;
        bestF = f.k;
      }
    }
    return bestF;
  };

  // Спидраннер идёт по компасу Лича (заглядывая лишь в открытое рядом)
  if (profile === "speedrunner") {
    for (const [k, c] of state.map.cells.entries()) {
      if (c.seen && (c.poi === "shrine" || c.poi === "lore") && !c.used) {
        const d = dist.get(k) ?? Infinity;
        if (d <= 2) return k;
      }
    }
    return bossKnown ? bossKey : pickCompassFrontier();
  }

  if (profile === "optimizer") {
    const ready =
      avgLvl >= 5.2 || turnsLeftToWake <= Math.ceil(bossDist / 3) + 4;
    if (ready) return bossKnown ? bossKey : pickCompassFrontier();
  } else if (profile === "explorer") {
    const doneEnough =
      (runState.dungeonsCleared >= 4 && avgLvl >= 6) ||
      turnsLeftToWake <= Math.ceil(bossDist / 3) - 2;
    if (doneEnough) return bossKnown ? bossKey : pickCompassFrontier();
  }

  let bestKey = bossKnown ? bossKey : pickCompassFrontier();
  let bestScore = -Infinity;

  // 1. Только открытые точки интереса и видимые в радиусе обзора патрули
  for (const [k, c] of state.map.cells.entries()) {
    if (!c.seen) continue;
    const d = dist.get(k);
    if (!Number.isFinite(d) || d === 0) continue;
    let val = 0;
    if (c.poi === "shrine" && !c.used) val = profile === "explorer" ? 55 : 45;
    else if (c.poi === "lore" && !c.used)
      val = profile === "explorer" ? 45 : 35;
    else if (
      c.poi === "dungeon" &&
      !c.used &&
      avgLvl >= (c.zone || 1) + (profile === "explorer" ? 0 : 0.3) &&
      avgHp > 0.65
    ) {
      val = profile === "explorer" ? 85 : 60;
    } else if (
      c.poi === "town" &&
      (state.contracts || []).some((ct) => canTurnInContract(ct, k))
    ) {
      val = 65;
    } else if (hexDist(c.q, c.r, state.pos.q, state.pos.r) <= vis) {
      const pat = patrolAt(state, c.q, c.r);
      if (pat && avgHp > 0.7) {
        const mood = patrolMood(state, pat);
        if (mood !== "chase" || avgLvl >= (c.zone || 1) + 1) {
          val = profile === "explorer" ? 38 : 26;
        }
      }
    }
    if (val <= 0) continue;
    const distWeight = profile === "explorer" ? 2.4 : 3.5;
    const sc = val - d * distWeight;
    if (sc > bestScore) {
      bestScore = sc;
      bestKey = k;
    }
  }

  // 2. Разведка границы тумана (когда ближайшие открытые POI уже пройдены)
  for (const f of frontiers) {
    const zDiff = (f.c.zone || 1) - avgLvl;
    const zonePenalty = zDiff > 1.2 ? (zDiff - 1.2) * 18 : 0;
    const dBoss = hexDist(f.c.q, f.c.r, bossPos.q, bossPos.r);
    const compassNudge = avgLvl >= 2.2 ? Math.max(0, 18 - dBoss) * 0.45 : 0;
    const baseExpVal = profile === "explorer" ? 36 : 28;
    const distWeight = profile === "explorer" ? 2.2 : 3.0;
    const sc = baseExpVal + compassNudge - zonePenalty - f.d * distWeight;
    if (sc > bestScore) {
      bestScore = sc;
      bestKey = f.k;
    }
  }

  return bestKey;
}

// ---------- Один поход ----------
function simulateRun(
  seed,
  partyClasses,
  maxTurns,
  profile,
  metrics,
  forceAwake = false,
) {
  const state = newGameState(seed, partyClasses);
  const botRng = makeRng(`${seed}:bot:${profile}`);
  const runState = {
    forceAwake,
    potionsUsed: 0,
    elixirsUsed: 0,
    bombsUsed: 0,
    buffsUsed: 0,
    dungeonsCleared: 0,
    patrolsFought: 0,
    townVisits: 0,
    townDetours: 0,
    _detourGoal: null,
    shopBuys: 0,
    shopScoreGain: 0,
    shopRerolls: 0,
    goldSpentReroll: 0,
    goldSpentShop: 0,
    goldSpentRest: 0,
    goldSpentForge: 0,
    bossGoldLeft: null,
    bossGearScore: null,
    reachedBoss: false,
    pickedPerks: new Set(),
  };

  spawnInitialPatrols(state);

  const startCell = cellAt(state, state.pos.q, state.pos.r);
  if (startCell?.poi === "town") {
    visitTown(
      state,
      startCell,
      hexKey(startCell.q, startCell.r),
      botRng,
      metrics,
      runState,
      profile,
    );
  }

  while (state.phase === "explore" && state.turn <= maxTurns) {
    manageParty(state, botRng, metrics, runState, profile);

    if (profile === "speedrunner") {
      for (const h of state.party) {
        if (h.hp > 0 && (h.focus || 0) > 0 && state.ap < 6) {
          h.focus--;
          state.ap++;
        }
      }
    }

    let replan = 0;
    turnMove: while (
      state.ap > 0 &&
      state.phase === "explore" &&
      replan++ < 8
    ) {
      const avgHp =
        state.party.reduce((s, h) => s + h.hp / h.maxHp, 0) /
        state.party.length;
      const { dist, prev } = findNearestTargets(
        state,
        profile === "speedrunner",
        avgHp < 0.72,
      );
      const goalKey = chooseGoal(state, dist, profile, runState);
      const path = reconstructPath(prev, goalKey);
      if (!path.length) break;

      for (let pi = 0; pi < path.length; pi++) {
        const nextKey = path[pi];
        if (state.ap <= 0 || state.phase !== "explore") break turnMove;
        const [nq, nr] = nextKey.split(",").map(Number);
        const nextCell = cellAt(state, nq, nr);
        const cost = getMovementCost(state, nextCell);
        if (!Number.isFinite(cost) || cost > state.ap) {
          const fHero = state.party.find((h) => h.hp > 0 && (h.focus || 0) > 0);
          if (cost === state.ap + 1 && fHero) {
            fHero.focus--;
            state.ap++;
          } else {
            break turnMove;
          }
        }

        state.ap -= cost;
        state.pos = { q: nq, r: nr };
        state.stats.steps++;
        revealAround(state);
        const hadPatrol = !!patrolAt(state, nq, nr);
        resolveArrival(state, nextCell, botRng, metrics, runState, profile);
        if (state.phase !== "explore") break turnMove;
        const nextPathKey = path[pi + 1];
        const nextHasPatrol =
          nextPathKey &&
          !!patrolAt(state, ...nextPathKey.split(",").map(Number));
        if (nextCell.poi || hadPatrol || nextHasPatrol) break;
      }
    }

    if (state.phase !== "explore") break;

    state.turn++;
    state.ap = AP_PER_TURN;
    state.threat++;
    onTurnAdvance(state);
    advanceWeather(state);
    revealAround(state);
    if (state.turn >= bossWakeTurn(state)) state.bossEmpowered = true;
    maybeRespawnPatrol(state);
    const caught = stepPatrols(state);
    if (caught) {
      runState.patrolsFought++;
      const mood = patrolMood(state, caught);
      const out = runCombat(
        state,
        [...caught.enemies],
        {
          patrolId: caught.id,
          patrolReward: rewardTierForMood(mood),
          ambushed: true,
        },
        metrics,
        runState,
        profile,
        (st, baseKills) => {
          combatRewards(st);
          reviveDowned(st);
          onCombatVictory(st, baseKills, currentZone(st));
        },
      );
      if (out === "victory")
        manageParty(state, botRng, metrics, runState, profile);
    }
  }

  const won = state.phase === "won";
  const over = state.phase === "over";
  const timeout = !won && !over;
  const avgLvl =
    state.party.reduce((s, h) => s + h.level, 0) / state.party.length;

  for (const pid of runState.pickedPerks) {
    const pm = ensurePerkMetric(metrics, pid);
    pm.byProfile[profile].picked++;
    if (won) {
      pm.wins++;
      pm.byProfile[profile].wins++;
    }
  }

  for (const h of state.party) {
    for (const slot of ["weapon", "armor", "trinket"]) {
      const it = getItem(h[slot]);
      if (!it || h[slot] === "none") continue;
      const baseName = it.name.replace(/\s*\+\d+$/, "");
      const rec = (metrics.items[baseName] = metrics.items[baseName] || {
        uses: 0,
        wins: 0,
      });
      rec.uses++;
      if (won) rec.wins++;
    }
  }

  return {
    won,
    over,
    timeout,
    turns: state.turn,
    avgLvl,
    kills: state.stats.kills,
    potionsUsed: runState.potionsUsed + runState.elixirsUsed,
    bombsUsed: runState.bombsUsed,
    buffsUsed: runState.buffsUsed,
    dungeonsCleared: runState.dungeonsCleared,
    patrolsFought: runState.patrolsFought,
    townVisits: runState.townVisits,
    townDetours: runState.townDetours,
    shopBuys: runState.shopBuys,
    shopScoreGain: runState.shopScoreGain,
    shopRerolls: runState.shopRerolls,
    goldSpentReroll: runState.goldSpentReroll,
    goldSpentShop: runState.goldSpentShop,
    goldSpentRest: runState.goldSpentRest,
    goldSpentForge: runState.goldSpentForge,
    bossGoldLeft: runState.bossGoldLeft,
    bossGearScore: runState.bossGearScore,
    reachedBoss: runState.reachedBoss,
    bossEmpowered: !!state.bossEmpowered && runState.reachedBoss,
    party: state.party.map((h) => ({ classId: h.classId, level: h.level })),
  };
}

// ---------- Запуск батча и отчёты ----------
const pct = (a, b) => (b > 0 ? ((a / b) * 100).toFixed(1) + "%" : "0.0%");
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");

function runExperiment({
  activeProfiles,
  combos,
  seeds,
  seedPrefix,
  maxTurns,
  forceAwake,
  title,
  fullReport,
}) {
  const totalRuns = combos.length * seeds * activeProfiles.length;
  const metrics = {
    totalFights: 0,
    totalKOs: 0,
    fightsByZone: { 1: 0, 2: 0, 3: 0, 4: 0 },
    koByZone: { 1: 0, 2: 0, 3: 0, 4: 0 },
    classFightsZ34: {},
    koClassZ34: {},
    enemyEncounters: {},
    enemyKOs: {},
    lethalLog: [],
    dungeonEntries: 0,
    dungeonClears: 0,
    dungeonWipes: 0,
    dungeonKnockouts: 0,
    bossReached: 0,
    bossTurnSum: 0,
    bossTurnMin: Infinity,
    bossTurnMax: 0,
    bossEmpoweredRuns: 0,
    bossEmpoweredWins: 0,
    bossNormalRuns: 0,
    bossNormalWins: 0,
    bossEntryHpPctSum: 0,
    bossFocusSum: 0,
    bossMaxFocusSum: 0,
    wipeCauses: {},
    classKOs: {},
    skillStats: {},
    perkStats: {},
    items: {},
  };

  const profileStats = new Map();
  for (const p of activeProfiles) {
    profileStats.set(p, {
      runs: 0,
      wins: 0,
      losses: 0,
      timeouts: 0,
      winTurns: 0,
      lvlSum: 0,
      dungeons: 0,
      potions: 0,
      bombs: 0,
      buffs: 0,
      bossReached: 0,
      awakeBoss: 0,
      patrolsFought: 0,
      townVisits: 0,
      townDetours: 0,
      shopBuys: 0,
      shopScoreGain: 0,
      shopRerolls: 0,
      goldSpentReroll: 0,
      goldSpentShop: 0,
      goldSpentRest: 0,
      goldSpentForge: 0,
      bossGoldLeftSum: 0,
      bossGearScoreSum: 0,
    });
  }

  const compStats = new Map();
  const classStats = new Map();
  for (const cid of Object.keys(CLASSES)) {
    classStats.set(cid, { runs: 0, wins: 0, lvlSum: 0, killsSum: 0 });
  }

  let totalWins = 0;
  let totalLosses = 0;
  let totalTimeouts = 0;
  let winTurnsSum = 0;
  let allTurnsSum = 0;
  let winLvlSum = 0;
  let allLvlSum = 0;
  let totalPotions = 0;
  let totalBombs = 0;
  let totalBuffs = 0;

  console.log(
    `\n▶ ${title}: ${totalRuns} походов (${activeProfiles.join("/")} × ${combos.length} сост. × ${seeds} сидов, лимит ${maxTurns} х.${forceAwake ? ", ЛИЧ ПРИНУД. ПРОБУЖДЁН" : ""})...`,
  );

  let doneRuns = 0;
  const t0 = Date.now();
  for (const profile of activeProfiles) {
    const ps = profileStats.get(profile);
    for (const trio of combos) {
      const compKey = trio.join("+");
      let cs = compStats.get(compKey);
      if (!cs) {
        cs = {
          runs: 0,
          wins: 0,
          losses: 0,
          timeouts: 0,
          winTurns: 0,
          lvlSum: 0,
          byProfile: {
            optimizer: { runs: 0, wins: 0 },
            explorer: { runs: 0, wins: 0 },
            speedrunner: { runs: 0, wins: 0 },
          },
        };
        compStats.set(compKey, cs);
      }

      for (let s = 0; s < seeds; s++) {
        const seed = `${seedPrefix}-${compKey}-${s}`;
        const res = simulateRun(
          seed,
          trio,
          maxTurns,
          profile,
          metrics,
          forceAwake,
        );
        doneRuns++;

        ps.runs++;
        ps.lvlSum += res.avgLvl;
        ps.dungeons += res.dungeonsCleared;
        ps.potions += res.potionsUsed;
        ps.bombs += res.bombsUsed;
        ps.buffs += res.buffsUsed;
        ps.patrolsFought += res.patrolsFought;
        ps.townVisits += res.townVisits;
        ps.townDetours += res.townDetours;
        ps.shopBuys += res.shopBuys;
        ps.shopScoreGain += res.shopScoreGain;
        ps.shopRerolls += res.shopRerolls;
        ps.goldSpentReroll += res.goldSpentReroll;
        ps.goldSpentShop += res.goldSpentShop;
        ps.goldSpentRest += res.goldSpentRest;
        ps.goldSpentForge += res.goldSpentForge;
        if (res.reachedBoss) {
          ps.bossReached++;
          ps.bossGoldLeftSum += res.bossGoldLeft || 0;
          ps.bossGearScoreSum += res.bossGearScore || 0;
        }
        if (res.bossEmpowered) ps.awakeBoss++;

        cs.runs++;
        cs.lvlSum += res.avgLvl;
        cs.byProfile[profile].runs++;
        allTurnsSum += res.turns;
        allLvlSum += res.avgLvl;
        totalPotions += res.potionsUsed;
        totalBombs += res.bombsUsed;
        totalBuffs += res.buffsUsed;

        if (res.won) {
          totalWins++;
          ps.wins++;
          ps.winTurns += res.turns;
          cs.wins++;
          cs.byProfile[profile].wins++;
          cs.winTurns += res.turns;
          winTurnsSum += res.turns;
          winLvlSum += res.avgLvl;
        } else if (res.over) {
          totalLosses++;
          ps.losses++;
          cs.losses++;
        } else {
          totalTimeouts++;
          ps.timeouts++;
          cs.timeouts++;
        }

        for (const h of res.party) {
          const st = classStats.get(h.classId);
          st.runs++;
          if (res.won) st.wins++;
          st.lvlSum += h.level;
          st.killsSum += res.kills;
        }

        if (doneRuns % 15 === 0 || doneRuns === totalRuns) {
          const sec = ((Date.now() - t0) / 1000).toFixed(1);
          console.log(
            `  [${String(doneRuns).padStart(3)}/${totalRuns}] ${pct(doneRuns, totalRuns).padStart(6)} | ${profile.padEnd(11)} | побед: ${totalWins} | вайпов: ${totalLosses} | ${sec}с`,
          );
        }
      }
    }
  }
  const elapsedMs = Date.now() - t0;

  const koPerFight = metrics.totalFights
    ? (metrics.totalKOs / metrics.totalFights).toFixed(3)
    : "0.000";
  const avgBossTurn = metrics.bossReached
    ? fmt(metrics.bossTurnSum / metrics.bossReached)
    : "—";
  const bossFocusAvg = metrics.bossReached
    ? `${fmt(metrics.bossFocusSum / metrics.bossReached)} / ${fmt(metrics.bossMaxFocusSum / metrics.bossReached)} (${pct(metrics.bossFocusSum, metrics.bossMaxFocusSum)})`
    : "—";

  console.log(
    "\n======================================================================",
  );
  console.log(
    `👑 ${title} (${totalRuns} походов за ${(elapsedMs / 1000).toFixed(1)}с)`,
  );
  console.log(
    "======================================================================",
  );
  console.log(
    `Победы / Вайпы / Таймауты: ${totalWins} (${pct(totalWins, totalRuns)}) / ${totalLosses} (${pct(totalLosses, totalRuns)}) / ${totalTimeouts} (${pct(totalTimeouts, totalRuns)})`,
  );
  console.log(
    `Ср. ходов до победы:       ${totalWins ? fmt(winTurnsSum / totalWins) : "—"} (по всем: ${fmt(allTurnsSum / totalRuns)})`,
  );
  console.log(
    `Ср. уровень финала:        ${totalWins ? fmt(winLvlSum / totalWins) : "—"} (по всем: ${fmt(allLvlSum / totalRuns)})`,
  );
  console.log(
    `Ср. расход / данжей:       зелий ${fmt(totalPotions / totalRuns)}, бомб ${fmt(totalBombs / totalRuns)}, настоев ${fmt(totalBuffs / totalRuns)}, очищ. данжей ${fmt(metrics.dungeonClears / totalRuns)}`,
  );
  console.log(
    `Боёв / нокаутов:           ${metrics.totalFights} боёв, ${metrics.totalKOs} нокаутов (${koPerFight} / бой; ${fmt((metrics.totalKOs / Math.max(1, metrics.totalFights)) * 100)} / 100 боёв)`,
  );
  console.log(
    `Лич-Король:                дошли ${metrics.bossReached}/${totalRuns} (${pct(metrics.bossReached, totalRuns)}), ход входа ${avgBossTurn} (${metrics.bossTurnMin === Infinity ? "—" : metrics.bossTurnMin}–${metrics.bossTurnMax}), ОЗ ${pct(metrics.bossEntryHpPctSum, metrics.bossReached)}, Фокус ${bossFocusAvg}`,
  );
  console.log(
    `  • Непробуждённый Лич:    ${metrics.bossNormalWins}/${metrics.bossNormalRuns} побед (${pct(metrics.bossNormalWins, metrics.bossNormalRuns)})`,
  );
  console.log(
    `  • Пробуждённый Лич:      ${metrics.bossEmpoweredWins}/${metrics.bossEmpoweredRuns} побед (${pct(metrics.bossEmpoweredWins, metrics.bossEmpoweredRuns)}), при входе: ${pct(metrics.bossEmpoweredRuns, metrics.bossReached)}`,
  );
  console.log(
    `Подземелья:                заходов ${metrics.dungeonEntries}, очищ. ${metrics.dungeonClears} (${pct(metrics.dungeonClears, metrics.dungeonEntries)}), вайпов ${metrics.dungeonWipes} (${pct(metrics.dungeonWipes, metrics.dungeonEntries)}), нокаутов ${metrics.dungeonKnockouts}`,
  );
  console.log(
    `Причины вайпов:            ${
      Object.entries(metrics.wipeCauses)
        .map(([k, v]) => `${k}: ${v} (${pct(v, totalLosses)})`)
        .join(" | ") || "нет"
    }`,
  );

  console.log("\n--- Сравнение стилей игры и аудит экономики/экипировки ---");
  console.table(
    [...profileStats.entries()].map(([name, ps]) => ({
      Профиль: name,
      Winrate: pct(ps.wins, ps.runs),
      "Ср. ход": ps.wins ? fmt(ps.winTurns / ps.wins) : "—",
      "Ср. ур.": fmt(ps.lvlSum / ps.runs),
      Патрули: fmt(ps.patrolsFought / ps.runs),
      "Города (крюки)": `${fmt(ps.townVisits / ps.runs)} (${fmt(ps.townDetours / ps.runs)})`,
      "Покуп./заб.": fmt(ps.shopBuys / ps.runs),
      "Рероллы (🪙)": `${fmt(ps.shopRerolls / ps.runs)} (${fmt(ps.goldSpentReroll / ps.runs)})`,
      Настоев: fmt(ps.buffs / ps.runs),
      "Ср. +рейтинг": ps.shopBuys ? fmt(ps.shopScoreGain / ps.shopBuys) : "—",
      "Лавка/Кузн/Отд 🪙": `${fmt(ps.goldSpentShop / ps.runs)}/${fmt(ps.goldSpentForge / ps.runs)}/${fmt(ps.goldSpentRest / ps.runs)}`,
      "Золото у Лича": ps.bossReached
        ? fmt(ps.bossGoldLeftSum / ps.bossReached)
        : "—",
      "Сила шмота у Лича": ps.bossReached
        ? fmt(ps.bossGearScoreSum / ps.bossReached)
        : "—",
      "Пробужд. при входе": pct(ps.awakeBoss, ps.bossReached),
    })),
  );

  console.log("--- Составы отрядов (все 20, по профилям и в целом) ---");
  console.table(
    [...compStats.entries()]
      .map(([key, st]) => ({
        Состав: key
          .split("+")
          .map((c) => CLASSES[c].name)
          .join(" + "),
        Побед: `${st.wins}/${st.runs}`,
        "WR общ": pct(st.wins, st.runs),
        "Opt%": pct(st.byProfile.optimizer.wins, st.byProfile.optimizer.runs),
        "Exp%": pct(st.byProfile.explorer.wins, st.byProfile.explorer.runs),
        "Spd%": pct(
          st.byProfile.speedrunner.wins,
          st.byProfile.speedrunner.runs,
        ),
        "Ср. ходов": st.wins ? fmt(st.winTurns / st.wins) : "—",
        "Ср. ур.": fmt(st.lvlSum / st.runs),
        _wr: st.wins / st.runs,
      }))
      .sort((a, b) => b._wr - a._wr)
      .map(({ _wr, ...rest }) => rest),
  );

  // Сводка смертельных атак: связка Враг × Навык
  const lethalAgg = new Map();
  for (const lb of metrics.lethalLog) {
    const k = `${lb.killerName}::${lb.skill}`;
    let rec = lethalAgg.get(k);
    if (!rec) {
      rec = {
        killerName: lb.killerName,
        skill: lb.skill,
        kills: 0,
        dmgSum: 0,
        hpBeforeSum: 0,
        roundSum: 0,
        heavyKills: 0,
      };
      lethalAgg.set(k, rec);
    }
    rec.kills++;
    rec.dmgSum += lb.dmg;
    rec.hpBeforeSum += lb.hpBefore;
    rec.roundSum += lb.round;
    if (lb.hpBefore >= lb.maxHp * 0.5) rec.heavyKills++;
  }

  console.log("--- Смертельные атаки: топ связок (Враг × Навык) ---");
  console.table(
    [...lethalAgg.values()]
      .sort((a, b) => b.kills - a.kills)
      .slice(0, 12)
      .map((r) => ({
        Убийца: r.killerName,
        Навык:
          SKILLS[r.skill]?.name ||
          (r.skill === "attack" ? "Обычная атака" : r.skill),
        Нокаутов: r.kills,
        "Ср. урон": fmt(r.dmgSum / r.kills),
        "Ср. ОЗ до удара": fmt(r.hpBeforeSum / r.kills),
        "Ср. раунд": fmt(r.roundSum / r.kills),
        "С ≥50% ОЗ": pct(r.heavyKills, r.kills),
      })),
  );

  console.log(
    "--- Примеры самых жёстких смертельных ударов (топ-10 по урону) ---",
  );
  console.table(
    metrics.lethalLog
      .slice()
      .sort((a, b) => b.dmg - a.dmg)
      .slice(0, 10)
      .map((lb) => ({
        Профиль: lb.profile,
        Зона: `З${lb.zone}${lb.isBoss ? " 👑" : lb.isDungeon ? " 💀" : ""}`,
        Раунд: lb.round,
        Герой: CLASSES[lb.heroClass]?.name || lb.heroClass,
        "Было ОЗ": `${lb.hpBefore}/${lb.maxHp}`,
        Убийца: lb.killerName,
        Навык:
          SKILLS[lb.skill]?.name ||
          (lb.skill === "attack" ? "Атака" : lb.skill),
        Урон: lb.dmg,
      })),
  );

  if (fullReport) {
    console.log("--- Бои и нокауты по зонам (1–4) ---");
    console.table(
      [1, 2, 3, 4].map((z) => {
        const f = metrics.fightsByZone[z] || 0;
        const ko = metrics.koByZone[z] || 0;
        return {
          Зона: `Зона ${z} (${ZONES[z]?.name || ""})`,
          Боёв: f,
          Нокаутов: ko,
          "КО / бой": f ? (ko / f).toFixed(3) : "0.000",
          "КО / 100 боёв": f ? ((ko / f) * 100).toFixed(1) : "0.0",
        };
      }),
    );

    console.log("--- Классы (включая смертность в Зонах 3–4) ---");
    console.table(
      [...classStats.entries()]
        .map(([cid, st]) => {
          const f34 = metrics.classFightsZ34[cid] || 0;
          const ko34 = metrics.koClassZ34[cid] || 0;
          return {
            Класс: `${CLASSES[cid].emoji} ${CLASSES[cid].name}`,
            Winrate: pct(st.wins, st.runs),
            "Ср. ур.": fmt(st.lvlSum / st.runs),
            "КО/забег": fmt((metrics.classKOs[cid] || 0) / st.runs),
            "КО в З3–4": ko34,
            "КО/100 боёв З3–4": f34 ? ((ko34 / f34) * 100).toFixed(1) : "0.0",
            _wr: st.wins / st.runs,
          };
        })
        .sort((a, b) => b._wr - a._wr)
        .map(({ _wr, ...rest }) => rest),
    );

    console.log("--- Самые опасные враги (топ-12 по нокаутам) ---");
    console.table(
      Object.entries(metrics.enemyKOs)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([eid, ko]) => {
          const enc = metrics.enemyEncounters[eid] || 0;
          const e = ENEMIES[eid];
          return {
            Враг:
              eid === "hazard"
                ? "🔥 Огонь / Шипы / Камни"
                : `${e?.emoji || ""} ${e?.name || eid}`,
            "Боёв с ним": enc || "—",
            Нокаутов: ko,
            "КО / 100 боёв": enc ? ((ko / enc) * 100).toFixed(1) : "—",
          };
        }),
    );

    console.log("--- Эффективность навыков ---");
    console.table(
      Object.entries(metrics.skillStats)
        .sort((a, b) => b[1].uses - a[1].uses)
        .map(([sid, st]) => ({
          Навык: `${SKILLS[sid]?.emoji || ""} ${SKILLS[sid]?.name || sid}`,
          Доступен: st.available,
          Применён: st.uses,
          "Pick%": pct(st.uses, st.available),
          "Пропуск→Атака": st.skippedForAttack,
          "Ср. урон": st.uses ? fmt(st.dmgTotal / st.uses) : "0.0",
          "Хил сумм.": st.healTotal,
          "Предотвр. урон": st.dmgPrevented,
          "Впустую %": pct(st.wasted, st.uses),
        })),
    );

    console.log("--- Таланты (доступность и Winrate по профилям) ---");
    console.table(
      Object.entries(metrics.perkStats)
        .map(([pid, st]) => ({
          Талант: `${PERKS[pid]?.emoji || ""} ${PERKS[pid]?.name || pid}`,
          Класс: CLASSES[PERKS[pid]?.classId]?.name || "",
          Предл: st.offered,
          Выбр: st.picked,
          "Pick%": pct(st.picked, st.offered),
          "WR общ": pct(st.wins, st.picked),
          "WR Opt": pct(
            st.byProfile.optimizer.wins,
            st.byProfile.optimizer.picked,
          ),
          "WR Exp": pct(
            st.byProfile.explorer.wins,
            st.byProfile.explorer.picked,
          ),
          "WR Spd": pct(
            st.byProfile.speedrunner.wins,
            st.byProfile.speedrunner.picked,
          ),
          _wr: st.picked ? st.wins / st.picked : 0,
        }))
        .sort((a, b) => b._wr - a._wr)
        .map(({ _wr, ...rest }) => rest),
    );

    console.log("--- Топ экипировки на финише (топ-15) ---");
    console.table(
      Object.entries(metrics.items)
        .sort((a, b) => b[1].uses - a[1].uses)
        .slice(0, 15)
        .map(([name, rec]) => ({
          Предмет: name,
          Встретился: rec.uses,
          "Winrate с ним": pct(rec.wins, rec.uses),
        })),
    );
  }

  const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);
  const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
  const pctNum = (a, b) => (b > 0 ? r1((a / b) * 100) : 0);

  return {
    summary: {
      totalRuns,
      wins: totalWins,
      losses: totalLosses,
      timeouts: totalTimeouts,
      winratePct: pctNum(totalWins, totalRuns),
      avgWinTurns: totalWins ? r1(winTurnsSum / totalWins) : null,
      avgAllTurns: r1(allTurnsSum / totalRuns),
      avgWinLvl: totalWins ? r1(winLvlSum / totalWins) : null,
      avgAllLvl: r1(allLvlSum / totalRuns),
      avgPotions: r1(totalPotions / totalRuns),
      avgBombs: r1(totalBombs / totalRuns),
      avgBuffs: r1(totalBuffs / totalRuns),
      avgDungeons: r1(metrics.dungeonClears / totalRuns),
      totalFights: metrics.totalFights,
      totalKOs: metrics.totalKOs,
      koPer100Fights: pctNum(metrics.totalKOs, metrics.totalFights),
      bossReached: metrics.bossReached,
      bossReachedPct: pctNum(metrics.bossReached, totalRuns),
      avgBossTurn: metrics.bossReached
        ? r1(metrics.bossTurnSum / metrics.bossReached)
        : null,
      bossEntryHpPct: pctNum(metrics.bossEntryHpPctSum, metrics.bossReached),
      bossFocusPct: pctNum(metrics.bossFocusSum, metrics.bossMaxFocusSum),
      bossNormalWins: metrics.bossNormalWins,
      bossNormalRuns: metrics.bossNormalRuns,
      bossNormalWrPct: pctNum(metrics.bossNormalWins, metrics.bossNormalRuns),
      bossEmpoweredWins: metrics.bossEmpoweredWins,
      bossEmpoweredRuns: metrics.bossEmpoweredRuns,
      bossEmpoweredWrPct: pctNum(
        metrics.bossEmpoweredWins,
        metrics.bossEmpoweredRuns,
      ),
      dungeonEntries: metrics.dungeonEntries,
      dungeonClears: metrics.dungeonClears,
      dungeonClearPct: pctNum(metrics.dungeonClears, metrics.dungeonEntries),
      dungeonWipes: metrics.dungeonWipes,
      wipeCauses: { ...metrics.wipeCauses },
    },
    profiles: Object.fromEntries(
      [...profileStats.entries()].map(([name, ps]) => [
        name,
        {
          runs: ps.runs,
          wins: ps.wins,
          winratePct: pctNum(ps.wins, ps.runs),
          avgWinTurns: ps.wins ? r1(ps.winTurns / ps.wins) : null,
          avgLvl: r1(ps.lvlSum / ps.runs),
          patrols: r1(ps.patrolsFought / ps.runs),
          townVisits: r1(ps.townVisits / ps.runs),
          shopBuys: r1(ps.shopBuys / ps.runs),
          shopRerolls: r1(ps.shopRerolls / ps.runs),
          goldSpentReroll: r1(ps.goldSpentReroll / ps.runs),
          buffs: r1(ps.buffs / ps.runs),
          goldSpentShop: r1(ps.goldSpentShop / ps.runs),
          goldSpentForge: r1(ps.goldSpentForge / ps.runs),
          goldSpentRest: r1(ps.goldSpentRest / ps.runs),
          bossGoldLeft: ps.bossReached
            ? r1(ps.bossGoldLeftSum / ps.bossReached)
            : null,
          bossGearScore: ps.bossReached
            ? r1(ps.bossGearScoreSum / ps.bossReached)
            : null,
          awakePct: pctNum(ps.awakeBoss, ps.bossReached),
        },
      ]),
    ),
    zones: Object.fromEntries(
      [1, 2, 3, 4].map((z) => {
        const f = metrics.fightsByZone[z] || 0;
        const ko = metrics.koByZone[z] || 0;
        return [z, { fights: f, kos: ko, koPer100: pctNum(ko, f) }];
      }),
    ),
    classes: Object.fromEntries(
      [...classStats.entries()].map(([cid, st]) => {
        const f34 = metrics.classFightsZ34[cid] || 0;
        const ko34 = metrics.koClassZ34[cid] || 0;
        return [
          cid,
          {
            name: CLASSES[cid].name,
            runs: st.runs,
            wins: st.wins,
            winratePct: pctNum(st.wins, st.runs),
            koPerRun: r2((metrics.classKOs[cid] || 0) / Math.max(1, st.runs)),
            koPer100Z34: pctNum(ko34, f34),
          },
        ];
      }),
    ),
    compositions: Object.fromEntries(
      [...compStats.entries()].map(([key, st]) => [
        key,
        {
          label: key
            .split("+")
            .map((c) => CLASSES[c].name)
            .join(" + "),
          runs: st.runs,
          wins: st.wins,
          winratePct: pctNum(st.wins, st.runs),
        },
      ]),
    ),
    skills: Object.fromEntries(
      Object.entries(metrics.skillStats).map(([sid, st]) => [
        sid,
        {
          name: SKILLS[sid]?.name || sid,
          uses: st.uses,
          pickPct: pctNum(st.uses, st.available),
          avgDmg: st.uses ? r1(st.dmgTotal / st.uses) : 0,
          healTotal: st.healTotal,
          dmgPrevented: st.dmgPrevented,
          wastedPct: pctNum(st.wasted, st.uses),
        },
      ]),
    ),
    perks: Object.fromEntries(
      Object.entries(metrics.perkStats).map(([pid, st]) => [
        pid,
        {
          name: PERKS[pid]?.name || pid,
          pickPct: pctNum(st.picked, st.offered),
          winratePct: pctNum(st.wins, st.picked),
        },
      ]),
    ),
  };
}

// ---------- Хранение и сравнение прогонов (sim/N.json, до 10 штук) ----------
function listSimFiles() {
  if (!existsSync(SIM_DIR)) return [];
  return readdirSync(SIM_DIR)
    .map((file) => {
      const m = file.match(/^(\d+)\.json$/);
      return m ? { id: Number(m[1]), file, path: join(SIM_DIR, file) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.id - b.id);
}

function loadSimRun(entry) {
  try {
    return JSON.parse(readFileSync(entry.path, "utf8"));
  } catch {
    return null;
  }
}

function resolveCompareEntries(spec, allEntries) {
  if (!spec || spec === "none" || !allEntries.length) return [];
  if (spec === "prev" || spec === "last") {
    return [allEntries[allEntries.length - 1]];
  }
  if (spec === "all") return [...allEntries];
  const ids = spec
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const picked = [];
  for (const id of ids) {
    const found = allEntries.find((e) => e.id === id);
    if (found && !picked.includes(found)) picked.push(found);
  }
  return picked;
}

function saveSimRun(payload) {
  mkdirSync(SIM_DIR, { recursive: true });
  const existing = listSimFiles();
  const nextId = existing.length ? existing[existing.length - 1].id + 1 : 1;
  payload.meta.runId = nextId;
  const outPath = join(SIM_DIR, `${nextId}.json`);
  writeFileSync(outPath, JSON.stringify(payload, null, 2));

  const updated = listSimFiles();
  const removed = [];
  while (updated.length > MAX_SIM_FILES) {
    const oldest = updated.shift();
    try {
      unlinkSync(oldest.path);
      removed.push(oldest.file);
    } catch {
      /* ignore */
    }
  }
  return { runId: nextId, outPath, removed };
}

function deltaStr(cur, prev, suffix = "", invertGood = false) {
  if (
    cur === null ||
    cur === undefined ||
    prev === null ||
    prev === undefined
  ) {
    return "—";
  }
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return "0" + suffix;
  const sign = d > 0 ? "+" : "";
  const good = invertGood ? d < 0 : d > 0;
  return `${sign}${d}${suffix} ${good ? "▲" : "▼"}`;
}

function runTitle(run) {
  const id = run.meta?.runId ? `#${run.meta.runId}` : "Текущий";
  return run.meta?.tag ? `${id} (${run.meta.tag})` : id;
}

function printTwoRunDiff(prevRun, curRun, expKey = "main") {
  const a = prevRun?.[expKey];
  const b = curRun?.[expKey];
  if (!a || !b) return;

  const pLabel = runTitle(prevRun);
  const cLabel = runTitle(curRun);
  console.log(
    `\n📊 СРАВНЕНИЕ [${expKey === "awake" ? "Пробуждённый Лич" : "Основной баланс"}]: ${pLabel} → ${cLabel}`,
  );
  if (a.summary.totalRuns !== b.summary.totalRuns) {
    console.log(
      `⚠️ Разный объём выборки: ${a.summary.totalRuns} vs ${b.summary.totalRuns} походов`,
    );
  }

  const sRows = [
    ["Winrate %", a.summary.winratePct, b.summary.winratePct, "%", false],
    ["Ср. ход победы", a.summary.avgWinTurns, b.summary.avgWinTurns, "", true],
    ["Ср. уровень финала", a.summary.avgWinLvl, b.summary.avgWinLvl, "", false],
    [
      "КО / 100 боёв",
      a.summary.koPer100Fights,
      b.summary.koPer100Fights,
      "",
      true,
    ],
    [
      "Дошли до Лича %",
      a.summary.bossReachedPct,
      b.summary.bossReachedPct,
      "%",
      false,
    ],
    [
      "Непробужд. Лич WR%",
      a.summary.bossNormalWrPct,
      b.summary.bossNormalWrPct,
      "%",
      false,
    ],
    [
      "Пробужд. Лич WR%",
      a.summary.bossEmpoweredWrPct,
      b.summary.bossEmpoweredWrPct,
      "%",
      false,
    ],
    [
      "Зачистка данжей %",
      a.summary.dungeonClearPct,
      b.summary.dungeonClearPct,
      "%",
      false,
    ],
    ["Настои / поход", a.summary.avgBuffs, b.summary.avgBuffs, "", false],
  ];
  console.table(
    sRows.map(([Метрика, Было, Стало, sfxStr, inv]) => ({
      Метрика,
      [pLabel]: Было !== null ? `${Было}${sfxStr}` : "—",
      [cLabel]: Стало !== null ? `${Стало}${sfxStr}` : "—",
      Δ: deltaStr(Стало, Было, sfxStr, inv),
    })),
  );

  const profNames = Object.keys(b.profiles || {}).filter(
    (p) => a.profiles?.[p],
  );
  if (profNames.length) {
    console.log(
      "--- Динамика профилей (WR%, золото у Лича, шмот, рероллы) ---",
    );
    console.table(
      profNames.map((p) => {
        const pa = a.profiles[p];
        const pb = b.profiles[p];
        return {
          Профиль: p,
          "WR%": `${pa.winratePct}% → ${pb.winratePct}% (${deltaStr(pb.winratePct, pa.winratePct, "%")})`,
          "Золото у Лича": `${pa.bossGoldLeft ?? "—"} → ${pb.bossGoldLeft ?? "—"} (${deltaStr(pb.bossGoldLeft, pa.bossGoldLeft, "🪙", true)})`,
          "Шмот у Лича": `${pa.bossGearScore ?? "—"} → ${pb.bossGearScore ?? "—"} (${deltaStr(pb.bossGearScore, pa.bossGearScore)})`,
          Рероллы: `${pa.shopRerolls ?? 0} → ${pb.shopRerolls ?? 0}`,
          Настои: `${pa.buffs ?? 0} → ${pb.buffs ?? 0}`,
        };
      }),
    );
  }

  console.log("--- Динамика зон (КО / 100 боёв) и классов (Winrate%) ---");
  console.table(
    [1, 2, 3, 4].map((z) => {
      const za = a.zones?.[z]?.koPer100 ?? 0;
      const zb = b.zones?.[z]?.koPer100 ?? 0;
      return {
        Зона: `Зона ${z} (${ZONES[z]?.name || ""})`,
        Было: za,
        Стало: zb,
        "Δ КО/100": deltaStr(zb, za, "", true),
      };
    }),
  );

  console.table(
    Object.keys(b.classes || {})
      .filter((cid) => a.classes?.[cid])
      .map((cid) => {
        const ca = a.classes[cid];
        const cb = b.classes[cid];
        return {
          Класс: cb.name,
          "WR%": `${ca.winratePct}% → ${cb.winratePct}% (${deltaStr(cb.winratePct, ca.winratePct, "%")})`,
          "КО/100 З3–4": `${ca.koPer100Z34} → ${cb.koPer100Z34} (${deltaStr(cb.koPer100Z34, ca.koPer100Z34, "", true)})`,
        };
      }),
  );

  const skillDiffs = Object.keys(b.skills || {})
    .filter((sid) => a.skills?.[sid])
    .map((sid) => {
      const sa = a.skills[sid];
      const sb = b.skills[sid];
      return {
        Навык: sb.name,
        "Pick%": `${sa.pickPct}% → ${sb.pickPct}%`,
        "Δ Pick": deltaStr(sb.pickPct, sa.pickPct, "%"),
        "Ср. урон": `${sa.avgDmg} → ${sb.avgDmg}`,
        _abs: Math.abs(sb.pickPct - sa.pickPct),
      };
    })
    .filter((r) => r._abs >= 1)
    .sort((x, y) => y._abs - x._abs)
    .slice(0, 6)
    .map(({ _abs, ...rest }) => rest);

  if (skillDiffs.length) {
    console.log("--- Заметные сдвиги навыков (топ-6 по Δ Pick%) ---");
    console.table(skillDiffs);
  }
}

function printMultiRunTrend(runs, expKey = "main") {
  const valid = runs.filter((r) => r?.[expKey]);
  if (valid.length < 2) return;

  console.log(
    `\n📈 ДИНАМИКА ПРОГОНОВ [${expKey === "awake" ? "Пробуждённый Лич" : "Основной баланс"}] (${valid.map(runTitle).join(" → ")})`,
  );
  console.table(
    valid.map((r) => {
      const d = r[expKey];
      const opt = d.profiles?.optimizer;
      const exp = d.profiles?.explorer;
      const spd = d.profiles?.speedrunner;
      return {
        Прогон: runTitle(r),
        Походов: d.summary.totalRuns,
        "WR%": d.summary.winratePct + "%",
        "Opt%": opt ? opt.winratePct + "%" : "—",
        "Exp%": exp ? exp.winratePct + "%" : "—",
        "Spd%": spd ? spd.winratePct + "%" : "—",
        "КО/100": d.summary.koPer100Fights,
        "З4 КО/100": d.zones?.[4]?.koPer100 ?? "—",
        "Золото у Лича": opt?.bossGoldLeft ?? exp?.bossGoldLeft ?? "—",
        "Шмот (Opt)": opt?.bossGearScore ?? "—",
        Рероллы: opt?.shopRerolls ?? 0,
        Настои: d.summary.avgBuffs ?? 0,
      };
    }),
  );

  const classIds = Object.keys(CLASSES).filter((cid) =>
    valid.every((r) => r[expKey].classes?.[cid]),
  );
  if (classIds.length) {
    console.log("--- Динамика Winrate% по классам ---");
    console.table(
      classIds.map((cid) => {
        const row = { Класс: `${CLASSES[cid].emoji} ${CLASSES[cid].name}` };
        for (const r of valid) {
          row[runTitle(r)] = r[expKey].classes[cid].winratePct + "%";
        }
        return row;
      }),
    );
  }
}

const opts = parseArgs(process.argv.slice(2));

if (opts.diff) {
  const allEntries = listSimFiles();
  const picked = resolveCompareEntries(opts.diff, allEntries)
    .map(loadSimRun)
    .filter(Boolean);
  if (picked.length < 2) {
    console.error(
      `❌ Для --diff нужно минимум 2 валидных файла в sim/ (найдено: ${picked.length}).`,
    );
    process.exit(1);
  }
  printMultiRunTrend(picked, "main");
  printTwoRunDiff(picked[picked.length - 2], picked[picked.length - 1], "main");
  if (picked.some((r) => r.awake)) printMultiRunTrend(picked, "awake");
  process.exit(0);
}

const activeProfiles = opts.profile === "all" ? PROFILES : [opts.profile];
const combos = allTrios();

const mainSnap = runExperiment({
  activeProfiles,
  combos,
  seeds: opts.seeds,
  seedPrefix: opts.seedPrefix,
  maxTurns: opts.maxTurns,
  forceAwake: opts.forceAwake,
  title: opts.forceAwake
    ? "RUNEWALK — БАЛАНС (ЛИЧ ПРОБУЖДЁН ПРИНУДИТЕЛЬНО)"
    : "RUNEWALK v2 — БАЛАНС-ТЕЛЕМЕТРИЯ",
  fullReport: true,
});

let awakeSnap = null;
if (opts.awakeSeeds > 0) {
  awakeSnap = runExperiment({
    activeProfiles,
    combos,
    seeds: opts.awakeSeeds,
    seedPrefix: `${opts.seedPrefix}-awake`,
    maxTurns: opts.maxTurns,
    forceAwake: true,
    title: "ЭКСПЕРИМЕНТ: ПРОБУЖДЁННЫЙ ЛИЧ (forced bossEmpowered)",
    fullReport: false,
  });
}

const existingBeforeSave = listSimFiles();
const compareEntries = resolveCompareEntries(opts.compare, existingBeforeSave);
const prevRuns = compareEntries.map(loadSimRun).filter(Boolean);

const currentRunPayload = {
  meta: {
    runId: null,
    timestamp: new Date().toISOString(),
    tag: opts.tag || "",
    args: {
      profile: opts.profile,
      seeds: opts.seeds,
      awakeSeeds: opts.awakeSeeds,
      maxTurns: opts.maxTurns,
      seedPrefix: opts.seedPrefix,
      forceAwake: opts.forceAwake,
    },
  },
  main: mainSnap,
  awake: awakeSnap,
};

if (!opts.noSave) {
  const saved = saveSimRun(currentRunPayload);
  console.log(
    `\n💾 Снимок сохранён: sim/${saved.runId}.json` +
      (saved.removed.length
        ? ` (удалены старые: ${saved.removed.join(", ")})`
        : ""),
  );
}

if (prevRuns.length === 1) {
  printTwoRunDiff(prevRuns[0], currentRunPayload, "main");
  if (prevRuns[0].awake && currentRunPayload.awake) {
    printTwoRunDiff(prevRuns[0], currentRunPayload, "awake");
  }
} else if (prevRuns.length >= 2) {
  printMultiRunTrend([...prevRuns, currentRunPayload], "main");
  printTwoRunDiff(prevRuns[prevRuns.length - 1], currentRunPayload, "main");
}
