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
  'cesium-overlay-three-deck', 'cesium-blend-shader', 'cesium-reproject-data',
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
  await expect(page.locator('#g-docs-nav .wgs-nav-item')).toHaveCount(3);
  await expect(page.locator('.g-cat-btn')).toHaveCount(11); // 全部示例 + 10 个 OL 分类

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
  await page.locator('#docs-engine-nav .wgs-nav-trigger').click();
  await page.locator('#docs-engine-nav [data-id="leaflet"]').click();
  await expect(page.locator('h1')).toContainText('Leaflet');
  await expect(page.locator('#docs-toc a').first()).toBeVisible();
});

for (const id of CESIUM_EXAMPLES) {
  test(`Cesium 示例 ${id}：三维画布与底图切换器正常、无运行异常`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(`/example.html?engine=cesium&demo=${id}`);
    await expect(page.locator('#r-code')).toHaveText(/^\d{2}$/);
    await expect(page.locator('#r-title')).not.toBeEmpty();
    await expect(page.locator('#map-root canvas').first()).toBeVisible({ timeout: 20_000 });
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

test('Cesium 高 DPI 导出：2x 像素尺寸翻倍且导出后分辨率恢复', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-view-export');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.waitForTimeout(1000);

  const readScale = () => page.evaluate(() => {
    const m = (window as unknown as { __page?: { map?: { viewer?: { resolutionScale: number } } } }).__page?.map;
    return m?.viewer?.resolutionScale ?? 1;
  });
  const before = await readScale();

  await page.getByRole('button', { name: '高 DPI 导出 1x / 2x' }).click();
  await expect(page.locator('#r-controls')).toContainText('高 DPI 2x', { timeout: 40_000 });
  const info = await page.locator('#r-controls').innerText();
  const match = info.match(/默认 (\d+)×(\d+)[\s\S]*高 DPI 2x (\d+)×(\d+)/);
  expect(match, `导出尺寸信息异常：${info}`).not.toBeNull();
  expect(Number(match![3])).toBe(Number(match![1]) * 2);
  expect(Number(match![4])).toBe(Number(match![2]) * 2);
  expect(await readScale()).toBe(before);
  expect(pageErrors).toEqual([]);
});

test('Cesium 顶点编辑与吸附：拖拽提交写回原要素', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-interaction');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await page.waitForTimeout(1200);

  type MapWithCesium = { __page?: { map?: {
    getAllLayers: () => Array<{ id: string; dataSource: { entities: { getById: (id: string) => { polygon: { hierarchy: { getValue: (t: unknown) => { positions: unknown[] } } } } } } }>;
    cesium: {
      JulianDate: { now: () => unknown };
      Cartographic: { fromCartesian: (p: unknown) => { longitude: number; latitude: number } };
      Math: { toDegrees: (r: number) => number };
      SceneTransforms: { worldToWindowCoordinates: (s: unknown, p: unknown) => { x: number; y: number } };
    };
  } } };
  const readVertices = () => page.evaluate(() => {
    const m = (window as unknown as MapWithCesium).__page?.map!;
    const layer = m.getAllLayers().find((l) => l.id === 'cesium-hover')!;
    const h = layer.dataSource.entities.getById('edit-poly').polygon.hierarchy.getValue(m.cesium.JulianDate.now());
    return h.positions.slice(0, 4).map((p) => {
      const c = m.cesium.Cartographic.fromCartesian(p);
      return [m.cesium.Math.toDegrees(c.longitude), m.cesium.Math.toDegrees(c.latitude)];
    });
  });

  const before = await readVertices();
  await page.getByRole('button', { name: '编辑要素 + 吸附' }).click();
  await expect(page.locator('#r-controls')).toContainText('编辑要素');
  await page.waitForTimeout(300);

  const pixels = await page.evaluate(() => (window as unknown as { __wgsVertexPixels: () => number[][] }).__wgsVertexPixels());
  const box = await page.locator('#map-root canvas').first().boundingBox();
  expect(box).not.toBeNull();
  const x = box!.x + pixels[0][0];
  const y = box!.y + pixels[0][1];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 45, y + 25, { steps: 6 });
  await page.mouse.up();
  // Cesium 连续渲染会让 Playwright 滚动 / 稳定性检查长时间挂起，直接在页面派发按钮 click
  await page.getByRole('button', { name: '提交编辑' })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator('#r-controls')).toContainText('已提交');

  const after = await readVertices();
  const moved = Math.abs(after[0][0] - before[0][0]) + Math.abs(after[0][1] - before[0][1]);
  expect(moved, `顶点未被拖拽写回：${JSON.stringify({ before, after })}`).toBeGreaterThan(0.001);
  expect(pageErrors).toEqual([]);
});

test('Cesium MVT / PMTiles 要素拾取与单要素独立样式', async ({ page }) => {
  test.setTimeout(300_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-service-mvt');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  const status = () => page.locator('#r-controls > div').first();
  const entityCount = () => page.evaluate(() => {
    const m = (window as unknown as { __page?: { map?: { viewer?: { entities?: { values?: unknown[] } } } } }).__page?.map;
    return m?.viewer?.entities?.values?.length ?? 0;
  });
  const waitLayerReady = (id: string) => page.waitForFunction((lid) => {
    const m = (window as unknown as { __page?: { map?: { getAllLayers?: () => Array<{ id: string; visible: boolean; imagery?: { imageryProvider?: unknown } }> } } }).__page?.map;
    return m?.getAllLayers?.().some((l) => l.id === lid && l.visible && l.imagery?.imageryProvider) ?? false;
  }, id, { timeout: 30000 });

  // 公开 MVT、仅国界、本地 PMTiles 矢量归档均须可拾取，且只命中可见图层
  for (const [loadBtn, ready, layerId] of [
    ['MapLibre demotiles (MVT)', 'MapLibre MVT 已加载', 'cesium-mvt'],
    ['仅渲染国界线', '仅渲染 coastline', 'cesium-mvt-line'],
    ['PMTiles 矢量归档', 'PMTiles Range 解包', 'cesium-pmtiles'],
  ] as const) {
    await page.getByRole('button', { name: loadBtn, exact: true }).click();
    await expect(status()).toContainText(ready, { timeout: 30000 });
    await waitLayerReady(layerId);
    // Cesium 连续渲染 + 瓦片栅格化会让 Playwright 滚动/稳定性检查长时间挂起，直接在页面派发按钮 click
    await page.getByRole('button', { name: '拾取要素并高亮', exact: true })
      .evaluate((el: HTMLButtonElement) => el.click());
    await expect(status()).toContainText('高亮 成功', { timeout: 30000 });
    expect(await status().innerText()).toContain('拾取要素 ' + layerId + ':');
    await page.getByRole('button', { name: '清除要素高亮', exact: true })
      .evaluate((el: HTMLButtonElement) => el.click());
  }

  await page.getByRole('button', { name: 'PMTiles + Style (addMvt)' })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(status()).toContainText('addMvt 直连 PMTiles', { timeout: 20000 });
  await waitLayerReady('cesium-pmtiles-style');
  await page.waitForTimeout(1000);
  await expect(page.locator('#r-log-list')).not.toContainText('[运行异常]');

  const before = await entityCount();
  await page.getByRole('button', { name: '拾取要素并高亮' })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(status()).toContainText('拾取要素 cesium-pmtiles-style:', { timeout: 20000 });
  await expect(status()).toContainText('高亮 成功');
  await expect(page.locator('#r-log-list')).toContainText('MVT 拾取');
  expect(await entityCount()).toBeGreaterThan(before);

  await page.getByRole('button', { name: '清除要素高亮' })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(status()).toContainText('已清除 MVT 单要素独立样式');
  expect(await entityCount()).toBe(before);

  // 直接点击画布上的 MVT 要素也应经 featureclick 触发拾取与高亮
  const box = await page.locator('#map-root canvas').first().boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(status()).toContainText('点击拾取 cesium-pmtiles-style:', { timeout: 20000 });
  await expect(status()).toContainText('高亮 成功');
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
  test.setTimeout(240_000);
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
  await expect(page.locator('#r-controls')).toContainText('MapLibre MVT 已加载', { timeout: 30_000 });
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

test('Cesium Three.js / deck.gl：透明画布叠加与三维相机同步', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-overlay-three-deck');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await expect(page.locator('.wgs-three-overlay canvas')).toBeVisible();
  await expect(page.locator('.wgs-deck-overlay canvas')).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('Three.js 蓝色方体');

  const overlayInfo = await page.evaluate(() => {
    const three = document.querySelector<HTMLDivElement>('.wgs-three-overlay');
    const deck = document.querySelector<HTMLDivElement>('.wgs-deck-overlay');
    const pose = (window as unknown as { map?: {
      overlayBridge?: { host?: { map?: { getOverlayView?: () => { camera?: { height: number }; deck?: { bearing: number; pitch: number } } } } };
      getCameraState?: () => { heading: number };
    } }).map;
    return {
      threePointer: three?.style.pointerEvents,
      deckPointer: deck?.style.pointerEvents,
      hasPose: Boolean(pose?.overlayBridge?.host?.map?.getOverlayView?.()?.camera),
      deckPitch: pose?.overlayBridge?.host?.map?.getOverlayView?.()?.deck?.pitch,
    };
  });
  expect(overlayInfo.threePointer).toBe('none');
  expect(overlayInfo.deckPointer).toBe('none');
  expect(overlayInfo.hasPose).toBe(true);
  expect(overlayInfo.deckPitch).toBeGreaterThan(0);

  await page.getByRole('button', { name: '斜俯视 / 垂直俯视' }).click();
  await expect(page.locator('#r-controls')).toContainText('垂直俯视');
  await page.getByRole('button', { name: '旋转航向 45°' }).click();
  await expect(page.locator('#r-controls')).toContainText('航向 45°');
  await page.waitForTimeout(600);
  expect(pageErrors).toEqual([]);
});

test('Cesium 混合模式：PostProcessStage 着色器按模式改变画面', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-blend-shader');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('后处理混合模式：multiply');
  await page.waitForTimeout(2500);

  const readStage = async (): Promise<{ count: number; name: string; frame: string }> => page.evaluate(() => {
    const stages = (window as unknown as { map?: { viewer?: {
      scene: { postProcessStages: { length: number; get(i: number): { name: string } } ; canvas: HTMLCanvasElement };
    } } }).map?.viewer?.scene;
    return {
      count: stages?.postProcessStages.length ?? 0,
      name: stages && stages.postProcessStages.length > 0
        ? stages.postProcessStages.get(stages.postProcessStages.length - 1)?.name ?? ''
        : '',
      frame: stages?.canvas.toDataURL('image/png') ?? '',
    };
  });

  const multiply = await readStage();
  expect(multiply.count).toBeGreaterThan(0);
  expect(multiply.name).toContain('multiply');

  await page.getByRole('button', { name: 'difference', exact: true }).click();
  await expect(page.locator('#r-controls')).toContainText('后处理混合模式：difference');
  await page.waitForTimeout(800);
  const difference = await readStage();
  expect(difference.name).toContain('difference');
  expect(difference.frame).not.toBe(multiply.frame);

  await page.getByRole('button', { name: 'normal', exact: true }).click();
  await expect(page.locator('#r-controls')).toContainText('已恢复常规叠加');
  const normal = await readStage();
  expect(normal.count).toBe(0);
  expect(normal.name).not.toContain('wgs-blend');
  expect(pageErrors).toEqual([]);
});

test('Cesium 数据重投影：3857 / GCJ-02 归算至 WGS84 同心重合', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('/example.html?engine=cesium&demo=cesium-reproject-data');
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('EPSG:3857 重投影');
  await page.getByRole('button', { name: '查看重投影前后坐标' }).click();
  await expect(page.locator('#r-controls')).toContainText('3857 116.39700,39.90800');
  await expect(page.locator('#r-controls')).toContainText('GCJ-02 116.39700,39.90800');

  const coords = await page.evaluate(() => {
    type Vec = { x: number; y: number; z: number };
    type EntityLike = { position?: { getValue?: () => Vec } };
    type SourceLike = { entities: { values: EntityLike[] } };
    const map = (window as unknown as {
      map?: { viewer?: { dataSources?: { length: number; get(i: number): SourceLike } } };
    }).map;
    const out: Array<[number, number, number]> = [];
    const sources = map?.viewer?.dataSources;
    if (!sources) return out;
    for (let i = 0; i < sources.length; i++) {
      for (const e of sources.get(i).entities.values) {
        const p = e.position?.getValue?.();
        if (p) out.push([p.x, p.y, p.z]);
      }
    }
    return out;
  });
  expect(coords.length).toBeGreaterThanOrEqual(3);
  const first = coords[0];
  for (const c of coords.slice(1)) {
    expect(Math.hypot(c[0] - first[0], c[1] - first[1])).toBeLessThan(1);
  }
  expect(pageErrors).toEqual([]);
});
