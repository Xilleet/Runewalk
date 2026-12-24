import { animateSlots, shakeBattleStage } from "../anim.js";
import { skip3dDice } from "../dice3d.js";
import { sfx } from "../sfx.js";

export function createBattleFx(ctx) {
  const { game, els, uiState, api } = ctx;

  function spawnFloat(uid, text, cls) {
    const el = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!el) return;
    const tag = document.createElement("span");
    tag.className = `float-num ${cls}`;
    tag.textContent = text;
    el.appendChild(tag);
    setTimeout(() => tag.remove(), 900);
  }

  function pulseClass(uid, cls, ms = 450) {
    const el = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }

  function spawnFtkSlots(uid, hit, crit) {
    const card = els.battleRoot.querySelector(`[data-uid="${uid}"]`);
    if (!card) return;
    const old = card.querySelector(".ftk-slots");
    if (old) old.remove();

    const outcomes = crit
      ? ["crit", "crit", "crit"]
      : hit
        ? Math.random() < 0.5
          ? ["ok", "ok", "fail"]
          : ["ok", "fail", "ok"]
        : Math.random() < 0.5
          ? ["ok", "fail", "fail"]
          : ["fail", "fail", "fail"];

    const wrap = document.createElement("div");
    wrap.className = "ftk-slots";
    wrap.innerHTML = outcomes
      .map(
        (cls) =>
          `<div class="ftk-slot ${cls}">${cls === "crit" ? "💥" : cls === "ok" ? "⚔️" : "✖"}</div>`,
      )
      .join("");
    card.appendChild(wrap);

    const slots = wrap.querySelectorAll(".ftk-slot");
    const fast = game.fastBattle;
    animateSlots(slots, fast);
    outcomes.forEach((cls, i) => {
      setTimeout(() => sfx.slot(i, cls !== "fail"), i * (fast ? 45 : 105));
    });
    setTimeout(() => wrap.remove(), fast ? 320 : 700);
  }

  function battleFx(ev) {
    if (!ev || els.battleRoot.classList.contains("hidden")) return;
    const hitDelay = game.fastBattle ? 60 : 140;
    if (ev.type === "slots") {
      els.battleRoot.querySelectorAll(".battle-actions button").forEach((b) => {
        b.disabled = true;
      });
      spawnFtkSlots(ev.t, ev.hit, ev.crit);
      return;
    }
    if (ev.type === "attack") {
      pulseClass(
        ev.a,
        ev.side === "hero" ? "fx-lunge-right" : "fx-lunge-left",
        380,
      );
      setTimeout(() => {
        if (ev.hit) {
          if (ev.crit) {
            sfx.crit();
            shakeBattleStage(
              els.battleRoot.querySelector(".battle-stage"),
              true,
            );
          } else {
            sfx.hit();
          }
          pulseClass(ev.t, "fx-hit", 420);
          const coverSuffix = ev.covered ? " 🧱" : "";
          spawnFloat(
            ev.t,
            ev.crit
              ? `−${ev.dmg} 💥 КРИТ!${coverSuffix}`
              : `−${ev.dmg}${coverSuffix}`,
            ev.crit ? "crit" : "dmg",
          );
          if (ev.healed) spawnFloat(ev.a, `+${ev.healed} ОЗ`, "heal");
          if (ev.focusGained) spawnFloat(ev.a, `+${ev.focusGained} ⚡`, "crit");
          if (ev.focusDrained)
            spawnFloat(ev.t, `−${ev.focusDrained} ⚡`, "dmg");
          if (ev.frozen) spawnFloat(ev.t, "🧊 Заморожен!", "crit");
          else if (ev.chilled) spawnFloat(ev.t, "🥶 Озноб!", "miss");
          if (ev.attackerChilled) spawnFloat(ev.a, "🥶 Озноб!", "miss");
          if (ev.melted) spawnFloat(ev.t, "💧 Растаял!", "heal");
          if (ev.stunned) spawnFloat(ev.t, "💫 Оглушён!", "crit");
          if (ev.thornsDmg) {
            pulseClass(ev.a, "fx-hit", 380);
            spawnFloat(ev.a, `−${ev.thornsDmg} 🌵`, "dmg");
          }
          if (ev.splash) {
            for (const sp of ev.splash) {
              pulseClass(sp.uid, "fx-hit", 380);
              spawnFloat(sp.uid, `−${sp.dmg}`, "dmg");
            }
          }
        } else {
          sfx.miss();
          spawnFloat(ev.t, "Промах", "miss");
        }
      }, hitDelay);
    } else if (ev.type === "bomb") {
      sfx.bomb();
      shakeBattleStage(els.battleRoot.querySelector(".battle-stage"), true);
      for (const sp of ev.splash) {
        pulseClass(sp.uid, "fx-hit", 420);
        spawnFloat(sp.uid, `−${sp.dmg} 💥`, "crit");
      }
    } else if (ev.type === "heal") {
      sfx.heal();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, `+${ev.amount} ОЗ`, "heal");
    } else if (ev.type === "focus") {
      sfx.defend();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, ev.label || `+${ev.amount} ⚡`, "crit");
    } else if (ev.type === "buff") {
      sfx.heal();
      for (const tid of ev.targets || []) {
        pulseClass(tid, "fx-heal", 450);
        spawnFloat(tid, ev.label, "heal");
      }
    } else if (ev.type === "enemy_aoe") {
      pulseClass(ev.a, "fx-lunge-left", 380);
      setTimeout(() => {
        sfx.hit();
        for (const h of ev.hits) {
          if (h.hit) {
            pulseClass(h.targetId, "fx-hit", 400);
            spawnFloat(
              h.targetId,
              `−${h.dmg}${h.covered ? " 🧱" : ""}${h.chilled ? " 🥶" : ""}`,
              "dmg",
            );
            if (h.thornsDmg) {
              pulseClass(ev.a, "fx-hit", 380);
              spawnFloat(ev.a, `−${h.thornsDmg} 🌵`, "dmg");
            }
            if (h.splash) {
              for (const sp of h.splash) {
                pulseClass(sp.uid, "fx-hit", 380);
                spawnFloat(sp.uid, `−${sp.dmg}`, "dmg");
              }
            }
          } else {
            spawnFloat(h.targetId, "Промах", "miss");
          }
        }
      }, hitDelay);
    } else if (ev.type === "summon") {
      sfx.lvlup();
      pulseClass(ev.t, "fx-heal", 450);
      spawnFloat(ev.t, "💀 Призыв!", "crit");
    } else if (ev.type === "defend") {
      sfx.defend();
      pulseClass(ev.t, "fx-heal", 400);
      spawnFloat(
        ev.t,
        ev.label || (ev.heal > 0 ? `🛡️ +${ev.heal} ОЗ` : "🛡️ Защита"),
        "heal",
      );
    } else if (ev.type === "hero_stun") {
      sfx.miss();
      pulseClass(ev.t, "fx-hit", 380);
      spawnFloat(ev.t, "💫 Оглушён!", "crit");
    } else if (ev.type === "hero_frozen") {
      sfx.miss();
      pulseClass(ev.t, "fx-hit", 380);
      spawnFloat(ev.t, "🧊 Заморожен!", "crit");
    } else if (ev.type === "move") {
      sfx.step();
      pulseClass(ev.t, "fx-move", 340);
    } else if (ev.type === "tile") {
      if (ev.kind === "heal") {
        sfx.heal();
        pulseClass(ev.uid, "fx-heal", 420);
        spawnFloat(ev.uid, `+${ev.dmg} ОЗ`, "heal");
        return;
      }
      if (ev.kind === "focus") {
        sfx.defend();
        pulseClass(ev.uid, "fx-heal", 420);
        spawnFloat(ev.uid, `+${ev.dmg} ⚡`, "crit");
        return;
      }
      if (ev.kind === "fire") sfx.hit();
      else sfx.crit();
      pulseClass(ev.uid, "fx-hit", 380);
      spawnFloat(
        ev.uid,
        `${ev.kind === "fire" ? "🔥" : "🪨"} −${ev.dmg}`,
        "dmg",
      );
    }
  }

  function binomAtLeast(n, p, req) {
    if (req <= 0) return 1;
    if (req > n) return 0;
    let prob = 0;
    let comb = 1;
    for (let k = 0; k <= n; k++) {
      if (k >= req) prob += comb * Math.pow(p, k) * Math.pow(1 - p, n - k);
      comb = (comb * (n - k)) / (k + 1);
    }
    return prob;
  }

  function skipCurrentDiceRoll() {
    const pe = game.state.pendingEvent;
    const hasRoll = pe?.kind === "traits_reveal" ? !!pe.rolled : !!pe?.result;
    if (
      !pe ||
      (pe.kind !== "dice" &&
        pe.kind !== "dungeon_entry" &&
        pe.kind !== "traits_reveal") ||
      !hasRoll ||
      pe._rollState === "done"
    )
      return;
    pe._rollState = "done";
    uiState.diceAnimating = false;
    skip3dDice();
    api.refresh();
  }

  return {
    spawnFloat,
    pulseClass,
    spawnFtkSlots,
    battleFx,
    binomAtLeast,
    skipCurrentDiceRoll,
  };
}
