import {
  canTurnInContract,
  getContractRewardChoices,
  townQuestGiver,
} from "../contracts.js";
import {
  CLASSES,
  CONSUMABLES,
  MAX_ACTIVE_CONTRACTS,
  RARITIES,
  SKILLS,
  STAT_META,
  SUPPORT_GEMS,
  TRAITS,
  ZONES,
} from "../data.js";
import {
  MAX_AFFIXES,
  MAX_SOCKETS,
  REFORGE_WEIRD_COST,
  SMELT_COST,
  addSocketCost,
  canTransferAffix,
  salvageValue,
  transferCost,
  upgradeCost,
} from "../forge.js";
import {
  allowedWeaponClasses,
  canHeroEquip,
  compareItems,
  effectiveItem,
  getItem,
  itemDesc,
  itemValue,
  slotLabel,
} from "../loot.js";
import { GEMS, gemBonusForSlot, socketsForItem } from "../sockets.js";
import { shopRerollPrice } from "../town.js";
import { esc } from "./util.js";

export function createTown(ctx) {
  const { game, els, uiState, api } = ctx;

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
              ${it ? `<div class="tp-item-desc">${esc(itemDesc(it, false))}</div>${api.socketPipsHtml(it)}` : ""}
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
              <div class="tp-name">${esc(h.name)} <span class="tp-lvl">ур. ${h.level}${h.pendingLevelUps?.length ? ` · ⬆️+${h.pendingLevelUps.length}` : ""}</span></div>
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
    if (uiState.townEquipIdx !== null) {
      const it = getItem(s.stash[uiState.townEquipIdx]);
      if (it) {
        equipBanner = `<div class="town-pick-banner">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <b>👕 Кому надеть «${esc(it.name)}»?</b>
            <button class="btn small" data-action="town-stash-cancel">Отмена</button>
          </div>
          <div class="pick-row">${heroPickCardsHtml(s, it, "town-stash-equip")}</div>
        </div>`;
      } else {
        uiState.townEquipIdx = null;
      }
    }

    const cards = s.stash
      .map((ref, idx) => {
        const it = getItem(ref);
        const rm = RARITIES[it.rarity || "common"];
        const val = itemValue(it);
        const sv = salvageValue(ref);
        const picking = uiState.townEquipIdx === idx;
        const locked = !!it.locked;
        return `<div class="shop-item compareable stash-town-card rarity-${it.rarity || "common"}${locked ? " is-locked" : ""}" data-compare-stash="${idx}">
          <div class="stash-town-head">
            <span class="si-emoji">${it.emoji}</span>
            <div style="min-width:0;flex:1">
              <div class="si-name" style="color:${rm.color}">${locked ? "🔒 " : ""}${esc(it.name)}</div>
              <div class="si-sub">${slotTag(it)} · ${esc(itemDesc(it, false))}</div>
              ${api.socketPipsHtml(it)}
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
    const claiming = uiState.claimContractId
      ? readyHere.find((c) => c.id === uiState.claimContractId)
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
              ${api.socketPipsHtml(it)}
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
      uiState.forgeDonorIdx !== null
        ? getItem(s.stash[uiState.forgeDonorIdx])
        : null;
    if (
      uiState.forgeDonorIdx !== null &&
      (!curDonor ||
        curDonor.locked ||
        !curDonor.affixes?.[uiState.forgeAffixIdx])
    ) {
      uiState.forgeDonorIdx = null;
      uiState.forgeAffixIdx = null;
    }
    if (uiState.forgeGemIdx !== null && !GEMS[gems[uiState.forgeGemIdx]])
      uiState.forgeGemIdx = null;
    uiState.forgeSmeltPicks = uiState.forgeSmeltPicks.filter(
      (idx, pos, arr) =>
        arr.indexOf(idx) === pos && GEMS[gems[idx]]?.kind === "simple",
    );
    uiState.forgeWeirdPicks = (uiState.forgeWeirdPicks || []).filter(
      (idx, pos, arr) =>
        arr.indexOf(idx) === pos && GEMS[gems[idx]]?.kind === "weird",
    );

    const subTabs = `<div class="forge-subtabs">
      <button class="btn small${uiState.forgeTab === "upgrade" ? " primary" : ""}" data-action="forge-tab" data-tab="upgrade">⚒️ Заточка</button>
      <button class="btn small${uiState.forgeTab === "affix" ? " primary" : ""}" data-action="forge-tab" data-tab="affix">✨ Аффиксы</button>
      <button class="btn small${uiState.forgeTab === "gems" ? " primary" : ""}" data-action="forge-tab" data-tab="gems">💎 Камни (${gems.length})</button>
      <button class="btn small forge-help-btn${uiState.forgeHelpOpen ? " primary" : ""}" data-action="forge-help-toggle">❓ Правила</button>
    </div>`;

    const helpDrawer = uiState.forgeHelpOpen
      ? `<div class="forge-help-box">
          <div class="forge-help-rules" style="border-top:0;margin-top:0;padding-top:0">
            • <b>Заточка:</b> усиливает надетое оружие (+1–+1 урона) и доспех (+1 защиты) до +3.<br>
            • <b>Перенос аффиксов:</b> донор уничтожается целиком, переносится только выбранный аффикс (макс. ${MAX_AFFIXES} разных аффикса на цели, цена растёт с каждым уже имеющимся).<br>
            • <b>Камни и гнёзда:</b> простые дают разный бонус в оружии и броне/реликвии; «Странные» — мощный бонус ценой штрафа в любом слоте. Можно добавить до ${MAX_SOCKETS} гнёзд (0→1: 50🪙, 1→2: 100🪙, 2→3: 200🪙, 3→4: 400🪙). Лишние 3 простых камня можно переплавить в 1 «Странный» (${SMELT_COST.shards}🔩 + ${SMELT_COST.gold}🪙). Вынуть целым можно только с 🔧 Клещами ювелира.
          </div>
        </div>`
      : "";

    let body = "";

    if (uiState.forgeTab === "upgrade") {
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
              ${api.socketPipsHtml(it)}
            </div>
            ${btn}
          </div>`);
        }
      }
      body = `<div class="forge-guide">Улучшайте надетое оружие и доспехи. Нужные осколки 🔩 добываются разбором лишних вещей во вкладке «🎒 Вещмешок».</div>
        <div class="shop-grid">${upgCards.join("")}</div>`;
    } else if (uiState.forgeTab === "affix") {
      if (uiState.forgeDonorIdx !== null && uiState.forgeAffixIdx !== null) {
        const donor = getItem(s.stash[uiState.forgeDonorIdx]);
        const af = donor.affixes[uiState.forgeAffixIdx];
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
      if (uiState.forgeGemIdx !== null) {
        const g = GEMS[gems[uiState.forgeGemIdx]];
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
      if (uiState.forgeGemIdx === null) {
        if (simpleIdxs.length < 3) {
          smeltBox = `<div class="bag-hint" style="margin-top:8px">⚗️ Переплавка: нужно минимум 3 простых камня (сейчас ${simpleIdxs.length}/3), + ${SMELT_COST.shards}🔩 и ${SMELT_COST.gold}🪙 → 1 случайный «Странный» камень.</div>`;
        } else {
          const pickChips = simpleIdxs
            .map((gi) => {
              const g = GEMS[gems[gi]];
              const picked = uiState.forgeSmeltPicks.includes(gi);
              return `<button class="btn small${picked ? " primary" : ""}" data-action="forge-smelt-toggle" data-idx="${gi}" title="Выбрать для переплавки">${g.emoji} ${esc(g.name)}</button>`;
            })
            .join("");
          smeltBox = `<div class="forge-transfer-box" style="margin-top:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <b>⚗️ Переплавка: 3 простых → 1 случайный «Странный» камень (${uiState.forgeSmeltPicks.length}/3)</b>
              <div style="display:flex;gap:6px">
                ${uiState.forgeSmeltPicks.length < 3 ? `<button class="btn small" data-action="forge-smelt-auto">Выбрать 3</button>` : ""}
                <button class="btn small primary" data-action="forge-smelt-run" ${uiState.forgeSmeltPicks.length === 3 && canSmeltAfford ? "" : "disabled"}>⚗️ ${SMELT_COST.shards}🔩 ${SMELT_COST.gold}🪙</button>
              </div>
            </div>
            <div class="forge-af-row">${pickChips}</div>
          </div>`;
        }
      }

      const weirdIdxs = gems
        .map((gid, i) => (GEMS[gid]?.kind === "weird" ? i : -1))
        .filter((i) => i !== -1);
      const canReforgeAfford =
        shards >= REFORGE_WEIRD_COST.shards && gold >= REFORGE_WEIRD_COST.gold;
      let reforgeBox = "";
      if (uiState.forgeGemIdx === null && weirdIdxs.length >= 2) {
        const wChips = weirdIdxs
          .map((gi) => {
            const g = GEMS[gems[gi]];
            const picked = uiState.forgeWeirdPicks.includes(gi);
            return `<button class="btn small${picked ? " primary" : ""}" data-action="forge-weird-toggle" data-idx="${gi}" title="Выбрать для перековки">${g.emoji} ${esc(g.name)}</button>`;
          })
          .join("");
        reforgeBox = `<div class="forge-transfer-box" style="margin-top:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <b>🔮 Перековка: 2 странных → 1 другой случайный (${uiState.forgeWeirdPicks.length}/2)</b>
            <button class="btn small primary" data-action="forge-weird-run" ${uiState.forgeWeirdPicks.length === 2 && canReforgeAfford ? "" : "disabled"}>🔮 ${REFORGE_WEIRD_COST.shards}🔩 ${REFORGE_WEIRD_COST.gold}🪙</button>
          </div>
          <div class="forge-af-row">${wChips}</div>
        </div>`;
      }

      const addSocketCardsHtml = [];
      for (const h of s.party) {
        for (const slot of ["weapon", "armor", "trinket"]) {
          const ref = h[slot];
          const it = getItem(ref);
          if (!it || ref === "none") continue;
          const curS = socketsForItem(it);
          const cost = addSocketCost(ref);
          const rm = RARITIES[it.rarity || "common"];
          const btn = cost
            ? `<button class="btn small" data-action="forge-add-socket" data-hero="${h.id}" data-slot="${slot}" ${gold >= cost ? "" : "disabled"}>➕ ${cost}🪙</button>`
            : `<span class="forge-max">макс.</span>`;
          addSocketCardsHtml.push(`<div class="shop-item rarity-${it.rarity || "common"}">
            <span class="si-emoji">${it.emoji}</span>
            <div style="min-width:0">
              <div class="si-name" style="color:${rm.color}">${esc(it.name)}</div>
              <div class="si-sub">${h.emoji} ${esc(h.name)} · гнёзд: ${curS}/${MAX_SOCKETS}</div>
              ${api.socketPipsHtml(it)}
            </div>
            ${btn}
          </div>`);
        }
      }

      body = `<div class="forge-guide">Инкрустация в экипировку героев (бесплатно). Извлечение: 💥 сломать или 🔧 вынуть целым (клещей: <b>${extractors}🔧</b>).</div>
        ${gemStep}
        ${smeltBox}
        ${reforgeBox}
        <div class="modal-section"><h3>Добавить гнездо (0→1: 50🪙 · 1→2: 100🪙 · 2→3: 200🪙 · 3→4: 400🪙)</h3><div class="shop-grid">${addSocketCardsHtml.join("")}</div></div>
        ${socketedGearHtml.length ? `<div class="modal-section"><h3>Вставленные камни</h3><div class="shop-grid">${socketedGearHtml.join("")}</div></div>` : ""}`;
    }

    return subTabs + helpDrawer + body;
  }

  function townHtml(s) {
    const cell = s.map.cells.get(s.townKey);
    const hasForge = ZONES[cell?.zone || 1]?.hasForge === true;
    if (!hasForge && uiState.townTab === "forge") uiState.townTab = "shop";
    if (s.party.length >= 3 && uiState.townTab === "recruit")
      uiState.townTab = "shop";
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
          ${api.socketPipsHtml(item)}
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
    if (uiState.townTab === "shop" && uiState.equipFor !== null) {
      pickItem =
        cell && cell.shop ? getItem(cell.shop[uiState.equipFor]) : null;
      if (pickItem) {
        equipPick = `<div class="town-pick-banner">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
            <b>🛒 Кому надеть «${esc(pickItem.name)}»?</b>
            <button class="btn small" data-action="equip-cancel">Отмена</button>
          </div>
          <div class="pick-row">${heroPickCardsHtml(s, pickItem, "equip-hero")}</div>
        </div>`;
      } else {
        uiState.equipFor = null;
      }
    } else if (uiState.townTab === "stash" && uiState.townEquipIdx !== null) {
      pickItem = getItem(s.stash[uiState.townEquipIdx]);
      pickAction = "town-stash-equip";
      if (!pickItem) uiState.townEquipIdx = null;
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
      <button class="btn small${uiState.townTab === "shop" ? " primary" : ""}" data-action="town-tab" data-tab="shop">🛒 Лавка</button>
      <button class="btn small${uiState.townTab === "healer" ? " primary" : ""}" data-action="town-tab" data-tab="healer">🌿 Лекарь${healerBadge}</button>
      <button class="btn small${uiState.townTab === "stash" ? " primary" : ""}" data-action="town-tab" data-tab="stash">🎒 Вещмешок (${s.stash.length})</button>
      ${s.party.length < 3 ? `<button class="btn small${uiState.townTab === "recruit" ? " primary" : ""}" data-action="town-tab" data-tab="recruit">🍺 Наём (${s.party.length}/3)</button>` : ""}
      ${hasForge ? `<button class="btn small${uiState.townTab === "forge" ? " primary" : ""}" data-action="town-tab" data-tab="forge">⚒️ Кузница</button>` : ""}
      ${hasForge ? `<span class="town-shards" title="Осколки для заточки и переноса аффиксов">🔩 ${shards}</span>` : ""}
    </div>`;

    let body = "";
    if (uiState.townTab === "forge") {
      body = forgeHtml(s);
    } else if (uiState.townTab === "healer") {
      body = healerHtml(s, cell);
    } else if (uiState.townTab === "stash") {
      body = townStashHtml(s, hasForge);
    } else if (uiState.townTab === "recruit") {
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
            ${Array.isArray(rec.traits) && rec.traits.length ? `<div class="si-sub" style="color:var(--gold-bright)">${rec.traits.map((tid) => (TRAITS[tid] ? `${TRAITS[tid].emoji} ${esc(TRAITS[tid].name)} (${esc(TRAITS[tid].pos)} / ${esc(TRAITS[tid].neg)})` : "")).join(" · ")}</div>` : ""}
            <div class="si-sub" style="color:var(--ink)">${skTxt}</div>
          </div>`;
        })
        .join("");
      body = `<div class="forge-guide">В таверне города можно нанять свободных спутников других классов (максимум 3 героя в отряде). Наёмники 2+ уровня приходят со свободными очками талантов и характеристик.</div>
        ${cards ? `<div class="shop-grid">${cards}</div>` : `<div class="bag-hint">Свободных наёмников в этом поселении больше нет — загляните в другой город.</div>`}`;
    } else {
      const rerollPrice = shopRerollPrice(cell);
      const rerollBar = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
        <span class="bag-hint" style="margin:0">Снаряжение и камни поддержки можно обновить за золото</span>
        <button class="btn small" data-action="reroll-shop" ${gold >= rerollPrice ? "" : "disabled"} title="Обновляет 4 слота экипировки и камни поддержки (цена растёт с каждым обновлением)">🔄 Обновить прилавок · <span class="price">${rerollPrice}🪙</span></button>
      </div>`;
      body = `${rerollBar}${equipPick}<div class="shop-grid">${shopItems.join("")}</div>`;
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

  return {
    slotTag,
    formatDiffChips,
    townPartyHtml,
    heroPickCardsHtml,
    townStashHtml,
    healerHtml,
    forgeHtml,
    townHtml,
  };
}
