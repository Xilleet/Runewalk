// ============================================================
// ui.js — весь DOM: панели, модалки (бой/события/город/финал),
// хроника, тосты, подсказки. Общение с игрой — через game.*,
// делегирование кликов по data-action.
// ============================================================

import { statThreshold, DICE_FACES } from "./dice.js";
import {
  activeUnit,
  heroCombatStats,
  calcHitChance,
  getCoverInfo,
  getIntentPreview,
  currentZone,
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
} from "./data.js";
import {
  getItem,
  itemDesc,
  itemValue,
  slotLabel,
  compareItems,
} from "./loot.js";
import { AP_PER_TURN, xpNext, dayPhase, currentHour } from "./state.js";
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
import { roll3dDice, hide3dDice } from "./dice3d.js";
import { getTileAt, getTileMods, battlefieldSig } from "./battlefield.js";
import { hexNeighbors, hexKey } from "./hex.js";
import {
  salvageValue,
  upgradeCost,
  transferCost,
  canTransferAffix,
  MAX_AFFIXES,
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
    ap: $("ap-pips"),
    gold: $("gold-num"),
    threat: $("threat-num"),
    seed: $("seed-label"),
    party: $("party-cards"),
    bag: $("bag-row"),
    log: $("log-list"),
    modalRoot: $("modal-root"),
    modalBox: $("modal-box"),
    shopTip: $("shop-tip"),
    toast: $("toast"),
    tip: $("tile-tip"),
    mapWrap: $("map-wrap"),
    legend: $("map-legend"),
    endTurn: $("btn-end-turn"),
    time: $("time-stat"),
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
  let townTab = "shop";
  let forgeDonorIdx = null;
  let forgeAffixIdx = null;
  let forgeGemIdx = null;
  let localModal = null; // 'help' | 'loot' | 'newgame' | 'potion'
  let potionItem = null;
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
    openHelp: () => openLocal("help", helpHtml()),
  };
  const touchesOtherZone = (s, q, r, myZone) =>
    hexNeighbors(q, r).some(([nq, nr]) => {
      const n = s.map.cells.get(hexKey(nq, nr));
      return n && n.terrain !== "water" && n.zone !== myZone;
    });

  const zoneExploreTrack = (zone) =>
    zone === 3 ? "explore2" : zone === 2 ? "explore_autumn" : "explore";

  const desiredTrack = () => {
    const s = game.state;
    if (s.phase === "combat") {
      if (s.combat?.boss) return "boss";
      return currentZone(s) === 2 ? "combat_autumn" : "combat";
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

    renderParty(s);
    renderBag(s);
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
      if (cell?.zone === 3) setParticleMode("ash");
      else if (cell?.zone === 2) setParticleMode("leaves");
      else if (cell?.terrain === "mountain") setParticleMode("snow");
      else if (s.turn >= 28 || s.bossEmpowered) setParticleMode("ash");
      else if (cell?.terrain === "forest" || cell?.terrain === "swamp")
        setParticleMode("spores");
      else setParticleMode(null);
    }

    if (localModal) return; // локальные модалки не перестраиваем
    renderPhaseModal(s);
    if (els.time) {
      const tm = TIME_META[dayPhase(s)];
      const hh = String(currentHour(s)).padStart(2, "0");
      els.time.innerHTML = `${tm.icon} <span class="stat-label">${tm.name}</span> <b>${hh}:00</b>`;
    }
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
        const w = getItem(h.weapon),
          a = getItem(h.armor),
          t = getItem(h.trinket);
        const chip = (it, emptyTxt) =>
          it
            ? `<span class="chip rarity-${it.rarity || "common"}" title="${esc(itemDesc(it))}">${it.emoji} ${esc(it.name)}</span>`
            : `<span class="chip">${emptyTxt}</span>`;
        return `<div class="hero-card${active ? " active-turn" : ""}${down ? " downed" : ""}">
        <div class="hero-head">
          <div class="hero-portrait">${h.emoji}</div>
          <div><div class="hero-name">${esc(h.name)}</div><div class="hero-class">${cls.name}</div></div>
          <div class="hero-lvl">ур. ${h.level}</div>
        </div>
        <div class="bar-label"><span>ОЗ</span><span>${h.hp}/${h.maxHp}</span></div>
        <div class="bar hp"><i style="width:${hpPct}%"></i></div>
        <div class="bar-label"><span>Опыт</span><span>${h.xp}/${xpNext(h.level)}</span></div>
        <div class="bar xp"><i style="width:${xpPct}%"></i></div>
        <div class="focus-row">
          <span class="focus-lbl">Фокус</span>
          <span class="focus-pips" title="Фокус: тратится в бою, событиях и на +1 ОД">${focusPips}</span>
          ${canDashAp ? `<button class="btn small focus-dash" data-action="focus-ap" data-hero="${h.id}" title="Потратить 1 Фокус: +1 ОД на этот ход">+1 ОД</button>` : ""}
        </div>
        <div class="hero-stats">${stats}</div>
        <div class="hero-equip">
          ${chip(w, "✊ без оружия")}
          ${chip(a, "👕 без доспеха")}
          ${chip(t, "💍 нет реликвии")}
        </div>
        ${down ? '<div class="downed-tag">без сознания</div>' : ""}
      </div>`;
      })
      .join("");
  }

  function renderBag(s) {
    const cons = Object.entries(CONSUMABLES)
      .map(([id, item]) => {
        const n = s.bag[id] || 0;
        return `<button class="bag-item${n ? "" : " empty"}" data-action="bag-item" data-item="${id}" ${n ? "" : "disabled"}
        title="${item.name}: ${item.desc}">${item.emoji} ×${n}</button>`;
      })
      .join("");
    const stash = s.stash.length
      ? s.stash
          .map((ref, idx) => {
            const it = getItem(ref);
            return `<button class="bag-item rarity-${it.rarity || "common"}" data-action="stash-item" data-idx="${idx}"
            title="${esc(it.name)}: ${esc(itemDesc(it))}">${it.emoji} ${esc(it.name)}</button>`;
          })
          .join("")
      : `<div class="bag-hint">Вещмешок пуст — ищите трофеи в боях и подземельях.</div>`;
    const gemsHtml = (s.gems || []).length
      ? s.gems
          .map((gid) => {
            const g = GEMS[gid];
            if (!g) return "";
            const tip = g.all
              ? `${g.name} (Странный): ${itemDesc({ ...g.all })}`
              : `${g.name} — Оружие: ${itemDesc({ ...g.weapon })} | Броня/Рел.: ${itemDesc({ ...g.other })}`;
            return `<span class="bag-item gem-chip${g.kind === "weird" ? " gem-weird" : ""}" title="${esc(tip)}">${g.emoji} ${esc(g.name)}</span>`;
          })
          .join("")
      : `<div class="bag-hint">Камней пока нет.</div>`;
    els.bag.innerHTML =
      cons +
      `<div class="bag-hint">Расходники: кликните вне боя (бомба — в бою, клещи — в Кузнице).</div>` +
      `<div class="panel-title" style="width:100%;margin-top:8px">Камни (${(s.gems || []).length})</div>` +
      gemsHtml +
      `<div class="panel-title" style="width:100%;margin-top:8px">Трофеи (${s.stash.length})</div>` +
      stash;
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
      townTab = "shop";
      forgeDonorIdx = null;
      forgeAffixIdx = null;
      forgeGemIdx = null;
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
        const uid = u.kind === "hero" ? u.ref.id : u.ref.uid;
        const role = u.kind === "hero" ? "союзник" : "враг";
        return `<div class="tl-slot ${u.kind}${active ? " active" : ""}" data-tl-uid="${uid}" data-hint="Очередь: ${esc(u.ref.name)} (${role})" title="${esc(u.ref.name)}">
        <span>${u.ref.emoji}</span>
      </div>`;
      })
      .join("");
  }

  function unitCardHtml(u, kind, id, tile) {
    const tileCls = tile ? ` ${tile.meta.cls}` : "";
    const tileHint = tile
      ? `${tile.meta.emoji} ${tile.meta.name}: ${tile.meta.desc}`
      : "";
    const tileTag = tile
      ? `<span class="bu-tile" data-hint="${esc(tileHint)}" title="${esc(tileHint)}">${tile.meta.emoji}${tile.ttl ? `<small>${tile.ttl}</small>` : ""}</span>`
      : "";
    return `<div class="battle-unit ${kind}${tileCls}" data-uid="${id}" ${kind === "enemy" ? `data-action="combat-target"` : ""}>
      ${kind === "enemy" ? '<div class="bu-chance hidden"></div><div class="bu-intent hidden"></div>' : ""}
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

  function gridHtml(units, side, combat, canMove = false, activeRef = null) {
    // Для героев: слева задний ряд (1), справа передний (0). Для врагов наоборот: слева передний (0), справа задний (1).
    const rowOrder = side === "hero" ? [1, 0] : [0, 1];
    const cells = [];
    for (let col = 0; col < 4; col++) {
      for (const row of rowOrder) {
        const u = units.find(
          (it) => it.grid && it.grid.row === row && it.grid.col === col,
        );
        const tile = getTileAt(combat, side, { grid: { row, col } });
        if (u) {
          cells.push(
            unitCardHtml(u, side, side === "hero" ? u.id : u.uid, tile),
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
              `<div class="grid-empty has-tile ${tile.meta.cls}${moveCls}"${moveAttrs} data-hint="${esc(tip)}" title="${esc(tip)}">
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
              `<div class="grid-empty${moveCls}"${moveAttrs}${emptyHint ? ` data-hint="${esc(emptyHint)}" title="${esc(emptyHint)}"` : ""}>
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
    els.battleRoot.classList.remove("hidden");

    if (lastCombatRef !== c) {
      lastCombatRef = c;
      moveMode = false;
      lastGridSig = "";
      const biome = c.biome || "plains";
      const title = c.boss
        ? "👑 Финальная битва — Цитадель Лича"
        : "⚔️ Поле боя";
      if (stopBattleShader) {
        stopBattleShader();
        stopBattleShader = null;
      }
      els.battleRoot.innerHTML = `<div class="battle-stage biome-${biome}">
        <canvas class="battle-shader"></canvas>
        <div class="battle-header">
          <div class="battle-title">${title}</div>
          <div class="battle-round"></div>
          <div class="battle-timeline"></div>
        </div>
        <div class="battle-arena">
          <div class="battle-side-wrap">
            <div class="row-labels"><span>Тыл</span><span>Авангард</span></div>
            <div class="battle-grid heroes">${gridHtml(s.party, "hero", c)}</div>
          </div>
          <div class="battle-vs">⚔</div>
          <div class="battle-side-wrap">
            <div class="row-labels"><span>Авангард</span><span>Тыл</span></div>
            <div class="battle-grid enemies">${gridHtml(c.enemies, "enemy", c)}</div>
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

      const palette = {
        boss: { a: [0.45, 0.08, 0.14], b: [0.22, 0.05, 0.25], strength: 0.45 },
        dungeon: {
          a: [0.2, 0.12, 0.32],
          b: [0.12, 0.08, 0.22],
          strength: 0.35,
        },
        swamp: { a: [0.16, 0.28, 0.12], b: [0.1, 0.2, 0.12], strength: 0.34 },
        forest: { a: [0.1, 0.26, 0.18], b: [0.14, 0.32, 0.22], strength: 0.26 },
        mountain: {
          a: [0.24, 0.28, 0.34],
          b: [0.16, 0.2, 0.28],
          strength: 0.24,
        },
        plains: {
          a: [0.16, 0.24, 0.36],
          b: [0.22, 0.26, 0.34],
          strength: 0.22,
        },
        autumn_plains: {
          a: [0.36, 0.24, 0.12],
          b: [0.28, 0.18, 0.1],
          strength: 0.24,
        },
        autumn_forest: {
          a: [0.36, 0.16, 0.1],
          b: [0.24, 0.1, 0.08],
          strength: 0.28,
        },
        autumn_mountain: {
          a: [0.34, 0.22, 0.16],
          b: [0.22, 0.14, 0.12],
          strength: 0.26,
        },
        autumn_swamp: {
          a: [0.32, 0.24, 0.1],
          b: [0.2, 0.16, 0.08],
          strength: 0.32,
        },
        ash: { a: [0.32, 0.14, 0.16], b: [0.18, 0.12, 0.22], strength: 0.34 },
        deadwood: {
          a: [0.22, 0.12, 0.32],
          b: [0.12, 0.08, 0.22],
          strength: 0.34,
        },
        obsidian: {
          a: [0.28, 0.12, 0.24],
          b: [0.14, 0.1, 0.2],
          strength: 0.36,
        },
        blight: { a: [0.2, 0.28, 0.1], b: [0.18, 0.1, 0.26], strength: 0.38 },
      };
      stopBattleShader = mountFogShader(
        els.battleRoot.querySelector(".battle-shader"),
        () => palette[biome] || palette.plains,
      );
    }

    const act = activeUnit(s);
    const heroTurn = act && act.kind === "hero" && !c.over && !c.busy;
    if (!heroTurn) {
      moveMode = false;
      focusMode = false;
    } else if ((act.ref.focus || 0) <= 0) {
      focusMode = false;
    }
    const canMoveHero = !!(heroTurn && moveMode);

    const gridSig =
      s.party.map((h) => `${h.id}:${h.grid?.row},${h.grid?.col}`).join("|") +
      "::" +
      c.enemies.map((e) => `${e.uid}:${e.grid?.row},${e.grid?.col}`).join("|") +
      "::" +
      battlefieldSig(c) +
      "::" +
      (canMoveHero ? "move" : "");
    if (gridSig !== lastGridSig) {
      lastGridSig = gridSig;
      els.battleRoot.querySelector(".battle-grid.heroes").innerHTML = gridHtml(
        s.party,
        "hero",
        c,
        canMoveHero,
        act?.ref || null,
      );
      els.battleRoot.querySelector(".battle-grid.enemies").innerHTML = gridHtml(
        c.enemies,
        "enemy",
        c,
        false,
      );
    }
    const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
    if (
      !selectedTarget ||
      !aliveEnemies.some((e) => e.uid === selectedTarget)
    ) {
      selectedTarget = aliveEnemies[0] ? aliveEnemies[0].uid : null;
    }

    const activeStats = heroTurn ? heroCombatStats(act.ref) : null;

    for (const h of s.party) {
      const el = els.battleRoot.querySelector(`[data-uid="${h.id}"]`);
      if (!el) continue;
      const cover = getCoverInfo(s, "hero", h);
      el.classList.toggle("dead", h.hp <= 0);
      el.classList.toggle("is-covered", cover.covered);
      el.classList.toggle(
        "active-turn",
        !!(act && act.kind === "hero" && act.ref.id === h.id && !c.over),
      );
      const badges = [];
      if (h.defending)
        badges.push('<span class="bu-badge" title="Защита: урон ÷2">🛡️</span>');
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

      const badges = [];
      if (e.defending) badges.push('<span class="bu-badge">🛡️</span>');
      if (cover.covered) {
        const pct = Math.round(cover.reduction * 100);
        badges.push(
          `<span class="bu-badge cover" title="Прикрытие: −${pct}% урона">🧱−${pct}%</span>`,
        );
      }
      if (e.weakened) {
        badges.push(
          '<span class="bu-badge weak" title="Стужа: −40% урона следующей атаки">❄️</span>',
        );
      }
      el.querySelector(".bu-badges").innerHTML = badges.join("");

      const intentEl = el.querySelector(".bu-intent");
      if (intentEl) {
        const prev = !dead ? getIntentPreview(s, e) : null;
        if (!prev) {
          intentEl.className = "bu-intent hidden";
        } else if (prev.type === "stunned") {
          intentEl.className = "bu-intent stun";
          intentEl.textContent = "💫 Оглушён";
          intentEl.title = "Пропустит следующий ход";
        } else if (prev.type === "guard") {
          intentEl.className = "bu-intent guard";
          intentEl.textContent = "🛡️ Блок";
          intentEl.title = "Уйдёт в оборону и восстановит немного ОЗ";
        } else if (prev.type === "move") {
          intentEl.className = "bu-intent move";
          intentEl.textContent = prev.label;
          intentEl.title = "В свой ход сменит клетку на боевой сетке";
        } else if (prev.type === "aoe") {
          intentEl.className = "bu-intent aoe";
          intentEl.textContent = `☠️ ${prev.min}–${prev.max} всем`;
          intentEl.title = `Массовая атака по всему отряду (~${prev.min}–${prev.max} ОЗ)`;
        } else if (prev.type === "heavy") {
          intentEl.className = "bu-intent heavy";
          intentEl.textContent = `💥 ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Мощный удар по ${prev.target.name}: ${prev.min}–${prev.max} ОЗ`;
        } else {
          intentEl.className = "bu-intent atk";
          intentEl.textContent = `⚔️ ${prev.min}–${prev.max} → ${prev.target.emoji}`;
          intentEl.title = `Атака по ${prev.target.name}: ${prev.min}–${prev.max} ОЗ`;
        }
        if (prev) intentEl.dataset.hint = intentEl.title;
      }

      const chanceEl = el.querySelector(".bu-chance");
      if (chanceEl) {
        if (activeStats && !dead) {
          const aTile = getTileMods(c, "hero", act.ref);
          const eTile = getTileMods(c, "enemy", e);
          const focusAcc = focusMode ? 0.25 : 0;
          const pct = Math.round(
            calcHitChance(
              activeStats.acc + aTile.acc + focusAcc,
              e.eva + eTile.eva,
            ) * 100,
          );
          chanceEl.textContent = `🎯 ${pct}%`;
          chanceEl.className =
            "bu-chance " + (pct >= 75 ? "good" : pct >= 55 ? "mid" : "low");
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
      const maxF = h.maxFocus ?? 3;
      const pips =
        "⚡".repeat(heroFocus) +
        `<span class="spent">${"·".repeat(Math.max(0, maxF - heroFocus))}</span>`;
      const tileBadge = hTile
        ? `<span class="bhb-tag ${hTile.meta.cls}" data-hint="${esc(`${hTile.meta.emoji} ${hTile.meta.name}: ${hTile.meta.desc}`)}">${hTile.meta.emoji} ${esc(hTile.meta.name)}</span>`
        : "";
      heroBarEl.innerHTML = `
        <span class="bhb-who">${h.emoji} <b>${esc(h.name)}</b></span>
        <span class="bhb-stat" title="ОЗ">❤️ ${h.hp}/${h.maxHp}</span>
        <span class="bhb-stat" title="Защита и уклонение">🛡️ ${st.def + hMods.def} · 💨 ${Math.round((st.eva + hMods.eva) * 100)}%</span>
        <span class="bhb-stat focus-pips" title="Фокус">${pips}</span>
        ${tileBadge}
      `;
    } else {
      heroBarEl.innerHTML = act
        ? `<span class="bhb-who">${act.ref.emoji} <b>${esc(act.ref.name)}</b> — ход врага</span>`
        : `<span class="bhb-who">Бой завершён</span>`;
    }

    const status = c.over
      ? "Бой окончен."
      : c.busy
        ? "…"
        : heroTurn
          ? moveMode
            ? `Выберите свободную клетку (${focusMode ? "⚡ Рывок без траты хода" : "тратит ход"}, Esc — отмена)`
            : focusMode
              ? `⚡ Фокус включён: +25% точн., +15% крит, +2 пробитие или ⚡ Рывок`
              : `Выберите цель и действие`
          : `${esc(act ? act.ref.name : "Враг")} готовится к действию…`;
    battleDefaultStatus = status;
    const statusEl = els.battleRoot.querySelector(".battle-status");
    statusEl.textContent = status;
    statusEl.classList.remove("is-hint");

    const potionCount = s.bag.potion || 0;
    const elixirCount = s.bag.elixir || 0;
    const canHeal = heroTurn && act.ref.hp < act.ref.maxHp;
    const bombs = s.bag.bomb || 0;
    const skillBtns =
      act && act.kind === "hero"
        ? (CLASSES[act.ref.classId].skills || [])
            .map((sid, idx) => {
              const sk = SKILLS[sid];
              const cd = (act.ref.cds && act.ref.cds[sid]) || 0;
              const off =
                !heroTurn || cd > 0 || (sk.needTarget && !selectedTarget);
              return `<button class="btn skill-btn" data-action="combat-skill" data-skill="${sid}" data-hint="${esc(`${sk.emoji} ${sk.name}: ${sk.desc}`)}" title="${esc(sk.desc)}" ${off ? "disabled" : ""}>${sk.emoji} ${sk.name}${cd > 0 ? ` (${cd})` : ""} <kbd>${idx + 2}</kbd></button>`;
            })
            .join("")
        : "";

    const atkLabel = minAtk ? `⚔️ Атака ${minAtk}–${maxAtk}` : "⚔️ Атака";
    const atkHint = `Обычная атака оружием (${minAtk}–${maxAtk} урона до защиты врага)`;
    const focusHint =
      "Потратить 1 Фокус: +25% точности, +15% крита и +2 пробития для атаки/скилла ИЛИ свободный Рывок";
    const moveHint = focusMode
      ? "Рывок за 1 Фокус: перейти на свободную клетку БЕЗ траты хода!"
      : "Перейти на свободную клетку вашей сетки (тратит ход)";
    const defHint =
      "Глухая оборона: входящий урон вдвое меньше до следующего хода";

    els.battleRoot.querySelector(".battle-actions").innerHTML = `
      <div class="ba-row ba-main">
        <button class="btn focus-btn${focusMode ? " active" : ""}" data-action="combat-focus-toggle" data-hint="${focusHint}" ${heroTurn && heroFocus > 0 ? "" : "disabled"}>⚡ Фокус (${heroFocus}) <kbd>F</kbd></button>
        <button class="btn primary" data-action="combat-attack" data-hint="${atkHint}" ${heroTurn && selectedTarget ? "" : "disabled"}>${atkLabel} <kbd>1</kbd></button>
        ${skillBtns}
        <button class="btn${moveMode ? " primary" : ""}" data-action="combat-move-toggle" data-hint="${moveHint}" ${heroTurn ? "" : "disabled"}>${focusMode ? "⚡ Рывок" : "👣 Шаг"} <kbd>4</kbd></button>
        <button class="btn" data-action="combat-defend" data-hint="${defHint}" ${heroTurn ? "" : "disabled"}>🛡️ Защита <kbd>5</kbd></button>
      </div>
      <div class="ba-row ba-util">
        <button class="btn small" data-action="combat-potion" data-item="potion" data-hint="Выпить зелье лечения (+15 ОЗ)" ${canHeal && potionCount > 0 ? "" : "disabled"}>🧪 Зелье (${potionCount})</button>
        ${elixirCount > 0 ? `<button class="btn small" data-action="combat-potion" data-item="elixir" data-hint="Выпить большое зелье (+35 ОЗ)" ${canHeal ? "" : "disabled"}>⚗️ Большое (${elixirCount})</button>` : ""}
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
    animateSlots(slots);
    outcomes.forEach((cls, i) => {
      setTimeout(() => sfx.slot(i, cls !== "fail"), i * 105);
    });
    setTimeout(() => wrap.remove(), 700);
  }

  function battleFx(ev) {
    if (!ev || els.battleRoot.classList.contains("hidden")) return;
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
      }, 140);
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
    } else if (ev.type === "enemy_aoe") {
      pulseClass(ev.a, "fx-lunge-left", 380);
      setTimeout(() => {
        sfx.hit();
        for (const h of ev.hits) {
          if (h.hit) {
            pulseClass(h.targetId, "fx-hit", 400);
            spawnFloat(h.targetId, `−${h.dmg}${h.covered ? " 🧱" : ""}`, "dmg");
            if (h.thornsDmg) {
              pulseClass(ev.a, "fx-hit", 380);
              spawnFloat(ev.a, `−${h.thornsDmg} 🌵`, "dmg");
            }
          } else {
            spawnFloat(h.targetId, "Промах", "miss");
          }
        }
      }, 140);
    } else if (ev.type === "defend") {
      sfx.defend();
      pulseClass(ev.t, "fx-heal", 400);
      spawnFloat(ev.t, ev.heal > 0 ? `🛡️ +${ev.heal} ОЗ` : "🛡️ Защита", "heal");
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

  // ---------- кубиковые события и святилища ----------
  function eventHtml(s) {
    const pe = s.pendingEvent;
    if (pe.kind === "shrine") return shrineHtml(s);
    const def = pe.def;
    if (lastEventRef !== pe) {
      lastEventRef = pe;
      eventHeroId = null;
      eventFocus = 0;
    }
    const meta = STAT_META[def.stat];

    if (!pe.result) {
      const pickedHero = s.party.find((h) => h.id === eventHeroId && h.hp > 0);
      const maxFocusUse = pickedHero
        ? Math.min(pickedHero.focus || 0, def.dice)
        : 0;
      eventFocus = Math.min(eventFocus, maxFocusUse);
      const cards = s.party
        .map((h) => {
          const down = h.hp <= 0;
          const val = h.stats[def.stat];
          const th = statThreshold(val);
          return `<button class="pick-card${eventHeroId === h.id ? " selected" : ""}" data-action="event-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
          <div class="pc-big">${h.emoji}</div>
          <div class="pc-name">${esc(h.name)}</div>
          <div class="pc-sub">${meta.icon} ${meta.name}: ${val} · успех на d6 ≤ ${th} (${Math.round((th / 6) * 100)}%)</div>
          <div class="pc-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus || 0}/${h.maxFocus || 3}${down ? " · без сознания" : ""}</div>
        </button>`;
        })
        .join("");
      const focusPicker = pickedHero
        ? `<div class="focus-event-bar">
            <span>⚡ Вложить Фокус (гарантирует успехи):</span>
            <div class="focus-stepper">
              <button class="btn small" data-action="event-focus" data-delta="-1" ${eventFocus <= 0 ? "disabled" : ""}>−</button>
              <b>${eventFocus} / ${maxFocusUse}</b>
              <button class="btn small" data-action="event-focus" data-delta="1" ${eventFocus >= maxFocusUse ? "disabled" : ""}>＋</button>
            </div>
          </div>`
        : "";
      return `<div class="modal-title">🎲 ${esc(def.title)}</div>
        <div class="modal-sub">${esc(def.text)}</div>
        <div><span class="stat-req">${meta.icon} Проверка: ${meta.name}</span>
        <span class="modal-sub" style="margin-left:8px">${def.dice} куба d6 · нужно успехов: ${def.need}</span></div>
        <div class="modal-section"><h3>Кто попытается?</h3><div class="pick-row">${cards}</div></div>
        ${focusPicker}
        <div class="modal-actions">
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
        if (s.pendingEvent !== pe) return;
        if (used3d) {
          pe._rollState = "done";
          diceAnimating = false;
          refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!localModal) showModal(eventHtml(s));
          setTimeout(
            () => {
              if (s.pendingEvent !== pe) return;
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
      <div class="modal-sub">${esc(hero.name)} (${meta.icon} ${hero.stats[def.stat]}) бросает ${def.dice} куба. Успех на ≤ ${pe.result.threshold}, нужно ${def.need}.</div>`;

    if (pe._rollState === "rolling3d") {
      return `${head}
        <div class="dice-summary" style="margin:24px 0">🎲 Кости катятся…</div>`;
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
        <div class="dice-summary">🎲 Считаем успехи…</div>`;
    }

    const outcome = pe.passed ? def.successText : def.failText;
    return `${head}
      <div class="dice-row">${dice}</div>
      <div class="dice-summary ${pe.passed ? "pass" : "fail"}">Успехов: ${pe.result.successes} из ${def.dice} — ${pe.passed ? "УСПЕХ!" : "ПРОВАЛ"}</div>
      <div class="outcome-text">${esc(outcome)}</div>
      <div class="modal-actions"><button class="btn primary big" data-action="event-continue">Продолжить путь</button></div>`;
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

  function townPartyHtml(s, pickItem) {
    return s.party
      .map((h) => {
        const cls = CLASSES[h.classId];
        const hpPct = Math.round((h.hp / h.maxHp) * 100);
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
              pickItem && pickItem.slot === slot ? " slot-highlight" : "";
            return `<div class="tp-equip rarity-${(it && it.rarity) || "common"}${highlight}" data-slot="${slot}">
              <div class="tp-slot-lbl">${slotLabel(slot)}</div>
              <div class="tp-item-name" style="color:${it ? rm.color : "var(--muted)"}">
                ${it ? `${it.emoji} ${esc(it.name)}` : "— пусто —"}
              </div>
              ${it ? `<div class="tp-item-desc">${esc(itemDesc(it))}</div>` : ""}
            </div>`;
          })
          .join("");
        const pickAttrs = pickItem
          ? `data-action="equip-hero" data-hero="${h.id}" title="Нажать, чтобы купить и надеть на ${esc(h.name)}"`
          : "";
        return `<div class="tp-card${pickItem ? " pickable" : ""}" ${pickAttrs}>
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

  function forgeHtml(s) {
    const shards = s.shards || 0;
    const gold = s.gold;

    // 1. Заточка надетого оружия и доспехов
    const upgCards = [];
    for (const h of s.party) {
      for (const slot of ["weapon", "armor"]) {
        const ref = h[slot];
        const it = getItem(ref);
        if (!it || ref === "none") continue;
        const cost = upgradeCost(ref);
        const rm = RARITIES[it.rarity || "common"];
        const canAfford = cost && shards >= cost.shards && gold >= cost.gold;
        const btn = cost
          ? `<button class="btn small" data-action="forge-upgrade" data-hero="${h.id}" data-slot="${slot}" ${canAfford ? "" : "disabled"}>⚒️ ${cost.shards}🔩 ${cost.gold}🪙</button>`
          : `<span class="forge-max">макс.</span>`;
        upgCards.push(`<div class="shop-item rarity-${it.rarity || "common"}">
          <span class="si-emoji">${it.emoji}</span>
          <div>
            <div class="si-name" style="color:${rm.color}">${esc(it.name)}</div>
            <div class="si-sub">${h.emoji} ${esc(h.name)} · ${slot === "weapon" ? "+1–+1 урон" : "+1 защита"} · ${esc(itemDesc(it))}</div>
          </div>
          ${btn}
        </div>`);
      }
    }

    // Проверка актуальности выбранного донора/аффикса
    if (
      forgeDonorIdx !== null &&
      !getItem(s.stash[forgeDonorIdx])?.affixes?.[forgeAffixIdx]
    ) {
      forgeDonorIdx = null;
      forgeAffixIdx = null;
    }

    // 2. Перенос выбранного аффикса
    let transferBlock = "";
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
      transferBlock = `<div class="modal-section forge-transfer-box">
        <h3>Перенос аффикса «${esc(af.prefix)}» (${esc(itemDesc(af.bonus))})</h3>
        <div class="modal-sub" style="margin-bottom:8px">Донор <b>${esc(donor.name)}</b> будет уничтожен. Выберите цель:</div>
        ${targets.length ? `<div class="pick-row">${targets.join("")}</div>` : `<div class="bag-hint">Нет совместимых предметов без дубликата или со свободным местом (макс. ${MAX_AFFIXES} аффикса).</div>`}
        <div class="modal-actions" style="margin-top:8px"><button class="btn small" data-action="forge-cancel-affix">Отмена</button></div>
      </div>`;
    }

    // 3. Разбор и выбор донора из вещмешка
    const stashBlock = s.stash.length
      ? s.stash
          .map((ref, idx) => {
            const it = getItem(ref);
            const rm = RARITIES[it.rarity || "common"];
            const sv = salvageValue(ref);
            const afBtns = (it.affixes || [])
              .map((af, ai) => {
                const active = forgeDonorIdx === idx && forgeAffixIdx === ai;
                return `<button class="btn small${active ? " primary" : ""}" data-action="forge-pick-affix" data-idx="${idx}" data-af="${ai}" title="${esc(itemDesc(af.bonus))}">✨ ${esc(af.prefix)}</button>`;
              })
              .join("");
            return `<div class="shop-item forge-stash-item rarity-${it.rarity || "common"}">
              <span class="si-emoji">${it.emoji}</span>
              <div style="min-width:0">
                <div class="si-name" style="color:${rm.color}">${esc(it.name)}</div>
                <div class="si-sub">${slotLabel(it.slot)} · ${esc(itemDesc(it))}</div>
                ${afBtns ? `<div class="forge-af-row">${afBtns}</div>` : ""}
              </div>
              <button class="btn small" data-action="forge-salvage" data-idx="${idx}" title="Разобрать предмет на осколки">♻️ +${sv}🔩</button>
            </div>`;
          })
          .join("")
      : `<div class="bag-hint">Вещмешок пуст — найдите трофеи для разбора или переноса аффиксов.</div>`;

    // 4. Инкрустация камнями
    const gems = s.gems || [];
    if (forgeGemIdx !== null && !GEMS[gems[forgeGemIdx]]) forgeGemIdx = null;
    const extractors = s.bag.extractor || 0;

    const gemListHtml = gems.length
      ? gems
          .map((gid, gi) => {
            const g = GEMS[gid];
            if (!g) return "";
            const active = forgeGemIdx === gi;
            const desc = g.all
              ? itemDesc({ ...g.all })
              : `⚔ ${itemDesc({ ...g.weapon })} · 🛡 ${itemDesc({ ...g.other })}`;
            return `<div class="shop-item${g.kind === "weird" ? " gem-weird" : ""}">
              <span class="si-emoji">${g.emoji}</span>
              <div style="min-width:0">
                <div class="si-name">${esc(g.name)}${g.kind === "weird" ? ` <span class="gem-tag">Странный</span>` : ""}</div>
                <div class="si-sub">${esc(desc)}</div>
              </div>
              <button class="btn small${active ? " primary" : ""}" data-action="forge-pick-gem" data-idx="${gi}">${active ? "Выбран" : "Вставить"}</button>
            </div>`;
          })
          .join("")
      : `<div class="bag-hint">Камней в сумке нет — выбивайте их из врагов и сундуков.</div>`;

    let gemTargetBlock = "";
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
            <div class="pc-sub">Гнёзда: ${cur}/${sc} · эффект: ${esc(itemDesc({ ...bonus }))}</div>
          </button>`);
        }
      }
      gemTargetBlock = `<div class="modal-section forge-transfer-box">
        <h3>Вставить ${g.emoji} ${esc(g.name)}</h3>
        ${targets.length ? `<div class="pick-row">${targets.join("")}</div>` : `<div class="bag-hint">Нет экипировки со свободными гнёздами (обычные вещи не имеют гнёзд).</div>`}
        <div class="modal-actions" style="margin-top:8px"><button class="btn small" data-action="forge-cancel-gem">Отмена</button></div>
      </div>`;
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

    return `
      <div class="modal-section"><h3>Заточка экипировки (до +3)</h3><div class="shop-grid">${upgCards.join("")}</div></div>
      ${transferBlock}
      <div class="modal-section"><h3>Разбор и перенос аффиксов (из вещмешка)</h3><div class="shop-grid">${stashBlock}</div></div>
      <div class="modal-section"><h3>💎 Камни инкрустации (клещи: ${extractors}🔧)</h3><div class="shop-grid">${gemListHtml}</div></div>
      ${gemTargetBlock}
      ${socketedGearHtml.length ? `<div class="modal-section"><h3>Вставленные камни (💥 сломать / 🔧 вынуть целым)</h3><div class="shop-grid">${socketedGearHtml.join("")}</div></div>` : ""}
    `;
  }

  function townHtml(s) {
    const cell = s.map.cells.get(s.townKey);
    const hasForge = (cell?.zone || 1) >= 2;
    if (!hasForge) townTab = "shop";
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
          <div class="si-sub">${slotLabel(item.slot)} · ${esc(itemDesc(item))}</div>
        </div>
        <button class="btn small" data-action="buy-equip" data-idx="${idx}" ${gold >= item.price ? "" : "disabled"}><span class="price">${item.price}🪙</span></button>
      </div>`);
    });

    let equipPick = "";
    let pickItem = null;
    if (townTab === "shop" && equipFor !== null) {
      pickItem = cell && cell.shop ? getItem(cell.shop[equipFor]) : null;
      if (pickItem) {
        const cards = s.party
          .map((h) => {
            const cur = getItem(h[pickItem.slot]);
            const diffs = compareItems(pickItem, cur);
            return `<button class="pick-card" data-action="equip-hero" data-hero="${h.id}">
            <div class="pc-big">${h.emoji}</div><div class="pc-name">${esc(h.name)}</div>
            <div class="pc-sub">сейчас: ${cur ? esc(cur.name) : "пусто"}</div>
            <div class="cmp-chips">${formatDiffChips(diffs)}</div></button>`;
          })
          .join("");
        equipPick = `<div class="modal-section"><h3>Кому надеть «${esc(pickItem.name)}»? (старая вещь уйдёт в сумку)</h3>
          <div class="pick-row">${cards}</div>
          <div class="modal-actions"><button class="btn small" data-action="equip-cancel">Отмена</button></div></div>`;
      } else {
        equipFor = null;
      }
    }

    const sellBlock = s.stash.length
      ? `<div class="modal-section"><h3>Продать из вещмешка</h3>
      <div class="shop-grid">${s.stash
        .map((ref, idx) => {
          const it = getItem(ref);
          const val = itemValue(it);
          const rMeta = RARITIES[it.rarity || "common"];
          return `<div class="shop-item compareable rarity-${it.rarity || "common"}" data-compare-stash="${idx}">
          <span class="si-emoji">${it.emoji}</span>
          <div><div class="si-name" style="color:${rMeta.color}">${esc(it.name)}</div><div class="si-sub">${slotLabel(it.slot)} · ${esc(itemDesc(it))}</div></div>
          <button class="btn small" data-action="stash-sell" data-idx="${idx}">+<span class="price">${val}🪙</span></button>
        </div>`;
        })
        .join("")}</div></div>`
      : "";

    const tabBar = hasForge
      ? `<div class="town-tabs">
          <button class="btn small${townTab === "shop" ? " primary" : ""}" data-action="town-tab" data-tab="shop">🛒 Лавка</button>
          <button class="btn small${townTab === "forge" ? " primary" : ""}" data-action="town-tab" data-tab="forge">⚒️ Кузница</button>
          <span class="town-shards" title="Осколки для заточки и переноса аффиксов">🔩 ${shards}</span>
        </div>`
      : "";

    const body =
      townTab === "forge"
        ? forgeHtml(s)
        : `<div class="modal-section"><h3>Лавка</h3><div class="shop-grid">${shopItems.join("")}</div></div>
           ${equipPick}
           ${sellBlock}`;

    const needRest = s.party.some(
      (h) => h.hp > 0 && (h.hp < h.maxHp || (h.focus ?? 0) < (h.maxFocus ?? 3)),
    );
    return `<div class="town-layout">
      <div class="town-main">
        <div class="modal-title">🏰 ${esc(cell ? cell.name || "Город" : "Город")}</div>
        <div class="modal-sub">Золото: <b class="price">${gold}🪙</b>${hasForge ? ` · Осколки: <b class="forge-shards">${shards}🔩</b> · В городе работает Кузница.` : " · Наведите на предмет в лавке для сравнения с экипировкой отряда."}</div>
        ${tabBar}
        ${body}
        <div class="modal-actions">
          <button class="btn" data-action="rest" ${gold >= 15 && needRest ? "" : "disabled"}>🛏️ Ночлег — 15🪙 (ОЗ и Фокус)</button>
          <button class="btn primary" data-action="leave-town">Покинуть город</button>
        </div>
      </div>
      <aside class="town-party">
        <div class="panel-title" style="margin-top:0">Отряд и экипировка</div>
        ${townPartyHtml(s, pickItem)}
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
    const isShop = card.dataset.compareShop !== undefined;
    const idx = Number(
      isShop ? card.dataset.compareShop : card.dataset.compareStash,
    );
    const ref = isShop ? cell?.shop?.[idx] : s.stash[idx];
    const item = getItem(ref);
    if (!item || !els.shopTip) {
      hideShopTip();
      return;
    }

    const tipKey = (isShop ? "shop:" : "stash:") + idx;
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
          const diffs = compareItems(item, cur);
          const fitBadge =
            item.slot === "weapon" && item.stat
              ? item.stat === CLASSES[h.classId].primary
                ? `<span class="cmp-fit ok">✓ профиль</span>`
                : `<span class="cmp-fit warn">не профиль</span>`
              : "";
          return `<div class="cmp-row">
            <div class="cmp-hero">
              <span>${h.emoji} <b>${esc(h.name)}</b></span>
              ${fitBadge}
              <span class="cmp-cur">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}</span>
            </div>
            <div class="cmp-chips">${formatDiffChips(diffs)}</div>
          </div>`;
        })
        .join("");

      els.shopTip.innerHTML = `<div class="st-head">
          <span class="st-emoji">${item.emoji}</span>
          <div>
            <div class="st-name" style="color:${rMeta.color}">${esc(item.name)}</div>
            <div class="st-sub">${rMeta.name} · ${slotLabel(item.slot)} · ${esc(itemDesc(item))}</div>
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
    if (loot.chest) {
      lines.push(
        `🎁 Сундук подземелья: +${loot.chest.gold} золота, ${loot.chest.potions}× зелье, ${CONSUMABLES[loot.chest.bonusDrop].emoji} ${CONSUMABLES[loot.chest.bonusDrop].name}, +${loot.chest.xp} опыта.`,
      );
      if (loot.chest.gem && GEMS[loot.chest.gem]) {
        const g = GEMS[loot.chest.gem];
        lines.push(
          `💎 Камень из сундука: ${g.emoji} ${g.name}${g.kind === "weird" ? " (Странный!)" : ""}.`,
        );
      }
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
            const diffs = compareItems(it, cur);
            const fitBadge =
              it.slot === "weapon" && it.stat
                ? it.stat === CLASSES[h.classId].primary
                  ? `<span class="cmp-fit ok">✓ профиль</span>`
                  : `<span class="cmp-fit warn">не профиль</span>`
                : "";
            return `<button class="pick-card loot-hero-pick" data-action="loot-equip" data-loot-idx="${idx}" data-hero="${h.id}">
              <div class="cmp-hero">
                <span>${h.emoji} <b>${esc(h.name)}</b></span>
                ${fitBadge}
              </div>
              <div class="pc-sub">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)}` : "пусто"}</div>
              <div class="cmp-chips">${formatDiffChips(diffs)}</div>
              <div class="loot-pick-cta">👕 Надеть</div>
            </button>`;
          })
          .join("");

        return `<div class="loot-card rarity-${it.rarity || "common"}${animCls}">
          <div class="loot-card-head">
            <span class="si-emoji">${it.emoji}</span>
            <div>
              <div class="si-name" style="color:${rm.color}">${esc(it.name)} (${rm.name})</div>
              <div class="si-sub">${slotLabel(it.slot)} · ${esc(itemDesc(it))}</div>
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
    return `<div class="modal-title">📖 Правила похода</div>
      <ul class="help-list">
        <li><b>Цель:</b> дойти до Цитадели 👑 на краю карты и победить Лича-Короля. На ходу ${BOSS_WARN_TURN} он пробуждается и становится сильнее — не мешкайте!</li>
        <li><b>Движение:</b> у отряда 4 очка движения (ОД) на ход. Равнина/лес — 1 ОД, горы/топи — 2 ОД. Кликайте по подсвеченным гексам; пробел или кнопка — конец хода.</li>
        <li><b>Туман войны:</b> видно на 2 гекса вокруг отряда. Разведанное запоминается.</li>
        <li><b>Кубики судьбы:</b> случайные испытания решаются броском 5×d6. Характеристика героя задаёт порог успеха на каждом кубе; нужно большинство — 3+ успеха.</li>
        <li><b>Бой:</b> очерёдность по скорости. Атака, защита (урон ÷2), зелье или побег. Павшие герои встают после победы; если пал весь отряд — конец.</li>
        <li><b>Города 🏰:</b> зелья, оружие, доспехи и ночлег. <b>Подземелья 💀:</b> стражи и сундук. <b>Святилища 🗿:</b> +1 к характеристике. <b>Камни знаний 📜:</b> опыт.</li>
        <li><b>Угроза 💀:</b> растёт каждый ход — засады чаще, враги злее (ярус 1→3).</li>
        <li><b>Карта:</b> перетаскивание — панорама, колесо — масштаб, ⌖ — к отряду. H — эта справка.</li>
        <li><b>Сохранение:</b> 💾 в любой момент путешествия (localStorage браузера).</li>
      </ul>
      <div class="modal-actions"><button class="btn primary" data-action="close-local">В путь!</button></div>`;
  }

  function newGameHtml() {
    return `<div class="modal-title">⚔️ Новый поход</div>
      <div class="modal-sub">Введите сид мира (или оставьте случайный). Один сид — один и тот же мир.</div>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="seed-input" type="text" value="${esc(randomSeed())}" maxlength="40"
          style="flex:1;background:#10141d;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:9px 12px;font-size:14px">
        <button class="btn" data-action="random-seed">🎲</button>
      </div>
      <div class="modal-actions">
        <button class="btn" data-action="close-local">Отмена</button>
        <button class="btn primary big" data-action="restart-seed">Начать поход</button>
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

  function stashModalHtml(s, idx) {
    const item = getItem(s.stash[idx]);
    if (!item) return "";
    const rMeta = RARITIES[item.rarity || "common"];
    const cards = s.party
      .map((h) => {
        const cur = getItem(h[item.slot]);
        return `<button class="pick-card" data-action="stash-equip" data-idx="${idx}" data-hero="${h.id}">
        <div class="pc-big">${h.emoji}</div>
        <div class="pc-name">${esc(h.name)}</div>
        <div class="pc-sub">сейчас: ${cur ? `${cur.emoji} ${esc(cur.name)} (${esc(itemDesc(cur))})` : "пусто"}</div>
      </button>`;
      })
      .join("");
    return `<div class="modal-title" style="color:${rMeta.color}">${item.emoji} ${esc(item.name)}</div>
      <div class="modal-sub">${rMeta.name} · ${slotLabel(item.slot)}<br>${esc(itemDesc(item))}</div>
      <div class="modal-section"><h3>Надеть на героя</h3><div class="pick-row">${cards}</div></div>
      <div class="modal-actions">
        <button class="btn danger" data-action="stash-drop" data-idx="${idx}">Выбросить</button>
        <button class="btn" data-action="close-local">Закрыть</button>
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
      const t = TERRAINS[cell.terrain];
      const reach = game.getReachable().get(key);
      const parts = [
        `<div class="tip-title">${cell.poi ? POI_META[cell.poi].emoji + " " + (cell.name || POI_META[cell.poi].name) : t.name}</div>`,
      ];
      if (cell.terrain !== "water") {
        parts.push(
          cell.zone === 3
            ? `<div class="tip-zone z3">⚠️ Проклятые земли (Ур. 3)</div>`
            : cell.zone === 2
              ? `<div class="tip-zone z2">🍂 Осенние земли (Ур. 2)</div>`
              : `<div class="tip-zone z1">Пограничье (Ур. 1)</div>`,
        );
      }
      if (cell.poi)
        parts.push(
          `<div class="tip-sub">${POI_META[cell.poi].desc}${cell.used ? " (уже использовано)" : ""}</div>`,
        );
      if (cell.terrain !== "water")
        parts.push(
          `<div class="tip-sub">${t.name} · цена: ${t.cost} ОД${reach ? ` · дойти за ${reach.cost} ОД` : ""}</div>`,
        );
      else parts.push(`<div class="tip-sub">Непроходимо</div>`);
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
    lootState = null;
    diceAnimating = false;
    selectedTarget = null;
    moveMode = false;
    focusMode = false;
    eventHeroId = null;
    eventFocus = 0;
    shrineHeroId = null;
    equipFor = null;
    townTab = "shop";
    forgeDonorIdx = null;
    forgeAffixIdx = null;
    forgeGemIdx = null;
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

  els.modalBox.addEventListener("mousemove", (e) => {
    if (game.state.phase !== "town" || localModal) {
      hideShopTip();
      return;
    }
    const card = e.target.closest("[data-compare-shop], [data-compare-stash]");
    if (!card) {
      hideShopTip();
      return;
    }
    showShopTip(card, e.clientX, e.clientY);
  });
  els.modalBox.addEventListener("mouseleave", hideShopTip);

  const setTlHighlight = (uid, on) => {
    if (!uid) return;
    els.battleRoot
      .querySelectorAll(`[data-uid="${uid}"], [data-tl-uid="${uid}"]`)
      .forEach((node) => node.classList.toggle("tl-hover", on));
  };

  els.battleRoot.addEventListener("mouseover", (e) => {
    const tlNode = e.target.closest("[data-tl-uid], .battle-unit[data-uid]");
    if (tlNode) {
      setTlHighlight(tlNode.dataset.tlUid || tlNode.dataset.uid, true);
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
      case "save":
        game.save();
        break;
      case "load":
        game.load();
        break;
      case "help":
        localModal === "help" ? closeLocal() : openLocal("help", helpHtml());
        break;
      case "new-game":
        openLocal("newgame", newGameHtml());
        break;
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
        const input = document.getElementById("seed-input");
        const seed = (input && input.value.trim()) || randomSeed();
        localModal = null;
        game.restart(seed);
        break;
      }
      case "random-seed": {
        const input = document.getElementById("seed-input");
        if (input) input.value = randomSeed();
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
        const heroTurn = act && act.kind === "hero" && !s.combat?.over;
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
      case "combat-potion":
        moveMode = false;
        focusMode = false;
        game.combatAction(
          "potion",
          el.dataset.item || ((s.bag.potion || 0) > 0 ? "potion" : "elixir"),
        );
        break;
      case "combat-flee":
        moveMode = false;
        focusMode = false;
        game.combatAction("flee");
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
      case "buy-consumable":
        game.buyConsumable(el.dataset.item);
        break;
      case "buy-equip": {
        const idx = Number(el.dataset.idx);
        equipFor = Number.isInteger(idx) ? idx : null;
        refresh();
        break;
      }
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
        game.equipFromStash(Number(el.dataset.idx), el.dataset.hero);
        hideModal();
        break;
      case "town-tab":
        townTab = el.dataset.tab === "forge" ? "forge" : "shop";
        equipFor = null;
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        forgeGemIdx = null;
        hideShopTip();
        refresh();
        break;
      case "forge-pick-gem":
        forgeGemIdx = Number(el.dataset.idx);
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        refresh();
        break;
      case "forge-cancel-gem":
        forgeGemIdx = null;
        refresh();
        break;
      case "forge-socket-gem": {
        const gi = forgeGemIdx;
        forgeGemIdx = null;
        if (gi !== null) {
          game.socketGemToHero(el.dataset.hero, el.dataset.slot, gi);
        }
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
      case "stash-sell":
        forgeDonorIdx = null;
        forgeAffixIdx = null;
        game.sellStashItem(Number(el.dataset.idx));
        break;
      case "stash-drop":
        localModal = null;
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
      case "leave-town":
        equipFor = null;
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
        act.kind === "hero"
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
        if (sk && cd <= 0 && (!sk.needTarget || selectedTarget)) {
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

    if (e.code === "Space") {
      e.preventDefault();
      if (!localModal && s.phase === "explore") game.endTurn();
    } else if (e.code === "KeyH") {
      if (localModal === "help") closeLocal();
      else if (!localModal && s.phase === "explore")
        openLocal("help", helpHtml());
    } else if (e.code === "Escape") {
      if (localModal) closeLocal();
      else if (s.phase === "town") {
        equipFor = null;
        game.leaveTown();
      }
    }
  });

  return view;
}
