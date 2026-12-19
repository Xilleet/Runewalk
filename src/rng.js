// ============================================================
// rng.js — детерминированный ГПСЧ: хэш строки (xmur3) + mulberry32.
// Один и тот же сид => один и тот же мир и последовательность бросков.
// Состояние (rng.s) сериализуется в сохранение.
// ============================================================

export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

export function makeRng(seedStr) {
  const rng = {
    seed: String(seedStr),
    s: hashSeed(String(seedStr)),
    next() {
      rng.s = (rng.s + 0x6d2b79f5) | 0;
      let t = rng.s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(a, b) {
      return a + Math.floor(rng.next() * (b - a + 1));
    },
    chance(p) {
      return rng.next() < p;
    },
    pick(arr) {
      return arr[Math.floor(rng.next() * arr.length)];
    },
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
  return rng;
}
