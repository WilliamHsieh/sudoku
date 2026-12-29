// Shared stroke lifecycle for board pointers, held keys and keyboard taps.
import { game } from "./game/game.svelte.js";
import { padUi } from "./pad-ui.svelte.js";
import {
  createStroke,
  paintCell,
  strokeMarks,
  strokeResult,
  strokeAnnouncement,
  breakPath,
} from "./game/paint.js";
import {
  flashBlocked,
  showToast,
  clearToast,
  clearHideTimer,
  clearKeypadSelection,
  focusedDigit,
  lockTap,
  touchCell,
} from "./keypad-actions.js";
import { toastBlocked, toastLockedCell } from "./keypad-copy.js";
import { HOLD_MS, SPACE_HOLD_MS, LOCK_TICK_MS } from "./game/key-gesture.js";
import { TAP_MAX_TRAVEL } from "./game/pad.js";
import { atEdge } from "./lib/swipe-back.js";

/** @type {ReturnType<typeof createStroke> | null} */
let stroke = null;
/** @type {'lock' | 'hold'} */
let mode = "lock";
/** @type {ReturnType<typeof setTimeout>[]} */
let timers = [];
/** @type {(() => void) | null} */
let releaseContact = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let spaceTimer;
/** @type {{ pid: number, d: number, armed: boolean } | null} */
let anchor = null;
/** @type {(() => void) | null} */
let cancelAnchor = null;
let startingAnchorPaint = false;

export function engageSpaceHold() {
  if (!padUi.spaceHold) return;
  padUi.spaceHold.engaged = true;
  clearKeypadSelection();
}

/** Space temporarily holds the highlighted digit; a quick locked tap still edits selection. */
export function beginSpaceHold() {
  if (padUi.spaceHold) return true;
  const d = focusedDigit();
  if (!d || padUi.hold || game.solved) return false;
  clearHideTimer();
  padUi.spaceHold = {
    d,
    cell: game.selected,
    locked: !!padUi.locked,
    engaged: false,
    painting: false,
  };
  spaceTimer = setTimeout(engageSpaceHold, SPACE_HOLD_MS);
  return true;
}

/** @param {boolean} [cancelled] */
export function endSpaceHold(cancelled = false) {
  const hold = padUi.spaceHold;
  clearTimeout(spaceTimer);
  padUi.spaceHold = null;
  if (!hold) return;
  if (cancelled) discardPaint();
  else if (hold.painting) finishPaint();
  else if (!hold.engaged && hold.locked && padUi.locked === hold.d && hold.cell >= 0)
    lockTap(hold.cell);
}

export function clearPaintMarks() {
  timers.forEach(clearTimeout);
  timers = [];
  padUi.marks = null;
}

/** @param {number} d @param {'lock' | 'hold'} kind */
export function beginPaint(d, kind) {
  if (game.solved) return;
  discardPaint();
  clearPaintMarks();
  clearToast();
  padUi.announcement = "";
  padUi.lastTap = { i: -1, t: -Infinity, hl: 0 };
  stroke = createStroke(game.beginStroke(), d);
  mode = kind;
}

/** @param {number} i */
export function enterPaint(i) {
  // Visited cells still reach the stroke so that retracing back onto them can undo.
  if (!stroke) return;
  const blocked = stroke.blockers.length > 0;
  paintCell(stroke, i);
  game.previewStroke(stroke.state);
  padUi.marks = strokeMarks(stroke);
  if (!blocked && stroke.blockers.length) {
    flashBlocked(stroke.blockers);
    if (mode === "lock") showToast(toastBlocked(stroke.d));
  }
}

export function finishPaint() {
  const s = stroke;
  if (!s) return;
  stroke = null;
  releaseContact?.();
  padUi.finger = -1;
  game.commitStroke(strokeResult(s));
  if (mode === "lock" && !s.blockers.length && !s.brush && s.visited.size === 1)
    showToast(toastLockedCell(s.d));
  padUi.announcement = strokeAnnouncement(s);
  // Replace the live region's message child even when Svelte batches an
  // identical keyboard announcement with beginPaint's clear.
  padUi.commitId += 1;
  padUi.marks = { ...strokeMarks(s), phase: "hold" };
  timers.push(
    setTimeout(() => {
      if (padUi.marks) padUi.marks = { ...padUi.marks, phase: "fade" };
    }, LOCK_TICK_MS * 0.55)
  );
  timers.push(setTimeout(clearPaintMarks, LOCK_TICK_MS));
}

/** Returns true when Escape consumed a pending hold or draft. */
export function discardPaint() {
  const hadAnchor = !!anchor;
  if (!startingAnchorPaint) cancelAnchor?.();
  if (!stroke) return hadAnchor;
  stroke = null;
  releaseContact?.();
  game.previewStroke(null);
  padUi.finger = -1;
  clearPaintMarks();
  return true;
}

/** A board-level Svelte action: capture pointers, hit-test whole cells. @param {HTMLElement} board */
export function paintBoard(board) {
  /** @type {number | null} */
  let pid = null;
  /** @type {{ x: number, y: number } | null} */
  let last = null;
  let clickUntil = -Infinity;
  const ignored = new Set();
  const consumed = new Set();
  const release = () => {
    const id = pid;
    pid = null;
    last = null;
    if (id !== null && board.hasPointerCapture(id)) board.releasePointerCapture(id);
  };
  releaseContact = release;
  /** @param {number} x @param {number} y */
  function hit(x, y) {
    const cell = document.elementFromPoint(x, y)?.closest(".cell");
    return cell?.parentElement === board ? Number(cell.getAttribute("data-i")) : -1;
  }
  /** @param {number} x @param {number} y */
  function track(x, y) {
    const current = hit(x, y);
    if (last) {
      const n = Math.ceil(Math.hypot(x - last.x, y - last.y) / 8);
      const from = last;
      for (let k = 1; k <= n; k++) {
        const i = hit(from.x + ((x - from.x) * k) / n, from.y + ((y - from.y) * k) / n);
        if (i < 0) break;
        enterPaint(i);
      }
    }
    if (current < 0) {
      last = null;
      padUi.finger = -1;
      return;
    }
    enterPaint(current);
    padUi.finger = current;
    last = { x, y };
  }
  /** @param {PointerEvent} e */
  function down(e) {
    if (game.solved) return;
    if (e.button > 0) return;
    const hold = padUi.hold;
    const keyboardHold = padUi.spaceHold;
    const anchorHold =
      anchor?.armed && e.pointerType === "touch" && e.pointerId !== anchor.pid ? anchor : null;
    const holding = keyboardHold || anchorHold || (hold && e.pointerId !== hold.pid);
    if (!padUi.locked && !holding && !stroke) {
      clickUntil = -Infinity;
      return;
    }
    consumed.add(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
    clickUntil = performance.now() + 700;
    if (
      pid !== null ||
      (!keyboardHold &&
        !anchorHold &&
        holding &&
        !hold.painting &&
        (!padUi.gesture?.holding || hold.travel >= TAP_MAX_TRAVEL))
    ) {
      ignored.add(e.pointerId);
      return;
    }
    const i = hit(e.clientX, e.clientY);
    if (i < 0) return;
    if (keyboardHold) engageSpaceHold();
    if (!stroke) {
      startingAnchorPaint = !!anchorHold;
      try {
        beginPaint(
          keyboardHold?.d || anchorHold?.d || (holding ? hold.d : padUi.locked),
          holding ? "hold" : "lock"
        );
      } finally {
        startingAnchorPaint = false;
      }
    }
    if (keyboardHold) keyboardHold.painting = true;
    else if (holding && !anchorHold) hold.painting = true;
    pid = e.pointerId;
    board.setPointerCapture(pid);
    track(e.clientX, e.clientY);
  }
  /** @param {PointerEvent} e */
  function move(e) {
    if (e.pointerId === pid) track(e.clientX, e.clientY);
  }
  /** @param {PointerEvent} e */
  function up(e) {
    if (ignored.delete(e.pointerId)) return;
    if (e.pointerId !== pid) return;
    clickUntil = performance.now() + 700;
    if (mode === "hold") {
      if (stroke) breakPath(stroke);
      release();
      padUi.finger = -1;
    } else finishPaint();
  }
  /** @param {PointerEvent} e */
  function cancel(e) {
    if (e.type === "lostpointercapture" && e.target !== board) return;
    if (e.type === "pointercancel") consumed.delete(e.pointerId);
    if (e.pointerId === pid) {
      endSpaceHold(true);
      discardPaint();
    }
    ignored.delete(e.pointerId);
  }
  /** @param {MouseEvent} e */
  function click(e) {
    if (performance.now() < clickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  /** @param {PointerEvent} e */
  const endContact = (e) => {
    if (consumed.delete(e.pointerId)) clickUntil = performance.now() + 700;
  };
  const blur = () => {
    endSpaceHold(true);
    discardPaint();
  };
  const visibility = () => {
    if (document.hidden) blur();
  };
  board.addEventListener("pointerdown", down, true);
  board.addEventListener("pointermove", move);
  board.addEventListener("pointerup", up);
  board.addEventListener("pointercancel", cancel);
  board.addEventListener("lostpointercapture", cancel);
  board.addEventListener("click", click, true);
  window.addEventListener("pointerup", endContact);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", visibility);
  return {
    destroy() {
      endSpaceHold(true);
      discardPaint();
      releaseContact = null;
      board.removeEventListener("pointerdown", down, true);
      board.removeEventListener("pointermove", move);
      board.removeEventListener("pointerup", up);
      board.removeEventListener("pointercancel", cancel);
      board.removeEventListener("lostpointercapture", cancel);
      board.removeEventListener("click", click, true);
      window.removeEventListener("pointerup", endContact);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
    },
  };
}

/** Recognize an off-key touch hold without claiming native scrolling before the dwell.
 * @param {HTMLElement} surface
 * @param {() => boolean} enabled */
export function holdSurface(surface, enabled) {
  /** @type {{ pid: number, d: number, armed: boolean, x: number, y: number, i: number, time: number, timer: ReturnType<typeof setTimeout> } | null} */
  let current = null;
  let clickUntil = -Infinity;
  const blocked = new Set();
  function clear() {
    if (!current) return;
    clearTimeout(current.timer);
    current = null;
    anchor = null;
    padUi.anchorDigit = 0;
  }
  cancelAnchor = clear;
  /** @param {PointerEvent} e */
  function down(e) {
    if (e.pointerType !== "touch") return;
    if (current) {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (current.armed && target?.closest(".board > .cell")) return;
      if (target?.closest("button, a, input, select, textarea, dialog, [role=menu]")) {
        discardPaint();
        return;
      }
      blocked.add(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!enabled() || game.solved || padUi.locked || padUi.hold || padUi.spaceHold || stroke)
      return;
    const d = focusedDigit();
    if (!d) return;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const cell = target?.closest(".board > .cell");
    if (cell && !surface.contains(cell)) return;
    if (
      !cell &&
      (!target || !["play", "board-slot", "board-wrap"].some((c) => target.classList.contains(c)))
    )
      return;
    if (!cell && atEdge(e.clientX, innerWidth)) return;
    const time = performance.now();
    const i = cell ? Number(cell.getAttribute("data-i")) : -1;
    const next = {
      pid: e.pointerId,
      d,
      armed: false,
      x: e.clientX,
      y: e.clientY,
      i,
      time,
      timer: setTimeout(() => {
        if (current !== next) return;
        next.armed = true;
        padUi.anchorDigit = d;
        padUi.lastTap = { i: -1, t: -Infinity, hl: 0 };
        startingAnchorPaint = true;
        try {
          clearKeypadSelection();
        } finally {
          startingAnchorPaint = false;
        }
      }, HOLD_MS),
    };
    current = next;
    anchor = next;
    e.stopPropagation();
    if (cell) {
      e.preventDefault();
      clickUntil = performance.now() + 700;
    }
  }
  /** @param {PointerEvent} e */
  function move(e) {
    if (!current || e.pointerId !== current.pid || current.armed) return;
    if (Math.hypot(e.clientX - current.x, e.clientY - current.y) >= TAP_MAX_TRAVEL) {
      const { i, time, d } = current;
      clear();
      if (i >= 0) touchCell(i, time, d);
    }
  }
  /** @param {PointerEvent} e */
  function up(e) {
    if (blocked.delete(e.pointerId)) return;
    if (!current || current.pid !== e.pointerId) return;
    const { armed, i, time, d } = current;
    clear();
    if (armed) finishPaint();
    else if (i >= 0) touchCell(i, time, d);
    clickUntil = performance.now() + 700;
  }
  /** @param {PointerEvent} e */
  function cancel(e) {
    blocked.delete(e.pointerId);
    if (current?.pid === e.pointerId) discardPaint();
  }
  /** @param {TouchEvent} e */
  function touchMove(e) {
    if (current?.armed && e.cancelable) e.preventDefault();
  }
  /** @param {MouseEvent} e */
  function click(e) {
    if (
      performance.now() < clickUntil &&
      e.target instanceof Element &&
      e.target.closest(".board")
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function blur() {
    discardPaint();
  }
  function visibility() {
    if (document.hidden) blur();
  }
  surface.addEventListener("pointerdown", down, true);
  surface.addEventListener("touchmove", touchMove, { passive: false });
  surface.addEventListener("click", click, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("lostpointercapture", cancel, true);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", visibility);
  return {
    destroy() {
      discardPaint();
      cancelAnchor = null;
      surface.removeEventListener("pointerdown", down, true);
      surface.removeEventListener("touchmove", touchMove);
      surface.removeEventListener("click", click, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("lostpointercapture", cancel, true);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
    },
  };
}
