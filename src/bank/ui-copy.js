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
export function unlockRequirement(highest, count) {
  return `L${highest} ${count === 9 ? "puzzle" : "puzzles"} to unlock L${highest + 1}`;
}
export function lockedMessage(level, highest, count) {
  if (level === highest + 1) return `Solve ${10 - count} more ${unlockRequirement(highest, count)}`;
  const before = Array.from({ length: level - highest - 1 }, (_, i) => `L${highest + i + 1}`);
  const required = before.length > 2 ? `${before[0]}–${before.at(-1)}` : before.join(" and ");
  return `Unlock ${required} first to play L${level}`;
}

const HOME_MODES = ["easy", "medium", "hard"];
const LEVEL_MODES = ["manual", "sequential"];
/** Unfinished row text. A Home Easy/Medium/Hard game shows the local day it was
 * started on and its mode. A level picked from Choose L1–L8 is just its level.
 * Saved Daily/NYT labels and custom boards keep their label. Any other mode (a save this
 * version cannot classify) falls back to the start date and name.
 * @param {{mode: string, level?: number, label?: string, puzzleDate?: string | null, startedAt: number}} slot
 * @param {(at: number) => string} shortDate */
export function unfinishedTitle(slot, shortDate) {
  const { mode, startedAt } = slot;
  if (HOME_MODES.includes(mode) && Number.isFinite(startedAt))
    return `${formatDay(new Date(startedAt))} · ${modeName(mode, slot.level)}`;
  if (LEVEL_MODES.includes(mode)) return modeName(mode, slot.level);
  const name = (mode === "custom" && slot.label) || modeName(mode, slot.level);
  return slot.puzzleDate ? name : `${shortDate(startedAt)} · ${name}`;
}
