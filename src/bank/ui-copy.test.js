import { describe, it, expect } from "vitest";
import { lockedMessage, unfinishedTitle, unfinishedTitleParts } from "./ui-copy.js";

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
  const now = new Date(at(2026, 12, 19));
  function check(slot, primary, secondary, today = now) {
    expect(unfinishedTitleParts(slot, short, today)).toEqual({ primary, secondary });
    expect(unfinishedTitle(slot, short, today)).toBe(
      secondary ? `${primary} · ${secondary}` : primary
    );
  }

  it.each([
    ["easy", at(2026, 12, 19, 0), "Easy", "Today"],
    ["medium", at(2026, 12, 18, 0), "Medium", "Yesterday"],
    ["hard", at(2026, 12, 17, 23), "Hard", "Dec 17"],
    ["easy", at(2025, 12, 17), "Easy", "Dec 17, 2025"],
  ])("uses the local start day for %s at %i", (mode, startedAt, name, day) => {
    check({ mode, startedAt, updatedAt: now.getTime() }, name, day);
  });
  it.each([
    [at(2025, 12, 31), at(2026, 1, 1)],
    [at(2026, 2, 28), at(2026, 3, 1)],
    [at(2026, 11, 1, 0), at(2026, 11, 2, 23)],
  ])("recognizes yesterday across calendar boundaries from %i", (startedAt, today) => {
    check({ mode: "hard", startedAt }, "Hard", "Yesterday", new Date(today));
  });
  it("retains the fallback for non-finite start times", () => {
    check({ mode: "easy", startedAt: NaN }, "short(NaN) · Easy", null);
    check({ mode: "hard", startedAt: Infinity, puzzleDate: "2026-12-17" }, "Hard", null);
  });
  it.each(["manual", "sequential"])("shows only valid puzzle numbers for %s", (mode) => {
    const slot = { mode, level: 3, startedAt: 5 };
    check({ ...slot, puzzleNumber: 12 }, "L3", "#12");
    for (const puzzleNumber of [undefined, 0, -1, 1.5, NaN, Infinity, "12"])
      check({ ...slot, puzzleNumber }, "L3", null);
  });
  it.each([
    ["Custom #1", "Custom", "#1"],
    ["Custom   #12", "Custom", "#12"],
    [undefined, "Custom", null],
    ["", "Custom", null],
    ["  ", "Custom", null],
    ["Custom", "Custom", null],
    ["Custom puzzle", "Custom", null],
    ["  My board  ", "My board", null],
  ])("formats custom label %s", (label, primary, secondary) => {
    check({ mode: "custom", label, startedAt: 5 }, primary, secondary);
  });
  it.each(["Daily 2026-11-02 · L3", "NYT 2026-11-02 · Hard", undefined])(
    "preserves legacy label %s",
    (label) => {
      check(
        { mode: "custom", label, puzzleDate: "2026-11-02", startedAt: 5 },
        label || "Custom puzzle",
        null
      );
    }
  );
  it("keeps the old fallback for unknown modes", () => {
    check({ mode: "mystery", startedAt: 7 }, "short(7) · Mystery", null);
    check({ mode: "mystery", startedAt: 7, puzzleDate: "2026-11-02" }, "Mystery", null);
  });
});
