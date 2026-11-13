import { test, expect } from "@playwright/test";
import { clickHintBody, expectHintStage, tapHintBody } from "./hint-story.js";
import { cell, openBoard, expectValue } from "./helpers.js";

// Games without a move are not saved, so a hint only survives a reload after the first move.
async function firstMove(page, index, digit) {
  await cell(page, index).click();
  await page.keyboard.press(String(digit));
  await expectValue(page, index, digit);
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "mobile" : "desktop", () => {
    test.use({
      viewport: mobile ? { width: 402, height: 874 } : { width: 1280, height: 900 },
      deviceScaleFactor: mobile ? 3 : 1,
      isMobile: mobile,
      hasTouch: mobile,
    });
    for (const stage of [0, 1, 2]) {
      test(`Resume preserves hint stage ${stage + 1} across pause, Journal and reload`, async ({
        page,
      }) => {
        await openBoard(page);
        await firstMove(page, 80, 8);
        await page.locator("#hint-trigger").click();
        await expectHintStage(page.locator("#hint-panel"), 1);
        for (let n = 0; n < stage; n++) await (mobile ? tapHintBody : clickHintBody)(page, 0.52);
        const title = await page.locator("#hint-panel .hint-body").innerText();
        await page.locator("#time-control").click();
        await expect(page.locator("#hint-panel")).toHaveAttribute("inert", "");
        await expect(page.locator("#hint-panel")).toHaveAttribute("aria-hidden", "true");
        await page.locator("#resume").click();
        await expectHintStage(page.locator("#hint-panel"), stage + 1);
        await expect(page.locator("#hint-panel .hint-body")).toHaveText(title);
        await page.locator(".dbtn").click();
        await expect(page.locator("#hint-panel")).toHaveCount(0);
        await page.getByRole("button", { name: /Unfinished/ }).click();
        await page
          .getByRole("button", { name: /^Resume / })
          .first()
          .click();
        await expectHintStage(page.locator("#hint-panel"), stage + 1);
        await page.reload();
        await page.getByRole("button", { name: "Start puzzle", exact: true }).click();
        await expectHintStage(page.locator("#hint-panel"), stage + 1);
        await expect(page.locator("#hint-panel .hint-body")).toHaveText(title);
        await page.getByRole("button", { name: "收起提示", exact: true }).click();
        await page.reload();
        await page.getByRole("button", { name: "Start puzzle", exact: true }).click();
        await expect(page.locator("#hint-panel")).toHaveCount(0);
        await page.locator("#hint-trigger").click();
        await expectHintStage(page.locator("#hint-panel"), 1);
      });
    }
  });
}

test("custom puzzle reopen keeps each puzzle's own hint and explicit Escape close", async ({
  page,
}) => {
  const second =
    "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
  await openBoard(page);
  await firstMove(page, 80, 8);
  const firstURL = page.url();
  await page.locator("#hint-trigger").click();
  await expectHintStage(page.locator("#hint-panel"), 1);
  await clickHintBody(page, 0.52);
  await expectHintStage(page.locator("#hint-panel"), 2);
  await openBoard(page, `./?q=${second}`);
  await firstMove(page, 2, 4);
  await expect(page.locator("#hint-panel")).toHaveCount(0);
  await page.locator("#hint-trigger").click();
  await expectHintStage(page.locator("#hint-panel"), 1);
  await clickHintBody(page, 0.52);
  await clickHintBody(page, 0.52);
  await expectHintStage(page.locator("#hint-panel"), 3);
  await openBoard(page, firstURL);
  await expectHintStage(page.locator("#hint-panel"), 2);
  await page.keyboard.press("Escape");
  await expect(page.locator("#hint-trigger")).toBeFocused();
  await page.locator("#time-control").click();
  await page.locator("#resume").click();
  await expect(page.locator("#hint-panel")).toHaveCount(0);
  await openBoard(page, `./?q=${second}`);
  await expectHintStage(page.locator("#hint-panel"), 3);
});

test("saved reading does not survive an answer changed before reload", async ({ page }) => {
  await openBoard(page);
  await firstMove(page, 80, 8);
  await page.locator("#hint-trigger").click();
  await expectHintStage(page.locator("#hint-panel"), 1);
  await clickHintBody(page, 0.52);
  await expectHintStage(page.locator("#hint-panel"), 2);
  await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("sudoku-bank-custom-v1"));
    const entry = Object.values(store.slots)[0];
    entry.snapshot.answers = "4" + entry.snapshot.answers.slice(1);
    localStorage.setItem("sudoku-bank-custom-v1", JSON.stringify(store));
  });
  await page.reload();
  await page.getByRole("button", { name: "Start puzzle", exact: true }).click();
  await expect(page.locator('.board > .cell[data-i="0"]')).toHaveAttribute("data-value", "4");
  await expect(page.locator("#hint-panel")).toHaveCount(0);
  await page.locator("#hint-trigger").click();
  await expectHintStage(page.locator("#hint-panel"), 1);
});

test("Resume keeps the page the player paged back to and the pages already seen", async ({
  page,
}) => {
  await openBoard(page);
  await firstMove(page, 80, 8);
  const panel = page.locator("#hint-panel");
  await page.locator("#hint-trigger").click();
  await expectHintStage(page.locator("#hint-panel"), 1);
  await clickHintBody(page, 0.52);
  await clickHintBody(page, 0.52);
  await clickHintBody(page, 0.48);
  await expectHintStage(panel, 2);
  const dots = () =>
    panel.locator(".hint-progress span").evaluateAll((el) => el.map((d) => d.className));
  const before = await dots();
  expect(before.map((c) => c.includes("seen"))).toEqual([true, false, true]);
  await page.locator("#time-control").click();
  await page.locator("#resume").click();
  await expectHintStage(panel, 2);
  expect(await dots()).toEqual(before);
  await page.reload();
  await page.getByRole("button", { name: "Start puzzle", exact: true }).click();
  await expectHintStage(panel, 2);
  expect(await dots()).toEqual(before);
});
