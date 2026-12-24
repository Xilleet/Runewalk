import {
  canSocketSupport,
  getSkillSupports,
  supportSlotsForHero,
} from "../combat.js";
import {
  BOSS_WARN_TURN,
  CLASSES,
  CONSUMABLES,
  PERKS,
  RARITIES,
  SKILLS,
  STAT_META,
  SUPPORT_GEMS,
  getPerkOptions,
  isPerkLevel,
} from "../data.js";
import { statThreshold } from "../dice.js";
import {
  canHeroEquip,
  compareItems,
  effectiveItem,
  getItem,
  itemDesc,
} from "../loot.js";
import { isSupportCompatible } from "../sockets.js";
import { SAVE_KEY } from "../state.js";
import { esc } from "./util.js";

const TAG_LABELS = {
  melee: "Ближний",
  ranged: "Дальний",
  attack: "Атака",
  magic: "Магия",
  shift: "Сдвиг",
  debuff: "Ослабление",
  guard: "Защита",
  heal: "Лечение",
  ignore_def: "Пробитие брони",
  ignore_cover: "Сквозь прикрытие",
  lightning: "Молния",
  cold: "Холод",
  fire: "Огонь",
  holy: "Свет",
  necrotic: "Тьма",
  summon: "Призыв",
};

export function createScreens(ctx) {
  const { game, els, uiState, api } = ctx;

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
          `<button class="btn small${uiState.helpTab === id ? " primary" : ""}" data-action="help-tab" data-tab="${id}">${label}</button>`,
      )
      .join("")}</div>`;

    let body = "";
    if (uiState.helpTab === "explore") {
      body = `<ul class="help-list">
        <li><b>Цель:</b> дойти до Цитадели 👑 (компас на краю карты подскажет направление) и одолеть Лича-Короля. На ходу <b>${BOSS_WARN_TURN}</b> он пробуждается — счётчик виден в шапке.</li>
        <li><b>Движение:</b> 4 ОД на ход. Равнина/лес — 1 ОД, горы/топи — 2 ОД, вода непроходима. За <b>1 Фокус ⚡</b> можно взять +1 ОД прямо с карточки героя.</li>
        <li><b>4 зоны мира:</b> Пограничье (Ур. 1) → Осенние земли (Ур. 2, появляются Кузницы) → Проклятые земли (Ур. 3) → Морозный предел (Ур. 4, Цитадель Лича).</li>
        <li><b>День и ночь:</b> 1 ход = 3 часа. Ночью (20:00–05:00) обзор падает до <b>1 гекса</b>, а нежить получает +2 к урону, +1 к скорости и дальше чует отряд.</li>
        <li><b>Погода:</b> меняется каждые 1–3 хода. <b>Сильный дождь</b> удорожает влажные низины (+1 ОД) и гасит природный огонь на открытом поле боя; <b>Туман</b> снижает обзор на 1 гекс (минимум 1); <b>Снегопад</b> и <b>лёгкий дождь</b> — атмосферные.</li>
        <li><b>Странствующие отряды:</b> враги ходят по карте и оценивают свою силу против вашей. <b>Зелёное кольцо</b> — слабее (убегают, простой лут), <b>жёлтое</b> — равны, <b>красное</b> — опаснее (преследуют, но дают +40% золота, осколки и повышенный шанс редкого лута и камня).</li>
        <li><b>Точки на карте:</b> 🏰 <b>Город</b> (лавка, ночлег, 🌿 Лекарь с лечением и поручениями, в зонах 2–4 Кузница), 💀 <b>Подземелье</b> (стражи и сундук), 🗿 <b>Святилище</b> (+1 к статам и полный Фокус), 📜 <b>Камень знаний</b> (опыт). Пройденные места отмечены <b>✓</b>.</li>
        <li><b>Привал в пути:</b> ⛺ <b>Походный шатёр</b> (продаётся в городе) тратит ход (≥2 ОД), поднимает павших героев и восстанавливает часть ОЗ и +1 ⚡ прямо на карте.</li>
        <li><b>Прокачка уровней:</b> на чётных уровнях (<b>2 / 4 / 6</b>) выбирается 1 из 2 классовых талантов (ветки можно сочетать); на нечётных (<b>3 / 5 / 7…</b>) — +1 к любой характеристике (пороги кубика d6 на <b>4 / 7 / 10 / 13</b>).</li>
        <li><b>Кубики судьбы:</b> 5×d6, порог успеха зависит от характеристики. Фокус ⚡ гарантирует успехи ещё до броска.</li>
      </ul>`;
    } else if (uiState.helpTab === "combat") {
      body = `<ul class="help-list">
        <li><b>Строй 2×4 и прикрытие:</b> боец в <b>Авангарде</b> прикрывает союзника в <b>Тылу</b> той же линии (<b>−35%</b> урона, или <b>−50%</b> в защите / у Рыцаря / с защитой ≥ 2).</li>
        <li><b>Намерения врагов:</b> над каждым врагом показан его следующий шаг (удар, мощный удар, атака по всем, блок или переход).</li>
        <li><b>Тактические клетки:</b> 🌿 <b>Заросли</b> (+15% уклонения, горят от Бомбы и Молнии), 🔥 <b>Пожар</b> (урон каждый ход и при входе, тушится Стужей), 🫧 <b>Трясина</b> (−15% укл., +25% от Молнии, ослабляет врага), ⛰️ <b>Уступ</b> (+10% точн., +1 защ.), 🪨 <b>Камни</b> (урон при сдвиге), ✨ <b>Руна</b> (+15% крита, +1 урона).</li>
        <li><b>Приёмы и сдвиги:</b> Таран толкает врага в тыл (или сталкивает двоих с оглушением), Гарпун вытаскивает цель из тыла, Оплот ставит Рыцаря перед раненым союзником.</li>
        <li><b>Навык оружия (<kbd>Q</kbd>):</b> с некоторым шансом выпадает на оружии (чаще на редком, всегда на легендарном). Откат 3–4 хода, готов с 1-го раунда, камни поддержки в него не ставятся.</li>
        <li><b>Фокус ⚡ в бою:</b> усиливает атаку/приём (+25% точн., +15% крита, +2 пробития), лечит больше в Оплоте или превращает <b>Шаг</b> в свободный <b>Рывок</b> без траты хода. Восстанавливается ночлегом и святилищами.</li>
      </ul>`;
    } else if (uiState.helpTab === "craft") {
      body = `<ul class="help-list">
        <li><b>Трофеи и редкость:</b> у вещей от Обычной до Легендарной бывает до 2 процедурных аффиксов и от 0 до 4 гнёзд под камни.</li>
        <li><b>Кузница ⚒️ (города Зон 2–4):</b>
          <br>— <b>Разбор ♻️:</b> превращает ненужные трофеи из мешка в осколки 🔩.
          <br>— <b>Заточка:</b> усиливает надетое оружие (+1–+1 урона) и доспех (+1 защиты) до +3.
          <br>— <b>Перенос аффиксов ✨:</b> переносит 1 выбранный аффикс с вещи-донора (донор уничтожается, на цели не более 3 разных аффиксов).
          <br>— <b>Новое гнездо:</b> можно добавить до 4 гнёзд (50 / 100 / 200 / 400🪙) под камни инкрустации.</li>
        <li><b>Камни инкрустации 💎:</b>
          <br>— <b>Простые:</b> дают один бонус в оружии и другой в броне/реликвии.
          <br>— <b>«Странные» (Зоны 2–4):</b> мощный эффект ценой штрафа, работает в любом слоте.</li>
        <li><b>Извлечение камней:</b> вынуть камень можно бесплатно со сломом (💥) или целым при наличии 🔧 <b>Клещей ювелира</b>.</li>
      </ul>`;
    } else {
      body = `<ul class="help-list">
        <li><b>Карта:</b> клик — путь до гекса; кнопка внизу карты — войти в город или активировать текущую клетку; перетаскивание — панорама; колесо — масштаб; <b>⌖</b> — к отряду.</li>
        <li><b>Бой:</b> клик по врагу — выбрать цель (повторный клик — быстрая атака), <kbd>Tab</kbd> — сменить цель, <kbd>1</kbd> — атака, <kbd>2</kbd> <kbd>3</kbd> — приёмы, <kbd>Q</kbd> — навык оружия, <kbd>4</kbd> — шаг/рывок, <kbd>5</kbd> — защита, <kbd>F</kbd> — Фокус, <kbd>Esc</kbd> — отмена.</li>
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
        const picked = uiState.pickedClasses.includes(cid);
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
        <input id="seed-input" type="text" value="${esc(uiState.newGameSeed)}" maxlength="40"
          style="flex:1;background:#10141d;border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:9px 12px;font-size:14px">
        <button class="btn" data-action="random-seed" title="Случайный сид">🎲</button>
      </div>
      <div class="modal-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px">
          <h3 style="margin:0">Отряд (${uiState.pickedClasses.length}/3)</h3>
          <button class="btn small" data-action="random-party">🎲 Случайный состав</button>
        </div>
        <div class="class-pick-grid">${classCards}</div>
      </div>
      <div class="modal-actions">
        ${uiState.newGameInitial && hasSave ? `<button class="btn" data-action="load">📂 Загрузить сохранение</button>` : ""}
        ${uiState.newGameInitial ? `<button class="btn" data-action="help">❓ Правила</button>` : `<button class="btn" data-action="close-local">Отмена</button>`}
        <button class="btn primary big" data-action="restart-seed" ${uiState.pickedClasses.length >= 1 && uiState.pickedClasses.length <= 3 ? "" : "disabled"}>⚔️ Начать поход</button>
      </div>`;
  }

  function potionHtml(s) {
    const item = CONSUMABLES[uiState.potionItem];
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
      <div class="modal-sub">${prompt} В сумке: ${s.bag[uiState.potionItem] || 0}.</div>
      <div class="pick-row">${cards}</div>
      <div class="modal-actions"><button class="btn" data-action="close-local">Отмена</button></div>`;
  }

  function supportsModalHtml(s, heroId) {
    const hero = s.party.find((h) => h.id === heroId) || s.party[0];
    if (!hero) return "";
    uiState.supHeroId = hero.id;

    const bagSups = s.supportGems || [];
    if (
      uiState.supGemIdx !== null &&
      !SUPPORT_GEMS[bagSups[uiState.supGemIdx]]
    ) {
      uiState.supGemIdx = null;
    }
    const pickedGemId =
      uiState.supGemIdx !== null ? bagSups[uiState.supGemIdx] : null;
    const pickedGem = pickedGemId ? SUPPORT_GEMS[pickedGemId] : null;

    const gemsHtml = bagSups.length
      ? `<div class="pick-row">${bagSups
          .map((sgId, idx) => {
            const sg = SUPPORT_GEMS[sgId];
            if (!sg) return "";
            const sel = idx === uiState.supGemIdx;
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
          ${allowed ? api.formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса</span>`}
        </div>

        <div class="loot-pick-cta${allowed ? "" : " blocked"}">${allowed ? "👕 Надеть" : "🔒 Не подходит"}</div>
      </button>`;
      })
      .join("");

    return `<div class="modal-title" style="color:${rMeta.color}">
      ${item.locked ? "🔒 " : ""}${item.emoji} ${esc(item.name)}
    </div>

    <div class="modal-sub">
      ${rMeta.name} · ${api.slotTag(item)}
      <br>
      ${esc(itemDesc(item, false))}
      ${api.socketPipsHtml(item)}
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

  function levelUpHtml(s, heroId) {
    const hero = s.party.find((h) => h.id === heroId);
    if (
      !hero ||
      !Array.isArray(hero.pendingLevelUps) ||
      !hero.pendingLevelUps.length
    ) {
      return "";
    }
    uiState.lvlHeroId = hero.id;
    const cls = CLASSES[hero.classId];
    const nextLv = hero.pendingLevelUps[0];
    const queueLeft = hero.pendingLevelUps.length;
    const queueNote =
      queueLeft > 1
        ? `<div class="lu-queue">В очереди улучшений: <b>${queueLeft}</b> (сейчас уровень <b>${nextLv}</b>)</div>`
        : "";

    const ownedHtml =
      Array.isArray(hero.perks) && hero.perks.length
        ? `<div class="modal-section"><h3>Уже изученные таланты</h3><div class="lu-owned">${hero.perks
            .map((pid) => {
              const pk = PERKS[pid];
              return pk
                ? `<span class="chip">${pk.emoji} <b>${esc(pk.name)}</b> <span style="color:var(--muted)">(${esc(pk.branch)})</span></span>`
                : "";
            })
            .join("")}</div></div>`
        : "";

    if (isPerkLevel(nextLv)) {
      const options = getPerkOptions(hero.classId, nextLv);
      const cards = options
        .map((pk) => {
          const tagsHtml = pk.tags
            .map((t) => `<span class="lu-tag">${esc(t)}</span>`)
            .join("");
          return `<button class="pick-card levelup-card" data-action="pick-level-perk" data-perk="${esc(pk.id)}">
            <div class="lu-card-top">
              <span class="lu-emoji">${pk.emoji}</span>
              <div>
                <div class="lu-branch">${esc(pk.branch)}</div>
                <div class="pc-name">${esc(pk.name)}</div>
              </div>
            </div>
            <div class="lu-tags">${tagsHtml}</div>
            <div class="lu-desc">${esc(pk.desc)}</div>
            <div class="loot-pick-cta">🌟 Изучить талант</div>
          </button>`;
        })
        .join("");

      return `<div class="modal-title">🌟 ${hero.emoji} ${esc(hero.name)} — Уровень ${nextLv}</div>
        <div class="modal-sub">${esc(cls.name)} · выберите 1 из 2 талантов. Ветки можно свободно сочетать на следующих вехах (ур. 2 / 4 / 6).</div>
        ${queueNote}
        <div class="levelup-grid perks">${cards}</div>
        ${ownedHtml}
        <div class="modal-actions"><button class="btn" data-action="close-local">Выбрать позже</button></div>`;
    }

    const weapon = effectiveItem(hero.weapon);
    const statCards = Object.entries(STAT_META)
      .map(([k, meta]) => {
        const cur = hero.stats[k];
        const next = cur + 1;
        const thCur = statThreshold(cur);
        const thNext = statThreshold(next);
        const pctCur = Math.round((thCur / 6) * 100);
        const pctNext = Math.round((thNext / 6) * 100);
        const crossesD6 = thNext > thCur;
        const isPrimary = cls.primary === k;
        const deltas = [];
        deltas.push(
          `<div class="lu-delta${crossesD6 ? " break" : ""}">🎲 d6: ${pctCur}%${crossesD6 ? ` → <b>${pctNext}%!</b>` : ` (порог на ${next <= 4 ? 4 : next <= 7 ? 7 : next <= 10 ? 10 : 13})`}</div>`,
        );
        if (weapon?.stat === k) {
          const wCur = Math.floor(cur / 3);
          const wNext = Math.floor(next / 3);
          if (wNext > wCur) {
            deltas.push(
              `<div class="lu-delta break">⚔️ Урон оружия: <b>+1!</b></div>`,
            );
          } else {
            deltas.push(
              `<div class="lu-delta">⚔️ Профильный для оружия (бонус ÷3)</div>`,
            );
          }
        }
        if (k === "agi") {
          deltas.push(
            `<div class="lu-delta">🎯 +1.5% точн. · 💨 +1.5% укл. · 💥 +0.5% крит · +1 скор.</div>`,
          );
        }
        if (k === "vit") {
          deltas.push(
            `<div class="lu-delta break">❤️ Макс. ОЗ: <b>+2</b>${hero.hp > 0 ? " (и +2 сейчас)" : ""}</div>`,
          );
        }

        return `<button class="pick-card levelup-card" data-action="pick-level-stat" data-stat="${k}">
          <div class="lu-card-top">
            <span class="lu-emoji">${meta.icon}</span>
            <div>
              <div class="pc-name">${esc(meta.name)}${isPrimary ? ` <span class="lu-star">★</span>` : ""}</div>
              <div class="lu-branch">${cur} → <b style="color:var(--gold-bright)">${next}</b></div>
            </div>
          </div>
          <div class="lu-deltas">${deltas.join("")}</div>
          <div class="loot-pick-cta">⬆️ +1 ${esc(meta.name)}</div>
        </button>`;
      })
      .join("");

    return `<div class="modal-title">⬆️ ${hero.emoji} ${esc(hero.name)} — Уровень ${nextLv}</div>
      <div class="modal-sub">${esc(cls.name)} · распределите +1 к любой характеристике. Зелёным выделены прорывы порогов!</div>
      ${queueNote}
      <div class="levelup-grid stats">${statCards}</div>
      ${ownedHtml}
      <div class="modal-actions"><button class="btn" data-action="close-local">Выбрать позже</button></div>`;
  }

  return {
    helpHtml,
    newGameHtml,
    potionHtml,
    supportsModalHtml,
    stashModalHtml,
    levelUpHtml,
  };
}
