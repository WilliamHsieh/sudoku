import { rowOf, colOf, boxOf } from "../game/board.js";

/** @param {number} cell */
export const coordinate = (cell) => `r${rowOf(cell) + 1}c${colOf(cell) + 1}`;
/** @param {readonly number[]} cells */
export function unitName(cells) {
  for (const { position, name } of [
    { position: rowOf, name: "橫列" },
    { position: colOf, name: "直行" },
    { position: boxOf, name: "宮" },
  ]) {
    if (cells.every((cell) => position(cell) === position(cells[0])))
      return `第 ${position(cells[0]) + 1} ${name}`;
  }
  return "這個區域";
}

/** @param {string} observeTitle @param {string} observation @param {string} reasonTitle @param {string} reason @param {string} conclusion */
export function lesson(observeTitle, observation, reasonTitle, reason, conclusion) {
  return {
    observeTitle,
    observe: [observation],
    reasonTitle,
    reasoning: reason.split("\n"),
    conclusion: [conclusion],
  };
}

/** @param {readonly number[]} unit @param {number[]} cells @param {number[]} digits @param {boolean} hidden */
export function subsetLesson(unit, cells, digits, hidden) {
  const house = unitName(unit);
  const spots = cells.map(coordinate).join("、");
  const numbers = digits.join("、");
  const count = ["", "", "兩", "三", "四"][digits.length];
  const pair = digits.length === 2;
  if (hidden)
    return lesson(
      `找出${house}中 ${numbers} 出現的位置`,
      `在${house}內，候選數 ${numbers} 只出現在 ${spots} 這${count}格。`,
      pair ? `${digits.join(" 與 ")} 只能放在這兩格` : `這${count}個數字只能放進這${count}格`,
      `因為 ${numbers} 在${house}沒有其他位置可填，必須占滿 ${spots}，這${count}格內的其他候選數都可以刪除。`,
      `刪除 ${spots} 內除 ${numbers} 外的候選數。`
    );
  return lesson(
    `比較${house}內${count}格的候選數`,
    pair
      ? `留意 ${spots}，這兩格都只剩相同的候選數 ${numbers}。`
      : `${spots} 這${count}格的候選數合起來只有 ${numbers}，不必每格都有全部${count}個數字。`,
    pair ? `這兩格鎖住 ${digits.join(" 與 ")}` : `${count}格共占這${count}個數字`,
    `${spots} 都在${house}內，且只能從 ${numbers} 中選。這${count}格必須各填一個不同的數字，因此${house}內其他格都不能再填這${count}個數字。`,
    `刪除${house}其他格的候選數 ${numbers}。`
  );
}

/** @param {readonly number[]} unit @param {readonly number[]} target @param {number[]} cells @param {number} d @param {boolean} pointing */
export function lockedLesson(unit, target, cells, d, pointing) {
  const box = unitName(pointing ? unit : target);
  const line = unitName(pointing ? target : unit);
  const spots = cells.map(coordinate).join("、");
  return pointing
    ? lesson(
        `留意${box}內 ${d} 的排列`,
        `${box}的候選數 ${d} 只出現在 ${spots}，且全部落在${line}。`,
        `宮內的 ${d} 全在同一${line.slice(-2)}`,
        `${box}的 ${d} 一定要填在 ${spots} 其中一格，而它們都在${line}上。因此${line}在${box}以外的格子都不能再填 ${d}。`,
        `刪除${line}上宮外格的候選數 ${d}。`
      )
    : lesson(
        `留意${line}上 ${d} 的位置`,
        `${line}的候選數 ${d} 只出現在 ${spots}，全部落在${box}內。`,
        `${line}的 ${d} 鎖在${box}內`,
        `${line}必須在 ${spots} 之中填入 ${d}，代表${box}的 ${d} 已被這幾格占住。因此${box}在${line}以外的格子都不能再填 ${d}。`,
        `刪除${box}內其他格的候選數 ${d}。`
      );
}
