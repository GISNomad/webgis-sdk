import { test, expect } from '@playwright/test';

const CESIUM_EXAMPLES = [
  'cesium-basic', 'cesium-page-blank', 'cesium-page-config',
  'cesium-data-vector', 'cesium-data-kml-gpx', 'cesium-data-wkb-shp', 'cesium-data-pick',
  'cesium-analysis', 'cesium-analysis-vector', 'cesium-analysis-atglobe', 'cesium-thematic',
  'cesium-layer-ops', 'cesium-layer-3d',
  'cesium-compare', 'cesium-layout',
  'cesium-timeline', 'cesium-trajectory', 'cesium-view-export',
  'cesium-services', 'cesium-service-ogc', 'cesium-service-public',
  'cesium-effects', 'cesium-effects-anim',
  'cesium-interaction',
];

test('示例中心与 API 文档按引擎下拉子导航分开切换', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  const olCount = await page.locator('.g-card').count();
  expect(olCount).toBeGreaterThanOrEqual(50);
  await expect(page.locator('#g-engine-nav .wgs-nav-trigger')).toBeVisible();

  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-panel')).toBeVisible();
  await expect(page.locator('#g-engine-nav .wgs-nav-item')).toHaveCount(2);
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
  await expect(page.locator('.g-cat-btn')).toHaveCount(10); // 全部示例 + 9 个 Cesium 分类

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

test('Cesium 交互绘制：实时预览、双击结束上图且不触发相机下钻', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-interaction');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.waitForTimeout(1200);

  const readZoom = () => page.evaluate(() => {
    const p = (window as unknown as { __page?: { map?: { getViewState?: () => { zoom: number; scale: number } } } }).__page;
    return p?.map?.getViewState?.()?.zoom ?? 0;
  });
  const zoomBefore = await readZoom();

  await page.getByRole('button', { name: '开始绘制' }).click();
  const box = await page.locator('#map-root canvas').first().boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  await page.mouse.click(cx - 120, cy - 80);
  await page.mouse.click(cx + 100, cy - 80);
  await page.mouse.click(cx + 100, cy + 90);
  await page.mouse.dblclick(cx - 120, cy + 90);

  await expect(page.locator('#r-controls')).toContainText('绘制完成：Polygon');
  await expect(page.locator('#r-log-list')).toContainText('"geometry":{"type":"Polygon"');
  const zoomAfter = await readZoom();
  expect(Math.abs(zoomAfter - zoomBefore)).toBeLessThan(0.2);
  expect(pageErrors).toEqual([]);
});

test('Cesium 量测：贴地矢量无深度冲突、面积与方位角持久上图且可清除', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-interaction');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.waitForTimeout(1200);

  const read = () => page.evaluate(() => {
    const m = (window as unknown as { __page?: { map?: { viewer?: {
      scene: { globe: { depthTestAgainstTerrain: boolean } };
      entities: { values: unknown[] };
    }; clearMeasurements?: () => void } } }).__page?.map;
    return { depth: m?.viewer?.scene.globe.depthTestAgainstTerrain, count: m?.viewer?.entities.values.length ?? 0 };
  });
  expect((await read()).depth).toBe(false);

  const box = await page.locator('#map-root canvas').first().boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  const click = async (x: number, y: number) => {
    await page.mouse.click(cx + x, cy + y);
    await page.waitForTimeout(100);
  };

  await page.getByRole('button', { name: '量测面积' }).click();
  await click(-180, -90);
  await click(60, -90);
  await click(60, 100);
  await click(-180, 100);
  await page.mouse.dblclick(cx - 180, cy + 100);
  await page.waitForTimeout(250);

  await page.getByRole('button', { name: '量测方位角' }).click();
  await click(-250, 160);
  await click(210, -140);
  await page.mouse.dblclick(cx + 210, cy - 140);
  await page.waitForTimeout(250);

  const withMeasurements = await read();
  expect(withMeasurements.count).toBeGreaterThanOrEqual(10);
  await page.getByRole('button', { name: '清除量测' }).click();
  await page.waitForTimeout(250);
  expect((await read()).count).toBeLessThan(withMeasurements.count);
  expect(pageErrors).toEqual([]);
});
