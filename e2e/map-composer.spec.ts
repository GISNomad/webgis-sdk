import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, openExample } from './helpers';

const DEMO = 'map-composer';

test('在线制图：预览渲染、幅面切换与 PNG/PDF 导出', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openExample(page, DEMO);

  await expect(page.locator('.wgs-mc-panel')).toBeVisible();
  await expect.poll(() => page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => el.width,
  )).toBeGreaterThan(100);
  await expect(page.locator('.wgs-mc-status')).toContainText('实时预览');
  await expect(page.locator('.wgs-mc-status')).toContainText('1:');

  const legends = await page.evaluate(() => (window as unknown as {
    __page: { map: { getLayerLegend(id: string): unknown[] } };
  }).__page.map.getLayerLegend('composer-demo'));
  expect(legends.length).toBe(4);

  const before = await page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => ({ w: el.width, h: el.height }),
  );

  // 配置修改即时刷新预览
  const previewBefore = await page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => el.toDataURL(),
  );
  await page.locator('.wgs-mc-field input[data-key="title"]').fill('实时更新标题');
  await expect.poll(() => page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => el.toDataURL(),
  )).not.toBe(previewBefore);

  // 图例在地图框内部，切换锚点与开关即时刷新预览
  await expect(page.locator('.wgs-mc-field select[data-key="legendAnchor"]')).toBeVisible();
  const legendBefore = await page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => el.toDataURL(),
  );
  await page.locator('.wgs-mc-field select[data-key="legendAnchor"]').selectOption('top-left');
  await expect.poll(() => page.locator('.wgs-mc-preview canvas').evaluate(
    (el: HTMLCanvasElement) => el.toDataURL(),
  )).not.toBe(legendBefore);
  await page.locator('.wgs-mc-checks input[data-key="legend"]').uncheck();
  await expect(page.locator('.wgs-mc-field select[data-key="legendAnchor"]')).toBeHidden();
  await page.locator('.wgs-mc-checks input[data-key="legend"]').check();
  await expect(page.locator('.wgs-mc-field select[data-key="legendAnchor"]')).toBeVisible();

  // 地图缩放/平移后出图预览同步更新
  const statusBefore = await page.locator('.wgs-mc-status').textContent();
  await page.evaluate(() => {
    (window as unknown as { __page: { map: { fitBounds(b: number[]): void } } }).__page.map.fitBounds([116.36, 39.89, 116.43, 39.93]);
  });
  await expect.poll(() => page.locator('.wgs-mc-status').textContent()).not.toBe(statusBefore);

  await page.locator('.wgs-mc-field select[data-key="paper"]').selectOption('A3');
  await page.locator('.wgs-mc-field select[data-key="orientation"]').selectOption('portrait');
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __mapComposer: { getConfig(): Record<string, unknown> } }).__mapComposer.getConfig().paper,
  )).toBe('A3');
  await expect.poll(() => page.locator('.wgs-mc-status').textContent()).toContain('1:');

  const exported = await page.evaluate(async () => {
    const handle = (window as unknown as {
      __mapComposer: { exportBlob(format: string): Promise<Blob> };
    }).__mapComposer;
    const png = await handle.exportBlob('png');
    const pdf = await handle.exportBlob('pdf');
    return { pngType: png.type, pngSize: png.size, pdfType: pdf.type, pdfSize: pdf.size };
  });
  expect(exported.pngType).toBe('image/png');
  expect(exported.pngSize).toBeGreaterThan(1000);
  expect(exported.pdfType).toBe('application/pdf');
  expect(exported.pdfSize).toBeGreaterThan(1000);

  // 关闭后再次打开仍能正常预览
  await page.locator('.wgs-mc-close').click();
  await expect(page.locator('.wgs-mc-panel')).toBeHidden();
  await page.locator('.wgs-mc-launch').click();
  await expect(page.locator('.wgs-mc-panel')).toBeVisible();
  expect(before.w).toBeGreaterThan(0);
  await expectNoRuntimeErrors(page, DEMO);
  expect(errors).toEqual([]);
});
