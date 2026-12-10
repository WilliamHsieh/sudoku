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
    const controls = [...el.querySelectorAll("button, a")].map((control) =>
      control.getBoundingClientRect()
    );
    // Touch targeting can snap to a nearby coordinate button.
    const clearance = 18;
    for (let offset = 24; offset < el.clientHeight - 12; offset += 8) {
      const y = rect.top + offset;
      const nearControl = controls.some(
        (bounds) =>
          x > bounds.left - clearance &&
          x < bounds.right + clearance &&
          y > bounds.top - clearance &&
          y < bounds.bottom + clearance
      );
      if (!nearControl && document.elementFromPoint(x, y)?.closest(".hint-body") === el)
        return { x, y };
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
