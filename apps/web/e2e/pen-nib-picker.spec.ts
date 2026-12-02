import { expect, test } from "@playwright/test";

for (const layout of ["desktop", "mobile"] as const) {
  test(`${layout}: the selected pen type is saved and used for new strokes`, async ({ browser }) => {
    const context = await browser.newContext(layout === "mobile"
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1100, height: 820 } });
    const page = await context.newPage();
    try {
      await page.goto("/");
      const draw = page.getByTestId(layout === "mobile" ? "bottom-toolbar-freedraw-tool" : "toolbar-freedraw-tool");
      await draw.click();
      if (layout === "mobile") await page.getByTestId("mobile-properties-toggle").click();

      const picker = page.getByTestId("pen-nib-select");
      await expect(picker).toHaveValue("chisel");
      await expect(picker.locator("option")).toHaveText(["Chisel marker", "Pen", "Round fineliner", "Fine fountain"]);
      if (layout === "mobile") await page.getByTestId("mobile-properties-toggle").click();

      const x = layout === "mobile" ? 290 : 500;
      const drawLine = async (y: number) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 30, y + 10, { steps: 10 });
        await page.mouse.up();
      };
      await drawLine(400);
      if (layout === "mobile") await page.getByTestId("mobile-properties-toggle").click();
      await picker.selectOption("fountain");
      if (layout === "mobile") await page.getByTestId("mobile-properties-toggle").click();
      await drawLine(445);

      await expect.poll(() => page.evaluate(() => {
        const document = JSON.parse(localStorage.getItem("devivadraw:autosave:v1") ?? "null");
        const scene = document?.pages ? document.pages[0].scene : document;
        return scene?.elements.filter((element: { type: string }) => element.type === "freedraw")
          .map((stroke: { penNib: string }) => stroke.penNib);
      })).toEqual(["chisel", "fountain"]);

      await page.reload();
      await draw.click();
      if (layout === "mobile") await page.getByTestId("mobile-properties-toggle").click();
      await expect(page.getByTestId("pen-nib-select")).toHaveValue("fountain");
    } finally {
      await context.close();
    }
  });
}
