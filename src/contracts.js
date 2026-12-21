// ============================================================
// contracts.js — поручения в городах: генерация, прогресс,
// дедлайны доставки и выбор 1 из 3 наград при сдаче.
// ============================================================

import {
  QUEST_GIVERS,
  CONTRACT_TEMPLATES,
  MAX_ACTIVE_CONTRACTS,
  CONSUMABLES,
  RARITIES,
  SUPPORT_GEMS,
  ZONES,
  MAX_ZONE,
  zoneLoot,
} from "./data.js";
import { hexKey, hexDist } from "./hex.js";
import { addLog, gainXp } from "./state.js";
import { rollLootItem, slotLabel } from "./loot.js";
import { rollGem, rollSupportGem, GEMS } from "./sockets.js";

let contractUid = 0;

function syncContractUid(state) {
  for (const c of state.contracts || []) {
    const m = typeof c.id === "string" ? c.id.match(/^ct_(\d+)$/) : null;
    if (m) contractUid = Math.max(contractUid, Number(m[1]));
  }
}

function busyTargetKeys(state, kind, originCell = null) {
  const keys = new Set();
  for (const c of state.contracts || []) {
    if (c.kind === kind && c.targetKey) keys.add(c.targetKey);
  }
  for (const cell of state.map?.cells?.values() || []) {
    if (cell === originCell || cell.poi !== "town" || cell.contractTaken)
      continue;
    const offer = cell.contract;
    if (offer && offer.kind === kind && offer.targetKey) {
      keys.add(offer.targetKey);
    }
  }
  return keys;
}

export function townQuestGiver(cell) {
  const idx =
    Math.abs((cell?.q || 0) * 7 + (cell?.r || 0) * 13) % QUEST_GIVERS.length;
  return QUEST_GIVERS[idx];
}

function findDungeonTarget(state, originCell) {
  const activeKeys = busyTargetKeys(state, "dungeon", originCell);
  const candidates = [...state.map.cells.values()]
    .filter(
      (c) =>
        c.poi === "dungeon" && !c.used && !activeKeys.has(hexKey(c.q, c.r)),
    )
    .sort(
      (a, b) =>
        hexDist(originCell.q, originCell.r, a.q, a.r) -
        hexDist(originCell.q, originCell.r, b.q, b.r),
    );
  return candidates[0] || null;
}

function findPoiTarget(state, originCell, poiType) {
  const activeKeys = busyTargetKeys(state, "explore_poi", originCell);
  const candidates = [...state.map.cells.values()]
    .filter(
      (c) => c.poi === poiType && !c.used && !activeKeys.has(hexKey(c.q, c.r)),
    )
    .sort(
      (a, b) =>
        hexDist(originCell.q, originCell.r, a.q, a.r) -
        hexDist(originCell.q, originCell.r, b.q, b.r),
    );
  return candidates[0] || null;
}

function findCourierTarget(state, originCell) {
  const originKey = hexKey(originCell.q, originCell.r);
  const activeTowns = busyTargetKeys(state, "courier", originCell);
  const candidates = [...state.map.cells.values()]
    .filter((c) => {
      const k = hexKey(c.q, c.r);
      return c.poi === "town" && k !== originKey && !activeTowns.has(k);
    })
    .sort(
      (a, b) =>
        hexDist(originCell.q, originCell.r, a.q, a.r) -
        hexDist(originCell.q, originCell.r, b.q, b.r),
    );
  return candidates[0] || null;
}

export function ensureTownContract(state, cell) {
  if (!cell || cell.poi !== "town" || cell.contractTaken) return null;
  if (cell.contract) {
    const ct = cell.contract;
    const targetCell = ct.targetKey ? state.map.cells.get(ct.targetKey) : null;
    const targetUsed =
      (ct.kind === "dungeon" || ct.kind === "explore_poi") &&
      (!targetCell || targetCell.used);
    const alreadyBusy =
      !!ct.targetKey && busyTargetKeys(state, ct.kind, cell).has(ct.targetKey);
    if (!targetUsed && !alreadyBusy) return ct;
    cell.contract = null;
  }

  const zone = cell.zone || 1;
  const pool = CONTRACT_TEMPLATES.filter(
    (t) => (t.minZone || 1) <= zone && (!t.maxZone || zone <= t.maxZone),
  );
  const candidates = [];

  for (const tpl of pool) {
    if (tpl.kind === "dungeon") {
      const d = findDungeonTarget(state, cell);
      if (!d) continue;
      candidates.push({
        tpl,
        targetCell: d,
        targetKey: hexKey(d.q, d.r),
        need: 1,
        zone: d.zone || zone,
      });
    } else if (tpl.kind === "explore_poi") {
      const p = findPoiTarget(state, cell, tpl.poiType || "shrine");
      if (!p) continue;
      candidates.push({
        tpl,
        targetCell: p,
        targetKey: hexKey(p.q, p.r),
        poiType: tpl.poiType || "shrine",
        need: 1,
        zone: p.zone || zone,
      });
    } else if (tpl.kind === "courier") {
      const targetTown = findCourierTarget(state, cell);
      if (!targetTown) continue;
      const dist = hexDist(cell.q, cell.r, targetTown.q, targetTown.r);
      candidates.push({
        tpl,
        targetCell: targetTown,
        targetKey: hexKey(targetTown.q, targetTown.r),
        targetName: targetTown.name || "Соседний город",
        need: 1,
        turnWindow: Math.max(7, dist * 2 + 3),
        zone,
      });
    } else {
      candidates.push({
        tpl,
        need: tpl.need || 4,
        zone,
      });
    }
  }

  if (!candidates.length) return null;
  const pick = state.rng.pick(candidates);
  const z = pick.zone || zone;
  const tpl = pick.tpl;

  cell.contract = {
    templateId: tpl.id,
    kind: tpl.kind,
    title:
      tpl.kind === "courier" ? `Снадобья в «${pick.targetName}»` : tpl.title,
    desc:
      tpl.kind === "courier"
        ? `Доставьте целебный груз в город ${pick.targetName} за ${pick.turnWindow} х.`
        : tpl.desc,
    zone: z,
    need: pick.need,
    poiType: pick.poiType || null,
    targetKey: pick.targetKey || null,
    targetName: pick.targetName || null,
    turnWindow: pick.turnWindow || null,
    gold: tpl.gold + (tpl.kind === "dungeon" ? z * 18 : 0),
    xp: tpl.xp + (tpl.kind === "dungeon" ? z * 6 : 0),
    minRarity: tpl.minRarity || zoneLoot(z).highRarity,
    rareTool: !!tpl.rareTool,
  };
  return cell.contract;
}

export function acceptContract(state, townKey) {
  const cell = state.map.cells.get(townKey);
  if (!cell?.contract || cell.contractTaken) return null;
  state.contracts = state.contracts || [];
  if (state.contracts.length >= MAX_ACTIVE_CONTRACTS) return null;

  const offer = cell.contract;
  if (
    offer.targetKey &&
    (offer.kind === "dungeon" || offer.kind === "explore_poi") &&
    state.map.cells.get(offer.targetKey)?.used
  ) {
    cell.contract = null;
    ensureTownContract(state, cell);
    return null;
  }

  cell.contractTaken = true;
  cell.contract = null;

  syncContractUid(state);
  const ct = {
    id: `ct_${++contractUid}`,
    ...offer,
    originKey: townKey,
    progress: 0,
    ready: false,
    deadlineTurn: offer.turnWindow ? state.turn + offer.turnWindow : null,
    rewardChoices: null,
  };

  if (ct.targetKey) {
    const tc = state.map.cells.get(ct.targetKey);
    if (tc) tc.seen = true; // квестодатель отмечает точку на карте
  }

  state.contracts.push(ct);
  addLog(state, `📜 Принято поручение: «${ct.title}» (${ct.desc})`, "epic");
  return ct;
}

export function abandonContract(state, contractId) {
  const idx = (state.contracts || []).findIndex((c) => c.id === contractId);
  if (idx === -1) return null;
  const [removed] = state.contracts.splice(idx, 1);
  addLog(state, `📜 Отмена поручения: «${removed.title}».`, "system");
  return removed;
}

export function canTurnInContract(ct, townKey) {
  if (!ct || !ct.ready) return false;
  if (ct.kind === "courier") return ct.targetKey === townKey;
  return true;
}

export function onCombatVictory(state, kills, zone) {
  const done = [];
  for (const ct of state.contracts || []) {
    if (ct.ready || ct.kind !== "hunt" || ct.zone !== zone) continue;
    ct.progress = Math.min(ct.need, ct.progress + kills);
    if (ct.progress >= ct.need) {
      ct.ready = true;
      done.push(ct);
      addLog(
        state,
        `📜 Поручение «${ct.title}» выполнено! Заберите награду у 🌿 Лекаря.`,
        "gold",
      );
    }
  }
  return done;
}

export function onDungeonCleared(state, dungeonKey) {
  const done = [];
  for (const ct of state.contracts || []) {
    if (ct.ready || ct.kind !== "dungeon" || ct.targetKey !== dungeonKey)
      continue;
    ct.progress = 1;
    ct.ready = true;
    done.push(ct);
    addLog(
      state,
      `📜 Логово зачищено! Поручение «${ct.title}» готово к сдаче у 🌿 Лекаря.`,
      "gold",
    );
  }
  return done;
}

export function onPoiUsed(state, poiKey) {
  const done = [];
  for (const ct of state.contracts || []) {
    if (ct.ready || ct.kind !== "explore_poi" || ct.targetKey !== poiKey)
      continue;
    ct.progress = 1;
    ct.ready = true;
    done.push(ct);
    addLog(
      state,
      `📜 Поручение «${ct.title}» выполнено! Заберите награду у 🌿 Лекаря.`,
      "gold",
    );
  }
  return done;
}

export function onTownVisit(state, townKey) {
  const done = [];
  for (const ct of state.contracts || []) {
    if (ct.ready || ct.kind !== "courier" || ct.targetKey !== townKey) continue;
    ct.progress = 1;
    ct.ready = true;
    done.push(ct);
    addLog(
      state,
      `📜 Груз доставлен! Сдайте поручение «${ct.title}» у 🌿 Лекаря.`,
      "gold",
    );
  }
  return done;
}

export function onTurnAdvance(state) {
  const expired = [];
  const keep = [];
  for (const ct of state.contracts || []) {
    if (!ct.ready && ct.deadlineTurn && state.turn >= ct.deadlineTurn) {
      expired.push(ct);
      addLog(
        state,
        `⏳ Срок поручения «${ct.title}» истёк — груз испорчен.`,
        "bad",
      );
    } else {
      keep.push(ct);
    }
  }
  state.contracts = keep;
  return expired;
}

export function getContractRewardChoices(state, ct) {
  if (!ct) return [];
  if (ct.rewardChoices?.length) return ct.rewardChoices;

  const z = Math.max(1, Math.min(MAX_ZONE, ct.zone || 1));
  const gear = rollLootItem(
    state.rng,
    Math.min(MAX_ZONE + 1, z + 1),
    ct.minRarity || zoneLoot(z).highRarity,
    z,
    state.party,
  );
  const gemId = rollGem(state.rng, z, z >= 2);
  const supportGemId =
    z >= 2 || ct.kind === "dungeon"
      ? rollSupportGem(state.rng, state.party, z, true)
      : null;
  const shards = 6 + z * 4;
  const extractor = ct.rareTool ? 1 : 0;

  const bonusGold = 18 + z * 14;
  const consId =
    z >= 2
      ? state.rng.pick(["tent", "elixir", "focus_crystal"])
      : state.rng.pick(["potion", "bomb", "tonic"]);

  ct.rewardChoices = [
    { kind: "gear", item: gear },
    { kind: "craft", gemId, supportGemId, shards, extractor },
    { kind: "supplies", gold: bonusGold, item: consId },
  ];
  return ct.rewardChoices;
}

export function claimContract(state, contractId, pickIdx, townKey) {
  const idx = (state.contracts || []).findIndex((c) => c.id === contractId);
  if (idx === -1) return null;
  const ct = state.contracts[idx];
  if (!canTurnInContract(ct, townKey)) return null;

  const choices = getContractRewardChoices(state, ct);
  const chosen = choices[pickIdx];
  if (!chosen) return null;

  state.contracts.splice(idx, 1);
  state.gold += ct.gold;
  for (const h of state.party) gainXp(state, h, ct.xp);

  let pickText = "";
  if (chosen.kind === "gear") {
    state.stash.push(chosen.item);
    pickText = `${chosen.item.emoji} ${chosen.item.name} (${RARITIES[chosen.item.rarity].name}, ${slotLabel(chosen.item.slot)})`;
  } else if (chosen.kind === "craft") {
    state.gems = state.gems || [];
    state.gems.push(chosen.gemId);
    if (chosen.supportGemId) {
      state.supportGems = state.supportGems || [];
      state.supportGems.push(chosen.supportGemId);
    }
    state.shards = (state.shards || 0) + chosen.shards;
    if (chosen.extractor) {
      state.bag.extractor = (state.bag.extractor || 0) + chosen.extractor;
    }
    const g = GEMS[chosen.gemId];
    const sg = chosen.supportGemId ? SUPPORT_GEMS[chosen.supportGemId] : null;
    pickText = `${g.emoji} ${g.name}${sg ? `, ${sg.emoji} ${sg.name}` : ""}, +${chosen.shards}🔩${chosen.extractor ? ", 🔧 Клещи ювелира" : ""}`;
  } else {
    state.gold += chosen.gold;
    state.bag[chosen.item] = (state.bag[chosen.item] || 0) + 1;
    const cItem = CONSUMABLES[chosen.item];
    pickText = `+${chosen.gold}🪙, ${cItem.emoji} ${cItem.name}`;
  }

  addLog(
    state,
    `🏆 Поручение «${ct.title}» сдано! +${ct.gold}🪙, +${ct.xp} опыта и награда: ${pickText}.`,
    "gold",
  );
  return { ct, chosen, pickText };
}

export function contractZoneLabel(zone) {
  return ZONES[zone]?.name || `Зона ${zone}`;
}
