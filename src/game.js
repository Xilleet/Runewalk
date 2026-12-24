// ============================================================
// game.js — контроллер игры. Владеет состоянием, правилами хода,
// перемещением, боем и событиями. UI общается с ним через методы,
// обратно — через this.view (инъекция из main.js, без циклов).
// ============================================================

import {
  newGameState,
  addLog,
  welcomeLog,
  revealAround,
  cellAt,
  partyAlive,
  bossWakeTurn,
  AP_PER_TURN,
  gainXp,
  applyLevelStatPick,
  applyLevelPerkPick,
} from "./state.js";
import {
  CONSUMABLES,
  NIGHT_FLAVOR,
  SKILLS,
  ZONES,
  MAX_ZONE,
  zoneShop,
  BAL,
  CLASSES,
  HERO_NAMES,
  TRAITS,
  rollHeroTraits,
} from "./data.js";
import { makeRng } from "./rng.js";
import { rollSupportGem } from "./sockets.js";
import { hexKey, hexNeighbors, hexDist } from "./hex.js";
import { rollLootItem } from "./loot.js";
import { GEMS, socketsForItem } from "./sockets.js";
import {
  startCombat,
  activeUnit,
  advanceCombat,
  checkCombatEnd,
  performAttack,
  performSkill,
  performMove,
  getHeroWeaponSkill,
  executeEnemyTurn,
  executeAllyTurn,
  combatRewards,
  attemptFlee,
  pickAmbush,
  reviveDowned,
  currentZone,
} from "./combat.js";
import {
  ensureTownContract,
  onCombatVictory,
  onDungeonCleared,
  onPoiUsed,
  onTownVisit,
  onTurnAdvance,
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
import { rollSkillCheck, eventDiceForHero } from "./dice.js";
import {
  createDungeonRun,
  resolveDungeonEntryRoll,
  calcDungeonRoomRewards,
  completeDungeonRun,
  gameEnterDungeon,
  gameContinueDungeonRoom,
  gameRetreatDungeon,
  gameUseDungeonSupply,
  createBossRun,
  getBossCombatSetup,
  applyBossPhaseBreather,
} from "./dungeon.js";
import { igniteAllBushes, extinguishTileAt } from "./battlefield.js";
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
import { persistSave, persistLoad, persistRestart } from "./persist.js";
import {
  canManageSupports,
  inventorySocketSupport,
  inventoryUnsocketSupport,
  inventoryEquipFromStash,
  inventoryToggleStashLock,
  inventorySellStashItem,
  inventoryDropStashItem,
  inventoryHasForge,
  inventorySalvageStashItem,
  inventoryUpgradeHeroItem,
  inventoryAddSocketToHero,
  inventoryTransferAffixToHero,
  inventorySocketGemToHero,
  inventoryUnsocketGemFromHero,
  inventorySmeltGems,
  inventoryReforgeWeirdGems,
  inventoryUseExploreItem,
  inventorySpendFocusForAp,
  inventoryUsePotion,
} from "./inventory.js";
import {
  townBuyConsumable,
  townBuyEquip,
  townBuySupportGem,
  townRerollShop,
  townRest,
  townHealerRevive,
  townHealerMend,
  townHireRecruit,
  townAcceptContract,
  townAbandonContract,
  townClaimContract,
  townLeave,
} from "./town.js";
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
            rollLootItem(s.rng, tier, zShop.baseRarity, z, s.party, false),
            rollLootItem(s.rng, tier, zShop.topRarity, z, s.party, false),
            rollLootItem(s.rng, tier, zShop.baseRarity, z, s.party, false),
            rollLootItem(s.rng, tier + 1, zShop.baseRarity, z, s.party, false),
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
            traits: rollHeroTraits(`${s.seed}:recruit:${key}`, classId),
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
      case "boss": {
        addLog(
          s,
          "👑 Врата Цитадели распахиваются. Лич-Король поднимается на защиту своих чертогов…",
          "epic",
        );
        createBossRun(s);
        const setup = getBossCombatSetup(s);
        this.beginCombat(setup.enemyIds, setup.opts);
        return;
      }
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
      ambushed: !!ambushed,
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
      const isClassSkill = (CLASSES[hero.classId]?.skills || []).includes(
        skillId,
      );
      const isWeaponSkill =
        sk.owner === "weapon" && getHeroWeaponSkill(hero) === skillId;
      if (!isClassSkill && !isWeaponSkill) return;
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
        } else if (res.riposte) {
          this.fx({ type: "defend", t: hero.id, label: "⚔️ Рипост" });
        } else if (res.runePlaced) {
          this.fx({
            type: res.focusGained ? "focus" : "defend",
            t: hero.id,
            amount: res.focusGained || 0,
            label: res.focusGained ? "✨ +1 ⚡" : "✨ Руна",
          });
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
      const baseHeal = CONSUMABLES[itemId].heal;
      const healMult =
        1 +
        (hero.traits?.includes("herbalist") ? 0.35 : 0) +
        (hero.traits?.includes("bloodthirsty") ? -0.25 : 0);
      const heal = Math.max(1, Math.round(baseHeal * healMult));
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
      const crystals = c.enemies.filter(
        (e) => e.id === "ice_crystal" && e.hp > 0,
      ).length;
      const lichShield = Math.min(0.9, crystals * 0.3);
      for (const e of c.enemies) {
        if (e.hp <= 0) continue;
        let dmg = s.rng.int(minD, maxD);
        if (e.id === "lich" && lichShield > 0) {
          dmg = Math.max(1, Math.round(dmg * (1 - lichShield)));
        }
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
    } else if (action === "combat_buff") {
      const itemId = payload;
      const item = CONSUMABLES[itemId];
      if (!item || item.kind !== "combat_buff" || !(s.bag[itemId] > 0)) return;
      const living = s.party.filter((h) => h.hp > 0);
      if (!living.length) return;

      let floatLabel = "";
      let logText = "";
      if (itemId === "warm_brew") {
        const affected = living.filter((h) => (h.chilled || 0) > 0 || h.frozen);
        if (!affected.length) {
          this.toast("Никто из героев не охвачен холодом.");
          return;
        }
        for (const h of living) {
          h.chilled = 0;
          h.frozen = false;
        }
        floatLabel = "🫖 Согрет!";
        logText = `🫖 ${hero.name} разливает согревающий отвар: холод снят со всего отряда!`;
      } else if (itemId === "salamander_salve") {
        if (living.every((h) => h._salveBuff)) {
          this.toast("Мазь саламандры уже действует на весь отряд.");
          return;
        }
        for (const h of living) {
          extinguishTileAt(s, "hero", h, "Мазь саламандры");
          h._salveBuff = true;
        }
        floatLabel = "🧴 Иммунитет 🔥/🪨";
        logText = `🧴 ${hero.name} применяет мазь саламандры: огонь погашен, отряд защищён от 🔥/🪨 и получает +1 защиты!`;
      } else if (itemId === "clarity_tea") {
        const affected = living.filter((h) => h.weakened || h.stunned);
        if (!affected.length) {
          this.toast("В отряде нет ослабленных или оглушённых героев.");
          return;
        }
        for (const h of living) {
          h.weakened = false;
          h.stunned = false;
        }
        floatLabel = "🍵 Ясность!";
        logText = `🍵 ${hero.name} подаёт настой ясной воли: ослабление и оглушение сняты!`;
      } else if (itemId === "holy_oil") {
        if (living.every((h) => h._oilBuff)) {
          this.toast("Освящённое масло уже нанесено на оружие отряда.");
          return;
        }
        for (const h of living) h._oilBuff = true;
        floatLabel = "🕯️ +2⚔️ +2🗡️";
        logText = `🕯️ ${hero.name} освящает оружие отряда: +2 урона, +2 пробития (+10% крита по нежити)!`;
      } else {
        return;
      }

      s.bag[itemId]--;
      c.log.push({ text: logText, cls: "cl-heal" });
      c.busy = true;
      this.refresh();
      this.fx({
        type: "buff",
        targets: living.map((h) => h.id),
        label: floatLabel,
      });
      this.bDelay(() => {
        c.busy = false;
        this.postAction();
      }, 450);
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
      const repHit = (res.hits || []).find((h) => h.riposte);
      if (repHit?.riposte) {
        this.bDelay(
          () =>
            this.fx({
              type: "attack",
              a: repHit.riposte.a,
              t: repHit.riposte.t,
              side: "hero",
              ...repHit.riposte.res,
            }),
          260,
        );
      }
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
      if (res.riposte) {
        this.bDelay(
          () =>
            this.fx({
              type: "attack",
              a: res.riposte.a,
              t: res.riposte.t,
              side: "hero",
              ...res.riposte.res,
            }),
          260,
        );
      }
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
      if (c.boss && s.bossRun && s.bossRun.phaseIdx < s.bossRun.total - 1) {
        const breather = applyBossPhaseBreather(s);
        addLog(
          s,
          `👑 Фаза ${s.bossRun.phaseIdx + 1}/${s.bossRun.total} пройдена! Короткая передышка (+${breather.healPct}% макс. ОЗ, +${breather.focusGain} ⚡, травмы сняты).`,
          "epic",
        );
        s.bossRun.phaseIdx++;
        s.pendingEvent = {
          kind: "boss_between",
          clearedPhase: s.bossRun.phaseIdx,
          breather,
        };
        s.phase = "event";
        s.combat = null;
        sfx.gold();
        this.refresh();
        return;
      }
      if (c.boss) {
        s.bossRun = null;
        s.phase = "won";
        sfx.win();
        addLog(
          s,
          "👑 Ледяная корона расколота, Лич-Король рассыпается прахом. Королевство спасено!",
          "epic",
        );
      } else {
        s.phase = "explore";
        loot = { rewards, chest, dungeonBonus, boss: false };
      }
    } else if (result === "defeat") {
      s.dungeonRun = null;
      s.bossRun = null;
      s.phase = "over";
      sfx.lose();
      addLog(s, "💀 Отряд пал. Тьма накрывает королевство…", "bad");
    } else {
      if (c.dungeonKey) s.dungeonRun = null;
      if (c.boss) s.bossRun = null;
      if (c.patrolId) onPatrolFled(s, c.patrolId);
      for (const h of s.party) {
        h.defending = false;
        h.riposte = false;
        h.weakened = false;
        h.stunned = false;
        h.chilled = 0;
        h.frozen = false;
        h._oathCharge = 0;
        h.bulwarkAll = false;
        h._bulwarkFocusReady = false;
        h._salveBuff = false;
        h._oilBuff = false;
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
    const diceCount = eventDiceForHero(hero, ch.stat, ch.dice);
    const spent = Math.min(
      hero.focus || 0,
      Math.max(0, focusSpent | 0),
      Math.max(0, ch.need - 1),
      2,
      diceCount,
    );
    hero.focus -= spent;
    pe.heroId = heroId;
    pe.diceCount = diceCount;
    pe.result = rollSkillCheck(s.rng, hero.stats[ch.stat], diceCount, spent);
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
    return gameEnterDungeon(this, mode);
  }

  continueDungeonRoom() {
    return gameContinueDungeonRoom(this);
  }

  continueBossPhase() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "boss_between" ||
      !s.bossRun
    ) {
      return;
    }
    s.pendingEvent = null;
    const setup = getBossCombatSetup(s);
    this.beginCombat(setup.enemyIds, setup.opts);
  }

  retreatDungeon() {
    return gameRetreatDungeon(this);
  }

  useDungeonSupply(heroId, itemId) {
    return gameUseDungeonSupply(this, heroId, itemId);
  }

  // ---------- город ----------
  // Вынесено в отдельный модуль
  buyConsumable(itemId) {
    return townBuyConsumable(this, itemId);
  }

  buyEquip(shopIdx, heroId) {
    return townBuyEquip(this, shopIdx, heroId);
  }

  buySupportGem(shopIdx) {
    return townBuySupportGem(this, shopIdx);
  }

  rerollShop() {
    return townRerollShop(this);
  }

  canManageSupports() {
    return canManageSupports(this.state);
  }

  canLevelUp() {
    return canManageSupports(this.state);
  }

  pickLevelStat(heroId, stat) {
    if (!this.canLevelUp()) return null;
    const res = applyLevelStatPick(this.state, heroId, stat);
    if (!res) return null;
    sfx.lvlup();
    this.refresh();
    return res;
  }

  pickLevelPerk(heroId, perkId) {
    if (!this.canLevelUp()) return null;
    const res = applyLevelPerkPick(this.state, heroId, perkId);
    if (!res) return null;
    sfx.lvlup();
    this.refresh();
    return res;
  }

  rollTraitsReveal() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (
      s.phase !== "event" ||
      !pe ||
      pe.kind !== "traits_reveal" ||
      pe.rolled
    ) {
      return;
    }
    const trng = makeRng(`${s.seed}:traits:dice`);
    pe.dice = s.party.map(() => trng.int(1, 6));
    pe.rolled = true;
    pe._rollState = null;
    this.refresh();
  }

  finishTraitsReveal() {
    const s = this.state;
    const pe = s.pendingEvent;
    if (s.phase !== "event" || !pe || pe.kind !== "traits_reveal") return;
    const startTownKey = pe.startTownKey;
    for (const h of s.party) {
      const names = (h.traits || [])
        .map((id) => TRAITS[id])
        .filter(Boolean)
        .map((t) => `${t.emoji} ${t.name}`)
        .join(", ");
      if (names) {
        addLog(s, `🎭 Черты ${h.name}: ${names}.`, "epic");
      }
    }
    s.pendingEvent = null;
    s.phase = "explore";
    if (startTownKey) {
      const cell = s.map.cells.get(startTownKey);
      if (cell) this.handleArrival(cell);
    }
    this.refresh();
  }

  socketSupport(heroId, skillId, supportIdx) {
    return inventorySocketSupport(this, heroId, skillId, supportIdx);
  }

  unsocketSupport(heroId, skillId, slotIdx) {
    return inventoryUnsocketSupport(this, heroId, skillId, slotIdx);
  }

  equipFromStash(stashIdx, heroId) {
    return inventoryEquipFromStash(this, stashIdx, heroId);
  }

  toggleStashLock(stashIdx) {
    return inventoryToggleStashLock(this, stashIdx);
  }

  sellStashItem(stashIdx) {
    return inventorySellStashItem(this, stashIdx);
  }

  dropStashItem(stashIdx) {
    return inventoryDropStashItem(this, stashIdx);
  }

  hasForge() {
    return inventoryHasForge(this);
  }

  salvageStashItem(stashIdx) {
    return inventorySalvageStashItem(this, stashIdx);
  }

  upgradeHeroItem(heroId, slot) {
    return inventoryUpgradeHeroItem(this, heroId, slot);
  }

  addSocketToHero(heroId, slot) {
    return inventoryAddSocketToHero(this, heroId, slot);
  }

  transferAffixToHero(heroId, slot, stashIdx, affixIdx) {
    return inventoryTransferAffixToHero(this, heroId, slot, stashIdx, affixIdx);
  }

  socketGemToHero(heroId, slot, gemIdx) {
    return inventorySocketGemToHero(this, heroId, slot, gemIdx);
  }

  unsocketGemFromHero(heroId, slot, gemSlotIdx, keep = false) {
    return inventoryUnsocketGemFromHero(this, heroId, slot, gemSlotIdx, keep);
  }

  smeltGems(indices) {
    return inventorySmeltGems(this, indices);
  }

  reforgeWeirdGems(indices) {
    return inventoryReforgeWeirdGems(this, indices);
  }

  useExploreItem(itemId) {
    return inventoryUseExploreItem(this, itemId);
  }

  rest() {
    return townRest(this);
  }

  healerRevive(heroId) {
    return townHealerRevive(this, heroId);
  }

  healerMend(heroId) {
    return townHealerMend(this, heroId);
  }

  hireRecruit(recruitIdx) {
    return townHireRecruit(this, recruitIdx);
  }

  acceptTownContract() {
    return townAcceptContract(this);
  }

  abandonActiveContract(contractId) {
    return townAbandonContract(this, contractId);
  }

  claimTownContract(contractId, pickIdx) {
    return townClaimContract(this, contractId, pickIdx);
  }

  leaveTown() {
    return townLeave(this);
  }

  // ---------- сумка вне боя ----------

  spendFocusForAp(heroId) {
    return inventorySpendFocusForAp(this, heroId);
  }

  usePotion(heroId, itemId) {
    return inventoryUsePotion(this, heroId, itemId);
  }

  // ---------- сохранение / новая игра ----------
  // Вынесено в отдельный модуль
  save() {
    return persistSave(this);
  }

  load() {
    return persistLoad(this);
  }

  restart(seed, partyClasses) {
    return persistRestart(this, seed, partyClasses);
  }
}
