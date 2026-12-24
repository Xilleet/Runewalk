// ============================================================
// dice.js — фирменные кубиковые проверки в духе For the King.
// Каждая характеристика даёт шанс успеха на отдельном кубе d6.
// Бросаем N кубов; куб успешен, если выпало <= порога.
// ============================================================

export function statChance(stat) {
  // стат 4–6 => порог 2 (33%), 7–9 => порог 3 (50%), 10–12 => порог 4 (67%), 13+ => 5 (83%)
  return Math.min(0.85, Math.max(0.15, 0.1 + stat * 0.06));
}

export function statThreshold(stat) {
  return Math.max(1, Math.min(5, Math.floor(statChance(stat) * 6)));
}

export function rollSkillCheck(rng, stat, diceCount = 5, focusSpent = 0) {
  const threshold = statThreshold(stat);
  const guaranteed = Math.min(diceCount, Math.max(0, focusSpent | 0));
  const rolls = [];
  let successes = 0;
  for (let i = 0; i < diceCount; i++) {
    if (i < guaranteed) {
      const v = rng.int(1, threshold);
      successes++;
      rolls.push({ v, ok: true, focused: true });
    } else {
      const v = rng.int(1, 6);
      const ok = v <= threshold;
      if (ok) successes++;
      rolls.push({ v, ok, focused: false });
    }
  }
  return { rolls, successes, threshold, stat, focusSpent: guaranteed };
}

export function eventDiceForHero(hero, stat, baseDice = 5) {
  if (!hero) return baseDice;
  let d = baseDice;
  if (Array.isArray(hero.perks)) {
    if (stat === "agi" && hero.perks.includes("quick_hands")) d += 1;
    if (stat === "int" && hero.perks.includes("soul_reaper")) d += 1;
  }
  if (Array.isArray(hero.traits) && hero.traits.includes("lucky")) d += 1;
  return d;
}

export const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
