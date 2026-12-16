// A save can finish on either side of pageshow. Keep the first departure
// through duplicate lifecycle events, and stop counting at the actual return.
export function createStartAbsence() {
  let leftAt = /** @type {number | null} */ (null);
  let awayMs = /** @type {number | null} */ (null);
  return {
    leave(now = Date.now()) {
      leftAt ??= now;
    },
    returnToPage(now = Date.now()) {
      if (leftAt === null) return;
      awayMs = now - leftAt;
      leftAt = null;
    },
    get leftAt() {
      return leftAt;
    },
    get awayMs() {
      return leftAt === null ? awayMs : null;
    },
  };
}
