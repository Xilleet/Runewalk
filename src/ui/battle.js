import { battlefieldSig, getTileAt, getTileMods } from "../battlefield.js";
import {
  activeUnit,
  enemyTier,
  findPolaritySwapPartner,
  getCoverInfo,
  getHeroWeaponSkill,
  getIntentPreview,
  getSkillSupports,
  heroCombatStats,
  heroHasPerk,
  previewHeroAction,
} from "../combat.js";
import {
  BATTLE_PALETTES,
  CLASSES,
  ENEMIES,
  SKILLS,
  SUPPORT_GEMS,
  TRAITS,
} from "../data.js";
import { getItem } from "../loot.js";
import { mountFogShader } from "../shaderOverlay.js";
import { getWeatherDescription } from "../weather.js";
import { esc } from "./util.js";

export function createBattleView(ctx) {
  const { game, els, uiState, api } = ctx;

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
      const isHeroUnit = kind === "hero" && !u.summon;
      let rawFire = 3 + tier;
      let r = Math.min(1, Math.max(0, resist));
      if (isHeroUnit && Array.isArray(u.traits)) {
        if (u.traits.includes("pyro")) r = Math.min(1, r + 0.5);
        if (u.traits.includes("hardened")) rawFire += 2;
      }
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

    if (uiState.lastCombatRef !== c) {
      uiState.lastCombatRef = c;
      uiState.moveMode = false;
      uiState.lastGridSig = "";
      const biome = c.biome || "plains";
      const title = c.boss
        ? c.bossPhase !== null
          ? `👑 Цитадель Лича — Фаза ${c.bossPhase + 1}/3: ${esc(c.bossTitle || "")}`
          : "👑 Финальная битва — Цитадель Лича"
        : c.dungeonKey && c.dungeonRoom !== null
          ? c.dungeonGuardian
            ? `💀 Подземелье — Чертог Хранителя (Зал ${c.dungeonRoom + 1}/${c.dungeonTotal || 3})`
            : `💀 Подземелье — Зал ${c.dungeonRoom + 1}/${c.dungeonTotal || 3}`
          : "⚔️ Поле боя";
      if (uiState.stopBattleShader) {
        uiState.stopBattleShader();
        uiState.stopBattleShader = null;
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

      uiState.stopBattleShader = mountFogShader(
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
      uiState.moveMode = false;
      uiState.focusMode = false;
    } else if ((act.ref.focus || 0) <= 0) {
      uiState.focusMode = false;
    }
    const canMoveHero = !!(heroTurn && uiState.moveMode);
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
        .map(
          (h) =>
            `${h.uid || h.id}:${h.grid?.row},${h.grid?.col}:${h._salveBuff ? 1 : 0}`,
        )
        .join("|") +
      "::" +
      c.enemies.map((e) => `${e.uid}:${e.grid?.row},${e.grid?.col}`).join("|") +
      "::" +
      battlefieldSig(c) +
      "::" +
      (canMoveHero ? "move" : "");
    if (gridSig !== uiState.lastGridSig) {
      uiState.lastGridSig = gridSig;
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
      !uiState.selectedTarget ||
      !aliveEnemies.some((e) => e.uid === uiState.selectedTarget)
    ) {
      uiState.selectedTarget = aliveEnemies[0] ? aliveEnemies[0].uid : null;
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
      if (h.bulwarkAll)
        badges.push(
          '<span class="bu-badge cover" title="Оплот: защита ÷2 и прикрывает весь ряд тыла">🧱 Весь тыл</span>',
        );
      else if (h.riposte)
        badges.push(
          '<span class="bu-badge stun" title="Рипост: защита ÷2 и контратака на первый удар врага">⚔️ Рипост</span>',
        );
      else if (h.defending)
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
      if (h._salveBuff)
        badges.push(
          '<span class="bu-badge" title="Мазь саламандры: иммунитет к 🔥/🪨 и +1 к защите до конца боя">🧴</span>',
        );
      if (h._oilBuff)
        badges.push(
          '<span class="bu-badge stun" title="Освящённое масло: +2 урона, +2 пробития (+10% крита по нежити)">🕯️</span>',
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
      el.classList.toggle(
        "selected",
        e.uid === uiState.selectedTarget && !dead,
      );
      el.classList.toggle("targetable", !!(heroTurn && !dead));
      el.classList.toggle(
        "active-turn",
        !!(act && act.kind === "enemy" && act.ref.uid === e.uid && !c.over),
      );
      if (heroTurn && !dead) {
        el.dataset.hint =
          e.uid === uiState.selectedTarget
            ? `Цель выбрана: ${e.name} — кликните ещё раз для быстрой атаки (Tab — сменить цель)`
            : `Нажмите, чтобы выбрать целью: ${e.name}`;
      } else {
        delete el.dataset.hint;
      }

      const eMeta = ENEMIES[e.id];
      const badges = [];
      if (e.elite) {
        badges.push(
          '<span class="bu-badge stun" title="Хранитель подземелья: каждый раунд лечит стражей на +3 ОЗ, пока жив">👑 Страж</span>',
        );
      }
      if (e.id === "lich") {
        const aliveCr = c.enemies.filter(
          (x) => x.id === "ice_crystal" && x.hp > 0,
        ).length;
        if (aliveCr > 0) {
          const shPct = Math.min(90, aliveCr * 30);
          badges.push(
            `<span class="bu-badge frozen" title="Ледяной барьер: каждый 💎 Кристалл снижает весь урон по Личу на −30% (сейчас −${shPct}%)">💎 −${shPct}%</span>`,
          );
        }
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
          '<span class="bu-badge stun" title="Метка охотника: +15% точности и +25% крита по цели до конца раунда">🎯 Метка</span>',
        );
      }
      if (e.sundered) {
        badges.push(
          '<span class="bu-badge weak" title="Раскол брони: +20% входящего урона до конца раунда">🔨+20%</span>',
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
          intentEl.title =
            "Призовёт скелета-слугу в свободную клетку (макс. 4 врага в бою)";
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
          const clashTag = prev.clashDmg > 0 ? ` +💥${prev.clashDmg}` : "";
          const clashNote = prev.clashTarget
            ? ` · столкновение с ${prev.clashTarget.name} (−${prev.clashDmg} ОЗ обоим)`
            : "";
          intentEl.textContent = `🐺 ${prev.min}–${prev.max}${clashTag} 🥶 → ${prev.target.emoji}`;
          intentEl.title = `Морозный натиск по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): толкнёт и наложит 🥶 Озноб${clashNote}`;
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
          intentEl.title = `Ледяное копьё по ${prev.target.name} (${prev.min}–${prev.max} ОЗ, −20% прикрытия)${prev.lanceBoosted ? " — +25% по озябшему!" : ""}`;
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
          const clashTag = prev.clashDmg > 0 ? ` +💥${prev.clashDmg}` : "";
          const clashNote = prev.clashTarget
            ? ` — столкновение с ${prev.clashTarget.name} (−${prev.clashDmg} ОЗ обоим)`
            : "";
          intentEl.textContent = `🔨 ${prev.min}–${prev.max}${clashTag} → ${prev.target.emoji}`;
          intentEl.title = `Таран по ${prev.target.name} (${prev.min}–${prev.max} ОЗ): отбросит в тыл${clashNote}`;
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
          const pv = previewHeroAction(s, act.ref, e, null, uiState.focusMode);
          const pct = Math.round(pv.hitChance * 100);
          const killTag = pv.lethal === "sure" ? " 💀" : "";
          const dmgRange =
            pv.minDmg === pv.maxDmg
              ? `${pv.minDmg}`
              : `${pv.minDmg}–${pv.maxDmg}`;
          chanceEl.textContent = `${uiState.focusMode ? "⚡" : "🎯"}${pct}% ⚔️${dmgRange}${killTag}`;
          chanceEl.className =
            "bu-chance " +
            (pct >= 75 ? "good" : pct >= 55 ? "mid" : "low") +
            (uiState.focusMode ? " is-focused" : "");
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
      const traitChips = (h.traits || [])
        .map((tid) => {
          const tr = TRAITS[tid];
          if (!tr) return "";
          return `<span class="trait-dot" data-hint="${esc(`${tr.emoji} ${tr.name}: + ${tr.pos} / − ${tr.neg}`)}" title="${esc(`${tr.name}: ${tr.pos}`)}">${tr.emoji}</span>`;
        })
        .join("");
      const tileBadge = hTile
        ? `<span class="bhb-tag ${hTile.meta.cls}" data-hint="${esc(`${hTile.meta.emoji} ${hTile.meta.name}: ${hTile.meta.desc}`)}">${hTile.meta.emoji} ${esc(hTile.meta.name)}</span>`
        : "";
      heroBarEl.innerHTML = `
      <span class="bhb-who">${h.emoji} <b>${esc(h.name)}</b>${traitChips ? ` ${traitChips}` : ""}</span>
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
          ? uiState.moveMode
            ? `Выберите свободную клетку или живого союзника для обмена (${uiState.focusMode ? "⚡ Рывок без траты хода" : "тратит ход"}, Esc — отмена)`
            : uiState.focusMode
              ? `⚡ Фокус включён: усилены атака/приёмы или ⚡ Рывок без траты хода`
              : `Выберите цель и действие`
          : act?.kind === "hero" && act.ref.frozen
            ? `🧊 ${esc(act.ref.name)} скован льдом и пропускает ход…`
            : act?.kind === "hero" && act.ref.stunned
              ? `💫 ${esc(act.ref.name)} оглушён и пропускает ход…`
              : `${esc(act ? act.ref.name : "Враг")} готовится к действию…`;
    uiState.battleDefaultStatus = status;
    const statusEl = els.battleRoot.querySelector(".battle-status");
    statusEl.textContent = status;
    statusEl.classList.remove("is-hint");

    const targetObj = uiState.selectedTarget
      ? c.enemies.find((e) => e.uid === uiState.selectedTarget && e.hp > 0)
      : null;
    const atkPrev =
      heroTurn && targetObj
        ? previewHeroAction(s, act.ref, targetObj, null, uiState.focusMode)
        : null;

    const potionCount = s.bag.potion || 0;
    const elixirCount = s.bag.elixir || 0;
    const crystalCount = s.bag.focus_crystal || 0;
    const canHeal = heroTurn && act.ref.hp < act.ref.maxHp;
    const canCrystal =
      heroTurn && (act.ref.focus ?? 0) < (act.ref.maxFocus ?? 3);
    const bombs = s.bag.bomb || 0;
    const livingHeroes = s.party.filter((h) => h.hp > 0);
    const hasCold = livingHeroes.some((h) => (h.chilled || 0) > 0 || h.frozen);
    const hasMental = livingHeroes.some((h) => h.weakened || h.stunned);
    const needSalve = livingHeroes.some((h) => !h._salveBuff);
    const needOil = livingHeroes.some((h) => !h._oilBuff);
    const buffBtn = (id, label, hint, enabled) => {
      const cnt = s.bag[id] || 0;
      if (!cnt) return "";
      const ico =
        id === "warm_brew"
          ? "🫖"
          : id === "salamander_salve"
            ? "🧴"
            : id === "clarity_tea"
              ? "🍵"
              : "🕯️";
      return `<button class="btn small" data-action="combat-buff" data-item="${id}" data-hint="${esc(hint)}" ${heroTurn && enabled ? "" : "disabled"}>${ico} ${label} (${cnt})</button>`;
    };
    const combatBuffBtns = [
      buffBtn(
        "warm_brew",
        "Отвар",
        "Снять 🥶 Озноб и 🧊 Заморозку со всех героев",
        hasCold,
      ),
      buffBtn(
        "salamander_salve",
        "Саламандра",
        "Погасить 🔥 под отрядом; иммунитет к 🔥/🪨 и +1 защ. до конца боя",
        needSalve,
      ),
      buffBtn(
        "clarity_tea",
        "Ясная воля",
        "Снять ❄️ Ослабление (−40%) и 💫 Оглушение с отряда",
        hasMental,
      ),
      buffBtn(
        "holy_oil",
        "Масло",
        "+2 урона и +2 пробития отряду до конца боя (+10% крита по нежити)",
        needOil,
      ),
    ].join("");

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
              const off =
                !heroTurn ||
                cd > 0 ||
                (sk.needTarget && !uiState.selectedTarget);
              const pv = heroTurn
                ? previewHeroAction(
                    s,
                    act.ref,
                    targetObj,
                    sid,
                    uiState.focusMode,
                  )
                : null;
              let pvTag = "";
              let pvHint = "";
              let shiftCells = "";
              if (pv?.kind === "heal") {
                pvTag = ` +${pv.heal}`;
                pvHint = ` (лечение +${pv.heal} ОЗ)`;
              } else if (pv?.kind === "summon_buff") {
                pvTag = ` +${pv.heal}`;
                pvHint = ` (усилит ${pv.ally.name}: +${pv.heal} ОЗ, 🛡️ блок${pv.stacks < 3 ? " и +2 урона" : ""})`;
              } else if (pv?.kind === "summon") {
                pvTag = ` (0/${pv.max})`;
                pvHint = "";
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
                      const skSups = getSkillSupports(act.ref, sid);
                      const cDmg =
                        (4 +
                          tier +
                          (heroHasPerk(act.ref, "steel_charge") ? 3 : 0) +
                          (skSups.includes("momentum") ? 3 : 0)) *
                        (hasTitan ? 2 : 1);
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
                    pvHint += ` · Цель уже в тылу (65% шанс 💫 оглушения)`;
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
                    (uiState.focusMode || c.weather?.frostBoltChills) &&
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
              const armedCls = uiState.focusMode && !off ? " focus-armed" : "";
              return `<button class="btn skill-btn${armedCls}" data-action="combat-skill" data-skill="${sid}"${shiftAttr} data-hint="${esc(`${sk.emoji} ${sk.name}: ${sk.desc}${pvHint}${supHint}`)}" title="${esc(sk.desc)}" ${off ? "disabled" : ""}>${sk.emoji} ${sk.name}${supIcons}${cd > 0 ? ` (${cd})` : pvTag} <kbd>${idx + 2}</kbd></button>`;
            })
            .join("")
        : "";

    let weaponSkillBtn = "";
    const wSid =
      act && act.kind === "hero" ? getHeroWeaponSkill(act.ref) : null;
    if (wSid && SKILLS[wSid]) {
      const sk = SKILLS[wSid];
      const cd = (act.ref.cds && act.ref.cds[wSid]) || 0;
      const off =
        !heroTurn || cd > 0 || (sk.needTarget && !uiState.selectedTarget);
      const pv = heroTurn
        ? previewHeroAction(s, act.ref, targetObj, wSid, uiState.focusMode)
        : null;
      let pvTag = "";
      let pvHint = "";
      let shiftCells = "";
      if (pv?.kind === "riposte") {
        pvTag = " ⚔️";
        pvHint = " — защита ÷2 и контратака (+25% ур., +25% точн., +1 ⚡)";
      } else if (pv?.kind === "rune") {
        pvTag = pv.refresh ? " 🛡️+1⚡" : " 🛡️✨";
        pvHint = pv.refresh
          ? " — защита ÷2, обновит Древнюю руну и вернёт +1 ⚡"
          : " — защита ÷2 и создаст ✨ Древнюю руну на 4 х. (+15% крита, +1 ур.)";
      } else if (pv?.kind === "attack") {
        const rngStr =
          pv.minDmg === pv.maxDmg
            ? `${pv.minDmg}`
            : `${pv.minDmg}–${pv.maxDmg}`;
        const hitTag = pv.hits > 1 ? `×${pv.hits}` : "";
        pvTag = ` ${rngStr}${hitTag}${pv.lethal === "sure" ? "💀" : ""}`;
        pvHint = ` — по цели: ${rngStr}${hitTag} урона, 🎯 ${Math.round(pv.hitChance * 100)}%, 💥 ${Math.round(pv.critChance * 100)}%${pv.covered ? ` (🧱 −${pv.coverPct}%)` : ""}`;
      }
      if (heroTurn && targetObj?.grid) {
        const { row: tr, col: tc } = targetObj.grid;
        if (wSid === "wpn_cleave_row") {
          const adj = c.enemies
            .filter(
              (e) =>
                e !== targetObj &&
                e.hp > 0 &&
                e.grid &&
                e.grid.row === tr &&
                Math.abs(e.grid.col - tc) === 1,
            )
            .sort((a, b) =>
              a.defending === b.defending
                ? a.grid.col - b.grid.col
                : a.defending
                  ? -1
                  : 1,
            );
          if (adj[0]) {
            shiftCells = `${adj[0].grid.row},${adj[0].grid.col}:cleave`;
            pvHint += ` · 🪓 заденет ${adj[0].name} и собьёт Блок`;
          }
        } else if (wSid === "wpn_knockback_bolt") {
          if (tr === 0) {
            const back = c.enemies.find(
              (e) => e.hp > 0 && e.grid?.row === 1 && e.grid?.col === tc,
            );
            if (back) {
              shiftCells = `0,${tc}:clash;1,${tc}:clash`;
              pvHint += ` · 💥 столкнётся с ${back.name}: −${4 + tier} ОЗ обоим и 💫 оглушение`;
            } else {
              const dt = getTileAt(c, "enemy", { grid: { row: 1, col: tc } });
              shiftCells = `1,${tc}:dest`;
              pvHint += ` · 🏹 отбросит в тыл${tileShiftNote(dt)}`;
            }
          } else {
            pvHint += ` · цель в тылу (−40% к след. атаке)`;
          }
        } else if (wSid === "wpn_polarity_swap") {
          const partner = findPolaritySwapPartner(c, targetObj);
          if (partner) {
            shiftCells = `${tr},${tc}:swap;${partner.grid.row},${partner.grid.col}:swap`;
            pvHint += ` · 🔄 поменяет местами с ${partner.name}`;
          } else {
            pvHint += ` · одиночная цель (−40% к след. атаке)`;
          }
        }
      }
      const shiftAttr = shiftCells ? ` data-shift-cells="${shiftCells}"` : "";
      const armedCls = uiState.focusMode && !off ? " focus-armed" : "";
      weaponSkillBtn = `<button class="btn skill-btn weapon-skill-btn${armedCls}" data-action="combat-skill" data-skill="${wSid}"${shiftAttr} data-hint="${esc(`${sk.emoji} ${sk.name} (навык оружия): ${sk.desc}${pvHint}`)}" title="${esc(sk.desc)}" ${off ? "disabled" : ""}>${sk.emoji} ${sk.name}${cd > 0 ? ` (${cd})` : pvTag} <kbd>Q</kbd></button>`;
    }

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
    const moveHint = uiState.focusMode
      ? "Рывок за 1 Фокус: перейти на свободную клетку или поменяться с союзником БЕЗ траты хода!"
      : "Перейти на свободную клетку или поменяться местами с союзником (тратит ход)";
    const defHint =
      "Глухая оборона: входящий урон вдвое меньше до следующего хода";

    els.battleRoot.querySelector(".battle-actions").innerHTML = `
    <div class="ba-row ba-main">
      <button class="btn focus-btn${uiState.focusMode ? " active" : ""}" data-action="combat-focus-toggle" data-hint="${focusHint}" ${heroTurn && heroFocus > 0 ? "" : "disabled"}>⚡ Фокус (${heroFocus}) <kbd>F</kbd></button>
      <button class="btn primary${uiState.focusMode && heroTurn ? " focus-armed" : ""}" data-action="combat-attack"${atkShiftAttr} data-hint="${esc(atkHint)}" ${heroTurn && uiState.selectedTarget ? "" : "disabled"}>${atkLabel} <kbd>1</kbd></button>
      ${skillBtns}
      ${weaponSkillBtn}
      <button class="btn${uiState.moveMode ? " primary" : ""}${uiState.focusMode && heroTurn ? " focus-armed" : ""}" data-action="combat-move-toggle" data-hint="${moveHint}" ${heroTurn ? "" : "disabled"}>${uiState.focusMode ? "⚡ Рывок" : "👣 Шаг"} <kbd>4</kbd></button>
      <button class="btn" data-action="combat-defend" data-hint="${defHint}" ${heroTurn ? "" : "disabled"}>🛡️ Защита <kbd>5</kbd></button>
    </div>
    <div class="ba-row ba-util">
      <button class="btn small" data-action="combat-potion" data-item="potion" data-hint="Выпить зелье лечения (+15 ОЗ)" ${canHeal && potionCount > 0 ? "" : "disabled"}>🧪 Зелье (${potionCount})</button>
      ${elixirCount > 0 ? `<button class="btn small" data-action="combat-potion" data-item="elixir" data-hint="Выпить большое зелье (+35 ОЗ)" ${canHeal ? "" : "disabled"}>⚗️ Большое (${elixirCount})</button>` : ""}
      ${crystalCount > 0 ? `<button class="btn small" data-action="combat-crystal" data-hint="Кристалл фокуса (+2 ⚡ текущему герою)" ${canCrystal ? "" : "disabled"}>💠 Кристалл (${crystalCount})</button>` : ""}
      <button class="btn small" data-action="combat-bomb" data-hint="Бросить алхимическую бомбу (9–14 урона всем врагам, поджигает заросли)" ${heroTurn && bombs > 0 ? "" : "disabled"}>💣 Бомба (${bombs})</button>
      ${combatBuffBtns}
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

  return {
    timelineHtml,
    unitCardHtml,
    gridHtml,
    renderBattle,
  };
}
