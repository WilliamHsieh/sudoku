import { test, expect } from "@playwright/test";
import { cell, openBoard } from "./helpers.js";
import { expectHintStage, hintBodyPoint, tapHintBody } from "./hint-story.js";
import { openPhaseThreeCase, phaseThreeCases } from "./phase-three-cases.js";

test.use({ colorScheme: "light" });

const trigger = (page) => page.locator("#hint-trigger");
const hintPanel = (page) => page.locator("#hint-panel");
const openHint = async (page) => {
  await trigger(page).tap();
  const panel = hintPanel(page);
  await expectHintStage(panel, 1);
  return panel;
};

const blue = ["rgb(42, 86, 198)", "1"];
const paleBlue = ["rgb(42, 86, 198)", "0.45"];
const grey = ["rgb(220, 215, 205)", "1"];

function expectSegments(panel, colors) {
  return expect
    .poll(() =>
      panel.locator(".hint-progress span").evaluateAll((segments) =>
        segments.map((segment) => {
          const { backgroundColor, opacity } = getComputedStyle(segment);
          return [backgroundColor, opacity];
        })
      )
    )
    .toEqual(colors);
}

async function expectHiddenStepButtons(panel) {
  const buttons = await panel.locator(".hint-step").all();
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    await expect(button).toHaveCSS("opacity", "0");
    await expect(button).toHaveCSS("outline-style", "none");
  }
}

async function expectFocusedStepButton(panel, button, side) {
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("opacity", "1");
  await expect(button).toHaveCSS("border-radius", "50%");
  await expect(button).toHaveCSS("border-width", "1px");
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-width", "2px");
  await expect(button).toHaveCSS("outline-offset", "2px");
  await expect(button.locator("svg")).toHaveCSS("width", "20px");
  await expect(button.locator("svg")).toHaveCSS("height", "20px");

  const { x, y, width, height } = await button.boundingBox();
  expect(width).toBe(44);
  expect(height).toBe(44);
  const panelBox = await panel.boundingBox();
  expect(side === "left" ? x - panelBox.x : panelBox.x + panelBox.width - x - width).toBe(24);

  const ring = { left: x - 4, top: y - 4, right: x + width + 4, bottom: y + height + 4 };
  const content = panel.locator(".hint-head > span, .hint-body > *, .hint-actions button");
  for (const element of await content.all()) {
    const box = await element.boundingBox();
    expect(
      ring.right <= box.x ||
        ring.left >= box.x + box.width ||
        ring.bottom <= box.y ||
        ring.top >= box.y + box.height
    ).toBe(true);
  }
}

test("tap halves page near the middle and preserve apply, undo, and close", async ({ page }) => {
  await openBoard(page);
  const panel = await openHint(page);
  await expectSegments(panel, [blue, grey, grey]);
  await expectHiddenStepButtons(panel);
  const next = panel.getByRole("button", { name: "下一個提示" });
  await next.focus();
  await expect(next).toBeFocused();
  await expectHiddenStepButtons(panel);
  await expect(panel.locator(".hint-footer")).toHaveCount(0);
  const ref = panel.locator(".hint-reference").first();
  const affected = cell(page, Number(await ref.getAttribute("data-cell")));
  await ref.tap();
  await expect(affected).toHaveClass(/hint-focus/);
  await expectHintStage(panel, 1);

  await tapHintBody(page, 0.48);
  await expectHintStage(panel, 1);
  await panel.locator(".hint-head").tap();
  await panel.locator(".hint-progress").tap();
  await expectHintStage(panel, 1);
  await tapHintBody(page, 0.52);
  await expectHintStage(panel, 2);
  await expectSegments(panel, [paleBlue, blue, grey]);
  await expectHiddenStepButtons(panel);
  await expect(panel.locator(".hint-source-footer a")).toBeInViewport();
  await tapHintBody(page, 0.48);
  await expectHintStage(panel, 1);
  await expectSegments(panel, [blue, paleBlue, grey]);
  await tapHintBody(page, 0.52);
  await tapHintBody(page, 0.52);
  await expectHintStage(panel, 3);
  await expectSegments(panel, [paleBlue, paleBlue, blue]);
  await expectHiddenStepButtons(panel);
  await tapHintBody(page, 0.52);
  await expectHintStage(panel, 3);

  const apply = panel.getByRole("button", { name: "套用這一步" });
  const undo = panel.getByRole("button", { name: "復原這一步" });
  const back = panel.getByRole("button", { name: "回到棋盤" });
  const value = await affected.getAttribute("data-value");
  const bodyBox = await panel.locator(".hint-body").boundingBox();
  const applyBox = await apply.boundingBox();
  expect(applyBox.y).toBeGreaterThanOrEqual(bodyBox.y + bodyBox.height);
  expect(applyBox.width).toBe(bodyBox.width);
  await apply.tap();
  await expect(affected).not.toHaveAttribute("data-value", value);
  await expect(panel.getByRole("heading", { name: "這一步已完成" })).toBeVisible();
  await expect(panel.locator(".hint-progress")).toHaveCount(0);
  for (const position of [0.48, 0.52]) await tapHintBody(page, position);
  await expect(panel.getByRole("heading", { name: "這一步已完成" })).toBeVisible();
  await expect(undo).toBeVisible();
  await expect(back).toBeVisible();
  await expect(back).toHaveCSS("outline-style", "none");
  await expect(undo).toHaveCSS("outline-style", "none");
  await undo.tap();
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  await expect(affected).toHaveAttribute("data-value", value);

  await openHint(page);
  await tapHintBody(page, 0.52);
  await tapHintBody(page, 0.52);
  await apply.tap();
  await back.tap();
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
  await expect(affected).not.toHaveAttribute("data-value", value);

  await openHint(page);
  const close = panel.getByRole("button", { name: "收起提示" });
  const closeBox = await close.boundingBox();
  expect(closeBox.width).toBe(32);
  expect(closeBox.height).toBe(32);
  // Tap inside the 44px target, four pixels beyond the original visual box.
  await page.touchscreen.tap(closeBox.x + closeBox.width + 4, closeBox.y + closeBox.height / 2);
  await expect(panel).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test("Tab reaches both story buttons and paging updates the live announcement", async ({
  page,
}) => {
  await openBoard(page);
  const panel = await openHint(page);
  const close = panel.getByRole("button", { name: "收起提示" });
  const previous = panel.getByRole("button", { name: "上一個提示" });
  const next = panel.getByRole("button", { name: "下一個提示" });
  const announcement = panel.locator(".step-announcement");
  await expect(trigger(page)).toHaveCSS("outline-style", "none");
  await expect(close).toHaveCSS("outline-style", "none");
  await expect(announcement).toHaveAttribute("aria-live", "polite");
  await expect(announcement).toHaveAttribute("aria-atomic", "true");
  await expect(announcement).toHaveText("第 1 步，共 3 步");

  await expect(previous).toHaveCount(0);
  const body = panel.locator(".hint-body");
  const bodyBox = await body.boundingBox();
  await close.focus();
  await page.keyboard.press("Tab");
  await expectFocusedStepButton(panel, next, "right");
  expect(await body.boundingBox()).toEqual(bodyBox);
  await page.keyboard.press("Enter");
  await expectHintStage(panel, 2);
  await expect(announcement).toHaveText("第 2 步，共 3 步");
  await page.keyboard.press("Shift+Tab");
  await expectFocusedStepButton(panel, previous, "left");
  await expect(next).toHaveCSS("opacity", "0");
  await page.keyboard.press("Tab");
  await expectFocusedStepButton(panel, next, "right");
  await page.keyboard.press("Space");
  await expectHintStage(panel, 3);
  await expect(announcement).toHaveText("第 3 步，共 3 步");
  await expect(next).toHaveCount(0);
  await expectFocusedStepButton(panel, previous, "left");
  const apply = panel.getByRole("button", { name: "套用這一步" });
  const previousBox = await previous.boundingBox();
  expect((await apply.boundingBox()).y - previousBox.y - previousBox.height).toBe(12);
  await page.keyboard.press("Tab");
  await expect(body).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(previous).toBeFocused();
  await page.keyboard.press("Enter");
  await expectHintStage(panel, 2);
  await expect(announcement).toHaveText("第 2 步，共 3 步");
  await page.keyboard.press("Space");
  await expectHintStage(panel, 1);
  await expect(announcement).toHaveText("第 1 步，共 3 步");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expectHintStage(panel, 3);
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("heading", { name: "這一步已完成" })).toBeVisible();
  await expect(panel.locator(".hint-step")).toHaveCount(0);
});

test("dragging and scrolling in the right half keep a long proof on the same step", async ({
  page,
}) => {
  const example = phaseThreeCases.find(
    (entry) => entry.id === "aligned-pair-exclusion" && entry.width === 390
  );
  await openPhaseThreeCase(page, example);
  const panel = await openHint(page);
  await tapHintBody(page, 0.52);
  await expectHintStage(panel, 2);
  const body = panel.locator(".hint-body");
  const point = await hintBodyPoint(page, "right");
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x, point.y + 65, { steps: 5 });
  await page.mouse.up();
  await expectHintStage(panel, 2);
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  // Scroll while the pointer stays still. Mobile WebKit does not support wheel input.
  await body.evaluate(
    (el) =>
      new Promise((resolve) => {
        el.addEventListener("scroll", resolve, { once: true });
        el.scrollBy(0, 180);
      })
  );
  await page.mouse.up();
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expectHintStage(panel, 2);
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await tapHintBody(page, 0.52);
  await expectHintStage(panel, 3);
  await expect(body).toHaveJSProperty("scrollTop", 0);
});

test("the guide opens separately only during reasoning and never pages the story", async ({
  page,
  context,
}) => {
  const url = "https://sudoku.coach/en/learn/naked-pair";
  await context.route(url, (route) => route.fulfill({ contentType: "text/html", body: "Guide" }));
  await openBoard(
    page,
    "./?q=519876342642000897378924165164537928295481673783692451937040006806009704401760009"
  );
  const panel = await openHint(page);
  const guide = panel.getByRole("link");
  await expect(guide).toHaveCount(0);
  await tapHintBody(page, "right");
  await expectHintStage(panel, 2);
  await expect(guide).toHaveText("查看教學：Naked Pair · Sudoku.Coach");
  await expect(guide).toHaveAttribute("href", url);
  await expect(guide).toHaveAttribute("target", "_blank");
  await expect(guide).toHaveAttribute("rel", "noopener noreferrer");
  const [tab] = await Promise.all([context.waitForEvent("page"), guide.tap()]);
  await expect(tab).toHaveURL(url);
  await tab.close();
  await expectHintStage(panel, 2);
  await tapHintBody(page, "right");
  await expectHintStage(panel, 3);
  await expect(guide).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "套用這一步" })).toBeVisible();
});
