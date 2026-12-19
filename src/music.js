// ============================================================
// music.js — 4-канальный чиптюн-трекер поверх локального ZzFX
// ============================================================

import { ZZFX } from "../vendor/zzfx.js";

const NOTE_MAP = {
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

function toSemi(tok) {
  const m = tok.match(/^([A-G][#b]?)(\d)$/);
  return m ? Number(m[2]) * 12 + NOTE_MAP[m[1]] : 45;
}

// root — базовая нота инструмента ('A3'=220Hz, 'A2'=110Hz, 'A4'=440Hz)
function N(inst, pan, score, root = "A3") {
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

// ---------- Инструменты ----------
const INST_EXPLORE = [
  [0.6, 0, 220, 0.02, 0.18, 0.25, 0, 1.0], // 0: мягкий лид (A3)
  [0.5, 0, 110, 0.01, 0.22, 0.18, 2, 0.8], // 1: бас (A2)
  [0.35, 0, 440, 0.01, 0.05, 0.15, 1, 1.2], // 2: лютня/арпеджио (A4)
  [0.32, 0, 85, 0, 0.03, 0.08, 4, 1.5, -5], // 3: перкуссия
];

const INST_BATTLE = [
  [0.65, 0, 220, 0.01, 0.12, 0.12, 2, 1.3], // 0: боевой лид (A3)
  [0.6, 0, 110, 0.01, 0.14, 0.08, 2, 1.6], // 1: плотный бас (A2)
  [0.42, 0, 95, 0, 0.04, 0.1, 4, 1.8, -6], // 2: ударные
];

// ---------- Поход (4 разных паттерна -> длинный цикл) ----------
const PAT_EXP_A = [
  N(
    0,
    -0.2,
    "A3 . C4 E4 | D4 C4 B3 . | A3 . C4 E4 | G4 F4 E4 . | F4 . E4 D4 | E4 C4 A3 . | B3 C4 D4 E4 | E4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "A2 . . .   | G2 . . .    | F2 . . .   | E2 . . .   | D2 . . .   | C2 . . .   | B1 . E2 .   | A2 . . .",
    "A2",
  ),
  N(
    2,
    0.3,
    ". A4:0.4 C5:0.4 E5:0.4 | . G4:0.4 B4:0.4 D5:0.4 | . F4:0.4 A4:0.4 C5:0.4 | . E4:0.4 G4:0.4 B4:0.4 | . D4:0.4 F4:0.4 A4:0.4 | . C4:0.4 E4:0.4 A4:0.4 | . B3:0.4 D4:0.4 G4:0.4 | . A4:0.4 C5:0.4 E5:0.4",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . . A3:0.4 | . . A3:0.5 . | A3 . . A3:0.4 | . . A3:0.5 . | A3 . . A3:0.4 | . . A3:0.5 . | A3 . A3:0.5 . | A3 . A3:0.4 .",
    "A3",
  ),
];
const PAT_EXP_B = [
  N(
    0,
    -0.2,
    "E4 . G4 A4 | G4 F4 E4 . | D4 . F4 G4 | F4 E4 D4 . | C4 . E4 G4 | F4 E4 D4 C4 | B3 . C4 D4 | E4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "C3 . . .   | G2 . . .   | D2 . . .   | A2 . . .   | C3 . . .   | F2 . . .    | G2 . . .   | E2 . . .",
    "A2",
  ),
  N(
    2,
    0.3,
    ". C5:0.4 E5:0.4 G5:0.4 | . G4:0.4 B4:0.4 D5:0.4 | . D4:0.4 F4:0.4 A4:0.4 | . A4:0.4 C5:0.4 E5:0.4 | . C5:0.4 E5:0.4 G5:0.4 | . F4:0.4 A4:0.4 C5:0.4 | . G4:0.4 B4:0.4 D5:0.4 | . E4:0.4 G#4:0.4 B4:0.4",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . A3:0.4 . | A3:0.6 . A3:0.4 . | A3 . A3:0.4 . | A3:0.6 . A3:0.4 . | A3 . A3:0.4 . | A3:0.6 . A3:0.4 . | A3 . A3:0.5 . | A3:0.7 . A3:0.5 A3:0.4",
    "A3",
  ),
];
const PAT_EXP_C = [
  N(
    0,
    -0.2,
    "A4 . G4 F4 | E4 . C4 . | D4 . E4 F4 | E4 . . . | F4 . G4 A4 | G4 . E4 . | D4 C4 B3 G3 | A3 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "F2 . C3 .  | C3 . G2 . | D2 . A2 .  | E2 . B2 . | F2 . C3 .  | G2 . D3 . | G2 . E2 .   | A2 . E2 .",
    "A2",
  ),
  N(
    2,
    0.3,
    ". F4:0.35 A4:0.35 C5:0.35 | . C4:0.35 E4:0.35 G4:0.35 | . D4:0.35 F4:0.35 A4:0.35 | . E4:0.35 G#4:0.35 B4:0.35 | . F4:0.35 A4:0.35 C5:0.35 | . G4:0.35 B4:0.35 D5:0.35 | . G4:0.35 E4:0.35 B3:0.35 | . A4:0.35 C5:0.35 E5:0.35",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . . . | . . A3:0.4 . | A3 . . . | . . A3:0.4 . | A3 . . . | . . A3:0.4 . | A3 . . A3:0.4 | A3 . A3:0.5 .",
    "A3",
  ),
];
const PAT_EXP_D = [
  N(
    0,
    -0.2,
    "A4 . E4 C4 | D4 E4 F4 . | G4 . D4 B3 | C4 D4 E4 . | F4 G4 A4 . | G4 F4 E4 . | D4 C4 B3 E4 | A3 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "A2 . E2 .  | D2 . A2 .  | G2 . D2 .  | C2 . G2 .  | F2 . C3 .  | C3 . G2 .  | D2 . E2 .   | A2 . E2 .",
    "A2",
  ),
  N(
    2,
    0.3,
    "A4:0.45 . C5:0.45 E5:0.45 | D5:0.45 . F4:0.45 A4:0.45 | G4:0.45 . B4:0.45 D5:0.45 | C5:0.45 . E4:0.45 G4:0.45 | F4:0.45 . A4:0.45 C5:0.45 | G4:0.45 . C5:0.45 E5:0.45 | D4:0.45 . G#4:0.45 B4:0.45 | A4:0.45 . . .",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . A3:0.5 A3:0.4 | A3 . A3:0.6 . | A3 . A3:0.5 A3:0.4 | A3 . A3:0.6 . | A3 . A3:0.5 A3:0.4 | A3 . A3:0.6 . | A3 . A3:0.6 A3:0.5 | A3 . A3:0.7 .",
    "A3",
  ),
];
const SONG_EXPLORE = [
  INST_EXPLORE,
  [PAT_EXP_A, PAT_EXP_B, PAT_EXP_C, PAT_EXP_D],
  [0, 0, 1, 2, 0, 1, 3, 2],
  102,
];

// ---------- Проклятые земли (Зона 2) ----------
const INST_Z2 = [
  [0.58, 0, 220, 0.03, 0.24, 0.34, 1, 0.7], // 0: тревожный лид (A3)
  [0.55, 0, 110, 0.02, 0.28, 0.25, 2, 0.65], // 1: тяжёлый бас (A2)
  [0.32, 0, 440, 0.01, 0.04, 0.24, 0, 1.1], // 2: холодный перезвон (A4)
  [0.3, 0, 75, 0, 0.04, 0.1, 4, 1.4, -6], // 3: глухой пульс
];

const PAT_Z2_A = [
  N(
    0,
    -0.2,
    "D4 . F4 . | Eb4 . D4 . | C4 . D4 Eb4 | D4 . A3 . | Bb3 . D4 . | C#4 . A3 . | G3 A3 Bb3 . | A3 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "D2 . . . | Eb2 . . . | C2 . . . | D2 . A2 . | Bb1 . . . | A2 . . . | G2 . Bb1 . | A2 . . .",
    "A2",
  ),
  N(
    2,
    0.28,
    ". D4:0.35 F4:0.35 A4:0.35 | . Eb4:0.35 G4:0.35 Bb4:0.35 | . C4:0.35 Eb4:0.35 G4:0.35 | . D4:0.35 F4:0.35 A4:0.35 | . Bb3:0.35 D4:0.35 F4:0.35 | . A4:0.35 C#5:0.35 E5:0.35 | . G4:0.35 Bb4:0.35 D5:0.35 | . A4:0.35 C#5:0.35 E5:0.35",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . . . | . . A3:0.35 . | A3 . . . | . . A3:0.45 . | A3 . . . | . . A3:0.35 . | A3 . A3:0.4 . | A3 . A3:0.5 .",
    "A3",
  ),
];
const PAT_Z2_B = [
  N(
    0,
    -0.2,
    "A4 . G4 . | F4 . Eb4 . | D4 . F4 G4 | A4 . . . | Bb4 . A4 G4 | F4 . E4 . | D4 Eb4 C#4 . | D4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "D2 . A2 . | F2 . C2 . | Bb1 . F2 . | A2 . E2 . | G2 . D2 . | Bb1 . G2 . | A2 . E2 . | D2 . . .",
    "A2",
  ),
  N(
    2,
    0.28,
    ". D4:0.35 A4:0.35 D5:0.35 | . F4:0.35 A4:0.35 C5:0.35 | . Bb3:0.35 D4:0.35 F4:0.35 | . A4:0.35 C#5:0.35 E5:0.35 | . G4:0.35 Bb4:0.35 D5:0.35 | . F4:0.35 A4:0.35 D5:0.35 | . A4:0.35 C#5:0.35 E5:0.35 | . D4:0.35 F4:0.35 A4:0.35",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . A3:0.35 . | . . A3:0.5 . | A3 . A3:0.35 . | . . A3:0.5 . | A3 . A3:0.4 . | . . A3:0.5 . | A3 . A3:0.5 A3:0.35 | A3 . . .",
    "A3",
  ),
];
const PAT_Z2_C = [
  N(
    0,
    -0.2,
    "D4 . . . | . F4 Eb4 D4 | C4 . . . | . . D4 Eb4 | F4 . . . | G4 F4 Eb4 D4 | C#4 . E4 . | D4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "D2 . . . | . . A2 . | C2 . . . | . . G2 . | Bb1 . . . | . . G2 . | A2 . . . | D2 . A2 .",
    "A2",
  ),
  N(
    2,
    0.28,
    "D5:0.35 . A4:0.25 . | F4:0.3 . . . | C5:0.35 . G4:0.25 . | Eb4:0.3 . . . | Bb4:0.35 . F4:0.25 . | D4:0.3 . . . | A4:0.35 . C#5:0.3 . | D5:0.3 . . .",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . . . | . . . . | A3:0.5 . . . | . . A3:0.3 . | A3 . . . | . . . . | A3:0.5 . A3:0.35 . | A3 . . .",
    "A3",
  ),
];
const SONG_EXPLORE_Z2 = [
  INST_Z2,
  [PAT_Z2_A, PAT_Z2_B, PAT_Z2_C],
  [0, 1, 0, 2, 1, 2],
  92,
];

// ---------- Город / таверна ----------
const PAT_TOWN_A = [
  N(
    0,
    -0.15,
    "D4 . F4 E4 | D4 A3 C4 . | D4 F4 G4 A4 | G4 . E4 . | F4 . G4 E4 | D4 C4 A3 . | C4 . D4 E4 | D4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "D2 . A2 .  | D2 . A2 .  | D2 . A2 .   | C3 . G2 . | F2 . C3 .  | D2 . A2 .  | C2 . G2 .  | D2 . A2 .",
    "A2",
  ),
  N(
    2,
    0.25,
    ". D4:0.4 F4:0.4 A4:0.4 | . D4:0.4 F4:0.4 A4:0.4 | . D4:0.4 G4:0.4 B4:0.4 | . C4:0.4 E4:0.4 G4:0.4 | . F4:0.4 A4:0.4 C5:0.4 | . D4:0.4 F4:0.4 A4:0.4 | . C4:0.4 E4:0.4 G4:0.4 | . D4:0.4 F4:0.4 A4:0.4",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.4 . | A3 . A3:0.5 A3:0.3",
    "A3",
  ),
];
const PAT_TOWN_B = [
  N(
    0,
    -0.15,
    "A4 . G4 F4 | E4 . C4 . | F4 G4 A4 G4 | E4 . . . | D4 E4 F4 G4 | A4 . F4 . | E4 D4 C4 E4 | D4 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "F2 . C3 .  | C3 . G2 . | F2 . C3 .   | E2 . B2 . | D2 . A2 .  | F2 . C3 .  | C2 . G2 .   | D2 . . .",
    "A2",
  ),
  N(
    2,
    0.25,
    ". F4:0.4 A4:0.4 C5:0.4 | . C4:0.4 E4:0.4 G4:0.4 | . F4:0.4 A4:0.4 C5:0.4 | . E4:0.4 G#4:0.4 B4:0.4 | . D4:0.4 F4:0.4 A4:0.4 | . F4:0.4 A4:0.4 C5:0.4 | . C4:0.4 E4:0.4 G4:0.4 | . D4:0.4 F4:0.4 A4:0.4",
    "A4",
  ),
  N(
    3,
    0.0,
    "A3 . A3:0.5 . | A3 . A3:0.4 . | A3 . A3:0.5 . | A3 . A3:0.6 . | A3 . A3:0.5 . | A3 . A3:0.4 . | A3 . A3:0.5 . | A3 . A3:0.6 .",
    "A3",
  ),
];
const SONG_TOWN = [INST_EXPLORE, [PAT_TOWN_A, PAT_TOWN_B], [0, 1, 0, 1], 112];

// ---------- Бой (2 части) ----------
const PAT_CMB_A = [
  N(
    0,
    -0.15,
    "A3 . C4 D4 | E4 . D#4 D4 | C4 . A3 B3 | C4 . B3 A3 | A3 . C4 D4 | E4 . G4 E4 | F4 . E4 D4 | C4 . B3 .",
    "A3",
  ),
  N(
    1,
    0.15,
    "A2 A2 A3 A2 | A2 A2 A3 A2 | G2 G2 G3 G2 | G2 G2 G3 G2 | F2 F2 F3 F2 | F2 F2 F3 F2 | G#2 G#2 G#3 G#2 | E2 E2 E3 E2",
    "A2",
  ),
  N(
    2,
    0.0,
    "A3 . A4:0.5 . | A3 . A4:0.5 . | A3 . A4:0.5 A3:0.5 | A4:0.5 . A3 A4:0.5 | A3 . A4:0.5 . | A3 . A4:0.5 . | A3 . A4:0.5 A3:0.5 | A4:0.5 A3 A4:0.6 A3:0.5",
    "A3",
  ),
];
const PAT_CMB_B = [
  N(
    0,
    -0.15,
    "E4 . G4 A4 | G4 . E4 . | F4 . E4 D4 | E4 . C4 . | D4 . E4 F4 | G4 . F4 E4 | D4 C4 B3 G#3 | A3 . . .",
    "A3",
  ),
  N(
    1,
    0.15,
    "C3 C3 C4 C3 | G2 G2 G3 G2 | D2 D2 D3 D2 | A2 A2 A3 A2 | F2 F2 F3 F2 | C3 C3 C4 C3 | E2 E2 E3 E2 | A2 A2 E2 .",
    "A2",
  ),
  N(
    2,
    0.0,
    "A3 A3:0.4 A4:0.5 . | A3 . A4:0.5 A3:0.4 | A3 A3:0.4 A4:0.5 . | A3 . A4:0.5 A3:0.4 | A3 A3:0.4 A4:0.5 . | A3 . A4:0.5 A3:0.4 | A3 . A4:0.6 A3:0.5 | A4:0.6 . A3 .",
    "A3",
  ),
];
const SONG_COMBAT = [INST_BATTLE, [PAT_CMB_A, PAT_CMB_B], [0, 1], 138];

// ---------- Босс (2 части) ----------
const PAT_BOSS_A = [
  N(
    0,
    -0.1,
    "F#3 . A3 A#3 | C#4 . A#3 A3 | F#3 . G3 A3 | F#3 . E3 . | C#4 . B3 F#3 | A3 . A#3 C#4 | E4 . D4 C#4 | B3 . A#3 G3",
    "A3",
  ),
  N(
    1,
    0.1,
    "F#2 F#2 F#3 F#2 | F#2 F#2 F#3 F#2 | E2 E2 E3 E2 | E2 E2 E3 E2 | F#2 F#2 F#3 F#2 | F#2 F#2 F#3 F#2 | G2 G2 G3 G2 | E2 E2 E3 E2",
    "A2",
  ),
  N(
    2,
    0.0,
    "A3 A3:0.5 A4:0.6 . | A3 . A4:0.6 A3 | A3 A3:0.5 A4:0.6 . | A3 . A4:0.6 A3 | A3 A3:0.5 A4:0.6 . | A3 . A4:0.6 A3 | A3 . A4:0.6 A3 | A4:0.6 A3 A4:0.7 A3",
    "A3",
  ),
];
const PAT_BOSS_B = [
  N(
    0,
    -0.1,
    "F#4 . E4 C#4 | D4 . C#4 B3 | A3 . B3 C#4 | D4 . C#4 . | B3 . C#4 D4 | E4 . D4 C#4 | A#3 . A3 G3 | F#3 . . .",
    "A3",
  ),
  N(
    1,
    0.1,
    "D2 D2 D3 D2 | C#2 C#2 C#3 C#2 | F#2 F#2 F#3 F#2 | E2 E2 E3 E2 | B1 B1 B2 B1 | C#2 C#2 C#3 C#2 | G2 G2 G3 G2 | F#2 F#2 C#2 .",
    "A2",
  ),
  N(
    2,
    0.0,
    "A3 A3 A4:0.6 . | A3 A3 A4:0.6 A3 | A3 A3 A4:0.6 . | A3 A3 A4:0.6 A3 | A3 A3 A4:0.6 . | A3 A3 A4:0.6 A3 | A3 . A4:0.7 A3 | A4:0.7 . A3 .",
    "A3",
  ),
];
const SONG_BOSS = [INST_BATTLE, [PAT_BOSS_A, PAT_BOSS_B], [0, 1], 152];

// ---------- Сборка и воспроизведение ----------
function buildSong(instruments, patterns, sequence, bpm = 125) {
  const sr = ZZFX.sampleRate;
  const stepSamples = ((60 / bpm) * sr) / 2;
  const left = [];
  const right = [];
  const noteCache = {};
  let offset = 0;

  for (const patIdx of sequence) {
    const pattern = patterns[patIdx];
    const steps = pattern[0].length - 2;
    const patLen = Math.round(steps * stepSamples);
    const need = offset + patLen + sr * 2;
    while (left.length < need) {
      left.push(0);
      right.push(0);
    }

    for (const ch of pattern) {
      const instIdx = ch[0];
      const pan = ch[1] || 0;
      for (let s = 0; s < steps; s++) {
        const note = ch[s + 2];
        if (!note) continue;
        const att = note % 1 || 1;
        const semi = Math.floor(note);
        const key = `${instIdx}_${semi}`;
        if (!noteCache[key]) {
          const p = [...instruments[instIdx]];
          p[1] = 0;
          p[2] = (p[2] ?? 220) * Math.pow(2, (semi - 12) / 12);
          noteCache[key] = ZZFX.buildSamples(...p);
        }
        const buf = noteCache[key];
        const start = offset + Math.round(s * stepSamples);
        const lg = (1 - Math.max(0, pan)) * att;
        const rg = (1 + Math.min(0, pan)) * att;
        for (let i = 0; i < buf.length && start + i < left.length; i++) {
          left[start + i] += buf[i] * lg;
          right[start + i] += buf[i] * rg;
        }
      }
    }
    offset += patLen;
  }
  return [
    new Float32Array(left.slice(0, offset)),
    new Float32Array(right.slice(0, offset)),
  ];
}

function playLoop([left, right], vol = 0.24, fadeInSec = 0.25) {
  const ac = ZZFX.audioContext;
  if (ac.state === "suspended") ac.resume();
  const buf = ac.createBuffer(2, left.length, ZZFX.sampleRate);
  buf.getChannelData(0).set(left);
  buf.getChannelData(1).set(right);
  const gain = ac.createGain();
  const now = ac.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(vol, now + fadeInSec);
  gain.connect(ac.destination);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(gain);
  src.start();
  return { src, gain };
}

const TRACKS = {
  explore: SONG_EXPLORE,
  explore2: SONG_EXPLORE_Z2,
  town: SONG_TOWN,
  combat: SONG_COMBAT,
  boss: SONG_BOSS,
};
const cache = {};
let activeEntry = null;
const fadingOut = new Set();
let currentTrack = null;
let started = false;

function fadeOutEntry(entry, fadeSec = 0) {
  if (!entry) return;
  if (fadeSec <= 0) {
    clearTimeout(entry.timer);
    try {
      entry.src.stop();
    } catch {
      /* ignore */
    }
    try {
      entry.gain.disconnect();
    } catch {
      /* ignore */
    }
    fadingOut.delete(entry);
    return;
  }
  const ac = ZZFX.audioContext;
  const now = ac.currentTime;
  try {
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
    entry.gain.gain.linearRampToValueAtTime(0, now + fadeSec);
  } catch {
    /* ignore */
  }
  fadingOut.add(entry);
  entry.timer = setTimeout(() => fadeOutEntry(entry, 0), fadeSec * 1000 + 90);
}

export const music = {
  muted: false,
  play(trackName) {
    if (!started || this.muted || !TRACKS[trackName]) return;
    try {
      if (ZZFX.audioContext.state === "suspended") ZZFX.audioContext.resume();
    } catch {
      /* ignore */
    }
    if (trackName === currentTrack && activeEntry) return;

    const isBattle = trackName === "combat" || trackName === "boss";
    const wasBattle = currentTrack === "combat" || currentTrack === "boss";
    const fadeSec = !currentTrack ? 0.25 : isBattle || wasBattle ? 0.35 : 1.4;

    if (activeEntry) {
      fadeOutEntry(activeEntry, fadeSec);
      activeEntry = null;
    }
    currentTrack = trackName;
    try {
      if (!cache[trackName]) cache[trackName] = buildSong(...TRACKS[trackName]);
      activeEntry = playLoop(cache[trackName], 0.24, fadeSec);
    } catch {
      currentTrack = null;
      activeEntry = null;
    }
  },
  stop() {
    if (activeEntry) {
      fadeOutEntry(activeEntry, 0);
      activeEntry = null;
    }
    for (const entry of [...fadingOut]) fadeOutEntry(entry, 0);
    currentTrack = null;
  },
  toggle() {
    this.muted = !this.muted;
    if (this.muted) this.stop();
    return !this.muted;
  },
  unlock(getTrack) {
    if (started) return;
    const boot = () => {
      window.removeEventListener("pointerdown", boot);
      window.removeEventListener("keydown", boot);
      started = true;
      this.play(getTrack());
    };
    window.addEventListener("pointerdown", boot, { once: true });
    window.addEventListener("keydown", boot, { once: true });
  },
};
