import { describe, it, expect } from "vitest";
import { lockedMessage, unfinishedTitle } from "./ui-copy.js";

describe("lockedMessage", () => {
  it.each([
    [4, 9, "Solve 1 more L3 puzzle to unlock L4"],
    [4, 6, "Solve 4 more L3 puzzles to unlock L4"],
    [5, 0, "Unlock L4 first to play L5"],
    [6, 0, "Unlock L4 and L5 first to play L6"],
    [7, 0, "Unlock L4–L6 first to play L7"],
  ])("explains how to unlock L%i after %i solves", (level, count, message) => {
    expect(lockedMessage(level, 3, count)).toBe(message);
  });
});

const short = (at) => `short(${at})`;
// A local-time start, so the expected day does not depend on the machine's zone.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 30).getTime();

describe("unfinishedTitle", () => {
  it.each([
    ["easy", "Easy"],
    ["medium", "Medium"],
    ["hard", "Hard"],
  ])("labels a Home %s game with its start day and mode", (mode, name) => {
    const slot = { mode, level: 3, startedAt: at(2026, 11, 11), updatedAt: at(2026, 12, 2) };
    expect(unfinishedTitle(slot, short)).toBe(`2026-11-11 · ${name}`);
  });
  it("uses the local start day, not the save day or the UTC day", () => {
    const late = {
      mode: "medium",
      level: 3,
      startedAt: at(2026, 12, 9, 23),
      updatedAt: at(2026, 12, 10, 1),
    };
    expect(unfinishedTitle(late, short)).toBe("2026-12-09 · Medium");
    const early = {
      mode: "hard",
      level: 5,
      startedAt: at(2026, 1, 5, 0),
      updatedAt: at(2026, 1, 6, 0),
    };
    expect(unfinishedTitle(early, short)).toBe("2026-01-05 · Hard");
  });
  it.each(["manual", "sequential"])("shows only the level for a %s game", (mode) => {
    expect(unfinishedTitle({ mode, level: 4, startedAt: at(2026, 11, 11) }, short)).toBe("L4");
  });
  it("keeps saved Daily and NYT labels as they are, with no extra date", () => {
    for (const label of ["Daily 2026-11-02 · L3", "NYT 2026-11-02 · Hard"]) {
      const slot = {
        mode: "custom",
        level: 0,
        label,
        puzzleDate: "2026-11-02",
        startedAt: at(2026, 12, 2),
      };
      expect(unfinishedTitle(slot, short)).toBe(label);
    }
  });
  it("keeps the start date on other custom boards", () => {
    const slot = { mode: "custom", level: 0, label: "Custom #1", puzzleDate: null, startedAt: 5 };
    expect(unfinishedTitle(slot, short)).toBe("short(5) · Custom #1");
    expect(unfinishedTitle({ ...slot, label: undefined }, short)).toBe("short(5) · Custom puzzle");
  });
  it("falls back to the start date and name for a mode it cannot classify", () => {
    expect(unfinishedTitle({ mode: "mystery", level: 2, startedAt: 7 }, short)).toBe(
      "short(7) · Mystery"
    );
  });
});
