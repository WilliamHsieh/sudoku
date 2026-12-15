import { test, expect } from "@playwright/test";
import { cell } from "./helpers.js";
import { paintSetup } from "./paint-cases.js";

/** Whether digit 5 is shown as a candidate in cell i. */
async function has5(page, i) {
  return ((await cell(page, i).getAttribute("data-notes")) ?? "").includes("5");
}

/** @param {import("@playwright/test").Page} page @param {number[]} cells @param {boolean} present */
async function expect5(page, cells, present) {
  for (const i of cells) await expect.poll(() => has5(page, i)).toBe(present);
}

/** Move to a cell and let the pointer event settle. */
async function move(page, t, i) {
  await t.to(i);
  await page.waitForTimeout(68);
}

for (const manual of [true, false]) {
  const mode = manual ? "Manual" : "Auto";

  test(`${mode}: dragging back along the same path cancels the cells slid back out of`, async ({
    page,
  }) => {
    const t = await paintSetup(page, true, manual);
    await t.lock();
    // Manual starts empty, so a drag adds 5; Auto starts with computed 5s, so a drag removes it.
    const orig = await has5(page, 68);
    const drawn = !orig;
    await t.down(68);
    for (const i of [69, 70, 71]) await move(page, t, i);
    await expect5(page, [68, 69, 70, 71], drawn);
    await move(page, t, 70);
    await expect5(page, [68, 69, 70], drawn);
    await expect5(page, [71], orig);
    await move(page, t, 69);
    await expect5(page, [68, 69], drawn);
    await expect5(page, [70, 71], orig);
    // Sliding forward again along the path puts the change back.
    await move(page, t, 70);
    await expect5(page, [68, 69, 70], drawn);
    await expect5(page, [71], orig);
    await t.up();
    await expect5(page, [68, 69, 70], drawn);
    await expect5(page, [71], orig);
    await expect(page.locator(".play .sr-only[aria-live]")).toHaveText(
      `${manual ? "Added" : "Removed"} 5 ${manual ? "to" : "from"} 3 cells`
    );
    await page.locator("#undo").click();
    await expect5(page, [68, 69, 70, 71], orig);
  });

  test(`${mode}: a single tap still toggles the candidate`, async ({ page }) => {
    const t = await paintSetup(page, true, manual);
    await t.lock();
    const orig = await has5(page, 37);
    await t.tap(cell(page, 37));
    await expect5(page, [37], !orig);
    await t.tap(cell(page, 37));
    await expect5(page, [37], orig);
  });
}

test("returning to a painted cell by a different route does not cancel it", async ({ page }) => {
  const t = await paintSetup(page, true);
  await t.lock();
  // Loop around the 2x2 block: 37 38 47 46 37.
  await t.down(37);
  for (const i of [38, 47, 46, 37]) await move(page, t, i);
  await expect5(page, [37, 38, 46, 47], true);
  await t.up();
  await expect5(page, [37, 38, 46, 47], true);
});

test("dragging all the way back to the first cell leaves only that cell changed", async ({
  page,
}) => {
  const t = await paintSetup(page, true);
  await t.lock();
  await t.down(55);
  for (const i of [56, 57, 56, 55]) await move(page, t, i);
  await expect5(page, [55], true);
  await expect5(page, [56, 57], false);
  await t.up();
  await expect5(page, [55], true);
  await expect5(page, [56, 57], false);
});

test("sliding back after going forward retraces the same way", async ({ page }) => {
  const t = await paintSetup(page, true);
  await t.lock();
  await t.down(64);
  for (const i of [65, 66, 65]) await move(page, t, i);
  await expect5(page, [64, 65], true);
  await expect5(page, [66], false);
  await t.up();
  await expect5(page, [64, 65], true);
  await expect5(page, [66], false);
});
