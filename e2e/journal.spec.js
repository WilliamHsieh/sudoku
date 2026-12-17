// Replaces calendar layout/selection tests with the signed home and level navigation.
import { test, expect } from "@playwright/test";
import { seed, openList, openTile } from "./bank-fixture.js";
for (const width of [390, 1280]) {
  test(`home starts fresh and hides Unfinished at zero (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./");
    await expect(page.getByRole("heading", { name: "Sudoku" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Unfinished/ })).toHaveCount(0);
    await expect(page.getByText("Journal", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Custom puzzle" })).toBeVisible();
    await expect(page.getByRole("button", { name: "NYT daily puzzles" })).toHaveCount(0);
  });
  test(`locked levels keep the chooser and give signed toasts (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, { count: 7 });
    await page.getByRole("button", { name: "Choose L1–L8" }).click();
    const locked = page.getByRole("button", { name: /^L4 / });
    await locked.hover();
    await expect(locked).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await locked.click({ force: true });
    await expect(page.locator(".toast")).toHaveText("Solve 3 more L3 puzzles to unlock L4");
    await expect(page.getByRole("tablist", { name: "Filter" })).toHaveCount(0);
    await page.getByRole("button", { name: /^L6 / }).click({ force: true });
    await expect(page.locator(".toast")).toHaveText("Unlock L4 and L5 first to play L6");
  });
  test(`lists filter statuses and Next skips active boards (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await seed(page, { count: 2 });
    await openList(page);
    await expect(page.getByRole("button", { name: "Next: #4" })).toBeVisible();
    await page.getByRole("tab", { name: "Solved 2" }).click();
    await expect(page.locator(".cd")).toHaveCount(2);
    await page.getByRole("tab", { name: "In progress 1" }).click();
    await expect(page.locator(".cd")).toHaveCount(1);
    await expect(page.locator(".cd")).toContainText("In progress · 6:42");
    await page.getByRole("tab", { name: /^Unsolved / }).click();
    await expect(page.locator(".t").first()).toHaveText("4");
    await expect(page.locator(".t.done, .t.prog")).toHaveCount(0);
  });
}

test("cold start and all-open chooser show the signed status copy", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Choose L1–L8" }).click();
  await expect(page.locator(".status")).toHaveText("Solve 10 L3 puzzles to unlock L4");
  await expect(page.locator(".levels")).not.toContainText("評分");
  await seed(page, { highest: 8 });
  await page.getByRole("button", { name: "Choose L1–L8" }).click();
  await expect(page.locator(".status")).toHaveText("All levels unlocked");
  await expect(page.locator(".levels [aria-disabled=true]")).toHaveCount(0);
});
for (const count of [35, 120])
  test(`opening a level keeps the Next tile between the tabs and the dock (${count})`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 667 });
    await seed(page, { count });
    await openList(page);
    await expect(page.locator(".t.next")).toHaveText(String(count + 2));
    await expect(async () => {
      const next = await page.locator(".t.next").boundingBox();
      const tabs = await page.locator(".d-top").boundingBox();
      const dock = await page.locator(".dock").boundingBox();
      expect(next.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
      expect(next.y + next.height).toBeLessThanOrEqual(dock.y);
    }).toPass();
  });
test("home has no NYT daily puzzles entry", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Sudoku" })).toBeVisible();
  await expect(page.getByRole("button", { name: "NYT daily puzzles" })).toHaveCount(0);
  await expect(page.getByText("NYT daily puzzles")).toHaveCount(0);
});

test("a fresh level shows the signed empty states on Solved and In progress", async ({ page }) => {
  await seed(page, { highest: 4 });
  await openList(page, 4);
  await expect(page.getByRole("button", { name: "Next: #1" })).toBeVisible();
  await expect(page.locator(".empty")).toHaveCount(0);
  await page.getByRole("tab", { name: "Solved 0" }).click();
  await expect(page.locator(".empty")).toContainText("No solved puzzles yet");
  await page.getByRole("tab", { name: "In progress 0" }).click();
  await expect(page.locator(".cd")).toHaveCount(0);
  await expect(page.locator(".empty")).toContainText("No puzzles in progress");
});

test("an unedited level game returns to the list as an unplayed puzzle", async ({ page }) => {
  await page.goto("./");
  await openList(page);
  await openTile(page, "#1, Unsolved");
  await expect(page.locator(".board")).toBeVisible();
  await page.locator(".board > .cell:not(.given)").first().click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "#1, Unsolved" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "In progress 0" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("sudoku-bank-records-v1"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("sudoku-bank-saves-v1"))).toBeNull();
});
