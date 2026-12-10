import { PRACTICE_HINTS } from "./grade.js";
import { formatDay } from "../game/daily.js";
export const LEVELS = /** @type {import('./types.js').Level[]} */ ([1, 2, 3, 4, 5, 6, 7, 8]);
export const levelName = (level) => PRACTICE_HINTS[level - 1];
export const modeName = (mode, level) =>
  mode === "custom"
    ? "Custom puzzle"
    : ["manual", "sequential"].includes(mode)
      ? `L${level}`
      : mode[0].toUpperCase() + mode.slice(1);
export function lockedMessage(level, highest, count) {
  if (level === highest + 1) return `再解 ${10 - count} 題 L${highest}，解鎖 L${level}`;
  const before = Array.from({ length: level - highest - 1 }, (_, i) => `L${highest + i + 1}`);
  return `先解鎖 ${before.join(" 和 ")}，才能玩 L${level}`;
}

const HOME_MODES = ["easy", "medium", "hard"];
const LEVEL_MODES = ["manual", "sequential"];
/** Unfinished row text after "Resume ". A Home Easy/Medium/Hard game is that day's Daily and
 * keeps the local day it was started on. A level picked from Choose L1–L8 is just its level.
 * Saved Daily/NYT labels and custom boards keep their label. Any other mode (a save this
 * version cannot classify) falls back to the start date and name.
 * @param {{mode: string, level?: number, label?: string, puzzleDate?: string | null, startedAt: number}} slot
 * @param {(at: number) => string} shortDate */
export function unfinishedTitle(slot, shortDate) {
  const { mode, startedAt } = slot;
  if (HOME_MODES.includes(mode) && Number.isFinite(startedAt))
    return `Daily ${formatDay(new Date(startedAt))} · ${modeName(mode, slot.level)}`;
  if (LEVEL_MODES.includes(mode)) return modeName(mode, slot.level);
  const name = (mode === "custom" && slot.label) || modeName(mode, slot.level);
  return slot.puzzleDate ? name : `${shortDate(startedAt)} · ${name}`;
}
