/**
 * @param {Element | null | undefined} element
 * @param {FocusOptions} [options]
 */
export function moveFocus(element, options) {
  if (element instanceof HTMLElement) element.focus(options);
}

/**
 * Keep native modality and its fallback focus when no initial target is available.
 * @param {HTMLDialogElement | null | undefined} dialog
 * @param {{initial?: HTMLElement, preventScroll?: boolean}} [options]
 */
export function openDialog(dialog, { initial, preventScroll } = {}) {
  if (!dialog) return;
  if (!dialog.open) dialog.showModal();
  moveFocus(initial, { preventScroll });
}
