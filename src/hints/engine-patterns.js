import { lesson, unitName, subsetLesson, lockedLesson } from "./engine-observations.js";
// Clean-room direct Sudoku patterns. Deductions are relative to the supplied candidate model.
import { ALL_DIGITS, bit, maskDigits, popcount, rowOf, colOf, boxOf } from "../game/board.js";

/** @typedef {{cell:number,digit:number}} Candidate */
/** @typedef {{techniqueId:string,premiseCells:number[],placements:Candidate[],eliminations:Candidate[],reason:string,teaching:import("./proof-verifier.js").Teaching}} Pattern */

export const PATTERN_TECHNIQUES = Object.freeze([
  "full-house",
  "naked-single",
  "hidden-single",
  "naked-pair",
  "hidden-pair",
  "pointing",
  "box-line",
  "naked-triple",
  "hidden-triple",
  "x-wing",
  "naked-quad",
  "hidden-quad",
  "swordfish",
  "jellyfish",
  "finned-x-wing",
  "finned-swordfish",
]);
const IDS = new Set(PATTERN_TECHNIQUES);
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const INDEXES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
export const PATTERN_UNITS = Object.freeze(
  [
    ...INDEXES.map((r) => INDEXES.map((c) => r * 9 + c)),
    ...INDEXES.map((c) => INDEXES.map((r) => r * 9 + c)),
    ...INDEXES.map((b) =>
      INDEXES.map((k) => Math.floor(b / 3) * 27 + (b % 3) * 3 + Math.floor(k / 3) * 9 + (k % 3))
    ),
  ].map((u) => Object.freeze(u))
);
/** @param {number[]} items @param {number} n @returns {number[][]} */
function combinations(items, n) {
  /** @type {number[][]} */ const out = [];
  /** @param {number} start @param {number[]} selected */
  function visit(start, selected) {
    if (selected.length === n) {
      out.push(selected);
      return;
    }
    for (let i = start; i <= items.length - n + selected.length; i++)
      visit(i + 1, [...selected, items[i]]);
  }
  visit(0, []);
  return out;
}
/** @param {number[]} cells */
const coordinates = (cells) => cells.map((c) => `r${rowOf(c) + 1}c${colOf(c) + 1}`).join("、");
/** @param {string} id @param {number[]} premises @param {Candidate[]} placements @param {Candidate[]} eliminations @param {import("./proof-verifier.js").Teaching} teaching @returns {Pattern} */
const result = (id, premises, placements, eliminations, teaching) => ({
  techniqueId: id,
  premiseCells: [...new Set(premises)].sort((a, b) => a - b),
  placements,
  eliminations,
  teaching,
  reason: teaching.reasoning.join("\n"),
});
/** @param {readonly number[]} masks @param {readonly number[]} cells @param {number} digits @returns {Candidate[]} */
const removals = (masks, cells, digits) =>
  cells.flatMap((cell) => maskDigits(masks[cell] & digits).map((digit) => ({ cell, digit })));

/**
 * Search one exact named pattern. Visibility filters effects, never its logical premises.
 * Assumes a consistent candidate model; returns only effective steps.
 * @param {readonly number[]} values @param {readonly number[]} masks @param {string} techniqueId
 * @param {readonly number[]} [effectMasks] candidates currently visible to the player
 * @returns {Pattern|null}
 */
export function detectPattern(values, masks, techniqueId, effectMasks = masks) {
  if (!IDS.has(techniqueId)) throw new Error(`Unknown direct pattern: ${techniqueId}`);
  if (
    values.length !== 81 ||
    masks.length !== 81 ||
    values.some((v) => !Number.isInteger(v) || v < 0 || v > 9) ||
    masks.some(
      (m, i) =>
        !Number.isInteger(m) || m < 0 || (m & ~ALL_DIGITS) !== 0 || (values[i] !== 0 && m !== 0)
    )
  )
    throw new Error("Invalid candidate board");
  effectMasks = masks.map((mask, cell) => mask & effectMasks[cell]);
  const id = techniqueId;
  if (id === "naked-single") {
    const cell = masks.findIndex((m) => popcount(m) === 1);
    if (cell >= 0) {
      const digit = maskDigits(masks[cell])[0];
      return result(
        id,
        [cell],
        [{ cell, digit }],
        [],
        lesson(
          `看看 ${coordinates([cell])} 還有哪些候選數`,
          `排除同橫列、同直行與同宮已出現的數字後，${coordinates([cell])} 只剩一個候選數。`,
          "這格只剩唯一候選數",
          `根據目前的候選數，${coordinates([cell])} 已排除 1 到 9 的其他 8 個數字，只剩 ${digit} 可填。`,
          `${coordinates([cell])} 填入 ${digit}`
        )
      );
    }
  }
  if (id === "full-house" || id === "hidden-single") {
    for (const unit of PATTERN_UNITS) {
      const empty = unit.filter((c) => !values[c]);
      if (id === "full-house") {
        if (empty.length !== 1) continue;
        const missing = DIGITS.filter((d) => !unit.some((c) => values[c] === d));
        if (missing.length === 1 && masks[empty[0]] & bit(missing[0]))
          return result(
            id,
            [...unit],
            [{ cell: empty[0], digit: missing[0] }],
            [],
            lesson(
              `找出${unitName(unit)}缺少的數字`,
              `${unitName(unit)}已填滿 8 格，只剩 ${coordinates(empty)} 一格空白。`,
              "同一區域的最後一個數字",
              `${unitName(unit)}必須包含 1 到 9 各一次，目前只缺 ${missing[0]}，因此 ${coordinates(empty)} 只能填 ${missing[0]}。`,
              `${coordinates(empty)} 填入 ${missing[0]}`
            )
          );
      } else
        for (const digit of DIGITS) {
          if (unit.some((c) => values[c] === digit)) continue;
          const spots = empty.filter((c) => masks[c] & bit(digit));
          if (spots.length === 1)
            return result(
              id,
              [...unit],
              [{ cell: spots[0], digit }],
              [],
              lesson(
                `找出${unitName(unit)}中 ${digit} 的位置`,
                `${unitName(unit)}還有 ${empty.length} 格空白，但候選數 ${digit} 只出現在其中一格。`,
                `${unitName(unit)}只有這一格能填 ${digit}`,
                `雖然 ${coordinates(spots)} 還有其他候選數，但整個${unitName(unit)}裡只有 ${coordinates(spots)} 能放 ${digit}，因此 ${digit} 必須填在這裡。`,
                `${coordinates(spots)} 填入 ${digit}`
              )
            );
        }
    }
  }
  const size = id.endsWith("pair") ? 2 : id.endsWith("triple") ? 3 : id.endsWith("quad") ? 4 : 0;
  if (size && (id.startsWith("naked-") || id.startsWith("hidden-"))) {
    for (const unit of PATTERN_UNITS) {
      const empty = unit.filter((c) => !values[c]);
      if (id.startsWith("naked-")) {
        for (const cells of combinations(
          empty.filter((c) => popcount(masks[c]) >= 2 && popcount(masks[c]) <= size),
          size
        )) {
          const union = cells.reduce((m, c) => m | masks[c], 0);
          if (popcount(union) !== size) continue;
          const eliminated = removals(
            effectMasks,
            empty.filter((c) => !cells.includes(c)),
            union
          );
          if (eliminated.length)
            return result(
              id,
              cells,
              [],
              eliminated,
              subsetLesson(unit, cells, maskDigits(union), false)
            );
        }
      } else {
        const available = DIGITS.filter(
          (d) => !unit.some((c) => values[c] === d) && empty.some((c) => masks[c] & bit(d))
        );
        for (const digits of combinations(available, size)) {
          const selectedMask = digits.reduce((m, d) => m | bit(d), 0);
          const cells = empty.filter((c) => masks[c] & selectedMask);
          if (cells.length !== size) continue;
          const eliminated = removals(effectMasks, cells, ALL_DIGITS & ~selectedMask);
          if (eliminated.length)
            return result(id, [...unit], [], eliminated, subsetLesson(unit, cells, digits, true));
        }
      }
    }
  }
  if (id === "pointing" || id === "box-line") {
    const sources = id === "pointing" ? PATTERN_UNITS.slice(18) : PATTERN_UNITS.slice(0, 18);
    for (const unit of sources)
      for (const digit of DIGITS) {
        const cells = unit.filter((c) => masks[c] & bit(digit));
        if (cells.length < 2) continue;
        const targets =
          id === "pointing"
            ? [PATTERN_UNITS[rowOf(cells[0])], PATTERN_UNITS[9 + colOf(cells[0])]]
            : [PATTERN_UNITS[18 + boxOf(cells[0])]];
        for (const target of targets) {
          if (!cells.every((c) => target.includes(c))) continue;
          const eliminated = removals(
            effectMasks,
            target.filter((c) => !unit.includes(c)),
            bit(digit)
          );
          if (eliminated.length)
            return result(
              id,
              [...unit],
              [],
              eliminated,
              lockedLesson(unit, target, cells, digit, id === "pointing")
            );
        }
      }
  }
  const fishSize =
    id === "x-wing" || id === "finned-x-wing"
      ? 2
      : id === "swordfish" || id === "finned-swordfish"
        ? 3
        : id === "jellyfish"
          ? 4
          : 0;
  if (fishSize) return fish(masks, id, fishSize, id.startsWith("finned-"), effectMasks);
  return null;
}

/** @param {readonly number[]} masks @param {string} id @param {number} n @param {boolean} finned @param {readonly number[]} effectMasks @returns {Pattern|null} */
function fish(masks, id, n, finned, effectMasks) {
  for (const digit of DIGITS)
    for (const transposed of [false, true]) {
      /** @param {number} base @param {number} cover */
      const cellAt = (base, cover) => (transposed ? cover * 9 + base : base * 9 + cover);
      const spots = INDEXES.map((b) => INDEXES.filter((c) => masks[cellAt(b, c)] & bit(digit)));
      const eligible = INDEXES.filter(
        (b) => spots[b].length >= 2 && (finned || spots[b].length <= n)
      );
      for (const bases of combinations(eligible, n)) {
        const union = [...new Set(bases.flatMap((b) => spots[b]))];
        if ((!finned && union.length !== n) || (finned && union.length <= n)) continue;
        const coverChoices = finned ? combinations(union, n) : [union];
        for (const covers of coverChoices) {
          const core = bases.flatMap((b) =>
            spots[b].filter((c) => covers.includes(c)).map((c) => cellAt(b, c))
          );
          // Every base and cover has at least two core positions: excludes sashimi
          // and reduced/degenerated fish from these exact technique labels.
          if (
            bases.some((b) => covers.filter((c) => masks[cellAt(b, c)] & bit(digit)).length < 2) ||
            covers.some((c) => bases.filter((b) => masks[cellAt(b, c)] & bit(digit)).length < 2)
          )
            continue;
          const fins = bases.flatMap((b) =>
            spots[b].filter((c) => !covers.includes(c)).map((c) => cellAt(b, c))
          );
          if (finned && (!fins.length || fins.some((c) => boxOf(c) !== boxOf(fins[0])))) continue;
          const targets = INDEXES.filter((b) => !bases.includes(b))
            .flatMap((b) => covers.map((c) => cellAt(b, c)))
            .filter((c) => !finned || boxOf(c) === boxOf(fins[0]));
          const eliminated = removals(effectMasks, targets, bit(digit));
          if (!eliminated.length) continue;
          const baseName = transposed ? "直行" : "橫列";
          const coverName = transposed ? "橫列" : "直行";
          const baseLines = `第 ${bases.map((b) => b + 1).join("、")} ${baseName}`;
          const coverLines = `第 ${covers.map((c) => c + 1).join("、")} ${coverName}`;
          const count = ["", "", "兩", "三", "四"][n];
          const pattern = n === 2 ? "X-Wing" : "Swordfish";
          if (!finned)
            return result(
              id,
              core,
              [],
              eliminated,
              lesson(
                `比較${count}條${baseName}上 ${digit} 的位置`,
                `候選數 ${digit} 在${baseLines}只出現在 ${coordinates(core)}，全部落在${coverLines}。`,
                `${count}條${baseName}的 ${digit} 鎖住這${count}條${coverName}`,
                `${baseLines}各需一個 ${digit}，且同一${coverName}不能重複。${n === 2 ? "無論落在哪一組對角，" : ""}這${count}個 ${digit} 必須分別占住${coverLines}，因此這${count}條${coverName}上的其他格都不能再填 ${digit}。`,
                `刪除${coverLines}上其餘格的候選數 ${digit}。`
              )
            );
          const targetCells = coordinates(eliminated.map((e) => e.cell));
          const targetLines = `第 ${[...new Set(eliminated.map(({ cell }) => (transposed ? rowOf(cell) : colOf(cell)) + 1))].sort((a, b) => a - b).join("、")} ${coverName}`;
          const finTrue =
            fins.length === 1
              ? `${coordinates(fins)} 填入 ${digit}`
              : `${coordinates(fins)} 中至少一格填入 ${digit}`;
          const finsFalse =
            fins.length === 1
              ? `${coordinates(fins)} 不填 ${digit}`
              : `${coordinates(fins)} 都不填 ${digit}`;
          const targetNoun = eliminated.length === 1 ? "這個目標格" : "這些目標格";
          const requirement = `${baseLines}都還沒填入 ${digit}，而每個${baseName}都必須有一個 ${digit}。這些${baseName}的 ${digit} 可能位置全部位於${coverLines}。`;
          const counting = `同一${coverName}不能有兩個 ${digit}，所以這 ${n} 個 ${digit} 必須分別占用這 ${n} 個${coverName}。也就是說，這些${coverName}中的 ${digit} 都在${baseLines}內。${targetCells} 位於${targetLines}，卻不在${baseLines}內，因此不能再填 ${digit}。`;
          const paragraphs = [
            `候選數 ${digit} 在${baseLines}除了位於${coverLines}的 ${coordinates(core)}，還有同宮內的鰭格 ${coordinates(fins)}。`,
            `情況一：若 ${finTrue}，${targetCells} 與鰭在同一宮；同一宮不能有兩個 ${digit}，所以${targetNoun}不能填 ${digit}。`,
            `情況二：若 ${finsFalse}，${requirement}`,
            counting,
            `兩種情況下，${targetCells} ${eliminated.length === 1 ? "" : "都"}不能是 ${digit}，因此可刪除候選數 ${digit}。`,
          ];
          return result(
            id,
            [...core, ...fins],
            [],
            eliminated,
            lesson(
              `找出近似 ${pattern} 與多出的鰭（Fin）`,
              paragraphs[0],
              `分兩種情況討論鰭格 ${coordinates(fins)}`,
              paragraphs.join("\n"),
              `兩種情況都排除目標格的 ${digit}，可直接刪除。`
            )
          );
        }
      }
    }
  return null;
}
