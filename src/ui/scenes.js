import { CLASSES, CONSUMABLES, STAT_META, TRAITS } from "../data.js";
import { DICE_FACES, eventDiceForHero, statThreshold } from "../dice.js";
import { roll3dDice } from "../dice3d.js";
import { BOSS_PHASES, summarizeEnemies } from "../dungeon.js";
import { checkEventChoice } from "../events.js";
import { sfx } from "../sfx.js";
import { esc } from "./util.js";

export function createScenes(ctx) {
  const { game, els, uiState, api } = ctx;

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

  function eventHtml(s) {
    const pe = s.pendingEvent;
    if (pe.kind === "shrine") return shrineHtml(s);
    if (pe.kind === "dungeon_entry") return dungeonEntryHtml(s);
    if (pe.kind === "dungeon_between") return dungeonBetweenHtml(s);
    if (pe.kind === "boss_between") return bossBetweenHtml(s);
    if (pe.kind === "traits_reveal") return traitsRevealHtml(s);
    const def = pe.def;
    if (uiState.lastEventRef !== pe) {
      uiState.lastEventRef = pe;
      uiState.eventHeroId = null;
      uiState.eventFocus = 0;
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
      const pickedHero = s.party.find(
        (h) => h.id === uiState.eventHeroId && h.hp > 0,
      );
      const maxFocusUse = pickedHero
        ? Math.min(pickedHero.focus || 0, Math.max(0, ch.need - 1), 2)
        : 0;
      uiState.eventFocus = Math.min(uiState.eventFocus, maxFocusUse);
      const cards = s.party
        .map((h) => {
          const down = h.hp <= 0;
          const val = h.stats[ch.stat];
          const th = statThreshold(val);
          const hDice = eventDiceForHero(h, ch.stat, ch.dice);
          const extraTag = hDice > ch.dice ? ` · <b>🎲${hDice}</b>` : "";
          const fatWarn = h.traits?.includes("fatalist")
            ? ` · <span style="color:#ff9c94">🦉 провал: −1⚡</span>`
            : "";
          return `<button class="pick-card${uiState.eventHeroId === h.id ? " selected" : ""}" data-action="event-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
          <div class="pc-big">${h.emoji}</div>
          <div class="pc-name">${esc(h.name)}</div>
          <div class="pc-sub">${meta.icon} ${meta.name}: ${val} · успех на d6 ≤ ${th} (${Math.round((th / 6) * 100)}%)${extraTag}</div>
          <div class="pc-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus || 0}/${h.maxFocus || 3}${fatWarn}${down ? " · без сознания" : ""}</div>
        </button>`;
        })
        .join("");

      let focusPicker = "";
      if (pickedHero) {
        const th = statThreshold(pickedHero.stats[ch.stat]);
        const pDice = eventDiceForHero(pickedHero, ch.stat, ch.dice);
        const remDice = pDice - uiState.eventFocus;
        const remNeed = Math.max(0, ch.need - uiState.eventFocus);
        const winPct = Math.round(
          api.binomAtLeast(remDice, th / 6, remNeed) * 100,
        );
        const breakdown =
          remNeed === 0
            ? `Все ${ch.need} успеха гарантированы Фокусом · шанс: <b>100%</b>`
            : `${uiState.eventFocus > 0 ? `Гарантировано ${uiState.eventFocus} · нужно ещё ${remNeed} из ${remDice} куб.` : `Нужно ${remNeed} из ${remDice} куб.`} · шанс успеха: <b>${winPct}%</b>`;
        focusPicker = `<div class="focus-event-bar">
            <span>⚡ Вложить Фокус (макс. 2, минимум 1 куб бросается):</span>
            <div class="focus-stepper">
              <button class="btn small" data-action="event-focus" data-delta="-1" ${uiState.eventFocus <= 0 ? "disabled" : ""}>−</button>
              <b>${uiState.eventFocus} / ${maxFocusUse}</b>
              <button class="btn small" data-action="event-focus" data-delta="1" ${uiState.eventFocus >= maxFocusUse ? "disabled" : ""}>＋</button>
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
          <button class="btn primary big" data-action="event-roll" ${uiState.eventHeroId ? "" : "disabled"}>🎲 Бросить кости${uiState.eventFocus > 0 ? ` (⚡ −${uiState.eventFocus})` : ""}</button>
        </div>`;
    }

    // результат: сначала отыгрываем 3D-бросок (или 2D-анимацию при фоллбэке), и только потом показываем вердикт
    const hero = s.party.find((h) => h.id === pe.heroId);
    if (!pe._rollState) {
      pe._rollState = "rolling3d";
      sfx.dice();
      uiState.diceAnimating = true;
      roll3dDice(pe.result.rolls.map((r) => r.v)).then((used3d) => {
        if (game.state.pendingEvent !== pe || pe._rollState === "done") return;
        if (used3d) {
          pe._rollState = "done";
          uiState.diceAnimating = false;
          api.refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!uiState.localModal) api.showModal(eventHtml(game.state));
          setTimeout(
            () => {
              if (game.state.pendingEvent !== pe || pe._rollState === "done")
                return;
              pe._rollState = "done";
              uiState.diceAnimating = false;
              api.refresh();
            },
            pe.result.rolls.length * 280 + 450,
          );
        }
      });
    }

    const rolledTotal = pe.diceCount || ch.dice;
    const head = `<div class="modal-title">🎲 ${esc(def.title)}</div>
      <div class="modal-sub">${esc(hero.name)} (${meta.icon} ${hero.stats[ch.stat]}) бросает ${rolledTotal} куб. Успех на ≤ ${pe.result.threshold}, нужно ${ch.need}.</div>`;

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
      <div class="dice-summary ${pe.passed ? "pass" : "fail"}">Успехов: ${pe.result.successes} из ${rolledTotal} — ${pe.passed ? "УСПЕХ!" : "ПРОВАЛ"}</div>
      <div class="outcome-text">${esc(outcome)}</div>
      <div class="modal-actions"><button class="btn primary big" data-action="event-continue">Продолжить путь</button></div>`;
  }

  function dungeonEntryHtml(s) {
    const pe = s.pendingEvent;
    const run = s.dungeonRun;
    if (!run) return "";
    if (uiState.lastEventRef !== pe) {
      uiState.lastEventRef = pe;
      uiState.eventHeroId = null;
      uiState.eventFocus = 0;
    }
    const th = run.theme;
    const meta = STAT_META[th.stat];
    const r1Preview = summarizeEnemies(run.rooms[0]);
    const r3Preview = summarizeEnemies(run.rooms[2]);

    if (!pe.result) {
      const pickedHero = s.party.find(
        (h) => h.id === uiState.eventHeroId && h.hp > 0,
      );
      const maxFocusUse = pickedHero
        ? Math.min(pickedHero.focus || 0, Math.max(0, th.need - 1), 2)
        : 0;
      uiState.eventFocus = Math.min(uiState.eventFocus, maxFocusUse);
      const cards = s.party
        .map((h) => {
          const down = h.hp <= 0;
          const val = h.stats[th.stat];
          const thVal = statThreshold(val);
          const hDice = eventDiceForHero(h, th.stat, th.dice);
          const extraTag = hDice > th.dice ? ` · <b>🎲${hDice}</b>` : "";
          return `<button class="pick-card${uiState.eventHeroId === h.id ? " selected" : ""}" data-action="event-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
            <div class="pc-big">${h.emoji}</div>
            <div class="pc-name">${esc(h.name)}</div>
            <div class="pc-sub">${meta.icon} ${meta.name}: ${val} · успех на d6 ≤ ${thVal} (${Math.round((thVal / 6) * 100)}%)${extraTag}</div>
            <div class="pc-sub">ОЗ: ${h.hp}/${h.maxHp} · ⚡ ${h.focus || 0}/${h.maxFocus || 3}${down ? " · без сознания" : ""}</div>
          </button>`;
        })
        .join("");

      let focusPicker = "";
      if (pickedHero) {
        const thVal = statThreshold(pickedHero.stats[th.stat]);
        const pDice = eventDiceForHero(pickedHero, th.stat, th.dice);
        const remDice = pDice - uiState.eventFocus;
        const remNeed = Math.max(0, th.need - uiState.eventFocus);
        const winPct = Math.round(
          api.binomAtLeast(remDice, thVal / 6, remNeed) * 100,
        );
        const breakdown =
          remNeed === 0
            ? `Все ${th.need} успеха гарантированы Фокусом · шанс: <b>100%</b>`
            : `${uiState.eventFocus > 0 ? `Гарантировано ${uiState.eventFocus} · нужно ещё ${remNeed} из ${remDice} куб.` : `Нужно ${remNeed} из ${remDice} куб.`} · шанс успеха: <b>${winPct}%</b>`;
        focusPicker = `<div class="focus-event-bar">
            <span>⚡ Вложить Фокус (макс. 2):</span>
            <div class="focus-stepper">
              <button class="btn small" data-action="event-focus" data-delta="-1" ${uiState.eventFocus <= 0 ? "disabled" : ""}>−</button>
              <b>${uiState.eventFocus} / ${maxFocusUse}</b>
              <button class="btn small" data-action="event-focus" data-delta="1" ${uiState.eventFocus >= maxFocusUse ? "disabled" : ""}>＋</button>
            </div>
            <div class="focus-chance">${breakdown}</div>
          </div>`;
      }

      const bombs = s.bag.bomb || 0;
      const delayTxt = s.bossEmpowered
        ? "ослабит Лича на −10% ОЗ"
        : `отсрочит усиление Лича на +${run.zone >= 2 ? 3 : 2} х.`;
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
          <button class="btn primary big" data-action="dungeon-roll" ${uiState.eventHeroId ? "" : "disabled"}>🎲 ${esc(th.checkLabel)}${uiState.eventFocus > 0 ? ` (⚡ −${uiState.eventFocus})` : ""}</button>
        </div>`;
    }

    const hero = s.party.find((h) => h.id === pe.heroId);
    if (!pe._rollState) {
      pe._rollState = "rolling3d";
      sfx.dice();
      uiState.diceAnimating = true;
      roll3dDice(pe.result.rolls.map((r) => r.v)).then((used3d) => {
        if (game.state.pendingEvent !== pe || pe._rollState === "done") return;
        if (used3d) {
          pe._rollState = "done";
          uiState.diceAnimating = false;
          api.refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!uiState.localModal) api.showModal(eventHtml(game.state));
          setTimeout(
            () => {
              if (game.state.pendingEvent !== pe || pe._rollState === "done")
                return;
              pe._rollState = "done";
              uiState.diceAnimating = false;
              api.refresh();
            },
            pe.result.rolls.length * 280 + 450,
          );
        }
      });
    }

    const rolledTotal = pe.diceCount || th.dice;
    const head = `<div class="modal-title">💀 ${esc(th.title)}</div>
      <div class="modal-sub">${esc(hero.name)} (${meta.icon} ${hero.stats[th.stat]}) бросает ${rolledTotal} куб. Успех на ≤ ${pe.result.threshold}, нужно ${th.need}.</div>`;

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
      <div class="dice-summary ${pe.passed ? "pass" : "fail"}">Успехов: ${pe.result.successes} из ${rolledTotal} — ${pe.passed ? "УСПЕХ!" : "ПРОВАЛ"}</div>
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
    if (uiState.lastEventRef !== s.pendingEvent) {
      uiState.lastEventRef = s.pendingEvent;
      uiState.shrineHeroId = null;
    }
    const cards = s.party
      .map((h) => {
        const down = h.hp <= 0;
        return `<button class="pick-card${uiState.shrineHeroId === h.id ? " selected" : ""}" data-action="shrine-hero" data-hero="${h.id}" ${down ? "disabled" : ""}>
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
          `<button class="btn" data-action="shrine-stat" data-stat="${k}" ${uiState.shrineHeroId ? "" : "disabled"}>${m.icon} +1 ${m.name}</button>`,
      )
      .join("");
    return `<div class="modal-title">🗿 Святилище</div>
      <div class="modal-sub">Тёплый свет струится из трещин древнего идола. Выберите героя и благословение — святилище сработает лишь раз.</div>
      <div class="modal-section"><h3>Герой</h3><div class="pick-row">${cards}</div></div>
      <div class="modal-section"><h3>Благословение</h3><div class="combat-actions">${statBtns}</div></div>`;
  }

  function traitsRevealHtml(s) {
    const pe = s.pendingEvent;
    if (!pe || pe.kind !== "traits_reveal") return "";

    if (!pe.rolled) {
      const silhouettes = s.party
        .map(
          (h) => `<div class="pick-card trait-card" style="cursor:default">
            <div class="pc-big">${h.emoji}</div>
            <div class="pc-name">${esc(h.name)}</div>
            <div class="pc-sub">${esc(CLASSES[h.classId].name)}</div>
            <div class="trait-mystery">❓ Черты судьбы сокрыты</div>
          </div>`,
        )
        .join("");
      return `<div class="modal-title">🎲 Судьба отряда</div>
        <div class="modal-sub">Перед тем как распахнутся врата первого города, кости решат нрав каждого спутника. У каждого героя — <b>1–2 постоянные черты</b>.</div>
        <div class="pick-row">${silhouettes}</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn primary big" data-action="traits-roll">🎲 Бросить кости судьбы</button>
        </div>`;
    }

    if (!pe._rollState) {
      pe._rollState = "rolling3d";
      sfx.dice();
      uiState.diceAnimating = true;
      roll3dDice(pe.dice).then((used3d) => {
        if (game.state.pendingEvent !== pe || pe._rollState === "done") return;
        if (used3d) {
          pe._rollState = "done";
          uiState.diceAnimating = false;
          api.refresh();
        } else {
          pe._rollState = "rolling2d";
          if (!uiState.localModal) api.showModal(eventHtml(game.state));
          setTimeout(
            () => {
              if (game.state.pendingEvent !== pe || pe._rollState === "done")
                return;
              pe._rollState = "done";
              uiState.diceAnimating = false;
              api.refresh();
            },
            pe.dice.length * 280 + 450,
          );
        }
      });
    }

    if (pe._rollState === "rolling3d") {
      return `<div class="modal-title">🎲 Судьба отряда</div>
        <div class="dice-summary" style="margin:24px 0">🎲 Кости судьбы катятся…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const animate2d = pe._rollState === "rolling2d";
    const diceRow = pe.dice
      .map(
        (v, i) =>
          `<span class="die ok" style="${animate2d ? `animation-delay:${i * 0.28}s` : "animation:none"}">${DICE_FACES[v - 1]}</span>`,
      )
      .join("");

    if (animate2d) {
      return `<div class="modal-title">🎲 Судьба отряда</div>
        <div class="dice-row">${diceRow}</div>
        <div class="dice-summary">🎲 Читаем знаки судьбы…</div>
        <div class="modal-actions" style="justify-content:center">
          <button class="btn small" data-action="skip-dice">Пропустить ⏭️ <kbd>␣</kbd></button>
        </div>`;
    }

    const cards = s.party
      .map((h, i) => {
        const traitList = (h.traits || [])
          .map((id) => TRAITS[id])
          .filter(Boolean)
          .map(
            (t) => `<div class="trait-reveal-item">
              <div class="tr-head"><b>${t.emoji} ${esc(t.name)}</b></div>
              <div class="tr-pos">＋ ${esc(t.pos)}</div>
              <div class="tr-neg">－ ${esc(t.neg)}</div>
            </div>`,
          )
          .join("");
        const dieFace = pe.dice[i] ? ` · ${DICE_FACES[pe.dice[i] - 1]}` : "";
        return `<div class="pick-card trait-card" style="cursor:default">
          <div class="cp-head">
            <span class="cp-emoji">${h.emoji}</span>
            <div>
              <div class="pc-name">${esc(h.name)}</div>
              <div class="cp-role">${esc(CLASSES[h.classId].name)}${dieFace}</div>
            </div>
          </div>
          <div class="trait-reveal-list">${traitList}</div>
        </div>`;
      })
      .join("");

    return `<div class="modal-title">🎭 Судьба отряда</div>
      <div class="modal-sub">Кости брошены — эти черты останутся с героями на весь поход.</div>
      <div class="dice-row" style="margin:6px 0 12px">${diceRow}</div>
      <div class="pick-row">${cards}</div>
      <div class="modal-actions" style="justify-content:center">
        <button class="btn primary big" data-action="traits-continue">⚔️ В путь!</button>
      </div>`;
  }

  function bossBetweenHtml(s) {
    const pe = s.pendingEvent;
    const run = s.bossRun;
    if (!run) return "";
    const nextIdx = run.phaseIdx;
    const ph = BOSS_PHASES[nextIdx];
    const nextPreview = ph ? summarizeEnemies(ph.enemies) : "";
    const potions = s.bag.potion || 0;
    const elixirs = s.bag.elixir || 0;
    const crystals = s.bag.focus_crystal || 0;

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

    const crystalNote =
      nextIdx === 2
        ? `<br><span style="color:#b8e3ff">💎 Каждый Ледяной кристалл снижает урон по Личу на −30% — разбейте их в первую очередь!</span>`
        : "";

    const breatherNote = pe.breather
      ? `<br><span style="color:#9be07c">✨ Передышка: +${pe.breather.healPct}% макс. ОЗ, +${pe.breather.focusGain} ⚡ и травмы сняты.</span>`
      : "";

    return `<div class="modal-title">👑 Цитадель Лича — Фаза ${pe.clearedPhase}/3 пройдена</div>
      <div class="outcome-text">Лич-Король отступает вглубь твердыни!${breatherNote}<br><b>Впереди Фаза ${nextIdx + 1}/3 — «${esc(ph?.title || "")}»:</b> ${esc(nextPreview)}${crystalNote}</div>
      <div class="modal-section">
        <h3>Припасы отряда (🧪 ${potions} · ⚗️ ${elixirs} · 💠 ${crystals})</h3>
        <div class="shop-grid">${partyHtml}</div>
      </div>
      <div class="modal-actions">
        <button class="btn primary big" data-action="boss-next">⚔️ В Фазу ${nextIdx + 1}</button>
      </div>`;
  }

  return {
    choiceTagHtml,
    eventHtml,
    dungeonEntryHtml,
    dungeonBetweenHtml,
    bossBetweenHtml,
    shrineHtml,
    traitsRevealHtml,
  };
}
