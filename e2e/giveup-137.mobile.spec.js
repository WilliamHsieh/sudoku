import { expect, test } from "@playwright/test";
import { seed } from "./bank-fixture.js";

const options = (page) => page.getByRole("dialog", { name: "Options", exact: true });
const more = (page) => page.getByRole("button", { name: "More", exact: true });
const actionRow = (page, label) => options(page).getByRole("button", { name: label, exact: true });
const confirm = (page) => page.getByRole("alertdialog");
const cancel = (page) => confirm(page).getByRole("button", { name: "Cancel" });

async function resume(page, fixture = {}) {
  const target = await seed(page, { mode: "hard", time: 755, ...fixture });
  await page.getByRole("button", { name: /Unfinished/ }).tap();
  await page
    .getByRole("button", { name: /Resume .* · Hard/ })
    .filter({ has: page.locator(".uf-time", { hasText: /^12:35$/ }) })
    .tap();
  await expect(page.locator(".board > .cell")).toHaveCount(81);
  return target;
}

async function hiddenActions(page, trigger = more(page)) {
  await trigger.tap();
  await expect(options(page)).toBeVisible();
  await expect(actionRow(page, "Show answer")).toHaveCount(0);
  await expect(actionRow(page, "Give up")).toHaveCount(0);
}

async function expectUsesToken(locator, property, token) {
  await expect
    .poll(() =>
      locator.evaluate(
        (element, { property, token }) => {
          const probe = document.createElement("span");
          probe.style.color = `var(${token})`;
          element.append(probe);
          const expected = getComputedStyle(probe).color;
          const actual = getComputedStyle(element).getPropertyValue(property);
          probe.remove();
          return actual === expected;
        },
        { property, token }
      )
    )
    .toBe(true);
}

test("Options lists the two actions between the switches and Restart", async ({ page }) => {
  await resume(page);
  await more(page).tap();
  await expect(options(page).locator(".list button b")).toHaveText([
    "Single-candidate cue",
    "Tap to fill",
    "Show answer",
    "Give up",
    "Restart puzzle",
  ]);
  for (const label of ["Show answer", "Give up"]) {
    const row = actionRow(page, label);
    await expect(row).toHaveCSS("min-height", "52px");
    await expect(row.locator("b")).toHaveCSS("font-weight", "600");
    await expectUsesToken(row, "color", "--ui-ink");
    await expect(row.locator("svg")).toHaveCSS("width", "20px");
  }
  await expect(options(page).getByLabel("Appearance")).toBeVisible();
  await expect(options(page).getByRole("button", { name: "Done" })).toBeVisible();
});

for (const entry of [
  {
    label: "Show answer",
    title: "Show the answer?",
    body: "The rest of the board fills in. This puzzle won’t count as solved.",
    token: "--primary",
  },
  {
    label: "Give up",
    title: "Give up this puzzle?",
    body: "You go back without seeing the answer. It won’t count as solved.",
    token: "--danger",
  },
]) {
  test(`${entry.label} uses the shared dialog, cancel paths and focus rules`, async ({ page }) => {
    const target = await resume(page);
    const empty = page.locator(`.board > .cell[data-i="${target.last}"]`);
    await more(page).tap();
    const row = actionRow(page, entry.label);
    await row.tap();
    await expect(confirm(page)).toHaveAccessibleName(entry.title);
    await expect(confirm(page)).toHaveAccessibleDescription(entry.body);
    const accept = confirm(page).getByRole("button", { name: entry.label });
    await expectUsesToken(accept, "background-color", entry.token);
    await expectUsesToken(accept, "color", "--on-accent");
    await expect(cancel(page)).toBeFocused();
    await expect(cancel(page)).toHaveCSS("outline-style", "none");
    await expect(accept).toHaveCSS("outline-style", "none");
    await cancel(page).tap();
    await expect(confirm(page)).toBeHidden();
    await expect(options(page)).toBeVisible();
    await expect(row).toBeFocused();
    await expect(empty).toHaveAttribute("data-value", "");

    await options(page).evaluate((sheet) =>
      Promise.all(sheet.getAnimations().map((animation) => animation.finished.catch(() => {})))
    );
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(row).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(cancel(page)).toBeFocused();
    await expect(cancel(page)).toHaveCSS("outline-style", "solid");
    await expect(cancel(page)).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("Escape");
    await expect(confirm(page)).toBeHidden();
    await expect(options(page)).toBeVisible();
    await expect(row).toBeFocused();
    await expect(empty).toHaveAttribute("data-value", "");

    await row.tap();
    await expect(confirm(page)).toBeVisible();
    await page.touchscreen.tap(12, 88);
    await expect(confirm(page)).toBeHidden();
    await expect(options(page)).toBeVisible();
    await expect(empty).toHaveAttribute("data-value", "");
    await options(page).getByRole("button", { name: "Done" }).tap();
    await expect(options(page)).toBeHidden();
    await page.getByRole("button", { name: "Back", exact: true }).tap();
    await expect(page.getByRole("button", { name: /Resume .* · Hard/ })).toBeVisible();
  });
}

test("Show answer fills the board and returns without a solve", async ({ page }) => {
  const target = await resume(page);
  await more(page).tap();
  await actionRow(page, "Show answer").tap();
  await confirm(page).getByRole("button", { name: "Show answer" }).tap();

  await expect(page.getByRole("heading", { name: /Answer shown.*Hard/ })).toBeVisible();
  const pill = page.getByRole("button", { name: "Answer shown", exact: true });
  await expect(pill.locator("svg circle")).toHaveAttribute("r", "3");
  await expectUsesToken(pill.locator(".answer-shown"), "color", "--ui-soft");
  await expect(page.locator(".sv-live")).toHaveText("Answer shown.");
  await expect(page.getByText("Not counted as solved", { exact: true })).toBeVisible();

  const revealed = page.locator(`.cell[data-i="${target.last}"] .pen-box`);
  await expect(revealed).toHaveText(String(target.digit));
  await expectUsesToken(revealed, "color", "--blue");
  await expect(page.locator(".pen-box.revealed")).toHaveCount(1);
  await expectUsesToken(
    page.locator(".pen-box:not(.given, .revealed)").first(),
    "color",
    "--answer-ink"
  );
  await expectUsesToken(page.locator(".pen-box.given").first(), "color", "--given-ink");

  await expect(page.locator(".sv-feel, .sv-best")).toHaveCount(0);
  const stats = page.locator(".sv-panel dl");
  await expect(stats.locator("dt")).toHaveText(["puzzle level"]);
  await expect(stats.locator("dd")).toHaveText(["L3"]);
  const center = (box) => box.x + box.width / 2;
  expect(
    Math.abs(center(await stats.boundingBox()) - center(await stats.locator("dd").boundingBox()))
  ).toBeLessThan(1);
  await hiddenActions(page, page.locator("header [data-more]"));
  await options(page).getByRole("button", { name: "Done" }).tap();
  await expect(options(page)).toBeHidden();
  await page.getByRole("button", { name: "Done" }).tap();
  await expect(page.getByRole("heading", { name: "Unfinished" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Resume .* · Hard/ })).toHaveCount(0);
});

test("Give up removes the attempt and the toast clears", async ({ page }) => {
  await resume(page, { extra: true });
  const toast = page.getByRole("status").filter({ hasText: "Gave up · not counted as solved" });
  await more(page).tap();
  await actionRow(page, "Give up").tap();
  await confirm(page).getByRole("button", { name: "Give up" }).tap();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCSS("bottom", "12px");
  await expect(page.getByRole("heading", { name: "Unfinished" })).toBeVisible();
  const remaining = page.getByRole("button", { name: /Resume .* · Hard/ });
  await expect(remaining).toHaveCount(1);
  await expect(remaining).toContainText("2:03");
  await expect(page.getByText("Answer shown", { exact: true })).toHaveCount(0);
  await expect(toast).toBeHidden();
});

test("the two actions are hidden once solved", async ({ page }) => {
  const target = await resume(page);
  await page.locator(`.cell[data-i="${target.last}"]`).tap();
  await page.keyboard.press(String(target.digit));
  await expect(page.getByRole("heading", { name: /Solved.*Hard/ })).toBeVisible();
  await hiddenActions(page, page.locator("header [data-more]"));
});

test("the two actions are hidden during a bank replay", async ({ page }) => {
  await resume(page, { replay: true });
  await hiddenActions(page);
});

test("the two actions are hidden during a Custom replay", async ({ page }) => {
  await seed(page, { custom: true, replay: true });
  await page.getByRole("button", { name: /Unfinished/ }).tap();
  await page.getByRole("button", { name: /Resume .* · Custom #1/ }).tap();
  await hiddenActions(page);
});
