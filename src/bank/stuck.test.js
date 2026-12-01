import { describe, expect, it } from "vitest";
import { openCatalog } from "./catalog.js";
import { projectRecords } from "./records.js";
import { selectDailyPuzzle, selectPuzzle } from "./select.js";
import { attempt, catalogWith, puzzle, start } from "./test-fixtures.js";

const catalog = (await openCatalog(catalogWith(Array.from({ length: 31 }, (_, i) => i + 10))))
  .catalog;
const base = { catalog, playerId: "player", seed: "stuck" };
const recovery = /** @type {const} */ (["complete", "complete", "hint", "complete", "complete"]);
/** @param {import('./types.js').Mode} mode @param {import('./types.js').Attempt[]} [records] */
const pick = (mode, records = []) => selectPuzzle({ ...base, mode, records });

/** @param {import('./types.js').Mode} mode @param {number} rating @param {number} offset
 * @param {readonly NonNullable<Parameters<typeof attempt>[2]>[]} [outcomes]
 * @param {import('./types.js').Feedback} [feedback] */
function results(
  mode,
  rating,
  offset,
  outcomes = ["give_up", "reveal", "hint", "give_up", "reveal"],
  feedback
) {
  return outcomes.map((outcome, i) =>
    attempt(offset + i, { mode, puzzle: puzzle(offset + i, rating) }, outcome, feedback)
  );
}

describe("difficulty adjustment after getting stuck", () => {
  it("lowers Hard one bucket per consumed window and keeps serving puzzles at the 1.0 floor", () => {
    /** @type {import('./types.js').Attempt[]} */
    const records = [];
    expect(pick("hard").candidateRange).toEqual({ min: 35, max: 38 });

    for (let step = 1; step <= 29; step++) {
      const rating = Math.max(10, 39 - step);
      const batch = results("hard", rating, 100 + 5 * step);
      records.push(...batch.slice(0, 4));
      expect(pick("hard", records).candidateRange.max).toBe(rating);
      records.push(batch[4]);

      const next = pick("hard", records);
      expect(next.candidateRange).toEqual({
        min: Math.max(10, 35 - step),
        max: Math.max(10, 38 - step),
      });
      expect(next.status).toBe("selected");
      expect(next.selectedRatingBucket).toBeGreaterThanOrEqual(10);
      if (step >= 4) expect(next.selectedRatingBucket).toBeLessThan(35);
      if (step >= 28) expect(next.selectedRatingBucket).toBe(10);
    }
  });

  it("restores one Hard band per fresh independent window before regular promotion resumes", () => {
    const records = [...results("hard", 38, 100), ...results("hard", 37, 105)];
    expect(pick("hard", records).candidateRange).toEqual({ min: 33, max: 36 });

    // This light Medium evidence could raise Hard via the shared promotion rule.
    records.push(...results("medium", 35, 110, recovery, "light"));
    expect(pick("hard", records).candidateRange).toEqual({ min: 33, max: 36 });

    const first = results("hard", 36, 115, recovery);
    records.push(...first.slice(0, 4));
    expect(pick("hard", records).candidateRange).toEqual({ min: 33, max: 36 });
    records.push(first[4]);
    expect(pick("hard", records).candidateRange).toEqual({ min: 34, max: 37 });

    const second = results("hard", 37, 120, recovery);
    records.push(...second.slice(0, 4));
    expect(pick("hard", records).candidateRange).toEqual({ min: 34, max: 37 });
    records.push(second[4]);
    expect(pick("hard", records).candidateRange).toEqual({ min: 35, max: 38 });
    records.push(...results("hard", 36, 125, recovery));
    expect(pick("hard", records).candidateRange).toEqual({ min: 36, max: 39 });
  });

  it("lowers and restores Medium independently while Easy keeps its give-up caution", () => {
    const records = results("medium", 29, 100);
    expect(pick("medium").candidateRange).toEqual({ min: 26, max: 29 });
    expect(pick("medium", records).candidateRange).toEqual({ min: 25, max: 28 });
    expect(pick("hard", records).candidateRange).toEqual(pick("hard").candidateRange);
    expect(pick("easy", records).candidateRange).toEqual(pick("easy").candidateRange);

    records.push(...results("medium", 28, 105, recovery));
    expect(pick("medium", records).candidateRange).toEqual({ min: 26, max: 29 });

    records.push(attempt(110, { mode: "easy", puzzle: puzzle(110, 12) }, "give_up"));
    expect(pick("easy", records).reason.codes).toContain("easy_failure_caution");
    expect(pick("easy", records).candidateRange).toEqual({ min: 10, max: 11 });
    records.push(attempt(111, { mode: "easy", puzzle: puzzle(111, 11) }, "reveal"));
    expect(pick("easy", records).candidateRange).toEqual({ min: 10, max: 12 });
  });

  it("requires four distinct stuck attempts and ignores retries, replays, and other modes", () => {
    const data = start(101, { mode: "hard", puzzle: puzzle(101, 38) });
    const end = {
      id: "end",
      attemptId: data.attemptId,
      at: 10101,
      type: /** @type {const} */ ("give_up"),
    };
    const [retried] = projectRecords({
      schema: 1,
      events: [
        { id: "start", attemptId: data.attemptId, at: 10100, type: "start", start: data },
        end,
        end,
      ],
    });
    expect(pick("hard", [retried]).candidateRange).toEqual(pick("hard").candidateRange);

    const records = [
      ...results("hard", 38, 100, ["hint"]),
      retried,
      { ...retried },
      { ...retried, attemptId: "duplicate-board" },
      ...results("hard", 38, 102, ["give_up", "reveal", "hint"]),
      attempt(105, { mode: "hard", puzzle: puzzle(105, 38), replay: true }, "give_up"),
      ...results("medium", 28, 106),
    ];
    expect(pick("hard", records).candidateRange).toEqual({ min: 35, max: 38 });
    records.push(attempt(111, { mode: "hard", puzzle: puzzle(111, 38) }, "reveal"));
    expect(pick("hard", records).candidateRange).toEqual({ min: 34, max: 37 });
  });

  it("leaves paused, closed and in-progress attempts outside the resolved window", () => {
    const open = start(102, { mode: "hard", puzzle: puzzle(102, 38) });
    const closed = start(103, { mode: "hard", puzzle: puzzle(103, 38) });
    const records = [
      ...results("hard", 38, 100, ["give_up", "reveal"]),
      ...projectRecords({
        schema: 1,
        events: [
          { id: "start", attemptId: open.attemptId, at: 10200, type: "start", start: open },
          { id: "start", attemptId: closed.attemptId, at: 10300, type: "start", start: closed },
          { id: "close", attemptId: closed.attemptId, at: 10301, type: "close" },
        ],
      }),
      ...results("hard", 38, 104, ["pause", "give_up", "reveal"]),
    ];
    expect(pick("hard", records).candidateRange).toEqual({ min: 35, max: 38 });
    records.push(attempt(107, { mode: "hard", puzzle: puzzle(107, 38) }, "hint"));
    expect(pick("hard", records).candidateRange).toEqual({ min: 34, max: 37 });
  });

  it("uses the lowest available rating when a sparse catalog has no 1.0 puzzle", async () => {
    const sparse = (await openCatalog(catalogWith([12, 34, 36]))).catalog;
    const records = results("hard", 36, 100);
    expect(selectPuzzle({ ...base, catalog: sparse, mode: "hard", records })).toMatchObject({
      status: "selected",
      candidateRange: { min: 34, max: 34 },
      selectedRatingBucket: 34,
    });
    records.push(...results("hard", 34, 105), ...results("hard", 12, 110));
    const next = selectPuzzle({ ...base, catalog: sparse, mode: "hard", records });
    expect(next.status).toBe("selected");
    expect(next.candidateRange).toEqual({ min: 10, max: 12 });
    expect(next.selectedRatingBucket).toBe(12);
  });

  it("keeps today's Daily board after the regular Hard band drops", () => {
    const date = "2026-12-01";
    const today = selectDailyPuzzle(catalog, date, "hard");
    const records = results("hard", 38, 100);
    expect(pick("hard", records).candidateRange).toEqual({ min: 34, max: 37 });
    expect(today.ratingTenths).toBeGreaterThanOrEqual(35);
    expect(selectDailyPuzzle(catalog, date, "hard").id).toBe(today.id);
  });
});
