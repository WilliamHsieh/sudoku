// A stroke owns an immutable baseline and a draft. History sees only the result.
import { hasCandidate, isEditable, valueAt, toggleCandidate } from "./game.js";
import { changedCells } from "./history.js";

/**
 * @typedef {{ i: number, before: number[] }} PathEntry
 */

/** @param {import('./game.js').GameState} before @param {number} d */
export function createStroke(before, d) {
  return {
    before,
    state: before,
    d,
    brush: /** @type {'add' | 'remove' | null} */ (null),
    touched: new Set(),
    refused: new Set(),
    visited: new Set(),
    blockers: /** @type {number[]} */ ([]),
    // Continuous finger paths, one per board contact; retracing pops the last entry.
    paths: /** @type {PathEntry[][]} */ ([]),
  };
}

const NOTE_FIELDS = /** @type {const} */ (["manualNotes", "autoAdded", "autoRemoved"]);

/** Start a new continuous contact; lifts between contacts never count as retracing. */
/** @param {ReturnType<typeof createStroke>} s */
export function breakPath(s) {
  if (s.paths.at(-1)?.length) s.paths.push([]);
}

/** Copy a cell's note fields back. @param {import('./game.js').GameState} state @param {number} i @param {number[]} saved */
function restoreNotes(state, i, saved) {
  const next = /** @type {any} */ ({ ...state });
  NOTE_FIELDS.forEach((key, k) => {
    const arr = state[key].slice();
    arr[i] = saved[k];
    next[key] = arr;
  });
  return next;
}

/**
 * Enter a crossed cell. Moving back onto the cell just before the current one on
 * the same continuous path retraces: the current cell returns to how it was before
 * this stroke touched it. Any other entry paints with the fixed brush.
 * @param {ReturnType<typeof createStroke>} s @param {number} i
 */
export function paintCell(s, i) {
  const path = s.paths.at(-1);
  if (path?.length) {
    if (path.at(-1)?.i === i) return;
    if (path.length >= 2 && path[path.length - 2].i === i) {
      const left = /** @type {PathEntry} */ (path.pop());
      s.state = restoreNotes(s.state, left.i, left.before);
      const onPath = s.paths.some((p) => p.some((e) => e.i === left.i));
      if (!onPath) {
        s.visited.delete(left.i);
        s.touched.delete(left.i);
      }
      return;
    }
  }
  const saved = NOTE_FIELDS.map((key) => s.state[key][i]);
  if (!s.paths.length) s.paths.push([]);
  /** @type {PathEntry[]} */ (s.paths.at(-1)).push({ i, before: saved });
  if (s.visited.has(i)) return;
  s.visited.add(i);
  if (!isEditable(s.state, i) || valueAt(s.state, i)) return;
  const present = hasCandidate(s.state, i, s.d);
  const brush = s.brush ?? (present ? "remove" : "add");
  if (present !== (brush === "add")) {
    const result = toggleCandidate(s.state, i, s.d);
    if (result.blockers.length) {
      s.refused.add(i);
      // Remember initial refusal feedback once, without fixing the brush.
      if (s.brush === null && !s.blockers.length) s.blockers = result.blockers;
      return;
    }
    s.state = result.state;
  }
  s.brush = brush;
  s.touched.add(i);
}

/** Net marks always compare with the stroke baseline. @param {ReturnType<typeof createStroke>} s */
export function strokeMarks(s) {
  const add = new Set();
  const rem = new Set();
  for (const i of s.touched) {
    const before = hasCandidate(s.before, i, s.d);
    const after = hasCandidate(s.state, i, s.d);
    if (before !== after) (after ? add : rem).add(i);
  }
  return {
    d: s.d,
    add,
    rem,
    tint: new Set(s.touched),
    brush: s.brush,
    phase: /** @type {'live' | 'hold' | 'fade'} */ ("live"),
  };
}

/** Return the baseline by identity for a net no-op. @param {ReturnType<typeof createStroke>} s */
export function strokeResult(s) {
  return changedCells(s.before, s.state).length ? s.state : s.before;
}

/** @param {ReturnType<typeof createStroke>} s */
export function strokeAnnouncement(s) {
  const { add, rem } = strokeMarks(s);
  const n = add.size + rem.size;
  if (!n) return "";
  return (
    `${add.size ? "Added" : "Removed"} ${s.d} ${add.size ? "to" : "from"} ${n} ${n === 1 ? "cell" : "cells"}` +
    (s.refused.size ? `; ${s.refused.size} ${s.refused.size === 1 ? "cell" : "cells"} refused` : "")
  );
}
