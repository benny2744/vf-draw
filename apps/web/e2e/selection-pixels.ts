import type { Page } from "@playwright/test";

/** Handle-blue pixels across every canvas layer: the selection outline and its resize handles. */
export async function selectionBluePixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvases = document.querySelector('[data-testid="deviva-draw-canvas-host"]')!.querySelectorAll("canvas");
    let total = 0;
    for (const canvas of canvases) {
      const data = canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
        if (a > 100 && b > 180 && r < 120 && g > 90 && g < 190) total++;
      }
    }
    return total;
  });
}
