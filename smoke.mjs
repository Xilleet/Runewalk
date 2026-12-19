// ============================================================
// smoke.mjs — быстрые проверки игровой логики без браузера.
// Запуск: node smoke.mjs
// ============================================================

import { makeRng } from './src/rng.js';
import { hexKey, hexNeighbors, hexDist } from './src/hex.js';
import { generateMap } from './src/mapgen.js';
import { newGameState, serializeState, deserializeState, revealAround, addLog } from './src/state.js';
import { rollSkillCheck, statThreshold } from './src/dice.js';
import { startCombat, activeUnit, advanceCombat, checkCombatEnd, performAttack, combatRewards, pickAmbush } from './src/combat.js';
import { applyEventOutcome, shrineBless } from './src/events.js';
import { DICE_EVENTS, TERRAINS } from './src/data.js';
import { Game } from './src/game.js';

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.error('✘ ПРОВАЛ:', name); }
}

// ---------- 1. Генерация карт ----------
const terrainTotals = {};
for (let i = 0; i < 40; i++) {
  const rng = makeRng('map-' + i);
  const map = generateMap(rng, 6);
  const land = [...map.cells.values()].filter((c) => c.terrain !== 'water');
  check(`карта ${i}: суша >= 40`, land.length >= 40);
  check(`карта ${i}: старт и босс существуют`, map.start && map.boss);
  // связность старта и босса
  const seen = new Set([hexKey(map.start.q, map.start.r)]);
  const queue = [[map.start.q, map.start.r]];
  while (queue.length) {
    const [q, r] = queue.pop();
    for (const [nq, nr] of hexNeighbors(q, r)) {
      const k = hexKey(nq, nr);
      const c = map.cells.get(k);
      if (c && c.terrain !== 'water' && !seen.has(k)) { seen.add(k); queue.push([nq, nr]); }
    }
  }
  check(`карта ${i}: босс достижим`, seen.has(hexKey(map.boss.q, map.boss.r)));
  const pois = land.filter((c) => c.poi).map((c) => c.poi);
  check(`карта ${i}: есть подземелья/святилища/знания`, pois.includes('dungeon') && pois.includes('shrine') && pois.includes('lore'));
  check(`карта ${i}: 2 города`, pois.filter((p) => p === 'town').length === 2);
  for (const c of land) terrainTotals[c.terrain] = (terrainTotals[c.terrain] || 0) + 1;
}
check('все типы суши встречаются', ['plains', 'forest', 'mountain', 'swamp'].every((t) => terrainTotals[t] > 50));
console.log('Ландшафт (40 карт):', terrainTotals);

// ---------- 2. Кубики ----------
{
  const rng = makeRng('dice');
  let ok = 0, total = 0;
  for (let i = 0; i < 20000; i++) {
    const res = rollSkillCheck(rng, 8, 5);
    check('5 кубов', res.rolls.length === 5);
    if (i > 10) break; // структурная проверка только первые итерации
  }
  for (let i = 0; i < 20000; i++) {
    const res = rollSkillCheck(rng, 8, 1);
    total++; if (res.rolls[0].ok) ok++;
  }
  const expected = statThreshold(8) / 6;
  check(`частота успеха ~${expected.toFixed(2)}`, Math.abs(ok / total - expected) < 0.03);
}

// ---------- 3. Бой вручную ----------
for (let i = 0; i < 20; i++) {
  const s = newGameState('fight-' + i);
  startCombat(s, pickAmbush(s));
  let guard = 0;
  while (!checkCombatEnd(s) && guard++ < 1000) {
    const act = activeUnit(s);
    if (!act) break;
    if (act.kind === 'hero') {
      const target = s.combat.enemies.find((e) => e.hp > 0);
      performAttack(s, act, { kind: 'enemy', ref: target });
    } else {
      const alive = s.party.filter((h) => h.hp > 0);
      performAttack(s, act, { kind: 'hero', ref: s.rng.pick(alive) });
    }
    if (!checkCombatEnd(s)) advanceCombat(s);
  }
  const end = checkCombatEnd(s);
  check(`бой ${i} завершился`, end === 'victory' || end === 'defeat');
  if (end === 'victory') {
    const goldBefore = s.gold;
    combatRewards(s);
    check(`бой ${i}: награда выдана`, s.gold > goldBefore);
  }
}

// ---------- 4. Сериализация ----------
{
  const s = newGameState('save-test');
  s.gold = 123; s.turn = 7;
  const json = serializeState(s);
  const s2 = deserializeState(json);
  check('клетки восстановлены', s2.map.cells.size === s.map.cells.size);
  check('золото восстановлено', s2.gold === 123);
  check('ГПСЧ продолжает ту же последовательность', s.rng.next() === s2.rng.next());
  check('партия восстановлена', s2.party.length === 3 && s2.party[0].stats.str === s.party[0].stats.str);
}

// ---------- 5. События ----------
{
  const s = newGameState('events');
  const def = DICE_EVENTS[0];
  const goldBefore = s.gold;
  check('успех даёт золото', applyEventOutcome(s, def, true) && s.gold > goldBefore);
  const hpBefore = s.party[0].hp;
  applyEventOutcome(s, def, false);
  check('провал отнимает ОЗ', s.party[0].hp < hpBefore);
  const strBefore = s.party[0].stats.str;
  shrineBless(s, s.party[0], 'str');
  check('святилище +1', s.party[0].stats.str === strBefore + 1);
}

// ---------- 6. Контроллер: достижимость, ход, город ----------
{
  const g = new Game('ctrl');
  const reach = g.getReachable();
  check('достижимые клетки есть', reach.size > 0);
  check('стоимость в пределах ОД', [...reach.values()].every((v) => v.cost <= g.state.ap));
  const someKey = [...reach.keys()][0];
  const [q, r] = someKey.split(',').map(Number);
  const path = g.pathTo(q, r);
  check('путь строится', Array.isArray(path) && path.length > 0);
  const turnBefore = g.state.turn;
  g.endTurn();
  check('ход сменился', g.state.turn === turnBefore + 1 && g.state.ap === 4);
  // телепорт в город и торговля
  const town = [...g.state.map.cells.values()].find((c) => c.poi === 'town' && c.q !== g.state.pos.q);
  g.handleArrival(town);
  check('город открыт', g.state.phase === 'town');
  g.state.gold = 200;
  g.buyConsumable('potion');
  check('покупка зелья', g.state.bag.potion >= 3);
  g.state.party[0].hp = 5;
  g.rest();
  check('отдых лечит', g.state.party[0].hp === g.state.party[0].maxHp);
  g.leaveTown();
  check('выход из города', g.state.phase === 'explore');
  g.clearTimers();
}

// ---------- 7. Полные авто-походы (интеграция) ----------
function simulate(seed, policy) {
  const g = new Game(seed);
  const S = () => g.state;
  let guard = 0;
  while (guard++ < 4000 && S().phase !== 'won' && S().phase !== 'over') {
    const st = S();
    if (st.phase === 'combat') {
      g.clearTimers();
      const act = activeUnit(st);
      if (!act) { g.finishCombat(checkCombatEnd(st) || 'fled'); continue; }
      if (act.kind === 'hero') {
        const target = st.combat.enemies.find((e) => e.hp > 0);
        if (act.ref.hp < act.ref.maxHp * 0.4 && st.bag.potion > 0) g.combatAction('potion', 'potion');
        else if (target) g.combatAction('attack', target.uid);
        else g.finishCombat('victory');
      } else g.enemyStep();
    } else if (st.phase === 'event') {
      const pe = st.pendingEvent;
      const hero = st.party.find((h) => h.hp > 0);
      if (!hero) { st.phase = 'over'; continue; }
      if (pe.kind === 'shrine') g.resolveShrine(hero.id, 'str');
      else if (!pe.result) g.resolveDice(hero.id);
      else g.finishEvent();
    } else if (st.phase === 'town') {
      if (st.gold >= 15 && st.party.some((h) => h.hp < h.maxHp)) g.rest();
      g.leaveTown();
    } else {
      // лечение вне боя, как это делал бы игрок
      const wounded = st.party.find((h) => h.hp > 0 && h.hp < h.maxHp * 0.5);
      if (wounded && st.bag.potion > 0) { g.usePotion(wounded.id, 'potion'); continue; }
      const reach = g.getReachable();
      if (!reach.size) { g.endTurn(); continue; }
      const avgLvl = st.party.reduce((s, h) => s + h.level, 0) / 3;
      const needHeal = st.party.some((h) => h.hp < h.maxHp * 0.5);
      let goal;
      if (policy === 'rush' || avgLvl >= 3.5 || st.turn >= 24) goal = st.map.boss;
      else {
        let pois = [...st.map.cells.values()].filter((c) => c.poi && c.poi !== 'boss' && !c.used && c.seen);
        if (!needHeal) pois = pois.filter((c) => c.poi !== 'town');
        if (avgLvl < 2) pois = pois.filter((c) => c.poi !== 'dungeon');
        if (pois.length) {
          const w = (c) => hexDist(c.q, c.r, st.pos.q, st.pos.r) - (c.poi === 'shrine' || c.poi === 'lore' ? 2 : 0);
          pois.sort((a, b) => w(a) - w(b));
          goal = { q: pois[0].q, r: pois[0].r };
        } else goal = st.map.boss;
      }
      let bestK = null, bestD = Infinity;
      for (const k of reach.keys()) {
        const [q, r] = k.split(',').map(Number);
        const d = hexDist(q, r, goal.q, goal.r);
        if (d < bestD) { bestD = d; bestK = k; }
      }
      const path = g.pathTo(...bestK.split(',').map(Number));
      for (const k of path) {
        const cell = st.map.cells.get(k);
        st.ap -= TERRAINS[cell.terrain].cost;
        const [cq, cr] = k.split(',').map(Number);
        st.pos = { q: cq, r: cr };
        revealAround(st);
      }
      g._reachable = null;
      g.handleArrival(st.map.cells.get(hexKey(st.pos.q, st.pos.r)));
      if (st.ap <= 0 && st.phase === 'explore') g.endTurn();
    }
  }
  g.clearTimers();
  return { phase: S().phase, turn: S().turn, guard };
}

const results = { rush: { won: 0, over: 0, stuck: 0 }, farm: { won: 0, over: 0, stuck: 0 } };
for (let i = 0; i < 30; i++) {
  for (const policy of ['rush', 'farm']) {
    const r = simulate('sim-' + policy + '-' + i, policy);
    if (r.phase === 'won') results[policy].won++;
    else if (r.phase === 'over') results[policy].over++;
    else results[policy].stuck++;
    check(`поход ${policy}-${i} завершился`, r.phase === 'won' || r.phase === 'over');
  }
}
console.log('Авто-походы (30 сидов):', JSON.stringify(results));

// ---------- итог ----------
console.log(`\nИтог: ${passed} проверок пройдено, ${failed} провалено.`);
process.exit(failed ? 1 : 0);
ss.exit(failed ? 1 : 0);
