// ============================================================
// ui.js — весь DOM: панели, модалки (бой/события/город/финал),
// хроника, тосты, подсказки. Общение с игрой — через game.*,
// делегирование кликов по data-action.
// ============================================================

import { makeRng } from "./rng.js";
import { statThreshold, DICE_FACES } from "./dice.js";
import { checkEventChoice } from "./events.js";
import { MAX_ACTIVE_CONTRACTS } from "./data.js";
import {
  townQuestGiver,
  canTurnInContract,
  getContractRewardChoices,
  contractZoneLabel,
} from "./contracts.js";
import {
  activeUnit,
  heroCombatStats,
  previewHeroAction,
  getCoverInfo,
  getIntentPreview,
  currentZone,
  enemyTier,
  supportSlotsForHero,
  canSocketSupport,
  getSkillSupports,
} from "./combat.js";
import {
  TERRAINS,
  POI_META,
  STAT_META,
  CLASSES,
  CONSUMABLES,
  BOSS_WARN_TURN,
  TIME_META,
  RARITIES,
  SKILLS,
  SUPPORT_GEMS,
  ZONES,
  BATTLE_PALETTES,
  ENEMIES,
  WEAPON_FAMILIES,
} from "./data.js";
import { isSupportCompatible } from "./sockets.js";
import {
  getItem,
  effectiveItem,
  itemDesc,
  itemValue,
  slotLabel,
  compareItems,
  canHeroEquip,
  allowedWeaponClasses,
} from "./loot.js";
import {
  AP_PER_TURN,
  xpNext,
  dayPhase,
  currentHour,
  visionRadius,
  bossWakeTurn,
  SAVE_KEY,
} from "./state.js";
import { summarizeEnemies } from "./dungeon.js";
import { sfx } from "./sfx.js";
import { mountFogShader } from "./shaderOverlay.js";
import { setParticleMode } from "./particles.js";
import { music } from "./music.js";
import {
  tweenNumber,
  animateStagger,
  animateSlots,
  shakeBattleStage,
} from "./anim.js";
import { roll3dDice, hide3dDice, skip3dDice } from "./dice3d.js";
import { getTileAt, getTileMods, battlefieldSig } from "./battlefield.js";
import { hexNeighbors, hexKey, hexDist } from "./hex.js";
import { patrolAt, patrolMood, rewardTierForMood } from "./patrols.js";
import { getWeatherDescription, getMovementCost } from "./weather.js";
import { setWeatherFxMode } from "./weatherFx.js";
import {
  salvageValue,
  upgradeCost,
  transferCost,
  canTransferAffix,
  MAX_AFFIXES,
  SMELT_COST,
} from "./forge.js";
import { GEMS, socketsForItem, gemBonusForSlot } from "./sockets.js";

export function randomSeed() {
  const a = [
    "багровый",
    "туманный",
    "древний",
    "ледяной",
    "громовой",
    "сумрачный",
    "золотой",
  ];
  const b = ["ворон", "дуб", "клинок", "прилив", "сокол", "терн", "молот"];
  return `${a[Math.floor(Math.random() * a.length)]}-${b[Math.floor(Math.random() * b.length)]}-${Math.floor(Math.random() * 900 + 100)}`;
}

function esc(str) {
  return String(str).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

export function createView(game) {
  const $ = (id) => document.getElementById(id);
  const els = {
    turn: $("turn-num"),
    boss: $("boss-stat"),
    ap: $("ap-pips"),
    gold: $("gold-num"),
    threat: $("threat-num"),
    seed: $("seed-label"),
    zone: $("zone-stat"),
    party: $("party-cards"),
    bag: $("bag-row"),
    contracts: $("contracts-panel"),
    log: $("log-list"),
    modalRoot: $("modal-root"),
    modalBox: $("modal-box"),
    shopTip: $("shop-tip"),
    toast: $("toast"),
    tip: $("tile-tip"),
    poiBtn: $("poi-enter-btn"),
    mapWrap: $("map-wrap"),
    legend: $("map-legend"),
    endTurn: $("btn-end-turn"),
    time: $("time-stat"),
    weather: $("weather-stat"),
    battleRoot: $("battle-root"),
    musicBtn: $("btn-music"),
    bagPanel: $("bag-panel"),
    bagToggle: $("btn-bag-toggle"),
  };

  // локальное состояние интерфейса
  let selectedTarget = null;
  let moveMode = false;
  let focusMode = false;
  let battleDefaultStatus = "";
  let eventHeroId = null;
  let eventFocus = 0;
  let shrineHeroId = null;
  let equipFor = null;
  let townEquipIdx = null;
  let claimContractId = null;
  let townTab = "shop";
  let forgeTab = "upgrade";
  let forgeHelpOpen = false;
  let bagTab = "cons";
  let forgeDonorIdx = null;
  let forgeAffixIdx = null;
  let forgeGemIdx = null;
  let forgeSmeltPicks = [];
  let localModal = null; // 'help' | 'loot' | 'newgame' | 'potion' | 'supports'
  let helpTab = "explore";
  let potionItem = null;
  let supHeroId = null;
  let supGemIdx = null;
  let pickedClasses = ["warrior", "ranger", "mage"];
  let newGameSeed = randomSeed();
  let newGameInitial = false;
  let returnToNewGame = false;
  let partyRollSeq = 0;
  let diceAnimating = false;
  let toastTimer = null;
  let lastEventRef = null;
  let lastCombatRef = null;
  let lastGridSig = "";
  let stopBattleShader = null;
  let lastTipKey = null;
  let lootState = null;
  let shownGold = null;
  let exploreTrack = "explore";

  const view = {
    renderer: null,
    refresh,
    afterStateSwap,
    tileTip,
    toast,
    battleFx,
    openLoot,
    openHelp: () => {
      returnToNewGame = localModal === "newgame";
      helpTab = "explore";
      openLocal("help", helpHtml());
    },
    openNewGame: (initial = false) => {
      newGameInitial = initial;
      newGameSeed = randomSeed();
      partyRollSeq = 0;
      pickedClasses = pickedClasses.filter((id) => CLASSES[id]);
      if (pickedClasses.length < 1 || pickedClasses.length > 3)
        pickedClasses = ["warrior", "ranger", "mage"];
      openLocal("newgame", newGameHtml());
    },
  };
  const touchesOtherZone = (s, q, r, myZone) =>
    hexNeighbors(q, r).some(([nq, nr]) => {
      const n = s.map.cells.get(hexKey(nq, nr));
      return n && n.terrain !== "water" && n.zone !== myZone;
    });

  const zoneExploreTrack = (zone) => ZONES[zone]?.music.explore || "explore";

  const desiredTrack = () => {
    const s = game.state;
    if (s.phase === "combat") {
      if (s.combat?.boss) return "boss";
      return ZONES[currentZone(s)]?.music.combat || "combat";
    }
    const cell = s.map.cells.get(hexKey(s.pos.q, s.pos.r));
    if (s.phase === "town") {
      if (cell) exploreTrack = zoneExploreTrack(cell.zone || 1);
      return "town";
    }
    if (!game.moving && cell) {
      const z = cell.zone || 1;
      if (!touchesOtherZone(s, s.pos.q, s.pos.r, z)) {
        exploreTrack = zoneExploreTrack(z);
      }
    }
    return exploreTrack;
  };
  music.unlock(desiredTrack);

  // ---------- легенда карты ----------
  els.legend.innerHTML =
    `<span>🏰 город</span><span>💀 подземелье</span><span>👑 босс</span>` +
    `<span>🗿 святилище</span><span>📜 знания</span><span>⛰️🍄 = 2 ОД</span>`;

  // ---------- обновление ----------
  function refresh() {
    const s = game.state;
    els.turn.textContent = s.turn;
    if (shownGold === null) {
      els.gold.textContent = s.gold;
      shownGold = s.gold;
    } else if (shownGold !== s.gold) {
      tweenNumber(els.gold, shownGold, s.gold);
      shownGold = s.gold;
    }
    els.threat.textContent = s.threat;
    els.seed.textContent = s.seed;
    els.ap.innerHTML =
      "◆".repeat(Math.max(0, s.ap)) +
      `<span class="spent">${"◇".repeat(Math.max(0, AP_PER_TURN - s.ap))}</span>`;
    els.endTurn.disabled = s.phase !== "explore" || game.moving;

    document.body.classList.toggle("in-battle", s.phase === "combat");
    renderParty(s);
    renderBag(s);
    renderContracts(s);
    renderLog(s);
    music.play(desiredTrack());
    if (s.phase === "combat") {
      const b = s.combat?.biome;
      if (b === "boss" || b === "dungeon") setParticleMode("sparks");
      else if (b === "mountain") setParticleMode("snow");
      else if (b === "forest" || b === "swamp") setParticleMode("spores");
      else if (b && b.startsWith("autumn_")) setParticleMode("leaves");
      else setParticleMode("ash");
    } else {
      const cell = s.map.cells.get(`${s.pos.q},${s.pos.r}`);
      // Частицы на карте: приоритет — конфиг зоны, дальше — ландшафт/угроза.
      const zoneParticles = ZONES[cell?.zone || 1]?.mapParticles;
      if (zoneParticles) setParticleMode(zoneParticles);
      else if (cell?.terrain === "mountain") setParticleMode("snow");
      else if (s.turn >= 28 || s.bossEmpowered) setParticleMode("ash");
      else if (cell?.terrain === "forest" || cell?.terrain === "swamp")
        setParticleMode("spores");
      else setParticleMode(null);
    }

    if (els.boss) {
      const left = Math.max(0, bossWakeTurn(s) - s.turn);
      const weakPct = Math.min(45, (s.lichWeakened || 0) * 15);
      els.boss.className =
        "stat" +
        (s.bossEmpowered ? " boss-awake" : left <= 8 ? " boss-warn" : "");
      els.boss.innerHTML = s.bossEmpowered
        ? `<span class="stat-label">Лич</span> <b>👑 Пробудился!${weakPct ? ` (−${weakPct}%)` : ""}</b>`
        : `<span class="stat-label">Лич</span> <b>👑 ${left} х.</b>`;
    }

    const here = s.map.cells.get(hexKey(s.pos.q, s.pos.r));
    if (els.zone && here) {
      const z = here.zone || 1;
      const zc = ZONES[z] || ZONES[1];
      els.zone.className = "stat zone";
      els.zone.style.setProperty("--zone-color", zc.tip?.color || "#9ad182");
      els.zone.innerHTML = `<span class="stat-label">Зона ${z}</span> <b>${esc(zc.name)}</b>`;
    }

    if (els.time) {
      const phase = dayPhase(s);
      const tm = TIME_META[phase];
      const hh = String(currentHour(s)).padStart(2, "0");
      const nightTag =
        phase === "night"
          ? `<span class="night-badge" title="Ночь: обзор 1 гекс, нежить +2 к урону и +1 к скорости">👁️1 · 💀+</span>`
          : "";
      els.time.innerHTML = `${tm.icon} <span class="stat-label">${tm.name}</span> <b>${hh}:00</b>${nightTag}`;
    }

    if (els.weather) {
      const wd = getWeatherDescription(s.weather);
      const clsHeavy = wd.intensity === "heavy" ? " heavy" : "";
      els.weather.className = `stat weather-${wd.type}${clsHeavy}`;
      els.weather.innerHTML = `${wd.icon} <b>${esc(wd.label)}</b> <span class="weather-left">${wd.turnsLeft} х.</span>`;
      els.weather.title = wd.effects.length
        ? `${wd.label} (ещё ${wd.turnsLeft} х.)\n• ${wd.effects.join("\n• ")}`
        : `${wd.label} (ещё ${wd.turnsLeft} х.) — без игровых штрафов`;
    }

    if (s.phase === "combat") {
      setWeatherFxMode(s.combat?.weather || null);
    } else if (s.phase === "town") {
      setWeatherFxMode(null);
    } else {
      setWeatherFxMode(s.weather);
    }

    if (els.poiBtn) {
      let poiLabel = "";
      if (s.phase === "explore" && !game.moving && here) {
        if (here.poi === "town")
          poiLabel = `🏰 Войти в ${here.name || "город"}`;
        else if (here.poi === "shrine" && !here.used)
          poiLabel = "🗿 Коснуться святилища";
        else if (here.poi === "lore" && !here.used)
          poiLabel = "📜 Прочесть камень";
        else if (here.poi === "dungeon" && !here.used)
          poiLabel = "💀 Войти в подземелье";
      }
      els.poiBtn.textContent = poiLabel;
      els.poiBtn.classList.toggle("hidden", !poiLabel);
    }

    if (localModal) return; // локальные модалки не перестраиваем
    renderPhaseModal(s);
  }

  function renderParty(s) {
    const act = s.combat ? activeUnit(s) : null;
    els.party.innerHTML = s.party
      .map((h) => {
        const cls = CLASSES[h.classId];
        const down = h.hp <= 0;
        const active = act && act.kind === "hero" && act.ref.id === h.id;
        const hpPct = Math.round((h.hp / h.maxHp) * 100);
        const xpPct = Math.round((h.xp / xpNext(h.level)) * 100);
        const curFocus = h.focus ?? 0;
        const maxFocus = h.maxFocus ?? 3;
        const focusPips =
          "⚡".repeat(curFocus) +
          `<span class="spent">${"·".repeat(Math.max(0, maxFocus - curFocus))}</span>`;
        const canDashAp =
          s.phase === "explore" && !game.moving && !down && curFocus > 0;
        const stats = Object.entries(h.stats)
          .map(
            ([k, v]) =>
              `<span class="chip" title="${STAT_META[k].name}">${STAT_META[k].icon}${v}</span>`,
          )
          .join("");
        const cs = heroCombatStats(h);
        const minD = Math.max(1, cs.dmg[0] + cs.bonus);
        const maxD = Math.max(1, cs.dmg[1] + cs.bonus);
        const injBadge = h.injured
          ? `<span class="injury-tag" data-party-tip="injury:${h.id}">🩹</span>`
          : "";
        const combatMini = `<div class="hero-combat-mini">
          <span title="Базовый урон оружием">⚔️ ${minD}–${maxD}</span>
          <span title="Защита">🛡️ ${cs.def}</span>
          <span title="Точность">🎯 ${Math.round(cs.acc * 100)}%</span>
          <span title="Уклонение">💨 ${Math.round(cs.eva * 100)}%</span>
          <span title="Шанс крита">💥 ${Math.round(cs.crit * 100)}%</span>
        </div>`;
        const equipSlot = (slot, emptyIco, emptyLabel) => {
          const it = getItem(h[slot]);
          if (!it) {
            return `<div class="equip-slot empty" data-party-tip="equip:${h.id}:${slot}">
              <div class="es-top"><span class="es-left"><span class="es-ico">${emptyIco}</span></span></div>
              <span class="es-name">${emptyLabel}</span>
            </div>`;
          }
          const rm = RARITIES[it.rarity || "common"];
          const sc = socketsForItem(it);
          const gems = it.gems || [];
          const dots =
            sc > 0
              ? `<span class="es-dots">${Array.from({ length: sc }, (_, i) => {
                  const g = gems[i] ? GEMS[gems[i]] : null;
                  return `<i class="es-dot${g ? ` filled${g.kind === "weird" ? " weird" : ""}` : ""}"></i>`;
                }).join("")}</span>`
              : "";
          const star =
            it.rarity === "legendary" ? `<span class="es-star">★</span>` : "";
          const upg =
            it.upgrade > 0 ? `<span class="es-upg">+${it.upgrade}</span>` : "";
          const shortLabel =
            it.slot === "weapon" && it.family && WEAPON_FAMILIES[it.family]
              ? WEAPON_FAMILIES[it.family].label
              : slotLabel(slot);
          return `<div class="equip-slot rarity-${it.rarity || "common"}" data-party-tip="equip:${h.id}:${slot}">
            <div class="es-top">
              <span class="es-left"><span class="es-ico">${it.emoji}</span>${star}${upg}</span>
              ${dots}
            </div>
            <span class="es-name" style="color:${rm.color}">${esc(shortLabel)}</span>
          </div>`;
        };
        const maxSup = supportSlotsForHero(h);
        const canEditSup =
          s.phase === "explore" ||
          s.phase === "town" ||
          (s.phase === "event" && s.pendingEvent?.kind === "dungeon_between");
        const skillRow = (cls.skills || [])
          .map((sid) => {
            const sk = SKILLS[sid];
            const sups = getSkillSupports(h, sid);
            const pips = Array.from({ length: maxSup }, (_, i) => {
              const sg = sups[i] ? SUPPORT_GEMS[sups[i]] : null;
              return sg
                ? `<span class="sup-pip filled">${sg.emoji}</span>`
                : `<span class="sup-pip empty">◇</span>`;
            }).join("");
            return `<button class="skill-chip" data-action="open-supports" data-hero="${h.id}" data-skill="${sid}" data-party-tip="skill:${h.id}:${sid}" ${canEditSup ? "" : "disabled"}>
              <span class="sk-name">${sk.emoji} ${esc(sk.name)}</span>
              <span class="sup-pips">${pips}</span>
            </button>`;
          })
          .join("");
        return `<div class="hero-card${active ? " active-turn" : ""}${down ? " downed" : ""}">
        <div class="hero-head">
          <div class="hero-portrait">${h.emoji}</div>
          <div class="hero-head-info">
            <div class="hero-name">${esc(h.name)}</div>
            <div class="hero-class">${cls.name}</div>
          </div>
          <div class="hero-head-right">
            ${injBadge}
            <div class="hero-lvl">ур. ${h.level}</div>
          </div>
        </div>
        <div class="hero-bars">
          <div>
            <div class="bar-label"><span>ОЗ</span><span>${h.hp}/${h.maxHp}</span></div>
            <div class="bar hp"><i style="width:${hpPct}%"></i></div>
          </div>
          <div>
            <div class="bar-label"><span>Опыт</span><span>${h.xp}/${xpNext(h.level)}</span></div>
            <div class="bar xp"><i style="width:${xpPct}%"></i></div>
          </div>
        </div>
        <div class="focus-row">
          <span class="focus-lbl">Фокус</span>
          <span class="focus-pips" title="Фокус: тратится в бою, событиях и на +1 ОД">${focusPips}</span>
          ${canDashAp ? `<button class="btn small focus-dash" data-action="focus-ap" data-hero="${h.id}" title="Потратить 1 Фокус: +1 ОД на этот ход">+1 ОД</button>` : ""}
        </div>
        <div class="hero-stats">${stats}</div>
        ${combatMini}
        <div class="hero-equip">
          ${equipSlot("weapon", "✊", "Оружие")}
          ${equipSlot("armor", "👕", "Доспех")}
          ${equipSlot("trinket", "💍", "Реликвия")}
        </div>
        <div class="hero-skills">${skillRow}</div>
        ${down ? '<div class="downed-tag">без сознания</div>' : ""}
      </div>`;
      })
      .join("");
  }

  function socketPipsHtml(ref) {
    const item = getItem(ref);
    if (!item) return "";
    const total = socketsForItem(item);
    if (total <= 0) return "";
    const gems = item.gems || [];
    const pips = [];
    for (let i = 0; i < total; i++) {
      const gid = gems[i];
      const g = gid ? GEMS[gid] : null;
      if (g) {
        const gTip = g.all
          ? `${g.name}: ${itemDesc({ ...g.all }, false)}`
          : `${g.name}: ${itemDesc({ ...gemBonusForSlot(gid, item.slot) }, false)}`;
        pips.push(
          `<span class="sock-pip filled${g.kind === "weird" ? " weird" : ""}" title="${esc(gTip)}">${g.emoji}</span>`,
        );
      } else {
        pips.push(
          `<span class="sock-pip empty" title="Пустое гнездо (вставка камня — в Кузнице)">◇</span>`,
        );
      }
    }
    return `<div class="sock-pips">${pips.join("")}</div>`;
  }

  function renderBag(s) {
    const gems = s.gems || [];
    const sups = s.supportGems || [];
    const tabs = `<div class="bag-tabs">
      <button class="btn small${bagTab === "cons" ? " primary" : ""}" data-action="bag-tab" data-tab="cons" title="Расходники">🧪</button>
      <button class="btn small${bagTab === "stash" ? " primary" : ""}" data-action="bag-tab" data-tab="stash" title="Вещмешок с трофеями">🎒 ${s.stash.length}</button>
      <button class="btn small${bagTab === "gems" ? " primary" : ""}" data-action="bag-tab" data-tab="gems" title="Камни инкрустации">💎 ${gems.length}</button>
      <button class="btn small${bagTab === "supports" ? " primary" : ""}" data-action="bag-tab" data-tab="supports" title="Камни поддержки навыков">💠 ${sups.length}</button>
    </div>`;

    let body = "";
    if (bagTab === "cons") {
      const fieldIds = [
        "potion",
        "elixir",
        "focus_crystal",
        "tonic",
        "scroll_map",
        "tent",
      ];
      const btnFor = (id, tag = "") => {
        const item = CONSUMABLES[id];
        const n = s.bag[id] || 0;
        return `<button class="bag-item${n ? "" : " empty"}" data-action="bag-item" data-item="${id}" ${n ? "" : "disabled"}
          title="${item.name}: ${item.desc}">${item.emoji} ×${n}${tag ? ` <span class="bag-tag">${tag}</span>` : ""}</button>`;
      };
      body = `<div class="bag-section-lbl">В пути</div>
        ${fieldIds.map((id) => btnFor(id)).join("")}
        <div class="bag-section-lbl">Бой и Кузница</div>
        ${btnFor("bomb", "бой")}${btnFor("extractor", "кузница")}
        <div class="bag-hint">Кликните по припасу, чтобы применить его.</div>`;
    } else if (bagTab === "stash") {
      body = s.stash.length
        ? s.stash
            .map((ref, idx) => {
              const it = getItem(ref);
              const rm = RARITIES[it.rarity || "common"];
              return `<button class="bag-item bag-stash-card rarity-${it.rarity || "common"}${it.locked ? " is-locked" : ""}" data-action="stash-item" data-idx="${idx}"
                title="${esc(it.name)}: ${esc(itemDesc(it, false))}${it.locked ? " (🔒 заблокирован)" : ""}">
                <span style="color:${rm.color}">${it.locked ? "🔒 " : ""}${it.emoji} ${esc(it.name)}</span>
                ${socketPipsHtml(it)}
              </button>`;
            })
            .join("")
        : `<div class="bag-hint">Вещмешок пуст — ищите трофеи в боях и подземельях.</div>`;
    } else if (bagTab === "supports") {
      body = sups.length
        ? sups
            .map((sgId, idx) => {
              const sg = SUPPORT_GEMS[sgId];
              if (!sg) return "";
              return `<button class="bag-item bag-stash-card" data-action="bag-support" data-idx="${idx}" title="Открыть настройку навыков отряда">
                <div>${sg.emoji} <b>${esc(sg.name)}</b></div>
                <div class="bag-gem-sub">${esc(sg.desc)}</div>
              </button>`;
            })
            .join("") +
          `<div class="bag-hint">Нажмите на камень или на навык на карточке героя (2-й слот на 10-м уровне).</div>`
        : `<div class="bag-hint">Камней поддержки пока нет — ищите в подземельях, контрактах, опасных патрулях и лавке.</div>`;
    } else {
      body = gems.length
        ? gems
            .map((gid) => {
              const g = GEMS[gid];
              if (!g) return "";
              const sub = g.all
                ? itemDesc({ ...g.all }, false)
                : `⚔ ${itemDesc({ ...g.weapon }, false)} · 🛡 ${itemDesc({ ...g.other }, false)}`;
              return `<div class="bag-item gem-chip bag-stash-card${g.kind === "weird" ? " gem-weird" : ""}">
                <div>${g.emoji} <b>${esc(g.name)}</b>${g.kind === "weird" ? ` <span class="gem-tag">Странный</span>` : ""}</div>
                <div class="bag-gem-sub">${esc(sub)}</div>
              </div>`;
            })
            .join("") +
          `<div class="bag-hint">Камни вставляются в Кузнице городов Зоны 2–3.</div>`
        : `<div class="bag-hint">Камней пока нет.</div>`;
    }

    els.bag.innerHTML = tabs + body;
  }

  function renderContracts(s) {
    if (!els.contracts) return;
    const list = s.contracts || [];
    if (!list.length) {
      els.contracts.classList.add("hidden");
      els.contracts.innerHTML = "";
      return;
    }
    els.contracts.classList.remove("hidden");
    const cards = list
      .map((ct) => {
        let progText = "";
        if (ct.ready) {
          progText =
            ct.kind === "courier"
              ? `✅ Доставлено — заберите награду у 🌿 Лекаря в «${esc(ct.targetName)}»`
              : `✅ Выполнено — сдайте у 🌿 Лекаря в любом городе`;
        } else if (ct.kind === "hunt") {
          progText = `⚔️ Врагов в «${esc(contractZoneLabel(ct.zone))}»: ${ct.progress}/${ct.need}`;
        } else if (ct.kind === "dungeon") {
          progText = `💀 Зачистите отмеченное подземелье`;
        } else if (ct.kind === "explore_poi") {
          progText =
            ct.poiType === "shrine"
              ? `🗿 Коснитесь отмеченного святилища`
              : `📜 Прочтите отмеченный камень знаний`;
        } else {
          const left = Math.max(0, (ct.deadlineTurn || s.turn) - s.turn);
          progText = `📦 В город «${esc(ct.targetName)}» · осталось ${left} х.`;
        }
        const focusBtn = ct.targetKey
          ? `<button class="btn small" data-action="focus-contract" data-key="${esc(ct.targetKey)}" title="Показать цель на карте">⌖</button>`
          : "";
        return `<div class="contract-card${ct.ready ? " ready" : ""}">
          <div class="cc-head">
            <b>📜 ${esc(ct.title)}</b>
            <div class="cc-btns">
              ${focusBtn}
              <button class="btn small" data-action="abandon-contract" data-id="${esc(ct.id)}" title="Отказаться от поручения">✕</button>
            </div>
          </div>
          <div class="cc-sub">${progText}</div>
          <div class="cc-rew">Награда: ${ct.gold}🪙 · ${ct.xp} опыта · 🎁 1 из 3</div>
        </div>`;
      })
      .join("");
    els.contracts.innerHTML = `<h2 class="panel-title">Поручения (${list.length}/${MAX_ACTIVE_CONTRACTS})</h2>${cards}`;
  }

  function renderLog(s) {
    const entries = s.log.slice(-45);
    els.log.innerHTML = entries
      .map(
        (e) =>
          `<div class="log-entry ${e.type}"><span class="log-turn">х.${e.t}</span>${esc(e.text)}</div>`,
      )
      .join("");
    els.log.scrollTop = els.log.scrollHeight;
  }

  // ---------- модалки по фазе ----------
  function showModal(html, wide = false) {
    hideShopTip();
    els.modalBox.classList.toggle("town-modal", wide);
    els.modalRoot.classList.remove("hidden");
    els.modalBox.innerHTML = html;
    const cl = els.modalBox.querySelector(".combat-log");
    if (cl) cl.scrollTop = cl.scrollHeight;
  }
  function hideModal() {
    hideShopTip();
    els.modalBox.classList.remove("town-modal");
    els.modalRoot.classList.add("hidden");
  }

  function renderPhaseModal(s) {
    if (s.phase === "combat") {
      hideModal();
      renderBattle(s);
      return;
    }
    if (stopBattleShader) {
      stopBattleShader();
      stopBattleShader = null;
    }
    els.battleRoot.classList.add("hidden");
    els.battleRoot.innerHTML = "";
    lastCombatRef = null;
    lastGridSig = "";

    if (s.phase !== "town") {
      equipFor = null;
      townEquipIdx = null;
      claimContractId = null;
      townTab = "shop";
      forgeTab = "upgrade";
      forgeHelpOpen = false;
      forgeDonorIdx = null;
      forgeAffixIdx = null;
      forgeGemIdx = null;
      forgeSmeltPicks = [];
    }
    switch (s.phase) {
      case "event":
        if (!diceAnimating) showModal(eventHtml(s));
        break;
      case "town":
        showModal(townHtml(s), true);
        break;
      case "over":
        showModal(endHtml(s, false));
        break;
      case "won":
        showModal(endHtml(s, true));
        break;
      default:
        hideModal();
    }
  }

  // ---------- бой ----------
  function timelineHtml(s) {
    const c = s.combat;
    if (!c.order.some((u) => u.ref.hp > 0)) return "";
    const items = [];
    let pos = c.idx;
    let roundOffset = 0;
    let guard = 0;
    while (items.length < 8 && guard < 40) {
      guard++;
      if (pos >= c.order.length) {
        pos = 0;
        roundOffset++;
      }
      const u = c.order[pos++];
      if (!u || u.ref.hp <= 0) continue;
      items.push({ u, active: items.length === 0 && roundOffset === 0 });
    }
    return items
      .map(({ u, active }) => {
        const uid = u.ref.uid || u.ref.id;
        const role =
          u.kind === "hero"
            ? "союзник"
            : u.kind === "ally"
              ? "призванный слуга"
              : "враг";
        const numTag = u.ref.num
          ? `<span class="tl-num">${u.ref.num}</span>`
          : "";
        return `<div class="tl-slot ${u.kind}${active ? " active" : ""}" data-tl-uid="${uid}" data-hint="Очередь: ${esc(u.ref.name)} (${role})" title="${esc(u.ref.name)}">
        <span>${u.ref.emoji}</span>${numTag}
      </div>`;
      })
      .join("");
  }

  function unitCardHtml(
    u,
    kind,
    id,
    tile,
    col = 0,
    tier = 1,
    resist = 0,
    swapOpts = null,
  ) {
    const tileCls = tile ? ` ${tile.meta.cls}` : "";
    let tileExtra = "";
    let tileHintExtra = "";
    if (tile?.type === "fire") {
      const rawFire = 3 + tier;
      const r = Math.min(1, Math.max(0, resist));
      const fd =
        r >= 1
          ? 0
          : r > 0
            ? Math.max(1, Math.round(rawFire * (1 - r)))
            : rawFire;
      tileExtra = fd > 0 ? `−${fd}` : "🛡️0";
      tileHintExtra =
        fd > 0
          ? ` (нанесёт ${fd} ОЗ в начале хода)`
          : " (герой невосприимчив к огню)";
    } else if (tile?.ttl) {
      tileExtra = String(tile.ttl);
    }
    const tileHint = tile
      ? `${tile.meta.emoji} ${tile.meta.name}: ${tile.meta.desc}${tileHintExtra}`
      : "";
    const tileTag = tile
      ? `<span class="bu-tile" data-hint="${esc(tileHint)}" title="${esc(tileHint)}">${tile.meta.emoji}${tileExtra ? `<small>${tileExtra}</small>` : ""}</span>`
      : "";
    const allyCls = u.summon ? " ally" : "";
    const swapCls = swapOpts ? " swappable" : "";
    const actionAttrs =
      kind === "enemy"
        ? `data-action="combat-target"`
        : swapOpts
          ? `data-action="combat-move" data-row="${swapOpts.row}" data-col="${swapOpts.col}" data-hint="${esc(swapOpts.hint)}" title="${esc(swapOpts.hint)}"`
          : "";
    const cellCoord = u.grid ? `data-cell="${u.grid.row},${u.grid.col}"` : "";
    return `<div class="battle-unit ${kind}${allyCls}${tileCls}${swapCls}" data-uid="${id}" data-lane="${col}" ${cellCoord} ${actionAttrs}>
      ${kind === "enemy" ? '<div class="bu-chance hidden"></div><div class="bu-intent hidden"></div>' : ""}
      ${swapOpts ? `<div class="swap-tag">${swapOpts.label || "🔄 Обмен"}</div>` : u.summon ? '<div class="summon-tag">💀 Слуга</div>' : ""}
      ${tileTag}
      <div class="bu-badges"></div>
      <div class="bu-stage">
        <div class="bu-sprite">${u.emoji}</div>
        <div class="bu-pedestal"></div>
      </div>
      <div class="bu-info">
        <div class="bu-name">${esc(u.name)}</div>
        <div class="bar hp"><i style="width:100%"></i></div>
        <div class="bu-hp"></div>
      </div>
    </div>`;
  }

  function gridHtml(
    units,
    side,
    combat,
    canMove = false,
    activeRef = null,
    tier = 1,
  ) {
    // Для героев: слева Тыл (row=1), справа Авангард (row=0). Для врагов наоборот: слева Авангард (0), справа Тыл (1).
    const rowOrder = side === "hero" ? [1, 0] : [0, 1];
    const cells = [];
    for (let col = 0; col < 4; col++) {
      for (const row of rowOrder) {
        const u =
          units.find(
            (it) =>
              it.hp > 0 &&
              it.grid &&
              it.grid.row === row &&
              it.grid.col === col,
          ) ||
          units.find(
            (it) => it.grid && it.grid.row === row && it.grid.col === col,
          );
        const tile = getTileAt(combat, side, { grid: { row, col } });
        if (u) {
          const resist =
            side === "hero" && !u.summon
              ? heroCombatStats(u).hazardResist || 0
              : 0;
          let swapOpts = null;
          if (side === "hero" && canMove && u !== activeRef) {
            const posLabel = row === 0 ? "Авангард" : "Тыл";
            const tileNote = tile
              ? ` (${tile.meta.emoji} ${tile.meta.name})`
              : "";
            swapOpts = {
              row,
              col,
              label: u.hp > 0 ? "🔄 Обмен" : "👣 Занять",
              hint:
                u.hp > 0
                  ? `🔄 Поменяться местами с ${u.name} → ${posLabel}${tileNote}`
                  : `👣 Встать на клетку павшего (${u.name}) → ${posLabel}${tileNote}`,
            };
          }
          cells.push(
            unitCardHtml(
              u,
              side,
              u.uid || u.id,
              tile,
              col,
              tier,
              resist,
              swapOpts,
            ),
          );
        } else {
          const moveCls = canMove ? " movable" : "";
          const moveAttrs = canMove
            ? ` data-action="combat-move" data-row="${row}" data-col="${col}"`
            : "";
          let coverShort = "";
          let coverHint = "";
          if (side === "hero" && canMove) {
            const partner = units.find(
              (it) =>
                it !== activeRef &&
                it.hp > 0 &&
                it.grid &&
                it.grid.row === (row === 0 ? 1 : 0) &&
                it.grid.col === col,
            );
            if (partner) {
              coverShort =
                row === 0
                  ? `🧱 Прикроет ${partner.name}`
                  : `🧱 За ${partner.name}`;
              coverHint =
                row === 0
                  ? `🧱 Встать в авангард и прикрыть союзника ${partner.name}`
                  : `🧱 Встать в тыл под прикрытие союзника ${partner.name}`;
            }
          }
          if (tile) {
            const tip = `${tile.meta.emoji} ${tile.meta.name}: ${tile.meta.desc}${coverHint ? ` · ${coverHint}` : canMove ? " (Нажмите, чтобы перейти сюда)" : ""}`;
            cells.push(
              `<div class="grid-empty has-tile ${tile.meta.cls}${moveCls}" data-lane="${col}" data-cell="${row},${col}"${moveAttrs} data-hint="${esc(tip)}" title="${esc(tip)}">
                <span class="tile-ico">${tile.meta.emoji}</span>
                <span class="tile-lbl">${esc(tile.meta.name)}${tile.ttl ? ` (${tile.ttl})` : ""}</span>
                ${coverShort ? `<span class="tile-cover">${esc(coverShort)}</span>` : ""}
              </div>`,
            );
          } else {
            const emptyHint =
              coverHint ||
              (canMove ? "👣 Переместиться на эту свободную клетку" : "");
            cells.push(
              `<div class="grid-empty${moveCls}" data-lane="${col}" data-cell="${row},${col}"${moveAttrs}${emptyHint ? ` data-hint="${esc(emptyHint)}" title="${esc(emptyHint)}"` : ""}>
                ${canMove ? (coverShort ? `<span class="tile-cover">${esc(coverShort)}</span>` : `<span class="tile-move-lbl">👣 Сюда</span>`) : ""}
              </div>`,
            );
          }
        }
      }
    }
    return cells.join("");
  }

  function renderBattle(s) {
    const c = s.combat;
    const tier = enemyTier(s);
    els.battleRoot.classList.remove("hidden");

    if (lastCombatRef !== c) {
      lastCombatRef = c;
      moveMode = false;
      lastGridSig = "";
      const biome = c.biome || "plains";
      const title = c.boss
        ? "👑 Финальная битва — Цитадель Лича"
        : c.dungeonKey && c.dungeonRoom !== null
          ? c.dungeonGuardian
            ? `💀 Подземелье — Чертог Хранителя (Зал ${c.dungeonRoom + 1}/${c.dungeonTotal || 3})`
            : `💀 Подземелье — Зал ${c.dungeonRoom + 1}/${c.dungeonTotal || 3}`
          : "⚔️ Поле боя";
      if (stopBattleShader) {
        stopBattleShader();
        stopBattleShader = null;
      }
      els.battleRoot.innerHTML = `<div class="battle-stage biome-${biome}">
        <canvas class="battle-shader"></canvas>
        <div class="battle-header">
          <div class="battle-title">${title}</div>
          <div class="battle-round-row">
            <div class="battle-round"></div>
            <span class="battle-weather hidden"></span>
            <button class="btn small" data-action="combat-speed" title="Переключить скорость анимаций боя (1× / 2×)"></button>
          </div>
          <div class="battle-timeline"></div>
        </div>
        <div class="battle-arena">
          <div class="battle-side-wrap">
            <div class="row-labels"><span>Тыл</span><span>Авангард</span></div>
            <div class="battle-grid heroes">${gridHtml(s.party, "hero", c, false, null, tier)}</div>
          </div>
          <div class="battle-vs">⚔</div>
          <div class="battle-side-wrap">
            <div class="row-labels"><span>Авангард</span><span>Тыл</span></div>
            <div class="battle-grid enemies">${gridHtml(c.enemies, "enemy", c, false, null, tier)}</div>
          </div>
        </div>
        <div class="battle-footer">
          <div class="battle-controls">
            <div class="battle-hero-bar"></div>
            <div class="battle-status"></div>
            <div class="battle-actions"></div>
          </div>
          <div class="combat-log"></div>
        </div>
      </div>`;

      stopBattleShader = mountFogShader(
        els.battleRoot.querySelector(".battle-shader"),
        () => BATTLE_PALETTES[biome] || BATTLE_PALETTES.plains,
      );
    }

    const speedBtn = els.battleRoot.querySelector(
      '[data-action="combat-speed"]',
    );
    if (speedBtn) {
      speedBtn.className = `btn small${game.fastBattle ? " primary" : ""}`;
      speedBtn.textContent = game.fastBattle ? "⏩ ×2" : "▶ ×1";
    }

    const act = activeUnit(s);
    const heroTurn =
      act &&
      act.kind === "hero" &&
      !act.ref.stunned &&
      !act.ref.frozen &&
      !c.over &&
      !c.busy;
    if (!heroTurn) {
      moveMode = false;
      focusMode = false;
    } else if ((act.ref.focus || 0) <= 0) {
      focusMode = false;
    }
    const canMoveHero = !!(heroTurn && moveMode);
    if (c.busy || c.over) {
      els.battleRoot
        .querySelectorAll(
          ".battle-grid.heroes .danger-lane, .battle-grid.heroes .danger-target",
        )
        .forEach((node) => {
          node.classList.remove("danger-lane", "danger-target");
        });
    }
    els.battleRoot
      .querySelectorAll(
        ".battle-grid.enemies .shift-dest, .battle-grid.enemies .shift-clash, .battle-grid.enemies .shift-swap, .battle-grid.enemies .shift-cleave",
      )
      .forEach((node) => {
        node.classList.remove(
          "shift-dest",
          "shift-clash",
          "shift-swap",
          "shift-cleave",
        );
      });

    const heroSideUnits = [...s.party, ...(c.allies || [])];
    const gridSig =
      heroSideUnits
        .map((h) => `${h.uid || h.id}:${h.grid?.row},${h.grid?.col}`)
        .join("|") +
      "::" +
      c.enemies.map((e) => `${e.uid}:${e.grid?.row},${e.grid?.col}`).join("|") +
      "::" +
      battlefieldSig(c) +
      "::" +
      (canMoveHero ? "move" : "");
    if (gridSig !== lastGridSig) {
      lastGridSig = gridSig;
      els.battleRoot.querySelector(".battle-grid.heroes").innerHTML = gridHtml(
        heroSideUnits,
        "hero",
        c,
        canMoveHero,
        act?.ref || null,
        tier,
      );
      els.battleRoot.querySelector(".battle-grid.enemies").innerHTML = gridHtml(
        c.enemies,
        "enemy",
        c,
        false,
        null,
        tier,
      );
    }
    const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
    if (
      !selectedTarget ||
      !aliveEnemies.some((e) => e.uid === selectedTarget)
    ) {
      selectedTarget = aliveEnemies[0] ? aliveEnemies[0].uid : null;
    }

    for (const h of heroSideUnits) {
      const uid = h.uid || h.id;
      const el = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
      if (!el) continue;
      const cover = getCoverInfo(s, "hero", h);
      el.classList.toggle("dead", h.hp <= 0);
      el.classList.toggle("is-covered", cover.covered);
      el.classList.toggle(
        "active-turn",
        !!(
          act &&
          (act.kind === "hero" || act.kind === "ally") &&
          (act.ref.uid || act.ref.id) === uid &&
          !c.over
        ),
      );
      const badges = [];
      if (h.defending)
        badges.push('<span class="bu-badge" title="Защита: урон ÷2">🛡️</span>');
      if (h.injured)
        badges.push(
          '<span class="bu-badge injury" title="Травма: −1 к урону и −10% точности">🩹</span>',
        );
      if (h.weakened)
        badges.push(
          '<span class="bu-badge weak" title="Порча: −40% урона следующей атаки">❄️−40%</span>',
        );
      if (h.frozen)
        badges.push(
          '<span class="bu-badge frozen" title="Заморожен: пропустит 1 ход и получает +30% урона">🧊</span>',
        );
      else if ((h.chilled || 0) > 0)
        badges.push(
          `<span class="bu-badge chilled" title="Озноб (${h.chilled} х.): −2 скорости, −15% уклонения. Повторный холод заморозит!">🥶${h.chilled}</span>`,
        );
      if (h.stunned)
        badges.push(
          '<span class="bu-badge stun" title="Оглушён: пропустит следующий ход">💫</span>',
        );
      if (cover.covered) {
        const pct = Math.round(cover.reduction * 100);
        badges.push(
          `<span class="bu-badge cover" title="Прикрытие от ${esc(cover.guardian.name)}: −${pct}% урона">🧱−${pct}%</span>`,
        );
      }
      el.querySelector(".bu-badges").innerHTML = badges.join("");
      el.querySelector(".bar.hp > i").style.width =
        Math.round((h.hp / h.maxHp) * 100) + "%";
      el.querySelector(".bu-hp").textContent = `${h.hp}/${h.maxHp} ОЗ`;
    }

    for (const e of c.enemies) {
      const el = els.battleRoot.querySelector(`[data-uid="${e.uid}"]`);
      if (!el) continue;
      const dead = e.hp <= 0;
      const cover = getCoverInfo(s, "enemy", e);
      el.classList.toggle("dead", dead);
      el.classList.toggle("is-covered", cover.covered);
      el.classList.toggle("selected", e.uid === selectedTarget && !dead);
      el.classList.toggle("targetable", !!(heroTurn && !dead));
      el.classList.toggle(
        "active-turn",
        !!(act && act.kind === "enemy" && act.ref.uid === e.uid && !c.over),
      );
      if (heroTurn && !dead) {
        el.dataset.hint =
          e.uid === selectedTarget
            ? `Цель выбрана: ${e.name} — кликните ещё раз для быстрой атаки (Tab — сменить цель)`
            : `Нажмите, чтобы выбрать целью: ${e.name}`;
      } else {
        delete el.dataset.hint;
      }

      const eMeta = ENEMIES[e.id];
      const badges = [];
      if (e.elite) {
        badges.push(
          '<span class="bu-badge stun" title="Хранитель подземелья: каждый раунд лечит стражей на +2 ОЗ, пока жив">👑 Страж</span>',
        );
      }
      if (e.defending) badges.push('<span class="bu-badge">🛡️</span>');
      if (eMeta?.thorns) {
        badges.push(
          `<span class="bu-badge passive" title="Шипы: возвращает ${eMeta.thorns} урона при попадании">🌵${eMeta.thorns}</span>`,
        );
      }
      if (eMeta?.lifesteal) {
        const pct = Math.round(eMeta.lifesteal * 100);
        badges.push(
          `<span class="bu-badge passive" title="Вампиризм: лечится на ${pct}% от урона">🩸</span>`,
        );
      }
      if (eMeta?.pierce) {
        badges.push(
          `<span class="bu-badge passive" title="Пробитие брони: ${eMeta.pierce}">🗡️${eMeta.pierce}</span>`,
        );
      }
      if (eMeta?.regen) {
        badges.push(
          `<span class="bu-badge passive" title="Регенерация: +${eMeta.regen} ОЗ в начале хода">💚${eMeta.regen}</span>`,
        );
      }
      if (eMeta?.frost_armor) {
        badges.push(
          `<span class="bu-badge chilled" title="Морозная корка: удар по нему накладывает 🥶 Озноб">❄️</span>`,
        );
      }
      if (e.frozen) {
        badges.push(
          `<span class="bu-badge frozen" title="Заморожен: пропустит ход и получает +30% урона">🧊</span>`,
        );
      } else if ((e.chilled || 0) > 0) {
        badges.push(
          `<span class="bu-badge chilled" title="Озноб (${e.chilled} х.): −2 скорости, −15% уклонения">🥶${e.chilled}</span>`,
        );
      }
      if (cover.covered) {
        const pct = Math.round(cover.reduction * 100);
        badges.push(
          `<span class="bu-badge cover" title="Прикрытие: −${pct}% урона">🧱−${pct}%</span>`,
        );
      }
      if (e.marked) {
        badges.push(
          '<span class="bu-badge stun" title="Метка сокола: +15% точности и +25% крита по цели до конца раунда">🎯 Метка</span>',
        );
      }
      if (e.weakened) {
        const wN = Number(e.weakened) > 1 ? ` ×${e.weakened}` : "";
        badges.push(
          `<span class="bu-badge weak" title="Стужа/трясина: −40% урона следующей атаки${wN ? ` (осталось атак: ${e.weakened})` : ""}">❄️−40%${wN}</span>`,
        );
      }
      el.querySelector(".bu-badges").innerHTML = badges.join("");

      const intentEl = el.querySelector(".bu-intent");
      delete el.dataset.targetLane;
      delete el.dataset.targetCells;
      delete el.dataset.targetUid;
      delete el.dataset.targetAll;
      if (intentEl) {
        const prev = !dead ? getIntentPreview(s, e) : null;
        if (prev?.target) {
          el.dataset.targetUid = prev.target.uid || prev.target.id;
        }
        if (!prev) {
          intentEl.className = "bu-intent hidden";
        } else if (prev.type === "frozen") {
          intentEl.className = "bu-intent frozen";
          intentEl.textContent = "🧊 Заморожен";
          intentEl.title = "Пропустит следующий ход (+30% входящего урона)";
        } else if (prev.type === "stunned") {
          intentEl.className = "bu-intent stun";
          intentEl.textContent = "💫 Оглушён";
          intentEl.title = "Пропустит следующий ход";
        } else if (prev.type === "guard") {
          intentEl.className = "bu-intent guard";
          intentEl.textContent = "🛡️ Блок";
          intentEl.title = "Уйдёт в оборону и восстановит немного ОЗ";
        } else if (prev.type === "heal_ally") {
          intentEl.className = "bu-intent guard";
          intentEl.textContent = `💚 +${prev.heal} → ${prev.target.emoji}`;
          intentEl.title = `Вылечит ${prev.target.name} (+${prev.heal} ОЗ) и снимет ослабление/озноб`;
        } else if (prev.type === "cover_ally") {
          intentEl.className = "bu-intent guard";
          intentEl.textContent = `🧱 Прикроет ${prev.target.emoji}`;
          intentEl.title = `Встанет в авангард перед ${prev.target.name} и уйдёт в блок`;
        } else if (prev.type === "summon") {
          intentEl.className = "bu-intent summon";
          intentEl.textContent = "🪦 Призовёт";
          intentEl.title = "Призовёт скелета в свободную клетку";
        } else if (prev.type === "move") {
          intentEl.className = "bu-intent move";
          intentEl.textContent = prev.label;
          intentEl.title = "В свой ход сменит клетку на боевой сетке";
        } else if (prev.type === "aoe") {
          el.dataset.targetAll = "1";
          intentEl.className = "bu-intent aoe";
          intentEl.textContent = `☠️ ${prev.min}–${prev.max} всем`;
          intentEl.title = `Массовая атака по всему отряду (~${prev.min}–${prev.max} ОЗ)`;
        } else if (prev.type === "line") {
          el.dataset.targetLane = String(prev.col);
          intentEl.className = "bu-intent aoe";
          intentEl.textContent = `⚡ ${prev.min}–${prev.max} [л.${prev.col + 1}]`;
          intentEl.title = `Удар по линии ${prev.col + 1} (Авангард и Тыл, сквозь прикрытие): ~${prev.min}–${prev.max} ОЗ`;
        } else if (prev.type === "bomb_lob") {
          el.dataset.targetCells = [0, 1]
            .flatMap((r) => prev.cols.map((col) => `${r},${col}`))
            .join(";");
          intentEl.className = "bu-intent ignite";
          intentEl.textContent = `💣 ${prev.min}–${prev.max} [к.${prev.cols[0] + 1}–${prev.cols[1] + 1}]`;
          intentEl.title = `Бомба 2×2 (колонки ${prev.cols[0] + 1}–${prev.cols[1] + 1}, сквозь прикрытие): ~${prev.min}–${prev.max} ОЗ, поджигает заросли`;
        } else if (prev.type === "row_cleave") {
          el.dataset.targetCells = prev.cols
            .map((col) => `${prev.row},${col}`)
            .join(";");
          const rowName = prev.row === 0 ? "Авангард" : "Тыл";
          intentEl.className = "bu-intent heavy";
          intentEl.textContent = `🪓 ${prev.min}–${prev.max} [${rowName[0]} ${prev.cols[0] + 1}–${prev.cols[1] + 1}]`;
          intentEl.title = `Размах по ряду (${rowName}, клетки ${prev.cols[0] + 1}–${prev.cols[1] + 1}): ~${prev.min}–${prev.max} ОЗ`;
        } else if (prev.type === "blizzard_aoe") {
          el.dataset.targetAll = "1";
          intentEl.className = "bu-intent frost";
          intentEl.textContent = `🌨️ ${prev.min}–${prev.max} 🥶 всем`;
          intentEl.title = `Снежная буря по всему отряду (~${prev.min}–${prev.max} ОЗ и 🥶 Озноб)`;
        } else if (prev.type === "chill_push") {
          intentEl.className = "bu-intent frost";
          intentEl.textContent = `🐺 ${prev.min}–${prev.max} 🥶 → ${prev.target.emoji}`;
          intentEl.title = `Морозный натиск по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): толкнёт и наложит 🥶 Озноб`;
        } else if (prev.type === "freeze_cast") {
          intentEl.className = prev.willFreeze
            ? "bu-intent frozen"
            : "bu-intent frost";
          intentEl.textContent = prev.willFreeze
            ? `🧊 ЗАМОРОЗИТ → ${prev.target.emoji}`
            : `❄️ ${prev.min}–${prev.max} 🥶 → ${prev.target.emoji}`;
          intentEl.title = prev.willFreeze
            ? `Цель уже в ознобе! Заморозит ${prev.target.name} на 1 ход (${prev.min}–${prev.max} ОЗ, +30% входящего урона)`
            : `Ледяная гробница по ${prev.target.name} (${prev.min}–${prev.max} ОЗ, сквозь прикрытие): наложит 🥶 Озноб`;
        } else if (prev.type === "ice_lance") {
          intentEl.className = prev.lanceBoosted
            ? "bu-intent frozen"
            : "bu-intent frost";
          intentEl.textContent = `${prev.lanceBoosted ? "💎" : "🏹"} ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Ледяное копьё по ${prev.target.name} (${prev.min}–${prev.max} ОЗ, сквозь прикрытие)${prev.lanceBoosted ? " — +40% по озябшему!" : ""}`;
        } else if (prev.type === "frost_drain") {
          intentEl.className = "bu-intent frost";
          intentEl.textContent = `🌬️ ${prev.min}–${prev.max} −⚡🥶 → ${prev.target.emoji}`;
          intentEl.title = `Вьюжное вытягивание по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): сожжёт 1 ⚡ Фокуса и наложит 🥶 Озноб`;
        } else if (prev.type === "heavy") {
          intentEl.className = "bu-intent heavy";
          intentEl.textContent = `💥 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Мощный удар по ${prev.target.name}: ${prev.min}–${prev.max} ОЗ`;
        } else if (prev.type === "push") {
          intentEl.className = "bu-intent heavy";
          intentEl.textContent = `🔨 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Таран по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): отбросит в тыл или столкнёт с союзником сзади`;
        } else if (prev.type === "pull") {
          intentEl.className = "bu-intent move";
          intentEl.textContent = `🪝 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Вытянет ${prev.target.name} из тыла в авангард сквозь прикрытие (${prev.min}–${prev.max} ОЗ)`;
        } else if (prev.type === "flank_strike") {
          intentEl.className = "bu-intent heavy";
          intentEl.textContent = `🗡️ ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Удар в обход прикрытия по ${prev.target.name}: ${prev.min}–${prev.max} ОЗ`;
        } else if (prev.type === "ignite") {
          intentEl.className = "bu-intent ignite";
          intentEl.textContent = `🔥 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Поджог по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): воспламенит клетку под целью`;
        } else if (prev.type === "curse") {
          intentEl.className = "bu-intent curse";
          intentEl.textContent = `❄️ ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Порча по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): ослабит следующую атаку на 40%`;
        } else if (prev.type === "drain_focus") {
          intentEl.className = "bu-intent aoe";
          intentEl.textContent = `🌀 ${prev.min}–${prev.max} −⚡ → ${prev.target.emoji}`;
          intentEl.title = `Похищение ясности по ${prev.target.name} (${prev.min}–${prev.max} ОЗ, сквозь прикрытие): сожжёт 1 ⚡ Фокуса`;
        } else if (prev.type === "stun") {
          intentEl.className = "bu-intent stun";
          intentEl.textContent = `💫 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Оглушающий удар по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): 55% шанс оглушить на 1 ход`;
        } else {
          intentEl.className = "bu-intent atk";
          intentEl.textContent = `⚔️ ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Атака по ${prev.target.name}: ${prev.min}–${prev.max} ОЗ`;
        }
        if (prev) intentEl.dataset.hint = intentEl.title;
      }

      const chanceEl = el.querySelector(".bu-chance");
      if (chanceEl) {
        if (heroTurn && !dead) {
          const pv = previewHeroAction(s, act.ref, e, null, focusMode);
          const pct = Math.round(pv.hitChance * 100);
          const killTag = pv.lethal === "sure" ? " 💀" : "";
          const dmgRange =
            pv.minDmg === pv.maxDmg
              ? `${pv.minDmg}`
              : `${pv.minDmg}–${pv.maxDmg}`;
          chanceEl.textContent = `${focusMode ? "⚡" : "🎯"}${pct}% ⚔️${dmgRange}${killTag}`;
          chanceEl.className =
            "bu-chance " +
            (pct >= 75 ? "good" : pct >= 55 ? "mid" : "low") +
            (focusMode ? " is-focused" : "");
        } else {
          chanceEl.className = "bu-chance hidden";
        }
      }

      el.querySelector(".bar.hp > i").style.width =
        Math.round((e.hp / e.maxHp) * 100) + "%";
      el.querySelector(".bu-hp").textContent =
        `${e.hp}/${e.maxHp} · защ. ${e.def}`;
    }

    els.battleRoot.querySelector(".battle-round").textContent =
      `Раунд ${c.round}`;
    const bwEl = els.battleRoot.querySelector(".battle-weather");
    if (bwEl) {
      if (c.weather && c.weather.type !== "clear") {
        const wd = getWeatherDescription({ ...c.weather, turnsLeft: 1 });
        bwEl.textContent = `${wd.icon} ${wd.label}`;
        bwEl.title = wd.effects.length
          ? wd.effects.join("\n")
          : `${wd.label} — атмосферный эффект`;
        bwEl.classList.remove("hidden");
      } else {
        bwEl.classList.add("hidden");
      }
    }
    els.battleRoot.querySelector(".battle-timeline").innerHTML =
      timelineHtml(s);

    const heroFocus = act && act.kind === "hero" ? act.ref.focus || 0 : 0;
    const heroBarEl = els.battleRoot.querySelector(".battle-hero-bar");
    let minAtk = 0;
    let maxAtk = 0;

    if (act && act.kind === "hero") {
      const h = act.ref;
      const st = heroCombatStats(h);
      const hTile = getTileAt(c, "hero", h);
      const hMods = getTileMods(c, "hero", h);
      minAtk = Math.max(1, st.dmg[0] + st.bonus + hMods.dmgBonus);
      maxAtk = Math.max(1, st.dmg[1] + st.bonus + hMods.dmgBonus);
      const critPct = Math.round(Math.min(1, st.crit + hMods.crit) * 100);
      const maxF = h.maxFocus ?? 3;
      const pips =
        "⚡".repeat(heroFocus) +
        `<span class="spent">${"·".repeat(Math.max(0, maxF - heroFocus))}</span>`;
      const extras = [];
      if (st.pierce > 0) extras.push(`🗡️${st.pierce}`);
      if (st.lifesteal > 0) extras.push(`🩸${Math.round(st.lifesteal * 100)}%`);
      if (st.cleave > 0) extras.push(`🌪️${Math.round(st.cleave * 100)}%`);
      if (st.ignite > 0)
        extras.push(`🔥${Math.round(Math.min(1, st.ignite) * 100)}%`);
      if (st.stun > 0) extras.push(`💫${Math.round(st.stun * 100)}%`);
      if (st.chill > 0)
        extras.push(`❄️${Math.round(Math.min(1, st.chill) * 100)}%`);
      if ((h._oathCharge || 0) > 0) extras.push(`☀️+${h._oathCharge}`);
      const extraSpan = extras.length
        ? `<span class="bhb-stat bhb-extras" title="Пробитие / Вампиризм / Рассечение / Поджог / Оглушение">${extras.join(" ")}</span>`
        : "";
      const tileBadge = hTile
        ? `<span class="bhb-tag ${hTile.meta.cls}" data-hint="${esc(`${hTile.meta.emoji} ${hTile.meta.name}: ${hTile.meta.desc}`)}">${hTile.meta.emoji} ${esc(hTile.meta.name)}</span>`
        : "";
      heroBarEl.innerHTML = `
        <span class="bhb-who">${h.emoji} <b>${esc(h.name)}</b></span>
        <span class="bhb-stat" title="ОЗ">❤️ ${h.hp}/${h.maxHp}</span>
        <span class="bhb-stat" title="Защита, уклонение и шанс крита">🛡️ ${st.def + hMods.def} · 💨 ${Math.round((st.eva + hMods.eva) * 100)}% · 💥 ${critPct}%</span>
        ${extraSpan}
        <span class="bhb-stat focus-pips" title="Фокус">${pips}</span>
        ${tileBadge}
      `;
    } else {
      heroBarEl.innerHTML = act
        ? `<span class="bhb-who">${act.ref.emoji} <b>${esc(act.ref.name)}</b> — ${act.kind === "ally" ? "ход призванного слуги" : "ход врага"}</span>`
        : `<span class="bhb-who">Бой завершён</span>`;
    }

    const status = c.over
      ? "Бой окончен."
      : c.busy
        ? "…"
        : heroTurn
          ? moveMode
            ? `Выберите свободную клетку или живого союзника для обмена (${focusMode ? "⚡ Рывок без траты хода" : "тратит ход"}, Esc — отмена)`
            : focusMode
              ? `⚡ Фокус включён: усилены атака/приёмы или ⚡ Рывок без траты хода`
              : `Выберите цель и действие`
          : act?.kind === "hero" && act.ref.frozen
            ? `🧊 ${esc(act.ref.name)} скован льдом и пропускает ход…`
            : act?.kind === "hero" && act.ref.stunned
              ? `💫 ${esc(act.ref.name)} оглушён и пропускает ход…`
              : `${esc(act ? act.ref.name : "Враг")} готовится к действию…`;
    battleDefaultStatus = status;
    const statusEl = els.battleRoot.querySelector(".battle-status");
    statusEl.textContent = status;
    statusEl.classList.remove("is-hint");

    const targetObj = selectedTarget
      ? c.enemies.find((e) => e.uid === selectedTarget && e.hp > 0)
      : null;
    const atkPrev =
      heroTurn && targetObj
        ? previewHeroAction(s, act.ref, targetObj, null, focusMode)
        : null;

    const potionCount = s.bag.potion || 0;
    const elixirCount = s.bag.elixir || 0;
    const crystalCount = s.bag.focus_crystal || 0;
    const canHeal = heroTurn && act.ref.hp < act.ref.maxHp;
    const canCrystal =
      heroTurn && (act.ref.focus ?? 0) < (act.ref.maxFocus ?? 3);
    const bombs = s.bag.bomb || 0;

    const tileShiftNote = (t) => {
      if (!t) return "";
      if (t.type === "fire") return ` и 🔥 −${3 + tier} ОЗ`;
      if (t.type === "shards") return ` и 🪨 −${4 + tier} ОЗ`;
      if (t.type === "mire") return ` и 🫧 −40% атаки`;
      if (t.type === "ice") return ` и 🧊 Озноб`;
      return "";
    };

    const skillBtns =
      act && act.kind === "hero"
        ? (CLASSES[act.ref.classId].skills || [])
            .map((sid, idx) => {
              const sk = SKILLS[sid];
              const cd = (act.ref.cds && act.ref.cds[sid]) || 0;
              const summonCap =
                sid === "raise_dead" &&
                (c.allies || []).filter((a) => a.hp > 0).length >= 2;
              const off =
                !heroTurn ||
                cd > 0 ||
                summonCap ||
                (sk.needTarget && !selectedTarget);
              const pv = heroTurn
                ? previewHeroAction(s, act.ref, targetObj, sid, focusMode)
                : null;
              let pvTag = "";
              let pvHint = "";
              let shiftCells = "";
              if (pv?.kind === "heal") {
                pvTag = ` +${pv.heal}`;
                pvHint = ` (лечение +${pv.heal} ОЗ)`;
              } else if (pv?.kind === "summon") {
                pvTag = ` (${pv.count}/${pv.max})`;
                pvHint = summonCap
                  ? " (максимум 2 призванных слуги уже в бою)"
                  : "";
              } else if (pv?.kind === "attack") {
                const rngStr =
                  pv.minDmg === pv.maxDmg
                    ? `${pv.minDmg}`
                    : `${pv.minDmg}–${pv.maxDmg}`;
                pvTag = ` ${rngStr}${pv.lethal === "sure" ? "💀" : ""}`;
                pvHint = ` — по цели: ${rngStr} урона, 🎯 ${Math.round(pv.hitChance * 100)}%, 💥 ${Math.round(pv.critChance * 100)}%${pv.covered ? ` (🧱 −${pv.coverPct}%)` : ""}`;
              }
              if (heroTurn && targetObj?.grid) {
                const { row: tr, col: tc } = targetObj.grid;
                if (sid === "shield_bash") {
                  if (tr === 0) {
                    const back = c.enemies.find(
                      (e) =>
                        e.hp > 0 && e.grid?.row === 1 && e.grid?.col === tc,
                    );
                    if (back) {
                      const hasTitan = [
                        act.ref.weapon,
                        act.ref.armor,
                        act.ref.trinket,
                      ].some((ref) => getItem(ref)?.uniqueId === "titan_ram");
                      const cDmg = (4 + tier) * (hasTitan ? 2 : 1);
                      shiftCells = `0,${tc}:clash;1,${tc}:clash`;
                      pvHint += ` · 💥 Столкнётся с ${back.name}: −${cDmg} ОЗ обоим и 💫 оглушение`;
                    } else {
                      const dt = getTileAt(c, "enemy", {
                        grid: { row: 1, col: tc },
                      });
                      shiftCells = `1,${tc}:dest`;
                      pvHint += ` · 🔨 Отбросит в тыл${tileShiftNote(dt)}`;
                    }
                  } else {
                    pvHint += ` · Цель уже в тылу (45% шанс 💫 оглушения)`;
                  }
                } else if (sid === "harpoon") {
                  if (tr === 1) {
                    const front = c.enemies.find(
                      (e) =>
                        e.hp > 0 && e.grid?.row === 0 && e.grid?.col === tc,
                    );
                    const dt = getTileAt(c, "enemy", {
                      grid: { row: 0, col: tc },
                    });
                    if (front) {
                      const ft = getTileAt(c, "enemy", {
                        grid: { row: 1, col: tc },
                      });
                      shiftCells = `0,${tc}:swap;1,${tc}:swap`;
                      pvHint += ` · 🪝 Поменяет с ${front.name}, снимет прикрытие${tileShiftNote(dt)}${ft ? ` (${front.name}${tileShiftNote(ft)})` : ""}`;
                    } else {
                      shiftCells = `0,${tc}:dest`;
                      pvHint += ` · 🪝 Вытянет в авангард${tileShiftNote(dt)}`;
                    }
                  } else {
                    pvHint += ` · Цель уже в авангарде`;
                  }
                } else if (sid === "frost_bolt") {
                  if (
                    (focusMode || c.weather?.frostBoltChills) &&
                    (targetObj.chilled || 0) > 0 &&
                    !targetObj.frozen
                  ) {
                    pvHint += ` · 🧊 ЗАМОРОЗИТ цель!`;
                  } else {
                    pvHint += ` · 🥶 Наложит Озноб`;
                  }
                }
              }
              const shiftAttr = shiftCells
                ? ` data-shift-cells="${shiftCells}"`
                : "";
              const activeSups = getSkillSupports(act.ref, sid);
              const supIcons = activeSups.length
                ? ` ${activeSups.map((id) => SUPPORT_GEMS[id].emoji).join("")}`
                : "";
              const supHint = activeSups.length
                ? ` · Поддержка: ${activeSups.map((id) => SUPPORT_GEMS[id].name).join(", ")}`
                : "";
              const armedCls = focusMode && !off ? " focus-armed" : "";
              return `<button class="btn skill-btn${armedCls}" data-action="combat-skill" data-skill="${sid}"${shiftAttr} data-hint="${esc(`${sk.emoji} ${sk.name}: ${sk.desc}${pvHint}${supHint}`)}" title="${esc(sk.desc)}" ${off ? "disabled" : ""}>${sk.emoji} ${sk.name}${supIcons}${cd > 0 ? ` (${cd})` : pvTag} <kbd>${idx + 2}</kbd></button>`;
            })
            .join("")
        : "";

    let atkLabel = minAtk ? `⚔️ Атака ${minAtk}–${maxAtk}` : "⚔️ Атака";
    let atkHint = `Обычная атака оружием (${minAtk}–${maxAtk} урона до защиты врага)`;
    let atkShiftAttr = "";
    if (atkPrev) {
      const rngStr =
        atkPrev.minDmg === atkPrev.maxDmg
          ? `${atkPrev.minDmg}`
          : `${atkPrev.minDmg}–${atkPrev.maxDmg}`;
      atkLabel = `⚔️ Атака ${rngStr}${atkPrev.lethal === "sure" ? " 💀" : ""}`;
      atkHint = `По «${targetObj.name}»: ${rngStr} урона · 🎯 ${Math.round(atkPrev.hitChance * 100)}% · 💥 ${Math.round(atkPrev.critChance * 100)}% (защ. ${atkPrev.effDef}${atkPrev.covered ? `, 🧱 −${atkPrev.coverPct}%` : ""})`;
      const stCleave = heroCombatStats(act.ref).cleave;
      if (stCleave > 0 && targetObj?.grid) {
        const adj = c.enemies.filter(
          (e) =>
            e !== targetObj &&
            e.hp > 0 &&
            e.grid &&
            Math.abs(e.grid.row - targetObj.grid.row) +
              Math.abs(e.grid.col - targetObj.grid.col) ===
              1,
        );
        if (adj.length) {
          atkShiftAttr = ` data-shift-cells="${adj.map((e) => `${e.grid.row},${e.grid.col}:cleave`).join(";")}"`;
          atkHint += ` · 🌪️ заденет соседей: ${adj.map((e) => e.name).join(", ")}`;
        }
      }
    }
    const focusHint =
      "Потратить 1 Фокус: +25% точности, +15% крита и +2 пробития для атаки/приёма (+4 ОЗ к Оплоту) ИЛИ свободный Рывок";
    const moveHint = focusMode
      ? "Рывок за 1 Фокус: перейти на свободную клетку или поменяться с союзником БЕЗ траты хода!"
      : "Перейти на свободную клетку или поменяться местами с союзником (тратит ход)";
    const defHint =
      "Глухая оборона: входящий урон вдвое меньше до следующего хода";

    els.battleRoot.querySelector(".battle-actions").innerHTML = `
      <div class="ba-row ba-main">
        <button class="btn focus-btn${focusMode ? " active" : ""}" data-action="combat-focus-toggle" data-hint="${focusHint}" ${heroTurn && heroFocus > 0 ? "" : "disabled"}>⚡ Фокус (${heroFocus}) <kbd>F</kbd></button>
        <button class="btn primary${focusMode && heroTurn ? " focus-armed" : ""}" data-action="combat-attack"${atkShiftAttr} data-hint="${esc(atkHint)}" ${heroTurn && selectedTarget ? "" : "disabled"}>${atkLabel} <kbd>1</kbd></button>
        ${skillBtns}
        <button class="btn${moveMode ? " primary" : ""}${focusMode && heroTurn ? " focus-armed" : ""}" data-action="combat-move-toggle" data-hint="${moveHint}" ${heroTurn ? "" : "disabled"}>${focusMode ? "⚡ Рывок" : "👣 Шаг"} <kbd>4</kbd></button>
        <button class="btn" data-action="combat-defend" data-hint="${defHint}" ${heroTurn ? "" : "disabled"}>🛡️ Защита <kbd>5</kbd></button>
      </div>
      <div class="ba-row ba-util">
        <button class="btn small" data-action="combat-potion" data-item="potion" data-hint="Выпить зелье лечения (+15 ОЗ)" ${canHeal && potionCount > 0 ? "" : "disabled"}>🧪 Зелье (${potionCount})</button>
        ${elixirCount > 0 ? `<button class="btn small" data-action="combat-potion" data-item="elixir" data-hint="Выпить большое зелье (+35 ОЗ)" ${canHeal ? "" : "disabled"}>⚗️ Большое (${elixirCount})</button>` : ""}
        ${crystalCount > 0 ? `<button class="btn small" data-action="combat-crystal" data-hint="Кристалл фокуса (+2 ⚡ текущему герою)" ${canCrystal ? "" : "disabled"}>💠 Кристалл (${crystalCount})</button>` : ""}
        <button class="btn small" data-action="combat-bomb" data-hint="Бросить алхимическую бомбу (9–14 урона всем врагам, поджигает заросли)" ${heroTurn && bombs > 0 ? "" : "disabled"}>💣 Бомба (${bombs})</button>
        <button class="btn small danger" data-action="combat-flee" data-hint="Попытаться сбежать с поля боя" ${heroTurn && !c.boss ? "" : "disabled"}>🏃 Побег</button>
      </div>
    `;

    const logEl = els.battleRoot.querySelector(".combat-log");
    logEl.innerHTML = c.log
      .slice(-10)
      .map((l) => `<div class="${l.cls}">${esc(l.text)}</div>`)
      .join("");
    logEl.scrollTop = logEl.scrollHeight;
  }

  function spawnFloat(uid, text, cls) {
    const el = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!el) return;
    const tag = document.createElement("span");
    tag.className = `float-num ${cls}`;
    tag.textContent = text;
    el.appendChild(tag);
    setTimeout(() => tag.remove(), 900);
  }

  function pulseClass(uid, cls, ms = 450) {
    const el = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }

  function spawnFtkSlots(uid, hit, crit) {
    const card = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!card) return;
    const old = card.querySelector(".ftk-slots");
    if (old) old.remove();

    const outcomes = crit
      ? ["crit", "crit", "crit"]
      : hit
        ? Math.random() < 0.5
          ? ["ok", "ok", "fail"]
          : ["ok", "fail", "ok"]
        : Math.random() < 0.5
          ? ["ok", "fail", "fail"]
          : ["fail", "fail", "fail"];

    const wrap = document.createElement("div");
    wrap.className = "ftk-slots";
    wrap.innerHTML = outcomes
      .map(
        (cls) =>
          `<div class="ftk-slot ${cls}">${cls === "crit" ? "💥" : cls === "ok" ? "⚔️" : "✖"}</div>`,
      )
      .join("");
    card.appendChild(wrap);

    const slots = wrap.querySelectorAll(".ftk-slot");
    const fast = game.fastBattle;
    animateSlots(slots, fast);
    outcomes.forEach((cls, i) => {
      setTimeout(() => sfx.slot(i, cls !== "fail"), i * (fast ? 45 : 105));
    });
    setTimeout(() => wrap.remove(), fast ? 320 : 700);
  }

  function battleFx(ev) {
    if (!ev || els.battleRoot.classList.contains("hidden")) return;
    const hitDelay = game.fastBattle ? 60 : 140;
    if (ev.type === "slots") {
      els.battleRoot.querySelectorAll(".battle-actions button").forEach((b) => {
        b.disabled = true;
      });
      spawnFtkSlots(ev.t, ev.hit, ev.crit);
      return;
    }
    if (ev.type === "attack") {
      pulseClass(
        ev.a,
        ev.side === "hero" ? "fx-lunge-right" : "fx-lunge-left",
        380,
      );
      setTimeout(() => {
        if (ev.hit) {
          if (ev.crit) {
            sfx.crit();
            shakeBattleStage(
              els.battleRoot.querySelector(".battle-stage"),
              true,
            );
          } else {
            sfx.hit();
          }
          pulseClass(ev.t, "fx-hit", 420);
          const coverSuffix = ev.covered ? " 🧱" : "";
          spawnFloat(
            ev.t,
            ev.crit
              ? `−${ev.dmg} 💥 КРИТ!${coverSuffix}`
              : `−${ev.dmg}${coverSuffix}`,
            ev.crit ? "crit" : "dmg",
          );
          if (ev.healed) spawnFloat(ev.a, `+${ev.healed} ОЗ`, "heal");
          if (ev.focusGained) spawnFloat(ev.a, `+${ev.focusGained} ⚡`, "crit");
          if (ev.focusDrained)
            spawnFloat(ev.t, `−${ev.focusDrained} ⚡`, "dmg");
          if (ev.frozen) spawnFloat(ev.t, "🧊 Заморожен!", "crit");
          else if (ev.chilled) spawnFloat(ev.t, "🥶 Озноб!", "miss");
          if (ev.attackerChilled) spawnFloat(ev.a, "🥶 Озноб!", "miss");
          if (ev.melted) spawnFloat(ev.t, "💧 Растаял!", "heal");
          if (ev.stunned) spawnFloat(ev.t, "💫 Оглушён!", "crit");
          if (ev.thornsDmg) {
            pulseClass(ev.a, "fx-hit", 380);
            spawnFloat(ev.a, `−${ev.thornsDmg} 🌵`, "dmg");
          }
          if (ev.splash) {
            for (const sp of ev.splash) {
              pulseClass(sp.uid, "fx-hit", 380);
              spawnFloat(sp.uid, `−${sp.dmg}`, "dmg");
            }
          }
        } else {
          sfx.miss();
          spawnFloat(ev.t, "Промах", "miss");
        }
      }, hitDelay);
    } else if (ev.type === "bomb") {
      sfx.bomb();
      shakeBattleStage(els.battleRoot.querySelector(".battle-stage"), true);
      for (const sp of ev.splash) {
        pulseClass(sp.uid, "fx-hit", 420);
        spawnFloat(sp.uid, `−${sp.dmg} 💥`, "crit");
      }
    } else if (ev.type === "heal") {
      sfx.heal();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, `+${ev.amount} ОЗ`, "heal");
    } else if (ev.type === "focus") {
      sfx.defend();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, `+${ev.amount} ⚡`, "crit");
    } else if (ev.type === "enemy_aoe") {
      pulseClass(ev.a, "fx-lunge-left", 380);
      setTimeout(() => {
        sfx.hit();
        for (const h of ev.hits) {
          if (h.hit) {
            pulseClass(h.targetId, "fx-hit", 400);
            spawnFloat(
              h.targetId,
              `−${h.dmg}${h.covered ? " 🧱" : ""}${h.chilled ? " 🥶" : ""}`,
              "dmg",
            );
            if (h.thornsDmg) {
              pulseClass(ev.a, "fx-hit", 380);
              spawnFloat(ev.a, `−${h.thornsDmg} 🌵`, "dmg");
            }
          } else {
            spawnFloat(h.targetId, "Промах", "miss");
          }
        }
      }, hitDelay);
    } else if (ev.type === "summon") {
      sfx.lvlup();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, "💀 Призыв!", "crit");
    } else if (ev.type === "defend") {
      sfx.defend();
      pulseClass(ev.t, "fx-heal", 400);
      spawnFloat(ev.t, ev.heal > 0 ? `🛡️ +${ev.heal} ОЗ` : "🛡️ Защита", "heal");
    } else if (ev.type === "hero_stun") {
      sfx.miss();
      pulseClass(ev.t, "fx-hit", 380);
      spawnFloat(ev.t, "💫 Оглушён!", "crit");
    } else if (ev.type === "hero_frozen") {
      sfx.miss();
      pulseClass(ev.t, "fx-hit", 380);
      spawnFloat(ev.t, "🧊 Заморожен!", "crit");
    } else if (ev.type === "move") {
      sfx.step();
      pulseClass(ev.t, "fx-move", 340);
    } else if (ev.type === "tile") {
      if (ev.kind === "fire") sfx.hit();
      else sfx.crit();
      pulseClass(ev.uid, "fx-hit", 380);
      spawnFloat(
        ev.uid,
        `${ev.kind === "fire" ? "🔥" : "🪨"} −${ev.dmg}`,
        "dmg",
      );
    }
  }

  function binomAtLeast(n, p, req) {
    if (req <= 0) return 1;
    if (req > n) return 0;
    let prob = 0;
    let comb = 1;
    for (let k = 0; k <= n; k++) {
      if (k >= req) prob += comb * Math.pow(p, k) * Math.pow(1 - p, n - k);
      comb = (comb * (n - k)) / (k + 1);
    }
    return prob;
  }

  function skipCurrentDiceRoll() {
    const pe = game.state.pendingEvent;
    if (
      !pe ||
      (pe.kind !== "dice" && pe.kind !== "dungeon_entry") ||
      !pe.result ||
      pe._rollState === "done"
    )
      return;
    pe._rollState = "done";
    diceAnimating = false;
    skip3dDice();
    refresh();
  }

  function choiceTagHtml(ch) {
    if (ch.kind === "dice") {
      const m = STAT_META[ch.stat];
      return `<span class="ch-tag dice">🎲 ${m.icon} ${m.name} (${ch.need}/${ch.dice})</span>`;
    }
    if (ch.kind === "combat") {
      return `<span class="ch-tag combat">⚔️ Бой за трофеи</span>`;
    }
    const reqs = [];
    if (ch.req?.item && CONSUMABLES[ch.req.item]) {
      const it = CONSUMABLES[ch.req.item];
      reqs.push(`${it.emoji} −1 ${it.name}`);
    }
    if (ch.req?.gold) reqs.push(`🪙 −${ch.req.gold}`);
    const reqCls =
      ch.req?.classIds || (ch.req?.classId ? [ch.req.classId] : null);
    if (reqCls) {
      const names = reqCls
        .map((id) =>
          CLASSES[id] ? `${CLASSES[id].emoji} ${CLASSES[id].name}` : id,
        )
        .join("/");
      reqs.push(names);
    }
    return reqs.length
      ? `<span class="ch-tag req">${esc(reqs.join(" · "))}</span>`
      : `<span class="ch-tag auto">⚡ Без броска</span>`;
  }

  // ---------- кубиковые события и святилища ----------
  function eventHtml(s) {
    const pe = s.pendingEvent;
    if (pe.kind === "shrine") return shrineHtml(s);
    if (pe.kind === "dungeon_entry") return dungeonEntryHtml(s);
    if (pe.kind === "dungeon_between") return dungeonBetweenHtml(s);
    const def = pe.def;
    if (lastEventRef !== pe) {
      lastEventRef = pe;
      eventHeroId = null;
      eventFocus = 0;
    }

    // Шаг 1: выбор варианта развития события
    if (def.choices && (pe.choiceIdx === null || pe.choiceIdx === undefined)) {
      const choicesHtml = def.choices
        .map((ch, idx) => {
          const check = checkEventChoice(s, ch);
          return `<button class="choice-card${check.ok ? "" : " locked"}" data-action="event-choice" data-idx="${idx}" ${check.ok ? "" : "disabled"}>
            <div class="ch-head">
              <span class="ch-title">${esc(ch.label)}</span>
              ${choiceTagHtml(ch)}
            </div>
            ${ch.hint ? `<div class="ch-hint">${esc(ch.hint)}</div>` : ""}
            ${!check.ok ? `<div class="ch-lock">🔒 ${esc(check.reason)}</div>` : ""}
          </button>`;
        })
        .join("");

      return `<div class="modal-title">🎲 ${esc(def.title)}</div>
        <div class="modal-sub">${esc(def.text)}</div>
        <div class="modal-section"><h3>Как поступит отряд?</h3><div class="choice-list">${choicesHtml}</div></div>`;
    }

    // Шаг 2а: итог мгновенного выбора (auto)
    if (pe.autoDone && pe.autoOutcome) {
      const pills = pe.autoOutcome.parts?.length
        ? `<div class="outcome-pills">${pe.autoOutcome.parts.map((p) => `<span class="chip">${esc(p)}</span>`).join("")}</div>`
        : "";
      return `<div class="modal-title">🎲 ${esc(def.title)}</div>
        <div class="outcome-text">${esc(pe.autoOutcome.text)}</div>
        ${pills}
        <div class="modal-actions"><button class="btn primary big" data-action="event-continue">Продолжить путь</button></div>`;
    }

    // Шаг 2б: проверка 5×d6 (выбран dice-вариант или старое событие)
    const ch = def.choices ? def.choices[pe.choiceIdx] : def;
    const meta = STAT_META[ch.stat];

    if (!pe.result) {
      const pickedHero = s.party.find((h) => h.id === eventHeroId && h.hp > 0);
      const maxFocusUse = pickedHero
        ? Math.min(pickedHero.focus || 0, Math.max(0, ch.need - 1), 2)
        : 0;
      eventFocus = Math.min(eventFocus, maxFocusUse);
      const cards = s.party
        .map((h) => {
          const down = h.hp <= 0;
          const val = h.stats[ch.stat];
          const th = statThreshold(val);
          return `<button class="pick-card${eventHeroId === h.id ? " selected" : ""}" data-action="event-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
          <div class="pc-big">${h.emoji}</div>
          <div class="pc-name">${esc(h.name)}</div>
          <div class="pc-sub">${meta.icon} ${meta.name}: ${val} · успех на d6 ≤ ${th} (${Math.round((th / 6) * 100)}%)</div>
          <div class="pc-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus || 0}/${h.maxFocus || 3}${down ? " · без сознания" : ""}</div>
        </button>`;
        })
        .join("");

      let focusPicker = "";
      if (pickedHero) {
        const th = statThreshold(pickedHero.stats[ch.stat]);
        const remDice = ch.dice - eventFocus;
        const remNeed = Math.max(0, ch.need - eventFocus);
        const winPct = Math.round(binomAtLeast(remDice, th / 6, remNeed) * 100);
        const breakdown =
          remNeed === 0
            ? `Все ${ch.need} успеха гарантированы Фокусом · шанс: <b>100%</b>`
            : `${eventFocus > 0 ? `Гарантировано ${eventFocus} · нужно ещё ${remNeed} из ${remDice} куб.` : `Нужно ${remNeed} из ${remDice} куб.`} · шанс успеха: <b>${winPct}%</b>`;
        focusPicker = `<div class="focus-event-bar">
            <span>⚡ Вложить Фокус (макс. 2, минимум 1 куб бросается):</span>
            <div class="focus-stepper">
              <button class="btn small" data-action="event-focus" data-delta="-1" ${eventFocus <= 0 ? "disabled" : ""}>−</button>
              <b>${eventFocus} / ${maxFocusUse}</b>
              <button class="btn small" data-action="event-focus" data-delta="1" ${eventFocus >= maxFocusUse ? "disabled" : ""}>＋</button>
            </div>
            <div class="focus-chance">${breakdown}</div>
          </div>`;
      }
      return `<div class="modal-title">🎲 ${esc(def.title)}</div>
        <div class="modal-sub">${esc(ch.label || def.text)}</div>
        <div><span class="stat-req">${meta.icon} Проверка: ${meta.name}</span>
        <span class="modal-sub" style="margin-left:8px">${ch.dice} куба d6 · нужно успехов: ${ch.need}</span></div>
        <div class="modal-section"><h3>Кто попытается?</h3><div class="pick-row">${cards}</div></div>
        ${focusPicker}
        <div class="modal-actions">
          ${def.choices ? `<button class="btn" data-action="event-choice-back">← Другой выбор</button>` : ""}
          <button class="btn primary big" data-action="event-roll" ${eventHeroId ? "" : "disabled"}>🎲 Бросить кости${eventFocus > 0 ? ` (⚡ −${eventFocus})` : ""}</button>
        </div>`;
    }

    // результат: сначала отыгрываем 3D-бросок (или 2D-анимацию при фоллбэке), и только потом показываем вердикт
    const hero = s.party.find((h) => h.id === pe.heroId);
    if (!pe._rollState) {
      pe._rollState = "rolling3d";
      sfx.dice();
      diceAnimating = true;
      roll3dDice(pe.result.rolls.map((r) => r.v)).then((used3d) => {
        if (game.state.pendingEvent !== pe || pe._rollState === "done") return;
        if (used3d) {
          pe._rollState = "done";
          diceAnimating = false;
          refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!localModal) showModal(eventHtml(game.state));
          setTimeout(
            () => {
              if (game.state.pendingEvent !== pe || pe._rollState === "done")
                return;
              pe._rollState = "done";
              diceAnimating = false;
              refresh();
            },
            pe.result.rolls.length * 280 + 450,
          );
        }
      });
    }

    const head = `<div class="modal-title">🎲 ${esc(def.title)}</div>
      <div class="modal-sub">${esc(hero.name)} (${meta.icon} ${hero.stats[ch.stat]}) бросает ${ch.dice} куба. Успех на ≤ ${pe.result.threshold}, нужно ${ch.need}.</div>`;

    if (pe._rollState === "rolling3d") {
      return `${head}
        <div class="dice-summary" style="margin:24px 0">🎲 Кости катятся…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const animate2d = pe._rollState === "rolling2d";
    const dice = pe.result.rolls
      .map(
        (r, i) =>
          `<span class="die ${r.ok ? "ok" : "fail"}${r.focused ? " focused" : ""}" style="${animate2d ? `animation-delay:${i * 0.28}s` : "animation:none"}">${DICE_FACES[r.v - 1]}</span>`,
      )
      .join("");

    if (pe._rollState === "rolling2d") {
      return `${head}
        <div class="dice-row">${dice}</div>
        <div class="dice-summary">🎲 Считаем успехи…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const outcome = pe.passed ? ch.successText : ch.failText;
    return `${head}
      <div class="dice-row">${dice}</div>
      <div class="dice-summary ${pe.passed ? "pass" : "fail"}">Успехов: ${pe.result.successes} из ${ch.dice} — ${pe.passed ? "УСПЕХ!" : "ПРОВАЛ"}</div>
      <div class="outcome-text">${esc(outcome)}</div>
      <div class="modal-actions"><button class="btn primary big" data-action="event-continue">Продолжить путь</button></div>`;
  }

  function dungeonEntryHtml(s) {
    const pe = s.pendingEvent;
    const run = s.dungeonRun;
    if (!run) return "";
    if (lastEventRef !== pe) {
      lastEventRef = pe;
      eventHeroId = null;
      eventFocus = 0;
    }
    const th = run.theme;
    const meta = STAT_META[th.stat];
    const r1Preview = summarizeEnemies(run.rooms[0]);
    const r3Preview = summarizeEnemies(run.rooms[2]);

    if (!pe.result) {
      const pickedHero = s.party.find((h) => h.id === eventHeroId && h.hp > 0);
      const maxFocusUse = pickedHero
        ? Math.min(pickedHero.focus || 0, Math.max(0, th.need - 1), 2)
        : 0;
      eventFocus = Math.min(eventFocus, maxFocusUse);
      const cards = s.party
        .map((h) => {
          const down = h.hp <= 0;
          const val = h.stats[th.stat];
          const thVal = statThreshold(val);
          return `<button class="pick-card${eventHeroId === h.id ? " selected" : ""}" data-action="event-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
            <div class="pc-big">${h.emoji}</div>
            <div class="pc-name">${esc(h.name)}</div>
            <div class="pc-sub">${meta.icon} ${meta.name}: ${val} · успех на d6 ≤ ${thVal} (${Math.round((thVal / 6) * 100)}%)</div>
            <div class="pc-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus || 0}/${h.maxFocus || 3}${down ? " · без сознания" : ""}</div>
          </button>`;
        })
        .join("");

      let focusPicker = "";
      if (pickedHero) {
        const thVal = statThreshold(pickedHero.stats[th.stat]);
        const remDice = th.dice - eventFocus;
        const remNeed = Math.max(0, th.need - eventFocus);
        const winPct = Math.round(
          binomAtLeast(remDice, thVal / 6, remNeed) * 100,
        );
        const breakdown =
          remNeed === 0
            ? `Все ${th.need} успеха гарантированы Фокусом · шанс: <b>100%</b>`
            : `${eventFocus > 0 ? `Гарантировано ${eventFocus} · нужно ещё ${remNeed} из ${remDice} куб.` : `Нужно ${remNeed} из ${remDice} куб.`} · шанс успеха: <b>${winPct}%</b>`;
        focusPicker = `<div class="focus-event-bar">
            <span>⚡ Вложить Фокус (макс. 2):</span>
            <div class="focus-stepper">
              <button class="btn small" data-action="event-focus" data-delta="-1" ${eventFocus <= 0 ? "disabled" : ""}>−</button>
              <b>${eventFocus} / ${maxFocusUse}</b>
              <button class="btn small" data-action="event-focus" data-delta="1" ${eventFocus >= maxFocusUse ? "disabled" : ""}>＋</button>
            </div>
            <div class="focus-chance">${breakdown}</div>
          </div>`;
      }

      const bombs = s.bag.bomb || 0;
      const delayTxt = s.bossEmpowered
        ? "ослабит Лича на −15% ОЗ"
        : `отсрочит усиление Лича на +${run.zone >= 2 ? 5 : 4} х.`;
      const threatDrop = 5 + Math.min(2, (run.zone || 1) - 1);

      return `<div class="modal-title">💀 ${esc(th.title)} (Зона ${run.zone})</div>
        <div class="modal-sub">${esc(th.text)}</div>
        <div class="outcome-text" style="margin-top:0;margin-bottom:10px">
          <b>Впереди 3 зала:</b><br>
          • Зал 1 (дозор): ${esc(r1Preview)}<br>
          • Зал 3 (Хранитель): ${esc(r3Preview)}<br>
          <span style="color:var(--gold-bright)">🏆 Финал: Сундук с осколками, −${threatDrop} 💀 Угрозы и ${delayTxt}.</span>
        </div>
        <div><span class="stat-req">${meta.icon} Проверка: ${meta.name}</span>
        <span class="modal-sub" style="margin-left:8px">${th.dice} куба d6 · нужно успехов: ${th.need} · успех ослабит Зал 1 (−30% ОЗ) и даст +1 ⚡</span></div>
        <div class="modal-section"><h3>Кто проведёт разведку?</h3><div class="pick-row">${cards}</div></div>
        ${focusPicker}
        <div class="modal-actions">
          <button class="btn" data-action="dungeon-retreat">🚪 Отступить</button>
          <button class="btn" data-action="dungeon-storm">⚔️ Прямой штурм</button>
          ${bombs > 0 ? `<button class="btn" data-action="dungeon-bomb" title="Без броска: −35% ОЗ врагам Зала 1, +1 💀 Угрозы">💣 Бомба в пролом (${bombs})</button>` : ""}
          <button class="btn primary big" data-action="dungeon-roll" ${eventHeroId ? "" : "disabled"}>🎲 ${esc(th.checkLabel)}${eventFocus > 0 ? ` (⚡ −${eventFocus})` : ""}</button>
        </div>`;
    }

    const hero = s.party.find((h) => h.id === pe.heroId);
    if (!pe._rollState) {
      pe._rollState = "rolling3d";
      sfx.dice();
      diceAnimating = true;
      roll3dDice(pe.result.rolls.map((r) => r.v)).then((used3d) => {
        if (game.state.pendingEvent !== pe || pe._rollState === "done") return;
        if (used3d) {
          pe._rollState = "done";
          diceAnimating = false;
          refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!localModal) showModal(eventHtml(game.state));
          setTimeout(
            () => {
              if (game.state.pendingEvent !== pe || pe._rollState === "done")
                return;
              pe._rollState = "done";
              diceAnimating = false;
              refresh();
            },
            pe.result.rolls.length * 280 + 450,
          );
        }
      });
    }

    const head = `<div class="modal-title">💀 ${esc(th.title)}</div>
      <div class="modal-sub">${esc(hero.name)} (${meta.icon} ${hero.stats[th.stat]}) бросает ${th.dice} куба. Успех на ≤ ${pe.result.threshold}, нужно ${th.need}.</div>`;

    if (pe._rollState === "rolling3d") {
      return `${head}
        <div class="dice-summary" style="margin:24px 0">🎲 Кости катятся…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const animate2d = pe._rollState === "rolling2d";
    const dice = pe.result.rolls
      .map(
        (r, i) =>
          `<span class="die ${r.ok ? "ok" : "fail"}${r.focused ? " focused" : ""}" style="${animate2d ? `animation-delay:${i * 0.28}s` : "animation:none"}">${DICE_FACES[r.v - 1]}</span>`,
      )
      .join("");

    if (pe._rollState === "rolling2d") {
      return `${head}
        <div class="dice-row">${dice}</div>
        <div class="dice-summary">🎲 Считаем успехи…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const outcome = pe.passed ? th.successText : th.failText;
    return `${head}
      <div class="dice-row">${dice}</div>
      <div class="dice-summary ${pe.passed ? "pass" : "fail"}">Успехов: ${pe.result.successes} из ${th.dice} — ${pe.passed ? "УСПЕХ!" : "ПРОВАЛ"}</div>
      <div class="outcome-text">${esc(outcome)}</div>
      <div class="modal-actions"><button class="btn primary big" data-action="dungeon-enter-check">⚔️ Войти в Зал 1</button></div>`;
  }

  function dungeonBetweenHtml(s) {
    const pe = s.pendingEvent;
    const run = s.dungeonRun;
    if (!run) return "";
    const nextIdx = run.roomIdx;
    const nextPreview = summarizeEnemies(run.rooms[nextIdx]);
    const isFinal = nextIdx === run.rooms.length - 1;
    const potions = s.bag.potion || 0;
    const elixirs = s.bag.elixir || 0;
    const crystals = s.bag.focus_crystal || 0;

    const rewText = pe.roomRew?.alreadyPaid
      ? "Этот зал уже был зачищен ранее — переходим глубже."
      : `Зал ${pe.clearedRoom}/3 зачищен! Получено: +${pe.roomRew.gold}🪙, +${pe.roomRew.xp} опыта каждому.`;

    const partyHtml = s.party
      .map((h) => {
        const down = h.hp <= 0;
        const canHeal = !down && h.hp < h.maxHp;
        const canFocus = !down && (h.focus ?? 0) < (h.maxFocus ?? 3);
        return `<div class="shop-item">
          <span class="si-emoji">${h.emoji}</span>
          <div style="min-width:0">
            <div class="si-name">${esc(h.name)}${h.injured ? ` <span class="injury-tag">🩹</span>` : ""}</div>
            <div class="si-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus ?? 0}/${h.maxFocus ?? 3}</div>
          </div>
          <div style="margin-left:auto;display:flex;gap:4px">
            ${potions > 0 ? `<button class="btn small" data-action="dungeon-supply" data-hero="${h.id}" data-item="potion" ${canHeal ? "" : "disabled"} title="Зелье лечения (+15 ОЗ)">🧪</button>` : ""}
            ${elixirs > 0 ? `<button class="btn small" data-action="dungeon-supply" data-hero="${h.id}" data-item="elixir" ${canHeal ? "" : "disabled"} title="Большое зелье (+35 ОЗ)">⚗️</button>` : ""}
            ${crystals > 0 ? `<button class="btn small" data-action="dungeon-supply" data-hero="${h.id}" data-item="focus_crystal" ${canFocus ? "" : "disabled"} title="Кристалл фокуса (+2 ⚡)">💠</button>` : ""}
          </div>
        </div>`;
      })
      .join("");

    return `<div class="modal-title">💀 Подземелье — передышка (${pe.clearedRoom}/3)</div>
      <div class="outcome-text">${esc(rewText)}<br><b>Впереди ${isFinal ? "финальный Чертог Хранителя" : `Зал ${nextIdx + 1}`}:</b> ${esc(nextPreview)}</div>
      <div class="modal-section">
        <h3>Припасы отряда (🧪 ${potions} · ⚗️ ${elixirs} · 💠 ${crystals})</h3>
        <div class="shop-grid">${partyHtml}</div>
      </div>
      <div class="modal-actions">
        <button class="btn danger" data-action="dungeon-retreat">🚪 Покинуть подземелье</button>
        <button class="btn primary big" data-action="dungeon-next">⚔️ ${isFinal ? "В Чертог Хранителя (Зал 3)" : `Войти в Зал ${nextIdx + 1}`}</button>
      </div>`;
  }

  function shrineHtml(s) {
    if (lastEventRef !== s.pendingEvent) {
      lastEventRef = s.pendingEvent;
      shrineHeroId = null;
    }
    const cards = s.party
      .map((h) => {
        const down = h.hp <= 0;
        return `<button class="pick-card${shrineHeroId === h.id ? " selected" : ""}" data-action="shrine-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
        <div class="pc-big">${h.emoji}</div>
        <div class="pc-name">${esc(h.name)}</div>
        <div class="pc-sub">${Object.entries(h.stats)
          .map(([k, v]) => `${STAT_META[k].icon}${v}`)
          .join(" ")}</div>
      </button>`;
      })
      .join("");
    const statBtns = Object.entries(STAT_META)
      .map(
        ([k, m]) =>
          `<button class="btn" data-action="shrine-stat" data-stat="${k}" ${shrineHeroId ? "" : "disabled"}>${m.icon} +1 ${m.name}</button>`,
      )
      .join("");
    return `<div class="modal-title">🗿 Святилище</div>
      <div class="modal-sub">Тёплый свет струится из трещин древнего идола. Выберите героя и благословение — святилище сработает лишь раз.</div>
      <div class="modal-section"><h3>Герой</h3><div class="pick-row">${cards}</div></div>
      <div class="modal-section"><h3>Благословение</h3><div class="combat-actions">${statBtns}</div></div>`;
  }

  // ---------- город ----------
  function slotTag(item) {
    if (!item) return "";
    if (item.slot === "weapon" && item.stat) {
      const icons = allowedWeaponClasses(item)
        .map((c) => c.emoji)
        .join("");
      return `${slotLabel(item.slot)}${icons ? ` (${icons})` : ""}`;
    }
    return slotLabel(item.slot);
  }

  function formatDiffChips(diffs) {
    if (!diffs.length)
      return `<span class="cmp-eq">характеристики равны</span>`;
    return diffs
      .map(
        (d) =>
          `<span class="cmp-chip cmp-${d.dir}">${esc(d.label)} <b>(${esc(d.delta)})</b></span>`,
      )
      .join("");
  }

  function townPartyHtml(s, pickItem, pickAction = "equip-hero") {
    return s.party
      .map((h) => {
        const cls = CLASSES[h.classId];
        const hpPct = Math.round((h.hp / h.maxHp) * 100);
        const canEquipPick = !!(pickItem && canHeroEquip(h, pickItem));
        const blockedPick = !!(pickItem && !canEquipPick);
        const stats = Object.entries(h.stats)
          .map(
            ([k, v]) =>
              `<span class="chip" title="${STAT_META[k].name}">${STAT_META[k].icon}${v}</span>`,
          )
          .join("");
        const slots = ["weapon", "armor", "trinket"]
          .map((slot) => {
            const it = getItem(h[slot]);
            const rm = RARITIES[(it && it.rarity) || "common"];
            const highlight =
              canEquipPick && pickItem.slot === slot ? " slot-highlight" : "";
            return `<div class="tp-equip rarity-${(it && it.rarity) || "common"}${highlight}" data-slot="${slot}">
              <div class="tp-slot-lbl">${slotLabel(slot)}</div>
              <div class="tp-item-name" style="color:${it ? rm.color : "var(--muted)"}">
                ${it ? `${it.emoji} ${esc(it.name)}` : "— пусто —"}
              </div>
              ${it ? `<div class="tp-item-desc">${esc(itemDesc(it, false))}</div>${socketPipsHtml(it)}` : ""}
            </div>`;
          })
          .join("");
        const pickAttrs = canEquipPick
          ? `data-action="${pickAction}" data-hero="${h.id}" title="Нажать, чтобы надеть на ${esc(h.name)}"`
          : blockedPick
            ? `title="Не подходит для класса ${esc(cls.name)}"`
            : "";
        return `<div class="tp-card${canEquipPick ? " pickable" : blockedPick ? " unusable" : ""}" ${pickAttrs}>
          <div class="tp-head">
            <span class="tp-emoji">${h.emoji}</span>
            <div>
              <div class="tp-name">${esc(h.name)} <span class="tp-lvl">ур. ${h.level}</span></div>
              <div class="tp-class">${cls.name} · ОЗ ${h.hp}/${h.maxHp} · ⚡ ${h.focus ?? 0}/${h.maxFocus ?? 3}</div>
            </div>
            <div class="tp-stats">${stats}</div>
          </div>
          <div class="bar hp"><i style="width:${hpPct}%"></i></div>
          <div class="tp-gear">${slots}</div>
        </div>`;
      })
      .join("");
  }

  function heroPickCardsHtml(s, item, actionName) {
    return s.party
      .map((h) => {
        const cur = getItem(h[item.slot]);
        const allowed = canHeroEquip(h, item);
        const diffs = compareItems(item, cur);
        const fitBadge =
          item.slot === "weapon" && item.stat
            ? allowed
              ? `<span class="cmp-fit ok">✓ профиль</span>`
              : `<span class="cmp-fit no">✕ не подходит</span>`
            : "";
        return `<button class="pick-card" data-action="${actionName}" data-hero="${h.id}" ${allowed ? "" : "disabled"}>
          <div class="cmp-hero">
            <span>${h.emoji} <b>${esc(h.name)}</b></span>
            ${fitBadge}
          </div>
          <div class="pc-sub">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}</div>
          <div class="cmp-chips">${allowed ? formatDiffChips(diffs) : `<span class="cmp-eq">Требует: ${STAT_META[item.stat].icon} ${STAT_META[item.stat].name}</span>`}</div>
        </button>`;
      })
      .join("");
  }

  function townStashHtml(s, hasForge) {
    if (!s.stash.length) {
      return `<div class="bag-hint" style="padding:12px 0">Вещмешок пуст — трофеи выпадают из врагов и сундуков.</div>`;
    }

    let equipBanner = "";
    if (townEquipIdx !== null) {
      const it = getItem(s.stash[townEquipIdx]);
      if (it) {
        equipBanner = `<div class="town-pick-banner">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <b>👕 Кому надеть «${esc(it.name)}»?</b>
            <button class="btn small" data-action="town-stash-cancel">Отмена</button>
          </div>
          <div class="pick-row">${heroPickCardsHtml(s, it, "town-stash-equip")}</div>
        </div>`;
      } else {
        townEquipIdx = null;
      }
    }

    const cards = s.stash
      .map((ref, idx) => {
        const it = getItem(ref);
        const rm = RARITIES[it.rarity || "common"];
        const val = itemValue(it);
        const sv = salvageValue(ref);
        const picking = townEquipIdx === idx;
        const locked = !!it.locked;
        return `<div class="shop-item compareable stash-town-card rarity-${it.rarity || "common"}${locked ? " is-locked" : ""}" data-compare-stash="${idx}">
          <div class="stash-town-head">
            <span class="si-emoji">${it.emoji}</span>
            <div style="min-width:0;flex:1">
              <div class="si-name" style="color:${rm.color}">${locked ? "🔒 " : ""}${esc(it.name)}</div>
              <div class="si-sub">${slotTag(it)} · ${esc(itemDesc(it, false))}</div>
              ${socketPipsHtml(it)}
            </div>
          </div>
          <div class="stash-town-actions">
            <button class="btn small${locked ? " primary" : ""}" data-action="stash-lock" data-idx="${idx}" title="${locked ? "Снять защиту от продажи и разбора" : "Заблокировать от случайной продажи и разбора"}">${locked ? "🔒" : "🔓"}</button>
            <button class="btn small${picking ? " primary" : ""}" data-action="town-stash-pick" data-idx="${idx}" title="Надеть на героя">👕 Надеть</button>
            <button class="btn small" data-action="stash-sell" data-idx="${idx}" title="${locked ? "Сначала снимите замок 🔒" : "Продать в лавку"}" ${locked ? "disabled" : ""}>+<span class="price">${val}🪙</span></button>
            ${hasForge ? `<button class="btn small" data-action="forge-salvage" data-idx="${idx}" title="${locked ? "Сначала снимите замок 🔒" : "Разобрать на осколки для Кузницы"}" ${locked ? "disabled" : ""}>♻️ +${sv}🔩</button>` : ""}
          </div>
        </div>`;
      })
      .join("");

    return `${equipBanner}<div class="shop-grid">${cards}</div>`;
  }

  function healerHtml(s, cell) {
    const npc = townQuestGiver(cell);
    const gold = s.gold;
    const readyHere = (s.contracts || []).filter((ct) =>
      canTurnInContract(ct, s.townKey),
    );

    let contractBlock = "";
    const claiming = claimContractId
      ? readyHere.find((c) => c.id === claimContractId)
      : null;

    if (claiming) {
      const hasForge = ZONES[cell?.zone || 1]?.hasForge === true;
      const choices = getContractRewardChoices(s, claiming);
      const choiceCards = choices
        .map((ch, idx) => {
          if (ch.kind === "gear") {
            const it = ch.item;
            const rm = RARITIES[it.rarity || "common"];
            const fitHeroes = s.party.filter((h) => canHeroEquip(h, it));
            let inlineCmp = `<div class="reward-cmp-hint">🔍 Наведите для сравнения с отрядом</div>`;
            if (it.slot === "weapon" && fitHeroes.length === 1) {
              const fh = fitHeroes[0];
              const diffs = compareItems(it, getItem(fh[it.slot]));
              inlineCmp = `<div class="reward-cmp-lbl">${fh.emoji} ${esc(fh.name)}:</div>
                <div class="cmp-chips">${formatDiffChips(diffs)}</div>`;
            }
            const valLine = `💰 ${itemValue(it)}🪙${hasForge ? ` · ♻️ ${salvageValue(it)}🔩` : ""}`;
            return `<button class="pick-card reward-pick compareable rarity-${it.rarity || "common"}" data-compare-contract="${esc(claiming.id)}:${idx}" data-action="pick-contract-reward" data-id="${esc(claiming.id)}" data-idx="${idx}">
              <div class="pc-big">${it.emoji}</div>
              <div class="pc-name" style="color:${rm.color}">${esc(it.name)}</div>
              <div class="pc-sub">${rm.name} · ${slotTag(it)}</div>
              <div class="pc-sub">${esc(itemDesc(it, false))}</div>
              ${socketPipsHtml(it)}
              ${inlineCmp}
              <div class="reward-val">${valLine}</div>
            </button>`;
          }
          if (ch.kind === "craft") {
            const g = GEMS[ch.gemId];
            const sg = ch.supportGemId ? SUPPORT_GEMS[ch.supportGemId] : null;
            const gDesc = g.all
              ? itemDesc({ ...g.all }, false)
              : `⚔ ${itemDesc({ ...g.weapon }, false)} · 🛡 ${itemDesc({ ...g.other }, false)}`;
            return `<button class="pick-card reward-pick${g.kind === "weird" ? " gem-weird" : ""}" data-action="pick-contract-reward" data-id="${esc(claiming.id)}" data-idx="${idx}">
              <div class="pc-big">${sg ? sg.emoji : g.emoji}</div>
              <div class="pc-name">Кузнечный дар</div>
              <div class="pc-sub">${g.emoji} ${esc(g.name)}${g.kind === "weird" ? ` <span class="gem-tag">Странный</span>` : ""}</div>
              <div class="pc-sub">${esc(gDesc)}</div>
              ${sg ? `<div class="pc-sub" style="color:var(--gold-bright)">${sg.emoji} <b>${esc(sg.name)}</b>: ${esc(sg.desc)}</div>` : ""}
              <div class="reward-val">+${ch.shards}🔩 осколков${ch.extractor ? " · 🔧 Клещи ювелира" : ""}</div>
            </button>`;
          }
          const cItem = CONSUMABLES[ch.item];
          return `<button class="pick-card reward-pick" data-action="pick-contract-reward" data-id="${esc(claiming.id)}" data-idx="${idx}">
            <div class="pc-big">💰</div>
            <div class="pc-name">Мешок наград</div>
            <div class="pc-sub">+${ch.gold}🪙 золота</div>
            <div class="pc-sub">${cItem.emoji} ${esc(cItem.name)}</div>
          </button>`;
        })
        .join("");

      contractBlock = `<div class="modal-section contract-claim-box">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <b>🎁 Награда за «${esc(claiming.title)}» (+${claiming.gold}🪙, +${claiming.xp} опыта)</b>
          <button class="btn small" data-action="cancel-claim-contract">← Отложить</button>
        </div>
        <div class="pick-row">${choiceCards}</div>
      </div>`;
    } else {
      const turnInHtml = readyHere
        .map(
          (ct) => `<div class="contract-offer ready">
          <div>
            <b>✅ ${esc(ct.title)}</b>
            <div class="si-sub">Поручение выполнено · награда: +${ct.gold}🪙, +${ct.xp} опыта и выбор 1 из 3</div>
          </div>
          <button class="btn small primary" data-action="open-claim-contract" data-id="${esc(ct.id)}">🎁 Выбрать награду</button>
        </div>`,
        )
        .join("");

      const offer = !cell?.contractTaken ? cell?.contract : null;
      const fullContracts = (s.contracts || []).length >= MAX_ACTIVE_CONTRACTS;
      const offerHtml = offer
        ? `<div class="contract-offer">
            <div>
              <b>📜 Поручение города: ${esc(offer.title)}</b>
              <div class="si-sub">${esc(offer.desc)}</div>
              <div class="si-sub">Награда: <span class="price">${offer.gold}🪙</span> · ${offer.xp} опыта · 🎁 выбор 1 из 3</div>
            </div>
            <button class="btn small primary" data-action="accept-contract" ${fullContracts ? "disabled" : ""}>${fullContracts ? `Лимит (${MAX_ACTIVE_CONTRACTS}/${MAX_ACTIVE_CONTRACTS})` : "Взяться"}</button>
          </div>`
        : "";

      if (turnInHtml || offerHtml) {
        contractBlock = `<div class="modal-section">${turnInHtml}${offerHtml}</div>`;
      }
    }

    const cards = s.party
      .map((h) => {
        const down = h.hp <= 0;
        const injured = h.hp > 0 && !!h.injured;
        const hurt = h.hp > 0 && h.hp < h.maxHp;
        let actionBtn = `<span class="healer-ok">✅ Здоров</span>`;
        if (down) {
          actionBtn = `<button class="btn small primary" data-action="healer-revive" data-hero="${h.id}" ${gold >= 30 ? "" : "disabled"}>✨ Поднять · <span class="price">30🪙</span></button>`;
        } else if (hurt || injured) {
          const lbl = injured && !hurt ? "🩹 Снять травму" : "🩹 Вылечить";
          actionBtn = `<button class="btn small" data-action="healer-mend" data-hero="${h.id}" ${gold >= 12 ? "" : "disabled"}>${lbl} · <span class="price">12🪙</span></button>`;
        }
        return `<div class="shop-item${down || injured ? " healer-downed" : ""}">
          <span class="si-emoji">${h.emoji}</span>
          <div style="min-width:0">
            <div class="si-name">${esc(h.name)}${injured ? ` <span class="injury-tag">🩹 Травма</span>` : ""}</div>
            <div class="si-sub">${down ? "💔 Без сознания" : `ОЗ: ${h.hp}/${h.maxHp}`} · ⚡ ${h.focus ?? 0}/${h.maxFocus ?? 3}</div>
          </div>
          ${actionBtn}
        </div>`;
      })
      .join("");

    return `<div class="healer-npc">
        <div class="healer-npc-head">
          <span class="healer-avatar">${npc.emoji}</span>
          <div>
            <div class="healer-npc-name">${esc(npc.name)}</div>
            <div class="healer-npc-line">«${esc(npc.line)}»</div>
          </div>
        </div>
      </div>
      ${contractBlock}
      <div class="modal-section">
        <h3>Лечение отряда</h3>
        <div class="forge-guide">
          • <b>Поднять павшего (30🪙):</b> возвращает героя в строй с полным здоровьем. · <b>Перевязка (12🪙):</b> лечит раненого до максимума.
        </div>
        <div class="shop-grid">${cards}</div>
      </div>`;
  }

  function forgeHtml(s) {
    const shards = s.shards || 0;
    const gold = s.gold;
    const gems = s.gems || [];
    const extractors = s.bag.extractor || 0;

    const curDonor =
      forgeDonorIdx !== null ? getItem(s.stash[forgeDonorIdx]) : null;
    if (
      forgeDonorIdx !== null &&
      (!curDonor || curDonor.locked || !curDonor.affixes?.[forgeAffixIdx])
    ) {
      forgeDonorIdx = null;
      forgeAffixIdx = null;
    }
    if (forgeGemIdx !== null && !GEMS[gems[forgeGemIdx]]) forgeGemIdx = null;
    forgeSmeltPicks = forgeSmeltPicks.filter(
      (idx, pos, arr) =>
        arr.indexOf(idx) === pos && GEMS[gems[idx]]?.kind === "simple",
    );

    const subTabs = `<div class="forge-subtabs">
      <button class="btn small${forgeTab === "upgrade" ? " primary" : ""}" data-action="forge-tab" data-tab="upgrade">⚒️ Заточка</button>
      <button class="btn small${forgeTab === "affix" ? " primary" : ""}" data-action="forge-tab" data-tab="affix">✨ Аффиксы</button>
      <button class="btn small${forgeTab === "gems" ? " primary" : ""}" data-action="forge-tab" data-tab="gems">💎 Камни (${gems.length})</button>
      <button class="btn small forge-help-btn${forgeHelpOpen ? " primary" : ""}" data-action="forge-help-toggle">❓ Правила</button>
    </div>`;

    const helpDrawer = forgeHelpOpen
      ? `<div class="forge-help-box">
          <div class="forge-help-rules" style="border-top:0;margin-top:0;padding-top:0">
            • <b>Заточка:</b> усиливает надетое оружие (+1–+1 урона) и доспех (+1 защиты) до +3.<br>
            • <b>Перенос аффиксов:</b> донор уничтожается целиком, переносится только выбранный аффикс (макс. ${MAX_AFFIXES} разных аффикса на цели, цена растёт с каждым уже имеющимся).<br>
            • <b>Камни:</b> простые дают разный бонус в оружии и броне/реликвии; «Странные» — мощный бонус ценой штрафа в любом слоте. Лишние 3 простых камня можно переплавить в 1 «Странный» (${SMELT_COST.shards}🔩 + ${SMELT_COST.gold}🪙). Вынуть целым можно только с 🔧 Клещами ювелира.
          </div>
        </div>`
      : "";

    let body = "";

    if (forgeTab === "upgrade") {
      const upgCards = [];
      for (const h of s.party) {
        for (const slot of ["weapon", "armor"]) {
          const ref = h[slot];
          const it = getItem(ref);
          if (!it || ref === "none") continue;
          const eff = effectiveItem(ref);
          const cost = upgradeCost(ref);
          const rm = RARITIES[it.rarity || "common"];
          const canAfford = cost && shards >= cost.shards && gold >= cost.gold;
          const upgPreview =
            slot === "weapon" && eff?.dmg
              ? `урон ${eff.dmg[0]}–${eff.dmg[1]} → ${eff.dmg[0] + 1}–${eff.dmg[1] + 1}`
              : `защита ${eff?.def || 0} → ${(eff?.def || 0) + 1}`;
          const btn = cost
            ? `<button class="btn small" data-action="forge-upgrade" data-hero="${h.id}" data-slot="${slot}" ${canAfford ? "" : "disabled"}>⚒️ ${cost.shards}🔩 ${cost.gold}🪙</button>`
            : `<span class="forge-max">макс.</span>`;
          upgCards.push(`<div class="shop-item rarity-${it.rarity || "common"}">
            <span class="si-emoji">${it.emoji}</span>
            <div style="min-width:0">
              <div class="si-name" style="color:${rm.color}">${esc(it.name)}</div>
              <div class="si-sub">${h.emoji} ${esc(h.name)} · ${cost ? upgPreview : esc(itemDesc(it, false))}</div>
              ${socketPipsHtml(it)}
            </div>
            ${btn}
          </div>`);
        }
      }
      body = `<div class="forge-guide">Улучшайте надетое оружие и доспехи. Нужные осколки 🔩 добываются разбором лишних вещей во вкладке «🎒 Вещмешок».</div>
        <div class="shop-grid">${upgCards.join("")}</div>`;
    } else if (forgeTab === "affix") {
      if (forgeDonorIdx !== null && forgeAffixIdx !== null) {
        const donor = getItem(s.stash[forgeDonorIdx]);
        const af = donor.affixes[forgeAffixIdx];
        const targets = [];
        for (const h of s.party) {
          for (const slot of ["weapon", "armor", "trinket"]) {
            const ref = h[slot];
            const it = getItem(ref);
            if (!it || ref === "none") continue;
            if (!canTransferAffix(ref, af)) continue;
            const cost = transferCost(ref);
            const ok = shards >= cost.shards && gold >= cost.gold;
            const rm = RARITIES[it.rarity || "common"];
            targets.push(`<button class="pick-card" data-action="forge-apply-affix" data-hero="${h.id}" data-slot="${slot}" ${ok ? "" : "disabled"}>
              <div class="pc-name">${h.emoji} ${esc(h.name)} · <span style="color:${rm.color}">${it.emoji} ${esc(it.name)}</span></div>
              <div class="pc-sub">Аффиксов: ${it.affixes?.length || 0}/${MAX_AFFIXES} · цена: ${cost.shards}🔩 ${cost.gold}🪙</div>
            </button>`);
          }
        }
        body = `<div class="forge-transfer-box">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <b>Шаг 2: Перенести «${esc(af.prefix)}» (${esc(itemDesc(af.bonus, false))})</b>
            <button class="btn small" data-action="forge-cancel-affix">← Назад</button>
          </div>
          <div class="modal-sub" style="margin-bottom:8px">
            ⚠️ Донор <b>${esc(donor.name)}</b> будет уничтожен целиком. Выберите предмет цели:
          </div>
          ${targets.length ? `<div class="pick-row">${targets.join("")}</div>` : `<div class="bag-hint">Нет совместимых предметов без дубликата или со свободным местом (макс. ${MAX_AFFIXES} аффикса).</div>`}
        </div>`;
      } else {
        const donors = s.stash
          .map((ref, idx) => ({ it: getItem(ref), idx }))
          .filter(({ it }) => it?.affixes?.length > 0 && !it.locked);
        const donorHtml = donors.length
          ? `<div class="shop-grid">${donors
              .map(({ it, idx }) => {
                const rm = RARITIES[it.rarity || "common"];
                const afBtns = it.affixes
                  .map(
                    (af, ai) =>
                      `<button class="btn small" data-action="forge-pick-affix" data-idx="${idx}" data-af="${ai}" title="${esc(itemDesc(af.bonus, false))}">✨ ${esc(af.prefix)}</button>`,
                  )
                  .join("");
                return `<div class="shop-item forge-stash-item rarity-${it.rarity || "common"}">
                  <span class="si-emoji">${it.emoji}</span>
                  <div style="min-width:0">
                    <div class="si-name" style="color:${rm.color}">${esc(it.name)}</div>
                    <div class="si-sub">${slotLabel(it.slot)} · ${esc(itemDesc(it, false))}</div>
                    <div class="forge-af-row">${afBtns}</div>
                  </div>
                </div>`;
              })
              .join("")}</div>`
          : `<div class="bag-hint">В вещмешке нет доступных предметов с аффиксами (заблокированные 🔒 скрыты).</div>`;
        body = `<div class="forge-guide">Шаг 1: выберите аффикс на предмете-доноре из вещмешка (донор уничтожится при переносе).</div>
          ${donorHtml}`;
      }
    } else {
      let gemStep = "";
      if (forgeGemIdx !== null) {
        const g = GEMS[gems[forgeGemIdx]];
        const targets = [];
        for (const h of s.party) {
          for (const slot of ["weapon", "armor", "trinket"]) {
            const ref = h[slot];
            const it = getItem(ref);
            if (!it || ref === "none") continue;
            const sc = socketsForItem(it);
            const cur = it.gems?.length || 0;
            if (cur >= sc) continue;
            const bonus = gemBonusForSlot(g.id, slot);
            const rm = RARITIES[it.rarity || "common"];
            targets.push(`<button class="pick-card" data-action="forge-socket-gem" data-hero="${h.id}" data-slot="${slot}">
              <div class="pc-name">${h.emoji} ${esc(h.name)} · <span style="color:${rm.color}">${it.emoji} ${esc(it.name)}</span></div>
              <div class="pc-sub">Гнёзда: ${cur}/${sc} · эффект: ${esc(itemDesc({ ...bonus }, false))}</div>
            </button>`);
          }
        }
        gemStep = `<div class="forge-transfer-box" style="margin-bottom:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <b>Вставить ${g.emoji} ${esc(g.name)}</b>
            <button class="btn small" data-action="forge-cancel-gem">← Отмена</button>
          </div>
          ${targets.length ? `<div class="pick-row">${targets.join("")}</div>` : `<div class="bag-hint">Нет экипировки со свободными гнёздами (у обычных вещей нет гнёзд).</div>`}
        </div>`;
      } else {
        const gemListHtml = gems.length
          ? `<div class="shop-grid">${gems
              .map((gid, gi) => {
                const g = GEMS[gid];
                if (!g) return "";
                const desc = g.all
                  ? itemDesc({ ...g.all }, false)
                  : `⚔ ${itemDesc({ ...g.weapon }, false)} · 🛡 ${itemDesc({ ...g.other }, false)}`;
                return `<div class="shop-item${g.kind === "weird" ? " gem-weird" : ""}">
                  <span class="si-emoji">${g.emoji}</span>
                  <div style="min-width:0">
                    <div class="si-name">${esc(g.name)}${g.kind === "weird" ? ` <span class="gem-tag">Странный</span>` : ""}</div>
                    <div class="si-sub">${esc(desc)}</div>
                  </div>
                  <button class="btn small" data-action="forge-pick-gem" data-idx="${gi}">Вставить</button>
                </div>`;
              })
              .join("")}</div>`
          : `<div class="bag-hint">Камней в сумке нет — выбивайте их из врагов и сундуков.</div>`;
        gemStep = gemListHtml;
      }

      const socketedGearHtml = [];
      for (const h of s.party) {
        for (const slot of ["weapon", "armor", "trinket"]) {
          const ref = h[slot];
          const it = getItem(ref);
          if (!it || ref === "none" || !it.gems?.length) continue;
          const rm = RARITIES[it.rarity || "common"];
          const gemRows = it.gems
            .map((gid, gsi) => {
              const g = GEMS[gid];
              if (!g) return "";
              return `<div class="socket-pip">
                <span>${g.emoji} ${esc(g.name)}</span>
                <button class="btn small danger" data-action="forge-unsocket-break" data-hero="${h.id}" data-slot="${slot}" data-gidx="${gsi}" title="Вынуть и сломать камень (бесплатно)">💥</button>
                <button class="btn small" data-action="forge-unsocket-keep" data-hero="${h.id}" data-slot="${slot}" data-gidx="${gsi}" ${extractors > 0 ? "" : "disabled"} title="Вынуть целым (тратит 1 🔧 Клещи ювелира)">🔧</button>
              </div>`;
            })
            .join("");
          socketedGearHtml.push(`<div class="shop-item rarity-${it.rarity || "common"}" style="flex-direction:column;align-items:stretch">
            <div class="si-name" style="color:${rm.color}">${h.emoji} ${esc(h.name)}: ${it.emoji} ${esc(it.name)}</div>
            <div class="socket-row">${gemRows}</div>
          </div>`);
        }
      }

      const simpleIdxs = gems
        .map((gid, i) => (GEMS[gid]?.kind === "simple" ? i : -1))
        .filter((i) => i !== -1);
      const canSmeltAfford =
        shards >= SMELT_COST.shards && gold >= SMELT_COST.gold;
      let smeltBox = "";
      if (forgeGemIdx === null) {
        if (simpleIdxs.length < 3) {
          smeltBox = `<div class="bag-hint" style="margin-top:8px">⚗️ Переплавка: нужно минимум 3 простых камня (сейчас ${simpleIdxs.length}/3), + ${SMELT_COST.shards}🔩 и ${SMELT_COST.gold}🪙 → 1 случайный «Странный» камень.</div>`;
        } else {
          const pickChips = simpleIdxs
            .map((gi) => {
              const g = GEMS[gems[gi]];
              const picked = forgeSmeltPicks.includes(gi);
              return `<button class="btn small${picked ? " primary" : ""}" data-action="forge-smelt-toggle" data-idx="${gi}" title="Выбрать для переплавки">${g.emoji} ${esc(g.name)}</button>`;
            })
            .join("");
          smeltBox = `<div class="forge-transfer-box" style="margin-top:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <b>⚗️ Переплавка: 3 простых → 1 случайный «Странный» камень (${forgeSmeltPicks.length}/3)</b>
              <div style="display:flex;gap:6px">
                ${forgeSmeltPicks.length < 3 ? `<button class="btn small" data-action="forge-smelt-auto">Выбрать 3</button>` : ""}
                <button class="btn small primary" data-action="forge-smelt-run" ${forgeSmeltPicks.length === 3 && canSmeltAfford ? "" : "disabled"}>⚗️ ${SMELT_COST.shards}🔩 ${SMELT_COST.gold}🪙</button>
              </div>
            </div>
            <div class="forge-af-row">${pickChips}</div>
          </div>`;
        }
      }

      body = `<div class="forge-guide">Инкрустация в экипировку героев (бесплатно). Извлечение: 💥 сломать или 🔧 вынуть целым (клещей: <b>${extractors}🔧</b>).</div>
        ${gemStep}
        ${smeltBox}
        ${socketedGearHtml.length ? `<div class="modal-section"><h3>Вставленные камни</h3><div class="shop-grid">${socketedGearHtml.join("")}</div></div>` : ""}`;
    }

    return subTabs + helpDrawer + body;
  }

  function townHtml(s) {
    const cell = s.map.cells.get(s.townKey);
    const hasForge = ZONES[cell?.zone || 1]?.hasForge === true;
    if (!hasForge && townTab === "forge") townTab = "shop";
    if (s.party.length >= 3 && townTab === "recruit") townTab = "shop";
    const gold = s.gold;
    const shards = s.shards || 0;
    const shopItems = [];

    for (const [id, item] of Object.entries(CONSUMABLES)) {
      shopItems.push(`<div class="shop-item">
        <span class="si-emoji">${item.emoji}</span>
        <div><div class="si-name">${item.name}</div><div class="si-sub">${item.desc} · в сумке: ${s.bag[id] || 0}</div></div>
        <button class="btn small" data-action="buy-consumable" data-item="${id}" ${gold >= item.price ? "" : "disabled"}><span class="price">${item.price}🪙</span></button>
      </div>`);
    }

    ((cell && cell.shop) || []).forEach((ref, idx) => {
      const item = getItem(ref);
      if (!item) return;
      const rMeta = RARITIES[item.rarity || "common"];
      shopItems.push(`<div class="shop-item compareable rarity-${item.rarity || "common"}" data-compare-shop="${idx}">
        <span class="si-emoji">${item.emoji}</span>
        <div>
          <div class="si-name" style="color:${rMeta.color}">${esc(item.name)}</div>
          <div class="si-sub">${slotTag(item)} · ${esc(itemDesc(item, false))}</div>
          ${socketPipsHtml(item)}
        </div>
        <button class="btn small" data-action="buy-equip" data-idx="${idx}" ${gold >= item.price ? "" : "disabled"}><span class="price">${item.price}🪙</span></button>
      </div>`);
    });

    ((cell && cell.supportShop) || []).forEach((sgId, idx) => {
      const sg = SUPPORT_GEMS[sgId];
      if (!sg) return;
      const price = 45 + (sg.minZone || 1) * 20;
      shopItems.push(`<div class="shop-item rarity-rare">
        <span class="si-emoji">${sg.emoji}</span>
        <div style="min-width:0">
          <div class="si-name" style="color:#a98be8">${esc(sg.name)} <span class="bag-tag">поддержка</span></div>
          <div class="si-sub">${esc(sg.desc)}</div>
        </div>
        <button class="btn small" data-action="buy-support" data-idx="${idx}" ${gold >= price ? "" : "disabled"}><span class="price">${price}🪙</span></button>
      </div>`);
    });

    let equipPick = "";
    let pickItem = null;
    let pickAction = "equip-hero";
    if (townTab === "shop" && equipFor !== null) {
      pickItem = cell && cell.shop ? getItem(cell.shop[equipFor]) : null;
      if (pickItem) {
        equipPick = `<div class="town-pick-banner">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <b>🛒 Кому надеть «${esc(pickItem.name)}»?</b>
            <button class="btn small" data-action="equip-cancel">Отмена</button>
          </div>
          <div class="pick-row">${heroPickCardsHtml(s, pickItem, "equip-hero")}</div>
        </div>`;
      } else {
        equipFor = null;
      }
    } else if (townTab === "stash" && townEquipIdx !== null) {
      pickItem = getItem(s.stash[townEquipIdx]);
      pickAction = "town-stash-equip";
      if (!pickItem) townEquipIdx = null;
    }

    const downedCount = s.party.filter((h) => h.hp <= 0).length;
    const readyContracts = (s.contracts || []).filter((ct) =>
      canTurnInContract(ct, s.townKey),
    ).length;
    const hasOffer = !!(cell?.contract && !cell.contractTaken);
    const healerBadge = downedCount
      ? ` <span class="healer-alert">💔${downedCount}</span>`
      : readyContracts
        ? ` <span class="healer-ready">🎁</span>`
        : hasOffer
          ? ` <span class="healer-quest">📜</span>`
          : "";
    const tabBar = `<div class="town-tabs">
      <button class="btn small${townTab === "shop" ? " primary" : ""}" data-action="town-tab" data-tab="shop">🛒 Лавка</button>
      <button class="btn small${townTab === "healer" ? " primary" : ""}" data-action="town-tab" data-tab="healer">🌿 Лекарь${healerBadge}</button>
      <button class="btn small${townTab === "stash" ? " primary" : ""}" data-action="town-tab" data-tab="stash">🎒 Вещмешок (${s.stash.length})</button>
      ${s.party.length < 3 ? `<button class="btn small${townTab === "recruit" ? " primary" : ""}" data-action="town-tab" data-tab="recruit">🍺 Наём (${s.party.length}/3)</button>` : ""}
      ${hasForge ? `<button class="btn small${townTab === "forge" ? " primary" : ""}" data-action="town-tab" data-tab="forge">⚒️ Кузница</button>` : ""}
      ${hasForge ? `<span class="town-shards" title="Осколки для заточки и переноса аффиксов">🔩 ${shards}</span>` : ""}
    </div>`;

    let body = "";
    if (townTab === "forge") {
      body = forgeHtml(s);
    } else if (townTab === "healer") {
      body = healerHtml(s, cell);
    } else if (townTab === "stash") {
      body = townStashHtml(s, hasForge);
    } else if (townTab === "recruit") {
      const recruits = (cell?.recruits || []).map((rec, idx) => ({
        rec,
        idx,
      }));
      const cards = recruits
        .filter(({ rec }) => !s.party.some((h) => h.classId === rec.classId))
        .map(({ rec, idx }) => {
          const cls = CLASSES[rec.classId];
          const canHire = gold >= rec.cost && s.party.length < 3;
          const skTxt = (cls.skills || [])
            .map((sid) => `${SKILLS[sid].emoji} ${SKILLS[sid].name}`)
            .join(" · ");
          return `<div class="shop-item" style="flex-direction:column;align-items:stretch;gap:6px">
            <div style="display:flex;align-items:center;gap:9px">
              <span class="si-emoji">${cls.emoji}</span>
              <div style="min-width:0;flex:1">
                <div class="si-name">${esc(rec.name)} · <span class="tp-lvl">ур. ${rec.level}</span></div>
                <div class="si-sub">${cls.name} · ${cls.front ? "🛡️ Авангард" : "🎯 Тыл"}</div>
              </div>
              <button class="btn small primary" data-action="hire-recruit" data-idx="${idx}" ${canHire ? "" : "disabled"}>Нанять · ${rec.cost}🪙</button>
            </div>
            <div class="si-sub">${esc(cls.desc)}</div>
            <div class="si-sub" style="color:var(--ink)">${skTxt}</div>
          </div>`;
        })
        .join("");
      body = `<div class="forge-guide">В таверне города можно нанять свободных спутников других классов (максимум 3 героя в отряде).</div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : `<div class="bag-hint">Свободных наёмников в этом поселении больше нет — загляните в другой город.</div>`}`;
    } else {
      body = `${equipPick}<div class="shop-grid">${shopItems.join("")}</div>`;
    }

    const needRest = s.party.some(
      (h) =>
        h.hp > 0 &&
        (h.hp < h.maxHp || (h.focus ?? 0) < (h.maxFocus ?? 3) || h.injured),
    );
    const downedWarn = downedCount
      ? ` · <span class="town-downed-warn">💔 Есть павшие — обратитесь к 🌿 Лекарю!</span>`
      : "";
    return `<div class="town-layout">
      <div class="town-main">
        <div class="modal-title">🏰 ${esc(cell ? cell.name || "Город" : "Город")}</div>
        <div class="modal-sub">Золото: <b class="price">${gold}🪙</b>${hasForge ? ` · Осколки: <b class="forge-shards">${shards}🔩</b>` : ""}${downedWarn}</div>
        ${tabBar}
        ${body}
        <div class="modal-actions">
          <button class="btn" data-action="rest" ${gold >= 15 && needRest ? "" : "disabled"}>🛏️ Ночлег — 15🪙 (ОЗ и Фокус)</button>
          <button class="btn primary" data-action="leave-town">Покинуть город</button>
        </div>
      </div>
      <aside class="town-party">
        <div class="panel-title" style="margin-top:0">Отряд и экипировка</div>
        ${townPartyHtml(s, pickItem, pickAction)}
      </aside>
    </div>`;
  }

  function hideShopTip() {
    lastTipKey = null;
    if (els.shopTip) els.shopTip.classList.add("hidden");
    els.modalBox
      .querySelectorAll(".tp-equip.slot-highlight")
      .forEach((el) => el.classList.remove("slot-highlight"));
  }

  function showShopTip(card, clientX, clientY) {
    const s = game.state;
    const cell = s.map.cells.get(s.townKey);
    let ref = null;
    let tipKey = "";
    if (card.dataset.compareShop !== undefined) {
      const idx = Number(card.dataset.compareShop);
      ref = cell?.shop?.[idx];
      tipKey = "shop:" + idx;
    } else if (card.dataset.compareStash !== undefined) {
      const idx = Number(card.dataset.compareStash);
      ref = s.stash[idx];
      tipKey = "stash:" + idx;
    } else if (card.dataset.compareContract !== undefined) {
      const [cid, idxStr] = card.dataset.compareContract.split(":");
      const ct = (s.contracts || []).find((c) => c.id === cid);
      ref = ct?.rewardChoices?.[Number(idxStr)]?.item;
      tipKey = "ct:" + card.dataset.compareContract;
    }
    const item = getItem(ref);
    if (!item || !els.shopTip) {
      hideShopTip();
      return;
    }
    if (lastTipKey !== tipKey) {
      lastTipKey = tipKey;
      const rMeta = RARITIES[item.rarity || "common"];
      if (equipFor === null) {
        els.modalBox
          .querySelectorAll(".tp-equip.slot-highlight")
          .forEach((el) => el.classList.remove("slot-highlight"));
        els.modalBox
          .querySelectorAll(`.tp-equip[data-slot="${item.slot}"]`)
          .forEach((el) => el.classList.add("slot-highlight"));
      }
      const rows = s.party
        .map((h) => {
          const cur = getItem(h[item.slot]);
          const allowed = canHeroEquip(h, item);
          const diffs = compareItems(item, cur);
          const fitBadge =
            item.slot === "weapon" && item.stat
              ? allowed
                ? `<span class="cmp-fit ok">✓ профиль</span>`
                : `<span class="cmp-fit no">✕ не подходит</span>`
              : "";
          return `<div class="cmp-row${allowed ? "" : " unusable"}">
            <div class="cmp-hero">
              <span>${h.emoji} <b>${esc(h.name)}</b></span>
              ${fitBadge}
              <span class="cmp-cur">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}</span>
            </div>
            <div class="cmp-chips">${allowed ? formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса ${esc(CLASSES[h.classId].name)}</span>`}</div>
          </div>`;
        })
        .join("");

      els.shopTip.innerHTML = `<div class="st-head">
          <span class="st-emoji">${item.emoji}</span>
          <div>
            <div class="st-name" style="color:${rMeta.color}">${esc(item.name)}</div>
            <div class="st-sub">${rMeta.name} · ${slotTag(item)} · ${esc(itemDesc(item))}</div>
          </div>
        </div>
        <div class="st-list">${rows}</div>`;
    }

    els.shopTip.classList.remove("hidden");
    const r = els.shopTip.getBoundingClientRect();
    let x = clientX + 18;
    let y = clientY + 14;
    if (x + r.width > window.innerWidth - 10) x = clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 10)
      y = window.innerHeight - r.height - 10;
    els.shopTip.style.left = Math.max(8, x) + "px";
    els.shopTip.style.top = Math.max(8, y) + "px";
  }

  // ---------- финал ----------
  function endHtml(s, won) {
    const title = won
      ? '<div class="modal-title victory-title">👑 Победа!</div><div class="modal-sub" style="text-align:center">Лич-Король повержен, тьма рассеялась. Барды уже слагают баллады о вашем отряде.</div>'
      : '<div class="modal-title defeat-title">💀 Поражение</div><div class="modal-sub" style="text-align:center">Отряд пал, и тьма накрыла королевство. Но у бардов есть и другие баллады — попробуйте снова.</div>';
    const stats = `<div class="end-stats">
      <div class="end-stat"><b>${s.turn}</b><span>ходов</span></div>
      <div class="end-stat"><b>${s.stats.kills}</b><span>врагов</span></div>
      <div class="end-stat"><b>${s.stats.steps}</b><span>шагов</span></div>
      <div class="end-stat"><b>${s.stats.events}</b><span>испытаний</span></div>
      <div class="end-stat"><b>${s.gold}</b><span>золота</span></div>
    </div>`;
    return `${title}${stats}
      <div class="modal-sub" style="text-align:center;margin-top:10px">Мир: «${esc(s.seed)}»</div>
      <div class="modal-actions" style="justify-content:center">
        ${won ? "" : '<button class="btn" data-action="load">📂 Загрузить сохранение</button>'}
        <button class="btn primary big" data-action="new-game">⚔️ Новый поход</button>
      </div>`;
  }

  // ---------- локальные модалки ----------
  function openLocal(name, html) {
    localModal = name;
    showModal(html);
  }
  function closeLocal() {
    if (localModal === "help" && returnToNewGame) {
      returnToNewGame = false;
      openLocal("newgame", newGameHtml());
      return;
    }
    localModal = null;
    lootState = null;
    equipFor = null;
    hideModal();
    refresh();
  }

  function openLoot(loot) {
    const r = loot.rewards;
    const foundItems = [...(r.items || [])];
    if (loot.chest && loot.chest.item) foundItems.push(loot.chest.item);
    if (foundItems.length) sfx.loot();
    else sfx.gold();
    lootState = {
      loot,
      entries: foundItems.map((it) => ({
        item: it,
        equippedTo: null,
        replacedItem: null,
        keptInBag: false,
      })),
    };
    renderLootModal(true);
  }

  function renderLootModal(animate = false) {
    if (!lootState) return;
    const s = game.state;
    const { loot, entries } = lootState;
    const r = loot.rewards;
    const lines = [
      `🏆 Победа в бою!`,
      `+${r.gold} золота, +${r.xp} опыта каждому герою.`,
    ];
    if (r.drop)
      lines.push(
        `Найден расходник: ${CONSUMABLES[r.drop].emoji} ${CONSUMABLES[r.drop].name}.`,
      );
    if (r.gem && GEMS[r.gem]) {
      const g = GEMS[r.gem];
      lines.push(
        `💎 Найден камень: ${g.emoji} ${g.name}${g.kind === "weird" ? " (Странный!)" : ""}.`,
      );
    }
    if (r.supportGem && SUPPORT_GEMS[r.supportGem]) {
      const sg = SUPPORT_GEMS[r.supportGem];
      lines.push(`💠 Камень поддержки: ${sg.emoji} ${sg.name} (${sg.desc})`);
    }
    if (r.shards > 0) {
      lines.push(`🔩 Получены осколки за опасный отряд: +${r.shards}.`);
    }
    if (loot.chest) {
      lines.push(
        `🎁 Сундук подземелья: +${loot.chest.gold} золота, +${loot.chest.shards || 0}🔩, ${loot.chest.potions}× зелье, ${CONSUMABLES[loot.chest.bonusDrop].emoji} ${CONSUMABLES[loot.chest.bonusDrop].name}, +${loot.chest.xp} опыта.`,
      );
      if (loot.chest.gem && GEMS[loot.chest.gem]) {
        const g = GEMS[loot.chest.gem];
        lines.push(
          `💎 Камень из сундука: ${g.emoji} ${g.name}${g.kind === "weird" ? " (Странный!)" : ""}.`,
        );
      }
      if (loot.chest.supportGem && SUPPORT_GEMS[loot.chest.supportGem]) {
        const sg = SUPPORT_GEMS[loot.chest.supportGem];
        lines.push(
          `💠 Поддержка из сундука: ${sg.emoji} ${sg.name} (${sg.desc})`,
        );
      }
    }
    if (loot.dungeonBonus) {
      const db = loot.dungeonBonus;
      lines.push(
        db.lichDelayGain > 0
          ? `🕯️ Ритуал сорван: −${db.threatDrop} 💀 Угрозы, призыв Лича отложен на +${db.lichDelayGain} х., +1 ⚡ живым.`
          : `🕯️ Маяк разрушен: −${db.threatDrop} 💀 Угрозы, Лич ослаблен (−15% ОЗ в Цитадели), +1 ⚡ живым.`,
      );
    }

    const itemsHtml = entries
      .map((entry, idx) => {
        const it = entry.item;
        const rm = RARITIES[it.rarity || "common"];
        const animCls = animate ? " loot-anim" : "";

        if (entry.equippedTo) {
          const hero = s.party.find((h) => h.id === entry.equippedTo);
          const swapNote = entry.replacedItem
            ? ` · ${entry.replacedItem.emoji} ${esc(entry.replacedItem.name)} убрано в сумку`
            : "";
          return `<div class="loot-card resolved rarity-${it.rarity || "common"}${animCls}">
            <div class="loot-card-head">
              <span class="si-emoji">${it.emoji}</span>
              <div>
                <div class="si-name" style="color:${rm.color}">${esc(it.name)} (${rm.name})</div>
                <div class="si-sub loot-done">✅ Надето на ${hero ? `${hero.emoji} ${esc(hero.name)}` : "героя"}${swapNote}</div>
              </div>
            </div>
          </div>`;
        }

        if (entry.keptInBag) {
          return `<div class="loot-card resolved rarity-${it.rarity || "common"}${animCls}">
            <div class="loot-card-head">
              <span class="si-emoji">${it.emoji}</span>
              <div>
                <div class="si-name" style="color:${rm.color}">${esc(it.name)} (${rm.name})</div>
                <div class="si-sub loot-done">🎒 Оставлено в сумке</div>
              </div>
            </div>
          </div>`;
        }

        const heroCards = s.party
          .map((h) => {
            const cur = getItem(h[it.slot]);
            const allowed = canHeroEquip(h, it);
            const diffs = compareItems(it, cur);
            const fitBadge =
              it.slot === "weapon" && it.stat
                ? allowed
                  ? `<span class="cmp-fit ok">✓ профиль</span>`
                  : `<span class="cmp-fit no">✕ не подходит</span>`
                : "";
            return `<button class="pick-card loot-hero-pick" data-action="loot-equip" data-loot-idx="${idx}" data-hero="${h.id}" ${allowed ? "" : "disabled"}>
              <div class="cmp-hero">
                <span>${h.emoji} <b>${esc(h.name)}</b></span>
                ${fitBadge}
              </div>
              <div class="pc-sub">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}</div>
              <div class="cmp-chips">${allowed ? formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса</span>`}</div>
              <div class="loot-pick-cta${allowed ? "" : " blocked"}">${allowed ? "👕 Надеть" : "🔒 Не подходит"}</div>
            </button>`;
          })
          .join("");

        return `<div class="loot-card rarity-${it.rarity || "common"}${animCls}">
          <div class="loot-card-head">
            <span class="si-emoji">${it.emoji}</span>
            <div>
              <div class="si-name" style="color:${rm.color}">${esc(it.name)} (${rm.name})</div>
              <div class="si-sub">${slotTag(it)} · ${esc(itemDesc(it, false))}</div>
              ${socketPipsHtml(it)}
            </div>
            <button class="btn small" data-action="loot-keep" data-loot-idx="${idx}" style="margin-left:auto">🎒 В сумку</button>
          </div>
          <div class="pick-row loot-cmp-row">${heroCards}</div>
        </div>`;
      })
      .join("");

    const totalGold = r.gold + (loot.chest ? loot.chest.gold : 0);
    const totalXp = r.xp + (loot.chest ? loot.chest.xp : 0);
    openLocal(
      "loot",
      `<div class="modal-title">🏆 Трофеи</div>
      <div class="outcome-text">${lines.map(esc).join("<br>")}</div>
      <div class="end-stats" style="margin-top:10px">
        <div class="end-stat${animate ? " loot-anim" : ""}"><b id="loot-gold">${animate ? 0 : totalGold + "🪙"}</b><span>золота</span></div>
        <div class="end-stat${animate ? " loot-anim" : ""}"><b id="loot-xp">${animate ? 0 : totalXp}</b><span>опыта каждому</span></div>
      </div>
      ${itemsHtml}
      <div class="modal-actions"><button class="btn primary big" data-action="close-local">Продолжить</button></div>`,
    );

    if (animate) {
      tweenNumber(
        document.getElementById("loot-gold"),
        0,
        totalGold,
        "🪙",
        650,
      );
      tweenNumber(document.getElementById("loot-xp"), 0, totalXp, "", 650);
      animateStagger(els.modalBox.querySelectorAll(".loot-anim"), 20);
    }
  }

  function helpHtml() {
    const tabs = [
      ["explore", "🗺️ Поход и зоны"],
      ["combat", "⚔️ Бой 2×4 и Фокус"],
      ["craft", "⚒️ Кузница и камни"],
      ["controls", "⌨️ Управление"],
    ];
    const tabBar = `<div class="help-tabs">${tabs
      .map(
        ([id, label]) =>
          `<button class="btn small${helpTab === id ? " primary" : ""}" data-action="help-tab" data-tab="${id}">${label}</button>`,
      )
      .join("")}</div>`;

    let body = "";
    if (helpTab === "explore") {
      body = `<ul class="help-list">
        <li><b>Цель:</b> дойти до Цитадели 👑 (компас на краю карты подскажет направление) и одолеть Лича-Короля. На ходу <b>${BOSS_WARN_TURN}</b> он пробуждается — счётчик виден в шапке.</li>
        <li><b>Движение:</b> 4 ОД на ход. Равнина/лес — 1 ОД, горы/топи — 2 ОД, вода непроходима. За <b>1 Фокус ⚡</b> можно взять +1 ОД прямо с карточки героя.</li>
        <li><b>4 зоны мира:</b> Пограничье (Ур. 1) → Осенние земли (Ур. 2, появляются Кузницы) → Проклятые земли (Ур. 3) → Морозный предел (Ур. 4, Цитадель Лича).</li>
        <li><b>День и ночь:</b> 1 ход = 3 часа. Ночью (20:00–05:00) обзор падает до <b>1 гекса</b>, а нежить получает +2 к урону, +1 к скорости и дальше чует отряд.</li>
        <li><b>Погода:</b> меняется каждые 1–3 хода. <b>Сильный дождь</b> удорожает влажные низины (+1 ОД) и гасит природный огонь на открытом поле боя; <b>Туман</b> снижает обзор на 1 гекс (минимум 1); <b>Снегопад</b> и <b>лёгкий дождь</b> — атмосферные.</li>
        <li><b>Странствующие отряды:</b> враги ходят по карте и оценивают свою силу против вашей. <b>Зелёное кольцо</b> — слабее (убегают, простой лут), <b>жёлтое</b> — равны, <b>красное</b> — опаснее (преследуют, но дают +40% золота, осколки и повышенный шанс редкого лута и камня).</li>
        <li><b>Точки на карте:</b> 🏰 <b>Город</b> (лавка, ночлег, 🌿 Лекарь с лечением и поручениями, в 2–3 зоне Кузница), 💀 <b>Подземелье</b> (стражи и сундук), 🗿 <b>Святилище</b> (+1 к статам и полный Фокус), 📜 <b>Камень знаний</b> (опыт). Пройденные места отмечены <b>✓</b>.</li>
        <li><b>Привал в пути:</b> ⛺ <b>Походный шатёр</b> (продаётся в городе) тратит ход (≥2 ОД), поднимает павших героев и восстанавливает часть ОЗ и +1 ⚡ прямо на карте.</li>
        <li><b>Кубики судьбы:</b> 5×d6, порог успеха зависит от характеристики. Фокус ⚡ гарантирует успехи ещё до броска.</li>
      </ul>`;
    } else if (helpTab === "combat") {
      body = `<ul class="help-list">
        <li><b>Строй 2×4 и прикрытие:</b> боец в <b>Авангарде</b> прикрывает союзника в <b>Тылу</b> той же линии (<b>−35%</b> урона, или <b>−50%</b> в защите / у Рыцаря / с защитой ≥ 2).</li>
        <li><b>Намерения врагов:</b> над каждым врагом показан его следующий шаг (удар, мощный удар, атака по всем, блок или переход).</li>
        <li><b>Тактические клетки:</b> 🌿 <b>Заросли</b> (+15% уклонения, горят от Бомбы и Молнии), 🔥 <b>Пожар</b> (урон каждый ход и при входе, тушится Стужей), 🫧 <b>Трясина</b> (−15% укл., +25% от Молнии, ослабляет врага), ⛰️ <b>Уступ</b> (+10% точн., +1 защ.), 🪨 <b>Камни</b> (урон при сдвиге), ✨ <b>Руна</b> (+15% крита, +1 урона).</li>
        <li><b>Приёмы и сдвиги:</b> Таран толкает врага в тыл (или сталкивает двоих с оглушением), Гарпун вытаскивает цель из тыла, Оплот ставит Рыцаря перед раненым союзником.</li>
        <li><b>Фокус ⚡ в бою:</b> усиливает атаку/приём (+25% точн., +15% крита, +2 пробития), лечит больше в Оплоте или превращает <b>Шаг</b> в свободный <b>Рывок</b> без траты хода. Восстанавливается ночлегом и святилищами.</li>
      </ul>`;
    } else if (helpTab === "craft") {
      body = `<ul class="help-list">
        <li><b>Трофеи и редкость:</b> у вещей от Обычной до Легендарной бывает до 2 процедурных аффиксов и от 0 до 4 гнёзд под камни.</li>
        <li><b>Кузница ⚒️ (города Зоны 2 и 3):</b>
          <br>— <b>Разбор ♻️:</b> превращает ненужные трофеи из мешка в осколки 🔩.
          <br>— <b>Заточка:</b> усиливает надетое оружие (+1–+1 урона) и доспех (+1 защиты) до +3.
          <br>— <b>Перенос аффиксов ✨:</b> переносит 1 выбранный аффикс с вещи-донора (донор уничтожается, на цели не более 3 разных аффиксов).</li>
        <li><b>Камни инкрустации 💎:</b>
          <br>— <b>Простые:</b> дают один бонус в оружии и другой в броне/реликвии.
          <br>— <b>«Странные» (Зона 2–3):</b> мощный эффект ценой штрафа, работает в любом слоте.</li>
        <li><b>Извлечение камней:</b> вынуть камень можно бесплатно со сломом (💥) или целым при наличии 🔧 <b>Клещей ювелира</b>.</li>
      </ul>`;
    } else {
      body = `<ul class="help-list">
        <li><b>Карта:</b> клик — путь до гекса; кнопка внизу карты — войти в город или активировать текущую клетку; перетаскивание — панорама; колесо — масштаб; <b>⌖</b> — к отряду.</li>
        <li><b>Бой:</b> клик по врагу — выбрать цель (повторный клик — быстрая атака), <kbd>Tab</kbd> — сменить цель, <kbd>1</kbd> — атака, <kbd>2</kbd> <kbd>3</kbd> — приёмы, <kbd>4</kbd> — шаг/рывок, <kbd>5</kbd> — защита, <kbd>F</kbd> — Фокус, <kbd>Esc</kbd> — отмена.</li>
        <li><b>Общее:</b> <kbd>Space</kbd> — конец хода (или пропуск броска кубиков), <kbd>H</kbd> — эта справка, <kbd>Esc</kbd> — закрыть окно.</li>
        <li><b>Сохранение:</b> кнопка 💾 доступна во время путешествия (хранится в браузере).</li>
      </ul>`;
    }

    return `<div class="modal-title">📖 Правила похода</div>
      ${tabBar}
      ${body}
      <div class="modal-actions"><button class="btn primary" data-action="close-local">В путь!</button></div>`;
  }

  function newGameHtml() {
    let hasSave = false;
    try {
      hasSave = !!localStorage.getItem(SAVE_KEY);
    } catch {
      hasSave = false;
    }

    const classCards = Object.entries(CLASSES)
      .map(([cid, cls]) => {
        const picked = pickedClasses.includes(cid);
        const wStats = (cls.weaponStats || [cls.primary])
          .map((st) => `${STAT_META[st].icon}${STAT_META[st].name}`)
          .join("/");
        const skText = (cls.skills || [])
          .map((sid) => `${SKILLS[sid].emoji} ${SKILLS[sid].name}`)
          .join(" · ");
        return `<button class="pick-card class-pick${picked ? " selected" : ""}" data-action="toggle-class" data-class="${cid}">
          <div class="cp-head">
            <span class="cp-emoji">${cls.emoji}</span>
            <div>
              <div class="pc-name">${esc(cls.name)}</div>
              <div class="cp-role">${cls.front ? "🛡️ Авангард" : "🎯 Тыл"} · ❤️ ${cls.hp}</div>
            </div>
            ${picked ? `<span class="cp-check">✓</span>` : ""}
          </div>
          <div class="pc-sub">${esc(cls.desc)}</div>
          <div class="pc-sub">Оружие: ${wStats}</div>
          <div class="pc-sub" style="color:var(--ink)">${skText}</div>
        </button>`;
      })
      .join("");

    return `<div class="modal-title">⚔️ Новый поход</div>
      <div class="modal-sub">Соберите отряд из <b>1–3 героев</b> и задайте сид мира (один сид — одна карта; остальных можно нанять в городах).</div>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="seed-input" type="text" value="${esc(newGameSeed)}" maxlength="40"
          style="flex:1;background:#10141d;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:9px 12px;font-size:14px">
        <button class="btn" data-action="random-seed" title="Случайный сид">🎲</button>
      </div>
      <div class="modal-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px">
          <h3 style="margin:0">Отряд (${pickedClasses.length}/3)</h3>
          <button class="btn small" data-action="random-party">🎲 Случайный состав</button>
        </div>
        <div class="class-pick-grid">${classCards}</div>
      </div>
      <div class="modal-actions">
        ${newGameInitial && hasSave ? `<button class="btn" data-action="load">📂 Загрузить сохранение</button>` : ""}
        ${newGameInitial ? `<button class="btn" data-action="help">❓ Правила</button>` : `<button class="btn" data-action="close-local">Отмена</button>`}
        <button class="btn primary big" data-action="restart-seed" ${pickedClasses.length >= 1 && pickedClasses.length <= 3 ? "" : "disabled"}>⚔️ Начать поход</button>
      </div>`;
  }

  function potionHtml(s) {
    const item = CONSUMABLES[potionItem];
    const isFocus = item.kind === "focus";
    const cards = s.party
      .map((h) => {
        const full = isFocus
          ? (h.focus ?? 0) >= (h.maxFocus ?? 3)
          : h.hp >= h.maxHp;
        return `<button class="pick-card" data-action="potion-hero" data-hero="${h.id}" ${h.hp <= 0 || full ? "disabled" : ""}>
      <div class="pc-big">${h.emoji}</div><div class="pc-name">${esc(h.name)}</div>
      <div class="pc-sub">${isFocus ? `Фокус: ${h.focus ?? 0}/${h.maxFocus ?? 3} ⚡` : `ОЗ: ${h.hp}/${h.maxHp}`}${h.hp <= 0 ? " · без сознания" : ""}</div></button>`;
      })
      .join("");
    const prompt = isFocus
      ? `Кому восстановить Фокус (+${item.focus} ⚡)?`
      : `Кого вылечить (+${item.heal} ОЗ)?`;
    return `<div class="modal-title">${item.emoji} ${item.name}</div>
      <div class="modal-sub">${prompt} В сумке: ${s.bag[potionItem] || 0}.</div>
      <div class="pick-row">${cards}</div>
      <div class="modal-actions"><button class="btn" data-action="close-local">Отмена</button></div>`;
  }

  const TAG_LABELS = {
    melee: "Ближний бой",
    ranged: "Дальний бой",
    attack: "Атака",
    magic: "Магия",
    shift: "Сдвиг",
    debuff: "Ослабление",
    cold: "Холод",
    lightning: "Молния",
    fire: "Огонь",
    holy: "Свет",
    necrotic: "Некротика",
    heal: "Лечение",
    guard: "Защита",
    summon: "Призыв",
    ignore_def: "Игнор брони",
    ignore_cover: "Игнор прикрытия",
  };

  function supportsModalHtml(s, heroId) {
    const hero = s.party.find((h) => h.id === heroId) || s.party[0];
    if (!hero) return "";
    supHeroId = hero.id;

    const bagSups = s.supportGems || [];
    if (supGemIdx !== null && !SUPPORT_GEMS[bagSups[supGemIdx]]) {
      supGemIdx = null;
    }
    const pickedGemId = supGemIdx !== null ? bagSups[supGemIdx] : null;
    const pickedGem = pickedGemId ? SUPPORT_GEMS[pickedGemId] : null;

    const gemsHtml = bagSups.length
      ? `<div class="pick-row">${bagSups
          .map((sgId, idx) => {
            const sg = SUPPORT_GEMS[sgId];
            if (!sg) return "";
            const sel = idx === supGemIdx;
            return `<button class="pick-card${sel ? " selected" : ""}" data-action="pick-support-gem" data-idx="${idx}" style="min-width:210px">
              <div class="pc-name">${sg.emoji} ${esc(sg.name)}${sel ? ` <span class="bag-tag" style="color:var(--gold-bright)">выбран</span>` : ""}</div>
              <div class="pc-sub">${esc(sg.desc)}</div>
            </button>`;
          })
          .join("")}</div>`
      : `<div class="bag-hint">В сумке нет свободных камней поддержки.</div>`;

    const heroTabs = s.party
      .map((h) => {
        const hasFit =
          pickedGemId &&
          (CLASSES[h.classId]?.skills || []).some((sid) =>
            canSocketSupport(h, sid, pickedGemId),
          );
        const dim = pickedGemId && !hasFit ? ` style="opacity:0.55"` : "";
        return `<button class="btn small${h.id === hero.id ? " primary" : ""}" data-action="pick-support-hero" data-hero="${h.id}"${dim}>${h.emoji} ${esc(h.name)} (${h.level} ур.)${hasFit ? " ✓" : ""}</button>`;
      })
      .join("");

    const maxSup = supportSlotsForHero(hero);
    const heroSkills = CLASSES[hero.classId]?.skills || [];
    const skillCards = heroSkills
      .map((sid) => {
        const sk = SKILLS[sid];
        const sups = getSkillSupports(hero, sid);
        const tagTxt = (sk.tags || [])
          .map((t) => TAG_LABELS[t] || t)
          .join(" · ");
        const slotsHtml = Array.from({ length: maxSup }, (_, i) => {
          const sgId = sups[i];
          const sg = sgId ? SUPPORT_GEMS[sgId] : null;
          if (sg) {
            return `<div class="socket-pip">
              <span>${sg.emoji} <b>${esc(sg.name)}</b> — ${esc(sg.desc)}</span>
              <button class="btn small" data-action="unsocket-support" data-hero="${hero.id}" data-skill="${sid}" data-slot="${i}" title="Вынуть обратно в сумку">✕</button>
            </div>`;
          }
          return `<div class="socket-pip" style="color:var(--muted)">◇ Свободный слот поддержки</div>`;
        }).join("");

        let cardCls = "";
        let actionRow = "";
        if (pickedGemId) {
          const ok = canSocketSupport(hero, sid, pickedGemId);
          const compat = isSupportCompatible(sid, pickedGemId);
          if (ok) {
            cardCls = " sup-fit";
            actionRow = `<div style="margin-top:8px"><button class="btn small primary" style="width:100%" data-action="socket-support" data-skill="${sid}">💠 Вставить «${esc(pickedGem.name)}»</button></div>`;
          } else {
            cardCls = " sup-unfit";
            const reason = !compat
              ? "не подходит по тегам"
              : sups.includes(pickedGemId)
                ? "уже стоит в этом навыке"
                : "нет свободных слотов";
            actionRow = `<div style="margin-top:8px;font-size:11.5px;color:#e68a82">🔒 ${reason}</div>`;
          }
        }

        return `<div class="pick-card${cardCls}" style="cursor:default">
          <div class="pc-name">${sk.emoji} ${esc(sk.name)} <span style="font-size:11px;color:var(--muted)">(${sups.length}/${maxSup})</span></div>
          <div class="pc-sub" style="color:#9ec5eb">${esc(tagTxt)}</div>
          <div class="pc-sub">${esc(sk.desc)}</div>
          <div class="socket-row">${slotsHtml}</div>
          ${actionRow}
        </div>`;
      })
      .join("");

    return `<div class="modal-title">💠 Навыки и поддержка</div>
      <div class="modal-sub">Выберите камень поддержки вверху — подходящие навыки героев подсветятся ниже (2-й слот на <b>10-м уровне</b>).</div>
      <div class="modal-section" style="margin-top:6px">
        <h3>1. Камни поддержки в сумке (${bagSups.length})</h3>
        ${gemsHtml}
      </div>
      <div class="modal-section">
        <h3>2. Навыки отряда</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${heroTabs}</div>
        <div class="pick-row">${skillCards}</div>
      </div>
      <div class="modal-actions"><button class="btn primary" data-action="close-local">Готово</button></div>`;
  }

  function stashModalHtml(s, idx) {
    const item = getItem(s.stash[idx]);
    if (!item) return "";
    const rMeta = RARITIES[item.rarity || "common"];

    const cards = s.party
      .map((h) => {
        const cur = getItem(h[item.slot]);
        const allowed = canHeroEquip(h, item);

        // Сравниваем найденный предмет с текущей экипировкой героя
        const diffs = compareItems(item, cur);

        // Для оружия показываем, подходит ли оно под класс
        const fitBadge =
          item.slot === "weapon" && item.stat
            ? allowed
              ? `<span class="cmp-fit ok">✓ профиль</span>`
              : `<span class="cmp-fit no">✕ не подходит</span>`
            : "";

        return `<button class="pick-card loot-hero-pick"
        data-action="stash-equip"
        data-idx="${idx}"
        data-hero="${h.id}"
        ${allowed ? "" : "disabled"}>

        <div class="cmp-hero">
          <span>${h.emoji} <b>${esc(h.name)}</b></span>
          ${fitBadge}
        </div>

        <div class="pc-sub">
          Сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}
        </div>

        <div class="cmp-chips">
          ${allowed ? formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса</span>`}
        </div>

        <div class="loot-pick-cta${allowed ? "" : " blocked"}">${allowed ? "👕 Надеть" : "🔒 Не подходит"}</div>
      </button>`;
      })
      .join("");

    return `<div class="modal-title" style="color:${rMeta.color}">
      ${item.locked ? "🔒 " : ""}${item.emoji} ${esc(item.name)}
    </div>

    <div class="modal-sub">
      ${rMeta.name} · ${slotTag(item)}
      <br>
      ${esc(itemDesc(item, false))}
      ${socketPipsHtml(item)}
    </div>

    <div class="modal-section">
      <h3>Сравнение с экипировкой героев</h3>
      <div class="pick-row">${cards}</div>
    </div>

    <div class="modal-actions">
      <button class="btn${item.locked ? " primary" : ""}"
        data-action="stash-lock"
        data-idx="${idx}"
        title="Защитить от случайной продажи, разбора и выбрасывания">${item.locked ? "🔒 Заблокирован" : "🔓 Заблокировать"}</button>

      <button class="btn danger"
        data-action="stash-drop"
        data-idx="${idx}"
        ${item.locked ? "disabled" : ""}
        title="${item.locked ? "Сначала снимите замок 🔒" : "Выбросить предмет"}">Выбросить</button>

      <button class="btn"
        data-action="close-local">Закрыть</button>
    </div>`;
  }

  // ---------- подсказка карты ----------
  function tileTip(key, mx, my) {
    if (
      !key ||
      !els.modalRoot.classList.contains("hidden") ||
      !els.battleRoot.classList.contains("hidden")
    ) {
      els.tip.classList.add("hidden");
      return;
    }
    const s = game.state;
    const cell = s.map.cells.get(key);
    if (!cell) {
      els.tip.classList.add("hidden");
      return;
    }
    let html;
    if (!cell.seen) {
      html = `<div class="tip-title">Неизведанные земли</div><div class="tip-sub">Что там — узнает лишь разведка.</div>`;
    } else {
      const t = TERRAINS[cell.terrain] || {
        name: "Неизвестная земля",
        cost: 1,
      };
      const passable = Number.isFinite(t.cost);
      const reach = game.getReachable().get(key);
      const parts = [
        `<div class="tip-title">${cell.poi ? POI_META[cell.poi].emoji + " " + (cell.name || POI_META[cell.poi].name) : t.name}</div>`,
      ];
      if (passable) {
        const zc = ZONES[cell.zone || 1];
        if (zc?.tip)
          parts.push(
            `<div class="tip-zone" style="--zone-color:${esc(zc.tip.color || "#9ad182")}">${zc.tip.label}</div>`,
          );
      }
      if (cell.poi)
        parts.push(
          `<div class="tip-sub">${POI_META[cell.poi].desc}${cell.used ? " (уже использовано)" : ""}</div>`,
        );
      const targetCt = (s.contracts || []).find(
        (ct) => !ct.ready && ct.targetKey === key,
      );
      if (targetCt) {
        parts.push(
          `<div class="tip-sub" style="color:var(--gold-bright)">📜 Цель поручения: «${esc(targetCt.title)}»</div>`,
        );
      }
      const patrol =
        hexDist(cell.q, cell.r, s.pos.q, s.pos.r) <= visionRadius(s)
          ? patrolAt(s, cell.q, cell.r)
          : null;
      if (patrol) {
        const mood = patrolMood(s, patrol);
        const rTier = rewardTierForMood(mood);
        const moodText =
          mood === "chase"
            ? "⚠️ Опаснее отряда — преследует"
            : mood === "flee"
              ? "🏃 Слабее отряда — попытается скрыться"
              : "⚔️ Равные силы — патрулирует";
        const rewText =
          rTier === "high"
            ? "🎁 Богатый трофей (+40%🪙, осколки, шанс редкого лута и камня)"
            : rTier === "low"
              ? "🎁 Простая добыча"
              : "🎁 Обычная добыча";
        parts.push(
          `<div class="tip-patrol ${mood}"><b>${patrol.emoji} ${esc(patrol.name)}</b> (${patrol.enemies.length} вр.)<br>${moodText}<br><span class="tip-patrol-rew">${rewText}</span></div>`,
        );
      }
      if (passable) {
        const moveCost = getMovementCost(s, cell);
        const wDelta = moveCost - t.cost;
        const wNote = wDelta > 0 ? ` (🌧️ +${wDelta})` : "";
        parts.push(
          `<div class="tip-sub">${t.name} · цена: ${moveCost} ОД${wNote}${reach ? ` · дойти за ${reach.cost} ОД` : ""}</div>`,
        );
      } else {
        parts.push(
          `<div class="tip-sub">${cell.terrain === "water" ? "Непроходимо" : `${t.name} · непроходимо`}</div>`,
        );
      }
      html = parts.join("");
    }
    els.tip.innerHTML = html;
    els.tip.classList.remove("hidden");
    const wrapRect = els.mapWrap.getBoundingClientRect();
    const tipRect = els.tip.getBoundingClientRect();
    let x = mx + 16,
      y = my + 16;
    if (x + tipRect.width > wrapRect.width - 8) x = mx - tipRect.width - 12;
    if (y + tipRect.height > wrapRect.height - 8) y = my - tipRect.height - 12;
    els.tip.style.left = Math.max(4, x) + "px";
    els.tip.style.top = Math.max(4, y) + "px";
  }

  // ---------- тост ----------
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2600);
  }

  function afterStateSwap() {
    localModal = null;
    newGameInitial = false;
    returnToNewGame = false;
    lootState = null;
    diceAnimating = false;
    selectedTarget = null;
    moveMode = false;
    focusMode = false;
    eventHeroId = null;
    eventFocus = 0;
    shrineHeroId = null;
    equipFor = null;
    townEquipIdx = null;
    claimContractId = null;
    townTab = "shop";
    forgeTab = "upgrade";
    forgeHelpOpen = false;
    forgeDonorIdx = null;
    forgeAffixIdx = null;
    forgeGemIdx = null;
    forgeSmeltPicks = [];
    lastEventRef = null;
    lastCombatRef = null;
    lastGridSig = "";
    shownGold = null;
    const cell = game.state.map.cells.get(
      hexKey(game.state.pos.q, game.state.pos.r),
    );
    exploreTrack = zoneExploreTrack(cell?.zone || 1);
    hide3dDice();
    if (stopBattleShader) {
      stopBattleShader();
      stopBattleShader = null;
    }
    els.battleRoot.classList.add("hidden");
    els.battleRoot.innerHTML = "";
    hideModal();
    if (view.renderer) view.renderer.centerOnParty();
  }

  function positionShopTip(clientX, clientY) {
    els.shopTip.classList.remove("hidden");
    const r = els.shopTip.getBoundingClientRect();
    let x = clientX + 18;
    let y = clientY + 14;
    if (x + r.width > window.innerWidth - 10) x = clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 10)
      y = window.innerHeight - r.height - 10;
    els.shopTip.style.left = Math.max(8, x) + "px";
    els.shopTip.style.top = Math.max(8, y) + "px";
  }

  function showPartyTip(node, clientX, clientY) {
    const key = node.dataset.partyTip;
    if (!key || !els.shopTip) {
      hideShopTip();
      return;
    }
    const s = game.state;
    const tipId = "party:" + key;
    if (lastTipKey !== tipId) {
      const [kind, heroId, arg] = key.split(":");
      const hero = s.party.find((h) => h.id === heroId);
      if (!hero) {
        hideShopTip();
        return;
      }
      lastTipKey = tipId;
      if (kind === "equip") {
        const it = getItem(hero[arg]);
        if (!it) {
          els.shopTip.innerHTML = `<div class="st-head">
            <span class="st-emoji">${arg === "weapon" ? "✊" : arg === "armor" ? "👕" : "💍"}</span>
            <div>
              <div class="st-name">${slotLabel(arg)}</div>
              <div class="st-sub">${esc(hero.name)} · слот пуст</div>
            </div>
          </div>`;
        } else {
          const rMeta = RARITIES[it.rarity || "common"];
          const sc = socketsForItem(it);
          const gems = it.gems || [];
          const sockHtml =
            sc > 0
              ? `<div class="st-list" style="margin-top:6px">${Array.from(
                  { length: sc },
                  (_, i) => {
                    const gid = gems[i];
                    const g = gid ? GEMS[gid] : null;
                    if (!g) {
                      return `<div class="cmp-row"><div class="st-sub">◇ Пустое гнездо (вставка в Кузнице)</div></div>`;
                    }
                    const gDesc = itemDesc(
                      { ...gemBonusForSlot(gid, it.slot) },
                      false,
                    );
                    return `<div class="cmp-row">
                      <div class="cmp-hero"><span>${g.emoji} <b>${esc(g.name)}</b>${g.kind === "weird" ? ` <span class="gem-tag">Странный</span>` : ""}</span></div>
                      <div class="st-sub">${esc(gDesc)}</div>
                    </div>`;
                  },
                ).join("")}</div>`
              : "";
          els.shopTip.innerHTML = `<div class="st-head">
              <span class="st-emoji">${it.emoji}</span>
              <div>
                <div class="st-name" style="color:${rMeta.color}">${esc(it.name)}</div>
                <div class="st-sub">${rMeta.name} · ${slotTag(it)}</div>
              </div>
            </div>
            <div class="st-sub" style="color:var(--ink)">${esc(itemDesc(it, false))}</div>
            ${sockHtml}`;
        }
      } else if (kind === "skill") {
        const sk = SKILLS[arg];
        if (!sk) {
          hideShopTip();
          return;
        }
        const sups = getSkillSupports(hero, arg);
        const maxSup = supportSlotsForHero(hero);
        const canEdit =
          s.phase === "explore" ||
          s.phase === "town" ||
          (s.phase === "event" && s.pendingEvent?.kind === "dungeon_between");
        const supRows = sups.length
          ? `<div class="st-list" style="margin-top:6px">${sups
              .map((id) => {
                const sg = SUPPORT_GEMS[id];
                return `<div class="cmp-row">
                  <div class="cmp-hero"><span>${sg.emoji} <b>${esc(sg.name)}</b></span></div>
                  <div class="st-sub">${esc(sg.desc)}</div>
                </div>`;
              })
              .join("")}</div>`
          : "";
        els.shopTip.innerHTML = `<div class="st-head">
            <span class="st-emoji">${sk.emoji}</span>
            <div>
              <div class="st-name">${esc(sk.name)}</div>
              <div class="st-sub">Перезарядка: ${sk.cd} х. · Поддержка: ${sups.length}/${maxSup}</div>
            </div>
          </div>
          <div class="st-sub" style="color:var(--ink)">${esc(sk.desc)}</div>
          ${supRows}
          ${canEdit ? `<div class="st-sub" style="margin-top:6px;color:var(--gold-bright)">Кликните, чтобы настроить камни поддержки</div>` : ""}`;
      } else if (kind === "injury") {
        els.shopTip.innerHTML = `<div class="st-head">
            <span class="st-emoji">🩹</span>
            <div>
              <div class="st-name" style="color:#ff9c94">Травма (${esc(hero.name)})</div>
              <div class="st-sub">−1 к урону и −10% к точности</div>
            </div>
          </div>
          <div class="st-sub">Снимается ночлегом в городе, перевязкой у 🌿 Лекаря или ⛺ Походным шатром.</div>`;
      }
    }
    positionShopTip(clientX, clientY);
  }

  els.party.addEventListener("mousemove", (e) => {
    if (!els.modalRoot.classList.contains("hidden") || localModal) return;
    const node = e.target.closest("[data-party-tip]");
    if (!node) {
      hideShopTip();
      return;
    }
    showPartyTip(node, e.clientX, e.clientY);
  });
  els.party.addEventListener("mouseleave", hideShopTip);

  els.modalBox.addEventListener("mousemove", (e) => {
    if (game.state.phase !== "town" || localModal) {
      hideShopTip();
      return;
    }
    const card = e.target.closest(
      "[data-compare-shop], [data-compare-stash], [data-compare-contract]",
    );
    if (!card) {
      hideShopTip();
      return;
    }
    showShopTip(card, e.clientX, e.clientY);
  });
  els.modalBox.addEventListener("mouseleave", hideShopTip);
  els.modalBox.addEventListener("input", (e) => {
    if (e.target?.id === "seed-input") {
      newGameSeed = e.target.value;
      partyRollSeq = 0;
    }
  });

  const setTlHighlight = (uid, on) => {
    if (!uid) return;
    els.battleRoot
      .querySelectorAll(`[data-uid="${uid}"], [data-tl-uid="${uid}"]`)
      .forEach((node) => node.classList.toggle("tl-hover", on));
  };

  const setLaneHighlight = (cell, on) => {
    const lane = cell?.dataset?.lane;
    const grid = cell?.closest?.(".battle-grid");
    if (lane === undefined || !grid) return;
    grid
      .querySelectorAll(`[data-lane="${lane}"]`)
      .forEach((node) => node.classList.toggle("lane-hover", on));
  };

  els.battleRoot.addEventListener("mouseover", (e) => {
    const tlNode = e.target.closest("[data-tl-uid], .battle-unit[data-uid]");
    if (tlNode) {
      setTlHighlight(tlNode.dataset.tlUid || tlNode.dataset.uid, true);
    }
    const laneNode = e.target.closest("[data-lane]");
    if (laneNode) setLaneHighlight(laneNode, true);
    const enemyLine = e.target.closest("[data-target-lane]");
    if (enemyLine) {
      els.battleRoot
        .querySelectorAll(
          `.battle-grid.heroes [data-lane="${enemyLine.dataset.targetLane}"]`,
        )
        .forEach((node) => node.classList.add("danger-lane"));
    }
    const enemyCells = e.target.closest("[data-target-cells]");
    if (enemyCells) {
      for (const coord of enemyCells.dataset.targetCells.split(";")) {
        const node = els.battleRoot.querySelector(
          `.battle-grid.heroes [data-cell="${coord}"]`,
        );
        if (node) node.classList.add("danger-lane");
      }
    }
    const enemySingle = e.target.closest("[data-target-uid]");
    if (enemySingle) {
      const targetNode = els.battleRoot.querySelector(
        `.battle-grid.heroes .battle-unit[data-uid="${enemySingle.dataset.targetUid}"]:not(.dead)`,
      );
      if (targetNode) targetNode.classList.add("danger-target");
    }
    const enemyAll = e.target.closest("[data-target-all]");
    if (enemyAll) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .battle-unit:not(.dead)")
        .forEach((node) => node.classList.add("danger-target"));
    }
    const shiftBtn = e.target.closest("[data-shift-cells]");
    if (shiftBtn && !shiftBtn.disabled) {
      for (const part of shiftBtn.dataset.shiftCells.split(";")) {
        const [coord, kind] = part.split(":");
        const node = els.battleRoot.querySelector(
          `.battle-grid.enemies [data-cell="${coord}"]`,
        );
        if (node) node.classList.add(`shift-${kind || "dest"}`);
      }
    }
    const hinted = e.target.closest("[data-hint]");
    const statusEl = els.battleRoot.querySelector(".battle-status");
    if (!statusEl || !hinted?.dataset.hint) return;
    statusEl.textContent = hinted.dataset.hint;
    statusEl.classList.add("is-hint");
  });

  els.battleRoot.addEventListener("mouseout", (e) => {
    const fromTl = e.target.closest("[data-tl-uid], .battle-unit[data-uid]");
    const toTl = e.relatedTarget?.closest?.(
      "[data-tl-uid], .battle-unit[data-uid]",
    );
    if (fromTl && fromTl !== toTl) {
      setTlHighlight(fromTl.dataset.tlUid || fromTl.dataset.uid, false);
    }
    const fromLane = e.target.closest("[data-lane]");
    const toLane = e.relatedTarget?.closest?.("[data-lane]");
    if (fromLane && fromLane !== toLane) {
      setLaneHighlight(fromLane, false);
    }
    const fromLine = e.target.closest("[data-target-lane]");
    const toLine = e.relatedTarget?.closest?.("[data-target-lane]");
    if (fromLine && fromLine !== toLine) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-lane")
        .forEach((node) => node.classList.remove("danger-lane"));
    }
    const fromCells = e.target.closest("[data-target-cells]");
    const toCells = e.relatedTarget?.closest?.("[data-target-cells]");
    if (fromCells && fromCells !== toCells) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-lane")
        .forEach((node) => node.classList.remove("danger-lane"));
    }
    const fromSingle = e.target.closest("[data-target-uid]");
    const toSingle = e.relatedTarget?.closest?.("[data-target-uid]");
    if (fromSingle && fromSingle !== toSingle) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-target")
        .forEach((node) => node.classList.remove("danger-target"));
    }
    const fromAll = e.target.closest("[data-target-all]");
    const toAll = e.relatedTarget?.closest?.("[data-target-all]");
    if (fromAll && fromAll !== toAll) {
      els.battleRoot
        .querySelectorAll(".battle-grid.heroes .danger-target")
        .forEach((node) => node.classList.remove("danger-target"));
    }
    const fromShift = e.target.closest("[data-shift-cells]");
    const toShift = e.relatedTarget?.closest?.("[data-shift-cells]");
    if (fromShift && fromShift !== toShift) {
      els.battleRoot
        .querySelectorAll(
          ".battle-grid.enemies .shift-dest, .battle-grid.enemies .shift-clash, .battle-grid.enemies .shift-swap, .battle-grid.enemies .shift-cleave",
        )
        .forEach((node) =>
          node.classList.remove(
            "shift-dest",
            "shift-clash",
            "shift-swap",
            "shift-cleave",
          ),
        );
    }
    const fromHint = e.target.closest("[data-hint]");
    const toHint = e.relatedTarget?.closest?.("[data-hint]");
    if (!fromHint || fromHint === toHint) return;
    const statusEl = els.battleRoot.querySelector(".battle-status");
    if (!statusEl) return;
    if (toHint?.dataset.hint) {
      statusEl.textContent = toHint.dataset.hint;
      statusEl.classList.add("is-hint");
    } else {
      statusEl.textContent = battleDefaultStatus;
      statusEl.classList.remove("is-hint");
    }
  });

  // ---------- делегирование кликов ----------
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const action = el.dataset.action;
    const s = game.state;
    switch (action) {
      case "focus-ap":
        game.spendFocusForAp(el.dataset.hero);
        break;
      case "combat-focus-toggle":
        focusMode = !focusMode;
        refresh();
        break;
      case "combat-skill": {
        const useFocus = focusMode;
        moveMode = false;
        focusMode = false;
        game.combatAction("skill", {
          skillId: el.dataset.skill,
          targetUid: selectedTarget,
          focused: useFocus,
        });
        break;
      }
      case "end-turn":
        game.endTurn();
        break;
      case "toggle-bag": {
        if (!els.bagPanel) break;
        const collapsed = els.bagPanel.classList.toggle("collapsed");
        if (els.bagToggle) els.bagToggle.textContent = collapsed ? "▸" : "▾";
        break;
      }
      case "bag-tab":
        bagTab = el.dataset.tab || "cons";
        renderBag(s);
        break;
      case "save":
        game.save();
        break;
      case "load":
        game.load();
        break;
      case "enter-here":
        game.tryMoveTo(s.pos.q, s.pos.r);
        break;
      case "skip-dice":
        skipCurrentDiceRoll();
        break;
      case "help":
        if (localModal === "help") closeLocal();
        else {
          returnToNewGame = localModal === "newgame";
          helpTab = "explore";
          openLocal("help", helpHtml());
        }
        break;
      case "help-tab":
        helpTab = el.dataset.tab || "explore";
        showModal(helpHtml());
        break;
      case "new-game":
        view.openNewGame(false);
        break;
      case "toggle-class": {
        const cid = el.dataset.class;
        if (!CLASSES[cid]) break;
        const idx = pickedClasses.indexOf(cid);
        if (idx !== -1) {
          pickedClasses.splice(idx, 1);
        } else if (pickedClasses.length < 3) {
          pickedClasses.push(cid);
        } else {
          pickedClasses.shift();
          pickedClasses.push(cid);
        }
        showModal(newGameHtml());
        break;
      }
      case "random-party": {
        const input = document.getElementById("seed-input");
        const curSeed = (input && input.value.trim()) || newGameSeed || "party";
        const rng = makeRng(`${curSeed}:party:${partyRollSeq++}`);
        pickedClasses = rng.shuffle(Object.keys(CLASSES)).slice(0, 3);
        showModal(newGameHtml());
        break;
      }
      case "close-local":
        closeLocal();
        break;
      case "loot-equip": {
        if (!lootState) break;
        const idx = Number(el.dataset.lootIdx);
        const entry = lootState.entries[idx];
        if (!entry || entry.equippedTo || entry.keptInBag) break;
        const stashIdx = s.stash.indexOf(entry.item);
        if (stashIdx === -1) break;
        const hero = s.party.find((h) => h.id === el.dataset.hero);
        if (!hero) break;
        const prevRef = hero[entry.item.slot];
        const prevItem =
          prevRef && prevRef !== "none" ? getItem(prevRef) : null;
        game.equipFromStash(stashIdx, hero.id);
        entry.equippedTo = hero.id;
        entry.replacedItem = prevItem;
        renderLootModal(false);
        break;
      }
      case "loot-keep": {
        if (!lootState) break;
        const idx = Number(el.dataset.lootIdx);
        const entry = lootState.entries[idx];
        if (!entry || entry.equippedTo || entry.keptInBag) break;
        entry.keptInBag = true;
        renderLootModal(false);
        break;
      }
      case "restart-seed": {
        if (pickedClasses.length < 1 || pickedClasses.length > 3) break;
        const input = document.getElementById("seed-input");
        const seed =
          (input && input.value.trim()) || newGameSeed || randomSeed();
        newGameInitial = false;
        returnToNewGame = false;
        localModal = null;
        game.restart(seed, [...pickedClasses]);
        break;
      }
      case "random-seed": {
        newGameSeed = randomSeed();
        partyRollSeq = 0;
        const input = document.getElementById("seed-input");
        if (input) input.value = newGameSeed;
        break;
      }
      case "zoom-in":
        if (view.renderer)
          view.renderer.zoomAt(1.25, view.renderer.w / 2, view.renderer.h / 2);
        break;
      case "zoom-out":
        if (view.renderer)
          view.renderer.zoomAt(0.8, view.renderer.w / 2, view.renderer.h / 2);
        break;
      case "center-map":
        if (view.renderer) view.renderer.centerOnParty();
        break;
      case "combat-target": {
        if (s.combat?.busy) break;
        const uid = el.dataset.uid;
        const targetAlive = s.combat?.enemies?.some(
          (en) => en.uid === uid && en.hp > 0,
        );
        if (!targetAlive) break;
        if (moveMode) {
          moveMode = false;
          selectedTarget = uid;
          refresh();
          break;
        }
        const act = activeUnit(s);
        const heroTurn =
          act &&
          act.kind === "hero" &&
          !act.ref.stunned &&
          !act.ref.frozen &&
          !s.combat?.over;
        if (heroTurn && selectedTarget === uid) {
          const useFocus = focusMode;
          focusMode = false;
          game.combatAction("attack", {
            targetUid: selectedTarget,
            focused: useFocus,
          });
        } else {
          selectedTarget = uid;
          refresh();
        }
        break;
      }
      case "combat-move-toggle":
        moveMode = !moveMode;
        refresh();
        break;
      case "combat-move": {
        const useFocus = focusMode;
        moveMode = false;
        focusMode = false;
        game.combatAction("move", {
          row: Number(el.dataset.row),
          col: Number(el.dataset.col),
          focused: useFocus,
        });
        break;
      }
      case "combat-attack": {
        const useFocus = focusMode;
        moveMode = false;
        focusMode = false;
        game.combatAction("attack", {
          targetUid: selectedTarget,
          focused: useFocus,
        });
        break;
      }
      case "combat-defend":
        moveMode = false;
        focusMode = false;
        game.combatAction("defend");
        break;
      case "combat-speed":
        game.fastBattle = !game.fastBattle;
        refresh();
        break;
      case "combat-potion":
        moveMode = false;
        focusMode = false;
        game.combatAction(
          "potion",
          el.dataset.item || ((s.bag.potion || 0) > 0 ? "potion" : "elixir"),
        );
        break;
      case "combat-crystal":
        moveMode = false;
        focusMode = false;
        game.combatAction("focus_crystal");
        break;
      case "combat-flee":
        moveMode = false;
        focusMode = false;
        game.combatAction("flee");
        break;
      case "event-choice":
        eventHeroId = null;
        eventFocus = 0;
        game.pickEventChoice(Number(el.dataset.idx));
        break;
      case "event-choice-back":
        eventHeroId = null;
        eventFocus = 0;
        game.backEventChoice();
        break;
      case "event-hero":
        eventHeroId = el.dataset.hero;
        eventFocus = 0;
        refresh();
        break;
      case "event-focus":
        eventFocus = Math.max(0, eventFocus + Number(el.dataset.delta || 0));
        refresh();
        break;
      case "event-roll":
        game.resolveDice(eventHeroId, eventFocus);
        break;
      case "event-continue":
        diceAnimating = false;
        hide3dDice();
        game.finishEvent();
        break;
      case "shrine-hero":
        shrineHeroId = el.dataset.hero;
        refresh();
        break;
      case "shrine-stat":
        game.resolveShrine(shrineHeroId, el.dataset.stat);
        break;
      case "dungeon-roll":
        game.resolveDungeonCheck(eventHeroId, eventFocus);
        break;
      case "dungeon-enter-check":
        diceAnimating = false;
        hide3dDice();
        game.enterDungeon("check");
        break;
      case "dungeon-bomb":
        game.enterDungeon("bomb");
        break;
      case "dungeon-storm":
        game.enterDungeon("storm");
        break;
      case "dungeon-retreat":
        diceAnimating = false;
        hide3dDice();
        game.retreatDungeon();
        break;
      case "dungeon-next":
        game.continueDungeonRoom();
        break;
      case "dungeon-supply":
        game.useDungeonSupply(el.dataset.hero, el.dataset.item);
        break;
      case "buy-consumable":
        game.buyConsumable(el.dataset.item);
        break;
      case "buy-equip": {
        const idx = Number(el.dataset.idx);
        equipFor = Number.isInteger(idx) && equipFor !== idx ? idx : null;
        refresh();
        break;
      }
      case "buy-support":
        game.buySupportGem(Number(el.dataset.idx));
        break;
      case "open-supports":
        supGemIdx = s.supportGems?.length === 1 ? 0 : null;
        openLocal("supports", supportsModalHtml(s, el.dataset.hero));
        break;
      case "bag-support": {
        const idx = Number(el.dataset.idx);
        const sgId = (s.supportGems || [])[idx];
        let pickH = s.party[0]?.id;
        if (sgId) {
          const fitHero = s.party.find((h) =>
            (CLASSES[h.classId]?.skills || []).some((sid) =>
              canSocketSupport(h, sid, sgId),
            ),
          );
          if (fitHero) pickH = fitHero.id;
        }
        supGemIdx = Number.isInteger(idx) ? idx : null;
        openLocal("supports", supportsModalHtml(s, pickH));
        break;
      }
      case "pick-support-hero":
        showModal(supportsModalHtml(s, el.dataset.hero));
        break;
      case "pick-support-gem": {
        const idx = Number(el.dataset.idx);
        supGemIdx = supGemIdx === idx ? null : idx;
        showModal(supportsModalHtml(s, supHeroId));
        break;
      }
      case "socket-support": {
        const gi = supGemIdx;
        supGemIdx = null;
        if (gi !== null) {
          game.socketSupport(supHeroId, el.dataset.skill, gi);
        }
        if (game.state.supportGems?.length === 1) supGemIdx = 0;
        showModal(supportsModalHtml(game.state, supHeroId));
        break;
      }
      case "unsocket-support":
        game.unsocketSupport(
          el.dataset.hero,
          el.dataset.skill,
          Number(el.dataset.slot),
        );
        if (supGemIdx === null && game.state.supportGems?.length === 1) {
          supGemIdx = 0;
        }
        showModal(supportsModalHtml(game.state, el.dataset.hero));
        break;
      case "combat-bomb":
        moveMode = false;
        focusMode = false;
        game.combatAction("bomb");
        break;
      case "equip-hero": {
        const idx = equipFor;
        equipFor = null;
        if (idx !== null) game.buyEquip(idx, el.dataset.hero);
        break;
      }
      case "stash-item":
        if (s.phase === "explore" || s.phase === "town") {
          openLocal("stash", stashModalHtml(s, Number(el.dataset.idx)));
        }
        break;
      case "stash-equip":
        localModal = null;
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        townEquipIdx = null;
        game.equipFromStash(Number(el.dataset.idx), el.dataset.hero);
        hideModal();
        break;
      case "town-tab":
        townTab = ["shop", "healer", "stash", "forge", "recruit"].includes(
          el.dataset.tab,
        )
          ? el.dataset.tab
          : "shop";
        equipFor = null;
        townEquipIdx = null;
        claimContractId = null;
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        forgeGemIdx = null;
        forgeSmeltPicks = [];
        hideShopTip();
        refresh();
        break;
      case "town-stash-pick":
        townEquipIdx =
          townEquipIdx === Number(el.dataset.idx)
            ? null
            : Number(el.dataset.idx);
        refresh();
        break;
      case "town-stash-cancel":
        townEquipIdx = null;
        refresh();
        break;
      case "town-stash-equip": {
        const idx = townEquipIdx;
        townEquipIdx = null;
        if (idx !== null) game.equipFromStash(idx, el.dataset.hero);
        break;
      }
      case "forge-tab":
        forgeTab = ["upgrade", "affix", "gems"].includes(el.dataset.tab)
          ? el.dataset.tab
          : "upgrade";
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        forgeGemIdx = null;
        forgeSmeltPicks = [];
        refresh();
        break;
      case "forge-help-toggle":
        forgeHelpOpen = !forgeHelpOpen;
        refresh();
        break;
      case "forge-pick-gem":
        forgeGemIdx = Number(el.dataset.idx);
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        forgeSmeltPicks = [];
        refresh();
        break;
      case "forge-cancel-gem":
        forgeGemIdx = null;
        refresh();
        break;
      case "forge-socket-gem": {
        const gi = forgeGemIdx;
        forgeGemIdx = null;
        forgeSmeltPicks = [];
        if (gi !== null) {
          game.socketGemToHero(el.dataset.hero, el.dataset.slot, gi);
        }
        break;
      }
      case "forge-smelt-toggle": {
        const gi = Number(el.dataset.idx);
        const pos = forgeSmeltPicks.indexOf(gi);
        if (pos !== -1) {
          forgeSmeltPicks.splice(pos, 1);
        } else {
          if (forgeSmeltPicks.length >= 3) forgeSmeltPicks.shift();
          forgeSmeltPicks.push(gi);
        }
        refresh();
        break;
      }
      case "forge-smelt-auto": {
        const simpleIdxs = (s.gems || [])
          .map((gid, i) => (GEMS[gid]?.kind === "simple" ? i : -1))
          .filter((i) => i !== -1);
        forgeSmeltPicks = simpleIdxs.slice(0, 3);
        refresh();
        break;
      }
      case "forge-smelt-run": {
        const picks = [...forgeSmeltPicks];
        forgeSmeltPicks = [];
        game.smeltGems(picks);
        break;
      }
      case "forge-unsocket-break":
        game.unsocketGemFromHero(
          el.dataset.hero,
          el.dataset.slot,
          Number(el.dataset.gidx),
          false,
        );
        break;
      case "forge-unsocket-keep":
        game.unsocketGemFromHero(
          el.dataset.hero,
          el.dataset.slot,
          Number(el.dataset.gidx),
          true,
        );
        break;
      case "forge-salvage":
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        townEquipIdx = null;
        game.salvageStashItem(Number(el.dataset.idx));
        break;
      case "forge-upgrade":
        game.upgradeHeroItem(el.dataset.hero, el.dataset.slot);
        break;
      case "forge-pick-affix":
        forgeDonorIdx = Number(el.dataset.idx);
        forgeAffixIdx = Number(el.dataset.af);
        refresh();
        break;
      case "forge-cancel-affix":
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        refresh();
        break;
      case "forge-apply-affix": {
        const dIdx = forgeDonorIdx;
        const aIdx = forgeAffixIdx;
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        if (dIdx !== null && aIdx !== null) {
          game.transferAffixToHero(
            el.dataset.hero,
            el.dataset.slot,
            dIdx,
            aIdx,
          );
        }
        break;
      }
      case "stash-lock": {
        const idx = Number(el.dataset.idx);
        game.toggleStashLock(idx);
        if (localModal === "stash") {
          showModal(stashModalHtml(game.state, idx));
        }
        break;
      }
      case "stash-sell":
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        townEquipIdx = null;
        game.sellStashItem(Number(el.dataset.idx));
        break;
      case "stash-drop":
        localModal = null;
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        townEquipIdx = null;
        game.dropStashItem(Number(el.dataset.idx));
        hideModal();
        break;
      case "equip-cancel":
        equipFor = null;
        refresh();
        break;
      case "rest":
        game.rest();
        break;
      case "healer-revive":
        game.healerRevive(el.dataset.hero);
        break;
      case "healer-mend":
        game.healerMend(el.dataset.hero);
        break;
      case "hire-recruit":
        game.hireRecruit(Number(el.dataset.idx));
        break;
      case "accept-contract":
        game.acceptTownContract();
        break;
      case "abandon-contract":
        game.abandonActiveContract(el.dataset.id);
        break;
      case "focus-contract":
        if (view.renderer && el.dataset.key) {
          const [q, r] = el.dataset.key.split(",").map(Number);
          view.renderer.centerOnHex(q, r);
        }
        break;
      case "open-claim-contract":
        claimContractId = el.dataset.id;
        refresh();
        break;
      case "cancel-claim-contract":
        claimContractId = null;
        refresh();
        break;
      case "pick-contract-reward": {
        const cid = el.dataset.id;
        claimContractId = null;
        game.claimTownContract(cid, Number(el.dataset.idx));
        break;
      }
      case "leave-town":
        equipFor = null;
        townEquipIdx = null;
        game.leaveTown();
        break;
      case "bag-item": {
        const id = el.dataset.item;
        const item = CONSUMABLES[id];
        if (!item || !(s.bag[id] || 0)) break;
        if (item.kind === "bomb") {
          if (s.phase === "combat") game.combatAction("bomb");
          else toast("Бомбу можно бросить только в бою!");
        } else if (item.kind === "tool") {
          toast(
            "Клещи ювелира используются в Кузнице, чтобы достать камень целым.",
          );
        } else if (s.phase === "explore") {
          if (item.kind === "heal" || item.kind === "focus") {
            potionItem = id;
            openLocal("potion", potionHtml(s));
          } else {
            game.useExploreItem(id);
          }
        }
        break;
      }
      case "potion-hero":
        localModal = null;
        game.usePotion(el.dataset.hero, potionItem);
        hideModal();
        break;
      case "toggle-music": {
        const on = music.toggle();
        sfx.muted = !on;
        if (on) music.play(desiredTrack());
        if (els.musicBtn) els.musicBtn.textContent = on ? "🎵" : "🔇";
        break;
      }
    }
  });

  // ---------- клавиатура ----------
  document.addEventListener("keydown", (e) => {
    if (
      e.target &&
      (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
    )
      return;
    const s = game.state;

    if (s.phase === "combat" && !localModal) {
      const c = s.combat;
      const act = activeUnit(s);
      const heroTurn = !!(
        c &&
        !c.over &&
        !c.busy &&
        act &&
        act.kind === "hero" &&
        !act.ref.stunned &&
        !act.ref.frozen
      );
      if (e.code === "Escape") {
        if (moveMode) {
          moveMode = false;
          refresh();
        } else if (focusMode) {
          focusMode = false;
          refresh();
        }
        return;
      }
      if (!heroTurn) return;

      if (e.code === "Tab") {
        e.preventDefault();
        const alive = c.enemies.filter((en) => en.hp > 0);
        if (alive.length > 1) {
          const curIdx = alive.findIndex((en) => en.uid === selectedTarget);
          selectedTarget = alive[(curIdx + 1) % alive.length].uid;
          refresh();
        }
        return;
      }
      if (e.code === "KeyF") {
        if ((act.ref.focus || 0) > 0) {
          focusMode = !focusMode;
          refresh();
        }
        return;
      }
      if (e.code === "Digit1") {
        if (selectedTarget) {
          const useFocus = focusMode;
          moveMode = false;
          focusMode = false;
          game.combatAction("attack", {
            targetUid: selectedTarget,
            focused: useFocus,
          });
        }
        return;
      }
      if (e.code === "Digit2" || e.code === "Digit3") {
        const idx = e.code === "Digit2" ? 0 : 1;
        const sid = (CLASSES[act.ref.classId].skills || [])[idx];
        const sk = sid ? SKILLS[sid] : null;
        const cd = sid && act.ref.cds ? act.ref.cds[sid] || 0 : 0;
        const summonCap =
          sid === "raise_dead" &&
          (c.allies || []).filter((a) => a.hp > 0).length >= 2;
        if (sk && cd <= 0 && !summonCap && (!sk.needTarget || selectedTarget)) {
          const useFocus = focusMode;
          moveMode = false;
          focusMode = false;
          game.combatAction("skill", {
            skillId: sid,
            targetUid: selectedTarget,
            focused: useFocus,
          });
        }
        return;
      }
      if (e.code === "Digit4") {
        moveMode = !moveMode;
        refresh();
        return;
      }
      if (e.code === "Digit5") {
        moveMode = false;
        focusMode = false;
        game.combatAction("defend");
        return;
      }
      return;
    }

    if (s.phase === "event" && diceAnimating && !localModal) {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        skipCurrentDiceRoll();
      }
      return;
    }

    if (e.code === "Space") {
      e.preventDefault();
      if (!localModal && s.phase === "explore") game.endTurn();
    } else if (e.code === "KeyH") {
      if (localModal === "help") closeLocal();
      else if (!localModal && s.phase === "explore") {
        helpTab = "explore";
        openLocal("help", helpHtml());
      }
    } else if (e.code === "Escape") {
      if (localModal === "newgame" && newGameInitial) return;
      if (localModal) closeLocal();
      else if (s.phase === "town") {
        equipFor = null;
        game.leaveTown();
      }
    }
  });

  return view;
}
