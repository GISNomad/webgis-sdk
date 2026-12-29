import { test, expect } from '@playwright/test';

/** 读取全部 ECharts 叠加层画布的非透明像素数与颜色均值 */
async function chartStats(page: import('@playwright/test').Page): Promise<{ count: number; pixels: number; avg: number[] }> {
  return page.evaluate(() => {
    const canvases = [...document.querySelectorAll<HTMLCanvasElement>('.wgs-echarts-overlay canvas')];
    let pixels = 0, r = 0, g = 0, b = 0;
    for (const c of canvases) {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4 * 4) {
        if (d[i + 3] > 20) { pixels++; r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      }
    }
    return { count: canvases.length, pixels, avg: pixels ? [Math.round(r / pixels), Math.round(g / pixels), Math.round(b / pixels)] : [0, 0, 0] };
  });
}

async function panMap(page: import('@playwright/test').Page): Promise<void> {
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.move(530, 340, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(700);
}

for (const id of ['ol-echarts-scatter', 'ol-echarts-lines', 'ol-echarts-custom']) {
  test(`OL ECharts 联动：${id}`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`/example.html?demo=${id}`);
    await expect(page.locator('.wgs-echarts-overlay')).toBeVisible();
    await page.waitForTimeout(2500);
    const before = await chartStats(page);
    expect(before.count).toBeGreaterThan(0);
    expect(before.pixels).toBeGreaterThan(500);
    await panMap(page);
    const after = await chartStats(page);
    expect(after.pixels).toBeGreaterThan(300);
    expect(pageErrors).toEqual([]);
  });
}

for (const id of ['cesium-echarts-scatter', 'cesium-echarts-lines', 'cesium-echarts-custom']) {
  test(`Cesium ECharts 三维联动：${id}`, async ({ page }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`/example.html?demo=${id}`);
    await expect(page.locator('.wgs-echarts-overlay')).toBeVisible();
    await page.waitForTimeout(3200);
    const before = await chartStats(page);
    expect(before.count).toBeGreaterThan(0);
    expect(before.pixels).toBeGreaterThan(500);
    await panMap(page);
    const after = await chartStats(page);
    expect(after.pixels).toBeGreaterThan(300);
    expect(pageErrors).toEqual([]);
  });
}

test('ECharts setOption 配色切换与移除重建（OL）', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto('/example.html?demo=ol-echarts-scatter');
  await expect(page.locator('#r-controls')).toContainText('12 个站点');
  await page.waitForTimeout(2500);
  const yellow = await chartStats(page);
  expect(yellow.avg[0]).toBeGreaterThan(yellow.avg[2]);

  await page.getByRole('button', { name: '切换配色' }).click();
  await page.waitForTimeout(600);
  const blue = await chartStats(page);
  expect(blue.avg[2]).toBeGreaterThan(blue.avg[0]);

  await page.getByRole('button', { name: '移除图层' }).click();
  await expect(page.locator('.wgs-echarts-overlay')).toHaveCount(0);
  await page.getByRole('button', { name: '重建图层' }).click();
  await expect(page.locator('.wgs-echarts-overlay')).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});
