// ============================================================
// town.js — лавка, наём, поручения, отдых и Лекарь. Вынесено из
// класса Game (§5): домен города меняется отдельно от боя.
// ============================================================

import { addLog, makeHero } from "./state.js";
import {
  CONSUMABLES,
  CLASSES,
  MAX_ACTIVE_CONTRACTS,
  MAX_ZONE,
  SUPPORT_GEMS,
  zoneShop,
} from "./data.js";
import { getItem, canHeroEquip, swapEquip, rollLootItem } from "./loot.js";
import { rollSupportGem } from "./sockets.js";
import { makeRng } from "./rng.js";
import { acceptContract, abandonContract, claimContract } from "./contracts.js";
import { sfx } from "./sfx.js";

export function shopRerollPrice(cell) {
  const z = cell?.zone || 1;
  const rerolls = cell?.rerolls || 0;
  return 20 + z * 5 + rerolls * 15;
}

export function townRerollShop(game) {
  const s = game.state;
  if (s.phase !== "town" || !s.townKey) return;
  const cell = s.map.cells.get(s.townKey);
  if (!cell) return;
  const price = shopRerollPrice(cell);
  if (s.gold < price) return;

  s.gold -= price;
  const n = (cell.rerolls || 0) + 1;
  cell.rerolls = n;

  // Отдельный sub-rng — основной state.rng не сдвигается
  const rrng = makeRng(`${s.seed}:reroll:${s.townKey}:${n}`);
  const z = cell.zone || 1;
  const zShop = zoneShop(z);
  const tier = Math.min(
    MAX_ZONE + 1,
    1 + Math.floor((s.turn - 1) / 8) + zShop.tierBonus,
  );
  cell.shop = [
    rollLootItem(rrng, tier, zShop.baseRarity, z, s.party, false),
    rollLootItem(rrng, tier, zShop.topRarity, z, s.party, false),
    rollLootItem(rrng, tier, zShop.baseRarity, z, s.party, false),
    rollLootItem(rrng, tier + 1, zShop.baseRarity, z, s.party, false),
  ];

  const cnt = z >= 2 ? 2 : 1;
  const list = [];
  for (let i = 0; i < cnt; i++) {
    const sgId = rollSupportGem(rrng, s.party, z, true, list);
    if (sgId && !list.includes(sgId)) list.push(sgId);
  }
  cell.supportShop = list;

  sfx.gold();
  addLog(
    s,
    `🔄 Прилавок в ${cell.name || "городе"} обновлён (−${price} золота).`,
    "gold",
  );
  game.refresh();
}

export function townBuyConsumable(game, itemId) {
  const s = game.state;
  const item = CONSUMABLES[itemId];
  if (s.phase !== "town" || !item || s.gold < item.price) return;
  s.gold -= item.price;
  sfx.gold();
  s.bag[itemId] = (s.bag[itemId] || 0) + 1;
  addLog(s, `🛒 Куплено: ${item.name} (−${item.price} золота).`, "gold");
  game.refresh();
}

export function townBuyEquip(game, shopIdx, heroId) {
  const s = game.state;
  const cell = s.map.cells.get(s.townKey);
  const ref = cell && cell.shop ? cell.shop[shopIdx] : null;
  const item = getItem(ref);
  const hero = s.party.find((h) => h.id === heroId);
  if (s.phase !== "town" || !item || !hero || s.gold < item.price) return;
  if (!canHeroEquip(hero, item)) {
    game.toast(`${hero.name} не может использовать это оружие.`);
    return;
  }
  s.gold -= item.price;
  cell.shop.splice(shopIdx, 1);
  const oldRef = swapEquip(hero, ref);
  if (oldRef) s.stash.push(oldRef);
  sfx.gold();
  addLog(
    s,
    `🛒 ${hero.name} приобретает ${item.emoji} ${item.name} (−${item.price} золота).`,
    "gold",
  );
  game.refresh();
}

export function townBuySupportGem(game, shopIdx) {
  const s = game.state;
  const cell = s.map.cells.get(s.townKey);
  const sgId = cell?.supportShop?.[shopIdx];
  const sg = SUPPORT_GEMS[sgId];
  if (s.phase !== "town" || !sg) return;
  const price = 45 + (sg.minZone || 1) * 20;
  if (s.gold < price) return;
  s.gold -= price;
  cell.supportShop.splice(shopIdx, 1);
  s.supportGems = s.supportGems || [];
  s.supportGems.push(sgId);
  sfx.gold();
  addLog(
    s,
    `🛒 Куплен камень поддержки: ${sg.emoji} ${sg.name} (−${price} золота).`,
    "gold",
  );
  game.refresh();
}

export function townRest(game) {
  const s = game.state;
  const cost = 15;
  if (s.phase !== "town" || s.gold < cost) return;
  const living = s.party.filter((h) => h.hp > 0);
  const hasDowned = s.party.some((h) => h.hp <= 0);
  if (
    living.every((h) => h.hp >= h.maxHp && h.focus >= h.maxFocus && !h.injured)
  ) {
    game.toast(
      hasDowned
        ? "Живые герои полны сил — павшего поднимет 🌿 Лекарь."
        : "Живые герои уже полны сил и Фокуса.",
    );
    return;
  }
  s.gold -= cost;
  for (const h of living) {
    h.hp = h.maxHp;
    h.focus = h.maxFocus;
    h.injured = false;
  }
  sfx.heal();
  addLog(
    s,
    `🛏️ Ночлег на постоялом дворе: ОЗ, Фокус и травмы живых героев сняты (−${cost} золота).`,
    "good",
  );
  game.refresh();
}

export function townHealerRevive(game, heroId) {
  const s = game.state;
  const cost = 30;
  const hero = s.party.find((h) => h.id === heroId && h.hp <= 0);
  if (s.phase !== "town" || !hero || s.gold < cost) return;
  s.gold -= cost;
  hero.hp = hero.maxHp;
  hero.injured = false;
  sfx.heal();
  addLog(
    s,
    `🌿 Лекарь приводит в чувство ${hero.name}: ${hero.hp}/${hero.maxHp} ОЗ (−${cost} золота).`,
    "good",
  );
  game.toast(`🌿 ${hero.name} снова в строю!`);
  game.refresh();
}

export function townHealerMend(game, heroId) {
  const s = game.state;
  const cost = 12;
  const hero = s.party.find(
    (h) => h.id === heroId && h.hp > 0 && (h.hp < h.maxHp || h.injured),
  );
  if (s.phase !== "town" || !hero || s.gold < cost) return;
  const hadInjury = !!hero.injured;
  s.gold -= cost;
  hero.hp = hero.maxHp;
  hero.injured = false;
  sfx.heal();
  addLog(
    s,
    `🩹 Лекарь перевязывает раны ${hero.name}: полные ОЗ${hadInjury ? ", травма снята" : ""} (−${cost} золота).`,
    "good",
  );
  game.refresh();
}

export function townHireRecruit(game, recruitIdx) {
  const s = game.state;
  if (s.phase !== "town" || !s.townKey || s.party.length >= 3) return;
  const cell = s.map.cells.get(s.townKey);
  const rec = cell?.recruits?.[recruitIdx];
  if (!rec || s.gold < rec.cost) return;
  if (s.party.some((h) => h.classId === rec.classId)) {
    game.toast("Герой этого класса уже в отряде.");
    return;
  }

  let maxIdx = -1;
  for (const h of s.party) {
    const m = typeof h.id === "string" ? h.id.match(/^h(\d+)$/) : null;
    if (m) maxIdx = Math.max(maxIdx, Number(m[1]));
  }
  const hero = makeHero(
    rec.classId,
    s.rng,
    maxIdx + 1,
    rec.level,
    rec.name,
    rec.traits,
  );
  s.gold -= rec.cost;
  cell.recruits.splice(recruitIdx, 1);
  s.party.push(hero);

  sfx.lvlup();
  addLog(
    s,
    `🍺 К отряду присоединяется ${hero.emoji} ${hero.name} (${CLASSES[rec.classId].name}, ур. ${hero.level}) (−${rec.cost}🪙).`,
    "epic",
  );
  game.toast(`🍺 ${hero.name} вступает в отряд!`);
  game.refresh();
}

export function townAcceptContract(game) {
  const s = game.state;
  if (s.phase !== "town" || !s.townKey) return;
  if ((s.contracts || []).length >= MAX_ACTIVE_CONTRACTS) {
    game.toast(
      `Нельзя взять больше ${MAX_ACTIVE_CONTRACTS} поручений одновременно.`,
    );
    return;
  }
  const ct = acceptContract(s, s.townKey);
  if (!ct) {
    game.toast("Цель поручения уже зачищена — список обновлён.");
    game.refresh();
    return;
  }
  sfx.loot();
  game.toast(`📜 Принято: ${ct.title}`);
  game.refresh();
}

export function townAbandonContract(game, contractId) {
  const removed = abandonContract(game.state, contractId);
  if (!removed) return;
  game.toast(`Поручение «${removed.title}» отменено.`);
  game.refresh();
}

export function townClaimContract(game, contractId, pickIdx) {
  const s = game.state;
  if (s.phase !== "town" || !s.townKey) return;
  const res = claimContract(s, contractId, pickIdx, s.townKey);
  if (!res) return;
  sfx.win();
  game.toast(`🏆 Награда получена: ${res.pickText}`);
  game.refresh();
}

export function townLeave(game) {
  const s = game.state;
  if (s.phase !== "town") return;
  s.phase = "explore";
  s.townKey = null;
  game.refresh();
}
