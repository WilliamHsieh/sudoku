import { expect, test } from "vitest";
import { checkCoordinates } from "./check-coordinates.js";

test("rejects inline rNcN formatters copied from older hint engines", () => {
  const fixture = `const coordinate = (cell) => \`r\${Math.floor(cell / 9) + 1}c\${(cell % 9) + 1}\`;
const label = (c) => \`r\${rowOf(c) + 1}c\${colOf(c) + 1}\`;
`;

  expect(checkCoordinates(fixture)).toEqual([
    "1: format cell coordinates with coordinate() from src/game/board.js",
    "2: format cell coordinates with coordinate() from src/game/board.js",
  ]);
});

test("allows the shared helper, literals, and unrelated row/column math", () => {
  const fixture = `import { coordinate } from "../game/board.js";
expect(coordinate(0)).toBe("r1c1");
const row = Math.floor(cell / 9) + 1;
`;

  expect(checkCoordinates(fixture)).toEqual([]);
});
