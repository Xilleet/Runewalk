import { tweenNumber } from "../anim.js";
import {
  activeUnit,
  getSkillSupports,
  heroCombatStats,
  supportSlotsForHero,
} from "../combat.js";
import { contractZoneLabel } from "../contracts.js";
import {
  CLASSES,
  CONSUMABLES,
  MAX_ACTIVE_CONTRACTS,
  PERKS,
  RARITIES,
  SKILLS,
  STAT_META,
  SUPPORT_GEMS,
  TIME_META,
  TRAITS,
  WEAPON_FAMILIES,
  ZONES,
} from "../data.js";
import { hexKey } from "../hex.js";
import { getItem, itemDesc, slotLabel } from "../loot.js";
import { music } from "../music.js";
import { setParticleMode } from "../particles.js";
import { GEMS, gemBonusForSlot, socketsForItem } from "../sockets.js";
import {
  AP_PER_TURN,
  bossWakeTurn,
  currentHour,
  dayPhase,
  xpNext,
} from "../state.js";
import { getWeatherDescription } from "../weather.js";
import { setWeatherFxMode } from "../weatherFx.js";
import { esc } from "./util.js";

export function createHud(ctx) {
  const { game, els, uiState, api } = ctx;

  function refresh() {
    const s = game.state;
    els.turn.textContent = s.turn;
    if (uiState.shownGold === null) {
      els.gold.textContent = s.gold;
      uiState.shownGold = s.gold;
    } else if (uiState.shownGold !== s.gold) {
      tweenNumber(els.gold, uiState.shownGold, s.gold);
      uiState.shownGold = s.gold;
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
    music.play(api.desiredTrack());
    if (s.phase === "combat") {
      const b = s.combat?.biome;
      if (b === "boss" || b === "dungeon") setParticleMode("sparks");
      else if (
        b === "mountain" ||
        b === "frozen_lake" ||
        (b && b.startsWith("snow_"))
      ) {
        setParticleMode("snow");
      } else if (
        b === "forest" ||
        b === "swamp" ||
        b === "deadwood" ||
        b === "blight"
      ) {
        setParticleMode("spores");
      } else if (b && b.startsWith("autumn_")) setParticleMode("leaves");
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
      const weakPct = Math.min(30, (s.lichWeakened || 0) * 10);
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

    if (uiState.localModal) return; // локальные модалки не перестраиваем
    api.renderPhaseModal(s);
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
        const canEditMeta =
          s.phase === "explore" ||
          s.phase === "town" ||
          (s.phase === "event" && s.pendingEvent?.kind === "dungeon_between");
        const pendingLvCount = Array.isArray(h.pendingLevelUps)
          ? h.pendingLevelUps.length
          : 0;
        const lvlEl =
          pendingLvCount > 0
            ? `<button class="hero-lvl levelup-ready" data-action="open-levelup" data-hero="${h.id}" ${canEditMeta ? "" : "disabled"} title="${canEditMeta ? `Доступно улучшений: ${pendingLvCount} — нажмите, чтобы выбрать` : "Выберите улучшение после боя"}">⬆️ ур. ${h.level} (+${pendingLvCount})</button>`
            : `<div class="hero-lvl">ур. ${h.level}</div>`;
        const perksHtml =
          Array.isArray(h.perks) && h.perks.length
            ? `<div class="hero-perks">${h.perks
                .map((pid) => {
                  const pk = PERKS[pid];
                  if (!pk) return "";
                  return `<span class="perk-chip" data-party-tip="perk:${h.id}:${pid}">${pk.emoji} <span class="pk-short">${esc(pk.name)}</span></span>`;
                })
                .join("")}</div>`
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
          const wSk =
            it.slot === "weapon" && it.weaponSkill && SKILLS[it.weaponSkill]
              ? `<span class="es-wskill" title="Навык оружия: ${esc(SKILLS[it.weaponSkill].name)}">${SKILLS[it.weaponSkill].emoji}</span>`
              : "";
          const shortLabel =
            it.slot === "weapon" && it.family && WEAPON_FAMILIES[it.family]
              ? WEAPON_FAMILIES[it.family].label
              : slotLabel(slot);
          return `<div class="equip-slot rarity-${it.rarity || "common"}" data-party-tip="equip:${h.id}:${slot}">
            <div class="es-top">
              <span class="es-left"><span class="es-ico">${it.emoji}</span>${star}${upg}${wSk}</span>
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
            <div class="hero-class">${cls.name}${Array.isArray(h.traits) && h.traits.length ? ` <span class="hero-traits">${h.traits.map((tid) => (TRAITS[tid] ? `<span class="trait-dot" data-party-tip="trait:${h.id}:${tid}">${TRAITS[tid].emoji}</span>` : "")).join("")}</span>` : ""}</div>
          </div>
          <div class="hero-head-right">
            ${injBadge}
            ${lvlEl}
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
        ${perksHtml}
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
      <button class="btn small${uiState.bagTab === "cons" ? " primary" : ""}" data-action="bag-tab" data-tab="cons" title="Расходники">🧪</button>
      <button class="btn small${uiState.bagTab === "stash" ? " primary" : ""}" data-action="bag-tab" data-tab="stash" title="Вещмешок с трофеями">🎒 ${s.stash.length}</button>
      <button class="btn small${uiState.bagTab === "gems" ? " primary" : ""}" data-action="bag-tab" data-tab="gems" title="Камни инкрустации">💎 ${gems.length}</button>
      <button class="btn small${uiState.bagTab === "supports" ? " primary" : ""}" data-action="bag-tab" data-tab="supports" title="Камни поддержки навыков">💠 ${sups.length}</button>
    </div>`;

    let body = "";
    if (uiState.bagTab === "cons") {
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
      const combatBuffBtns = [
        "warm_brew",
        "salamander_salve",
        "clarity_tea",
        "holy_oil",
      ]
        .filter((id) => (s.bag[id] || 0) > 0)
        .map((id) => btnFor(id, "бой"))
        .join("");
      body = `<div class="bag-section-lbl">В пути</div>
        ${fieldIds.map((id) => btnFor(id)).join("")}
        <div class="bag-section-lbl">Бой и Кузница</div>
        ${btnFor("bomb", "бой")}${btnFor("extractor", "кузница")}${combatBuffBtns}
        <div class="bag-hint">Кликните по припасу, чтобы применить его.</div>`;
    } else if (uiState.bagTab === "stash") {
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
    } else if (uiState.bagTab === "supports") {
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
          `<div class="bag-hint">Камни вставляются в Кузнице городов Зон 2–4.</div>`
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

  return {
    refresh,
    renderParty,
    socketPipsHtml,
    renderBag,
    renderContracts,
    renderLog,
  };
}
