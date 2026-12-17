<script>
  /** @type {{ active: boolean, inline?: boolean, reduced: boolean, updating: boolean,
   * ondismiss: () => void, onupdate: () => void }} */
  let { active, inline = false, reduced, updating, ondismiss, onupdate } = $props();
  /** @type {{ id: number, x: number, y: number, button: EventTarget | null } | null} */
  let touchStart = null;
  let touchCancelled = false;

  /** @param {TouchEvent} event */
  function startTouch(event) {
    const touch = event.touches[0];
    touchCancelled = event.touches.length !== 1;
    touchStart = touch
      ? {
          id: touch.identifier,
          x: touch.clientX,
          y: touch.clientY,
          button: event.currentTarget,
        }
      : null;
  }

  /** Movement is latched: returning inside the button does not restore a tap.
   * @param {TouchEvent} event
   */
  function moveTouch(event) {
    if (!touchStart) return;
    const touch = [...event.touches].find((item) => item.identifier === touchStart?.id);
    if (!touch || Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y) > 10)
      touchCancelled = true;
  }

  function cancelTouch() {
    touchCancelled = true;
  }

  /** WebKit suppresses its compatibility click after pointerdown.preventDefault.
   * Accept only an uncancelled tap; suppress the compatibility click in Chromium.
   * @param {TouchEvent} event
   * @param {() => void} action
   */
  function finishTouch(event, action) {
    const start = touchStart;
    const touch = [...event.changedTouches].find((item) => item.identifier === start?.id);
    touchStart = null;
    if (event.cancelable) event.preventDefault();
    if (
      !start ||
      touchCancelled ||
      !touch ||
      start.button !== event.currentTarget ||
      Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 10 ||
      !(event.currentTarget instanceof HTMLElement)
    )
      return;
    const target = document.elementFromPoint(touch.clientX, touch.clientY);
    if (target && event.currentTarget.contains(target)) action();
  }
</script>

<div
  class="update-notice"
  lang="en"
  class:active
  class:inline
  class:pill={!inline}
  class:reduced
  class:updating
  role="group"
  aria-label="App update"
  aria-busy={updating}
  inert={!active}
>
  {#if updating}
    <svg class="ic spin" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
    <span class="msg">Updating…</span>
  {:else}
    <!-- Lucide icons. ISC License. Copyright (c) Lucide Contributors. -->
    <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"
      />
    </svg>
    <span class="msg">New version ready</span>

    <button
      type="button"
      class="btn update"
      ontouchstart={startTouch}
      ontouchmove={moveTouch}
      ontouchcancel={cancelTouch}
      onpointercancel={cancelTouch}
      onpointerdown={(event) => event.preventDefault()}
      ontouchend={(event) => finishTouch(event, onupdate)}
      onclick={onupdate}>Update</button
    >
    <button
      type="button"
      class="btn x"
      aria-label="Dismiss"
      ontouchstart={startTouch}
      ontouchmove={moveTouch}
      ontouchcancel={cancelTouch}
      onpointercancel={cancelTouch}
      onpointerdown={(event) => event.preventDefault()}
      ontouchend={(event) => finishTouch(event, ondismiss)}
      onclick={ondismiss}
    >
      <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12" /></svg
      >
    </button>
  {/if}
</div>

<style>
  .update-notice {
    display: flex;
    align-items: center;
    gap: 6px;
    width: max-content;
    max-width: 100%;
    box-sizing: border-box;
    margin: 0;
    color: var(--ink);
    font-family: var(--ui-font);
    font-weight: 500;
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 180ms var(--ease-out),
      visibility 0s 180ms;
  }
  .msg {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ic {
    width: 14px;
    height: 14px;
    flex: none;
    fill: none;
    stroke: var(--blue);
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .btn {
    --focus-offset: 1px;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    line-height: 1;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }
  .btn::after {
    content: "";
    position: absolute;
    inset: -7px 0;
  }
  .update {
    margin-left: 4px;
    padding: 0 12px;
    color: var(--on-accent);
    background: var(--blue);
    font-weight: 600;
  }
  .x {
    width: 30px;
    color: var(--ink2);
  }
  .update::after {
    right: -4px;
  }
  .x::after {
    left: -4px;
    right: -10px;
  }
  .x .ic {
    stroke: currentColor;
  }
  .update:hover,
  .update:active {
    background: var(--blue-d);
  }
  .x:hover,
  .x:active {
    background: var(--neutral);
  }
  .spin {
    animation: un-spin 800ms linear infinite;
  }

  /* Keep the hint row unchanged while extending tap targets to 44px below the keys. */
  .inline {
    grid-area: 1/1;
    justify-self: center;
    font-size: 12px;
    line-height: normal;
    --notice-in-delay: 180ms;
  }
  .inline .btn {
    height: 22px;
    margin-block: -4px;
    border-radius: 999px;
  }
  .inline .update {
    padding: 0 11px;
  }
  .inline .x {
    width: 22px;
  }
  .inline .x .ic {
    width: 13px;
    height: 13px;
  }
  .inline .btn::after {
    top: -8px;
    bottom: -14px;
  }
  .inline .update::after {
    right: -3px;
  }
  .inline .x::after {
    left: -3px;
    right: -19px;
  }
  .inline.updating,
  .inline .spin {
    color: var(--ink2);
    stroke: currentColor;
  }
  .pill {
    position: fixed;
    bottom: var(--notice-bottom);
    left: 50%;
    translate: -50% 0;
    max-width: calc(100vw - 32px);
    height: 44px;
    gap: 8px;
    padding: 0 7px 0 12px;
    border: 1px solid var(--hair);
    border-radius: 12px;
    background: var(--card);
    box-shadow: var(--notice-shadow);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.2;
    z-index: 1100;
  }
  .pill .ic {
    width: 16px;
    height: 16px;
  }
  .pill .btn {
    height: 30px;
    border-radius: 8px;
  }
  .active {
    opacity: 1;
    visibility: visible;
    animation: rise 220ms var(--ease-out) var(--notice-in-delay, 0ms) both;
    transition: none;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .update-notice:not(.active) {
    pointer-events: none;
  }
  @keyframes un-spin {
    to {
      rotate: 360deg;
    }
  }
  .update-notice.reduced,
  .reduced .spin {
    animation: none;
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .update-notice,
    .spin {
      animation: none;
      transition: none;
    }
  }
</style>
