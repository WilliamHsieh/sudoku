import { expect, it } from "vitest";
import { atEdge, direction, completesBack } from "./swipe-back.js";

it("limits the edge to the first 20 CSS pixels below 600px", () => {
  expect(atEdge(0, 320)).toBe(true);
  expect(atEdge(20, 599)).toBe(true);
  expect(atEdge(20.1, 390)).toBe(false);
  expect(atEdge(0, 600)).toBe(false);
});

it("allows tap jitter and rejects left, vertical and diagonal intent", () => {
  expect(direction(8, -8)).toBe("pending");
  expect(direction(-10, 0)).toBe("reject");
  expect(direction(0, 10)).toBe("reject");
  expect(direction(14, -10)).toBe("reject");
  expect(direction(15, 10)).toBe("back");
});

it("commits at half the viewport measured from the starting point", () => {
  expect(completesBack(194, 390)).toBe(false);
  expect(completesBack(195, 390)).toBe(true);
  expect(completesBack(160, 320)).toBe(true);
});
