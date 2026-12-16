import { test, expect } from "@playwright/test";
import { DEMO_PUZZLE } from "./helpers.js";

test.use({ reducedMotion: "no-preference" });

async function prepare(page, entry) {
  await page.goto(entry === "share link" ? `./?q=${DEMO_PUZZLE}` : "./");
  if (entry === "editor") {
    await page.getByRole("button", { name: "Custom puzzle", exact: true }).click();
    await page.getByRole("button", { name: "Paste puzzle", exact: true }).click();
    await page.getByRole("textbox", { name: "Puzzle link or 81 digits" }).fill(DEMO_PUZZLE);
  }
  const start = page.getByRole("button", {
    name: ["share link", "editor"].includes(entry) ? "Start puzzle" : new RegExp(`^${entry}`),
  });
  await expect(start).toBeEnabled();
  return start;
}

// Run in the click task, before the save can finish, even on fast machines.
function leave(button, returnBeforeLoad) {
  button?.click();
  const boardOpen = !!document.querySelector(".board > .cell");
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("pagehide"));
  if (returnBeforeLoad) {
    // Advance only the absence clock. No save continuation can run in this task.
    const now = Date.now;
    try {
      Date.now = () => now() + 4000;
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
      window.dispatchEvent(new Event("pageshow"));
    } finally {
      Date.now = now;
    }
  }
  return boardOpen;
}

async function checkReturn(page, time) {
  await expect(page.locator(".board > .cell")).toHaveCount(81);
  await page.waitForTimeout(3500);
  const result = await page.evaluate(() => {
    const read = () => ({
      time: document.querySelector("[data-time]").textContent,
      paused: !!document.querySelector(".play.is-paused"),
      cover: !!document.querySelector(".paused-cover"),
      phase: document.querySelector(".play").dataset.resumePhase,
    });
    const hidden = read();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    window.dispatchEvent(new Event("pageshow"));
    document.dispatchEvent(new Event("visibilitychange"));
    return { hidden, returned: read() };
  });
  expect(result.hidden).toEqual({ time, paused: true, cover: true, phase: "idle" });
  expect(result.returned).toEqual({ time, paused: true, cover: true, phase: "hold" });
  // Mid-game auto-resume holds for 250ms and reveals for 600ms.
  await page.waitForTimeout(2500);
  await expect(page.locator(".play:not(.is-paused)")).toHaveAttribute("data-resume-phase", "idle");
  await expect(page.locator(".paused-cover")).toHaveCount(0);
  await expect(page.locator("[data-time]").first()).not.toHaveText(time);
}

for (const entry of ["share link", "editor", "Easy", "Medium", "Hard"]) {
  test(`${entry} opens covered when hidden during start`, async ({ page }) => {
    const start = await prepare(page, entry);
    expect(await start.evaluate(leave, false)).toBe(false);
    await checkReturn(page, "0:00");
  });
}

test("leaving an open game preserves the played time through the same hold", async ({ page }) => {
  const start = await prepare(page, "share link");
  await start.click();
  await expect(page.locator("[data-time]").first()).toHaveText("0:03", { timeout: 10000 });
  expect(await page.evaluate(leave)).toBe(true);
  await checkReturn(page, "0:03");
});

test("a save finishing after return still opens with the auto-pause cover", async ({ page }) => {
  const start = await prepare(page, "share link");
  expect(await start.evaluate(leave, true)).toBe(false);
  await expect(page.locator(".play.is-paused .paused-cover [data-time]")).toHaveText("0:00");
  await expect(page.locator(".play:not(.is-paused)")).toHaveAttribute("data-resume-phase", "idle");
});
