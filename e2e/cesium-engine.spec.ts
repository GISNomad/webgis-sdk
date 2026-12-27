import { test, expect } from '@playwright/test';

const CESIUM_EXAMPLES = [
  'cesium-basic', 'cesium-analysis', 'cesium-thematic', 'cesium-services', 'cesium-effects',
];

test('示例中心与 API 文档按引擎下拉子导航分开切换', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  const olCount = await page.locator('.g-card').count();
  expect(olCount).toBeGreaterThanOrEqual(50);
  await expect(page.locator('#g-engine-nav .wgs-nav-trigger')).toBeVisible();

  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-panel')).toBeVisible();
  await expect(page.locator('#g-engine-nav .wgs-nav-item')).toHaveCount(3);
  await page.locator('#g-engine-nav [data-id="cesium"]').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-panel')).toBeHidden();
  await expect(page.locator('.g-card')).toHaveCount(CESIUM_EXAMPLES.length);
  const cesiumIds = await page.locator('.g-card').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-id')));
  expect(cesiumIds.sort()).toEqual([...CESIUM_EXAMPLES].sort());
  expect(page.url()).toContain('engine=cesium');
  await expect(page.locator('#g-engine-nav [data-id="cesium"]')).toHaveClass(/active/);

  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await page.locator('#g-engine-nav [data-id="ol"]').click();
  await expect(page.locator('.g-card')).toHaveCount(olCount);
  await page.locator('#g-docs-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-docs-nav .wgs-nav-item')).toHaveCount(2);

  await page.goto('/docs.html');
  await expect(page.locator('#docs-engine-nav .wgs-nav-trigger')).toBeVisible();
  await expect(page.locator('h1')).toContainText('OpenLayers');
  await page.locator('#docs-engine-nav .wgs-nav-trigger').click();
  await page.locator('#docs-engine-nav [data-id="cesium"]').click();
  await expect(page.locator('h1')).toContainText('Cesium');
  await expect(page.locator('#docs-toc a').first()).toBeVisible();
  await page.locator('#docs-engine-nav .wgs-nav-trigger').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#docs-engine-nav .wgs-nav-panel')).toBeHidden();
  await page.locator('#docs-engine-nav .wgs-nav-trigger').click();
  await page.locator('#docs-engine-nav [data-id="ol"]').click();
  await expect(page.locator('h1')).toContainText('OpenLayers');
});

for (const id of CESIUM_EXAMPLES) {
  test(`Cesium 示例 ${id}：三维画布与底图切换器正常、无运行异常`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(`/example.html?engine=cesium&demo=${id}`);
    await expect(page.locator('#r-code')).toHaveText(/^\d{2}$/);
    await expect(page.locator('#r-title')).not.toBeEmpty();
    await expect(page.locator('#map-root canvas').first()).toBeVisible();
    await expect(page.locator('.wgs-basemap-switch')).toBeVisible();
    await expect(page.locator('#r-log-list')).not.toContainText('[运行异常]');
    expect(pageErrors, `示例 ${id} 出现未捕获异常`).toEqual([]);
  });
}
