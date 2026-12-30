import { test, expect } from "@playwright/test";
import { cell, openBoard } from "./helpers.js";
import { touchDriver } from "./touch.js";

// The edge Undo fix must not claim native gestures in the wide layout.
async function lockCandidate(page, viewport) {
  await page.setViewportSize(viewport);
  await openBoard(page);
  await page.keyboard.press("Shift+Digit4");
  await expect(page.locator("#keypad")).toHaveAttribute("data-locked", "4");
  return touchDriver(page);
}

test("a wide touch view can pan vertically from the board with a candidate locked", async ({
  page,
}) => {
  const touch = await lockCandidate(page, { width: 844, height: 600 });
  const browser = await page.context().newCDPSession(page);
  await browser.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1.5 });
  await expect.poll(() => page.evaluate(() => window.visualViewport.scale)).toBe(1.5);
  // A given still starts a captured lock stroke, without changing the clue.
  const { x, y } = await touch.center(cell(page, 64));
  await touch.start(x, y);
  for (let step = 1; step <= 5; step++) await touch.move(x, y - ((y - 75) * step) / 5);
  await touch.end(x, 75);
  await expect.poll(() => page.evaluate(() => window.visualViewport.offsetTop)).toBeGreaterThan(0);
});

test("a wide touch view can pinch zoom from the board with a candidate locked", async ({
  page,
}) => {
  const touch = await lockCandidate(page, { width: 844, height: 600 });
  const left = { ...(await touch.center(cell(page, 36))), id: 1 };
  const right = { ...(await touch.center(cell(page, 38))), id: 2 };
  await touch.contacts("touchStart", [left]);
  await expect(cell(page, 36)).toHaveClass(/finger-(add|remove)/);
  await touch.contacts("touchStart", [left, right]);
  for (let step = 1; step <= 5; step++) {
    await touch.contacts("touchMove", [left, { ...right, x: right.x + step * 20 }]);
  }
  await touch.contacts("touchEnd", []);
  await expect.poll(() => page.evaluate(() => window.visualViewport.scale)).toBeGreaterThan(1);
});
