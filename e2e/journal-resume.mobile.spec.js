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
  await page.getByRole("button", { name: /Resume Custom · #1/ }).click();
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

// Visible row title: the hidden "Resume " prefix is for screen readers only, so drop it before comparing.
const visibleTitles = (page) =>
  page.locator(".uf-title").evaluateAll((els) =>
    els.map((el) => {
      const copy = el.cloneNode(true);
      copy.querySelectorAll(".sr-only").forEach((n) => n.remove());
      return copy.textContent.trim();
    })
  );

test.describe("dates in Unfinished", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("a Home Medium game keeps its start day after Resume", async ({ page }) => {
    await seed(page, { mode: "medium" });
    await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
    await page.getByRole("button", { name: /Unfinished/ }).click();
    const saved = page.locator(".uf-title", { hasText: "Medium · Nov 11" });
    await saved.click();
    await expect(page.locator(".board")).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(saved).toBeVisible();
    await expect(page.getByText(/Medium · Today/)).toHaveCount(0);
    await expect.poll(() => visibleTitles(page)).toEqual(["Medium · Nov 11"]);
    const clipped = await page.locator(".uf-title").evaluate((el) => ({
      overflowX: el.scrollWidth > el.clientWidth,
      overflowY: el.scrollHeight > el.clientHeight,
      beyondTime:
        el.getBoundingClientRect().right > el.nextElementSibling.getBoundingClientRect().left,
    }));
    expect(clipped).toEqual({ overflowX: false, overflowY: false, beyondTime: false });
  });

  test("rows show no visible Resume but keep Resume in the button's accessible name", async ({
    page,
  }) => {
    await seed(page, { mode: "medium" });
    await page.getByRole("button", { name: /Unfinished/ }).click();
    await expect.poll(() => visibleTitles(page)).toEqual(["Medium · Today"]);
    // Screen readers hear "Resume", the title and the elapsed time, as before the visible prefix was removed.
    await expect(page.locator(".uf-delete")).toHaveAccessibleName(
      "Delete unfinished Medium · Today"
    );
    const time = await page.locator(".uf-time").innerText();
    await expect(
      page.getByRole("button", {
        name: `Resume Medium · Today ${time}`,
        exact: true,
      })
    ).toHaveCount(1);
    await expect(page.locator(".uf-title > .sr-only")).toHaveText(["Resume "]);
  });

  for (const [mode, name] of [
    ["easy", "Easy"],
    ["hard", "Hard"],
  ]) {
    test(`a Home ${name} game reads ${name} · Today`, async ({ page }) => {
      await seed(page, { mode });
      await page.getByRole("button", { name: /Unfinished/ }).click();
      await expect.poll(() => visibleTitles(page)).toEqual([`${name} · Today`]);
    });
  }

  test("a level picked from Choose L1–L8 shows its level and number, before and after Resume", async ({
    page,
  }) => {
    await seed(page, { level: 4, highest: 4 });
    await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
    await page.getByRole("button", { name: /Unfinished/ }).click();
    const saved = page.locator(".uf-title", { hasText: "L4 · #1" });
    await expect.poll(() => visibleTitles(page)).toEqual(["L4 · #1"]);
    await saved.click();
    await expect(page.locator(".board")).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect.poll(() => visibleTitles(page)).toEqual(["L4 · #1"]);
  });

  for (const [options, row] of [
    [{ mode: "medium" }, "Medium · Today"],
    [{ level: 4, highest: 4 }, "L4 · #1"],
  ]) {
    test(`${row} is not a Custom puzzle`, async ({ page }) => {
      await seed(page, options);
      await page.getByRole("button", { name: /Unfinished/ }).click();
      await expect.poll(() => visibleTitles(page)).toEqual([row]);
      await page.getByRole("button", { name: "Back", exact: true }).click();
      // Only saved Custom boards are listed; with none, the entry offers a new board.
      await expect(page.getByRole("button", { name: "Custom puzzle", exact: true })).toContainText(
        "Enter a board or paste a puzzle"
      );
    });
  }

  for (const [label, title] of [
    ["Daily 2026-11-02 · L3", "Daily L3"],
    ["NYT 2026-11-02 · Hard", "NYT Hard"],
  ]) {
    test(`resuming ${title} keeps its puzzle date in both lists`, async ({ page }) => {
      await seed(page, { customBoards: [{ state: "in_progress", label }] });
      await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
      await page.getByRole("button", { name: /Unfinished/ }).click();
      const saved = page.locator(".uf-title", { hasText: label });
      // Saved Daily/NYT labels are shown as they are, in full, beside a numbered level row.
      await expect.poll(() => visibleTitles(page)).toEqual(["L3 · #1", label]);
      await saved.click();
      await expect(page.locator(".header .t1")).toHaveText(label);
      await page.locator(".header").getByRole("button", { name: "Back", exact: true }).click();
      await expect(saved).toBeVisible();
      await page.locator(".bank-pages").getByRole("button", { name: "Back", exact: true }).click();
      await page.getByRole("button", { name: "Custom puzzle", exact: true }).click();
      const card = page.getByRole("button", { name: new RegExp(`^${title}, In progress · `) });
      await expect(card.locator(".meta .s + span")).toHaveText("Nov 2");
    });
  }
});
