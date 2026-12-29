import { test, expect } from "@playwright/test";
import { cell, openBoard, switchNotesMode } from "./helpers.js";
import { touchDriver } from "./touch.js";

for (const mode of ["Manual", "Auto"]) {
  test("an off-key hold keeps separated contacts in one undo (" + mode + ")", async ({ page }) => {
    await openBoard(page);
    if (mode === "Manual") await switchNotesMode(page, "Manual");
    const t = await touchDriver(page);
    await t.tap(page.locator('.key[data-d="5"]'));
    const anchor = { ...(await t.center(cell(page, 41))), id: 1 };
    const first = { ...(await t.center(cell(page, 42))), id: 2 };
    const second = { ...(await t.center(cell(page, 44))), id: 2 };
    const beforeFirst = await cell(page, 42).getAttribute("data-notes");
    const beforeGap = await cell(page, 43).getAttribute("data-notes");
    const beforeSecond = await cell(page, 44).getAttribute("data-notes");
    await t.contacts("touchStart", [anchor]);
    await page.waitForTimeout(300);
    await t.contacts("touchStart", [anchor, first]);
    await t.contacts("touchEnd", [first]);
    await t.contacts("touchStart", [anchor, second]);
    await t.contacts("touchEnd", [second]);
    await expect(page.locator("#undo")).toBeDisabled();
    await expect(cell(page, 41)).toHaveAttribute("data-value", "1");
    await expect(cell(page, 43)).toHaveAttribute("data-notes", beforeGap);
    await expect(cell(page, 42)).toHaveAttribute("data-notes", mode === "Manual" ? "5" : "78");
    await expect(cell(page, 44)).toHaveAttribute("data-notes", mode === "Manual" ? "5" : "8");
    await t.contacts("touchEnd", [anchor]);
    await expect(page.locator("#undo")).toBeEnabled();
    await page.locator("#undo").click();
    await expect(cell(page, 42)).toHaveAttribute("data-notes", beforeFirst);
    await expect(cell(page, 44)).toHaveAttribute("data-notes", beforeSecond);
  });
}

test("an off-key stroke retraces continuously, and cancellation discards its draft", async ({
  page,
}) => {
  await openBoard(page);
  await switchNotesMode(page, "Manual");
  const t = await touchDriver(page);
  await t.tap(page.locator('.key[data-d="5"]'));
  const anchor = { ...(await t.center(cell(page, 41))), id: 1 };
  const a = { ...(await t.center(cell(page, 42))), id: 2 };
  const b = { ...(await t.center(cell(page, 43))), id: 2 };
  const c = { ...(await t.center(cell(page, 44))), id: 2 };
  await t.contacts("touchStart", [anchor]);
  await page.waitForTimeout(300);
  await t.contacts("touchStart", [anchor, a]);
  await t.contacts("touchMove", [anchor, c]);
  for (const i of [42, 43, 44]) await expect(cell(page, i)).toHaveAttribute("data-notes", "5");
  await t.contacts("touchMove", [anchor, b]);
  await expect(cell(page, 44)).toHaveAttribute("data-notes", "");
  await t.cancel();
  for (const i of [42, 43, 44]) await expect(cell(page, i)).toHaveAttribute("data-notes", "");
  await expect(page.locator("#undo")).toBeDisabled();
});

test("a premature or solitary hold does not paint; a later hold can paint and remove", async ({
  page,
}) => {
  await openBoard(page);
  await switchNotesMode(page, "Manual");
  const t = await touchDriver(page);
  const anchor = { ...(await t.center(cell(page, 41))), id: 1 };
  const a = { ...(await t.center(cell(page, 42))), id: 2 };
  await t.contacts("touchStart", [anchor]);
  await page.waitForTimeout(300);
  await t.contacts("touchStart", [anchor, a]);
  await t.contacts("touchEnd", [a]);
  await t.contacts("touchEnd", [anchor]);
  await expect(cell(page, 42)).toHaveAttribute("data-notes", "");
  await expect(page.locator("#undo")).toBeDisabled();
  await t.tap(page.locator('.key[data-d="5"]'));
  await t.contacts("touchStart", [anchor]);
  await t.cancel();
  await t.contacts("touchStart", [anchor]);
  await t.contacts("touchStart", [anchor, a]);
  await t.contacts("touchEnd", [a]);
  await page.waitForTimeout(300);
  await t.contacts("touchEnd", [anchor]);
  await expect(cell(page, 42)).toHaveAttribute("data-notes", "");
  await expect(page.locator("#undo")).toBeDisabled();
  for (const expected of ["5", ""]) {
    await t.contacts("touchStart", [anchor]);
    await page.waitForTimeout(300);
    await t.contacts("touchStart", [anchor, a]);
    await t.contacts("touchEnd", [a]);
    await t.contacts("touchEnd", [anchor]);
    await expect(cell(page, 42)).toHaveAttribute("data-notes", expected);
  }
});

test("open play space can anchor a stroke without changing ordinary filled-cell taps", async ({
  page,
}) => {
  await openBoard(page);
  await switchNotesMode(page, "Manual");
  const t = await touchDriver(page);
  await t.tap(cell(page, 41));
  await expect(page.locator("#keypad")).toHaveAttribute("data-shown", "1");
  await t.tap(page.locator('.key[data-d="5"]'));
  await expect(page.locator("#keypad")).toHaveAttribute("data-shown", "5");
  await t.tap(cell(page, 42));
  const board = await page.locator(".board").boundingBox();
  const anchor = { x: board.x + board.width / 2, y: board.y + board.height + 5, id: 1 };
  const target = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.className,
    anchor
  );
  expect(target).toContain("play");
  const a = { ...(await t.center(cell(page, 42))), id: 2 };
  await t.contacts("touchStart", [anchor]);
  await page.waitForTimeout(300);
  await t.contacts("touchStart", [anchor, a]);
  await t.contacts("touchEnd", [a]);
  await t.contacts("touchEnd", [anchor]);
  await expect(cell(page, 42)).toHaveAttribute("data-notes", "5");
  await expect(cell(page, 41)).toHaveAttribute("data-value", "1");
});

test("only the holding finger commits and a lingering marker cannot continue", async ({ page }) => {
  await openBoard(page);
  await switchNotesMode(page, "Manual");
  const t = await touchDriver(page);
  await t.tap(page.locator('.key[data-d="5"]'));
  const anchor = { ...(await t.center(cell(page, 41))), id: 1 };
  const marker = { ...(await t.center(cell(page, 42))), id: 2 };
  const extra = { ...(await t.center(cell(page, 44))), id: 3 };
  await t.contacts("touchStart", [anchor]);
  await page.waitForTimeout(300);
  await t.contacts("touchStart", [anchor, marker]);
  await t.contacts("touchStart", [anchor, marker, extra]);
  await expect(cell(page, 42)).toHaveAttribute("data-notes", "5");
  await expect(cell(page, 44)).toHaveAttribute("data-notes", "");
  await expect(page.locator("#undo")).toBeDisabled();
  await t.contacts("touchEnd", [anchor]);
  await expect(page.locator("#undo")).toBeEnabled();
  await t.contacts("touchMove", [{ ...marker, x: extra.x, y: extra.y }, extra]);
  await t.contacts("touchEnd", []);
  await expect(cell(page, 44)).toHaveAttribute("data-notes", "");
  await page.locator("#undo").click();
  await expect(cell(page, 42)).toHaveAttribute("data-notes", "");
});
