import { lesson, unitName } from "./engine-observations.js";
// Clean-room bounded patterns. Deductions are relative to the supplied candidate
// model: player-owned Auto candidates or board-certified Tidy candidates.
import { PEERS, bit, maskDigits, popcount, rowOf, colOf, boxOf } from "../game/board.js";

export const CHAIN_TECHNIQUES = Object.freeze([
  "chute-remote-pair",
  "xy-wing",
  "w-wing",
  "simple-colouring",
  "xyz-wing",
]);
const cells = Array.from({ length: 81 }, (_, i) => i);
const units = [rowOf, colOf, boxOf].flatMap((f) =>
  Array.from({ length: 9 }, (_, i) => cells.filter((c) => f(c) === i))
);
const sees = (a, b) => PEERS[a].includes(b);
const label = (c) => `r${rowOf(c) + 1}c${colOf(c) + 1}`;
const labels = (cs) => cs.map(label).join("、");
const result = (techniqueId, premiseCells, eliminations, teaching) => ({
  techniqueId,
  premiseCells: [...new Set(premiseCells)],
  placements: [],
  eliminations,
  teaching,
  reason: teaching.reasoning.join("\n"),
});
const effects = (masks, targets, digits) =>
  targets.flatMap((cell) =>
    digits.filter((digit) => masks[cell] & bit(digit)).map((digit) => ({ cell, digit }))
  );

function wings(masks, xyz, effectMasks) {
  const id = xyz ? "xyz-wing" : "xy-wing";
  for (const p of cells) {
    if (popcount(masks[p]) !== (xyz ? 3 : 2)) continue;
    const wings = PEERS[p].filter(
      (c) =>
        popcount(masks[c]) === 2 &&
        (xyz ? (masks[c] & masks[p]) === masks[c] : popcount(masks[c] & masks[p]) === 1)
    );
    for (let i = 0; i < wings.length; i++)
      for (let j = i + 1; j < wings.length; j++) {
        const a = wings[i],
          b = wings[j];
        const common = masks[a] & masks[b];
        if (popcount(common) !== 1 || popcount(masks[a] | masks[b] | masks[p]) !== 3) continue;
        if (xyz ? (masks[a] | masks[b]) !== masks[p] : (common & masks[p]) !== 0) continue;
        const d = maskDigits(common)[0];
        const targets = cells.filter(
          (c) => c !== p && c !== a && c !== b && sees(c, a) && sees(c, b) && (!xyz || sees(c, p))
        );
        const out = effects(effectMasks, targets, [d]);
        if (out.length)
          return result(
            id,
            [p, a, b],
            out,
            lesson(
              `觀察${xyz ? "三候選" : ""}樞紐 ${label(p)} 與兩翼 ${labels([a, b])}`,
              `${label(p)} 同時看見兩翼。${[p, a, b].map((c) => `${label(c)} 只剩 ${maskDigits(masks[c]).join("、")}`).join("，")}。`,
              xyz ? `樞紐與兩翼至少有一格必填 ${d}` : `樞紐無論填哪一數，兩翼之一必出現 ${d}`,
              xyz
                ? `若 ${label(p)} 填 ${d}，三格中就已有 ${d}。若 ${label(p)} 填另外兩數之一，對應翼格就被迫填 ${d}。`
                : `若 ${label(p)} 填 ${maskDigits(masks[a] & ~bit(d))[0]}，會迫使 ${label(a)} 填 ${d}。填另一數則迫使 ${label(b)} 填 ${d}。因此兩翼至少有一格是 ${d}。`,
              `同時看見 ${labels(xyz ? [p, a, b] : [a, b])} 的格子都不能填 ${d}。`
            )
          );
      }
  }
  return null;
}

function wWing(masks, effectMasks) {
  const pairs = cells.filter((c) => popcount(masks[c]) === 2);
  for (let i = 0; i < pairs.length; i++)
    for (let j = i + 1; j < pairs.length; j++) {
      const a = pairs[i],
        b = pairs[j];
      if (masks[a] !== masks[b] || sees(a, b)) continue;
      for (const d of maskDigits(masks[a]))
        for (const unit of units) {
          const link = unit.filter((c) => masks[c] & bit(d));
          if (link.length !== 2 || link.includes(a) || link.includes(b)) continue;
          const [u, v] = link;
          if (!((sees(a, u) && sees(b, v)) || (sees(a, v) && sees(b, u)))) continue;
          const other = maskDigits(masks[a] & ~bit(d))[0];
          const out = effects(
            effectMasks,
            cells.filter((c) => c !== a && c !== b && sees(c, a) && sees(c, b)),
            [other]
          );
          if (out.length)
            return result(
              "w-wing",
              [a, b, u, v],
              out,
              lesson(
                "找出兩個相同雙候選格與連結",
                `${labels([a, b])} 都只剩 ${maskDigits(masks[a]).join("、")}。在${unitName(unit)}中，${d} 只剩 ${labels(link)} 兩個位置，兩端各看見一個位置。`,
                `兩端不能同時填 ${d}`,
                `若 ${labels([a, b])} 都填 ${d}，會同時擋住 ${labels(link)}，讓${unitName(unit)}無處可放 ${d}。因此兩端至少有一格必須填 ${other}。`,
                `同時看見 ${labels([a, b])} 的格子都不能填 ${other}。`
              )
            );
        }
    }
  return null;
}

// Canonical single/double elimination, not arbitrary remote-pair chains. See definition:
// https://www.sudokuwiki.org/Print_Chute_Remote_Pairs
function chuteRemotePair(values, masks, effectMasks) {
  const pairs = cells.filter((c) => popcount(masks[c]) === 2);
  for (const lineOf of [rowOf, colOf]) {
    for (let i = 0; i < pairs.length; i++)
      for (let j = i + 1; j < pairs.length; j++) {
        const a = pairs[i],
          b = pairs[j];
        const la = lineOf(a),
          lb = lineOf(b);
        if (
          masks[a] !== masks[b] ||
          la === lb ||
          Math.floor(la / 3) !== Math.floor(lb / 3) ||
          boxOf(a) === boxOf(b)
        )
          continue;
        const chute = cells.filter((c) => Math.floor(lineOf(c) / 3) === Math.floor(la / 3));
        const bridge = chute.filter((c) => boxOf(c) !== boxOf(a) && boxOf(c) !== boxOf(b));
        const ds = maskDigits(masks[a]);
        const excluded = ds.filter(
          (d) =>
            !bridge.some((c) => values[c] === d) &&
            !bridge.some((c) => lineOf(c) !== la && lineOf(c) !== lb && masks[c] & bit(d)) &&
            bridge.some((c) => lineOf(c) === la && masks[c] & bit(d)) &&
            bridge.some((c) => lineOf(c) === lb && masks[c] & bit(d))
        );
        // If both endpoints were x, the bridge box would have no x. Thus at
        // least one endpoint is y, and a common peer cannot be y.
        const removed = excluded.map((d) => ds.find((other) => other !== d));
        const out = effects(
          effectMasks,
          cells.filter(
            (c) =>
              c !== a &&
              c !== b &&
              ((sees(c, a) && sees(c, b)) ||
                (excluded.length === 2 &&
                  !bridge.includes(c) &&
                  (lineOf(c) === la || lineOf(c) === lb)))
          ),
          removed
        );
        if (out.length)
          return result(
            "chute-remote-pair",
            [a, b, ...bridge],
            out,
            lesson(
              `找出同一${lineOf === rowOf ? "橫帶" : "直帶"}中的相同雙候選格`,
              `${labels([a, b])} 都只剩 ${ds.join("、")}，位於不同宮與不同${lineOf === rowOf ? "橫列" : "直行"}。`,
              `第三宮使兩端不能同時填 ${excluded.join(" 或 ")}`,
              `第三宮（${labels(bridge)}）的 ${excluded.join("、")} 只落在兩端所在的線。` +
                excluded
                  .map(
                    (d) =>
                      `兩端不能同時填 ${d}，否則第三宮將無處填 ${d}；所以至少一端填 ${ds.find((other) => other !== d)}，共同可見格不能填 ${ds.find((other) => other !== d)}。`
                  )
                  .join("") +
                (excluded.length === 2
                  ? "兩端必須各填一個不同的數字。此外，兩端所在的線在第三宮以外，其他格也不能填這兩數：對任何一數，若本端不是它，另一端就是它，第三宮便必須在本端這一線填它。"
                  : ""),
              `刪除 ${labels([...new Set(out.map((e) => e.cell))])} 中受限制的候選數 ${removed.join("、")}。`
            )
          );
      }
  }
  return null;
}

function colouring(masks, effectMasks) {
  for (let d = 1; d <= 9; d++) {
    const adjacency = Array.from({ length: 81 }, () => new Set());
    for (const unit of units) {
      const link = unit.filter((c) => masks[c] & bit(d));
      if (link.length === 2) {
        adjacency[link[0]].add(link[1]);
        adjacency[link[1]].add(link[0]);
      }
    }
    const visited = new Set();
    for (const start of cells) {
      if (!adjacency[start].size || visited.has(start)) continue;
      const color = new Map([[start, 0]]),
        queue = [start];
      visited.add(start);
      let invalid = false;
      for (let k = 0; k < queue.length; k++) {
        const c = queue[k];
        for (const n of adjacency[c]) {
          if (color.has(n)) {
            if (color.get(n) === color.get(c)) invalid = true;
          } else {
            color.set(n, 1 - color.get(c));
            queue.push(n);
            visited.add(n);
          }
        }
      }
      if (invalid) continue; // Inconsistent input is never a usable proof.
      const groups = [
        queue.filter((c) => color.get(c) === 0),
        queue.filter((c) => color.get(c) === 1),
      ];
      const conflicts = groups.map((g) => g.some((c, i) => g.slice(i + 1).some((n) => sees(c, n))));
      if (conflicts[0] && conflicts[1]) continue;
      const colourLesson = (title, reason, conclusion) =>
        lesson(
          `追蹤 ${d} 的二選一強連結`,
          `在多個區域中，${d} 都只剩兩個位置。沿著連結交替標色，A 組是 ${labels(groups[0])}，B 組是 ${labels(groups[1])}。`,
          title,
          `每對相連的格子中恰好一格填 ${d}，所以一組全填 ${d}，另一組都不填。${reason}`,
          conclusion
        );
      for (let shade = 0; shade < 2; shade++)
        if (conflicts[shade]) {
          const out = effects(effectMasks, groups[shade], [d]);
          if (!out.length) continue;
          return result(
            "simple-colouring",
            queue,
            out,
            colourLesson(
              "同組有兩格互相看見，整組都不成立",
              `${labels(groups[shade])} 中有兩格互相看見，不能同時填 ${d}。`,
              `刪除 ${shade ? "B" : "A"} 組所有格的候選數 ${d}。`
            )
          );
        }
      const targets = cells.filter(
        (c) => !color.has(c) && groups.every((g) => g.some((n) => sees(c, n)))
      );
      const out = effects(effectMasks, targets, [d]);
      if (out.length)
        return result(
          "simple-colouring",
          queue,
          out,
          colourLesson(
            "目標格同時看見兩組",
            `不論哪組填 ${d}，目標格都會與其中一格衝突。`,
            `刪除同時看見兩組的格子中的候選數 ${d}。`
          )
        );
    }
  }
  return null;
}

/** Find one exact pattern. Inputs must contain a complete candidate model.
 * @param {number[]} values @param {number[]} masks @param {string} techniqueId
 * @param {number[]} [effectMasks] candidates currently visible to the player
 */
export function detectChain(values, masks, techniqueId, effectMasks = masks) {
  if (
    !Array.isArray(values) ||
    values.length !== 81 ||
    !Array.isArray(masks) ||
    masks.length !== 81
  )
    throw new TypeError("Expected 81 values and candidate masks");
  effectMasks = masks.map((mask, cell) => mask & effectMasks[cell]);
  switch (techniqueId) {
    case "xy-wing":
      return wings(masks, false, effectMasks);
    case "xyz-wing":
      return wings(masks, true, effectMasks);
    case "w-wing":
      return wWing(masks, effectMasks);
    case "chute-remote-pair":
      return chuteRemotePair(values, masks, effectMasks);
    case "simple-colouring":
      return colouring(masks, effectMasks);
    default:
      return null;
  }
}
