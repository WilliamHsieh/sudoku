import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { get } from "svelte/store";
import { createGame, DEMO_PUZZLE } from "../game/game.svelte.js";
import { puzzleProgress, solvedPuzzles } from "../journal/progress.js";
import { done, timer } from "../store.js";
import { createCustomRecorder } from "./custom-recorder.js";
import { openCatalog } from "./catalog.js";
import { buildBankGameMeta } from "./game-meta.js";
import { dayStreak, unfinishedList } from "./player-api.js";
import { readRecords, projectRecords, RECORDS_KEY } from "./records.js";
import { selectPuzzle } from "./select.js";
import { attempt, catalogWith, memoryStorage, puzzle } from "./test-fixtures.js";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const catalog = (
  await openCatalog(
    catalogWith([...Array.from({ length: 31 }, (_, i) => i + 10), 35, 36, 37, 38, 38])
  )
).catalog;
const base = /** @type {const} */ ({ catalog, playerId: "player", seed: "end", mode: "hard" });
const actions = /** @type {const} */ ([
  ["reveal", "viewed_answer"],
  ["give_up", "gave_up"],
]);

function setup() {
  const storage = memoryStorage();
  const options = { storage, locks: null, now: () => NOW, onError: vi.fn() };
  const game = createGame(options);
  return { game, storage, options };
}

function bankMeta(i = 0) {
  return buildBankGameMeta(selectPuzzle({ ...base, seed: `end-${i}` }), {
    playerId: base.playerId,
    attemptId: `end-${i}`,
    source: catalog.source,
  });
}

/** @param {ReturnType<typeof memoryStorage>} storage */
function records(storage) {
  const result = readRecords(storage);
  if (result.status === "unreadable") throw new Error(result.detail);
  return result.log;
}

beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", memoryStorage());
  solvedPuzzles.set({});
  puzzleProgress.set({});
});
afterEach(() => {
  done.set(false);
  vi.unstubAllGlobals();
});

it.each(actions)(
  "%s records %s and leaves Unfinished without adding a streak day",
  async (action, outcome) => {
    const { game, storage } = setup();
    await game.startBank(bankMeta());
    const cell = game.state.givens.findIndex((digit) => !digit);
    const solution =
      "534678912672195348198342567859761423426853791713924856961537284287419635345286179";
    game.fill(cell, (Number(solution[cell]) % 9) + 1);
    timer.set(42);
    await game.flushProgress(true);
    const before = projectRecords(records(storage));
    const day = { now: NOW, timeZone: "UTC" };
    expect(unfinishedList(before).count).toBe(1);

    expect(await game.endAttempt(action)).toBe(true);
    game.bankLifecycle("close");
    await game.flushProgress(true);
    const log = records(storage);
    const after = projectRecords(log);
    expect(log.events.at(-1)?.type).toBe(action);
    expect(after).toMatchObject([
      { outcome, effectiveMs: 42000, answerRevealed: action === "reveal" },
    ]);
    expect(unfinishedList(after).count).toBe(0);
    expect(dayStreak(after, day)).toEqual(dayStreak(before, day));
    expect(get(done)).toBe(false);
    expect(game.answerShown).toBe(action === "reveal");
    expect(game.wasRevealed(cell)).toBe(action === "reveal");
    expect(game.value(cell)).toBe(
      action === "reveal" ? Number(solution[cell]) : (Number(solution[cell]) % 9) + 1
    );
  }
);

it("counts newly recorded first attempts in the existing Hard drop window", async () => {
  const { game, storage } = setup();
  const ordinary = attempt(101, { mode: "hard", puzzle: puzzle(101, 38) }, "hint");
  const ids = new Set();
  for (let i = 0; ids.size < 4 && i < 31; i++) {
    const meta = bankMeta(i);
    if (ids.has(meta.puzzleId)) continue;
    ids.add(meta.puzzleId);
    await game.startBank(meta);
    expect(await game.endAttempt(i % 2 ? "reveal" : "give_up")).toBe(true);
  }
  const ends = projectRecords(records(storage));
  expect(ends).toHaveLength(4);
  expect(selectPuzzle({ ...base, records: ends }).candidateRange).toEqual({ min: 35, max: 38 });
  expect(selectPuzzle({ ...base, records: [ordinary, ...ends] }).candidateRange).toEqual({
    min: 34,
    max: 37,
  });
});

it("retries the original bank event after a write failure without duplicating it", async () => {
  const { game, storage } = setup();
  await game.startBank(bankMeta());
  const write = storage.setItem;
  const spy = vi.spyOn(storage, "setItem").mockImplementation((key, value) => {
    if (key === RECORDS_KEY && JSON.parse(value).events.at(-1).type === "reveal")
      throw new Error("Storage unavailable");
    write(key, value);
  });
  await expect(game.endAttempt("reveal")).rejects.toThrow("Could not save bank progress");
  expect(game.answerShown).toBe(false);
  await expect(game.endAttempt("give_up")).rejects.toThrow("retry the previous action");

  spy.mockRestore();
  expect(await game.endAttempt("reveal")).toBe(true);
  expect(records(storage).events.filter((event) => event.type === "reveal")).toHaveLength(1);
});

const daily = { dateStr: "2026-12-10", difficulty: "easy" };

it.each(actions)(
  "%s clears a legacy Daily save and keeps its solved history empty",
  async (action) => {
    const { game } = setup();
    game.load(DEMO_PUZZLE, daily);
    game.fill(0, 3);
    expect(get(puzzleProgress)[daily.dateStr]?.easy).toBeDefined();
    expect(await game.endAttempt(action)).toBe(true);
    game.flushProgress(true);
    expect(get(puzzleProgress)).toEqual({});
    expect(get(solvedPuzzles)).toEqual({});
    expect(get(done)).toBe(false);
  }
);

it.each(actions)("%s resets Custom and current Daily attempts to unplayed", async (action) => {
  for (const label of ["Custom puzzle", "2026-12-10 · Hard"]) {
    const { game, storage, options } = setup();
    await game.startCustom(DEMO_PUZZLE, undefined, label);
    game.fill(0, 3);
    await game.flushProgress(true);
    const recorder = createCustomRecorder(options);
    expect(await recorder.list()).toHaveLength(1);
    expect(await game.endAttempt(action)).toBe(true);
    await game.flushProgress(true);
    expect(await recorder.list()).toEqual([]);
    expect(await recorder.all()).toMatchObject([
      { label, completed: false, unplayed: true, elapsed: 0 },
    ]);
    expect(storage.getItem(RECORDS_KEY)).toBeNull();
    expect(get(solvedPuzzles)).toEqual({});
    expect(get(done)).toBe(false);
  }
});
