import { PRACTICE_HINTS } from "./grade.js";
import { MONTHS3 } from "../journal/format.js";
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
// Compare local calendar dates without daylight-saving offsets.
const midnight = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

function startDay(start, now) {
  const days = (midnight(now) - midnight(start)) / 86400000;
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  const year = start.getFullYear();
  const date = `${MONTHS3[start.getMonth()]} ${start.getDate()}`;
  return year === now.getFullYear() ? date : `${date}, ${year}`;
}

/** @param {{mode: string, level?: number, label?: string, puzzleDate?: string | null, startedAt: number, puzzleNumber?: number}} slot
 * @param {(at: number) => string} shortDate */
export function unfinishedTitleParts(slot, shortDate, now = new Date()) {
  const { mode, startedAt, puzzleNumber } = slot;
  const name = modeName(mode, slot.level);
  if (HOME_MODES.includes(mode) && Number.isFinite(startedAt))
    return { primary: name, secondary: startDay(new Date(startedAt), now) };
  if (LEVEL_MODES.includes(mode))
    return {
      primary: name,
      secondary: Number.isInteger(puzzleNumber) && puzzleNumber > 0 ? `#${puzzleNumber}` : null,
    };
  if (mode === "custom") {
    if (slot.puzzleDate) return { primary: slot.label || name, secondary: null };
    const label = slot.label?.trim();
    const numbered = /^Custom\s+#(\d+)$/.exec(label ?? "");
    if (numbered) return { primary: "Custom", secondary: `#${numbered[1]}` };
    return { primary: !label || label === "Custom puzzle" ? "Custom" : label, secondary: null };
  }
  return { primary: slot.puzzleDate ? name : `${shortDate(startedAt)} · ${name}`, secondary: null };
}

export function unfinishedTitle(slot, shortDate, now = new Date()) {
  const { primary, secondary } = unfinishedTitleParts(slot, shortDate, now);
  return secondary ? `${primary} · ${secondary}` : primary;
}
