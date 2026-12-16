import { expect, it } from "vitest";
import { createStartAbsence } from "./start-absence.js";

it("ignores focus and pageshow without a departure", () => {
  const start = createStartAbsence();
  start.returnToPage(100);
  expect(start.leftAt).toBeNull();
  expect(start.awayMs).toBeNull();
});

it("keeps the first departure and excludes save time after returning", () => {
  const start = createStartAbsence();
  start.leave(100);
  start.leave(600);
  expect(start.leftAt).toBe(100);
  start.returnToPage(1100);
  start.returnToPage(2100);
  expect(start.leftAt).toBeNull();
  expect(start.awayMs).toBe(1000);
});

it("a second departure during the save supersedes a completed absence", () => {
  const start = createStartAbsence();
  start.leave(100);
  start.returnToPage(200);
  start.leave(300);
  expect(start.leftAt).toBe(300);
  expect(start.awayMs).toBeNull();
});
