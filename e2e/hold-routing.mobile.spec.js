import { test, expect } from "@playwright/test";
import { cell, openBoard, switchNotesMode } from "./helpers.js";

test("synthetic pointer routing joins an off-key hold and a board contact", async ({ page }) => {
  await openBoard(page);
  await switchNotesMode(page, "Manual");
  await page.locator('.key[data-d="5"]').click();
  await page.evaluate(() => {
    HTMLElement.prototype.setPointerCapture = () => {};
  });
  async function pointer(locator, type, pointerId) {
    const box = await locator.boundingBox();
    await locator.dispatchEvent(type, {
      pointerType: "touch",
      pointerId,
      isPrimary: pointerId === 1,
      button: 0,
      clientX: box.x + box.width / 2,
      clientY: box.y + box.height / 2,
      bubbles: true,
      cancelable: true,
    });
  }
  const anchor = cell(page, 41);
  const marker = cell(page, 42);
  await pointer(anchor, "pointerdown", 1);
  await page.waitForTimeout(300);
  await pointer(marker, "pointerdown", 2);
  await pointer(marker, "pointerup", 2);
  await expect(marker).toHaveAttribute("data-notes", "5");
  await expect(page.locator("#undo")).toBeDisabled();
  await pointer(anchor, "pointerup", 1);
  await expect(page.locator("#undo")).toBeEnabled();
  await page.locator("#undo").click();
  await expect(marker).toHaveAttribute("data-notes", "");
});
