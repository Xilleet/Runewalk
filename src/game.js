// ============================================================
// game.js — контроллер игры. Владеет состоянием, правилами хода,
// перемещением, боем и событиями. UI общается с ним через методы,
// обратно — через this.view (инъекция из main.js, без циклов).
// ============================================================

import {
  newGameState,
  serializeState,
  deserializeState,
  addLog,
  welcomeLog,
  revealAround,
  cellAt,
  partyAlive,
  bossWakeTurn,
  makeHero,
  AP_PER_TURN,
  SAVE_KEY,
  gainXp,
} from "./state.js";
import {
  TERRAINS,
  CONSUMABLES,
  NIGHT_FLAVOR,
  BOSS_WARN_TURN,
  SKILLS,
  ZONES,
  MAX_ZONE,
  zoneShop,
  BAL,
  CLASSES,
  HERO_NAMES,
  SUPPORT_GEMS,
  MAX_ACTIVE_CONTRACTS,
} from "./data.js";
import { rollSupportGem } from "./sockets.js";
import { hexKey, hexNeighbors, hexDist } from "./hex.js";
import {
  getItem,
  rollLootItem,
  itemValue,
  swapEquip,
  cloneItemInstance,
  canHeroEquip,
} from "./loot.js";
import { GEMS, socketsForItem } from "./sockets.js";
import {
  startCombat,
  activeUnit,
  advanceCombat,
  checkCombatEnd,
  performAttack,
  performSkill,
  performMove,
  executeEnemyTurn,
  executeAllyTurn,
  combatRewards,
  attemptFlee,
  pickAmbush,
  dungeonGuardians,
  reviveDowned,
  currentZone,
  canSocketSupport,
} from "./combat.js";
import {
  ensureTownContract,
  acceptContract,
  abandonContract,
  onCombatVictory,
  onDungeonCleared,
  onPoiUsed,
  onTownVisit,
  onTurnAdvance,
  claimContract,
} from "./contracts.js";
import {
  pickArrivalEvent,
  checkEventChoice,
  applyAutoChoice,
  applyEventOutcome,
  shrineBless,
  chestLoot,
  loreStone,
} from "./events.js";
import { rollSkillCheck } from "./dice.js";
import {
  createDungeonRun,
  resolveDungeonEntryRoll,
  applyDungeonEntryOutcome,
  getDungeonCombatSetup,
  calcDungeonRoomRewards,
  completeDungeonRun,
} from "./dungeon.js";
import { igniteAllBushes } from "./battlefield.js";
import {
  salvageItem,
  upgradeItem,
  transferAffix,
  smeltSimpleGems,
} from "./forge.js";
import {
  spawnInitialPatrols,
  maybeRespawnPatrol,
  stepPatrols,
  patrolAt,
  patrolMood,
  rewardTierForMood,
  removePatrol,
  onPatrolFled,
} from "./patrols.js";
import {
  advanceWeather,
  getMovementCost,
  getWeatherCombatSnapshot,
} from "./weather.js";
import { sfx } from "./sfx.js";

export class Game {
  constructor(seed, partyClasses) {
    this.state = newGameState(seed, partyClasses);
    spawnInitialPatrols(this.state);
    this.view = null; // инъекция: объект из ui.js
    this.timers = new Set();
    this.moving = false;
    this.fastBattle = false;
    this._reachable = null;
    welcomeLog(this.state);
  }

  // ---------- служебное ----------
  delay(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }
  bDelay(fn, ms) {
    return this.delay(fn, this.fastBattle ? Math.round(ms * 0.38) : ms);
  }
  clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.moving = false;
  }
  refresh() {
    this._reachable = null;
    if (this.view) this.view.refresh();
  }
  toast(msg) {
    if (this.view) this.view.toast(msg);
  }

  // ---------- перемещение ----------
  // Достижимые клетки в пределах очков движения (Дейкстра по стоимости)
  getReachable() {
    if (this._reachable) return this._reachable;
    const s = this.state;
    const result = new Map();
    if (s.phase !== "explore") {
      this._reachable = result;
      return result;
    }
    const startKey = hexKey(s.pos.q, s.pos.r);
    const dist = new Map([[startKey, 0]]);
    const prev = new Map();
    const frontier = [[0, startKey]];
    while (frontier.length) {
      frontier.sort((a, b) => a[0] - b[0]);
      const [d, k] = frontier.shift();
      if (d > (dist.get(k) ?? Infinity)) continue;
      const [q, r] = k.split(",").map(Number);
      for (const [nq, nr] of hexNeighbors(q, r)) {
        const cell = cellAt(s, nq, nr);
        const stepCost = getMovementCost(s, cell);
        if (!Number.isFinite(stepCost)) continue;
        const nd = d + stepCost;
        if (nd > s.ap) continue;
        const nk = hexKey(nq, nr);
        if (nd < (dist.get(nk) ?? Infinity)) {
          dist.set(nk, nd);
          prev.set(nk, k);
          frontier.push([nd, nk]);
          result.set(nk, { cost: nd, prev: k });
        }
      }
    }
    this._reachable = result;
    return result;
  }

  pathTo(q, r) {
    const reach = this.getReachable();
    let k = hexKey(q, r);
    if (!reach.has(k)) return null;
    const path = [];
    while (reach.has(k)) {
      const info = reach.get(k);
      path.unshift(k);
      k = info.prev;
    }
    return path; // массив ключей от первого шага до цели
  }

  tryMoveTo(q, r) {
    const s = this.state;
    if (s.phase !== "explore" || this.moving) return;
    if (q === s.pos.q && r === s.pos.r) {
      const here = cellAt(s, q, r);
      if (
        here &&
        (patrolAt(s, q, r) ||
          here.poi === "town" ||
          ((here.poi === "shrine" ||
            here.poi === "lore" ||
            here.poi === "dungeon") &&
            !here.used))
      ) {
        this.handleArrival(here);
        this.refresh();
      }
      return;
    }
    const path = this.pathTo(q, r);
    if (!path) {
      const cell = cellAt(s, q, r);
      if (cell && !Number.isFinite(getMovementCost(s, cell))) {
        this.toast(
          cell.terrain === "water"
            ? "Вода непроходима."
            : "Высокие пики неприступны — ищите обход или перевал.",
        );
      } else if (cell) {
        this.toast("Не хватает очков движения — завершите ход.");
      }
      return;
    }
    this.moving = true;
    const step = (i) => {
      const [cq, cr] = path[i].split(",").map(Number);
      const cell = cellAt(s, cq, cr);
      s.ap -= getMovementCost(s, cell);
      s.pos = { q: cq, r: cr };
      s.stats.steps++;
      sfx.step();
      revealAround(s);
      this._reachable = null;
      if (this.view) this.view.refresh();
      const mustStop =
        cell.poi === "boss" ||
        (cell.poi === "dungeon" && !cell.used) ||
        !!patrolAt(s, cq, cr);
      if (i + 1 < path.length && !mustStop) {
        this.delay(() => step(i + 1), 150);
      } else {
        this.moving = false;
        this.handleArrival(cell);
        this.refresh();
      }
    };
    this.delay(() => step(0), 30);
  }

  // ---------- прибытие на клетку ----------
  handleArrival(cell) {
    const s = this.state;
    const key = hexKey(cell.q, cell.r);
    const zc = ZONES[cell.zone || 1];
    if (zc?.entry && !s.enteredZones.has(cell.zone)) {
      s.enteredZones.add(cell.zone);
      addLog(s, zc.entry.log, zc.entry.cls || "epic");
      this.toast(zc.entry.toast);
    }
    const patrol = patrolAt(s, cell.q, cell.r);
    if (patrol) {
      this.engagePatrol(patrol, false);
      return;
    }
    switch (cell.poi) {
      case "town":
        if (!cell.shop) {
          const z = cell.zone || 1;
          const zShop = zoneShop(z);
          const tier = Math.min(
            MAX_ZONE + 1,
            1 + Math.floor((s.turn - 1) / 8) + zShop.tierBonus,
          );
          cell.shop = [
            rollLootItem(s.rng, tier, zShop.baseRarity, z, s.party),
            rollLootItem(s.rng, tier, zShop.topRarity, z, s.party),
            rollLootItem(s.rng, tier, zShop.baseRarity, z, s.party),
            rollLootItem(s.rng, tier + 1, zShop.baseRarity, z, s.party),
          ];
        }
        if (!cell.supportShop) {
          const z = cell.zone || 1;
          const cnt = z >= 2 ? 2 : 1;
          const list = [];
          for (let i = 0; i < cnt; i++) {
            const sgId = rollSupportGem(s.rng, s.party, z, true, list);
            if (sgId && !list.includes(sgId)) list.push(sgId);
          }
          cell.supportShop = list;
        }
        if (!cell.recruits) {
          const z = cell.zone || 1;
          const avgLvl =
            s.party.reduce((sum, h) => sum + h.level, 0) /
            Math.max(1, s.party.length);
          const recLvl = Math.min(z, Math.max(1, Math.floor(avgLvl)));
          const cost = 35 + recLvl * 15;
          const taken = new Set(s.party.map((h) => h.classId));
          const pool = s.rng.shuffle(
            Object.keys(CLASSES).filter((cid) => !taken.has(cid)),
          );
          cell.recruits = pool.slice(0, 3).map((classId) => ({
            classId,
            name: s.rng.pick(HERO_NAMES[classId]),
            level: recLvl,
            cost,
          }));
        }
        s.phase = "town";
        s.townKey = key;
        ensureTownContract(s, cell);
        const delivered = onTownVisit(s, key);
        addLog(s, `🏰 Отряд входит в ${cell.name || "город"}.`, "system");
        if (delivered.length) {
          this.toast(
            `📜 Поручение «${delivered[0].title}» готово! Заберите награду у 🌿 Лекаря.`,
          );
        }
        return;
      case "dungeon":
        if (cell.used) {
          this.toast("Подземелье уже зачищено. Здесь тихо.");
          return;
        }
        createDungeonRun(s, key);
        s.pendingEvent = {
          kind: "dungeon_entry",
          cellKey: key,
          heroId: null,
          result: null,
          passed: false,
        };
        s.phase = "event";
        return;
      case "boss":
        addLog(
          s,
          "👑 Врата Цитадели распахиваются. Лич-Король поднимается с трона…",
          "epic",
        );
        this.beginCombat(BAL.bossParty, { boss: true });
        return;
      case "shrine":
        if (cell.used) {
          this.toast("Святилище угасло — его сила уже дарована.");
          return;
        }
        s.pendingEvent = { kind: "shrine", cellKey: key };
        s.phase = "event";
        return;
      case "lore": {
        if (cell.used) {
          this.toast("Письмена на камне уже прочитаны.");
          return;
        }
        cell.used = true;
        const { xp } = loreStone(s);
        const done = onPoiUsed(s, key);
        this.toast(
          done.length
            ? `📜 Поручение «${done[0].title}» выполнено!`
            : `📜 Камень знаний: +${xp} опыта каждому.`,
        );
        return;
      }
      default: {
        const ev = pickArrivalEvent(s);
        if (!ev) return;
        s.pendingEvent = {
          kind: "dice",
          def: ev.def,
          choiceIdx: ev.def.choices ? null : 0,
          heroId: null,
          result: null,
          passed: false,
          autoDone: false,
          autoOutcome: null,
        };
        s.phase = "event";
      }
    }
  }

  // ---------- ход ----------
  endTurn() {
    const s = this.state;
    if (s.phase !== "explore" || this.moving) return;
    s.turn++;
    s.ap = AP_PER_TURN;
    s.threat++;
    const expired = onTurnAdvance(s);
    const wChange = advanceWeather(s);
    if (wChange?.text) addLog(s, wChange.text, wChange.tone || "system");
    revealAround(s);
    if (expired.length) {
      this.toast(`⏳ Истёк срок поручения «${expired[0].title}».`);
    }
    if (s.turn === 9 || s.turn === 17)
      addLog(s, "🌑 Тьма сгущается. Враги становятся сильнее…", "bad");
    const wakeTurn = bossWakeTurn(s);
    if (s.turn === wakeTurn - 1)
      addLog(s, "⚠️ Ещё один ход — и Лич-Король обретёт полную силу!", "bad");
    if (s.turn >= wakeTurn && !s.bossEmpowered) {
      s.bossEmpowered = true;
      addLog(
        s,
        "💀 Ритуал завершён: Лич-Король пробудился и стал куда опаснее.",
        "epic",
      );
    }
    if (s.rng.chance(0.3))
      addLog(s, "🌙 " + s.rng.pick(NIGHT_FLAVOR), "system");
    maybeRespawnPatrol(s);
    const caught = stepPatrols(s);
    if (caught && s.phase === "explore") {
      this.engagePatrol(caught, true);
      return;
    }
    this.refresh();
  }

  // ---------- бой ----------
  beginCombat(enemyIds, opts = {}) {
    const cell = cellAt(this.state, this.state.pos.q, this.state.pos.r);
    const biome = opts.boss
      ? "boss"
      : opts.dungeonKey
        ? "dungeon"
        : cell
          ? cell.terrain
          : "plains";
    const weather = getWeatherCombatSnapshot(this.state, opts);
    startCombat(this.state, enemyIds, { ...opts, biome, weather });
    this.refresh();
    this.scheduleEnemy();
  }

  engagePatrol(patrol, ambushed = false) {
    const s = this.state;
    const mood = patrolMood(s, patrol);
    const rewardTier = rewardTierForMood(mood);
    addLog(
      s,
      ambushed
        ? `⚠️ ${patrol.emoji} ${patrol.name} настигает отряд!`
        : `⚔️ Отряд перехватывает ${patrol.emoji} ${patrol.name}!`,
      "combat",
    );
    this.beginCombat([...patrol.enemies], {
      patrolId: patrol.id,
      patrolReward: rewardTier,
    });
  }

  scheduleEnemy() {
    const act = activeUnit(this.state);
    if (!act) return;
    if (act.kind === "enemy") this.bDelay(() => this.enemyStep(), 850);
    else if (act.kind === "ally") this.bDelay(() => this.allyStep(), 620);
    else if (act.kind === "hero" && (act.ref.stunned || act.ref.frozen)) {
      this.bDelay(() => this.heroSkipStep(), 650);
    }
  }

  heroSkipStep() {
    const s = this.state;
    if (s.phase !== "combat" || !s.combat || s.combat.over || s.combat.busy)
      return;
    const act = activeUnit(s);
    if (!act || act.kind !== "hero" || (!act.ref.stunned && !act.ref.frozen))
      return;
    const wasFrozen = !!act.ref.frozen;
    s.combat.pendingSkipClear = { unit: act.ref, wasFrozen };
    s.combat.log.push({
      text: wasFrozen
        ? `🧊 ${act.ref.name} скован льдом и пропускает ход!`
        : `💫 ${act.ref.name} оглушён и пропускает ход!`,
      cls: "cl-miss",
    });
    s.combat.busy = true;
    this.refresh();
    this.fx({
      type: wasFrozen ? "hero_frozen" : "hero_stun",
      t: act.ref.id,
    });
    this.bDelay(() => {
      if (s.combat) s.combat.busy = false;
      this.postAction();
    }, 450);
  }

  combatAction(action, payload) {
    const s = this.state;
    const c = s.combat;
    if (s.phase !== "combat" || !c || c.over || c.busy) return;
    const act = activeUnit(s);
    if (!act || act.kind !== "hero" || act.ref.stunned || act.ref.frozen)
      return;
    const hero = act.ref;

    if (action === "attack") {
      const targetUid =
        typeof payload === "object" ? payload?.targetUid : payload;
      const focused = !!(
        typeof payload === "object" &&
        payload?.focused &&
        hero.focus > 0
      );
      const target = c.enemies.find((e) => e.uid === targetUid && e.hp > 0);
      if (!target) return;
      if (focused) hero.focus--;
      const result = performAttack(
        s,
        act,
        { kind: "enemy", ref: target },
        focused
          ? {
              accBonus: 0.25,
              critBonus: 0.15,
              pierceBonus: 2,
              focused: true,
              normalAttack: true,
            }
          : { normalAttack: true },
      );
      c.busy = true;
      this.fx({
        type: "slots",
        a: hero.id,
        t: target.uid,
        hit: result.hit,
        crit: result.crit,
      });
      this.bDelay(() => {
        if (!s.combat) return;
        this.refresh();
        this.fx({
          type: "attack",
          a: hero.id,
          t: target.uid,
          side: "hero",
          ...result,
        });
      }, 380);
      this.bDelay(() => {
        if (!s.combat) return;
        c.busy = false;
        this.postAction();
      }, 920);
    } else if (action === "skill") {
      const { skillId, targetUid, focused: wantFocus } = payload || {};
      const sk = SKILLS[skillId];
      if (!sk || (hero.cds && hero.cds[skillId] > 0)) return;
      const focused = !!(wantFocus && hero.focus > 0);
      if (!sk.needTarget) {
        const res = performSkill(s, act, skillId, null, { focused });
        if (!res || res.hit === false) {
          this.toast(
            "Невозможно применить навык — нет места или достигнут лимит.",
          );
          this.refresh();
          return;
        }
        if (focused) hero.focus--;
        c.busy = true;
        this.refresh();
        if (res.summonedUid) {
          this.fx({ type: "summon", t: res.summonedUid });
        } else if (res.healed > 0 && res.healedTargetId) {
          this.fx({ type: "heal", t: res.healedTargetId, amount: res.healed });
        } else {
          this.fx({
            type: "defend",
            t: res.healedTargetId || hero.id,
            heal: res.healed,
          });
        }
        this.flushTileFx(180);
        this.bDelay(() => {
          if (!s.combat) return;
          c.busy = false;
          this.postAction();
        }, 480);
        return;
      }
      const target = c.enemies.find((e) => e.uid === targetUid && e.hp > 0);
      if (!target) return;
      if (focused) hero.focus--;
      const result = performSkill(s, act, skillId, target, { focused });
      c.busy = true;
      this.fx({
        type: "slots",
        a: hero.id,
        t: target.uid,
        hit: result.hit,
        crit: result.crit,
      });
      this.bDelay(() => {
        if (!s.combat) return;
        this.refresh();
        this.fx({
          type: "attack",
          a: hero.id,
          t: target.uid,
          side: "hero",
          ...result,
        });
        this.flushTileFx(200);
      }, 540);
      this.bDelay(() => {
        if (!s.combat) return;
        c.busy = false;
        this.postAction();
      }, 1050);
    } else if (action === "move") {
      const { row, col, focused: wantFocus } = payload || {};
      if ((row !== 0 && row !== 1) || col < 0 || col > 3) return;
      if (hero.grid && hero.grid.row === row && hero.grid.col === col) return;
      const occupant = [...s.party, ...(c.allies || [])].find(
        (h) => h.hp > 0 && h.grid && h.grid.row === row && h.grid.col === col,
      );

      const freeMove = !!(wantFocus && hero.focus > 0);
      if (freeMove) {
        hero.focus--;
        c.log.push({
          text: `⚡ ${hero.name} делает рывок без траты хода!`,
          cls: "cl-heal",
        });
      }
      const moveRes = performMove(s, act, row, col);
      c.busy = true;
      this.refresh();
      this.fx({ type: "move", t: hero.id });
      if (moveRes?.swappedId) this.fx({ type: "move", t: moveRes.swappedId });
      this.flushTileFx(180);
      this.bDelay(() => {
        if (!s.combat) return;
        c.busy = false;
        if (!freeMove || hero.hp <= 0 || checkCombatEnd(s)) {
          this.postAction();
        } else {
          this.refresh();
        }
      }, 450);
    } else if (action === "defend") {
      hero.defending = true;
      c.log.push({
        text: `🛡️ ${hero.name} занимает глухую оборону: входящий урон вдвое меньше до его следующего хода.`,
        cls: "cl-heal",
      });
      c.busy = true;
      this.refresh();
      this.fx({ type: "defend", t: hero.id });
      this.bDelay(() => {
        c.busy = false;
        this.postAction();
      }, 400);
    } else if (action === "potion") {
      const itemId = payload;
      if (!s.bag[itemId] || hero.hp >= hero.maxHp) return;
      s.bag[itemId]--;
      const heal = CONSUMABLES[itemId].heal;
      hero.hp = Math.min(hero.maxHp, hero.hp + heal);
      c.log.push({
        text: `🧪 ${hero.name} выпивает зелье: +${heal} ОЗ.`,
        cls: "cl-heal",
      });
      c.busy = true;
      this.refresh();
      this.fx({ type: "heal", t: hero.id, amount: heal });
      this.bDelay(() => {
        c.busy = false;
        this.postAction();
      }, 450);
    } else if (action === "focus_crystal") {
      if (!s.bag.focus_crystal || hero.focus >= hero.maxFocus) return;
      s.bag.focus_crystal--;
      const gain = Math.min(
        hero.maxFocus - hero.focus,
        CONSUMABLES.focus_crystal.focus,
      );
      hero.focus += gain;
      c.log.push({
        text: `💠 ${hero.name} использует кристалл фокуса: +${gain} ⚡.`,
        cls: "cl-heal",
      });
      c.busy = true;
      this.refresh();
      this.fx({ type: "focus", t: hero.id, amount: gain });
      this.bDelay(() => {
        c.busy = false;
        this.postAction();
      }, 450);
    } else if (action === "bomb") {
      if (!s.bag.bomb) return;
      s.bag.bomb--;
      const [minD, maxD] = CONSUMABLES.bomb.dmg;
      const splash = [];
      for (const e of c.enemies) {
        if (e.hp <= 0) continue;
        const dmg = s.rng.int(minD, maxD);
        e.hp = Math.max(0, e.hp - dmg);
        splash.push({ uid: e.uid, dmg, killed: e.hp <= 0, name: e.name });
      }
      for (const e of c.enemies) {
        if (e.hp > 0 && ((e.chilled || 0) > 0 || e.frozen)) {
          e.chilled = 0;
          e.frozen = false;
        }
      }
      c.log.push({
        text: `💣 ${hero.name} швыряет алхимическую бомбу во врагов!`,
        cls: "cl-hit",
      });
      igniteAllBushes(s, "enemy", "Взрыв бомбы");
      for (const sp of splash) {
        if (sp.killed) {
          c.log.push({ text: `☠️ ${sp.name} повержен!`, cls: "cl-death" });
          addLog(s, `☠️ ${sp.name} повержен!`, "good");
        }
      }
      c.busy = true;
      this.refresh();
      this.fx({ type: "bomb", splash });
      this.bDelay(() => {
        c.busy = false;
        this.postAction();
      }, 550);
    } else if (action === "flee") {
      if (attemptFlee(s)) {
        addLog(s, "🏃 Отряд отрывается от погони и уходит.", "system");
        this.finishCombat("fled");
      } else {
        c.log.push({
          text: `🏃 ${hero.name} пытается увести отряд, но путь отрезан!`,
          cls: "cl-miss",
        });
        c.busy = true;
        this.refresh();
        this.bDelay(() => {
          c.busy = false;
          this.postAction();
        }, 450);
      }
    }
  }

  flushTileFx(delayMs = 0) {
    const c = this.state.combat;
    if (!c?.pendingTileFx?.length) return;
    const queue = c.pendingTileFx.splice(0);
    const emit = () => {
      if (!this.state.combat) return;
      for (const item of queue) this.fx({ type: "tile", ...item });
    };
    if (delayMs > 0) this.bDelay(emit, delayMs);
    else emit();
  }

  postAction() {
    const s = this.state;
    const skip = s.combat?.pendingSkipClear;
    if (skip) {
      s.combat.pendingSkipClear = null;
      skip.unit.stunned = false;
      skip.unit.frozen = false;
      if (skip.wasFrozen) skip.unit.chilled = 0;
      if (skip.unit.intent) skip.unit.intent = { type: "done" };
    }
    let end = checkCombatEnd(s);
    if (end) {
      this.finishCombat(end);
      return;
    }
    advanceCombat(s);
    this.refresh();
    this.flushTileFx(80);
    end = checkCombatEnd(s);
    if (end) {
      this.bDelay(() => this.finishCombat(end), 550);
      return;
    }
    this.scheduleEnemy();
  }

  enemyStep() {
    const s = this.state;
    if (s.phase !== "combat" || !s.combat || s.combat.over || s.combat.busy)
      return;
    const act = activeUnit(s);
    if (!act || act.kind !== "enemy") return;
    if (act.ref.hp <= 0) {
      this.postAction();
      return;
    }
    if (act.ref.frozen) {
      s.combat.pendingSkipClear = { unit: act.ref, wasFrozen: true };
      s.combat.log.push({
        text: `🧊 ${act.ref.name} скован льдом и пропускает ход!`,
        cls: "cl-miss",
      });
      s.combat.busy = true;
      this.refresh();
      this.fx({ type: "hero_frozen", t: act.ref.uid });
      this.bDelay(() => {
        if (s.combat) s.combat.busy = false;
        this.postAction();
      }, 450);
      return;
    }
    if (act.ref.stunned) {
      s.combat.pendingSkipClear = { unit: act.ref, wasFrozen: false };
      s.combat.log.push({
        text: `💫 ${act.ref.name} оглушён и пропускает ход!`,
        cls: "cl-miss",
      });
      s.combat.busy = true;
      this.refresh();
      this.fx({ type: "hero_stun", t: act.ref.uid });
      this.bDelay(() => {
        if (s.combat) s.combat.busy = false;
        this.postAction();
      }, 450);
      return;
    }
    const alive = s.party.filter((h) => h.hp > 0);
    if (!alive.length) {
      this.finishCombat("defeat");
      return;
    }
    const res = executeEnemyTurn(s, act.ref);
    s.combat.busy = true;
    this.refresh();
    if (res.action === "guard") {
      this.fx({ type: "defend", t: act.ref.uid, heal: res.heal });
      if (res.moved) {
        this.fx({ type: "move", t: act.ref.uid });
        this.flushTileFx(160);
      }
    } else if (res.action === "heal") {
      this.fx({ type: "heal", t: res.targetId, amount: res.amount });
    } else if (res.action === "summon") {
      this.fx({ type: "summon", t: res.summonedUid });
    } else if (res.action === "move") {
      this.fx({ type: "move", t: act.ref.uid });
      this.flushTileFx(160);
    } else if (res.action === "aoe") {
      this.fx({ type: "enemy_aoe", a: act.ref.uid, hits: res.hits });
    } else if (res.action === "frozen" || res.action === "stunned") {
      this.fx({
        type: res.action === "frozen" ? "hero_frozen" : "hero_stun",
        t: act.ref.uid,
      });
    } else if (res.action === "done") {
      /* без анимации атаки */
    } else {
      this.fx({
        type: "attack",
        a: act.ref.uid,
        t: res.targetId,
        side: "enemy",
        ...res,
      });
      if (res.movedId) this.fx({ type: "move", t: res.movedId });
      if (res.swappedId) this.fx({ type: "move", t: res.swappedId });
      this.flushTileFx(200);
    }
    this.bDelay(() => {
      if (s.combat) s.combat.busy = false;
      this.postAction();
    }, 550);
  }

  allyStep() {
    const s = this.state;
    if (s.phase !== "combat" || !s.combat || s.combat.over || s.combat.busy)
      return;
    const act = activeUnit(s);
    if (!act || act.kind !== "ally") return;
    if (act.ref.hp <= 0) {
      this.postAction();
      return;
    }
    if (act.ref.frozen || act.ref.stunned) {
      const wasFrozen = !!act.ref.frozen;
      s.combat.pendingSkipClear = { unit: act.ref, wasFrozen };
      s.combat.log.push({
        text: wasFrozen
          ? `🧊 ${act.ref.name} скован льдом и пропускает ход!`
          : `💫 ${act.ref.name} оглушён и пропускает ход!`,
        cls: "cl-miss",
      });
      s.combat.busy = true;
      this.refresh();
      this.fx({
        type: wasFrozen ? "hero_frozen" : "hero_stun",
        t: act.ref.uid,
      });
      this.bDelay(() => {
        if (s.combat) s.combat.busy = false;
        this.postAction();
      }, 450);
      return;
    }
    const res = executeAllyTurn(s, act.ref);
    if (!res) {
      this.postAction();
      return;
    }
    s.combat.busy = true;
    this.refresh();
    this.fx({
      type: "attack",
      a: act.ref.uid,
      t: res.targetId,
      side: "hero",
      ...res,
    });
    this.bDelay(() => {
      if (s.combat) s.combat.busy = false;
      this.postAction();
    }, 550);
  }

  // хук визуальных эффектов боя (UI может его игнорировать)
  fx(event) {
    if (this.view && this.view.battleFx) this.view.battleFx(event);
  }

  finishCombat(result) {
    const s = this.state;
    const c = s.combat;
    if (!c) return;
    c.over = true;
    let loot = null;
    if (result === "victory") {
      const baseKills = c.enemies.filter((e) => !e.summoned).length;
      s.stats.kills += baseKills;
      if (c.patrolId) removePatrol(s, c.patrolId);
      const inDungeonRun = !!(c.dungeonKey && s.dungeonRun);
      const isDungeonRoomMid = inDungeonRun && s.dungeonRun.roomIdx < 2;

      if (isDungeonRoomMid) {
        const cell = s.map.cells.get(c.dungeonKey);
        const roomRew = calcDungeonRoomRewards(s, s.dungeonRun.roomIdx, cell);
        if (!roomRew.alreadyPaid) {
          s.gold += roomRew.gold;
          for (const h of s.party) gainXp(s, h, roomRew.xp);
          addLog(
            s,
            `⚔️ Зал ${s.dungeonRun.roomIdx + 1}/3 зачищен! +${roomRew.gold} золота, +${roomRew.xp} опыта каждому.`,
            "gold",
          );
        }
        onCombatVictory(s, c.enemies.length, currentZone(s));
        reviveDowned(s);
        s.dungeonRun.roomIdx++;
        s.pendingEvent = {
          kind: "dungeon_between",
          clearedRoom: s.dungeonRun.roomIdx,
          roomRew,
        };
        s.phase = "event";
        s.combat = null;
        sfx.gold();
        this.refresh();
        return;
      }

      const rewards = combatRewards(s);
      reviveDowned(s);
      let chest = null;
      let dungeonBonus = null;
      const doneContracts = [];
      if (inDungeonRun) {
        const fin = completeDungeonRun(s);
        chest = fin?.chest || null;
        dungeonBonus = fin || null;
        doneContracts.push(...onDungeonCleared(s, c.dungeonKey));
      } else if (c.dungeonKey) {
        const cell = s.map.cells.get(c.dungeonKey);
        if (cell) cell.used = true;
        chest = chestLoot(s);
        doneContracts.push(...onDungeonCleared(s, c.dungeonKey));
      }
      doneContracts.push(...onCombatVictory(s, baseKills, currentZone(s)));
      if (doneContracts.length && !c.boss) {
        this.toast(`📜 Поручение «${doneContracts[0].title}» выполнено!`);
      }
      if (c.boss) {
        s.phase = "won";
        sfx.win();
        addLog(
          s,
          "👑 Лич-Король рассыпается прахом. Королевство спасено!",
          "epic",
        );
      } else {
        s.phase = "explore";
        loot = { rewards, chest, dungeonBonus, boss: false };
      }
    } else if (result === "defeat") {
      s.dungeonRun = null;
      s.phase = "over";
      sfx.lose();
      addLog(s, "💀 Отряд пал. Тьма накрывает королевство…", "bad");
    } else {
      if (c.dungeonKey) s.dungeonRun = null;
      if (c.patrolId) onPatrolFled(s, c.patrolId);
      for (const h of s.party) {
        h.defending = false;
        h.weakened = false;
        h.stunned = false;
        h.chilled = 0;
        h.frozen = false;
        h._oathCharge = 0;
        delete h.cds;
      }
      s.phase = "explore"; // fled
    }
    s.combat = null;
    this.refresh();
    if (loot && this.view) this.view.openLoot(loot);
  }

  // ---------- кубиковые события и развилки ----------
  pickEventChoice(idx) {
    const s = this.state;
    const pe = s.pendingEvent;
    if (s.phase !== "event" || !pe || pe.kind !== "dice") return;
    if (pe.choiceIdx !== null && pe.choiceIdx !== undefined) return;
    const ch = pe.def.choices?.[idx];
    if (!ch) return;
    const check = checkEventChoice(s, ch);
    if (!check.ok) {
      this.toast(check.reason);
      return;
    }

    if (ch.kind === "combat") {
      s.stats.events++;
      s.pendingEvent = null;
      addLog(s, `🎲 ${pe.def.title}: отряд вступает в бой!`, "combat");
      const enemies = ch.enemies?.length ? ch.enemies : pickAmbush(s);
      this.beginCombat(enemies);
      return;
    }

    if (ch.kind === "auto") {
      const outcome = applyAutoChoice(s, pe.def, ch);
      pe.choiceIdx = idx;
      pe.autoDone = true;
      pe.autoOutcome = outcome;
      if (outcome.tone === "bad") sfx.hit();
      else if (outcome.tone === "heal") sfx.heal();
      else if (outcome.tone === "gold") sfx.gold();
      else sfx.loot();
      this.refresh();
      return;
    }

    pe.choiceIdx = idx;
    this.refresh();
  }

  backEventChoice() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "dice" ||
      pe.result ||
      pe.autoDone
    )
      return;
    pe.choiceIdx = null;
    this.refresh();
  }

  resolveDice(heroId, focusSpent = 0) {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "dice" ||
      pe.result ||
      pe.autoDone
    )
      return;
    const ch = pe.def.choices ? pe.def.choices[pe.choiceIdx] : pe.def;
    if (!ch || (ch.kind && ch.kind !== "dice")) return;
    const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
    if (!hero) return;
    const spent = Math.min(
      hero.focus || 0,
      Math.max(0, focusSpent | 0),
      Math.max(0, ch.need - 1),
      2,
      ch.dice,
    );
    hero.focus -= spent;
    pe.heroId = heroId;
    pe.result = rollSkillCheck(s.rng, hero.stats[ch.stat], ch.dice, spent);
    pe.passed = pe.result.successes >= ch.need;
    this.refresh();
  }

  finishEvent() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (!pe || pe.kind !== "dice") return;
    let alive = true;
    if (pe.autoDone) {
      alive = partyAlive(s);
    } else {
      if (!pe.result) return;
      const ch = pe.def.choices ? pe.def.choices[pe.choiceIdx] : pe.def;
      alive = applyEventOutcome(s, pe.def, pe.passed, ch);
    }
    s.pendingEvent = null;
    s.phase = alive ? "explore" : "over";
    if (!alive) {
      sfx.lose();
      addLog(s, "💀 Отряд пал. Тьма накрывает королевство…", "bad");
    }
    this.refresh();
  }

  resolveShrine(heroId, stat) {
    const s = this.state;
    const pe = s.pendingEvent;
    if (s.phase !== "event" || !pe || pe.kind !== "shrine") return;
    const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
    if (!hero) return;
    shrineBless(s, hero, stat);
    const cell = s.map.cells.get(pe.cellKey);
    if (cell) cell.used = true;
    const done = onPoiUsed(s, pe.cellKey);
    if (done.length) {
      this.toast(`📜 Поручение «${done[0].title}» выполнено!`);
    }
    s.pendingEvent = null;
    s.phase = "explore";
    this.refresh();
  }

  resolveDungeonCheck(heroId, focusSpent = 0) {
    const s = this.state;
    const pe = s.pendingEvent;
    if (s.phase !== "event" || !pe || pe.kind !== "dungeon_entry" || pe.result)
      return;
    if (!resolveDungeonEntryRoll(s, heroId, focusSpent)) return;
    this.refresh();
  }

  enterDungeon(mode = "check") {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "dungeon_entry" ||
      !s.dungeonRun
    )
      return;
    if (mode === "check" && !pe.result) return;
    const res = applyDungeonEntryOutcome(s, mode);
    s.pendingEvent = null;
    if (!res.ok) {
      s.dungeonRun = null;
      s.phase = "over";
      sfx.lose();
      addLog(s, "💀 Отряд пал на пороге подземелья…", "bad");
      this.refresh();
      return;
    }
    const setup = getDungeonCombatSetup(s);
    this.beginCombat(setup.enemyIds, setup.opts);
  }

  continueDungeonRoom() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "dungeon_between" ||
      !s.dungeonRun
    ) {
      return;
    }
    s.pendingEvent = null;
    const setup = getDungeonCombatSetup(s);
    this.beginCombat(setup.enemyIds, setup.opts);
  }

  retreatDungeon() {
    const s = this.state;
    s.dungeonRun = null;
    s.pendingEvent = null;
    s.phase = "explore";
    addLog(s, "🚪 Отряд отступает из подземелья к выходу.", "system");
    this.refresh();
  }

  useDungeonSupply(heroId, itemId) {
    const s = this.state;
    const pe = s.pendingEvent;
    if (s.phase !== "event" || !pe || pe.kind !== "dungeon_between") return;
    const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
    const item = CONSUMABLES[itemId];
    if (!hero || !item || !(s.bag[itemId] > 0)) return;
    if (item.kind === "focus") {
      if ((hero.focus ?? 0) >= (hero.maxFocus ?? 3)) return;
      s.bag[itemId]--;
      hero.focus = Math.min(hero.maxFocus ?? 3, (hero.focus ?? 0) + item.focus);
      sfx.defend();
      addLog(
        s,
        `💠 ${hero.name} использует кристалл фокуса (+${item.focus} ⚡).`,
        "good",
      );
    } else if (item.kind === "heal") {
      if (hero.hp >= hero.maxHp) return;
      s.bag[itemId]--;
      hero.hp = Math.min(hero.maxHp, hero.hp + item.heal);
      sfx.heal();
      addLog(
        s,
        `🧪 ${hero.name} выпивает ${item.name.toLowerCase()} (+${item.heal} ОЗ).`,
        "good",
      );
    }
    this.refresh();
  }

  // ---------- город ----------
  buyConsumable(itemId) {
    const s = this.state;
    const item = CONSUMABLES[itemId];
    if (s.phase !== "town" || !item || s.gold < item.price) return;
    s.gold -= item.price;
    sfx.gold();
    s.bag[itemId] = (s.bag[itemId] || 0) + 1;
    addLog(s, `🛒 Куплено: ${item.name} (−${item.price} золота).`, "gold");
    this.refresh();
  }

  buyEquip(shopIdx, heroId) {
    const s = this.state;
    const cell = s.map.cells.get(s.townKey);
    const ref = cell && cell.shop ? cell.shop[shopIdx] : null;
    const item = getItem(ref);
    const hero = s.party.find((h) => h.id === heroId);
    if (s.phase !== "town" || !item || !hero || s.gold < item.price) return;
    if (!canHeroEquip(hero, item)) {
      this.toast(`${hero.name} не может использовать это оружие.`);
      return;
    }
    s.gold -= item.price;
    cell.shop.splice(shopIdx, 1);
    const oldRef = swapEquip(hero, ref);
    if (oldRef) s.stash.push(oldRef);
    sfx.gold();
    addLog(
      s,
      `🛒 ${hero.name} приобретает ${item.emoji} ${item.name} (−${item.price} золота).`,
      "gold",
    );
    this.refresh();
  }

  buySupportGem(shopIdx) {
    const s = this.state;
    const cell = s.map.cells.get(s.townKey);
    const sgId = cell?.supportShop?.[shopIdx];
    const sg = SUPPORT_GEMS[sgId];
    if (s.phase !== "town" || !sg) return;
    const price = 45 + (sg.minZone || 1) * 20;
    if (s.gold < price) return;
    s.gold -= price;
    cell.supportShop.splice(shopIdx, 1);
    s.supportGems = s.supportGems || [];
    s.supportGems.push(sgId);
    sfx.gold();
    addLog(
      s,
      `🛒 Куплен камень поддержки: ${sg.emoji} ${sg.name} (−${price} золота).`,
      "gold",
    );
    this.refresh();
  }

  canManageSupports() {
    const s = this.state;
    return (
      s.phase === "explore" ||
      s.phase === "town" ||
      (s.phase === "event" && s.pendingEvent?.kind === "dungeon_between")
    );
  }

  socketSupport(heroId, skillId, supportIdx) {
    if (!this.canManageSupports()) return;
    const s = this.state;
    const hero = s.party.find((h) => h.id === heroId);
    const sgId = s.supportGems?.[supportIdx];
    if (!hero || !sgId || !canSocketSupport(hero, skillId, sgId)) return;
    s.supportGems.splice(supportIdx, 1);
    hero.supports = hero.supports || {};
    hero.supports[skillId] = hero.supports[skillId] || [];
    hero.supports[skillId].push(sgId);
    const sg = SUPPORT_GEMS[sgId];
    sfx.loot();
    addLog(
      s,
      `💠 ${hero.name} вставляет поддержку «${sg.name}» в «${SKILLS[skillId].name}».`,
      "epic",
    );
    this.refresh();
  }

  unsocketSupport(heroId, skillId, slotIdx) {
    if (!this.canManageSupports()) return;
    const s = this.state;
    const hero = s.party.find((h) => h.id === heroId);
    const list = hero?.supports?.[skillId];
    if (!hero || !Array.isArray(list) || !list[slotIdx]) return;
    const [sgId] = list.splice(slotIdx, 1);
    s.supportGems = s.supportGems || [];
    s.supportGems.push(sgId);
    sfx.defend();
    this.refresh();
  }

  equipFromStash(stashIdx, heroId) {
    const s = this.state;
    if (s.phase !== "explore" && s.phase !== "town") return;
    const ref = s.stash[stashIdx];
    const item = getItem(ref);
    const hero = s.party.find((h) => h.id === heroId);
    if (!item || !hero) return;
    if (!canHeroEquip(hero, item)) {
      this.toast(`${hero.name} не может использовать это оружие.`);
      return;
    }
    s.stash.splice(stashIdx, 1);
    const oldRef = swapEquip(hero, ref);
    if (oldRef) s.stash.splice(stashIdx, 0, oldRef);
    addLog(s, `🎒 ${hero.name} надевает ${item.emoji} ${item.name}.`, "info");
    this.refresh();
  }

  toggleStashLock(stashIdx) {
    const s = this.state;
    const ref = s.stash[stashIdx];
    if (!ref) return null;
    const item = typeof ref === "object" ? ref : cloneItemInstance(ref);
    if (!item) return null;
    item.locked = !item.locked;
    s.stash[stashIdx] = item;
    this.refresh();
    return item.locked;
  }

  sellStashItem(stashIdx) {
    const s = this.state;
    if (s.phase !== "town") return;
    const ref = s.stash[stashIdx];
    const item = getItem(ref);
    if (!item) return;
    if (item.locked) {
      this.toast("🔒 Предмет заблокирован — сначала снимите замок.");
      return;
    }
    const price = itemValue(item);
    s.stash.splice(stashIdx, 1);
    s.gold += price;
    sfx.gold();
    addLog(
      s,
      `🪙 Продано: ${item.emoji} ${item.name} (+${price} золота).`,
      "gold",
    );
    this.refresh();
  }

  dropStashItem(stashIdx) {
    const s = this.state;
    const ref = s.stash[stashIdx];
    const item = getItem(ref);
    if (!item) return;
    if (item.locked) {
      this.toast("🔒 Предмет заблокирован — сначала снимите замок.");
      return;
    }
    s.stash.splice(stashIdx, 1);
    this.toast(`Предмет «${item.name}» выброшен.`);
    this.refresh();
  }

  hasForge() {
    const s = this.state;
    const cell = s.map.cells.get(s.townKey);
    return (
      s.phase === "town" && !!cell && ZONES[cell.zone || 1]?.hasForge === true
    );
  }

  salvageStashItem(stashIdx) {
    if (!this.hasForge()) return;
    const res = salvageItem(this.state, stashIdx);
    if (!res) return;
    sfx.gold();
    this.toast(`♻️ Получено +${res.gain} осколков`);
    this.refresh();
  }

  upgradeHeroItem(heroId, slot) {
    if (!this.hasForge()) return;
    const hero = this.state.party.find((h) => h.id === heroId);
    if (!hero) return;
    const res = upgradeItem(this.state, hero, slot);
    if (!res) return;
    sfx.defend();
    this.toast(`⚒️ Заточено: ${res.name}`);
    this.refresh();
  }

  transferAffixToHero(heroId, slot, stashIdx, affixIdx) {
    if (!this.hasForge()) return;
    const hero = this.state.party.find((h) => h.id === heroId);
    if (!hero) return;
    const res = transferAffix(this.state, hero, slot, stashIdx, affixIdx);
    if (!res) return;
    sfx.lvlup();
    this.toast(`✨ Аффикс перенесён на ${res.name}`);
    this.refresh();
  }

  socketGemToHero(heroId, slot, gemIdx) {
    if (!this.hasForge()) return;
    const s = this.state;
    const hero = s.party.find((h) => h.id === heroId);
    const gemId = s.gems?.[gemIdx];
    const gem = GEMS[gemId];
    if (!hero || !gem) return;
    const ref = hero[slot];
    const curItem = getItem(ref);
    if (!curItem || ref === "none") return;
    const maxS = socketsForItem(curItem);
    const curGems = curItem.gems || [];
    if (curGems.length >= maxS) return;

    const next = cloneItemInstance(ref);
    next.gems.push(gemId);
    s.gems.splice(gemIdx, 1);
    swapEquip(hero, next);

    sfx.loot();
    addLog(
      s,
      `💎 ${hero.name} вставляет ${gem.emoji} ${gem.name} в ${next.emoji} ${next.name}.`,
      "epic",
    );
    this.toast(`💎 Инкрустировано: ${gem.name}`);
    this.refresh();
  }

  unsocketGemFromHero(heroId, slot, gemSlotIdx, keep = false) {
    if (!this.hasForge()) return;
    const s = this.state;
    const hero = s.party.find((h) => h.id === heroId);
    if (!hero) return;
    const ref = hero[slot];
    const curItem = getItem(ref);
    const gemId = curItem?.gems?.[gemSlotIdx];
    const gem = GEMS[gemId];
    if (!curItem || !gem) return;

    if (keep && !(s.bag.extractor > 0)) {
      this.toast("Нужны 🔧 Клещи ювелира, чтобы вынуть камень целым!");
      return;
    }

    const next = cloneItemInstance(ref);
    next.gems.splice(gemSlotIdx, 1);
    swapEquip(hero, next);

    if (keep) {
      s.bag.extractor--;
      s.gems.push(gemId);
      sfx.defend();
      addLog(
        s,
        `🔧 Извлечён целый камень ${gem.emoji} ${gem.name} из ${next.name}.`,
        "good",
      );
      this.toast(`🔧 Камень спасён: ${gem.name}`);
    } else {
      sfx.hit();
      addLog(
        s,
        `💥 Камень ${gem.emoji} ${gem.name} раскололся при извлечении из ${next.name}.`,
        "bad",
      );
      this.toast(`💥 Камень раскололся: ${gem.name}`);
    }
    this.refresh();
  }

  smeltGems(indices) {
    if (!this.hasForge()) return;
    const cell = this.state.map.cells.get(this.state.townKey);
    const res = smeltSimpleGems(this.state, indices, cell?.zone || 2);
    if (!res) return;
    const g = GEMS[res];
    sfx.lvlup();
    this.toast(`⚗️ Получен странный камень: ${g.emoji} ${g.name}!`);
    this.refresh();
  }

  useExploreItem(itemId) {
    const s = this.state;
    if (s.phase !== "explore" || !s.bag[itemId]) return;
    const item = CONSUMABLES[itemId];
    if (!item) return;
    if (item.kind === "ap") {
      s.bag[itemId]--;
      s.ap += item.ap;
      sfx.loot();
      addLog(s, `⚡ Тоник бодрости: +${item.ap} ОД на этот ход.`, "good");
      this.refresh();
    } else if (item.kind === "vision") {
      s.bag[itemId]--;
      sfx.loot();
      for (const c of s.map.cells.values()) {
        if (hexDist(c.q, c.r, s.pos.q, s.pos.r) <= item.radius) c.seen = true;
      }
      addLog(
        s,
        `🦅 Свиток орла раскрывает окрестности на ${item.radius} гекса!`,
        "good",
      );
      this.refresh();
    } else if (item.kind === "camp") {
      if (this.moving) return;
      if (s.ap < 2) {
        this.toast(
          "⛺ Для разбивки лагеря нужно минимум 2 ОД — завершите ход.",
        );
        return;
      }
      const needCamp = s.party.some(
        (h) =>
          h.hp < h.maxHp || (h.focus ?? 0) < (h.maxFocus ?? 3) || h.injured,
      );
      if (!needCamp) {
        this.toast("Отряд полон сил и Фокуса — лагерь не нужен.");
        return;
      }
      s.bag[itemId]--;
      let revived = 0;
      for (const h of s.party) {
        if (h.hp <= 0) {
          h.hp = Math.max(1, Math.round(h.maxHp * 0.5));
          revived++;
        } else {
          h.hp = Math.min(
            h.maxHp,
            h.hp + Math.max(2, Math.round(h.maxHp * 0.4)),
          );
        }
        h.injured = false;
        h.focus = Math.min(h.maxFocus ?? 3, (h.focus ?? 0) + 1);
      }
      sfx.heal();
      addLog(
        s,
        `⛺ Отряд разбивает походный шатёр${revived ? ` (поднято: ${revived})` : ""}: ОЗ и +1 ⚡ восстановлены, ход завершён.`,
        "good",
      );
      this.toast(
        "⛺ Привал окончен: силы восстановлены, начинается новый ход.",
      );
      this.endTurn();
    }
  }

  rest() {
    const s = this.state;
    const cost = 15;
    if (s.phase !== "town" || s.gold < cost) return;
    const living = s.party.filter((h) => h.hp > 0);
    const hasDowned = s.party.some((h) => h.hp <= 0);
    if (
      living.every(
        (h) => h.hp >= h.maxHp && h.focus >= h.maxFocus && !h.injured,
      )
    ) {
      this.toast(
        hasDowned
          ? "Живые герои полны сил — павшего поднимет 🌿 Лекарь."
          : "Живые герои уже полны сил и Фокуса.",
      );
      return;
    }
    s.gold -= cost;
    for (const h of living) {
      h.hp = h.maxHp;
      h.focus = h.maxFocus;
      h.injured = false;
    }
    sfx.heal();
    addLog(
      s,
      `🛏️ Ночлег на постоялом дворе: ОЗ, Фокус и травмы живых героев сняты (−${cost} золота).`,
      "good",
    );
    this.refresh();
  }

  healerRevive(heroId) {
    const s = this.state;
    const cost = 30;
    const hero = s.party.find((h) => h.id === heroId && h.hp <= 0);
    if (s.phase !== "town" || !hero || s.gold < cost) return;
    s.gold -= cost;
    hero.hp = hero.maxHp;
    hero.injured = false;
    sfx.heal();
    addLog(
      s,
      `🌿 Лекарь приводит в чувство ${hero.name}: ${hero.hp}/${hero.maxHp} ОЗ (−${cost} золота).`,
      "good",
    );
    this.toast(`🌿 ${hero.name} снова в строю!`);
    this.refresh();
  }

  healerMend(heroId) {
    const s = this.state;
    const cost = 12;
    const hero = s.party.find(
      (h) => h.id === heroId && h.hp > 0 && (h.hp < h.maxHp || h.injured),
    );
    if (s.phase !== "town" || !hero || s.gold < cost) return;
    const hadInjury = !!hero.injured;
    s.gold -= cost;
    hero.hp = hero.maxHp;
    hero.injured = false;
    sfx.heal();
    addLog(
      s,
      `🩹 Лекарь перевязывает раны ${hero.name}: полные ОЗ${hadInjury ? ", травма снята" : ""} (−${cost} золота).`,
      "good",
    );
    this.refresh();
  }

  hireRecruit(recruitIdx) {
    const s = this.state;
    if (s.phase !== "town" || !s.townKey || s.party.length >= 3) return;
    const cell = s.map.cells.get(s.townKey);
    const rec = cell?.recruits?.[recruitIdx];
    if (!rec || s.gold < rec.cost) return;
    if (s.party.some((h) => h.classId === rec.classId)) {
      this.toast("Герой этого класса уже в отряде.");
      return;
    }

    let maxIdx = -1;
    for (const h of s.party) {
      const m = typeof h.id === "string" ? h.id.match(/^h(\d+)$/) : null;
      if (m) maxIdx = Math.max(maxIdx, Number(m[1]));
    }
    const hero = makeHero(rec.classId, s.rng, maxIdx + 1, rec.level, rec.name);
    s.gold -= rec.cost;
    cell.recruits.splice(recruitIdx, 1);
    s.party.push(hero);

    sfx.lvlup();
    addLog(
      s,
      `🍺 К отряду присоединяется ${hero.emoji} ${hero.name} (${CLASSES[rec.classId].name}, ур. ${hero.level}) (−${rec.cost}🪙).`,
      "epic",
    );
    this.toast(`🍺 ${hero.name} вступает в отряд!`);
    this.refresh();
  }

  acceptTownContract() {
    const s = this.state;
    if (s.phase !== "town" || !s.townKey) return;
    if ((s.contracts || []).length >= MAX_ACTIVE_CONTRACTS) {
      this.toast(
        `Нельзя взять больше ${MAX_ACTIVE_CONTRACTS} поручений одновременно.`,
      );
      return;
    }
    const ct = acceptContract(s, s.townKey);
    if (!ct) {
      this.toast("Цель поручения уже зачищена — список обновлён.");
      this.refresh();
      return;
    }
    sfx.loot();
    this.toast(`📜 Принято: ${ct.title}`);
    this.refresh();
  }

  abandonActiveContract(contractId) {
    const removed = abandonContract(this.state, contractId);
    if (!removed) return;
    this.toast(`Поручение «${removed.title}» отменено.`);
    this.refresh();
  }

  claimTownContract(contractId, pickIdx) {
    const s = this.state;
    if (s.phase !== "town" || !s.townKey) return;
    const res = claimContract(s, contractId, pickIdx, s.townKey);
    if (!res) return;
    sfx.win();
    this.toast(`🏆 Награда получена: ${res.pickText}`);
    this.refresh();
  }

  leaveTown() {
    const s = this.state;
    if (s.phase !== "town") return;
    s.phase = "explore";
    s.townKey = null;
    this.refresh();
  }

  // ---------- сумка вне боя ----------
  spendFocusForAp(heroId) {
    const s = this.state;
    if (s.phase !== "explore" || this.moving) return;
    const hero = s.party.find((h) => h.id === heroId && h.hp > 0);
    if (!hero || hero.focus <= 0) return;
    hero.focus--;
    s.ap += 1;
    sfx.loot();
    addLog(s, `⚡ ${hero.name} тратит 1 Фокус: +1 ОД на этот ход.`, "good");
    this.refresh();
  }

  usePotion(heroId, itemId) {
    const s = this.state;
    if (s.phase !== "explore") return;
    const hero = s.party.find((h) => h.id === heroId);
    const item = CONSUMABLES[itemId];
    if (!hero || !item || !s.bag[itemId]) return;
    if (hero.hp <= 0) {
      this.toast("Герой без сознания — его поднимут после ближайшей победы.");
      return;
    }
    if (item.kind === "focus") {
      if (hero.focus >= hero.maxFocus) {
        this.toast(`У ${hero.name} уже полный Фокус.`);
        return;
      }
      s.bag[itemId]--;
      hero.focus = Math.min(hero.maxFocus, hero.focus + item.focus);
      sfx.defend();
      addLog(
        s,
        `💠 ${hero.name} использует кристалл фокуса: +${item.focus} ⚡.`,
        "good",
      );
      this.refresh();
      return;
    }
    if (hero.hp >= hero.maxHp) {
      this.toast(`${hero.name} уже полон сил.`);
      return;
    }
    s.bag[itemId]--;
    hero.hp = Math.min(hero.maxHp, hero.hp + item.heal);
    sfx.heal();
    addLog(
      s,
      `🧪 ${hero.name} выпивает ${item.name.toLowerCase()}: +${item.heal} ОЗ.`,
      "good",
    );
    this.refresh();
  }

  // ---------- сохранение / новая игра ----------
  save() {
    const s = this.state;
    if (s.phase !== "explore") {
      this.toast("Сохраняться можно только во время путешествия.");
      return;
    }
    try {
      localStorage.setItem(SAVE_KEY, serializeState(s));
      this.toast("💾 Поход сохранён.");
    } catch (e) {
      this.toast("Не удалось сохранить поход (хранилище недоступно).");
    }
  }

  load() {
    let json = null;
    try {
      json = localStorage.getItem(SAVE_KEY);
    } catch (e) {
      /* ignore */
    }
    if (!json) {
      this.toast("Сохранений пока нет.");
      return;
    }
    try {
      const state = deserializeState(json);
      this.clearTimers();
      this.state = state;
      if (!Array.isArray(JSON.parse(json).patrols)) spawnInitialPatrols(state);
      addLog(state, "📂 Поход продолжается из сохранения.", "system");
      if (this.view) this.view.afterStateSwap();
      this.refresh();
    } catch (e) {
      this.toast(
        e?.message === "outdated_save"
          ? "Сохранение от старой версии игры — начните новый поход."
          : "Сохранение повреждено.",
      );
    }
  }

  restart(seed, partyClasses) {
    this.clearTimers();
    this.state = newGameState(seed, partyClasses);
    spawnInitialPatrols(this.state);
    welcomeLog(this.state);
    if (this.view) this.view.afterStateSwap();
    const startCell = cellAt(this.state, this.state.pos.q, this.state.pos.r);
    if (startCell?.poi === "town") this.handleArrival(startCell);
    this.refresh();
  }
}
