import { expect } from "@playwright/test";

export async function hintBodyPoint(page, position) {
  const point = await page.locator("#hint-panel .hint-body").evaluate((el, position) => {
    const rect = el.getBoundingClientRect();
    const x =
      rect.left +
      (position === "left"
        ? 4
        : position === "right"
          ? el.clientWidth - 4
          : el.clientWidth * position);
    // Exercise ordinary reading-area taps, not a coordinate button that would
    // intercept pointer input and suppress the gesture under test.
    for (const offset of [4, 12, 24, el.clientHeight / 2, el.clientHeight - 4]) {
      const y = rect.top + offset;
      const hit = document.elementFromPoint(x, y);
      if (hit?.closest(".hint-body") === el && !hit.closest("button, a")) return { x, y };
    }
    return null;
  }, position);
  expect(point, `a non-interactive reading-area point at ${position}`).not.toBeNull();
  return point;
}
export function expectHintStage(panel, stage) {
  return expect(panel.locator(".hint-progress")).toHaveAccessibleName(`第 ${stage} 步，共 3 步`);
}

export async function clickHintBody(page, position) {
  const { x, y } = await hintBodyPoint(page, position);
  await page.mouse.click(x, y);
}

export async function tapHintBody(page, position) {
  const { x, y } = await hintBodyPoint(page, position);
  await page.touchscreen.tap(x, y);
}
