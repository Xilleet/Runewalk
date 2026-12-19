// ============================================================
// dice.js — фирменные кубиковые проверки в духе For the King.
// Каждая характеристика даёт шанс успеха на отдельном кубе d6.
// Бросаем N кубов; куб успешен, если выпало <= порога.
// ============================================================

export function statChance(stat) {
  // характеристика 4 => ~42%, 8 => ~72%, 10 => ~87%
  return Math.min(0.9, Math.max(0.15, 0.12 + stat * 0.075));
}

export function statThreshold(stat) {
  return Math.max(1, Math.min(6, Math.round(statChance(stat) * 6)));
}

export function rollSkillCheck(rng, stat, diceCount = 5) {
  const threshold = statThreshold(stat);
  const rolls = [];
  let successes = 0;
  for (let i = 0; i < diceCount; i++) {
    const v = rng.int(1, 6);
    const ok = v <= threshold;
    if (ok) successes++;
    rolls.push({ v, ok });
  }
  return { rolls, successes, threshold, stat };
}

export const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
