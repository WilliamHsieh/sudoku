import { test, expect } from "@playwright/test";
import { seed, openList, resumeTarget } from "./bank-fixture.js";
import { touchDriver } from "./touch.js";
for (const reducedMotion of ["reduce", "no-preference"]) {
  test(`Unfinished Resume restores exact board and elapsed (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const data = await resumeTarget(page);
    await expect(page.locator(`[data-i="${data.last}"]`)).toHaveAttribute("data-value", "");
    await expect(page.locator("[data-time]").first()).toContainText("6:42");
    await expect(page.locator(".bank-pages")).toHaveCount(0);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  });
  test(`double Resume creates no second attempt (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await seed(page);
    await page.getByRole("button", { name: /Unfinished/ }).click();
    await page.getByRole("button", { name: /Resume/ }).evaluate((el) => {
      el.click();
      el.click();
    });
    await expect(page.locator(".board")).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("sudoku-bank-records-v1")).events.filter(
            (e) => e.type === "start"
          ).length
      )
    ).toBe(1);
  });
}
test("custom games are separate resumable slots and legacy saves remain untouched", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("sudoku-progress", '{"legacy":{}}'));
  await seed(page, { custom: true });
  await expect(page.getByRole("button", { name: /Unfinished/ })).toContainText("1");
  await page.getByRole("button", { name: /Unfinished/ }).click();
  await page.getByRole("button", { name: /Resume .* · Custom #1/ }).click();
  await expect(page.locator(".header .t1")).toHaveText("Custom #1");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("sudoku-progress"))).toBe('{"legacy":{}}');
  await expect(page.getByRole("button", { name: /Unfinished/ })).toContainText("1");
});

for (const game of ["level", "custom", "custom replay"]) {
  test(`swiping left reveals Delete and removes only the unfinished ${game} attempt`, async ({
    page,
  }) => {
    const custom = game !== "level";
    await resumeTarget(page, { custom, replay: game === "custom replay" });
    const back = page.getByRole("button", { name: "Back", exact: true });
    await back.tap();
    await expect(page.getByRole("heading", { name: "Unfinished" })).toBeVisible();
    const row = page.locator(".uf-swipe");
    const action = row.getByRole("button", { name: /^Delete unfinished/ });
    await expect(action).not.toBeInViewport();

    const touch = await touchDriver(page);
    // A fast touch drag sometimes never starts the scroll. Reset and try again.
    await expect(async () => {
      await row.evaluate((el) => {
        el.scrollLeft = 0;
      });
      const { x, y } = await touch.center(row);
      await touch.start(x, y);
      for (let offset = 15; offset <= 135; offset += 15) await touch.move(x - offset, y);
      await touch.end(x - 135, y);
      await expect(action).toBeInViewport({ ratio: 0.9, timeout: 400 });
    }).toPass({ timeout: 8000 });
    await expect(row.getByRole("button", { name: /^Resume / })).toHaveCount(1);
    await action.tap();
    await expect(page.getByText("No unfinished puzzles")).toBeVisible();
    await back.tap();
    await expect(page.getByRole("button", { name: /Unfinished/ })).toHaveCount(0);
    if (!custom) {
      await openList(page);
      await expect(page.getByRole("button", { name: "#1, Unsolved" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "In progress 0" })).toBeVisible();
    } else {
      await page.getByRole("button", { name: "Custom puzzle", exact: true }).tap();
      const state = game === "custom replay" ? "Solved · 8:10" : "Unsolved";
      await expect(page.getByRole("button", { name: `Custom #1, ${state}` })).toBeVisible();
      await expect(page.getByRole("tab", { name: "In progress 0" })).toBeVisible();
    }
  });
}
