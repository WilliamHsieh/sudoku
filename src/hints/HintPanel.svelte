<script>
  import { tick } from "svelte";
  import { moveFocus } from "../lib/focus.js";
  import { coordinate } from "../game/board.js";
  import { supplementalCoordinates, tokenizeCoordinates } from "./coordinate-text.js";
  import { conclusionRationale } from "./conclusion.js";
  import { createHintStoryGesture } from "./story-navigation.js";
  /** @type {{session: ReturnType<typeof import('./session.svelte.js').createHintSession>, onclose: () => void, oncoordinate: (cell: number) => void, docked: boolean, paused?: boolean}} */
  let { session, onclose, oncoordinate, docked, paused = false } = $props();
  let body = $state(/** @type {HTMLDivElement | undefined} */ (undefined));
  let previousButton = $state(/** @type {HTMLButtonElement | undefined} */ (undefined));
  let nextButton = $state(/** @type {HTMLButtonElement | undefined} */ (undefined));
  const storyGesture = createHintStoryGesture();
  const step = $derived(session.status === "ready" ? session.hint?.stages[session.stage] : null);
  const reference = $derived(session.hint?.reference);
  const progressLabel = $derived(`第 ${session.stage + 1} 步，共 3 步`);
  const description = $derived(
    !step
      ? []
      : session.stage === 2
        ? conclusionRationale(step.description, session.hint?.effect ?? "")
        : step.description
  );
  const supplemental = $derived(
    step
      ? supplementalCoordinates(
          { ...step, description },
          session.stage === 2 ? session.hint?.effect : ""
        )
      : ""
  );
  const messages = {
    unavailable: ["提示功能準備中", "目前尚未開放提示，請先繼續解題。"],
    searching: ["正在尋找提示…", "先從簡單技巧開始尋找。"],
    empty: ["暫時找不到提示", "目前沒有找到可用的下一步，試著換個區域觀察。"],
    error: ["這次沒能取得提示", "請再試一次。"],
    stale: ["盤面已變更", "請重新尋找符合目前盤面的提示。"],
    applied: ["這一步已完成", ""],
    closed: ["", ""],
    ready: ["", ""],
  };
  const message = $derived(messages[session.status]);
  const complete = $derived(
    !session.didApply
      ? "這一步的結果已經在盤面上，請繼續解題。"
      : session.hint?.placements.length
        ? session.hint.placements
            .map((p) => `已在 ${coordinate(p.cell)} 填入 ${p.digit}。`)
            .join("")
        : `已刪除 ${session.hint?.eliminations.length ?? 0} 個候選數。請繼續觀察刪除後的盤面。`
  );
  const retry = $derived(["empty", "error", "stale"].includes(session.status));
  /** @param {PointerEvent} event */
  function storyPress(event) {
    const interactive =
      event.target instanceof Element &&
      event.target.closest(
        'button, a, input, textarea, select, summary, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])'
      );
    return {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      stage: session.stage,
      allowed:
        !paused &&
        !!step &&
        event.isPrimary &&
        event.button === 0 &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !interactive &&
        window.getSelection()?.isCollapsed !== false,
    };
  }
  /** @param {PointerEvent} event */
  function finishStoryTap(event) {
    if (!body) return;
    const { left, top } = body.getBoundingClientRect();
    // Leave the scrollbar gutter to native scrolling, not story navigation.
    const { clientWidth: width, clientHeight: height } = body;
    const direction = storyGesture.finish({ ...storyPress(event), left, top, width, height });
    if (direction < 0) session.previous();
    else if (direction > 0) session.next();
  }
  /** @param {MouseEvent} event @param {-1 | 1} direction */
  async function pageFromButton(event, direction) {
    const button = event.currentTarget;
    const hadFocus = document.activeElement === button;
    if (direction < 0) session.previous();
    else session.next();

    // Keep focus in the story when paging removes the active button at a dead end.
    if (hadFocus && (session.stage === 0 || session.stage === 2)) {
      await tick();
      if (document.activeElement === document.body) {
        moveFocus(direction < 0 ? nextButton : previousButton, { preventScroll: true });
      }
    }
  }
  $effect(() => {
    // Pause cancels a pending tap without resetting the reader's scroll position.
    if (paused) storyGesture.cancel();
  });
  $effect(() => {
    session.stage;
    session.status;
    storyGesture.cancel();
    void tick().then(() => body?.scrollTo(0, 0));
  });
</script>

{#snippet coordinateText(text)}
  {#each tokenizeCoordinates(text) as token, index (index)}{#if token.type === "coordinate"}<button
        type="button"
        class="hint-reference"
        data-cell={token.cell}
        aria-label={`在棋盤上查看 ${token.text}（第 ${Math.floor(token.cell / 9) + 1} 橫列、第 ${(token.cell % 9) + 1} 直行）`}
        onclick={() => oncoordinate(token.cell)}>{token.text}</button
      >{:else}{token.text}{/if}{/each}
{/snippet}

{#snippet chevron(path)}
  <svg
    aria-hidden="true"
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d={path} />
  </svg>
{/snippet}

<aside
  id="hint-panel"
  lang="zh-Hant"
  class="hint-panel"
  class:docked
  class:paused
  inert={paused}
  aria-hidden={paused ? "true" : undefined}
  aria-label="提示"
  aria-busy={session.status === "searching"}
>
  <div class="hint-head" class:story={!!step}>
    <span>提示{step ? ` · ${["觀察", "推理", "結論"][session.stage]}` : ""}</span>
    <button class="hint-close" aria-label="收起提示" onclick={onclose}>×</button>
  </div>
  <div class="step-announcement" aria-live="polite" aria-atomic="true">
    {step ? progressLabel : ""}
  </div>
  {#if step}
    <div class="hint-progress" role="group" aria-label={progressLabel}>
      {#each [0, 1, 2] as n (n)}
        <span
          class:current={n === session.stage}
          class:seen={n !== session.stage && n <= session.furthestStage}
        ></span>
      {/each}
    </div>
  {/if}
  <div class="hint-reading" class:conclusion={!!step && session.stage === 2}>
    <!-- Native buttons support keyboard and assistive technology. Pointer input goes to the body. -->
    {#if step && session.stage > 0}
      <button
        type="button"
        class="hint-step previous"
        bind:this={previousButton}
        aria-label="上一個提示"
        onclick={(event) => pageFromButton(event, -1)}
      >
        {@render chevron("m15 18-6-6 6-6")}
      </button>
    {/if}
    {#if step && session.stage < 2}
      <button
        type="button"
        class="hint-step next"
        bind:this={nextButton}
        aria-label="下一個提示"
        onclick={(event) => pageFromButton(event, 1)}
      >
        {@render chevron("m9 18 6-6-6-6")}
      </button>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="hint-body"
      bind:this={body}
      tabindex="0"
      role="region"
      aria-label="提示說明"
      onpointerdown={(event) => storyGesture.start(storyPress(event))}
      onpointermove={(event) => storyGesture.move(event.pointerId, event.clientX, event.clientY)}
      onpointerup={finishStoryTap}
      onpointercancel={() => storyGesture.cancel()}
      onpointerleave={() => storyGesture.cancel()}
      onscroll={() => storyGesture.cancel()}
    >
      {#if step}
        {#if session.stage === 1}<div class="technique">{session.hint?.name}</div>{/if}
        <h2>{@render coordinateText(step.title)}</h2>
        {#each description as text, index (index)}<p>{@render coordinateText(text)}</p>{/each}
        {#if supplemental}<p>{@render coordinateText(supplemental)}</p>{/if}
        {#if session.stage === 2}
          <div
            class="hint-effect"
            class:hint-effect-placement={!!session.hint?.placements.length &&
              !session.hint?.eliminations.length}
          >
            {@render coordinateText(session.hint?.effect ?? "")}
          </div>
        {/if}
      {:else}
        <h2 aria-live="polite">{message[0]}</h2>
        <p>{@render coordinateText(session.status === "applied" ? complete : message[1])}</p>
      {/if}
    </div>
  </div>
  {#if step && session.stage === 1 && reference}
    <div class="hint-footer hint-source-footer">
      <a class="hint-source-link" href={reference.url} target="_blank" rel="noopener noreferrer">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          stroke="var(--ui-soft)"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path
            d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
          />
        </svg>
        <span
          >查看教學：{reference.title}<span class="source">{` · ${reference.source}`}</span></span
        >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          stroke="var(--blue)"
          stroke-width="2"
          aria-hidden="true"
        >
          <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </svg>
      </a>
    </div>
  {:else if step && session.stage === 2}
    <div class="hint-footer">
      <div class="hint-actions">
        <button class="hint-primary hint-apply" data-action="apply" onclick={() => session.apply()}
          >套用這一步</button
        >
      </div>
    </div>
  {:else if !step}
    <div class="hint-footer">
      <div class="hint-actions">
        {#if session.status === "applied" && session.undoAvailable}
          <button
            class="hint-secondary"
            data-action="undo"
            onclick={() => {
              session.undo();
              onclose();
            }}>復原這一步</button
          >
        {:else if retry || session.status === "searching"}
          <button class="hint-secondary" data-action="close" onclick={onclose}>回到棋盤</button>
        {:else}<span></span>{/if}
        {#if retry}
          <button class="hint-primary" data-action="retry" onclick={() => session.open()}
            >再找一次</button
          >
        {:else if session.status !== "searching"}
          <button class="hint-primary" data-action="close" onclick={onclose}>回到棋盤</button>
        {/if}
      </div>
    </div>
  {/if}
</aside>

<style>
  /* Keep the layout mounted. Mask immediately while the timer is stopped. */
  .paused > * {
    filter: blur(8px);
    opacity: 0.25;
    pointer-events: none;
    user-select: none;
  }
  .hint-panel {
    --hint-padding: 20px;
    --hint-footer-gap: 18px;
    box-sizing: border-box;
    width: 100%;
    max-height: var(--hint-max-height, none);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: var(--hint-padding);
    background: var(--board-bg);
    border: 1px solid var(--hair);
    border-radius: 12px;
    color: var(--ui-ink);
    font-family: var(--ui-font);
  }
  .hint-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    font-size: 13px;
    color: var(--ui-soft);
    margin-bottom: 12px;
    flex: none;
  }
  .hint-head > :first-child {
    justify-self: start;
  }
  .hint-head.story {
    min-height: 44px;
  }
  .step-announcement {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .hint-reading {
    --hint-step-size: 44px;
    --hint-step-bottom: 4px;
    position: relative;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
    flex: 1;
  }
  .hint-reading.conclusion {
    --hint-step-bottom: calc(12px - var(--hint-footer-gap));
  }
  .hint-step {
    --focus-offset: 2px;
    --focus-radius: 50%;
    position: absolute;
    z-index: 1;
    bottom: var(--hint-step-bottom);
    box-sizing: border-box;
    width: var(--hint-step-size);
    height: var(--hint-step-size);
    display: grid;
    place-items: center;
    border: 1px solid var(--hair);
    border-radius: var(--focus-radius);
    padding: 0;
    background: var(--board-bg);
    color: var(--ink);
    opacity: 0;
    pointer-events: none;
  }
  .hint-step.previous {
    left: calc(24px - var(--hint-padding) - 1px);
  }
  .hint-step.next {
    right: calc(24px - var(--hint-padding) - 1px);
  }
  button {
    --focus-offset: 3px;
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
  }
  .hint-close {
    position: relative;
    justify-self: end;
    border: 0;
    background: transparent;
    color: var(--ui-soft);
    font-size: 22px;
    padding: 0;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
  }
  .hint-close::after {
    content: "";
    position: absolute;
    inset: -6px;
  }
  .hint-progress {
    display: flex;
    gap: 5px;
    margin-bottom: 16px;
    flex: none;
  }
  .hint-progress span {
    height: 3px;
    background: var(--hair);
    border-radius: 3px;
    flex: 1;
  }
  .hint-progress .seen {
    background: var(--blue);
    opacity: 0.45;
  }
  .hint-progress .current {
    background: var(--blue);
  }
  h2 {
    font-size: 21px;
    line-height: 1.4;
    font-weight: 600;
    margin: 0 0 12px;
  }
  p {
    font-size: 16px;
    line-height: 1.7;
    margin: 8px 0;
  }
  .technique {
    font-size: 12px;
    color: var(--blue);
    margin-bottom: 8px;
  }
  .hint-actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: var(--hint-footer-gap);
  }
  .hint-primary,
  .hint-secondary {
    border: 1px solid transparent;
    border-radius: 8px;
    font-size: 14px;
    padding: 8px 12px;
    min-height: 44px;
  }
  .hint-primary {
    background: var(--primary);
    color: var(--on-accent);
  }
  .hint-apply {
    width: 100%;
  }
  .hint-secondary {
    border-color: var(--hair);
    background: transparent;
    color: var(--ui-ink);
  }
  .hint-reference {
    display: inline-block;
    min-height: 24px;
    padding: 0;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: inherit;
    line-height: inherit;
    vertical-align: baseline;
    white-space: nowrap;
    text-decoration: underline;
    text-decoration-color: var(--blue);
    text-underline-offset: 0.16em;
  }
  .hint-reference:hover,
  .hint-reference:active {
    background: var(--sel-bg);
  }
  .hint-effect {
    padding: 10px 12px;
    background: var(--conflict-bg);
    color: var(--conflict);
    border-radius: 8px;
    font-size: 14px;
    margin-top: 12px;
  }
  .hint-effect-placement {
    background: var(--cue-fill);
    color: var(--cue-ink);
  }
  .docked {
    --hint-padding: 16px;
    --hint-footer-gap: 12px;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .hint-body {
    --focus-offset: 3px;
    /* Keep the body box fixed while its scrollport clears the focused control. */
    border-bottom: var(--hint-step-clearance, 0px) solid transparent;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
  }
  .docked .hint-head,
  .docked .hint-progress {
    margin-bottom: 8px;
  }
  .hint-footer {
    flex: none;
  }
  .docked h2 {
    font-size: 20px;
  }
  .docked p {
    line-height: 1.6;
  }
  .hint-body > :first-child {
    margin-top: 0;
  }
  .hint-body > :last-child {
    margin-bottom: 12px;
  }

  .hint-footer.hint-source-footer {
    border-top: 1px solid var(--hair);
    padding-top: 10px;
    margin-top: 12px;
  }
  .hint-source-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 44px;
    padding: 6px 8px;
    margin: 0 -8px;
    border-radius: 8px;
    text-decoration: none;
    color: var(--ui-ink);
    font-size: 13px;
    font-weight: 500;
    line-height: 16px;
  }
  .hint-source-link:is(:hover, :active) {
    background: var(--neutral-2);
  }
  .hint-source-link svg {
    flex: none;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .hint-source-link > span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .source {
    color: var(--ui-soft);
    font-weight: 400;
  }
</style>
