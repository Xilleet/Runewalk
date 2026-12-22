// ============================================================
// music/songs/battle.js — общий бой (2 части) и босс (2 части).
// ============================================================

import { N } from "../notes.js";
import { INST_BATTLE } from "./zone1.js";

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
export const SONG_COMBAT = [INST_BATTLE, [PAT_CMB_A, PAT_CMB_B], [0, 1], 138];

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
export const SONG_BOSS = [INST_BATTLE, [PAT_BOSS_A, PAT_BOSS_B], [0, 1], 152];
