// ============================================================
// smoke.mjs — быстрые проверки игровой логики без браузера.
// Запуск: node smoke.mjs
// ============================================================

// Заглушка Web Audio для Node.js (vendor/zzfx.js создаёт AudioContext при импорте)
if (typeof globalThis.AudioContext === "undefined") {
  globalThis.AudioContext = class {
    constructor() {
      this.state = "suspended";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {}
    createBuffer() {
      return { getChannelData: () => new Float32Array(0) };
    }
    createBufferSource() {
      return { connect() {}, start() {}, stop() {} };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
      };
    }
  };
}

const { makeRng } = await import("./src/rng.js");
const { hexKey, hexNeighbors, hexDist } = await import("./src/hex.js");
const { generateMap } = await import("./src/mapgen.js");
const { newGameState, serializeState, deserializeState, revealAround } =
  await import("./src/state.js");
const { rollSkillCheck, statThreshold } = await import("./src/dice.js");
const {
  startCombat,
  activeUnit,
  advanceCombat,
  checkCombatEnd,
  performAttack,
  performSkill,
  getHeroWeaponSkill,
  canSocketSupport,
  executeEnemyTurn,
  executeAllyTurn,
  combatRewards,
  pickAmbush,
} = await import("./src/combat.js");
const { cloneItemInstance, rollPartyUnique } = await import("./src/loot.js");
const { applyEventOutcome, shrineBless, checkEventChoice } =
  await import("./src/events.js");
const {
  DICE_EVENTS,
  TERRAINS,
  ZONES,
  ZONE_IDS,
  MAP_RADIUS,
  SKILLS,
  WEAPON_FAMILY_SKILLS,
  rollWeaponSkill,
  TRAITS,
} = await import("./src/data.js");
const { eventDiceForHero } = await import("./src/dice.js");
const { gainXp } = await import("./src/state.js");
const {
  spawnInitialPatrols,
  stepPatrols,
  patrolMood,
  threatPressure,
  maybeRespawnPatrol,
} = await import("./src/patrols.js");
const {
  advanceWeather,
  normalizeWeather,
  getMovementCost,
  getWeatherCombatSnapshot,
} = await import("./src/weather.js");
const { generateBattlefield } = await import("./src/battlefield.js");
const { visionRadius } = await import("./src/state.js");
const { validateContent } = await import("./src/validate.js");
const { Game } = await import("./src/game.js");
const { sfx } = await import("./src/sfx.js");
sfx.muted = true;

let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.error("✘ ПРОВАЛ:", name);
  }
}

// ---------- 0. Валидатор контента ----------
{
  const errs = validateContent();
  if (errs.length)
    console.error("Ошибки validateContent():\n" + errs.join("\n"));
  check("validateContent() без ошибок", errs.length === 0);
}

// ---------- 1. Генерация полноразмерных карт (MAP_RADIUS) ----------
const expectedTowns =
  1 + ZONE_IDS.reduce((s, z) => s + (ZONES[z]?.towns?.count || 0), 0);
const terrainTotals = {};
const mapCount = 15;
let totalPeaks = 0;
for (let i = 0; i < mapCount; i++) {
  const rng = makeRng("map-" + i);
  const map = generateMap(rng, MAP_RADIUS);
  const isLand = (c) => Number.isFinite(TERRAINS[c.terrain]?.cost);
  const land = [...map.cells.values()].filter(isLand);
  totalPeaks += [...map.cells.values()].filter((c) =>
    c.terrain.endsWith("peaks"),
  ).length;
  check(`карта ${i}: суша >= 300`, land.length >= 300);
  check(`карта ${i}: старт и босс существуют`, map.start && map.boss);

  // связность старта и босса
  const seen = new Set([hexKey(map.start.q, map.start.r)]);
  const queue = [[map.start.q, map.start.r]];
  while (queue.length) {
    const [q, r] = queue.pop();
    for (const [nq, nr] of hexNeighbors(q, r)) {
      const k = hexKey(nq, nr);
      const c = map.cells.get(k);
      if (c && isLand(c) && !seen.has(k)) {
        seen.add(k);
        queue.push([nq, nr]);
      }
    }
  }
  check(`карта ${i}: босс достижим`, seen.has(hexKey(map.boss.q, map.boss.r)));

  const townCount = land.filter((c) => c.poi === "town").length;
  check(
    `карта ${i}: городов ${townCount} === ${expectedTowns}`,
    townCount === expectedTowns,
  );
  check(
    `карта ${i}: у всех городов есть имя`,
    land.filter((c) => c.poi === "town").every((c) => !!c.name),
  );

  for (const z of ZONE_IDS) {
    const zPois = land.filter((c) => c.zone === z && c.poi).map((c) => c.poi);
    check(
      `карта ${i}, зона ${z}: есть dungeon/shrine/lore`,
      zPois.includes("dungeon") &&
        zPois.includes("shrine") &&
        zPois.includes("lore"),
    );
  }
  for (const c of land) {
    terrainTotals[c.terrain] = (terrainTotals[c.terrain] || 0) + 1;
  }
}
check(
  "все базовые типы суши встречаются",
  ["plains", "forest", "mountain", "swamp"].every((t) => terrainTotals[t] > 20),
);
check(
  "снежные ландшафты зоны 4 встречаются",
  ["snow_plains", "snow_forest", "snow_mountain", "frozen_lake"].every(
    (t) => terrainTotals[t] > 20,
  ),
);
check("непроходимые пики генерируются", totalPeaks > 30);
console.log(
  `Ландшафт (${mapCount} карт R=${MAP_RADIUS}, пиков: ${totalPeaks}):`,
  terrainTotals,
);

// ---------- 2. Кубики ----------
{
  const rng = makeRng("dice");
  let ok = 0;
  let total = 0;
  for (let i = 0; i < 12; i++) {
    const res = rollSkillCheck(rng, 8, 5);
    check("5 кубов", res.rolls.length === 5);
  }
  for (let i = 0; i < 20000; i++) {
    const res = rollSkillCheck(rng, 8, 1);
    total++;
    if (res.rolls[0].ok) ok++;
  }
  const expected = statThreshold(8) / 6;
  check(
    `частота успеха ~${expected.toFixed(2)}`,
    Math.abs(ok / total - expected) < 0.03,
  );
  // Фокус гарантирует нужное число кубов
  const foc = rollSkillCheck(rng, 4, 5, 2);
  check("Фокус даёт >= 2 успехов", foc.successes >= 2);
}

// ---------- 3. Бой вручную (все зоны) ----------
for (let i = 0; i < 20; i++) {
  const s = newGameState("fight-" + i);
  const z = ZONE_IDS[i % ZONE_IDS.length];
  const zCell = [...s.map.cells.values()].find(
    (c) => c.zone === z && c.terrain !== "water",
  );
  if (zCell) s.pos = { q: zCell.q, r: zCell.r };
  startCombat(s, pickAmbush(s), { biome: zCell?.terrain || "plains" });

  let guard = 0;
  while (!checkCombatEnd(s) && guard++ < 1000) {
    const act = activeUnit(s);
    if (!act) break;
    if (act.kind === "hero") {
      if (act.ref.stunned || act.ref.frozen) {
        act.ref.stunned = false;
        act.ref.frozen = false;
        act.ref.chilled = 0;
      } else {
        const target = s.combat.enemies.find((e) => e.hp > 0);
        performAttack(s, act, { kind: "enemy", ref: target });
      }
    } else if (act.kind === "ally") {
      executeAllyTurn(s, act.ref);
    } else if (act.ref.stunned || act.ref.frozen) {
      act.ref.stunned = false;
      act.ref.frozen = false;
    } else {
      executeEnemyTurn(s, act.ref);
    }
    if (!checkCombatEnd(s)) advanceCombat(s);
  }
  const end = checkCombatEnd(s);
  check(
    `бой ${i} (зона ${z}) завершился`,
    end === "victory" || end === "defeat",
  );
  if (end === "victory") {
    const goldBefore = s.gold;
    combatRewards(s);
    check(`бой ${i}: награда выдана`, s.gold > goldBefore);
  }
}

// ---------- 4. Патрули и Угроза ----------
{
  const s = newGameState("patrol-test");
  spawnInitialPatrols(s);
  check("патрули заспавнились", s.patrols.length > 0);
  const moods = s.patrols.map((p) => patrolMood(s, p));
  check(
    "настроения валидны",
    moods.every((m) => ["chase", "wander", "flee"].includes(m)),
  );
  s.threat = 0;
  const lowP = threatPressure(s);
  s.threat = 30;
  const highP = threatPressure(s);
  check(
    "высокая угроза усиливает давление патрулей",
    highP.aggroShift > lowP.aggroShift &&
      highP.senseBonus > lowP.senseBonus &&
      highP.respawnEvery < lowP.respawnEvery,
  );
  s.turn = highP.respawnEvery;
  maybeRespawnPatrol(s);
  const caught = stepPatrols(s);
  check("stepPatrols отрабатывает без ошибок", caught === null || !!caught?.id);
}

// ---------- 5. Сериализация ----------
{
  const s = newGameState("save-test");
  spawnInitialPatrols(s);
  s.gold = 123;
  s.turn = 7;
  s.party[0].injured = true;
  const json = serializeState(s);
  const s2 = deserializeState(json);
  check("клетки восстановлены", s2.map.cells.size === s.map.cells.size);
  check("золото восстановлено", s2.gold === 123);
  check("патрули восстановлены", s2.patrols.length === s.patrols.length);
  check("травма восстановлена", s2.party[0].injured === true);
  check(
    "ГПСЧ продолжает ту же последовательность",
    s.rng.next() === s2.rng.next(),
  );
  check(
    "партия восстановлена",
    s2.party.length === 3 && s2.party[0].stats.str === s.party[0].stats.str,
  );
}

// ---------- 6. События (с поддержкой choices) ----------
{
  const s = newGameState("events");
  const def = DICE_EVENTS[0];
  const diceChoice = def.choices
    ? def.choices.find((c) => !c.kind || c.kind === "dice")
    : def;
  const goldBefore = s.gold;
  check(
    "успех даёт золото",
    applyEventOutcome(s, def, true, diceChoice) && s.gold > goldBefore,
  );
  const hpBefore = s.party[0].hp;
  applyEventOutcome(s, def, false, diceChoice);
  check("провал отнимает ОЗ", s.party[0].hp < hpBefore);
  const strBefore = s.party[0].stats.str;
  shrineBless(s, s.party[0], "str");
  check("святилище +1", s.party[0].stats.str === strBefore + 1);
}

// ---------- 7. Контроллер: достижимость, ход, город, травма ----------
{
  const g = new Game("ctrl");
  const reach = g.getReachable();
  check("достижимые клетки есть", reach.size > 0);
  check(
    "стоимость в пределах ОД",
    [...reach.values()].every((v) => v.cost <= g.state.ap),
  );
  const someKey = [...reach.keys()][0];
  const [q, r] = someKey.split(",").map(Number);
  const path = g.pathTo(q, r);
  check("путь строится", Array.isArray(path) && path.length > 0);
  const turnBefore = g.state.turn;
  g.endTurn();
  check("ход сменился", g.state.turn === turnBefore + 1 && g.state.ap === 4);

  // телепорт в город и торговля + снятие травмы
  const town = [...g.state.map.cells.values()].find(
    (c) => c.poi === "town" && (c.q !== g.state.pos.q || c.r !== g.state.pos.r),
  );
  g.state.pos = { q: town.q, r: town.r };
  g.handleArrival(town);
  check("город открыт", g.state.phase === "town");
  g.state.gold = 200;
  const potBefore = g.state.bag.potion || 0;
  g.buyConsumable("potion");
  check("покупка зелья", g.state.bag.potion === potBefore + 1);
  g.state.party[0].hp = 5;
  g.state.party[0].injured = true;
  g.rest();
  check(
    "отдых лечит и снимает травму",
    g.state.party[0].hp === g.state.party[0].maxHp && !g.state.party[0].injured,
  );
  g.leaveTown();
  check("выход из города", g.state.phase === "explore");
  g.clearTimers();
}

// ---------- 8. Полные авто-походы (интеграция, без setTimeout) ----------
function simulate(seed, policy) {
  const g = new Game(seed);
  const S = () => g.state;
  let guard = 0;
  while (guard++ < 4000 && S().phase !== "won" && S().phase !== "over") {
    const st = S();
    if (st.phase === "combat") {
      const end = checkCombatEnd(st);
      if (end) {
        g.finishCombat(end);
        continue;
      }
      const act = activeUnit(st);
      if (!act) {
        g.finishCombat("fled");
        continue;
      }
      if (act.kind === "hero") {
        if (act.ref.stunned || act.ref.frozen) {
          act.ref.stunned = false;
          act.ref.frozen = false;
          act.ref.chilled = 0;
        } else if (act.ref.hp < act.ref.maxHp * 0.4 && st.bag.potion > 0) {
          st.bag.potion--;
          act.ref.hp = Math.min(act.ref.maxHp, act.ref.hp + 15);
        } else {
          const target = st.combat.enemies.find((e) => e.hp > 0);
          if (target) {
            performAttack(st, act, { kind: "enemy", ref: target });
          }
        }
      } else if (act.kind === "ally") {
        executeAllyTurn(st, act.ref);
      } else if (act.ref.stunned || act.ref.frozen) {
        act.ref.stunned = false;
        act.ref.frozen = false;
      } else {
        executeEnemyTurn(st, act.ref);
      }
      const after = checkCombatEnd(st);
      if (after) g.finishCombat(after);
      else advanceCombat(st);
    } else if (st.phase === "event") {
      const pe = st.pendingEvent;
      const hero = st.party.find((h) => h.hp > 0);
      if (!hero) {
        st.phase = "over";
        continue;
      }
      if (pe.kind === "shrine") {
        g.resolveShrine(hero.id, "str");
      } else if (pe.kind === "dungeon_entry") {
        g.enterDungeon("storm");
      } else if (pe.kind === "dungeon_between") {
        g.continueDungeonRoom();
      } else if (
        pe.def?.choices &&
        (pe.choiceIdx === null || pe.choiceIdx === undefined)
      ) {
        const idx = pe.def.choices.findIndex(
          (ch) =>
            (ch.kind === "dice" || ch.kind === "auto") &&
            checkEventChoice(st, ch).ok,
        );
        g.pickEventChoice(idx >= 0 ? idx : 0);
      } else if (pe.autoDone || pe.result) {
        g.finishEvent();
      } else {
        g.resolveDice(hero.id, 0);
      }
    } else if (st.phase === "town") {
      if (
        st.gold >= 15 &&
        st.party.some((h) => h.hp > 0 && (h.hp < h.maxHp || h.injured))
      ) {
        g.rest();
      }
      g.leaveTown();
    } else {
      const wounded = st.party.find((h) => h.hp > 0 && h.hp < h.maxHp * 0.5);
      if (wounded && st.bag.potion > 0) {
        g.usePotion(wounded.id, "potion");
        continue;
      }
      const reach = g.getReachable();
      if (!reach.size) {
        g.endTurn();
        continue;
      }
      const avgLvl = st.party.reduce((s, h) => s + h.level, 0) / 3;
      const needHeal = st.party.some((h) => h.hp < h.maxHp * 0.5 || h.injured);
      let goal;
      if (policy === "rush" || avgLvl >= 4 || st.turn >= 28) goal = st.map.boss;
      else {
        let pois = [...st.map.cells.values()].filter(
          (c) => c.poi && c.poi !== "boss" && !c.used && c.seen,
        );
        if (!needHeal) pois = pois.filter((c) => c.poi !== "town");
        if (avgLvl < 2) pois = pois.filter((c) => c.poi !== "dungeon");
        if (pois.length) {
          const w = (c) =>
            hexDist(c.q, c.r, st.pos.q, st.pos.r) -
            (c.poi === "shrine" || c.poi === "lore" ? 2 : 0);
          pois.sort((a, b) => w(a) - w(b));
          goal = { q: pois[0].q, r: pois[0].r };
        } else {
          goal = st.map.boss;
        }
      }
      let bestK = null;
      let bestD = Infinity;
      for (const k of reach.keys()) {
        const [q, r] = k.split(",").map(Number);
        const d = hexDist(q, r, goal.q, goal.r);
        if (d < bestD) {
          bestD = d;
          bestK = k;
        }
      }
      const path = g.pathTo(...bestK.split(",").map(Number));
      for (const k of path) {
        const cell = st.map.cells.get(k);
        st.ap -= getMovementCost(st, cell);
        const [cq, cr] = k.split(",").map(Number);
        st.pos = { q: cq, r: cr };
        revealAround(st);
      }
      g._reachable = null;
      g.handleArrival(st.map.cells.get(hexKey(st.pos.q, st.pos.r)));
      if (st.ap <= 0 && st.phase === "explore") g.endTurn();
    }
  }
  g.clearTimers();
  return { phase: S().phase, turn: S().turn, guard };
}

const results = {
  rush: { won: 0, over: 0, stuck: 0 },
  farm: { won: 0, over: 0, stuck: 0 },
};
for (let i = 0; i < 20; i++) {
  for (const policy of ["rush", "farm"]) {
    const r = simulate("sim-" + policy + "-" + i, policy);
    if (r.phase === "won") results[policy].won++;
    else if (r.phase === "over") results[policy].over++;
    else results[policy].stuck++;
    check(
      `поход ${policy}-${i} завершился`,
      r.phase === "won" || r.phase === "over",
    );
  }
}
console.log("Авто-походы (20 сидов):", JSON.stringify(results));

// ---------- 9. Погода ----------
{
  const a = newGameState("weather-seed");
  const b = newGameState("weather-seed");
  check("стартовая погода clear", a.weather.type === "clear");

  const rngBefore = a.rng.s;
  const seqA = [];
  const seqB = [];
  for (let i = 0; i < 20; i++) {
    a.turn++;
    b.turn++;
    const prevType = a.weather.type;
    const chA = advanceWeather(a);
    advanceWeather(b);
    if (chA.changed) {
      check("погода не повторяется подряд", a.weather.type !== prevType);
    }
    seqA.push(
      `${a.weather.type}:${a.weather.intensity}:${a.weather.turnsLeft}`,
    );
    seqB.push(
      `${b.weather.type}:${b.weather.intensity}:${b.weather.turnsLeft}`,
    );
  }
  check("погода детерминирована по seed", seqA.join("|") === seqB.join("|"));
  check("погода не расходует state.rng", a.rng.s === rngBefore);

  // Нормализация повреждённого / отсутствующего значения
  check(
    "битая погода -> clear",
    normalizeWeather({ type: "meteor" }).type === "clear",
  );
  check("пустая погода -> clear", normalizeWeather(undefined).type === "clear");

  // Старый сейв без поля weather
  const rawSave = JSON.parse(serializeState(a));
  delete rawSave.weather;
  const loaded = deserializeState(JSON.stringify(rawSave));
  check("старый сейв восстанавливает clear", loaded.weather.type === "clear");

  // Стоимость перемещения: сильный дождь +1 только на влажных низинах, вода непроходима
  a.weather = { type: "rain", intensity: "heavy", turnsLeft: 2 };
  const wetCell = { terrain: "plains", elev: 0.3, moist: 0.8 };
  const dryCell = { terrain: "plains", elev: 0.7, moist: 0.2 };
  const waterCell = { terrain: "water", elev: 0.1, moist: 0.9 };
  check(
    "сильный дождь +1 на влажной низине",
    getMovementCost(a, wetCell) === 2,
  );
  check(
    "сильный дождь не меняет сухую клетку",
    getMovementCost(a, dryCell) === 1,
  );
  check(
    "вода остаётся непроходимой",
    getMovementCost(a, waterCell) === Infinity,
  );
  a.weather = { type: "rain", intensity: "light", turnsLeft: 2 };
  check("лёгкий дождь не меняет стоимость", getMovementCost(a, wetCell) === 1);

  // Обзор: туман −1, минимум 1 даже ночью
  a.weather = { type: "fog", intensity: "normal", turnsLeft: 2 };
  a.turn = 1; // день (08:00), базовый обзор 2
  check("туман днём снижает обзор до 1", visionRadius(a) === 1);
  a.turn = 5; // ночь (20:00), базовый обзор 1
  check("туман ночью не ниже 1", visionRadius(a) === 1);

  // Снимок погоды для боя и подавление природного огня
  a.weather = { type: "rain", intensity: "heavy", turnsLeft: 2 };
  check(
    "подземелье без погоды",
    getWeatherCombatSnapshot(a, { dungeonKey: "0,0" }) === null,
  );
  check(
    "босс без погоды",
    getWeatherCombatSnapshot(a, { boss: true }) === null,
  );
  const snap = getWeatherCombatSnapshot(a, {});
  check(
    "наружный бой получает снимок дождя",
    snap?.suppressNaturalFire === true,
  );
  let hasNaturalFire = false;
  for (let i = 0; i < 20; i++) {
    const bf = generateBattlefield("ash", makeRng("bf-" + i), [], [], snap);
    if (Object.values(bf.enemy).some((t) => t.type === "fire"))
      hasNaturalFire = true;
  }
  check("сильный дождь подавляет природный огонь", !hasNaturalFire);
}

// ---------- 10. Навыки оружия ----------
{
  const wrng = makeRng("wpn-skill-test");
  check(
    "легендарка всегда получает навык своего типа",
    rollWeaponSkill(wrng, "sword", "legendary") === "wpn_riposte",
  );
  check(
    "бессемейное оружие не получает навык",
    rollWeaponSkill(wrng, null, "legendary") === null,
  );
  const uniq = rollPartyUnique(wrng, [], 2);
  if (uniq && uniq.slot === "weapon" && uniq.family) {
    check(
      "уник-оружие имеет навык family",
      uniq.weaponSkill === WEAPON_FAMILY_SKILLS[uniq.family],
    );
    const cloned = cloneItemInstance(uniq);
    check(
      "cloneItemInstance сохраняет weaponSkill",
      cloned.weaponSkill === uniq.weaponSkill,
    );
  }

  // Запрет камней поддержки для оружейных навыков
  const st = newGameState("wpn-combat");
  const hero = st.party[0];
  hero.weapon = {
    uid: "it_test_sw",
    slot: "weapon",
    family: "sword",
    rarity: "rare",
    name: "Тестовый меч",
    emoji: "⚔️",
    dmg: [3, 6],
    stat: "str",
    weaponSkill: "wpn_riposte",
  };
  check(
    "getHeroWeaponSkill читает навык",
    getHeroWeaponSkill(hero) === "wpn_riposte",
  );
  check(
    "камни поддержки запрещены для weaponSkill",
    !canSocketSupport(hero, "wpn_riposte", "haste"),
  );

  startCombat(st, ["goblin", "goblin", "goblin"], { biome: "plains" });
  const c = st.combat;
  const hAct = { kind: "hero", ref: hero };

  // Рипост
  hero.cds = {};
  const ripRes = performSkill(st, hAct, "wpn_riposte", null);
  check(
    "wpn_riposte даёт стойку и cd=3",
    ripRes.riposte &&
      hero.defending &&
      hero.riposte &&
      hero.cds.wpn_riposte === 3,
  );

  // Раскол брони + снятие блока
  c.enemies[0].defending = true;
  hero.cds = {};
  const sunderRes = performSkill(st, hAct, "wpn_sunder", c.enemies[0], {
    focused: true,
  });
  check(
    "wpn_sunder ставит cd=4 и пробивает/раскалывает",
    hero.cds.wpn_sunder === 4 &&
      (!sunderRes.hit ||
        c.enemies[0].hp <= 0 ||
        (c.enemies[0].sundered && !c.enemies[0].defending)),
  );

  // Двойной выпад
  hero.cds = {};
  performSkill(st, hAct, "wpn_double_stab", c.enemies[0]);
  check("wpn_double_stab ставит cd=3", hero.cds.wpn_double_stab === 3);

  // Метка охотника
  hero.cds = {};
  const markRes = performSkill(st, hAct, "wpn_hunters_mark", c.enemies[1], {
    focused: true,
  });
  check(
    "wpn_hunters_mark ставит cd=3",
    hero.cds.wpn_hunters_mark === 3 &&
      (!markRes.hit || c.enemies[1].hp <= 0 || c.enemies[1].marked),
  );

  // Широкий размах и Отбрасывающий болт
  c.enemies[0].grid = { row: 0, col: 0 };
  c.enemies[1].grid = { row: 0, col: 1 };
  c.enemies[2].grid = { row: 1, col: 0 };
  hero.cds = {};
  performSkill(st, hAct, "wpn_cleave_row", c.enemies[0]);
  check("wpn_cleave_row ставит cd=4", hero.cds.wpn_cleave_row === 4);
  hero.cds = {};
  performSkill(st, hAct, "wpn_knockback_bolt", c.enemies[0]);
  check("wpn_knockback_bolt ставит cd=4", hero.cds.wpn_knockback_bolt === 4);

  // Магическая руна: ставит и при повторе даёт +1 Фокус
  hero.grid = { row: 0, col: 0 };
  delete c.tiles.hero["0,0"];
  hero.focus = 1;
  hero.maxFocus = 3;
  hero.cds = {};
  const r1 = performSkill(st, hAct, "wpn_arcane_rune", null);
  check(
    "wpn_arcane_rune ставит руну и cd=4",
    r1.runePlaced &&
      c.tiles.hero["0,0"]?.type === "rune" &&
      hero.cds.wpn_arcane_rune === 4,
  );
  const r2 = performSkill(st, hAct, "wpn_arcane_rune", null);
  check(
    "повторная wpn_arcane_rune даёт +1 Фокус",
    r2.focusGained === 1 && hero.focus === 2,
  );

  // Смена полярности
  hero.cds = {};
  performSkill(st, hAct, "wpn_polarity_swap", c.enemies[1]);
  check(
    "wpn_polarity_swap ставит cd=3",
    hero.cds.wpn_polarity_swap === 3 &&
      SKILLS.wpn_polarity_swap.owner === "weapon",
  );
}

// ---------- 11. Новые черты характера ----------
{
  check("всего 28 черт (14 осей)", Object.keys(TRAITS).length === 28);
  const ts = newGameState("traits-new");
  const th = ts.party[0];
  th.traits = ["lucky", "bookworm", "scout_eye", "tinker"];
  check("lucky даёт +1 куб", eventDiceForHero(th, "str", 5) === 6);
  const xpBefore = th.xp;
  gainXp(ts, th, 10);
  check("bookworm даёт +20% опыта", th.xp - xpBefore === 12);
  ts.party.forEach((h, i) => {
    if (i > 0) h.traits = [];
  });
  ts.turn = 1;
  ts.weather = { type: "clear", intensity: "normal", turnsLeft: 2 };
  check("scout_eye даёт +1 к обзору", visionRadius(ts) === 3);

  th.weapon = {
    uid: "it_tk",
    slot: "weapon",
    family: "sword",
    rarity: "rare",
    name: "Меч умельца",
    emoji: "⚔️",
    dmg: [3, 6],
    stat: "str",
    weaponSkill: "wpn_riposte",
  };
  startCombat(ts, ["goblin"], { biome: "plains" });
  th.cds = {};
  performSkill(ts, { kind: "hero", ref: th }, "wpn_riposte", null);
  check("tinker снижает откат оружия (3→2)", th.cds.wpn_riposte === 2);
}

// ---------- итог ----------
console.log(`\nИтог: ${passed} проверок пройдено, ${failed} провалено.`);
process.exit(failed ? 1 : 0);
