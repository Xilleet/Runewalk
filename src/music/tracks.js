// ============================================================
// music/tracks.js — таблица TRACKS: id трека → песня (+combat).
// Отдельный модуль, чтобы engine.js мог импортировать таблицу
// без цикла engine → index → engine (build.mjs циклы запрещает).
// Экспортируется для characterization-теста.
// ============================================================

import { SONG_EXPLORE } from "./songs/zone1.js";
import { SONG_EXPLORE_AUTUMN, SONG_COMBAT_AUTUMN } from "./songs/autumn.js";
import { SONG_EXPLORE_Z2 } from "./songs/zone3.js";
import { SONG_TOWN } from "./songs/town.js";
import { SONG_COMBAT, SONG_BOSS } from "./songs/battle.js";

export const TRACKS = {
  explore: { song: SONG_EXPLORE },
  explore_autumn: { song: SONG_EXPLORE_AUTUMN },
  explore2: { song: SONG_EXPLORE_Z2 },
  town: { song: SONG_TOWN },
  combat: { song: SONG_COMBAT, combat: true },
  combat_autumn: { song: SONG_COMBAT_AUTUMN, combat: true },
  boss: { song: SONG_BOSS, combat: true },
};
