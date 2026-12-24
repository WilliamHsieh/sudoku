import { isVerifiedHint } from "./certificates.js";
import { bit } from "../game/board.js";
import { isCell, isDigit } from "../game/board.js";
import { hasCandidate, isLegal, setAnswer, toggleCandidate, valueAt } from "../game/game.js";

/** @typedef {{cell: number, digit: number}} Candidate */
/** @typedef {{title: string, description: string[], coordinates: number[]}} HintStage */
/**
 * UI data, independent of an engine's HTML, rating or search order.
 * Candidate masks come from the proof model. Auto uses player candidates; Tidy
 * uses board constraints and certified eliminations, never incomplete notes.
 * @typedef {Object} Hint
 * @property {string} techniqueId
 * @property {string} name
 * @property {import("./references.js").TECHNIQUE_REFERENCES[string]} [reference]
 * @property {[HintStage, HintStage, HintStage]} stages
 * @property {number[]} observeCells
 * @property {number[]} premiseCells
 * @property {Candidate[]} premiseCandidates
 * @property {Candidate[]} excludedCandidates
 * @property {Candidate[]} placements
 * @property {Candidate[]} eliminations
 * @property {number[]} candidateMasks
 * @property {{version:1,source?:"player"|"board",valuesKey:string,removed:number[],step:import("./proof-verifier.js").Step}} [proof]
 * @property {string} effect
 */
/** @typedef {(state: import('../game/game.js').GameState, options: {signal: AbortSignal}) => Promise<Hint | null>} HintProvider */

/** Includes notes/mode to reject stale UI actions; selection/time do not invalidate a proof.
 * @param {import('../game/game.js').GameState} state
 */
export function hintStateKey(state) {
  return JSON.stringify([
    state.givens,
    state.answers,
    state.notesMode,
    state.manualNotes,
    state.autoAdded,
    state.autoRemoved,
    state.trustedEliminations,
  ]);
}

/** Immutable payload for a future Worker/service adapter. Auto notes are logical premises; Tidy notes select visible effects only.
 * @param {import('../game/game.js').GameState} state
 * @returns {import('../game/game.js').GameState}
 */
export function hintSnapshot(state) {
  return {
    givens: [...state.givens],
    answers: [...state.answers],
    notesMode: state.notesMode,
    manualNotes: [...state.manualNotes],
    autoAdded: [...state.autoAdded],
    autoRemoved: [...state.autoRemoved],
    ...(state.trustedEliminations
      ? {
          trustedEliminations: {
            ...state.trustedEliminations,
            removed: [...state.trustedEliminations.removed],
          },
        }
      : {}),
  };
}

/** Apply one displayed step as a single immutable history entry. Engine receipts
 * additionally update the independent ledger after a visible board change.
 * @param {import('../game/game.js').GameState} state
 * @param {Hint} hint
 */
export function applyHint(state, hint) {
  if (hint.proof && !isVerifiedHint(hint, hintStateKey(state)))
    throw new Error("Hint proof has no verified receipt");
  let next = state;
  const placementCells = new Set();
  for (const { cell, digit } of hint.placements) {
    if (
      placementCells.has(cell) ||
      hint.eliminations.some((p) => p.cell === cell && p.digit === digit)
    )
      throw new Error("Conflicting hint effects");
    placementCells.add(cell);
  }
  for (const { cell, digit } of [...hint.placements, ...hint.eliminations]) {
    if (!isCell(cell) || !isDigit(digit) || valueAt(state, cell))
      throw new Error("Invalid hint target");
  }
  for (const { cell, digit } of hint.placements) {
    if (!isLegal(next, cell, digit)) throw new Error("Invalid hint placement");
    next = setAnswer(next, cell, digit).state;
  }
  for (const { cell, digit } of hint.eliminations)
    if (hasCandidate(next, cell, digit)) next = toggleCandidate(next, cell, digit).state;
  // A proof receipt alone is not a player-visible move or an undo entry.
  if (next === state) return state;
  // Auto effects are proved relative to player-controlled omissions. Its
  // autoRemoved notes carry progress; they must not become board-certified
  // exclusions after a switch to Tidy.
  if (hint.proof && state.notesMode !== "auto" && hint.proof.source !== "player") {
    const removed = hint.proof.removed.slice();
    for (const { cell, digit } of hint.eliminations) removed[cell] |= bit(digit);
    for (const { cell } of hint.placements) removed[cell] = 0;
    next = {
      ...next,
      trustedEliminations: {
        version: 1,
        valuesKey: next.givens.map((v, i) => v || next.answers[i]).join(""),
        removed,
      },
    };
  }
  return next;
}
