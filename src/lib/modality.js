const MODIFIER_KEYS = new Set([
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Fn",
  "FnLock",
  "Meta",
  "NumLock",
  "ScrollLock",
  "Shift",
  "Super",
  "Symbol",
  "SymbolLock",
]);

export function installModality() {
  const root = document.documentElement;
  const listeners = new AbortController();
  const options = { capture: true, passive: true, signal: listeners.signal };
  const pointer = () => {
    root.dataset.modality = "pointer";
  };

  pointer();
  document.addEventListener(
    "keydown",
    (event) => {
      if (!event.isComposing && !MODIFIER_KEYS.has(event.key)) root.dataset.modality = "keyboard";
    },
    options
  );
  for (const event of ["pointerdown", "touchstart", "mousedown"]) {
    document.addEventListener(event, pointer, options);
  }

  return () => listeners.abort();
}
