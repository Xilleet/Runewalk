// ============================================================
// skills/shared.js — общий конвейер навыков-атак: контекст
// вызова, базовые модификаторы, эффекты камней поддержки,
// ⚡ Фокус, эхо-повтор. Порядок этапов в attackPipeline — это
// порядок оригинального монолитного performSkill:
// проверка цели → кулдаун → staff-множитель → уники навыка →
// камни поддержки → Фокус → атака → hit-эффекты камней → эхо →
// (промах — выход) → спец-эффекты навыка.
// ============================================================

import { SKILLS } from "../../data.js";
import {
  heroWeaponFamily,
  getSkillSupports,
  heroHasPerk,
  heroHasTrait,
} from "../heroes.js";
import { heroCombatStats } from "../stats.js";
import { performAttack, lichCrystalShield } from "../attacks.js";
import { getCoverInfo } from "../grid.js";
import { meltUnit, applyChill } from "../status.js";
import { igniteTileAt, igniteBushesAt } from "../../battlefield.js";
import { addLog } from "../../state.js";

// Контекст вызова навыка: всё, что раньше было локальными
// переменными performSkill.
export function makeSkillCtx(state, attacker, skillId, targetEnemy, optsIn) {
  const hero = attacker.ref;
  const c = state.combat;
  const sk = SKILLS[skillId];
  const sups = getSkillSupports(hero, skillId);
  const focused = !!optsIn.focused;
  hero.cds = hero.cds || {};
  const perkCdDrop =
    (skillId === "bulwark" && heroHasPerk(hero, "unbreakable_bulwark")) ||
    (skillId === "holy_mend" && heroHasPerk(hero, "shield_of_light")) ||
    (skillId === "smoke_step" && heroHasPerk(hero, "trickster")) ||
    (skillId === "raise_dead" && heroHasPerk(hero, "cursed_phalanx"))
      ? 1
      : 0;
  const isWpn = sk.owner === "weapon";
  const tinkerCdDrop = isWpn && heroHasTrait(hero, "tinker") ? 1 : 0;
  const setCd = () => {
    const cdDelta =
      (sups.includes("echo") ? 1 : 0) +
      (sups.includes("clarity") ? 1 : 0) +
      (sups.includes("ward") ? 1 : 0) -
      (sups.includes("haste") ? 1 : 0) -
      perkCdDrop -
      tinkerCdDrop;
    hero.cds[skillId] = Math.max(isWpn ? 2 : 1, sk.cd + cdDelta);
  };
  return {
    state,
    attacker,
    skillId,
    hero,
    c,
    sk,
    sups,
    focused,
    targetEnemy,
    optsIn,
    setCd,
  };
}

// Базовые модификаторы навыка + посоховой множитель для магии.
export function baseOpts(ctx, base) {
  const opts = { ...base, isSkill: true };
  const { hero, sk } = ctx;
  if (sk.owner === "weapon") opts.isWeaponSkill = true;
  if (heroWeaponFamily(hero) === "staff" && (sk.tags || []).includes("magic")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.15;
  }
  return opts;
}

// Модификаторы камней поддержки (до атаки).
export function applySupportMods(ctx, opts) {
  const { hero, c, sk, sups, targetEnemy } = ctx;
  if (sups.includes("pierce")) {
    opts.dmgMult = (opts.dmgMult || 1) * 0.85;
    opts.pierceBonus = (opts.pierceBonus || 0) + 3;
    opts.ignoreCover = true;
  }
  if (sups.includes("split")) opts.dmgMult = (opts.dmgMult || 1) * 0.9;
  if (sups.includes("haste")) opts.dmgMult = (opts.dmgMult || 1) * 0.85;
  if (sups.includes("momentum")) opts.pierceBonus = (opts.pierceBonus || 0) + 1;
  const hasFireWeapon = (heroCombatStats(hero).ignite || 0) > 0;
  if (
    sups.includes("ignite_sup") &&
    !(sk.tags || []).includes("fire") &&
    !hasFireWeapon
  ) {
    opts.dmgMult = (opts.dmgMult || 1) * 0.9;
  }
  if (sups.includes("blood_pact")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.35;
    const hpCost = Math.min(3, Math.max(0, hero.hp - 1));
    if (hpCost > 0) {
      hero.hp -= hpCost;
      c.log.push({
        text: `🩸 Кровавый договор забирает −${hpCost} ОЗ у ${hero.name}.`,
        cls: "cl-hit",
      });
    }
  }
  if (
    sups.includes("deep_chill") &&
    (sk.tags || []).includes("cold") &&
    ((targetEnemy.chilled || 0) > 0 || targetEnemy.frozen)
  ) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.2;
  }
  if (sups.includes("overlord") && (sk.tags || []).includes("holy")) {
    opts.dmgMult = (opts.dmgMult || 1) * 1.2;
  }
  return opts;
}

// ⚡ Фокус усиливает навык.
export function applyFocusedMods(ctx, opts) {
  const { focused } = ctx;
  if (focused) {
    opts.accBonus = (opts.accBonus || 0) + 0.25;
    opts.critBonus = (opts.critBonus || 0) + 0.15;
    opts.pierceBonus = (opts.pierceBonus || 0) + 2;
    opts.focused = true;
  }
  return opts;
}

// Сам удар + производные величины для пост-эффектов.
export function runSkillAttack(ctx, opts) {
  const { state, attacker, targetEnemy, sk, sups } = ctx;
  const origGrid = targetEnemy.grid ? { ...targetEnemy.grid } : null;
  const target = { kind: "enemy", ref: targetEnemy };
  const res = performAttack(state, attacker, target, opts);
  const isColdSkill = (sk.tags || []).includes("cold");
  const chillTurns =
    2 +
    (isColdSkill && heroHasPerk(ctx.hero, "biting_wind") ? 1 : 0) +
    (isColdSkill && sups.includes("deep_chill") ? 1 : 0) +
    (sups.includes("extend") ? 1 : 0);
  const weakenCharges = sups.includes("extend") ? 2 : 1;
  return { res, origGrid, chillTurns, weakenCharges };
}

// Эффекты камней поддержки при попадании (после спец-onHit навыка).
export function applyHitSupportEffects(ctx, res, origGrid, chillTurns) {
  const { state, hero, c, sk, sups, skillId, targetEnemy } = ctx;
  if (sups.includes("ignite_sup") && origGrid) {
    igniteTileAt(state, "enemy", origGrid, `🔥 ${sk.name}`);
    if ((sk.tags || []).includes("fire")) {
      igniteBushesAt(state, "enemy", [origGrid], `🔥 ${sk.name}`);
    }
    if (meltUnit(state, targetEnemy, `🔥 ${sk.name}`)) res.melted = true;
  }
  if (
    sups.includes("deep_chill") &&
    skillId !== "frost_bolt" &&
    targetEnemy.hp > 0 &&
    !res.melted
  ) {
    const cr = applyChill(state, "enemy", targetEnemy, false, chillTurns);
    if (cr.chilled) res.chilled = true;
  }
  if (sups.includes("split") && origGrid) {
    const adj = c.enemies.filter(
      (e) =>
        e !== targetEnemy &&
        e.hp > 0 &&
        e.grid &&
        Math.abs(e.grid.row - origGrid.row) +
          Math.abs(e.grid.col - origGrid.col) ===
          1,
    );
    if (adj.length) {
      const other = state.rng.pick(adj);
      let spDmg = Math.max(1, Math.round(res.dmg * 0.5) - other.def);
      if (other.defending) spDmg = Math.ceil(spDmg / 2);
      const spCover = getCoverInfo(state, "enemy", other);
      if (spCover.covered) {
        spDmg = Math.max(1, Math.round(spDmg * (1 - spCover.reduction)));
      }
      const spShield = lichCrystalShield(c, other);
      if (spShield > 0) {
        spDmg = Math.max(1, Math.round(spDmg * (1 - spShield)));
      }
      other.hp = Math.max(0, other.hp - spDmg);
      res.splash.push({
        uid: other.uid,
        dmg: spDmg,
        killed: other.hp <= 0,
        name: other.name,
      });
      c.log.push({
        text: `🔀 Расщепление задевает ${other.name}: −${spDmg} ОЗ!`,
        cls: "cl-hit",
      });
      if (other.hp <= 0) {
        const death = `☠️ ${other.name} повержен!`;
        c.log.push({ text: death, cls: "cl-death" });
        addLog(state, death, "good");
      }
    }
  }
  if (
    sups.includes("overlord") &&
    (sk.tags || []).includes("holy") &&
    res.killed &&
    (hero.focus ?? 0) < (hero.maxFocus ?? 3)
  ) {
    hero.focus = (hero.focus ?? 0) + 1;
    res.focusGained = (res.focusGained || 0) + 1;
    c.log.push({
      text: `👑 Повелитель: кара возвращает +1 ⚡ ${hero.name}!`,
      cls: "cl-heal",
    });
  }
  if (
    sups.includes("clarity") &&
    (res.crit || res.killed) &&
    (hero.focus ?? 0) < (hero.maxFocus ?? 3)
  ) {
    hero.focus = (hero.focus ?? 0) + 1;
    res.focusGained = (res.focusGained || 0) + 1;
    c.log.push({
      text: `⚡ Ясность возвращает +1 ⚡ ${hero.name}!`,
      cls: "cl-heal",
    });
  }
}

// Эхо: повторный ослабленный удар (даже если первый промахнулся).
export function applyEcho(ctx, opts, res) {
  const { state, attacker, targetEnemy, sups } = ctx;
  if (sups.includes("echo") && targetEnemy.hp > 0) {
    const target = { kind: "enemy", ref: targetEnemy };
    const echoOpts = {
      ...opts,
      dmgMult: (opts.dmgMult || 1) * 0.45,
      noCleave: true,
      noKnockback: true,
    };
    const echoRes = performAttack(state, attacker, target, echoOpts);
    if (echoRes.hit) {
      if (!res.hit) {
        res.hit = true;
        res.dmg = echoRes.dmg;
        res.crit = echoRes.crit;
      } else {
        res.dmg += echoRes.dmg;
      }
      if (echoRes.killed) res.killed = true;
      if (echoRes.healed) res.healed = (res.healed || 0) + echoRes.healed;
      if (echoRes.thornsDmg)
        res.thornsDmg = (res.thornsDmg || 0) + echoRes.thornsDmg;
    }
  }
}

// Общий конвейер навыков-атак. hooks:
//   tune(ctx, opts) — уники навыка (после staff-множителя, до камней);
//   onHit(ctx, res, origGrid) — спец-эффект до эффектов камней;
//   post(ctx, res, origGrid, chillTurns, weakenCharges) — хвост навыка.
export function attackPipeline(ctx, base, hooks = {}) {
  if (!ctx.targetEnemy || ctx.targetEnemy.hp <= 0) return { hit: false };
  ctx.setCd();
  const opts = baseOpts(ctx, base);
  if (hooks.tune) hooks.tune(ctx, opts);
  applySupportMods(ctx, opts);
  applyFocusedMods(ctx, opts);
  const { res, origGrid, chillTurns, weakenCharges } = runSkillAttack(
    ctx,
    opts,
  );
  if (res.hit) {
    if (hooks.onHit) hooks.onHit(ctx, res, origGrid);
    applyHitSupportEffects(ctx, res, origGrid, chillTurns);
  }
  applyEcho(ctx, opts, res);
  if (ctx.sups.includes("ward") && ctx.hero.hp > 0) {
    ctx.hero.defending = true;
    ctx.c.log.push({
      text: `🛡️ Магический барьер укрывает ${ctx.hero.name} до след. хода!`,
      cls: "cl-heal",
    });
  }
  if (!res.hit) return res;
  if (hooks.post) hooks.post(ctx, res, origGrid, chillTurns, weakenCharges);
  return res;
}

// Навык без исполнителя в реестре бьёт как обычная атака
// (п behaviour монолитного performSkill для неизвестных skillId).
export function performDefaultSkill(ctx) {
  return attackPipeline(ctx, {});
}
