import { expect, test } from "@playwright/test";
import { openBoard } from "./helpers.js";
import { openList, seed } from "./bank-fixture.js";

async function tabTo(page, target) {
  for (let i = 0; i < 30; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

async function activate(page, target, input) {
  if (input === "tap") return target.tap();
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

async function noRing(page) {
  await expect
    .poll(() =>
      page.locator("*").evaluateAll((elements) =>
        elements.flatMap((el) => {
          const style = getComputedStyle(el);
          return style.outlineStyle !== "none" &&
            parseFloat(style.outlineWidth) > 0 &&
            el.getClientRects().length > 0 &&
            style.visibility === "visible"
            ? [el.id || el.tagName]
            : [];
        })
      )
    )
    .toEqual([]);
}

const more = "[data-more]:visible";
async function board(page) {
  await openBoard(page);
  await page.getByRole("button", { name: "Back", exact: true }).focus();
}

async function openSaved(page, input) {
  await seed(page, { count: 1 });
  await openList(page);
  // The Solved filter opens saved boards directly, without tabbing through the puzzle wall.
  await activate(page, page.getByRole("tab", { name: /^Solved/ }), input);
  await activate(page, page.getByRole("button", { name: /^#1, Solved/ }), input);
}

async function finish(page, input, count) {
  const { last, digit } = await seed(page, { count });
  await page.getByRole("button", { name: /Unfinished/ }).tap();
  await page
    .getByRole("button", { name: /Resume .* · L3/ })
    .last()
    .tap();
  await expect(page.locator(".board > .cell")).toHaveCount(81);
  await page.locator(`.board > .cell[data-i="${last}"]`).tap();
  if (input === "tap") {
    await page.locator(".af-btn").tap();
  } else {
    await page.keyboard.press(String(digit));
  }
}

const screens = [
  {
    name: "options",
    start: board,
    trigger: more,
    view: "#opts-title",
    focus: "#opt-cue",
  },
  {
    name: "restart-confirm",
    start: async (page) => {
      await board(page);
      await page.locator(more).tap();
    },
    trigger: "#opt-restart",
    view: "#confirm-title",
    focus: "#confirm-cancel",
  },
  {
    name: "pause",
    start: board,
    trigger: "#time-control",
    view: ".paused-kicker",
    focus: "#resume",
  },
  {
    name: "resume",
    start: async (page) => {
      await board(page);
      await page.locator("#time-control").tap();
    },
    trigger: "#resume",
    view: ".header .t1",
    focus: "#time-control",
    reset: ".board > .cell:first-child",
  },
  {
    name: "custom-editor",
    start: (page) => page.goto("./"),
    trigger: "button.custom-entry:visible",
    view: ".custom-editor",
    focus: ".input-cell[tabindex='0']",
    reset: ".input-cell[tabindex='0']",
  },
  {
    name: "copy-puzzle",
    start: async (page) => {
      await page.goto("./");
      await page.getByRole("button", { name: "Custom puzzle", exact: true }).tap();
      await page.getByRole("button", { name: "Enter 1", exact: true }).tap();
    },
    trigger: (page) => page.getByRole("button", { name: "Share puzzle", exact: true }),
    view: "#copy-title",
    focus: "#copy-digits",
  },
  {
    name: "saved-solve",
    open: openSaved,
    view: ".sv-view-panel",
    focus: "#sv-h",
    announcementFocus: true,
    reset: "#sv-h",
  },
  {
    name: "replay-confirm",
    start: (page) => openSaved(page, "tap"),
    trigger: "#sv-replay",
    view: "#replay-title",
    focus: "dialog[open] button.quiet",
  },
  {
    name: "unlock",
    open: (page, input) => finish(page, input, 9),
    view: "dialog.unlock-overlay",
    focus: "dialog.unlock-overlay",
    announcementFocus: true,
    tab: "dialog.unlock-overlay button",
    settled: "#sv-h",
  },
  {
    name: "solved",
    open: (page, input) => finish(page, input, 1),
    view: ".sv-panel",
    focus: "#sv-h",
    announcementFocus: true,
    reset: "#sv-h",
  },
  {
    name: "hint",
    start: board,
    trigger: "#hint-trigger",
    view: "#hint-panel",
    focus: "#hint-trigger",
    reset: "#hint-trigger",
    tapFocusMayStay: false,
  },
  {
    name: "more",
    start: async (page) => {
      await board(page);
      await page.locator(more).tap();
    },
    trigger: "#opts-done",
    view: ".header .t1",
    focus: more,
    reset: ".board > .cell:first-child",
  },
  {
    name: "notes-mode",
    start: board,
    trigger: "#notes-mode",
    view: ".notes-menu:popover-open .heading",
    focus: ".notes-menu:popover-open [aria-checked='true']",
  },
];

function control(page, selector) {
  return typeof selector === "function" ? selector(page) : page.locator(selector);
}

async function openScreen(page, screen, input) {
  if (screen.open) {
    await screen.open(page, input);
  } else {
    await screen.start(page);
    await activate(page, control(page, screen.trigger), input);
  }
  await expect(page.locator(screen.view)).toBeVisible();
}

for (const screen of screens) {
  test(`${screen.name} hides focus outlines after touch`, async ({ page }) => {
    await openScreen(page, screen, "tap");
    if (screen.tapFocusMayStay !== false) {
      await expect(page.locator(screen.focus)).toBeFocused();
    }
    await noRing(page);
  });

  const keyboardCase = screen.announcementFocus
    ? "focuses the announcement without an outline"
    : "shows keyboard focus until the next touch";
  test(`${screen.name} ${keyboardCase}`, async ({ page }) => {
    await openScreen(page, screen, "keyboard");
    await expect(page.locator("html")).toHaveAttribute("data-modality", "keyboard");

    const initial = page.locator(screen.focus);
    await expect(initial).toBeFocused();
    if (screen.announcementFocus) {
      await expect(initial).toHaveCSS("outline-style", "none");
      await expect(initial).toHaveCSS("outline-width", "0px");
    }

    if (screen.tab) await page.keyboard.press("Tab");
    if (!screen.announcementFocus || screen.tab) {
      const focused = page.locator(screen.tab ?? screen.focus);
      await expect(focused).toBeFocused();
      await expect(focused).toHaveCSS("outline-style", "solid");
      await expect(focused).toHaveCSS("outline-width", "2px");
    }

    await page.locator(screen.reset ?? screen.view).tap();
    if (screen.settled) await expect(page.locator(screen.settled)).toBeFocused();
    await noRing(page);
  });
}

test("notes-mode shows the outline on a menu item reached by arrow key", async ({ page }) => {
  await board(page);
  await activate(page, page.locator("#notes-mode"), "keyboard");
  const menu = page.getByRole("menu", { name: "Notes" });
  await expect(menu.getByRole("menuitemradio", { checked: true })).toBeFocused();

  await page.keyboard.press("ArrowDown");
  const focused = menu.getByRole("menuitemradio", { checked: false }).and(page.locator(":focus"));
  await expect(focused).toHaveAttribute("tabindex", "-1");
  await expect(focused).toHaveCSS("outline-style", "solid");
  await expect(focused).toHaveCSS("outline-width", "2px");
});
