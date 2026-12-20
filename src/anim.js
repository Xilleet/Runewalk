// ============================================================
// anim.js — плавный бег цифр, stagger-карточки и тряска арены
// ============================================================

import { animate, stagger } from "../vendor/animejs.js";

export function tweenNumber(el, from, to, suffix = "", duration = 480) {
  if (!el) return;
  if (from === to) {
    el.textContent = `${to}${suffix}`;
    return;
  }
  const state = { val: from };
  try {
    animate(state, {
      val: to,
      duration,
      ease: "outQuad",
      onUpdate: () => {
        el.textContent = `${Math.round(state.val)}${suffix}`;
      },
    });
  } catch {
    el.textContent = `${to}${suffix}`;
  }
}

export function animateStagger(targets, fromY = 18) {
  try {
    animate(targets, {
      opacity: [0, 1],
      y: [fromY, 0],
      scale: [0.92, 1],
      duration: 420,
      delay: stagger(85),
      ease: "outBack",
    });
  } catch {
    /* ignore */
  }
}

export function animateSlots(targets, fast = false) {
  try {
    animate(targets, {
      opacity: [0, 1],
      scale: [0.4, 1],
      duration: fast ? 85 : 170,
      delay: stagger(fast ? 45 : 105),
      ease: "outBack",
    });
  } catch {
    /* ignore */
  }
}

export function shakeBattleStage(stageEl, heavy = false) {
  if (!stageEl) return;
  const amp = heavy ? 11 : 6;
  try {
    animate(stageEl, {
      x: [-amp, amp, -amp * 0.65, amp * 0.65, -2, 0],
      y: [amp * 0.35, -amp * 0.35, 2, 0],
      duration: heavy ? 380 : 260,
      ease: "outQuad",
    });
  } catch {
    /* ignore */
  }
}
