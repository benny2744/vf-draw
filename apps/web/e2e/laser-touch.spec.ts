import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("a stationary finger points without opening the context menu, then fades on lift", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("toolbar-more").tap();
  await page.getByTestId("more-laser-tool").tap();
  const touch = await page.context().newCDPSession(page);
  const redAtTip = () => page.evaluate(() => {
    const canvas = [...document.querySelectorAll<HTMLCanvasElement>('[data-testid="deviva-draw-canvas-host"] canvas')].at(-1)!;
    const ratio = canvas.width / canvas.clientWidth;
    const [r, g, b, a] = canvas.getContext("2d")!.getImageData(193 * ratio, 300 * ratio, 1, 1).data;
    return r! > 200 && g! < 120 && b! < 120 && a! > 120;
  });
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 190, y: 300 }] });
  await expect.poll(redAtTip).toBe(true);
  await page.waitForTimeout(800);
  await expect(page.getByTestId("context-menu")).toHaveCount(0);
  expect(await redAtTip()).toBe(true);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(redAtTip).toBe(false);
});
