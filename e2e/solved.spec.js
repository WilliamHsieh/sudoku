import { test, expect } from "@playwright/test";
import { solved, resumeTarget, seed, openList, openTile, finish } from "./bank-fixture.js";

for (const width of [390, 1280]) {
  test(`bank result layout, feedback and Done at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await solved(page, { count: 6 });
    await expect(page.locator(".sv-panel dt")).toHaveText(["vs average", "unlock L4"]);
    await expect(page.locator(".sv-panel dd").last()).toHaveText("7/10");
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Easy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Easy", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("sudoku-bank-records-v1"))
              .events.filter((e) => e.type === "feedback")
              .at(-1)?.feedback
        )
      )
      .toBe("light");
    await page.getByRole("button", { name: "Easy", exact: true }).click();
    await expect(page.getByRole("button", { name: "Easy", exact: true })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    const tough = page.getByRole("button", { name: "Tough", exact: true });
    await tough.click();
    await expect(tough).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("sudoku-bank-records-v1"))
              .events.filter((e) => e.type === "feedback")
              .at(-1)?.feedback
        )
      )
      .toBe("struggle");
    await tough.click();
    await expect(tough).toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("sudoku-bank-records-v1"))
              .events.filter((e) => e.type === "feedback")
              .at(-1)?.feedback
        )
      )
      .toBeUndefined();
    await page.locator("#sv-h").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".sv-panel")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Unfinished", exact: true })).toBeVisible();
    await expect(page.locator(".board")).toHaveCount(0);
  });
  test(`solved board rejects all game input at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await solved(page);
    const before = await page.locator(".board").innerText();
    for (const key of [
      "1",
      "ArrowLeft",
      "Backspace",
      "Delete",
      "Control+z",
      "Control+y",
      "p",
      "Shift+1",
      "Escape",
    ])
      await page.keyboard.press(key);
    await page.locator(".board > .cell").nth(0).click({ force: true });
    await expect(page.locator(".board")).toHaveText(before);
    await expect(page.locator(".paused-cover")).toHaveCount(0);
  });
  test(`body Enter returns to the entry page; More remains available after solve at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await solved(page);
    await expect(page.locator(".game-controls")).toHaveCount(0);
    await page.getByRole("button", { name: "More", exact: true }).filter({ visible: true }).click();
    await expect(page.getByRole("button", { name: "Restart puzzle", exact: true })).toHaveCount(0);
    await expect(page.locator("#opt-custom")).toHaveCount(0);
    await expect(page.locator("#opt-theme")).toBeVisible();
    await page.locator("dialog.opts").getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator("dialog.opts")).not.toBeVisible();
    await page.locator("#sv-h").focus();
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Enter");
    await expect(page.locator(".sv-panel")).toHaveCount(0);
  });
}
for (const variant of [
  { name: "S1 top", count: 6, labels: ["vs average", "unlock L4"], third: "7/10" },
  {
    name: "S3 E/M/H",
    count: 1,
    mode: "easy",
    labels: ["vs average", "day streak", "puzzle level"],
    third: "L3",
  },
  {
    name: "S4 L8",
    level: 8,
    highest: 8,
    count: 1,
    labels: ["vs average", "L8 solved"],
    third: "2",
  },
  { name: "S4b below", highest: 4, count: 1, labels: ["vs average", "L3 solved"], third: "2" },
  { name: "S4c L2", level: 2, count: 1, labels: ["vs average", "L2 solved"], third: "2" },
  { name: "S4d first", level: 8, highest: 8, labels: ["L8 solved"], third: "1" },
  { name: "S5 custom", custom: true, labels: [], third: null },
  {
    name: "S7 hinted top",
    hinted: true,
    count: 6,
    labels: ["vs average", "unlock L4"],
    third: "6/10",
  },
  {
    name: "S7 hinted below",
    hinted: true,
    highest: 4,
    count: 1,
    labels: ["vs average", "L3 solved"],
    third: "2",
  },
  {
    name: "S7 hinted L8",
    hinted: true,
    level: 8,
    highest: 8,
    count: 1,
    labels: ["vs average", "L8 solved"],
    third: "2",
  },
  {
    name: "S8 hinted E/M/H",
    hinted: true,
    mode: "easy",
    count: 1,
    labels: ["vs average", "day streak", "puzzle level"],
    third: "L3",
  },
])
  test(`${variant.name}: exact cells and feeling visibility`, async ({ page }) => {
    await solved(page, variant);
    await expect(page.locator(".sv-panel dt")).toHaveText(variant.labels);
    if (variant.third) await expect(page.locator(".sv-panel dd").last()).toHaveText(variant.third);
    await expect(page.locator(".sv-feel")).toHaveCount(variant.hinted || variant.custom ? 0 : 1);
    await expect(page.locator(".sv-panel")).not.toContainText("這題用了提示");
  });
for (const action of ["Done", "Back"])
  test(`${action} returns without starting a game; other saves stay in Unfinished`, async ({
    page,
  }) => {
    await solved(page, { extra: true });
    await expect(page.locator(".sv-panel").getByRole("button")).toHaveText([
      "Easy",
      "Tough",
      "DoneEnter",
    ]);
    await expect(page.locator(".sv-done svg")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
    const records = await page.evaluate(() => localStorage.getItem("sudoku-bank-records-v1"));
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByRole("heading", { name: "Unfinished", exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("sudoku-bank-records-v1"))).toBe(records);
    await page.getByRole("button", { name: /Resume L3/ }).click();
    await expect(page.locator("[data-time]").first()).toContainText("2:03");
  });

test("Done returns to the level list when the game was opened there", async ({ page }) => {
  const data = await seed(page);
  await openList(page);
  await openTile(page, /^#1, In progress/);
  await finish(page, data);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Filter" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^#1, Solved/ })).toBeVisible();
});
test("autofill completion still produces one solved panel", async ({ page }) => {
  await resumeTarget(page);
  await page.locator(".board").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Tab");
  await expect(page.locator(".sv-panel")).toHaveCount(1);
});
for (const action of ["tap", "button", "Enter"])
  test(`S2 unlock closes by ${action} and only first Enter dismisses`, async ({ page }) => {
    await solved(page, { count: 9 });
    const overlay = page.getByRole("dialog", { name: /L4 unlocked/ });
    await expect(overlay).toBeVisible();
    await expect(page.locator(".sv-panel dd").last()).toHaveText("L4");
    if (action === "tap") await overlay.click({ position: { x: 10, y: 10 } });
    else if (action === "button") await overlay.getByRole("button", { name: "Continue" }).click();
    else await page.keyboard.press("Enter");
    await expect(overlay).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Unfinished", exact: true })).toBeVisible();
    await expect(overlay).toHaveCount(0);
  });
test("unlock reduced motion shows end state with focus contained", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await solved(page, { count: 9 });
  const overlay = page.locator(".unlock-overlay");
  await expect(overlay.locator(".lock-wrap")).toBeHidden();
  expect(await overlay.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.keyboard.press("Tab");
  await expect(overlay.getByRole("button", { name: "Continue" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overlay).toHaveCount(0);
  await expect(page.locator("#sv-h")).toBeFocused();
});
test("hinted tenth and replay completions do not show unlock overlay", async ({ page }) => {
  await solved(page, { count: 9, hinted: true });
  await expect(page.locator(".unlock-overlay")).toHaveCount(0);
  await expect(page.locator(".sv-panel dd").last()).toHaveText("9/10");
});

test("failed feeling persistence leaves the chip unchanged", async ({ page }) => {
  await solved(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "sudoku-bank-records-v1") throw new Error("Storage full");
      return write.call(this, key, value);
    };
  });
  const chip = page.getByRole("button", { name: "Easy", exact: true });
  await chip.click();
  await expect(page.locator(".toast")).toContainText("Could not save your feedback");
  await expect(chip).toHaveAttribute("aria-pressed", "false");
});
test("holding Enter through unlock dismissal does not activate Done", async ({ page }) => {
  await solved(page, { count: 9 });
  await page.keyboard.down("Enter");
  await expect(page.locator(".unlock-overlay")).toHaveCount(0);
  await page.keyboard.down("Enter");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await page.keyboard.up("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Unfinished", exact: true })).toBeVisible();
});

test("unlocking L8 shows its name and retains Done", async ({ page }) => {
  await solved(page, { level: 7, highest: 7, count: 9 });
  const overlay = page.getByRole("dialog", { name: /L8 unlocked/ });
  await expect(overlay).toContainText("Dynamic forcing");
  await expect(overlay.locator(".note")).toHaveText("L8");
  await overlay.click({ position: { x: 10, y: 10 } });
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
});
