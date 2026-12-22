// ============================================================
// music/engine.js — 4-канальный чиптюн-движок поверх локального
// ZzFX: сборка песни в стереобуфер, зацикленное воспроизведение,
// LRU-кэш и фейды. Данные песен лежат в songs/, таблица — в
// tracks.js.
// ============================================================

import { ZZFX } from "../../vendor/zzfx.js";
import { TRACKS } from "./tracks.js";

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

const cache = new Map();
const MAX_CACHE = 2;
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

    const isBattle = !!TRACKS[trackName]?.combat;
    const wasBattle = !!TRACKS[currentTrack]?.combat;
    const fadeSec = !currentTrack ? 0.25 : isBattle || wasBattle ? 0.35 : 1.4;

    if (activeEntry) {
      fadeOutEntry(activeEntry, fadeSec);
      activeEntry = null;
    }
    currentTrack = trackName;
    try {
      let songData = cache.get(trackName);
      if (songData) {
        // Обновляем порядок использования (LRU)
        cache.delete(trackName);
      } else {
        songData = buildSong(...TRACKS[trackName].song);
      }
      cache.set(trackName, songData);
      while (cache.size > MAX_CACHE) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
      }
      activeEntry = playLoop(songData, 0.24, fadeSec);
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
    cache.clear();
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
