// ============================================================
// music/notes.js — нотные хелперы чиптюн-трекера: разбор строк
// вида "C#4:0.4" в полутоны с громкостью для N().
// ============================================================

export const NOTE_MAP = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

export function toSemi(tok) {
  const m = tok.match(/^([A-G][#b]?)(\d)$/);
  return m ? Number(m[2]) * 12 + NOTE_MAP[m[1]] : 45;
}

// root — базовая нота инструмента ('A3'=220Hz, 'A2'=110Hz, 'A4'=440Hz)
export function N(inst, pan, score, root = "A3") {
  const base = toSemi(root);
  const notes = score
    .replace(/\|/g, " ")
    .trim()
    .split(/\s+/)
    .map((tok) => {
      if (tok === "." || tok === "-") return 0;
      const [name, volStr] = tok.split(":");
      const semi = Math.max(1, 12 + (toSemi(name) - base));
      const vol = volStr ? Math.min(0.99, Math.max(0.05, Number(volStr))) : 0;
      return semi + vol;
    });
  return [inst, pan, ...notes];
}
