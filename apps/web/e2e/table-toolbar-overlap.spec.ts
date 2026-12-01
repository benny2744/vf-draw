import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true });

test("the toolbar stays usable when a new table cell opens behind it", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const draw = page.getByTestId("toolbar-freedraw-tool");
  await expect(draw).toBeVisible();
  await page.getByTestId("toolbar-more").tap();
  await page.getByTestId("more-table-tool").tap();
  const button = await draw.boundingBox();
  if (!button) throw new Error("Draw button has no position");
  // Placing a default table here makes its first cell overlap Draw.
  await page.touchscreen.tap(button.x + button.width / 2 + 112, button.y + button.height / 2 + 45);

  const editor = page.getByTestId("table-cell-editor");
  await expect(editor).toBeFocused();
  await editor.fill("saved cell");
  // A normal tap must reach the tool and commit the cell.
  await draw.tap({ timeout: 1500 });
  await expect(draw).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem("devivadraw:autosave:v1") ?? "null");
    const scene = doc?.pages ? doc.pages[0].scene : doc;
    return scene?.elements.find((element: { type: string; isDeleted: boolean }) => element.type === "table" && !element.isDeleted)?.cells[0][0];
  })).toBe("saved cell");
});

test("the editor receives taps and saves text when its cell is clear of chrome", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("toolbar-more").tap();
  await page.getByTestId("more-table-tool").tap();
  await page.touchscreen.tap(600, 350);

  const editor = page.getByTestId("table-cell-editor");
  await expect(editor).toBeFocused();
  const rect = await editor.boundingBox();
  if (!rect) throw new Error("Table editor has no position");
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-testid"), {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  });
  expect(hit).toBe("table-cell-editor");
  await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await expect(editor).toBeFocused();
  await editor.fill("edited away from toolbar");
  await page.getByTestId("toolbar-freedraw-tool").tap();
  await expect(editor).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem("devivadraw:autosave:v1") ?? "null");
    const scene = doc?.pages ? doc.pages[0].scene : doc;
    return scene?.elements.find((element: { type: string; isDeleted: boolean }) => element.type === "table" && !element.isDeleted)?.cells[0][0];
  })).toBe("edited away from toolbar");
});
