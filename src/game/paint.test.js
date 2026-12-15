import { describe, it, expect } from "vitest";
import { newGame, setAnswer, toggleCandidate, hasCandidate } from "./game.js";
import { createHistory, commit, undo } from "./history.js";
import {
  breakPath,
  createStroke,
  paintCell,
  strokeMarks,
  strokeResult,
  strokeAnnouncement,
} from "./paint.js";

/** @param {import("./game.js").NotesMode} [notesMode] */
const blank = (notesMode = "manual") => newGame("0".repeat(81), { notesMode });

describe.each(/** @type {import("./game.js").NotesMode[]} */ (["manual", "auto"]))(
  "%s paint",
  (mode) => {
    it("chooses a brush from the first empty cell and never reverses on revisits", () => {
      const before = blank(mode);
      const s = createStroke(before, 5);
      paintCell(s, 0);
      expect(s.brush).toBe(mode === "auto" ? "remove" : "add");
      const changed = s.state;
      paintCell(s, 0);
      expect(s.state).toBe(changed);
      paintCell(s, 1);
      expect(hasCandidate(s.state, 0, 5)).toBe(mode !== "auto");
      expect(hasCandidate(s.state, 1, 5)).toBe(mode !== "auto");
      expect(strokeMarks(s)[mode === "auto" ? "rem" : "add"]).toEqual(new Set([0, 1]));
    });

    it("sets mixed cells to the brush state and tints no-ops without marking them", () => {
      let before = blank(mode);
      before = toggleCandidate(before, 0, 5).state;
      const s = createStroke(before, 5);
      paintCell(s, 0);
      paintCell(s, 1);
      expect(hasCandidate(s.state, 0, 5)).toBe(mode === "auto");
      expect(hasCandidate(s.state, 1, 5)).toBe(mode === "auto");
      expect(strokeMarks(s).tint).toEqual(new Set([0, 1]));
      expect([...strokeMarks(s).add, ...strokeMarks(s).rem]).toEqual([0]);
    });

    it("skips givens and answers before choosing the brush", () => {
      let before = newGame("5" + "0".repeat(80), { notesMode: mode });
      before = setAnswer(before, 1, 3).state;
      const s = createStroke(before, 2);
      paintCell(s, 0);
      paintCell(s, 1);
      expect(s.brush).toBeNull();
      expect(strokeResult(s)).toBe(before);
      expect(strokeAnnouncement(s)).toBe("");
      paintCell(s, 2);
      expect(s.touched).toEqual(new Set([2]));
      expect(s.state.givens).toBe(before.givens);
      expect(s.state.answers).toBe(before.answers);
    });

    it("starts adding at the first legal cell after blocked cells", () => {
      let before = newGame("5" + "0".repeat(79) + "5", { notesMode: mode });
      if (mode === "auto") {
        for (const i of [40, 41]) before = toggleCandidate(before, i, 5).state;
      }
      const s = createStroke(before, 5);
      for (const i of [1, 79, 1]) paintCell(s, i);
      expect(s.brush).toBeNull();
      expect(s.blockers).toEqual([0]);
      for (const i of [40, 41]) paintCell(s, i);
      expect(s.brush).toBe("add");
      expect(s.blockers).toEqual([0]); // Later refusals keep the first feedback.
      expect(s.refused).toEqual(new Set([1, 79]));
      expect(s.touched).toEqual(new Set([40, 41]));
      for (const i of [40, 41]) expect(hasCandidate(s.state, i, 5)).toBe(true);
      expect(strokeAnnouncement(s)).toBe("Added 5 to 2 cells; 2 cells refused");
    });

    it("starts removing when the first legal cell after a refusal has the candidate", () => {
      let before = newGame("5" + "0".repeat(80), { notesMode: mode });
      if (mode === "manual") {
        for (const i of [40, 41]) before = toggleCandidate(before, i, 5).state;
      }
      const s = createStroke(before, 5);
      for (const i of [1, 40, 41, 42, 40]) paintCell(s, i);
      expect(s.brush).toBe("remove");
      expect(s.refused).toEqual(new Set([1]));
      for (const i of [40, 41, 42]) expect(hasCandidate(s.state, i, 5)).toBe(false);
      expect(strokeMarks(s).rem).toEqual(new Set(mode === "auto" ? [40, 41, 42] : [40, 41]));
    });

    it("keeps an illegal tap unchanged with refusal feedback and no history", () => {
      const before = newGame("5" + "0".repeat(80), { notesMode: mode });
      const s = createStroke(before, 5);
      paintCell(s, 1);
      expect(s.brush).toBeNull();
      expect(s.blockers).toEqual([0]);
      expect(s.refused).toEqual(new Set([1]));
      expect(s.touched.size).toBe(0);
      expect(strokeResult(s)).toBe(before);
      expect(strokeAnnouncement(s)).toBe("");
      const h = createHistory(before);
      expect(commit(h, strokeResult(s))).toBe(h);
    });

    it("refuses later illegal adds without tinting or marking them", () => {
      let before = newGame("5" + "0".repeat(80), { notesMode: mode });
      if (mode === "auto") before = toggleCandidate(before, 40, 5).state;
      const s = createStroke(before, 5);
      paintCell(s, 40);
      paintCell(s, 1);
      expect(s.brush).toBe("add");
      expect(s.refused).toEqual(new Set([1]));
      expect(s.touched).toEqual(new Set([40]));
      expect(strokeAnnouncement(s)).toBe("Added 5 to 1 cell; 1 cell refused");
    });

    it("commits one history entry and undo restores the entire stroke", () => {
      const before = blank(mode);
      const s = createStroke(before, 5);
      [0, 1, 2].forEach((i) => paintCell(s, i));
      const h = commit(createHistory(before), strokeResult(s));
      expect(h.past).toEqual([before]);
      expect(undo(h).present).toBe(before);
      expect(strokeAnnouncement(s)).toBe(
        mode === "auto" ? "Removed 5 from 3 cells" : "Added 5 to 3 cells"
      );
      // Discard uses the unmodified baseline; draft changes never mutate it.
      expect(s.before).toBe(before);
      expect(hasCandidate(before, 0, 5)).toBe(mode === "auto");
    });
  }
);

it("computes net marks against the baseline and returns it by identity for a net no-op", () => {
  const before = blank();
  const s = createStroke(before, 5);
  paintCell(s, 0);
  s.state = toggleCandidate(s.state, 0, 5).state;
  expect(strokeMarks(s).add.size).toBe(0);
  expect(strokeMarks(s).rem.size).toBe(0);
  expect(strokeAnnouncement(s)).toBe("");
  expect(strokeResult(s)).toBe(before);
  const h = createHistory(before);
  expect(commit(h, strokeResult(s))).toBe(h);
});

it("announces singular removal and plural refusals", () => {
  const s = createStroke(blank("auto"), 5);
  paintCell(s, 0);
  expect(strokeAnnouncement(s)).toBe("Removed 5 from 1 cell");
  s.refused = new Set([1, 2]);
  expect(strokeAnnouncement(s)).toBe("Removed 5 from 1 cell; 2 cells refused");
});

describe.each(/** @type {import("./game.js").NotesMode[]} */ (["manual", "auto"]))(
  "%s retracing a drag",
  (mode) => {
    const notes = (
      /** @type {ReturnType<typeof createStroke>} */ s,
      /** @type {number[]} */ cells
    ) => cells.map((i) => hasCandidate(s.state, i, 5));

    it("undoes cells left behind when the finger goes back along the same path, and redoes them going forward", () => {
      const before = blank(mode);
      const on = mode === "auto";
      const s = createStroke(before, 5);
      [0, 1, 2, 3].forEach((i) => paintCell(s, i));
      expect(notes(s, [0, 1, 2, 3])).toEqual([!on, !on, !on, !on]);
      paintCell(s, 2);
      expect(notes(s, [0, 1, 2, 3])).toEqual([!on, !on, !on, on]);
      paintCell(s, 1);
      expect(notes(s, [0, 1, 2, 3])).toEqual([!on, !on, on, on]);
      expect(strokeMarks(s).tint).toEqual(new Set([0, 1]));
      paintCell(s, 2);
      expect(notes(s, [0, 1, 2, 3])).toEqual([!on, !on, !on, on]);
      paintCell(s, 1);
      paintCell(s, 0);
      expect(notes(s, [0, 1, 2, 3])).toEqual([!on, on, on, on]);
      expect(strokeAnnouncement(s)).toBe(
        mode === "auto" ? "Removed 5 from 1 cell" : "Added 5 to 1 cell"
      );
    });

    it("restores cells a remove drag slides back out of", () => {
      let before = blank(mode);
      for (const i of [0, 1, 2]) before = toggleCandidate(before, i, 5).state;
      const had = hasCandidate(before, 0, 5);
      const s = createStroke(before, 5);
      [0, 1, 2].forEach((i) => paintCell(s, i));
      expect(s.brush).toBe(had ? "remove" : "add");
      paintCell(s, 1);
      paintCell(s, 0);
      // The first cell of the drag stays changed; only cells slid back out of are undone.
      expect(notes(s, [0, 1, 2])).toEqual([!had, had, had]);
      expect(strokeResult(s)).not.toBe(before);
    });

    it("does not undo a cell reached again by a different route", () => {
      // 0 1 2
      // 9 10 11: loop 0-1-2-11-10-9-0 returns to 0 off the path.
      const before = blank(mode);
      const on = mode === "auto";
      const s = createStroke(before, 5);
      [0, 1, 2, 11, 10, 9, 0].forEach((i) => paintCell(s, i));
      expect(notes(s, [0, 1, 2, 9, 10, 11])).toEqual(Array(6).fill(!on));
      // Back to 9, the cell before 0 on this loop, retraces and undoes 0...
      // which was already painted by the first visit, so it keeps that mark.
      paintCell(s, 9);
      expect(notes(s, [0, 9])).toEqual([!on, !on]);
      paintCell(s, 10);
      expect(notes(s, [9, 10])).toEqual([on, !on]);
    });

    it("never retraces across a lift between contacts of one stroke", () => {
      const before = blank(mode);
      const on = mode === "auto";
      const s = createStroke(before, 5);
      [0, 1, 2].forEach((i) => paintCell(s, i));
      breakPath(s);
      paintCell(s, 1);
      expect(notes(s, [0, 1, 2])).toEqual([!on, !on, !on]);
      paintCell(s, 2);
      expect(notes(s, [0, 1, 2])).toEqual([!on, !on, !on]);
    });

    it("keeps a single tap a plain toggle", () => {
      const before = blank(mode);
      const t = createStroke(before, 5);
      paintCell(t, 10);
      paintCell(t, 10);
      expect(hasCandidate(t.state, 10, 5)).toBe(mode !== "auto");
    });
  }
);
