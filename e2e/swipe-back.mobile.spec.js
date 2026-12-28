import { test, expect } from "@playwright/test";
import { seed, openList, openTile, resumeTarget } from "./bank-fixture.js";
import { cell, DEMO_PUZZLE, openBoard } from "./helpers.js";
import { paintSetup } from "./paint-cases.js";
import { touchDriver } from "./touch.js";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) =>
  expect(page.getByRole("heading", { name, exact: true })).toBeVisible();

// Chromium gets native touch input. WebKit has no CDP drag API, so exercise
// the same listeners with the touch lists supplied by the browser.
async function drag(page, { x = 5, y = 44, to = 260, cancel = false, hold = false } = {}) {
  const chromium = page.context().browser().browserType().name() === "chromium";
  const t = chromium ? await touchDriver(page) : null;
  const target = await page.evaluateHandle(({ x, y }) => document.elementFromPoint(x, y), { x, y });
  async function send(type, clientX) {
    if (t) return type === "end" ? t.lift(clientX, y) : t[type](clientX, y);
    await target.evaluate(
      (el, { type, clientX, clientY }) => {
        const e = new Event("touch" + type, { bubbles: true, cancelable: true });
        const points = [{ clientX, clientY, identifier: 1 }];
        el.dispatchEvent(
          Object.assign(e, { touches: type === "end" ? [] : points, changedTouches: points })
        );
      },
      { type, clientX, clientY: y }
    );
  }
  await send("start", x);
  for (let i = 1; i <= 5; i++) await send("move", x + ((to - x) * i) / 5);
  const release = async () => {
    await send(cancel ? "cancel" : "end", to);
    await target.dispose();
  };
  if (hold) return release;
  await release();
}

test("home ignores swipes", async ({ page }) => {
  await seed(page);
  await drag(page);
  await heading(page, "Sudoku");
});

test("level preview returns to Choose then home", async ({ page }) => {
  await seed(page);
  await openList(page);
  await page.locator(".t").first().tap();
  await expect(page.locator(".pv")).toBeVisible();
  await drag(page);
  await heading(page, "Choose L1–L8");
  await drag(page);
  await heading(page, "Sudoku");
});

test("the page tracks the finger and returns after a short drag", async ({ page }) => {
  await openBoard(page);
  const release = await drag(page, { to: 150, hold: true });
  await expect(page.locator(".destination h1")).toHaveText("Sudoku");
  expect((await page.locator("main").boundingBox()).x).toBeCloseTo(145, 0);
  await release();
  await expect(page.locator(".destination")).toHaveCount(0);
  expect((await page.locator("main").boundingBox()).x).toBe(0);
  await drag(page, { x: 24 });
  await expect(page.locator(".play")).toBeVisible();
  await drag(page);
  await heading(page, "Sudoku");
});

test("review returns to editing, Copy cancels, Paste returns home", async ({ page }) => {
  await page.goto("./?q=" + DEMO_PUZZLE);
  await heading(page, "Review puzzle");
  await drag(page);
  await heading(page, "Custom puzzle");
  await button(page, "Share puzzle").tap();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await drag(page);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await button(page, "Paste puzzle").tap();
  await drag(page);
  await heading(page, "Sudoku");
});

test("custom editor, active game and saved solve return to Custom puzzles", async ({ page }) => {
  await seed(page, {
    customBoards: [
      { state: "solved", solved: 442 },
      { state: "in_progress", time: 125 },
    ],
  });
  await button(page, "Custom puzzle").tap();
  await button(page, "New custom puzzle").tap();
  await heading(page, "Custom puzzle");
  await drag(page);
  await heading(page, "Custom puzzles");
  for (const name of [/^Custom #2, In progress/, /^Custom #1, Solved/]) {
    await button(page, name).tap();
    await expect(page.locator(".board")).toBeVisible();
    await drag(page);
    await heading(page, "Custom puzzles");
  }
  await drag(page);
  await heading(page, "Sudoku");
});

test("saved board cancels Replay then returns to its level", async ({ page }) => {
  await seed(page, { count: 1 });
  await openList(page);
  await openTile(page, /^#1, Solved/);
  await button(page, "Replay").tap();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await drag(page);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator(".sv-view-panel")).toBeVisible();
  await drag(page);
  await heading(page, "Level 3");
});

test("paused play returns to its level", async ({ page }) => {
  await seed(page);
  await openList(page);
  await openTile(page, /^#2, Unsolved/);
  await page.locator(".tp:visible").tap();
  await expect(page.locator(".play.is-paused")).toBeVisible();
  await drag(page);
  await heading(page, "Level 3");
});

test("Notes and nested Options dismiss one layer per swipe without moving play", async ({
  page,
}) => {
  await openBoard(page);
  await page.locator("#notes-mode").tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await drag(page, { to: 95 });
  await expect(page.getByRole("menu")).toBeVisible();
  await drag(page);
  await expect(page.getByRole("menu")).toBeHidden();
  await page.locator("[data-more]:visible").tap();
  await page.locator("dialog.opts").getByText("Restart puzzle").tap();
  await expect(page.locator("dialog.confirm")).toBeVisible();
  const release = await drag(page, { hold: true });
  expect((await page.locator("main").boundingBox()).x).toBe(0);
  await release();
  await expect(page.locator("dialog.confirm")).toBeHidden();
  await expect(page.locator("dialog.opts")).toBeVisible();
  await drag(page);
  await expect(page.locator("dialog.opts")).toBeHidden();
  await expect(page.locator(".play")).toBeVisible();
});

test("unlock dismisses before solved play returns to Unfinished", async ({ page }) => {
  const { last } = await resumeTarget(page, { count: 9 });
  await cell(page, last).tap();
  await page.locator(".af-btn").tap();
  await expect(page.locator(".unlock-overlay")).toBeVisible();
  await drag(page);
  await expect(page.locator(".unlock-overlay")).toBeHidden();
  await expect(page.locator(".sv-panel")).toBeVisible();
  await drag(page);
  await heading(page, "Unfinished");
});

test("keypad coach does not intercept Back", async ({ page }) => {
  await page.goto("./");
  await page.getByText("Easy", { exact: true }).tap();
  await expect(page.locator(".coach")).toBeVisible();
  await drag(page);
  await heading(page, "Sudoku");
});

test("Hint is part of play", async ({ page }) => {
  await openBoard(page);
  await button(page, "Hint").tap();
  const panel = page.locator(".hint-surface");
  await expect(panel).toBeVisible();
  const b = await panel.boundingBox();
  await drag(page, { x: 16, y: b.y + b.height / 2 });
  await heading(page, "Sudoku");
});

test("left column taps, keypad lock, paint and edge Undo keep their input", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native multi-step input requires CDP");
  const t = await paintSetup(page, true);
  const { y } = await t.center(cell(page, 36));
  await page.touchscreen.tap(16, y);
  await expect(cell(page, 36)).toHaveClass(/selected/);
  await t.lock();
  await expect(page.locator("#keypad")).toHaveAttribute("data-locked", "5");
  await drag(page, { x: 16, y, to: 280 });
  await expect(cell(page, 37)).toHaveAttribute("data-notes", "5");
  const undo = page.locator("#undo");
  await expect(undo).toBeEnabled();
  await expect(page.locator(".paint-committed")).toHaveCount(0);
  const undoY = (await t.center(undo)).y;
  await t.start(16, undoY);
  await page.waitForTimeout(60);
  await t.end(16, undoY);
  await expect(cell(page, 37)).toHaveAttribute("data-notes", "");
  await drag(page, { x: 4, y });
  await heading(page, "Sudoku");
});

test("Unfinished retains native delete reveal and close, edge returns home", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Native horizontal scrolling requires CDP");
  await seed(page);
  await button(page, /Unfinished/).tap();
  const row = page.locator(".uf-swipe").first();
  const { y } = await (await touchDriver(page)).center(row);
  // Wait for native snap to finish before starting the next drag.
  const snap = async (x, to) => {
    await row.evaluate((el) => {
      el.snapped = new Promise((resolve) =>
        el.addEventListener("scrollend", () => resolve(), { once: true })
      );
    });
    await drag(page, { x, y, to });
    await row.evaluate((el) => el.snapped);
  };
  for (const x of [90, 18]) {
    await snap(310, 100);
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
    if (x === 90) await snap(x, 320);
    else await drag(page, { x, y, to: 320 });
    if (x === 90) await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBe(0);
  }
  await heading(page, "Sudoku");
});

test("Give up and Show answer cancel to Options, Answer shown returns to Unfinished", async ({
  page,
}) => {
  await resumeTarget(page, { mode: "hard" });
  await button(page, "More").tap();
  const options = page.locator("dialog.opts");
  const confirm = page.getByRole("alertdialog");
  for (const label of ["Give up", "Show answer"]) {
    await button(options, label).tap();
    await expect(confirm).toBeVisible();
    await drag(page);
    await expect(confirm).toBeHidden();
    await expect(options).toBeVisible();
  }
  await button(options, "Show answer").tap();
  await button(confirm, "Show answer").tap();
  await expect(button(page, "Answer shown")).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await drag(page);
  await heading(page, "Unfinished");
});

test("the update notice remains available on return", async ({ page }) => {
  await page.addInitScript(() => {
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (message, ports) {
      if (message.type !== "STAGE") return post.call(this, message, ports);
      ports[0].postMessage({ value: { version: "next", builtAt: message.current.builtAt + 1 } });
    };
  });
  await page.goto("./");
  await page.getByText("Easy", { exact: true }).tap();
  await expect(page.locator(".play")).toBeVisible();
  await expect(page.locator(".update-notice.active")).toBeVisible();
  await drag(page);
  await heading(page, "Sudoku");
  await expect(page.locator(".update-notice.active")).toBeVisible();
});

test("a cancelled drag stays in play and the gesture is mobile only", async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 600, height: 844 });
  await drag(page, { to: 360 });
  await expect(page.locator(".play")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator("#notes-mode")).toBeVisible();
  await drag(page, { to: 190, cancel: true });
  await expect(page.locator(".destination")).toHaveCount(0);
  await expect(page.locator(".play")).toBeVisible();
  await drag(page, { to: 190 });
  await heading(page, "Sudoku");
});
