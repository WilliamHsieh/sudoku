import { expect, test } from "@playwright/test";
import { openBoard } from "./helpers.js";
import { openList, seed } from "./bank-fixture.js";

// Issue #125: once a popup is closed, nothing it put over the screen may stay
// behind. William's scope (relayed by Lizzy): iPhone only, and only two ways of
// closing, the close button and tapping outside the popup.
//
// On master no popup applies a CSS blur; popups dim the screen behind them with
// a scrim or ::backdrop. The check therefore covers blur/backdrop-filter, any
// leftover open dialog, popover, scrim or backdrop, and invisible layers that
// still swallow taps.

const more = (page) => page.locator("[data-more]:visible");
const notesMenu = (page) => page.locator(".notes-menu");
const options = (page) => page.locator("dialog.opts");
const confirm = (page) => page.locator("dialog.confirm");
const scrim = (page) => page.locator(".modal-scrim");

/** Everything a closed popup could leave on the page, as a list of problems. */
async function leftovers(page) {
  return page.evaluate(() => {
    const problems = [];
    const name = (el) =>
      el.tagName.toLowerCase() +
      (el.id ? "#" + el.id : "") +
      (typeof el.className === "string" && el.className
        ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".")
        : "");
    const visible = (el) => {
      const cs = getComputedStyle(el);
      return (
        cs.display !== "none" &&
        cs.visibility !== "hidden" &&
        parseFloat(cs.opacity) > 0.01 &&
        el.getClientRects().length > 0
      );
    };
    for (const el of [document.documentElement, document.body, ...document.querySelectorAll("*")]) {
      const cs = getComputedStyle(el);
      const backdrop = cs.backdropFilter || cs.getPropertyValue("-webkit-backdrop-filter");
      if (cs.filter && cs.filter !== "none" && visible(el))
        problems.push(name(el) + " keeps filter " + cs.filter);
      if (backdrop && backdrop !== "none" && visible(el))
        problems.push(name(el) + " keeps backdrop-filter " + backdrop);
      if (el.matches("dialog[open]")) {
        const bd = getComputedStyle(el, "::backdrop");
        if (bd.backgroundColor !== "rgba(0, 0, 0, 0)")
          problems.push(name(el) + " open dialog backdrop " + bd.backgroundColor);
      }
    }
    for (const d of document.querySelectorAll("dialog[open]"))
      problems.push(name(d) + " is still open");
    for (const p of document.querySelectorAll("[popover]:popover-open"))
      if (!p.inert) problems.push(name(p) + " popover is still open");
    for (const s of document.querySelectorAll(".modal-scrim")) {
      const cs = getComputedStyle(s);
      if (parseFloat(cs.opacity) > 0.01) problems.push("options scrim opacity " + cs.opacity);
    }
    // Invisible layers that still take taps: fixed/absolute elements covering
    // most of the screen, painted transparent, with pointer events on.
    const area = innerWidth * innerHeight;
    for (const el of document.body.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "absolute") continue;
      if (cs.pointerEvents === "none" || cs.display === "none" || cs.visibility === "hidden")
        continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < area * 0.6) continue;
      const bg = cs.backgroundColor;
      const transparentBg = bg === "rgba(0, 0, 0, 0)" || bg === "transparent";
      const unpainted = parseFloat(cs.opacity) <= 0.01 || transparentBg;
      if (unpainted && !el.closest("[inert]"))
        problems.push(name(el) + " is an invisible full-screen layer that takes taps");
    }
    return problems;
  });
}

async function expectClean(page, label) {
  await expect.poll(() => leftovers(page), { message: label }).toEqual([]);
}

/** The point really receives taps: whatever is on top belongs to the page, not a popup layer. */
async function expectHittable(page, locator, label) {
  const box = await locator.boundingBox();
  expect(box, label + " has a box").not.toBeNull();
  const hit = await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return "nothing";
      const layer = el.closest("dialog, [popover]:popover-open, .modal-scrim");
      return layer
        ? "blocked by " + layer.tagName.toLowerCase() + "." + String(layer.className).split(" ")[0]
        : "ok";
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  );
  expect(hit, label).toBe("ok");
}

async function board(page) {
  await openBoard(page);
  await page
    .locator(".play")
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await expectClean(page, "board before opening anything");
}

async function expectBoardUsable(page) {
  const target = page.locator(".board > .cell:not(.given)").first();
  await expectHittable(page, target, "board cell");
  await target.tap();
  await expect(target).toHaveClass(/selected/);
}

const closes = ["close button", "tap outside"];

test.describe("pencil-type (Notes) menu", () => {
  for (const how of closes) {
    test(`closed by ${how} leaves no blur or blocking layer`, async ({ page }) => {
      await board(page);
      await page.locator("#notes-mode").tap();
      await expect(page.locator(".notes-menu:popover-open")).toHaveCount(1);
      if (how === "close button") {
        // The Notes menu has no close button; tapping its own trigger closes it.
        await page.locator("#notes-mode").tap();
      } else {
        await page.touchscreen.tap(30, 110);
      }
      await expect(notesMenu(page)).toHaveJSProperty("inert", true);
      await expect(page.locator(".notes-menu:popover-open")).toHaveCount(0);
      await expectClean(page, "after closing the Notes menu");
      await expectBoardUsable(page);
    });
  }
});

test.describe("Options sheet", () => {
  for (const how of closes) {
    test(`closed by ${how} leaves no blur or blocking layer`, async ({ page }) => {
      await board(page);
      await more(page).tap();
      await expect(options(page)).toBeVisible();
      await expect(scrim(page)).toHaveClass(/\bon\b/);
      if (how === "close button") await page.locator("#opts-done").tap();
      else await page.touchscreen.tap(195, 60);
      await expect(options(page)).toBeHidden();
      await expectClean(page, "after closing Options");
      await expectBoardUsable(page);
    });
  }
});

test.describe("Restart confirmation over Options", () => {
  for (const how of closes) {
    test(`closed by ${how} leaves no blur or blocking layer`, async ({ page }) => {
      await board(page);
      await more(page).tap();
      await expect(options(page)).toBeVisible();
      await page.locator("#opt-restart").tap();
      await expect(confirm(page)).toBeVisible();
      if (how === "close button") await page.locator("#confirm-cancel").tap();
      else await page.touchscreen.tap(195, 60);
      // Cancelling the confirmation returns to Options, which is still open on purpose.
      await expect(confirm(page)).toBeHidden();
      await expect(options(page)).toBeVisible();
      await page.locator("#opts-done").tap();
      await expect(options(page)).toBeHidden();
      await expectClean(page, "after closing the confirmation and Options");
      await expectBoardUsable(page);
    });
  }
});

test.describe("Copy puzzle dialog", () => {
  async function openCopy(page) {
    await page.goto("./");
    await page.getByRole("button", { name: "Custom puzzle", exact: true }).tap();
    await page.getByRole("button", { name: "Enter 1", exact: true }).tap();
    await page.getByRole("button", { name: "Share puzzle", exact: true }).tap();
    await expect(page.locator("dialog.copy-dialog")).toBeVisible();
  }
  async function expectEditorUsable(page) {
    const cell = page.locator(".input-cell").nth(1);
    await expectHittable(page, cell, "editor cell");
    await cell.tap();
    await expect(cell).toBeFocused();
  }
  for (const how of closes) {
    test(`closed by ${how} leaves no blur or blocking layer`, async ({ page }) => {
      await openCopy(page);
      if (how === "close button")
        await page.getByRole("button", { name: "Close copy dialog" }).tap();
      else await page.touchscreen.tap(10, 10);
      await expect(page.locator("dialog.copy-dialog")).toBeHidden();
      await expectClean(page, "after closing the Copy puzzle dialog");
      await expectEditorUsable(page);
    });
  }
});

test.describe("Replay confirmation", () => {
  async function openReplay(page) {
    await seed(page, { count: 1 });
    await openList(page);
    await page.getByRole("tab", { name: /^Solved/ }).tap();
    await page.getByRole("button", { name: /^#1, Solved/ }).tap();
    await page.locator("#sv-replay").tap();
    await expect(page.getByRole("alertdialog")).toBeVisible();
  }
  // Tapping outside does not close the Replay confirmation (it stays open), so
  // only its Cancel button is covered.
  test("closed by close button leaves no blur or blocking layer", async ({ page }) => {
    await openReplay(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }).tap();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expectClean(page, "after cancelling Replay");
    await expectHittable(page, page.locator("#sv-replay"), "Replay button");
    await expect(page.locator("header")).not.toHaveAttribute("inert", "");
  });
});

test.describe("Level unlocked overlay", () => {
  async function unlock(page) {
    const { last } = await seed(page, { count: 9 });
    await page.getByRole("button", { name: /Unfinished/ }).tap();
    await page
      .getByRole("button", { name: /Resume L3/ })
      .last()
      .tap();
    await expect(page.locator(".board > .cell")).toHaveCount(81);
    await page.locator(`.board > .cell[data-i="${last}"]`).tap();
    await page.locator(".af-btn").tap();
    await expect(page.locator("dialog.unlock-overlay")).toBeVisible();
  }
  for (const how of closes) {
    test(`closed by ${how} leaves no blur or blocking layer`, async ({ page }) => {
      await unlock(page);
      const overlay = page.locator("dialog.unlock-overlay");
      if (how === "close button")
        await overlay.getByRole("button", { name: "Continue", exact: true }).tap();
      else await page.touchscreen.tap(10, 10);
      await expect(overlay).toHaveCount(0);
      await expectClean(page, "after closing the unlock overlay");
      await expect(page.locator("main")).not.toHaveAttribute("inert", "");
      const done = page.getByRole("button", { name: "Done", exact: true });
      await expect(done).toBeVisible();
      await expectHittable(page, done, "Done button");
    });
  }
});
