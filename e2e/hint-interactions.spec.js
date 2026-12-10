import { clickHintBody, expectHintStage } from "./hint-story.js";
import { test, expect } from "@playwright/test";
import { openBoard } from "./helpers.js";

async function boardData(page) {
  return page.locator(".board > .cell").evaluateAll((cells) =>
    cells.map((cell) => ({
      value: cell.getAttribute("data-value"),
      notes: cell.getAttribute("data-notes"),
      visible: [...cell.querySelectorAll(".pencil-box:not(.invisible)")].map((note) =>
        note.textContent.trim()
      ),
    }))
  );
}
const unrelated =
  ".board > .cell:is(.selected, .same, .conflict, .blocking, .blocked, .undo-target, .paint-add, .paint-remove, .finger-add, .finger-remove, .af-filled, .af-skipped, .af-undone), .board .pencil-box:is(.selected, .matching-number, .aim, .cue, .cue-hold, .ghost, .paint-added, .preview-add, .preview-remove, .hidden-pending), .board .pen-box .conflict";

for (const width of [390, 1280]) {
  test(`hint focus and story navigation keep board data unchanged at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openBoard(page);
    const given = page.locator('.board > .cell[data-i="1"]');
    await given.click();
    await page.keyboard.press("Shift+Digit5");
    await expect(given).toHaveClass(/selected/);
    const before = await boardData(page);
    await page.locator("#hint-trigger").click();
    const panel = page.locator("#hint-panel");
    await expectHintStage(panel, 1);
    await expect(page.locator(".board")).toHaveAttribute("data-hint-isolated", "true");
    await expect(page.locator(unrelated)).toHaveCount(0);
    await expect(panel.locator(".hint-body")).not.toContainText(/Auto|Tidy|不會.*筆記|disclaimer/);
    await expect(panel.getByRole("button", { name: "上一個提示", exact: true })).toHaveCount(0);
    for (let stage = 0; stage < 3; stage++) {
      const ref = panel.locator(".hint-body .hint-reference").first();
      await expect(ref).toBeVisible();
      const cell = page.locator(`.board > .cell[data-i="${await ref.getAttribute("data-cell")}"]`);
      await ref.click();
      await expect(cell).toHaveClass(/hint-focus/);
      await expectHintStage(panel, stage + 1);
      await expect(page.locator(unrelated)).toHaveCount(0);
      expect(await boardData(page)).toEqual(before);
      if (stage === 1) {
        await ref.focus();
        await page.keyboard.press("Enter");
        await expect(cell).toHaveClass(/hint-focus/);
        await expect(ref).toBeFocused();
        await page.waitForTimeout(950);
        await expect(page.locator(".board .hint-focus")).toHaveCount(0);
      }
      if (stage < 2) {
        await clickHintBody(page, 0.52);
        await expectHintStage(panel, stage + 2);
        await expect(page.locator(".board .hint-focus")).toHaveCount(0);
      }
    }
    await clickHintBody(page, 0.52);
    await expectHintStage(panel, 3);
    await expect(panel.locator('[data-action="apply"]')).toBeVisible();
    expect(await boardData(page)).toEqual(before);
    await clickHintBody(page, 0.48);
    await expectHintStage(panel, 2);
    const previous = panel.getByRole("button", { name: "上一個提示", exact: true });
    await previous.focus();
    await page.keyboard.press("Enter");
    await expectHintStage(panel, 1);
    await clickHintBody(page, 0.48);
    await expectHintStage(panel, 1);
    await panel.getByRole("button", { name: "下一個提示", exact: true }).focus();
    await page.keyboard.press("Space");
    await expectHintStage(panel, 2);
    await panel.locator(".hint-body").focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await expectHintStage(panel, 2);
    await panel.getByRole("button", { name: "收起提示" }).click();
    await expect(
      page.locator(
        ".board .hint-focus, .board .hint-observe, .board .hint-premise, .board .hint-target"
      )
    ).toHaveCount(0);
    await expect(given).toHaveClass(/selected/);
    expect(await boardData(page)).toEqual(before);
  });
}

test("reduced-motion coordinate focus stays still, and selection/dragging do not navigate", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, undefined);
  await page.locator("#hint-trigger").click();
  const panel = page.locator("#hint-panel");
  const ref = panel.locator(".hint-body .hint-reference").first();
  await ref.click();
  const focus = page.locator(".board .hint-focus");
  await expect(focus).toHaveCount(1);
  expect(await focus.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("none");
  await panel
    .locator(".hint-body p")
    .first()
    .evaluate((p) => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(p);
      selection.removeAllRanges();
      selection.addRange(range);
    });
  await clickHintBody(page, "right");
  await expectHintStage(panel, 1);
  await page.evaluate(() => window.getSelection().removeAllRanges());
  const rect = await panel.locator(".hint-body").boundingBox();
  await page.mouse.move(rect.x + rect.width - 5, rect.y + 20);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width - 5, rect.y + 50, { steps: 4 });
  await page.mouse.up();
  await expectHintStage(panel, 1);
});

test("hint entry settles a pending toolbar undo once and preserves later ring bindings", async ({
  page,
}) => {
  await openBoard(page);
  const first = page.locator('.board > .cell[data-i="0"]');
  await first.click();
  await page.keyboard.press("1");
  await expect(first).toHaveAttribute("data-value", "1");
  // Start both controls in the same browser task, before the travelling Undo
  // ring reaches its landing point. Hint preparation must finish it once.
  await page.evaluate(() => {
    document.getElementById("undo").click();
    document.getElementById("hint-trigger").click();
  });
  await expectHintStage(page.locator("#hint-panel"), 1);
  await expect(first).toHaveAttribute("data-value", "");
  await page.waitForTimeout(1100);
  await expect(first).toHaveAttribute("data-value", "");
  await page.locator("#hint-panel .hint-close").click();
  await page.locator("#redo").click();
  await expect(first).toHaveAttribute("data-value", "1");
  await page.locator("#undo").click();
  await expect(first).toHaveAttribute("data-value", "");
});

test("normal matching-candidate hover keeps the existing chip appearance", async ({ page }) => {
  await openBoard(page);
  await page.locator('.board > .cell[data-i="1"]').click();
  const matching = page.locator(".board .pencil-box.matching-number:not(.invisible)").first();
  await expect(matching).toBeVisible();
  const style = () =>
    matching.evaluate((el) => {
      const css = getComputedStyle(el);
      return { color: css.color, background: css.backgroundColor };
    });
  await page.mouse.move(1, 1);
  const before = await style();
  await matching.hover();
  expect(await style()).toEqual(before);
});
