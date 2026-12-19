<script module>
  /** @param {string} route */
  export function bankParent(route) {
    return route === "list" ? "levels" : "home";
  }
</script>

<script>
  import { formatDay } from "../game/daily.js";
  import Icon from "../journal/Icon.svelte";
  import { formatTime } from "../store.js";
  import {
    LEVELS,
    levelName,
    modeName,
    lockedMessage,
    unlockRequirement,
    unfinishedTitleParts,
  } from "./ui-copy.js";
  import { showToast } from "../keypad-actions.js";
  import PuzzleList from "./PuzzleList.svelte";
  import { selectDailyPuzzle } from "./select.js";
  /** @type {{bank: ReturnType<typeof import('./ui-session.svelte.js').createBankUI>, route: string, level: import('./types.js').Level, onnavigate: (route: string) => void, onlevel: (level: import('./types.js').Level) => void, onstart: (mode: import('./types.js').Mode, level?: import('./types.js').Level) => void, onresume: (id: string) => void, ondiscard: (id: string) => void, oncustom: () => void, ondaily: (puzzle: string, label:string) => void, onpuzzle: (item: ReturnType<ReturnType<typeof import('./ui-session.svelte.js').createBankUI>['list']>['items'][number]) => void}} */
  let {
    bank,
    route,
    level,
    onnavigate,
    onlevel,
    onstart,
    onresume,
    ondiscard,
    oncustom,
    ondaily,
    onpuzzle,
  } = $props();
  const dailyModes = /** @type {const} */ (["easy", "medium", "hard"]);
  const today = formatDay(new Date());
  let dailyDate = $state(today);
  const highest = $derived(bank.unlock.maxOpenLevel);
  const count = $derived(Math.min(10, bank.unlock.perLevel[highest].hintFreeSolves));
  const custom = $derived(route === "custom");
  const list = $derived(
    custom ? bank.custom : route === "list" && bank.catalog ? bank.list(level) : null
  );
  const saved = $derived(bank.custom.items.length);
  const date = (at) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  function choose(level) {
    if (level > highest) showToast(lockedMessage(level, highest, count), false, 2600);
    else onlevel(level);
  }
</script>

<div lang="en" class="bank-pages">
  <header class="bar">
    {#if route !== "home"}<button
        class="back"
        aria-label="Back"
        onclick={() => onnavigate(bankParent(route))}><Icon name="chevron-left" /></button
      >{/if}
    <h1>
      {route === "home"
        ? "Sudoku"
        : route === "levels"
          ? "Choose L1–L8"
          : route === "unfinished"
            ? "Unfinished"
            : route === "daily"
              ? "Daily puzzles"
              : custom
                ? "Custom puzzles"
                : `Level ${level}`}
    </h1>
  </header>
  {#if bank.error}<p role="alert">{bank.error}</p>{/if}
  {#if route === "home"}
    <div class="page home">
      <div class="home-main sheet">
        {#each [["easy", "Easy", "You'll get it"], ["medium", "Medium", "Takes some effort"], ["hard", "Hard", "May stump you"]] as [mode, name, gloss] (mode)}
          <button
            class="pick"
            disabled={!bank.catalog || !!bank.error}
            onclick={() => onstart(/** @type {import('./types.js').Mode} */ (mode))}
            ><b>{name}</b><span>{gloss}</span></button
          >
        {/each}
      </div>
      <div class="home-side">
        <div class="sheet two">
          <button
            class="way"
            disabled={!bank.catalog || !!bank.error}
            onclick={() => onnavigate("levels")}
            ><b>Choose L1–L8</b><Icon name="chevron-right" /></button
          >
          {#if bank.slots.length}<button class="way" onclick={() => onnavigate("unfinished")}
              ><b>Unfinished</b><span class="tail"
                >{bank.slots.length}<Icon name="chevron-right" /></span
              ></button
            >{/if}
        </div>
        <button
          class="custom-entry"
          aria-label="Custom puzzle"
          onclick={() => (saved ? onnavigate("custom") : oncustom())}
          ><span class="symbol"><Icon name="grid-3x3" /></span><span class="copy"
            ><b>Custom puzzle</b><span
              >{saved
                ? `${saved} ${saved === 1 ? "puzzle" : "puzzles"} · Enter or paste a new one`
                : "Enter a board or paste a puzzle"}</span
            ></span
          ><Icon name="chevron-right" /></button
        >
      </div>
    </div>
  {:else if route === "daily"}
    <div class="page">
      <label
        >Date <input
          aria-label="Puzzle date"
          type="date"
          bind:value={dailyDate}
          max={today}
        /></label
      >
      <div class="sheet">
        {#each dailyModes as mode (mode)}
          {@const puzzle =
            bank.catalog && dailyDate && dailyDate <= today
              ? selectDailyPuzzle(bank.catalog, dailyDate, mode)
              : null}
          <button
            class="pick"
            disabled={!puzzle}
            onclick={() =>
              puzzle && ondaily(puzzle.digits, `Daily ${dailyDate} · L${puzzle.level}`)}
            ><b>{modeName(mode)}</b>{#if puzzle}<span>L{puzzle.level}</span>{/if}</button
          >
        {/each}
      </div>
    </div>
  {:else if route === "levels"}
    <div class="page">
      <p class="status">
        {#if highest === 8}All levels unlocked{:else}Solve <b>{10 - count}</b>{count ? " more" : ""}
          {unlockRequirement(highest, count)}{/if}
      </p>
      <ol class="levels">
        {#each LEVELS as n (n)}<li
            class="lv"
            class:locked={n > highest}
            class:cur={n === highest && n < 8}
          >
            <button aria-disabled={n > highest} onclick={() => choose(n)}
              ><span class="n">L{n}</span><span class="copy"
                ><span class="name">{levelName(n)}</span>{#if n === highest && n < 8}<span
                    class="prog"
                    ><span class="pips" aria-hidden="true"
                      >{#each Array.from({ length: 10 }, (_, i) => i) as i (i)}<i
                          class:on={i < count}
                        ></i>{/each}</span
                    ><span class="cnt">{count}/10</span></span
                  >{/if}</span
              >{#if n > highest}<span class="lock"><Icon name="lock" /></span>{/if}</button
            >
          </li>{/each}
      </ol>
    </div>
  {:else if route === "unfinished"}
    <div class="page">
      <ul class="unfinished">
        {#each bank.slots as slot (slot.attemptId)}
          {@const parts = unfinishedTitleParts(slot, date)}
          {@const name = parts.secondary ? `${parts.primary} · ${parts.secondary}` : parts.primary}
          <li>
            <div class="uf-swipe">
              <button
                class="uf"
                onclick={(event) => {
                  const row = event.currentTarget.parentElement;
                  if (row?.scrollLeft > 0) row.scrollLeft = 0;
                  else onresume(slot.attemptId);
                }}
                ><span class="uf-title"
                  ><span class="sr-only">Resume&nbsp;</span
                  >{parts.primary}{#if parts.secondary}<span class="sec"
                      >{` · ${parts.secondary}`}</span
                    >{/if}</span
                ><span class="uf-time">{formatTime(Math.floor(slot.effectiveMs / 1000))}</span><span
                  class="well"><Icon name="play" /></span
                ></button
              >
              <button
                class="uf-delete"
                aria-label={`Delete unfinished ${name}`}
                onclick={() => ondiscard(slot.attemptId)}>Delete</button
              >
            </div>
          </li>
        {/each}
      </ul>
      {#if !bank.slots.length}<p class="status" role="status">No unfinished puzzles</p>{/if}
    </div>
  {:else if list}
    <PuzzleList {list} {custom} {onpuzzle} onnew={oncustom} />
  {/if}
</div>

<style>
  .bank-pages {
    touch-action: pan-y pinch-zoom;
    width: 100%;
    flex: 1;
    height: 100%;
    overscroll-behavior: contain;
    overflow: auto;
    color: var(--ink);
    padding-top: 12px;
    background: var(--page);
    font-family: var(--ui-font);
  }
  button {
    --focus-offset: -2px;
    appearance: none;
    background: none;
    border: 0;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    cursor: wait;
  }
  .bar {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 44px;
    padding: 0 16px;
    background: var(--page);
  }
  h1 {
    margin: 0;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 1;
  }
  .back {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: var(--neutral);
    display: grid;
    place-items: center;
    color: var(--ink2);
    flex: none;
    --ic: 18px;
  }
  .page {
    padding: 20px 16px 84px;
  }
  .home {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-top: 12px;
  }
  .home-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .sheet {
    background: var(--card);
    border: 1px solid var(--hair);
    border-radius: 16px;
    overflow: hidden;
    width: 100%;
  }
  .pick {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    width: 100%;
    text-align: left;
    padding: 18px 20px;
    position: relative;
  }
  .pick + .pick:before,
  .way + .way:before {
    content: "";
    position: absolute;
    top: 0;
    left: 20px;
    right: 20px;
    border-top: 1px solid var(--hair);
  }
  .pick:hover,
  .way:hover,
  .custom-entry:hover {
    background: var(--page);
  }
  .pick:active,
  .way:active {
    background: var(--sel);
  }
  .pick b {
    font-size: 22px;
    letter-spacing: -0.03em;
    line-height: 1.15;
  }
  .pick span {
    font-size: 16px;
    line-height: 1.4;
    color: var(--ink2);
  }
  .way {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    text-align: left;
    padding: 16px 20px;
    position: relative;
    --ic: 18px;
  }
  .way b {
    font-size: 17px;
    font-weight: 600;
  }
  .tail {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 16px;
    font-weight: 600;
    color: var(--ink2);
  }
  .custom-entry {
    border: 1px solid var(--hair);
    background: var(--card);
    width: 100%;
    min-height: 80px;
    text-align: left;
    border-radius: 14px;
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr) 18px;
    align-items: center;
    gap: 12px;
    padding: 16px;
    --ic: 18px;
  }
  .symbol {
    background: var(--neutral-2);
    width: 36px;
    height: 36px;
    color: var(--ink2);
    border-radius: 9px;
    display: grid;
    place-items: center;
  }
  .copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .custom-entry b {
    font-size: 16px;
  }
  .custom-entry .copy span {
    color: var(--ink2);
    font-size: 12px;
    line-height: 1.45;
  }
  .status {
    margin: 0 0 16px;
    padding-left: 4px;
    font-size: 15px;
    line-height: 1.4;
    color: var(--ink2);
  }
  .status b {
    color: var(--ink);
    font-weight: 600;
  }
  ol,
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .lv {
    border-top: 1px solid var(--hair);
  }
  .lv:last-child {
    border-bottom: 1px solid var(--hair);
  }
  .lv button {
    width: 100%;
    text-align: left;
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 4px;
    padding: 14px 0;
    min-height: 68px;
  }
  @media (hover: hover) {
    .lv:not(.locked) button:hover {
      background: var(--neutral-2);
    }
  }
  .lv .n {
    font-size: 28px;
    font-weight: 700;
    letter-spacing: -0.035em;
    line-height: 1;
    padding-left: 4px;
  }
  .name {
    font-size: 17px;
    font-weight: 600;
    line-height: 1.3;
  }
  .lock {
    --ic: 18px;
    color: var(--ink2);
    width: 18px;
    height: 18px;
    display: flex;
    flex: 0 0 18px;
  }
  .locked button {
    cursor: not-allowed;
  }
  .locked .n,
  .locked .name {
    color: var(--ink2);
  }
  .locked .name {
    font-weight: 500;
  }
  .prog {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 6px;
  }
  .cnt {
    font-size: 14px;
    font-weight: 600;
  }
  .pips {
    display: inline-flex;
    gap: 3px;
  }
  .pips i {
    width: 9px;
    height: 9px;
    border-radius: 2.5px;
    border: 1.25px solid var(--ink2);
  }
  .pips i.on {
    background: var(--ink);
    border-color: var(--ink);
  }
  .unfinished li {
    border-top: 1px solid var(--hair);
  }
  .unfinished li:last-child {
    border-bottom: 1px solid var(--hair);
  }
  .uf-swipe {
    display: flex;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-inline: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
  .uf-swipe::-webkit-scrollbar {
    display: none;
  }
  .uf-delete {
    --focus-color: white;
    flex: 0 0 88px;
    scroll-snap-align: end;
    color: white;
    background: #c92c28;
    font-weight: 600;
  }
  .uf {
    flex: 0 0 100%;
    scroll-snap-align: start;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 30px;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 6px 4px;
    text-align: left;
    border-radius: 8px;
  }
  .uf:hover {
    background: var(--neutral-2);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .uf-title {
    position: relative;
    font-size: 16px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .uf-title .sec {
    color: var(--ink2);
    font-weight: 400;
  }
  .uf-time {
    font-size: 15px;
    font-variant-numeric: tabular-nums;
    color: var(--ink2);
  }
  .well {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    background: var(--sel);
    color: var(--blue-d);
    --ic: 11px;
  }
  .well :global(svg) {
    fill: currentColor;
    stroke: none;
  }
  @media (min-width: 600px) {
    .bank-pages {
      width: 100%;
      flex: 1;
      padding-top: 0;
    }
    .bar {
      height: 64px;
      padding: 0 32px;
      border-bottom: 1px solid var(--hair);
    }
    h1 {
      font-size: 24px;
    }
    .page {
      padding: 48px 32px 84px;
    }
    .home {
      flex-direction: row;
      gap: 40px;
      align-items: flex-start;
    }
    .home-main {
      flex: 0 1 520px;
      max-width: 520px;
    }
    .home-side {
      flex: 0 1 400px;
      gap: 20px;
    }
    .pick {
      padding: 20px 24px;
    }
    .pick b {
      font-size: 24px;
    }
    .pick + .pick:before,
    .way + .way:before {
      left: 24px;
      right: 24px;
    }
    .way {
      padding: 18px 24px;
    }
    .levels {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      column-gap: 32px;
      row-gap: 40px;
    }
    .levels .lv {
      border-bottom: 0;
    }
    .levels .lv button {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
      padding: 20px 12px 20px 0;
      position: relative;
    }
    .levels .n {
      font-size: 38px;
      padding-left: 0;
    }
    .levels .name {
      font-size: 18px;
    }
    .status {
      font-size: 16px;
      padding-left: 0;
      margin-bottom: 28px;
    }
    .unfinished {
      max-width: 640px;
    }
    .uf {
      min-height: 60px;
      padding: 6px 8px;
    }
    .uf-title {
      font-size: 17px;
    }
  }
</style>
