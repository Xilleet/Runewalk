import { animateStagger, tweenNumber } from "../anim.js";
import { CONSUMABLES, RARITIES, SUPPORT_GEMS } from "../data.js";
import { canHeroEquip, compareItems, getItem, itemDesc } from "../loot.js";
import { sfx } from "../sfx.js";
import { GEMS } from "../sockets.js";
import { esc } from "./util.js";

export function createLoot(ctx) {
  const { game, els, uiState, api } = ctx;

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

  function openLoot(loot) {
    const r = loot.rewards;
    const foundItems = [...(r.items || [])];
    if (loot.chest && loot.chest.item) foundItems.push(loot.chest.item);
    if (foundItems.length) sfx.loot();
    else sfx.gold();
    uiState.lootState = {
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
    if (!uiState.lootState) return;
    const s = game.state;
    const { loot, entries } = uiState.lootState;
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
              <div class="cmp-chips">${allowed ? api.formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса</span>`}</div>
              <div class="loot-pick-cta${allowed ? "" : " blocked"}">${allowed ? "👕 Надеть" : "🔒 Не подходит"}</div>
            </button>`;
          })
          .join("");

        return `<div class="loot-card rarity-${it.rarity || "common"}${animCls}">
          <div class="loot-card-head">
            <span class="si-emoji">${it.emoji}</span>
            <div>
              <div class="si-name" style="color:${rm.color}">${esc(it.name)} (${rm.name})</div>
              <div class="si-sub">${api.slotTag(it)} · ${esc(itemDesc(it, false))}</div>
              ${api.socketPipsHtml(it)}
            </div>
            <button class="btn small" data-action="loot-keep" data-loot-idx="${idx}" style="margin-left:auto">🎒 В сумку</button>
          </div>
          <div class="pick-row loot-cmp-row">${heroCards}</div>
        </div>`;
      })
      .join("");

    const totalGold = r.gold + (loot.chest ? loot.chest.gold : 0);
    const totalXp = r.xp + (loot.chest ? loot.chest.xp : 0);
    api.openLocal(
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

  return {
    endHtml,
    openLoot,
    renderLootModal,
  };
}
