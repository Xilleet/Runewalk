// ============================================================
// skills/weapons.js — навыки от типа оружия (WEAPON_FAMILY_SKILLS).
// Выпадают случайно на оружии в loot.js; камни поддержки сюда
// не ставятся. Стартовый откат в бою всегда 0.
// ============================================================

import { SKILLS } from "../../data.js";
import { getItem } from "../../loot.js";
import { addLog } from "../../state.js";
import { getTileAt, onUnitEnterTile, tileKey } from "../../battlefield.js";
import { enemyTier } from "../enemies.js";
import { moveUnitToCell } from "../grid.js";
import { performAttack } from "../attacks.js";
import { attackPipeline } from "./shared.js";

export function getHeroWeaponSkill(hero) {
  if (!hero || hero.summon) return null;
  const w = getItem(hero.weapon);
  const sid = w?.weaponSkill;
  return sid && SKILLS[sid]?.owner === "weapon" ? sid : null;
}

export function findPolaritySwapPartner(combat, targetEnemy) {
  if (!combat || !targetEnemy?.grid) return null;
  const others = combat.enemies.filter(
    (e) => e !== targetEnemy && e.hp > 0 && e.grid,
  );
  if (!others.length) return null;
  const oppRow = targetEnemy.grid.row === 0 ? 1 : 0;
  const sameColOpp = others.find(
    (e) => e.grid.col === targetEnemy.grid.col && e.grid.row === oppRow,
  );
  if (sameColOpp) return sameColOpp;
  const anyOpp = others
    .filter((e) => e.grid.row === oppRow)
    .sort(
      (a, b) =>
        Math.abs(a.grid.col - targetEnemy.grid.col) -
        Math.abs(b.grid.col - targetEnemy.grid.col),
    );
  if (anyOpp.length) return anyOpp[0];
  return others.sort(
    (a, b) =>
      Math.abs(a.grid.col - targetEnemy.grid.col) -
      Math.abs(b.grid.col - targetEnemy.grid.col),
  )[0];
}

// ---------- ⚔️ Клинок: Рипост ----------
export function performRiposte(ctx) {
  const { hero, c, setCd } = ctx;
  setCd();
  hero.defending = true;
  hero.riposte = true;
  c.log.push({
    text: `⚔️ ${hero.name} встаёт в стойку Рипоста: защита ×2 и контратака на первый удар!`,
    cls: "cl-heal",
  });
  return { hit: true, riposte: true };
}

// ---------- 🪓 Топор: Широкий размах ----------
export function performCleaveRow(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.9, accBonus: 0.05, noCleave: true },
    {
      onHit(ctx) {
        const { c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0 && targetEnemy.defending) {
          targetEnemy.defending = false;
          c.log.push({
            text: `🪓 Размах сбивает блок с ${targetEnemy.name}!`,
            cls: "cl-hit",
          });
        }
      },
      post(ctx, res, origGrid) {
        const { state, attacker, hero, c } = ctx;
        if (!origGrid || hero.hp <= 0) return;
        const adj = c.enemies
          .filter(
            (e) =>
              e !== ctx.targetEnemy &&
              e.hp > 0 &&
              e.grid &&
              e.grid.row === origGrid.row &&
              Math.abs(e.grid.col - origGrid.col) === 1,
          )
          .sort((a, b) =>
            a.defending === b.defending
              ? a.grid.col - b.grid.col
              : a.defending
                ? -1
                : 1,
          );
        const side = adj[0];
        if (!side) return;
        const secOpts = {
          dmgMult: 0.85,
          accBonus: 0.05 + (ctx.focused ? 0.25 : 0),
          critBonus: ctx.focused ? 0.15 : 0,
          pierceBonus: ctx.focused ? 2 : 0,
          focused: ctx.focused,
          isSkill: true,
          isWeaponSkill: true,
          noCleave: true,
          noKnockback: true,
        };
        const sec = performAttack(
          state,
          attacker,
          { kind: "enemy", ref: side },
          secOpts,
        );
        if (sec.hit) {
          if (side.hp > 0 && side.defending) {
            side.defending = false;
            c.log.push({
              text: `🪓 Размах сбивает блок с ${side.name}!`,
              cls: "cl-hit",
            });
          }
          res.splash.push({
            uid: side.uid,
            dmg: sec.dmg,
            killed: sec.killed,
            name: side.name,
          });
          if (sec.healed) res.healed = (res.healed || 0) + sec.healed;
          if (sec.focusGained)
            res.focusGained = (res.focusGained || 0) + sec.focusGained;
          if (sec.thornsDmg)
            res.thornsDmg = (res.thornsDmg || 0) + sec.thornsDmg;
        }
      },
    },
  );
}

// ---------- 🔨 Булава: Раскол брони ----------
export function performSunder(ctx) {
  return attackPipeline(
    ctx,
    {
      dmgMult: 0.95,
      accBonus: 0.1,
      pierceBonus: 4,
      ignoreDefending: true,
      noCleave: true,
    },
    {
      onHit(ctx) {
        const { c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0 && targetEnemy.defending) {
          targetEnemy.defending = false;
          c.log.push({
            text: `💥 Раскол сбивает блок с ${targetEnemy.name}!`,
            cls: "cl-hit",
          });
        }
      },
      post(ctx) {
        const { c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0) {
          targetEnemy.sundered = true;
          c.log.push({
            text: `🔨 ${targetEnemy.name} получает Раскол (+20% входящего урона до конца раунда)!`,
            cls: "cl-hit",
          });
        }
      },
    },
  );
}

// ---------- 🗡️ Кинжал: Двойной выпад ----------
export function performDoubleStab(ctx) {
  const { state, attacker, hero, targetEnemy, focused, setCd } = ctx;
  if (!targetEnemy || targetEnemy.hp <= 0) return { hit: false };
  setCd();
  const target = { kind: "enemy", ref: targetEnemy };
  const opts = {
    dmgMult: 0.6,
    accBonus: 0.08 + (focused ? 0.25 : 0),
    critBonus: focused ? 0.15 : 0,
    pierceBonus: focused ? 2 : 0,
    focused,
    isSkill: true,
    isWeaponSkill: true,
    noCleave: true,
    noKnockback: true,
  };
  const r1 = performAttack(state, attacker, target, opts);
  const empty = {
    hit: false,
    crit: false,
    dmg: 0,
    killed: false,
    healed: 0,
    stunned: false,
    focusGained: 0,
    splash: [],
    thornsDmg: 0,
    covered: false,
  };
  const r2 =
    targetEnemy.hp > 0 && hero.hp > 0
      ? performAttack(state, attacker, target, opts)
      : empty;
  return {
    hit: r1.hit || r2.hit,
    crit: r1.crit || r2.crit,
    dmg: (r1.dmg || 0) + (r2.dmg || 0),
    killed: r1.killed || r2.killed,
    healed: (r1.healed || 0) + (r2.healed || 0),
    stunned: r1.stunned || r2.stunned,
    frozen: r1.frozen || r2.frozen,
    chilled: r1.chilled || r2.chilled,
    melted: r1.melted || r2.melted,
    focusGained: (r1.focusGained || 0) + (r2.focusGained || 0),
    thornsDmg: (r1.thornsDmg || 0) + (r2.thornsDmg || 0),
    attackerChilled: r1.attackerChilled || r2.attackerChilled,
    covered: r1.covered || r2.covered,
    splash: [...(r1.splash || []), ...(r2.splash || [])],
  };
}

// ---------- 🏹 Лук: Метка охотника ----------
export function performHuntersMark(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.85, accBonus: 0.15, ignoreCover: true, noCleave: true },
    {
      post(ctx) {
        const { c, targetEnemy } = ctx;
        if (targetEnemy.hp > 0) {
          targetEnemy.marked = true;
          c.log.push({
            text: `🎯 ${targetEnemy.name} под Меткой охотника (+15% точн., +25% крита отряду до конца раунда)!`,
            cls: "cl-hit",
          });
        }
      },
    },
  );
}

// ---------- 🏹 Арбалет: Отбрасывающий болт ----------
export function performKnockbackBolt(ctx) {
  return attackPipeline(
    ctx,
    {
      dmgMult: 0.9,
      accBonus: 0.08,
      pierceBonus: 1,
      noCleave: true,
      noKnockback: true,
    },
    {
      post(ctx, res) {
        const { state, c, targetEnemy } = ctx;
        if (targetEnemy.hp <= 0 || !targetEnemy.grid) return;
        if (targetEnemy.grid.row === 0) {
          const col = targetEnemy.grid.col;
          const back = c.enemies.find(
            (e) => e.hp > 0 && e.grid?.row === 1 && e.grid?.col === col,
          );
          if (!back) {
            moveUnitToCell(c.enemies, targetEnemy, 1, col);
            c.log.push({
              text: `🏹 Болт отбрасывает ${targetEnemy.name} в тыл!`,
              cls: "cl-hit",
            });
            onUnitEnterTile(state, "enemy", targetEnemy, enemyTier(state));
            if (targetEnemy.hp <= 0) res.killed = true;
          } else {
            const colDmg = 4 + enemyTier(state);
            targetEnemy.hp = Math.max(0, targetEnemy.hp - colDmg);
            back.hp = Math.max(0, back.hp - colDmg);
            res.dmg += colDmg;
            res.splash.push({
              uid: back.uid,
              dmg: colDmg,
              killed: back.hp <= 0,
              name: back.name,
            });
            if (targetEnemy.hp > 0) {
              targetEnemy.stunned = true;
              targetEnemy.intent = { type: "stunned" };
              res.stunned = true;
            } else {
              res.killed = true;
            }
            c.log.push({
              text: `💥 Столкновение! ${targetEnemy.name} врезается в ${back.name} (−${colDmg} ОЗ обоим)!`,
              cls: "cl-hit",
            });
            if (targetEnemy.hp <= 0) {
              c.log.push({
                text: `☠️ ${targetEnemy.name} повержен!`,
                cls: "cl-death",
              });
              addLog(state, `☠️ ${targetEnemy.name} повержен!`, "good");
            }
            if (back.hp <= 0) {
              c.log.push({
                text: `☠️ ${back.name} повержен!`,
                cls: "cl-death",
              });
              addLog(state, `☠️ ${back.name} повержен!`, "good");
            }
          }
        } else {
          targetEnemy.weakened = Math.max(Number(targetEnemy.weakened) || 0, 1);
          c.log.push({
            text: `🏹 Болт прижимает ${targetEnemy.name} (−40% к след. атаке)!`,
            cls: "cl-hit",
          });
        }
      },
    },
  );
}

// ---------- 🪄 Посох: Магическая руна ----------
export function performArcaneRune(ctx) {
  const { hero, c, setCd } = ctx;
  if (!hero.grid || !c.tiles?.hero) return { hit: false };
  setCd();
  hero.defending = true;
  const k = tileKey(hero.grid.row, hero.grid.col);
  const cur = getTileAt(c, "hero", hero);
  let focusGained = 0;
  if (cur?.type === "rune") {
    c.tiles.hero[k].ttl = 4;
    if ((hero.focus ?? 0) < (hero.maxFocus ?? 3)) {
      hero.focus = (hero.focus ?? 0) + 1;
      focusGained = 1;
    }
    c.log.push({
      text: `✨ ${hero.name} подпитывает Древнюю руну (🛡️ защита ×2${focusGained ? ", +1 ⚡" : ""})!`,
      cls: "cl-heal",
    });
  } else {
    c.tiles.hero[k] = { type: "rune", ttl: 4 };
    c.log.push({
      text: `✨ ${hero.name} начертает Древнюю руну под собой (🛡️ защита ×2, 4 х.: +15% крита, +1 урона)!`,
      cls: "cl-heal",
    });
  }
  return { hit: true, runePlaced: true, focusGained };
}

// ---------- ⚡ Жезл: Смена полярности ----------
export function performPolaritySwap(ctx) {
  return attackPipeline(
    ctx,
    { dmgMult: 0.75, accBonus: 0.15, ignoreCover: true, noCleave: true },
    {
      post(ctx, res) {
        const { state, c, targetEnemy } = ctx;
        if (targetEnemy.hp <= 0 || !targetEnemy.grid) return;
        const partner = findPolaritySwapPartner(c, targetEnemy);
        if (!partner) {
          targetEnemy.weakened = Math.max(Number(targetEnemy.weakened) || 0, 1);
          c.log.push({
            text: `🌀 ${targetEnemy.name} дезориентирован сменой полярности (−40% к след. атаке)!`,
            cls: "cl-hit",
          });
          return;
        }
        moveUnitToCell(
          c.enemies,
          targetEnemy,
          partner.grid.row,
          partner.grid.col,
        );
        c.log.push({
          text: `🔄 Смена полярности: ${targetEnemy.name} и ${partner.name} меняются местами!`,
          cls: "cl-hit",
        });
        const tier = enemyTier(state);
        onUnitEnterTile(state, "enemy", targetEnemy, tier);
        if (targetEnemy.hp <= 0) res.killed = true;
        if (partner.hp > 0) onUnitEnterTile(state, "enemy", partner, tier);
      },
    },
  );
}
