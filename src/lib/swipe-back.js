/** @param {number} x @param {number} width */
export function atEdge(x, width) {
  return width < 600 && x >= 0 && x <= 20;
}

/** Lock direction after the tap tolerance. Don't reclaim scrolling or deletion.
 * @param {number} dx @param {number} dy */
export function direction(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8) return "pending";
  return dx >= 1.5 * Math.abs(dy) ? "back" : "reject";
}

/** @param {number} dx @param {number} width */
export function completesBack(dx, width) {
  return dx >= width / 2;
}

// The confirmation follows the parked Options dialog in document order.
function topLayer() {
  return (
    [...document.querySelectorAll("dialog[open]")].at(-1) ??
    document.querySelector('.notes-mode[aria-expanded="true"]')
  );
}

/**
 * Use touch events so a horizontal drag can claim the first move over a
 * native scroller without changing touch-action for taps or vertical scroll.
 * @param {HTMLElement} main
 * @param {{destination: () => string | null, reveal: (active:boolean) => void, back: () => Promise<void>}} actions
 */
export function swipeBack(main, actions) {
  /** @type {{start:Touch, layer:Element|null, destination:string|null, dragging:boolean} | null} */
  let gesture = null;
  const surface = main.parentElement ?? main;
  let settling = false;

  /** @param {TouchEvent} event */
  function start(event) {
    if (gesture) return cancel();
    if (settling || event.touches.length !== 1) return;
    const start = event.touches[0];
    if (!atEdge(start.clientX, innerWidth)) return;
    // Chrome expands small touch targets into the adjacent margin. Check
    // the physical contact, so the strip beside the board still works.
    const hit = document.elementFromPoint(start.clientX, start.clientY);
    if (hit?.closest(".board, #keypad")) return;
    const layer = topLayer();
    const destination = actions.destination();
    if (layer || destination) gesture = { start, layer, destination, dragging: false };
  }

  /** @param {TouchEvent} event */
  function move(event) {
    if (!gesture) return;
    const point = event.touches[0];
    if (!event.cancelable || point.identifier !== gesture.start.identifier) return cancel();
    const dx = point.clientX - gesture.start.clientX;
    if (!gesture.dragging) {
      const intent = direction(dx, point.clientY - gesture.start.clientY);
      if (intent === "pending") return;
      if (intent === "reject") return cancel();
      gesture.dragging = true;
      if (!gesture.layer) actions.reveal(true);
    }
    event.preventDefault();
    if (!gesture.layer) surface.style.setProperty("--swipe-x", Math.max(0, dx) + "px");
  }

  /** @param {TouchEvent} [event] */
  async function finish(event) {
    const current = gesture;
    gesture = null;
    if (!current?.dragging) return;
    if (event?.cancelable) event.preventDefault();
    const point = event?.changedTouches[0];
    const commit =
      point?.identifier === current.start.identifier &&
      completesBack(point.clientX - current.start.clientX, innerWidth);
    if (current.layer) {
      if (commit && current.layer === topLayer()) {
        if (current.layer instanceof HTMLDialogElement)
          current.layer.dispatchEvent(new Event("cancel", { cancelable: true }));
        else if (current.layer instanceof HTMLElement) current.layer.click();
      }
      return;
    }
    settling = true;
    try {
      main.classList.add("settling");
      surface.style.setProperty("--swipe-x", commit ? "100vw" : "0px");
      await Promise.allSettled(main.getAnimations().map((a) => a.finished));
      if (commit && !topLayer() && current.destination === actions.destination())
        await actions.back();
    } finally {
      main.classList.remove("settling");
      surface.style.removeProperty("--swipe-x");
      actions.reveal(false);
      settling = false;
    }
  }
  function cancel() {
    void finish();
  }

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  window.addEventListener("touchstart", start, { ...options, passive: true });
  window.addEventListener("touchmove", move, { ...options, passive: false });
  window.addEventListener("touchend", finish, { ...options, passive: false });
  window.addEventListener("touchcancel", cancel, options);
  window.addEventListener("resize", cancel, options);
  window.addEventListener("pagehide", cancel, options);
  return { destroy: () => controller.abort() };
}
