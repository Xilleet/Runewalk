// ============================================================
// validate.js — контент-валидатор (дешёвая замена тестам).
// Ловит самый частый класс ошибок при добавлении контента —
// опечатки в id/полях: битые ссылки, неизвестные ключи бонусов,
// недостижимые minZone и т.п.
//
// Запуск: страница с ?debug=1 — отчёт в консоль; либо в любой
// момент из консоли браузера: window.__validate().
// Возвращает массив строк-ошибок (пустой = всё цело).
// ============================================================

import {
  ENEMIES,
  ZONES,
  ZONE_IDS,
  MAX_ZONE,
  TOWN_NAMES,
  MAP_RADIUS,
  WEATHER,
  WEATHER_CONFIG,
  DEFAULT_WEATHER_WEIGHTS,
  WEAPONS,
  WEAPON_FAMILIES,
  WEAPON_FAMILY_SKILLS,
  WEAPON_SKILL_CHANCE,
  ARMORS,
  TRINKETS,
  GEMS,
  AFFIXES,
  UNIQUES,
  RARITIES,
  CONSUMABLES,
  CLASSES,
  SKILLS,
  SUPPORT_GEMS,
  DICE_EVENTS,
  TERRAINS,
  TILE_HEIGHTS,
  BATTLE_PALETTES,
  BIOME_POOLS,
  TILE_META,
  SAFE_HERO_TILES,
  BAL,
  QUEST_GIVERS,
  CONTRACT_TEMPLATES,
  POI_META,
  PERKS,
  CLASS_PERKS,
  PERK_TIERS,
  TRAITS,
} from "./content/index.js";

const STATS = ["str", "agi", "int", "vit"];
const SLOTS = ["weapon", "armor", "trinket"];
const RARITY_IDS = Object.keys(RARITIES);
// Ключи бонусов, которые реально суммируются в combat.js (heroCombatStats)
// и loot.js (mergeBonus). Неизвестный ключ = молчаливая копейка-ошибка.
const BONUS_KEYS = new Set([
  "dmgBonus",
  "acc",
  "eva",
  "def",
  "crit",
  "pierce",
  "lifesteal",
  "stun",
  "cleave",
  "thorns",
  "goldBonus",
  "regen",
  "ignite",
  "knockback",
  "hazardResist",
  "focusGain",
  "focusBonus",
  "spdBonus",
  "chill",
  "hpBonus",
  "stats",
]);
const ENEMY_SKILL_IDS = new Set(
  Object.entries(SKILLS)
    .filter(([, sk]) => sk.owner === "enemy" || sk.owner === "both")
    .map(([sid]) => sid),
);
const CONSUMABLE_KINDS = new Set([
  "heal",
  "bomb",
  "ap",
  "vision",
  "focus",
  "camp",
  "combat_buff",
  "tool",
]);

export function validateContent() {
  const errs = [];
  const E = (msg) => errs.push(msg);
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const isPair = (v) =>
    Array.isArray(v) && v.length === 2 && v.every(isNum) && v[0] <= v[1];
  const checkBonus = (label, bonus) => {
    for (const [k, v] of Object.entries(bonus || {})) {
      if (!BONUS_KEYS.has(k)) E(`${label}: неизвестный ключ бонуса "${k}"`);
      if (k === "stats") {
        for (const [sk, sv] of Object.entries(v))
          if (!STATS.includes(sk) || !isNum(sv))
            E(`${label}: stats.${sk} не «характеристика: число»`);
      } else if (!isNum(v)) {
        E(`${label}: бонус "${k}" не число`);
      }
    }
  };
  const checkZoneNum = (label, z) => (
    z != null &&
      z > MAX_ZONE &&
      E(`${label}: minZone=${z} > ${MAX_ZONE} — никогда не выпадет`),
    z
  );

  // --- 1. Пулы зон ссылаются на существующих врагов ---
  for (const [z, cfg] of Object.entries(ZONES)) {
    for (const [poolName, pool] of Object.entries(cfg.pools || {})) {
      if (!Array.isArray(pool) || !pool.length) {
        E(`ZONES[${z}].pools.${poolName}: пустой пул`);
        continue;
      }
      for (const e of pool)
        if (!ENEMIES[e])
          E(`ZONES[${z}].pools.${poolName}: неизвестный враг "${e}"`);
    }
    if (!cfg.ambush?.lateTier) E(`ZONES[${z}]: нет ambush.lateTier`);
    if (!Array.isArray(cfg.dungeonCount)) E(`ZONES[${z}]: нет dungeonCount`);
    if (!cfg.tier?.min || !cfg.tier?.max) E(`ZONES[${z}]: нет tier.min/max`);
    if (!cfg.fog?.day || !cfg.fog?.dusk || !cfg.fog?.night)
      E(`ZONES[${z}]: нет fog.day/dusk/night — туман карты сломается`);
    if (!cfg.music?.explore || !cfg.music?.combat)
      E(`ZONES[${z}]: нет music.explore/combat — треки не сменятся`);
    // Ландшафтные ссылки зоны
    for (const [base, t] of Object.entries(cfg.terrainMap || {})) {
      if (!TERRAINS[base])
        E(`ZONES[${z}].terrainMap: базового ландшафта "${base}" нет`);
      if (!TERRAINS[t])
        E(`ZONES[${z}].terrainMap: целевого ландшафта "${t}" нет`);
      if (TERRAINS[t] && !TILE_HEIGHTS[t])
        E(`ZONES[${z}].terrainMap: у "${t}" нет высоты в TILE_HEIGHTS`);
      if (TERRAINS[t] && !BATTLE_PALETTES[t])
        E(`ZONES[${z}].terrainMap: у "${t}" нет палитры в BATTLE_PALETTES`);
    }
    if (cfg.poiTerrain && !TERRAINS[cfg.poiTerrain])
      E(`ZONES[${z}].poiTerrain "${cfg.poiTerrain}" не найден в TERRAINS`);

    // Патрули зоны
    if (!Array.isArray(cfg.patrols) || !cfg.patrols.length) {
      E(`ZONES[${z}].patrols: пустой список патрулей`);
    } else {
      for (const p of cfg.patrols) {
        if (!Array.isArray(p.enemies) || !p.enemies.length) {
          E(`ZONES[${z}].patrols «${p.name}»: пустой состав врагов`);
          continue;
        }
        for (const eid of p.enemies) {
          if (!ENEMIES[eid])
            E(`ZONES[${z}].patrols «${p.name}»: неизвестный враг "${eid}"`);
        }
      }
    }

    // Города, лут, лавка и приветствие при входе
    if (!cfg.towns || !isNum(cfg.towns.count) || cfg.towns.count < 0)
      E(`ZONES[${z}].towns.count не задан или отрицателен`);
    if (
      !cfg.loot ||
      !isNum(cfg.loot.gear) ||
      !isNum(cfg.loot.gem) ||
      !RARITY_IDS.includes(cfg.loot.minRarity) ||
      !RARITY_IDS.includes(cfg.loot.highRarity)
    ) {
      E(`ZONES[${z}].loot: неполный или содержит неизвестную редкость`);
    }
    if (
      !cfg.shop ||
      !isNum(cfg.shop.tierBonus) ||
      !RARITY_IDS.includes(cfg.shop.baseRarity) ||
      !RARITY_IDS.includes(cfg.shop.topRarity)
    ) {
      E(`ZONES[${z}].shop: неполный или содержит неизвестную редкость`);
    }
    if (Number(z) > 1 && !cfg.entry?.log)
      E(`ZONES[${z}].entry: нет текста при первом входе в зону`);
    if (!cfg.tip?.color)
      E(`ZONES[${z}].tip.color не задан (CSS-переменная --zone-color)`);
    if (cfg.weatherProfile?.weights) {
      const ws = Object.entries(cfg.weatherProfile.weights);
      if (!ws.length) E(`ZONES[${z}].weatherProfile.weights пуст`);
      let sum = 0;
      for (const [wt, w] of ws) {
        if (!WEATHER[wt])
          E(`ZONES[${z}].weatherProfile: неизвестная погода "${wt}"`);
        if (!isNum(w) || w < 0)
          E(`ZONES[${z}].weatherProfile.${wt} не неотрицательное число`);
        else sum += w;
      }
      if (sum <= 0)
        E(`ZONES[${z}].weatherProfile.weights: сумма весов должна быть > 0`);
    }
  }

  // Проверка реестра погоды и базовых весов
  for (const [wt, def] of Object.entries(WEATHER)) {
    if (!def.name || !def.icon) E(`WEATHER.${wt}: нет name/icon`);
    if (!isPair(def.duration) || def.duration[0] < 1)
      E(`WEATHER.${wt}: duration не пара [min>=1, max]`);
    if (!def.effects || typeof def.effects !== "object")
      E(`WEATHER.${wt}: нет объекта effects`);
  }
  if (!WEATHER[WEATHER_CONFIG.initialType])
    E(
      `WEATHER_CONFIG.initialType "${WEATHER_CONFIG.initialType}" не в WEATHER`,
    );
  for (const [wt, w] of Object.entries(DEFAULT_WEATHER_WEIGHTS)) {
    if (!WEATHER[wt]) E(`DEFAULT_WEATHER_WEIGHTS: неизвестная погода "${wt}"`);
    if (!isNum(w) || w < 0)
      E(`DEFAULT_WEATHER_WEIGHTS.${wt} не неотрицательное число`);
  }

  // Проверка запаса названий городов и ширины карты под число зон
  const extraTowns = ZONE_IDS.reduce(
    (s, z) => s + (ZONES[z]?.towns?.count || 0),
    0,
  );
  if (TOWN_NAMES.length < 1 + extraTowns) {
    E(
      `TOWN_NAMES: нужно минимум ${1 + extraTowns} названий (1 старт + ${extraTowns} в зонах), сейчас ${TOWN_NAMES.length}`,
    );
  }
  if (MAP_RADIUS < 4 * ZONE_IDS.length) {
    E(
      `MAP_RADIUS=${MAP_RADIUS} < ${4 * ZONE_IDS.length} — зоны будут слишком узкими`,
    );
  }

  // --- 2. Карточки врагов и их поведение ---
  for (const [id, t] of Object.entries(ENEMIES)) {
    const L = `ENEMIES.${id}`;
    if (!isPair(t.dmg)) E(`${L}: dmg не пара [min,max]`);
    if (!isNum(t.hp) || t.hp <= 0) E(`${L}: hp не положительное число`);
    if (!isNum(t.xp) || !isNum(t.gold)) E(`${L}: xp/gold не числа`);
    for (const [k, p] of Object.entries(t.skills || {})) {
      if (!ENEMY_SKILL_IDS.has(k))
        E(`${L}: неизвестный навык "${k}" (${[...ENEMY_SKILL_IDS].join("|")})`);
      if (!isNum(p) || p < 0 || p > 1)
        E(`${L}: skills.${k} не вероятность 0..1`);
    }
    const total = Object.values(t.skills || {}).reduce((s, p) => s + p, 0);
    if (total > 1 + 1e-9)
      E(
        `${L}: сумма skills=${total.toFixed(2)} > 1 — обычная атака никогда не выпадет`,
      );
  }

  // --- 3. Классы: стартовая экипировка, параметры и скиллы существуют ---
  for (const [cid, c] of Object.entries(CLASSES)) {
    const L = `CLASSES.${cid}`;
    if (!WEAPONS[c.weapon]) E(`${L}: оружия "${c.weapon}" нет`);
    if (!ARMORS[c.armor]) E(`${L}: доспеха "${c.armor}" нет`);
    const allowedW = c.weaponStats || [c.primary];
    if (!Array.isArray(allowedW) || !allowedW.length) {
      E(`${L}: weaponStats пуст`);
    } else {
      for (const ws of allowedW)
        if (!STATS.includes(ws))
          E(`${L}: weaponStats "${ws}" не характеристика`);
      const wObj = WEAPONS[c.weapon];
      if (wObj && !allowedW.includes(wObj.stat))
        E(
          `${L}: стартовое оружие "${c.weapon}" (${wObj.stat}) не подходит классу`,
        );
    }
    for (const s of c.skills ?? []) {
      if (!SKILLS[s]) E(`${L}: скилл "${s}" не найден в SKILLS`);
      else if (SKILLS[s].owner !== "hero" && SKILLS[s].owner !== "both")
        E(`${L}: скилл "${s}" имеет owner="${SKILLS[s].owner}", а не "hero"`);
    }
    for (const [sk, sv] of Object.entries(c.stats ?? {}))
      if (!STATS.includes(sk) || !isNum(sv))
        E(`${L}: stats.${sk} не «характеристика: число»`);
  }

  // --- 3а. Реестр боевых навыков (content/skills.js) ---
  for (const [sid, sk] of Object.entries(SKILLS)) {
    if (
      sk.owner !== "hero" &&
      sk.owner !== "enemy" &&
      sk.owner !== "both" &&
      sk.owner !== "weapon"
    )
      E(
        `SKILLS.${sid}: owner должен быть "hero" | "enemy" | "both" | "weapon"`,
      );
    if (sk.owner !== "enemy") {
      if (!isNum(sk.cd) || sk.cd < 0)
        E(`SKILLS.${sid}: cd не неотрицательное число`);
      if (typeof sk.needTarget !== "boolean")
        E(`SKILLS.${sid}: needTarget не boolean`);
      if (!Array.isArray(sk.tags) || !sk.tags.length)
        E(`SKILLS.${sid}: отсутствуют теги (tags)`);
    }
  }

  for (const [fam, sid] of Object.entries(WEAPON_FAMILY_SKILLS)) {
    if (!WEAPON_FAMILIES[fam])
      E(`WEAPON_FAMILY_SKILLS: неизвестный тип оружия "${fam}"`);
    if (!SKILLS[sid])
      E(`WEAPON_FAMILY_SKILLS.${fam}: навык "${sid}" не найден`);
    else if (SKILLS[sid].owner !== "weapon")
      E(
        `WEAPON_FAMILY_SKILLS.${fam}: навык "${sid}" должен иметь owner="weapon"`,
      );
  }
  for (const [r, p] of Object.entries(WEAPON_SKILL_CHANCE)) {
    if (!RARITY_IDS.includes(r))
      E(`WEAPON_SKILL_CHANCE: неизвестная редкость "${r}"`);
    if (!isNum(p) || p < 0 || p > 1)
      E(`WEAPON_SKILL_CHANCE.${r}: шанс должен быть числом 0..1`);
  }

  for (const [id, sg] of Object.entries(SUPPORT_GEMS)) {
    const L = `SUPPORT_GEMS.${id}`;
    if (!sg.name || !sg.emoji) E(`${L}: нет name/emoji`);
    if (
      (!Array.isArray(sg.requireAny) || !sg.requireAny.length) &&
      (!Array.isArray(sg.requireAll) || !sg.requireAll.length)
    ) {
      E(`${L}: нужен непустой requireAny или requireAll`);
    }
    checkZoneNum(L, sg.minZone);
  }

  // --- 4. Предметы: оружие/доспехи/реликвии/уники ---
  for (const [id, w] of Object.entries(WEAPONS)) {
    const L = `WEAPONS.${id}`;
    if (!isPair(w.dmg)) E(`${L}: dmg не пара [min,max]`);
    if (!STATS.includes(w.stat))
      E(`${L}: stat "${w.stat}" не из str/agi/int/vit`);
    if (!RARITY_IDS.includes(w.rarity))
      E(`${L}: неизвестная редкость "${w.rarity}"`);
    checkZoneNum(L, w.minZone);
    checkBonus(
      L,
      Object.fromEntries(
        Object.entries(w).filter(
          ([k]) =>
            ![
              "slot",
              "family",
              "rarity",
              "minZone",
              "name",
              "emoji",
              "dmg",
              "stat",
              "price",
            ].includes(k),
        ),
      ),
    );
  }
  for (const [id, a] of Object.entries(ARMORS)) {
    const L = `ARMORS.${id}`;
    if (!isNum(a.def)) E(`${L}: def не число`);
    if (!RARITY_IDS.includes(a.rarity))
      E(`${L}: неизвестная редкость "${a.rarity}"`);
    checkZoneNum(L, a.minZone);
    checkBonus(
      L,
      Object.fromEntries(
        Object.entries(a).filter(
          ([k]) =>
            ![
              "slot",
              "rarity",
              "minZone",
              "name",
              "emoji",
              "def",
              "price",
            ].includes(k),
        ),
      ),
    );
  }
  for (const [id, t] of Object.entries(TRINKETS)) {
    const L = `TRINKETS.${id}`;
    if (!t.bonus) E(`${L}: нет поля bonus`);
    else checkBonus(L, t.bonus);
    checkZoneNum(L, t.minZone);
  }
  for (const [i, u] of UNIQUES.entries()) {
    const L = `UNIQUES[${i}] «${u.name}»`;
    if (!SLOTS.includes(u.slot))
      E(`${L}: slot "${u.slot}" не из weapon/armor/trinket`);
    if (u.slot === "weapon" && !isPair(u.dmg)) E(`${L}: dmg не пара [min,max]`);
    if (u.slot === "weapon" && !STATS.includes(u.stat))
      E(`${L}: stat "${u.stat}" не из str/agi/int/vit`);
    if (!RARITY_IDS.includes(u.rarity))
      E(`${L}: неизвестная редкость "${u.rarity}"`);
    checkZoneNum(L, u.minZone);
  }

  // --- 5. Аффиксы ---
  for (const a of AFFIXES) {
    const L = `AFFIX «${a.prefix}»`;
    if (!Array.isArray(a.slots) || !a.slots.length)
      E(
        `${L}: обязательное поле slots пусто — аффикс выпадет только на тринкетах`,
      );
    else
      for (const s of a.slots)
        if (!SLOTS.includes(s))
          E(`${L}: слот "${s}" не из weapon/armor/trinket`);
    checkZoneNum(L, a.minZone);
    checkBonus(L, a.bonus);
  }

  // --- 6. Камни ---
  for (const [id, g] of Object.entries(GEMS)) {
    const L = `GEMS.${id}`;
    if (g.kind === "simple") {
      if (!g.weapon || !Object.keys(g.weapon).length)
        E(`${L} (simple): нет эффектов weapon — в оружии камень пуст`);
      if (!g.other || !Object.keys(g.other).length)
        E(`${L} (simple): нет эффектов other — в броне/реликвии камень пуст`);
      checkBonus(`${L}.weapon`, g.weapon);
      checkBonus(`${L}.other`, g.other);
    } else if (g.kind === "weird") {
      if (!g.all) E(`${L} (weird): нет эффектов all`);
      else checkBonus(`${L}.all`, g.all);
    } else {
      E(`${L}: kind "${g.kind}" не simple|weird`);
    }
    checkZoneNum(L, g.minZone);
  }

  // --- 7. Расходники ---
  for (const [id, c] of Object.entries(CONSUMABLES)) {
    const L = `CONSUMABLES.${id}`;
    if (!CONSUMABLE_KINDS.has(c.kind))
      E(`${L}: неизвестный kind "${c.kind}" — game.js его не применит`);
    if (c.kind === "heal" && !isNum(c.heal)) E(`${L} (heal): heal не число`);
    if (c.kind === "bomb" && !isPair(c.dmg))
      E(`${L} (bomb): dmg не пара [min,max]`);
    if (c.kind === "ap" && !isNum(c.ap)) E(`${L} (ap): ap не число`);
    if (c.kind === "vision" && !isNum(c.radius))
      E(`${L} (vision): radius не число`);
    if (c.kind === "focus" && !isNum(c.focus))
      E(`${L} (focus): focus не число`);
    if (!isNum(c.price)) E(`${L}: price не число`);
  }

  // --- 8. События и развилки ---
  const EVENT_REWARD_KEYS = new Set([
    "gold",
    "xp",
    "item",
    "gear",
    "gem",
    "healEach",
    "hpEach",
    "focusEach",
    "threat",
    "statPlus",
  ]);
  const checkEventBundle = (label, bundle) => {
    for (const [k, v] of Object.entries(bundle || {})) {
      if (!EVENT_REWARD_KEYS.has(k)) {
        E(`${label}.${k}: неподдерживаемый ключ награды/эффекта`);
        continue;
      }
      if (k === "item" && !CONSUMABLES[v]) {
        E(`${label}.item "${v}" нет в CONSUMABLES`);
      } else if (k === "gear") {
        if (v !== true && !RARITY_IDS.includes(v))
          E(`${label}.gear "${v}" не true и не редкость`);
      } else if (k === "gem") {
        if (typeof v !== "boolean") E(`${label}.gem не boolean`);
      } else if (k === "statPlus") {
        if (!v || (!STATS.includes(v.stat) && v.stat !== "primary"))
          E(`${label}.statPlus.stat не характеристика и не "primary"`);
      } else if (k !== "item" && !isNum(v)) {
        E(`${label}.${k} не число`);
      }
    }
  };

  const seenEventIds = new Set();
  for (const ev of DICE_EVENTS) {
    const L = `DICE_EVENTS «${ev.id}»`;
    if (!ev.id) E("DICE_EVENTS: событие без id");
    else if (seenEventIds.has(ev.id)) E(`${L}: дублируется id события`);
    else seenEventIds.add(ev.id);
    checkZoneNum(L, ev.minZone);
    const list = ev.choices ? ev.choices : [{ kind: "dice", ...ev }];
    if (!Array.isArray(list) || !list.length) {
      E(`${L}: пустой массив choices`);
      continue;
    }
    list.forEach((ch, idx) => {
      const CL = ev.choices ? `${L}.choices[${idx}]` : L;
      const kind = ch.kind || "dice";
      if (ch.req) {
        if (ch.req.item && !CONSUMABLES[ch.req.item])
          E(`${CL}.req.item "${ch.req.item}" нет в CONSUMABLES`);
        if (ch.req.gold != null && !isNum(ch.req.gold))
          E(`${CL}.req.gold не число`);
        if (ch.req.classId && !CLASSES[ch.req.classId])
          E(`${CL}.req.classId "${ch.req.classId}" нет в CLASSES`);
        for (const cid of ch.req.classIds || [])
          if (!CLASSES[cid]) E(`${CL}.req.classIds "${cid}" нет в CLASSES`);
      }
      if (kind === "dice") {
        if (!STATS.includes(ch.stat))
          E(`${CL}: stat "${ch.stat}" не из str/agi/int/vit`);
        if (!isNum(ch.dice) || ch.dice < 1)
          E(`${CL}: dice не положительное число`);
        if (!isNum(ch.need) || ch.need < 1)
          E(`${CL}: need не положительное число`);
        if (ch.dice < ch.need)
          E(`${CL}: need=${ch.need} > dice=${ch.dice} — событие непроходимо`);
        if (!ch.success || !Object.keys(ch.success).length)
          E(`${CL}: у dice-варианта нет эффектов success`);
        if (!ch.fail || !Object.keys(ch.fail).length)
          E(`${CL}: у dice-варианта нет эффектов fail`);
        checkEventBundle(`${CL}.success`, ch.success);
        checkEventBundle(`${CL}.fail`, ch.fail);
      } else if (kind === "auto") {
        checkEventBundle(`${CL}.reward`, ch.reward);
      } else if (kind === "combat") {
        for (const eid of ch.enemies || [])
          if (!ENEMIES[eid]) E(`${CL}.enemies: неизвестный враг "${eid}"`);
      } else {
        E(`${CL}: неизвестный kind "${kind}"`);
      }
    });
  }

  // --- 9. Баланс: ссылки босс-пати ---
  for (const id of BAL.bossParty ?? [])
    if (!ENEMIES[id]) E(`BAL.bossParty: неизвестный враг "${id}"`);

  // --- 10. Рендер: высоты, палитры и пулы боевых клеток ---
  for (const t of Object.keys(TERRAINS))
    if (!TILE_HEIGHTS[t]) E(`TILE_HEIGHTS: у ландшафта "${t}" нет высоты`);
  for (const b of Object.keys(BATTLE_PALETTES))
    if (!TERRAINS[b] && b !== "boss" && b !== "dungeon")
      E(`BATTLE_PALETTES: биом "${b}" не ландшафт и не boss/dungeon`);
  for (const [b, pool] of Object.entries(BIOME_POOLS)) {
    if (!TERRAINS[b] && b !== "boss" && b !== "dungeon")
      E(`BIOME_POOLS: биом "${b}" не ландшафт и не boss/dungeon`);
    for (const tile of pool)
      if (!TILE_META[tile])
        E(`BIOME_POOLS.${b}: типа клетки "${tile}" нет в TILE_META`);
  }
  for (const t of SAFE_HERO_TILES)
    if (!TILE_META[t]) E(`SAFE_HERO_TILES: типа клетки "${t}" нет в TILE_META`);
  for (const [tid, tm] of Object.entries(TILE_META))
    if (!tm.cls || typeof tm.cls !== "string")
      E(`TILE_META.${tid}: пустое поле cls`);

  // --- 11. Поручения и квестодатели ---
  if (!Array.isArray(QUEST_GIVERS) || !QUEST_GIVERS.length) {
    E("QUEST_GIVERS: пустой список квестодателей");
  }
  const CONTRACT_KINDS = new Set(["hunt", "dungeon", "courier", "explore_poi"]);
  const seenContractIds = new Set();
  for (const ct of CONTRACT_TEMPLATES) {
    const L = `CONTRACT «${ct.id}»`;
    if (!ct.id) E("CONTRACT_TEMPLATES: шаблон без id");
    else if (seenContractIds.has(ct.id)) E(`${L}: дублируется id контракта`);
    else seenContractIds.add(ct.id);
    if (!CONTRACT_KINDS.has(ct.kind)) E(`${L}: неизвестный kind "${ct.kind}"`);
    if (ct.kind === "explore_poi" && (!ct.poiType || !POI_META[ct.poiType])) {
      E(`${L} (explore_poi): неизвестный poiType "${ct.poiType}"`);
    }
    checkZoneNum(L, ct.minZone);
    if (ct.maxZone != null && ct.minZone != null && ct.maxZone < ct.minZone)
      E(`${L}: maxZone < minZone`);
    if (ct.kind === "hunt" && (!isNum(ct.need) || ct.need < 1))
      E(`${L} (hunt): need не положительное число`);
    if (!isNum(ct.gold) || !isNum(ct.xp)) E(`${L}: gold/xp не числа`);
    if (ct.minRarity && !RARITY_IDS.includes(ct.minRarity))
      E(`${L}: неизвестная minRarity "${ct.minRarity}"`);
  }

  // --- 12. Таланты классов ---
  for (const [pid, pk] of Object.entries(PERKS)) {
    const L = `PERKS.${pid}`;
    if (pk.id !== pid) E(`${L}: id "${pk.id}" не совпадает с ключом`);
    if (!CLASSES[pk.classId]) E(`${L}: неизвестный classId "${pk.classId}"`);
    if (!PERK_TIERS.includes(pk.level))
      E(`${L}: level=${pk.level} не из PERK_TIERS`);
    if (!pk.name || !pk.emoji || !pk.desc) E(`${L}: нет name/emoji/desc`);
    if (!Array.isArray(pk.tags) || !pk.tags.length) E(`${L}: пустое поле tags`);
  }
  for (const cid of Object.keys(CLASSES)) {
    const tiers = CLASS_PERKS[cid];
    if (!tiers) {
      E(`CLASS_PERKS.${cid}: отсутствует`);
      continue;
    }
    for (const lv of PERK_TIERS) {
      const pair = tiers[lv];
      if (!Array.isArray(pair) || pair.length !== 2) {
        E(`CLASS_PERKS.${cid}[${lv}]: должно быть 2 таланта`);
        continue;
      }
      for (const pid of pair) {
        const pk = PERKS[pid];
        if (!pk) E(`CLASS_PERKS.${cid}[${lv}]: неизвестный талант "${pid}"`);
        else if (pk.classId !== cid || pk.level !== lv) {
          E(
            `CLASS_PERKS.${cid}[${lv}]: талант "${pid}" не подходит по классу/уровню`,
          );
        }
      }
    }
  }

  // --- 13. Черты характера ---
  for (const [tid, tr] of Object.entries(TRAITS)) {
    const L = `TRAITS.${tid}`;
    if (tr.id !== tid) E(`${L}: id "${tr.id}" не совпадает с ключом`);
    if (!tr.axis || !tr.name || !tr.emoji || !tr.pos || !tr.neg) {
      E(`${L}: не заполнены axis/name/emoji/pos/neg`);
    }
  }

  return errs;
}
