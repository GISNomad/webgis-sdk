import { test, expect } from '@playwright/test';

const CESIUM_EXAMPLES = [
  'cesium-basic', 'cesium-page-blank', 'cesium-page-config',
  'cesium-data-vector', 'cesium-data-kml-gpx', 'cesium-data-wkb-shp', 'cesium-data-pick',
  'cesium-analysis', 'cesium-analysis-vector', 'cesium-analysis-atglobe', 'cesium-thematic',
  'cesium-layer-ops', 'cesium-layer-3d',
  'cesium-compare', 'cesium-layout',
  'cesium-timeline', 'cesium-trajectory', 'cesium-view-export',
  'cesium-services', 'cesium-service-ogc', 'cesium-service-public',
  'cesium-service-wms', 'cesium-service-xyz', 'cesium-service-mvt',
  'cesium-effects', 'cesium-effects-anim',
  'cesium-interaction',
  'cesium-echarts-scatter', 'cesium-echarts-lines', 'cesium-echarts-custom',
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
  await expect(page.locator('.g-cat-btn')).toHaveCount(11); // 全部示例 + 10 个 Cesium 分类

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

test('Cesium WMS / XYZ：公开 GetMap 与 XYZ 瓦片成功上图', async ({ page }) => {
  const pageErrors: string[] = [];
  const imageHits: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (r) => {
    const url = r.url();
    if (r.status() === 200 && /image\//.test(r.headers()['content-type'] ?? '')
      && /WMSServer|server\.arcgisonline\.com|openstreetmap\.fr/.test(url)) {
      imageHits.push(url);
    }
  });

  await page.goto('/example.html?engine=cesium&demo=cesium-service-wms');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.getByRole('button', { name: 'WMS · 全球城市 (Cities)' }).click();
  await expect(page.locator('#r-controls')).toContainText('WMS GetMap 已加载');
  await expect.poll(() => imageHits.filter((u) => u.includes('WMSServer')).length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'WMS · 全球与洲界 (World/Continent)' }).click();
  await expect(page.locator('#r-controls')).toContainText('LAYERS=0,1');

  await page.goto('/example.html?engine=cesium&demo=cesium-service-xyz');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.getByRole('button', { name: 'XYZ · Esri World Street Map' }).click();
  await expect(page.locator('#r-controls')).toContainText('Esri World Street Map');
  await page.getByRole('button', { name: 'XYZ · ArcGIS World Imagery' }).click();
  await expect(page.locator('#r-controls')).toContainText('{z}/{y}/{x} 编号');
  await page.getByRole('button', { name: 'XYZ · OSM HOT' }).click();
  await expect(page.locator('#r-controls')).toContainText('OSM HOT');
  await expect.poll(() => imageHits.filter((u) => !u.includes('WMSServer')).length).toBeGreaterThan(3);
  expect(pageErrors).toEqual([]);
});

test('Cesium MVT / PMTiles：Canvas 栅格化输出真实要素像素', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-service-mvt');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.waitForTimeout(2000);

  const pixelStats = async (): Promise<{ unique: number; nonEmpty: number }> => page.evaluate(async () => {
    const viewer = (window as unknown as { map?: { viewer?: {
      imageryLayers: { get(i: number): { imageryProvider?: {
        requestImage?: (x: number, y: number, z: number) => Promise<HTMLCanvasElement | undefined>;
      } }; length: number };
    } } }).map?.viewer;
    const provider = viewer?.imageryLayers.get(viewer.imageryLayers.length - 1)?.imageryProvider;
    const canvas = await provider?.requestImage?.(1, 1, 2);
    if (!canvas) return { unique: 0, nonEmpty: 0 };
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set<string>();
    let nonEmpty = 0;
    for (let i = 0; i < data.length; i += 4) {
      const key = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
      colors.add(key);
      if (data[i + 3] > 0) nonEmpty++;
    }
    return { unique: colors.size, nonEmpty };
  });

  await page.getByRole('button', { name: 'MapLibre demotiles (MVT)' }).click();
  await expect(page.locator('#r-controls')).toContainText('MapLibre MVT 已加载');
  const mvtStats = await pixelStats();
  expect(mvtStats.unique).toBeGreaterThan(100);

  await page.getByRole('button', { name: '仅渲染国界线' }).click();
  await expect(page.locator('#r-controls')).toContainText('coastline 与 countries-boundary');
  const lineStats = await pixelStats();
  expect(lineStats.unique).toBeGreaterThan(10);
  expect(lineStats.unique).toBeLessThan(mvtStats.unique);

  await page.getByRole('button', { name: 'PMTiles 矢量归档' }).click();
  await expect(page.locator('#r-controls')).toContainText('PMTiles Range 解包');
  const pmStats = await page.evaluate(async () => {
    const viewer = (window as unknown as { map?: { viewer?: {
      imageryLayers: { get(i: number): { imageryProvider?: {
        requestImage?: (x: number, y: number, z: number) => Promise<HTMLCanvasElement | undefined>;
      } }; length: number };
    } } }).map?.viewer;
    const provider = viewer?.imageryLayers.get(viewer.imageryLayers.length - 1)?.imageryProvider;
    const canvas = await provider?.requestImage?.(3, 1, 2);
    if (!canvas) return { unique: 0 };
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set<string>();
    for (let i = 0; i < data.length; i += 4) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`);
    return { unique: colors.size };
  });
  expect(pmStats.unique).toBeGreaterThan(5);

  await page.getByRole('button', { name: 'PMTiles + Style (addMvt)' }).click();
  await expect(page.locator('#r-controls')).toContainText('addMvt 直连 PMTiles 归档');
  const pmStyleStats = await page.evaluate(async () => {
    const viewer = (window as unknown as { map?: { viewer?: {
      imageryLayers: { get(i: number): { imageryProvider?: {
        requestImage?: (x: number, y: number, z: number) => Promise<HTMLCanvasElement | undefined>;
      } }; length: number };
    } } }).map?.viewer;
    const provider = viewer?.imageryLayers.get(viewer.imageryLayers.length - 1)?.imageryProvider;
    const canvas = await provider?.requestImage?.(3, 1, 2);
    if (!canvas) return { green: 0, purple: 0 };
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let green = 0, purple = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 34 && data[i + 1] === 197 && data[i + 2] === 94 && data[i + 3] === 128) green++;
      if (data[i] === 124 && data[i + 1] === 58 && data[i + 2] === 237 && data[i + 3] === 255) purple++;
    }
    return { green, purple };
  });
  expect(pmStyleStats.green).toBeGreaterThan(1000);
  expect(pmStyleStats.purple).toBeGreaterThan(100);
  expect(pageErrors).toEqual([]);
});
