import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { selectionBluePixels } from "./selection-pixels";

async function ink(page: Page, x: number, y: number, endX: number, endY: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (x !== endX || y !== endY) await page.mouse.move(endX, endY, { steps: 8 });
  await page.mouse.up();
}

async function savedInk(page: Page) {
  return page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem("devivadraw:autosave:v1") ?? "null");
    const scene = doc?.pages ? doc.pages[0].scene : doc;
    return (scene?.elements ?? []).filter((element: { type: string; isDeleted: boolean }) => element.type === "freedraw" && !element.isDeleted);
  });
}

test("continuous pen, future styles and deliberate selection", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("toolbar-freedraw-tool").click();
  await ink(page, 500, 300, 700, 400);
  await expect(page.getByTestId("toolbar-freedraw-tool")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("layer-action-bring-to-front")).toHaveCount(0);
  await ink(page, 600, 350, 680, 310);
  await ink(page, 620, 340, 620, 340);
  await expect(page.getByTestId("layer-action-bring-to-front")).toHaveCount(0);
  await expect.poll(async () => (await savedInk(page)).length).toBe(3);
  const before = await savedInk(page);
  await page.getByTestId("stroke-width-extra-bold").click();
  await ink(page, 500, 460, 700, 460);
  await expect.poll(async () => (await savedInk(page)).length).toBe(4);
  const after = await savedInk(page);
  // The pixel detector must not mistake blue ink for selection handles.
  expect(after.map((element: { strokeColor: string }) => element.strokeColor)).toEqual(Array(4).fill("#1e1e1e"));
  expect(after[0].strokeWidth).toBe(before[0].strokeWidth);
  expect(after[2].strokeWidth).toBe(before[2].strokeWidth);
  expect(after[3].strokeWidth).toBe(4);
  // Autosave confirms the strokes exist; allow the canvas to paint before checking absence.
  await page.waitForTimeout(300);
  expect(await selectionBluePixels(page)).toBe(0);
  await page.getByTestId("toolbar-select-tool").click();
  await page.mouse.click(540, 320);
  await expect(page.getByTestId("layer-action-bring-to-front")).toBeVisible();
  await expect.poll(async () => await selectionBluePixels(page)).toBeGreaterThan(0);
  await page.keyboard.press("p");
  await expect(page.getByTestId("toolbar-freedraw-tool")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("layer-action-bring-to-front")).toHaveCount(0);
  await expect.poll(async () => await selectionBluePixels(page)).toBe(0);
});
