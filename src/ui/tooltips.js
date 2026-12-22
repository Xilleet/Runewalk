import { getSkillSupports, supportSlotsForHero } from "../combat.js";
import {
  CLASSES,
  PERKS,
  POI_META,
  RARITIES,
  SKILLS,
  SUPPORT_GEMS,
  TERRAINS,
  TRAITS,
  ZONES,
} from "../data.js";
import { hexDist } from "../hex.js";
import {
  canHeroEquip,
  compareItems,
  getItem,
  itemDesc,
  slotLabel,
} from "../loot.js";
import { patrolAt, patrolMood, rewardTierForMood } from "../patrols.js";
import { GEMS, gemBonusForSlot, socketsForItem } from "../sockets.js";
import { visionRadius } from "../state.js";
import { getMovementCost } from "../weather.js";
import { esc } from "./util.js";

export function createTooltips(ctx) {
  const { game, els, uiState, api } = ctx;

  function hideShopTip() {
    uiState.lastTipKey = null;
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
    if (uiState.lastTipKey !== tipKey) {
      uiState.lastTipKey = tipKey;
      const rMeta = RARITIES[item.rarity || "common"];
      if (uiState.equipFor === null) {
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
            <div class="cmp-chips">${allowed ? api.formatDiffChips(diffs) : `<span class="cmp-eq">Недоступно для класса ${esc(CLASSES[h.classId].name)}</span>`}</div>
          </div>`;
        })
        .join("");

      els.shopTip.innerHTML = `<div class="st-head">
          <span class="st-emoji">${item.emoji}</span>
          <div>
            <div class="st-name" style="color:${rMeta.color}">${esc(item.name)}</div>
            <div class="st-sub">${rMeta.name} · ${api.slotTag(item)} · ${esc(itemDesc(item))}</div>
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
    if (uiState.lastTipKey !== tipId) {
      const [kind, heroId, arg] = key.split(":");
      const hero = s.party.find((h) => h.id === heroId);
      if (!hero) {
        hideShopTip();
        return;
      }
      uiState.lastTipKey = tipId;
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
                <div class="st-sub">${rMeta.name} · ${api.slotTag(it)}</div>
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
      } else if (kind === "perk") {
        const pk = PERKS[arg];
        if (!pk) {
          hideShopTip();
          return;
        }
        const tagTxt = pk.tags.join(" · ");
        els.shopTip.innerHTML = `<div class="st-head">
            <span class="st-emoji">${pk.emoji}</span>
            <div>
              <div class="st-name" style="color:var(--gold-bright)">${esc(pk.name)}</div>
              <div class="st-sub">${esc(pk.branch)} · ур. ${pk.level}${tagTxt ? ` · ${esc(tagTxt)}` : ""}</div>
            </div>
          </div>
          <div class="st-sub" style="color:var(--ink)">${esc(pk.desc)}</div>`;
      } else if (kind === "trait") {
        const t = TRAITS[arg];
        if (!t) {
          hideShopTip();
          return;
        }
        els.shopTip.innerHTML = `<div class="st-head">
            <span class="st-emoji">${t.emoji}</span>
            <div>
              <div class="st-name" style="color:var(--gold-bright)">${esc(t.name)}</div>
              <div class="st-sub">Постоянная черта · «${esc(t.quote)}»</div>
            </div>
          </div>
          <div class="tr-pos">＋ ${esc(t.pos)}</div>
          <div class="tr-neg" style="margin-top:3px">－ ${esc(t.neg)}</div>`;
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

  return {
    hideShopTip,
    showShopTip,
    tileTip,
    positionShopTip,
    showPartyTip,
  };
}
