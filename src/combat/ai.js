// ============================================================
// combat/ai.js — исполнение ходов союзников (summons) и врагов:
// разбор всех типов намерений (move/guard/heal/cover/summon/
// aoe/line/bomb/row_cleave/push/pull/...) в executeEnemyTurn.
// ============================================================

import { BAL } from "../data.js";
import { addLog, isNight } from "../state.js";
import {
  getTileAt,
  onUnitEnterTile,
  igniteTileAt,
  igniteBushesAt,
} from "../battlefield.js";
import { enemyTier, makeEnemy } from "./enemies.js";
import {
  clearDeadAt,
  pickEnemyMoveDest,
  moveUnitToCell,
  ENEMY_INTENT_MODS,
} from "./grid.js";
import { meltUnit, applyChill, consumeWeakened } from "./status.js";
import { heroCombatStats } from "./stats.js";
import { rollEnemyIntent, findHeroSideTarget } from "./intent.js";
import { performAttack, performMove } from "./attacks.js";

export function executeAllyTurn(state, ally) {
  const c = state.combat;
  const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
  if (!aliveEnemies.length) return null;

  const col = ally.grid?.col;
  const sameLineFront = aliveEnemies.find(
    (e) => e.grid?.col === col && e.grid?.row === 0,
  );
  const frontLowest = aliveEnemies
    .filter((e) => e.grid?.row === 0)
    .sort((a, b) => a.hp - b.hp)[0];
  const target =
    sameLineFront ||
    frontLowest ||
    aliveEnemies.slice().sort((a, b) => a.hp - b.hp)[0];

  const res = performAttack(
    state,
    { kind: "ally", ref: ally },
    { kind: "enemy", ref: target },
  );
  return { action: "attack", targetId: target.uid, ...res };
}
export function executeEnemyTurn(state, enemy) {
  const c = state.combat;
  const intent = enemy.intent || { type: "attack" };

  if (enemy.frozen || intent.type === "frozen") {
    enemy.frozen = false;
    enemy.chilled = 0;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🧊 ${enemy.name} скован льдом и пропускает ход!`,
      cls: "cl-miss",
    });
    return { action: "frozen" };
  }
  if (enemy.stunned || intent.type === "stunned") {
    enemy.stunned = false;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `💫 ${enemy.name} оглушён и пропускает ход!`,
      cls: "cl-miss",
    });
    return { action: "stunned" };
  }
  if (intent.type === "done") {
    return { action: "done" };
  }

  if (intent.type === "move") {
    let dest = intent.dest;
    const taken =
      !dest ||
      c.enemies.some(
        (e) =>
          e.hp > 0 &&
          e.grid &&
          e.grid.row === dest.row &&
          e.grid.col === dest.col,
      );
    if (taken) dest = pickEnemyMoveDest(state, enemy);
    if (dest) {
      enemy.justMoved = true;
      enemy.intent = { type: "done" };
      performMove(state, { kind: "enemy", ref: enemy }, dest.row, dest.col);
      return { action: "move" };
    }
    enemy.justMoved = false;
    enemy.defending = true;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} не находит места для маневра и уходит в оборону.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal: 0 };
  }
  enemy.justMoved = false;

  if (intent.type === "guard") {
    enemy.defending = true;
    const heal = Math.min(enemy.maxHp - enemy.hp, 2 + enemyTier(state));
    enemy.hp += heal;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} уходит в оборону${heal > 0 ? ` (+${heal} ОЗ)` : ""}.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal };
  }

  if (intent.type === "heal_ally") {
    const wounded = c.enemies
      .filter((e) => e.hp > 0 && e.hp < e.maxHp)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    const patient =
      c.enemies.find(
        (e) => e.uid === intent.targetId && e.hp > 0 && e.hp < e.maxHp,
      ) || wounded[0];
    if (patient) {
      const rawHeal =
        enemy.id === "ice_crystal"
          ? state.bossEmpowered
            ? 4
            : 3
          : 5 + enemyTier(state);
      const amount = Math.min(patient.maxHp - patient.hp, rawHeal);
      patient.hp += amount;
      patient.weakened = false;
      patient.chilled = 0;
      enemy.intent = { type: "done" };
      c.log.push({
        text: `💚 ${enemy.name} врачует ${patient.name}: +${amount} ОЗ!`,
        cls: "cl-hit",
      });
      return { action: "heal", targetId: patient.uid, amount };
    }
    enemy.defending = true;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} уходит в оборону.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal: 0 };
  }

  if (intent.type === "cover_ally") {
    enemy.defending = true;
    const dest = intent.dest;
    const occupied =
      !dest ||
      c.enemies.some(
        (e) =>
          e !== enemy &&
          e.hp > 0 &&
          e.grid?.row === dest.row &&
          e.grid?.col === dest.col,
      );
    let moved = false;
    if (
      !occupied &&
      !(enemy.grid?.row === dest.row && enemy.grid?.col === dest.col)
    ) {
      clearDeadAt(c.enemies, dest.row, dest.col, enemy);
      enemy.grid = { row: dest.row, col: dest.col };
      moved = true;
      onUnitEnterTile(state, "enemy", enemy, enemyTier(state));
    }
    const heal = Math.min(enemy.maxHp - enemy.hp, 2 + enemyTier(state));
    enemy.hp += heal;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🧱 ${enemy.name} встаёт в авангард и поднимает щит${heal > 0 ? ` (+${heal} ОЗ)` : ""}!`,
      cls: "cl-heal",
    });
    return { action: "guard", heal, moved };
  }

  if (intent.type === "summon") {
    const aliveEnemies = c.enemies.filter((e) => e.hp > 0);
    const occupied = new Set(
      c.enemies
        .filter((e) => e.hp > 0 && e.grid)
        .map((e) => `${e.grid.row},${e.grid.col}`),
    );
    let freeCell = null;
    for (const row of [0, 1]) {
      const cols = state.rng.shuffle([0, 1, 2, 3]);
      for (const col of cols) {
        if (occupied.has(`${row},${col}`)) continue;
        const tile = getTileAt(c, "enemy", { grid: { row, col } });
        if (tile?.type === "fire") continue;
        freeCell = { row, col };
        break;
      }
      if (freeCell) break;
    }
    if (aliveEnemies.length < 4 && freeCell) {
      const minionId = "skeleton";
      const minion = makeEnemy(
        minionId,
        state.rng,
        enemyTier(state),
        false,
        isNight(state),
      );
      if (c.boss) {
        minion.maxHp = Math.max(10, Math.round(minion.maxHp * 0.75));
        minion.hp = minion.maxHp;
      }
      const sameCount = c.enemies.filter((e) => e.id === minionId).length;
      if (sameCount > 0) {
        minion.num = sameCount + 1;
        minion.name = `${minion.name} #${minion.num}`;
      }
      minion.summoned = true;
      minion.xp = 0;
      minion.gold = 0;
      clearDeadAt(c.enemies, freeCell.row, freeCell.col, minion);
      minion.grid = freeCell;
      minion.intent = rollEnemyIntent(state, minion);
      c.enemies.push(minion);
      c.order.push({ kind: "enemy", ref: minion });
      enemy.intent = { type: "done" };
      c.log.push({
        text: `🪦 ${enemy.name} поднимает ${minion.emoji} ${minion.name}!`,
        cls: "cl-death",
      });
      return { action: "summon", summonedUid: minion.uid };
    }
    enemy.defending = true;
    enemy.intent = { type: "done" };
    c.log.push({
      text: `🛡️ ${enemy.name} не находит места для призыва и уходит в оборону.`,
      cls: "cl-heal",
    });
    return { action: "guard", heal: 0 };
  }

  if (intent.type === "aoe" || intent.type === "blizzard_aoe") {
    const isBlizz = intent.type === "blizzard_aoe";
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0)
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0)
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: isBlizz ? ENEMY_INTENT_MODS.blizzard_aoe.mult : BAL.aoeMult,
        ignoreCover: isBlizz,
        accBonus: 0.05,
      });
      if (isBlizz && res.hit && tw.ref.hp > 0) {
        const cr = applyChill(state, tw.kind, tw.ref, false);
        if (cr.chilled) res.chilled = true;
      }
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "line") {
    const col = intent.targetCol ?? 0;
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0 && h.grid?.col === col)
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0 && a.grid?.col === col)
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `⚡ ${enemy.name} рассекает линию ${col + 1}!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.line.mult,
        ignoreCover: true,
        accBonus: 0.05,
      });
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "bomb_lob") {
    const cols = intent.targetCols || [0, 1];
    const hits = [];
    const targets = [
      ...state.party
        .filter((h) => h.hp > 0 && cols.includes(h.grid?.col))
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter((a) => a.hp > 0 && cols.includes(a.grid?.col))
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `💣 ${enemy.name} швыряет бомбу в колонки ${cols[0] + 1}–${cols[1] + 1}!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.bomb_lob.mult,
        ignoreCover: true,
        accBonus: 0.08,
      });
      if (res.hit && tw.ref.hp > 0) meltUnit(state, tw.ref, "Взрыв бомбы");
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    const coords = [];
    for (const row of [0, 1]) {
      for (const col of cols) coords.push({ row, col });
    }
    igniteBushesAt(state, "hero", coords, "Бомба врага");
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  if (intent.type === "row_cleave") {
    const row = intent.targetRow ?? 0;
    const cols = intent.targetCols || [0, 1];
    const hits = [];
    const targets = [
      ...state.party
        .filter(
          (h) => h.hp > 0 && h.grid?.row === row && cols.includes(h.grid.col),
        )
        .map((h) => ({ kind: "hero", ref: h })),
      ...(c.allies || [])
        .filter(
          (a) => a.hp > 0 && a.grid?.row === row && cols.includes(a.grid.col),
        )
        .map((a) => ({ kind: "ally", ref: a })),
    ];
    c.log.push({
      text: `🪓 ${enemy.name} сметает ${row === 0 ? "авангард" : "тыл"} (${cols[0] + 1}–${cols[1] + 1})!`,
      cls: "cl-hit",
    });
    for (const tw of targets) {
      const res = performAttack(state, { kind: "enemy", ref: enemy }, tw, {
        dmgMult: ENEMY_INTENT_MODS.row_cleave.mult,
        accBonus: 0.05,
      });
      hits.push({ targetId: tw.ref.uid || tw.ref.id, ...res });
      if (enemy.hp <= 0) break;
    }
    consumeWeakened(enemy);
    enemy.intent = { type: "done" };
    return { action: "aoe", hits };
  }

  const target = findHeroSideTarget(state, intent.targetId);
  if (!target) {
    enemy.intent = { type: "done" };
    return { action: "done" };
  }
  const mod = ENEMY_INTENT_MODS[intent.type] || ENEMY_INTENT_MODS.attack;
  const targetKind = target.summon ? "ally" : "hero";
  const isColdTarget = (target.chilled || 0) > 0 || !!target.frozen;
  const lanceBonus = intent.type === "ice_lance" && isColdTarget ? 1.25 : 1.0;
  const res = performAttack(
    state,
    { kind: "enemy", ref: enemy },
    { kind: targetKind, ref: target },
    {
      dmgMult: mod.mult * lanceBonus,
      ignoreCover: mod.ignoreCover,
      coverPierce: mod.coverPierce || 0,
    },
  );

  const heroSide = [
    ...state.party,
    ...(c.allies || []).filter((a) => a.hp > 0),
  ];
  const tier = enemyTier(state);

  if (res.hit && target.hp > 0 && enemy.hp > 0) {
    if (
      (intent.type === "push" || intent.type === "chill_push") &&
      target.grid?.row === 0
    ) {
      if (!target.summon && target.traits?.includes("juggernaut")) {
        c.log.push({
          text: `🗿 ${target.name} стоит скалой и не сдвигается (Колосс)!`,
          cls: "cl-heal",
        });
      } else {
        const col = target.grid.col;
        const back = heroSide.find(
          (u) => u.hp > 0 && u.grid?.row === 1 && u.grid?.col === col,
        );
        if (!back) {
          moveUnitToCell(heroSide, target, 1, col);
          res.movedId = target.uid || target.id;
          c.log.push({
            text: `🔨 ${enemy.name} отбрасывает ${target.name} в тыл!`,
            cls: "cl-hit",
          });
          onUnitEnterTile(
            state,
            targetKind,
            target,
            tier,
            target.summon ? 0 : heroCombatStats(target).hazardResist || 0,
          );
        } else {
          const colDmg = 3 + tier;
          target.hp = Math.max(0, target.hp - colDmg);
          back.hp = Math.max(0, back.hp - colDmg);
          res.dmg += colDmg;
          res.splash.push({
            uid: back.uid || back.id,
            dmg: colDmg,
            killed: back.hp <= 0,
            name: back.name,
          });
          c.log.push({
            text: `💥 Столкновение! ${target.name} врезается в ${back.name} (−${colDmg} ОЗ обоим)!`,
            cls: "cl-hit",
          });
          if (target.hp <= 0) {
            const msg = `💔 ${target.name} без сознания!`;
            c.log.push({ text: msg, cls: "cl-death" });
            if (!target.summon) addLog(state, msg, "bad");
          }
          if (back.hp <= 0) {
            const msg = `💔 ${back.name} без сознания!`;
            c.log.push({ text: msg, cls: "cl-death" });
            if (!back.summon) addLog(state, msg, "bad");
          }
        }
      }
    } else if (intent.type === "pull" && target.grid?.row === 1) {
      if (!target.summon && target.traits?.includes("juggernaut")) {
        c.log.push({
          text: `🗿 ${target.name} не поддаётся рывку (Колосс)!`,
          cls: "cl-heal",
        });
      } else {
        const col = target.grid.col;
        const front = heroSide.find(
          (u) => u.hp > 0 && u.grid?.row === 0 && u.grid?.col === col,
        );
        moveUnitToCell(heroSide, target, 0, col);
        res.movedId = target.uid || target.id;
        if (front) res.swappedId = front.uid || front.id;
        c.log.push({
          text: front
            ? `🪝 ${enemy.name} вытягивает ${target.name} в авангард (вместо ${front.name})!`
            : `🪝 ${enemy.name} вытягивает ${target.name} в авангард!`,
          cls: "cl-hit",
        });
        onUnitEnterTile(
          state,
          targetKind,
          target,
          tier,
          target.summon ? 0 : heroCombatStats(target).hazardResist || 0,
        );
        if (front) {
          onUnitEnterTile(
            state,
            front.summon ? "ally" : "hero",
            front,
            tier,
            front.summon ? 0 : heroCombatStats(front).hazardResist || 0,
          );
        }
      }
    } else if (intent.type === "ignite") {
      igniteTileAt(state, "hero", target.grid, enemy.name);
      if (meltUnit(state, target, enemy.name)) res.melted = true;
    } else if (intent.type === "curse") {
      target.weakened = true;
      c.log.push({
        text: `❄️ ${target.name} ослаблен (−40% к след. атаке)!`,
        cls: "cl-hit",
      });
    } else if (
      (intent.type === "drain_focus" || intent.type === "frost_drain") &&
      !target.summon &&
      (target.focus || 0) > 0
    ) {
      if (target.traits?.includes("stoic")) {
        c.log.push({
          text: `🪨 ${target.name} сохраняет ясность разума (Стоик)!`,
          cls: "cl-heal",
        });
      } else {
        target.focus--;
        res.focusDrained = 1;
        c.log.push({
          text: `🌀 ${enemy.name} вытягивает −1 ⚡ Фокуса у ${target.name}!`,
          cls: "cl-hit",
        });
      }
    } else if (intent.type === "freeze_cast") {
      const cr = applyChill(state, targetKind, target, true);
      if (cr.frozen) res.frozen = true;
      else if (cr.chilled) res.chilled = true;
    } else if (
      intent.type === "stun" &&
      !target.summon &&
      state.rng.chance(0.55)
    ) {
      target.stunned = true;
      res.stunned = true;
      c.log.push({
        text: `💫 ${enemy.name} оглушает ${target.name}!`,
        cls: "cl-death",
      });
    }
    if (intent.type === "chill_push" || intent.type === "frost_drain") {
      const cr = applyChill(state, targetKind, target, false);
      if (cr.chilled) res.chilled = true;
    }
  }

  consumeWeakened(enemy);
  enemy.intent = { type: "done" };
  return { action: "attack", targetId: target.uid || target.id, ...res };
}
