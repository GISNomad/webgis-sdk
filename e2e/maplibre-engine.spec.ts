import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors } from './helpers';

const MAPLIBRE_EXAMPLES = [
  'maplibre-page-shell', 'maplibre-page-blank', 'maplibre-camera-orbit', 'maplibre-globe',
  'maplibre-page-toolbar', 'maplibre-page-theme',
  'maplibre-data-vector', 'maplibre-data-expressions', 'maplibre-data-csv-topo',
  'maplibre-data-kml-gpx', 'maplibre-data-wkt-wkb', 'maplibre-data-pick',
  'maplibre-analysis', 'maplibre-heatmap-cluster', 'maplibre-choropleth',
  'maplibre-thematic-suite', 'maplibre-extrusion',
  'maplibre-layer-ops', 'maplibre-layer-group', 'maplibre-layer-order', 'maplibre-layer-legend-blend',
  'maplibre-local-labels',
  'maplibre-compare-swipe', 'maplibre-layout-suite',
  'maplibre-export', 'maplibre-timeline', 'maplibre-view-location',
  'maplibre-service-wms-xyz', 'maplibre-service-wmts', 'maplibre-service-wfs', 'maplibre-service-public-wfs',
  'maplibre-service-tilejson-arcgis', 'maplibre-service-mvt-pmtiles', 'maplibre-terrain',
  'maplibre-service-csw-wps', 'maplibre-cog-raster',
  'maplibre-terrain-advanced', 'maplibre-mlt-protocol', 'maplibre-non-mercator',
  'maplibre-effects-suite', 'maplibre-effects-texture',
  'maplibre-interaction', 'maplibre-draw-edit', 'maplibre-vertex-edit-snap',
  'maplibre-expressions-webgl', 'maplibre-custom-webgl', 'maplibre-3d-tiles-raycast', 'maplibre-overlay-three-deck',
  'maplibre-echarts-scatter', 'maplibre-echarts-lines', 'maplibre-echarts-custom',
  'maplibre-globe-advanced', 'maplibre-dynamic-sources', 'maplibre-labels-advanced',
  'maplibre-expressions-advanced', 'maplibre-interaction-advanced', 'maplibre-indoor-cluster',
  'maplibre-map-options-advanced', 'maplibre-symbols-fonts', 'maplibre-globe-custom-advanced',
  'maplibre-polar-geojson-geocode',
  'maplibre-quantized-mesh', 'maplibre-babylon-model', 'maplibre-terra-draw',
  'maplibre-mapbox-draw', 'maplibre-local-geojson', 'maplibre-photosphere',
  'maplibre-scroll-story',
];

test('示例中心与 API 文档切换到 MapLibre GPU 引擎', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-item')).toHaveCount(4);
  await page.locator('#g-engine-nav [data-id="maplibre"]').click();
  await expect(page.locator('.g-card')).toHaveCount(MAPLIBRE_EXAMPLES.length);
  await expect(page.locator('.g-cat-btn')).toHaveCount(11); // 全部示例 + 10 个 MapLibre 分类
  expect(page.url()).toContain('engine=maplibre');
  const ids = await page.locator('.g-card').evaluateAll((els) => els.map((el) => el.getAttribute('data-id')));
  expect(ids.sort()).toEqual([...MAPLIBRE_EXAMPLES].sort());

  await page.locator('#g-docs-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-docs-nav .wgs-nav-item')).toHaveCount(4);
  await page.locator('#g-docs-nav a[data-id="doc-maplibre"]').click();
  await expect(page.locator('h1')).toContainText('MapLibre');
  await expect(page.locator('#docs-toc a').first()).toBeVisible();
});

for (const id of MAPLIBRE_EXAMPLES) {
  test(`MapLibre 示例 ${id}：WebGL 画布与页面壳正常、无运行异常`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(`/example.html?engine=maplibre&demo=${id}`);
    await expect(page.locator('#r-code')).toHaveText(/^\d{2,3}$/);
    await expect(page.locator('#r-title')).not.toBeEmpty();
    await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
    await expect(page.locator('.wgs-page').first()).toBeVisible();
    // 回归：maplibre-gl.css 曾覆盖 .wgs-map 的 absolute+inset:0，导致画布塌陷为 0 高、底图与交互全失效
    const layout = await page.evaluate(() => {
      const c = document.querySelector('#map-root canvas.maplibregl-canvas');
      const m = (window as any).__page?.map?.map?.getContainer();
      return c && m ? { canvas: Math.round(c.getBoundingClientRect().height), map: Math.round(m.getBoundingClientRect().height) } : null;
    });
    expect(layout && layout.canvas > 400 && layout.canvas === layout.map, `示例 ${id} 画布未铺满容器`).toBe(true);
    await expectNoRuntimeErrors(page, id);
    expect(pageErrors, `示例 ${id} 出现未捕获异常`).toEqual([]);
  });
}

test('MapLibre 相机亮点：bearing / pitch 原生动画生效', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-camera-orbit');
  await page.getByRole('button', { name: '高空俯瞰 55°' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.getPitch())).toBeGreaterThan(45);
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.getBearing())).toBeGreaterThan(20);
  await expectNoRuntimeErrors(page, 'maplibre-camera-orbit');
});

test('MapLibre Style Spec 表达式高亮：setPaintProperty 更新原生图层', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-data-expressions');
  await expect(page.locator('#r-controls')).toContainText('表达式驱动');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '改为绿色分级' }).click();
  await expect(page.locator('#r-controls')).toContainText('step 表达式');
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map;
    return map?.map?.getPaintProperty('wgs-l-cities-circle', 'circle-color');
  })).toEqual(expect.arrayContaining(['step']));
  await expectNoRuntimeErrors(page, 'maplibre-data-expressions');
});

test('MapLibre 高 DPI 导出：PNG 缩略图实际生成', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-export');
  await page.getByRole('button', { name: '导出 2x PNG' }).click();
  await expect(page.locator('#r-controls img')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#r-controls')).toContainText('2x 高 DPI PNG 已导出');
  await expectNoRuntimeErrors(page, 'maplibre-export');
});

test('MapLibre 底图：内置离线经纬网瓦片铺满且图层树实时刷新', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-service-public-wfs');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const hasGrid = await page.evaluate(() => (window as any).__page?.map?.map?.getLayer('wgs-l-offline-grid-tile')?.type);
  expect(hasGrid).toBe('raster');
  await page.getByRole('button', { name: '公路 LRDL' }).click();
  await expect(page.locator('#r-controls')).toContainText('LRDL 已加载');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.getLayerTree().map((n: any) => n.name)))
    .toEqual(expect.arrayContaining(['离线经纬网', '天地图 · 公路 LRDL']));
  await expectNoRuntimeErrors(page, 'maplibre-service-public-wfs');
});

test('MapLibre 天地图底图：{0-7} 子域模板展开为具体主机', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (req) => {
    if (/tianditu.gov.cn\/DataServer/.test(req.url())) urls.push(req.url());
  });
  await page.goto('/example.html?demo=maplibre-camera-orbit');
  await page.locator('#r-key').fill('00000000000000000000000000000000');
  await page.locator('#r-key').blur();
  await expect.poll(() => urls.length).toBeGreaterThan(0);
  expect(urls.every((u) => !u.includes('{0-7}'))).toBe(true);
  expect(urls.every((u) => /https:\/\/t[0-7]\.tianditu\.gov\.cn\//.test(u))).toBe(true);
});

test('MapLibre 绘制：双击结束并去除重复落点，预览清空', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.mouse.click(420, 280);
  await page.mouse.click(520, 280);
  await page.mouse.click(520, 360);
  await page.mouse.dblclick(450, 350);
  await page.mouse.move(700, 400);
  await expect.poll(() => page.evaluate(() => {
    const f = (window as any).__page?.map?.getLayer('draw-layer')?.features?.features.slice(-1)[0];
    const ring = f?.geometry?.coordinates?.[0] ?? [];
    const svg = document.querySelector('.wgs-ml-interaction-overlay svg');
    return { len: ring.length, svgEmpty: !svg?.innerHTML };
  })).toEqual({ len: 5, svgEmpty: true });
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 页面壳：比例尺随缩放联动，强调色作用于图层控件', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-page-toolbar');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const before = await page.locator('.wgs-statusbar').innerText();
  await page.locator('.wgs-toolbar .wgs-btn[data-tool="zoom-in"]').click();
  await expect.poll(() => page.locator('.wgs-statusbar').innerText()).not.toBe(before);
  await page.getByRole('button', { name: '切换工具条方向' }).click();
  await expect(page.locator('.wgs-toolbar')).toHaveAttribute('data-orientation', 'vertical');
  await page.goto('/example.html?demo=maplibre-page-theme');
  await page.getByRole('button', { name: '强调色' }).click();
  await expect.poll(() => page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('.wgs-page');
    const sl = document.querySelector<HTMLInputElement>('.wgs-layer-row input[type="range"]');
    return !!root && !!sl
      && getComputedStyle(root).getPropertyValue('--wgs-accent').trim() === '#f97316'
      && getComputedStyle(sl).accentColor === 'rgb(249, 115, 22)';
  })).toBe(true);
});

test('MapLibre 拾取高亮与规则着色：原生图层真实生效', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-data-pick');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '拾取北京' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page?.map?.map?.getStyle().layers.find((l: any) => l.id.endsWith('wgs-hl-source-1-circle'))?.paint?.['circle-color'])).toBe('#f97316');
  await page.goto('/example.html?demo=maplibre-layer-ops');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '规则着色' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page?.map?.map?.getPaintProperty('wgs-l-ops-circle', 'circle-color'))).toEqual(expect.arrayContaining(['match']));
  await expectNoRuntimeErrors(page, 'maplibre-layer-ops');
});

test('MapLibre 3D 视角与 screen 混合：pitch 生效且底图不白屏', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-extrusion');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '抬高视角' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.getPitch())).toBe(75);
  await expectNoRuntimeErrors(page, 'maplibre-extrusion');
  await page.goto('/example.html?demo=maplibre-layer-legend-blend');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: 'screen 混合' }).click();
  await expect.poll(() => page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('.wgs-ml-blend-host');
    const main = document.querySelector<HTMLCanvasElement>('canvas.maplibregl-canvas');
    return host?.querySelector('canvas')?.style.mixBlendMode === 'screen' && !main?.style.mixBlendMode;
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-layer-legend-blend');
});

test('MapLibre 绘制保留已有要素并支持连续多笔', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const draw = async (x: number, y: number): Promise<void> => {
    await page.mouse.click(x, y);
    await page.mouse.click(x + 90, y);
    await page.mouse.click(x + 90, y + 70);
    await page.mouse.dblclick(x + 20, y + 60);
    await page.mouse.move(700, 400);
  };
  await draw(420, 280);
  await draw(560, 300);
  await expect.poll(() => page.evaluate(() => {
    const rec = (window as any).__page?.map?.getLayer('draw-layer');
    const src = (window as any).__page?.map?.map?.getSource('wgs-s-draw-layer');
    const ids = (rec?.features?.features ?? []).map((f: any) => String(f.id));
    const srcIds = ((src?._data?.geojson ?? src?._data)?.features ?? []).map((f: any) => String(f.id));
    return { len: ids.length, same: ids.join(',') === srcIds.join(',') };
  })).toEqual({ len: 2, same: true });
  await page.getByRole('button', { name: '切换绘制类型' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page?.map?.getLayer('draw-layer')?.features?.features.length)).toBe(2);
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 过滤、锁定与图层树排序真实生效', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-layer-ops');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const rendered = () => page.evaluate(() =>
    (window as any).__page?.map?.map?.queryRenderedFeatures().filter((f: any) => f.layer.id === 'wgs-l-ops-circle').length);
  expect(await rendered()).toBe(8);
  await page.getByRole('button', { name: '仅显示高人口' }).click();
  await expect.poll(rendered).toBe(3);
  await page.getByRole('button', { name: '锁定 / 解锁' }).click();
  await expect.poll(() => page.evaluate(() => {
    const row = document.querySelector('.wgs-layer-row[data-layer-id="ops"]');
    return row?.classList.contains('wgs-layer-locked')
      && row?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled
      && row?.textContent?.includes('🔒');
  })).toBe(true);
  await page.getByRole('button', { name: '隐藏 / 显示' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.getLayer('ops')?.visible)).toBe(true);

  await page.goto('/example.html?demo=maplibre-layer-order');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const topLayer = () => page.evaluate(() =>
    (window as any).__page?.map?.map?.getStyle().layers
      .filter((l: any) => l.id === 'wgs-l-top-circle' || l.id === 'wgs-l-low-circle')
      .slice(-1)[0]?.id);
  expect(await topLayer()).toBe('wgs-l-top-circle');
  await page.getByRole('button', { name: '置底红点' }).click();
  await expect.poll(topLayer).toBe('wgs-l-low-circle');
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll('.wgs-layer-row')].map((r) => (r as HTMLElement).dataset.layerId)))
    .toEqual(['top', 'wgs-offline-grid', 'low']);
  await expectNoRuntimeErrors(page, 'maplibre-layer-order');
});

test('MapLibre 卷帘、编排组件与高 DPI 导出 PNG / PDF 可用', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-compare-swipe');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.wgs-ml-swipe canvas.maplibregl-canvas').length)).toBe(2);
  await page.getByRole('button', { name: '卷帘 30%' }).click();
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('.wgs-ml-swipe-a')?.style.clipPath)).toBe('inset(0px 70% 0px 0px)');

  await page.goto('/example.html?demo=maplibre-layout-suite');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  for (const name of ['鹰眼', '放大镜', '画中画', '差异高亮', '多窗格']) {
    await page.getByRole('button', { name }).click();
  }
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLCanvasElement>('canvas.maplibregl-canvas')]
      .every((c) => c.getBoundingClientRect().width > 100 && c.getBoundingClientRect().height > 100))).toBe(true);

  await page.goto('/example.html?demo=maplibre-export');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '导出 2x PNG' }).click();
  await expect.poll(() => page.locator('img[src^="blob:"]').count()).toBe(1);
  const png = await page.evaluate(async () => {
    const src = document.querySelector<HTMLImageElement>('img[src^="blob:"]')!.src;
    const img = new Image();
    await new Promise<void>((r) => { img.onload = () => r(); img.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set<string>();
    for (let i = 0; i < d.length; i += 148) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return { w: img.width, colors: colors.size };
  });
  expect(png.w).toBe(2560);
  expect(png.colors).toBeGreaterThan(5);
  await page.getByRole('button', { name: '导出 PDF' }).click();
  await expect.poll(() => page.evaluate(async () => {
    const href = [...document.querySelectorAll<HTMLAnchorElement>('a[download$=".pdf"]')].pop()?.href;
    if (!href) return '';
    const b = await (await fetch(href)).blob();
    return new TextDecoder().decode(new Uint8Array(await b.slice(0, 5).arrayBuffer()));
  })).toBe('%PDF-');
  await expectNoRuntimeErrors(page, 'maplibre-export');
});

test('MapLibre 辅助视图克隆主图底图并同步相机', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-compare-swipe');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.wgs-ml-swipe canvas.maplibregl-canvas').length)).toBe(2);
  const pane = page.locator('.wgs-ml-swipe-a');
  const before = await pane.screenshot();
  const centerBefore = await page.evaluate(() => (window as any).__page.map.map.getCenter().toArray());
  await page.mouse.move(900, 400);
  await page.mouse.down();
  await page.mouse.move(700, 300, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate((lng) =>
    (window as any).__page.map.map.getCenter().lng !== lng, centerBefore[0])).toBe(true);
  await expect.poll(async () => Buffer.compare(before, await pane.screenshot())).not.toBe(0);

  await page.goto('/example.html?demo=maplibre-layout-suite');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  for (const name of ['鹰眼', '画中画', '多窗格']) {
    await page.getByRole('button', { name }).click();
  }
  await expect.poll(() => page.evaluate(() => {
    const canvases = [...document.querySelectorAll<HTMLCanvasElement>(
      '.wgs-ml-overview canvas.maplibregl-canvas, .wgs-ml-inset canvas.maplibregl-canvas, .wgs-ml-multipane canvas.maplibregl-canvas')];
    return canvases.length >= 4 && canvases.every((c) => c.width > 100 && c.height > 100 && c.toDataURL().length > 1000);
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-layout-suite');
});

test('MapLibre 时间轴逐帧导出与轨迹回放共享时钟', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-timeline');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '导出逐帧' }).click();
  await expect.poll(() => page.locator('a[download^="timeline-frame-"]').count()).toBe(3);
  const sizes = await page.evaluate(async () => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[download^="timeline-frame-"]')];
    return Promise.all(links.map(async (a) => (await (await fetch(a.href)).blob()).size));
  });
  expect(new Set(sizes).size).toBeGreaterThan(1);
  await expectNoRuntimeErrors(page, 'maplibre-timeline');
});

test('MapLibre Three.js / deck.gl 透明叠加随底图平移同步', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-overlay-three-deck');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await expect.poll(() => page.evaluate(() =>
    Boolean(document.querySelector('.wgs-three-overlay canvas') && document.querySelector('.wgs-deck-overlay canvas')))).toBe(true);
  const snap = () => page.evaluate(() => ({
    three: document.querySelector<HTMLCanvasElement>('.wgs-three-overlay canvas')?.toDataURL().slice(-100) ?? '',
    deck: document.querySelector<HTMLCanvasElement>('.wgs-deck-overlay canvas')?.toDataURL().slice(-100) ?? '',
  }));
  const before = await snap();
  await page.mouse.move(900, 400);
  await page.mouse.down();
  await page.mouse.move(700, 300, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => {
    const after = await snap();
    return after.three !== before.three && after.deck !== before.deck;
  }).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-overlay-three-deck');
});

test('MapLibre WMS 1.3.0 bbox 轴序与 TMS scheme 生效', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-service-wms-xyz');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const wmsUrls: string[] = [];
  page.on('request', (r) => { if (/ows\.terrestris\.de/.test(r.url())) wmsUrls.push(r.url()); });
  await page.getByRole('button', { name: 'WMS 1.3.0' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getSource('wgs-s-wms-demo')?.tiles?.[0] ?? ''))
    .toMatch(/^wgs-wms:\/\//);
  await expect.poll(() => wmsUrls.length).toBeGreaterThan(0);
  const u = new URL(wmsUrls[0]);
  expect(u.searchParams.get('bbox')).toMatch(/^-?\d+\.\d+,-?\d+\.\d+,-?\d+\.\d+,-?\d+\.\d+$/);
  expect(wmsUrls[0]).not.toContain('%7Bbbox-epsg-3857%7D');
  expect(u.searchParams.has('__z')).toBe(false);
  await page.getByRole('button', { name: 'TMS', exact: true }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.getSource('wgs-s-tms-demo')?.scheme)).toBe('tms');
});

test('MapLibre WMTS Capabilities 复用避免重复请求并选择 3857 矩阵集', async ({ page }) => {
  await page.route('**/WMTSCapabilities.xml', async (route) => {
    const resp = await route.fetch();
    await route.fulfill({ status: resp.status(), contentType: 'application/xml', body: await resp.body() });
  });
  await page.goto('/example.html?demo=maplibre-service-wmts');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  let capCount = 0;
  page.on('request', (r) => { if (/WMTSCapabilities\.xml/.test(r.url())) capCount++; });
  await page.getByRole('button', { name: 'EOX WMTS Capabilities' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getSource('wgs-s-eox-wmts')?.tiles?.[0] ?? ''))
    .toContain('GoogleMapsCompatible');
  expect(capCount).toBe(1);
});

test('MapLibre 绘制：切换几何类型自动补齐渲染层且撤销真正移除要素', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  // 绘制示例只含绘制，初始源为空要素集
  await expect.poll(() => page.evaluate(() => {
    const d = (window as any).__page.map.map.getSource('wgs-s-draw-layer')?._data;
    return (d?.geojson ?? d)?.features?.length ?? 0;
  })).toBe(0);
  // 再画一个多边形（双击结束）
  await page.mouse.click(420, 280);
  await page.mouse.click(520, 280);
  await page.mouse.click(520, 360);
  await page.mouse.dblclick(450, 350);
  await page.mouse.move(700, 400);
  // 依次切换到 circle / rectangle / point
  await page.getByRole('button', { name: '切换绘制类型' }).click();
  await page.mouse.click(650, 300);
  await page.mouse.click(730, 360);
  await page.mouse.move(700, 400);
  await page.getByRole('button', { name: '切换绘制类型' }).click();
  await page.mouse.click(700, 420);
  await page.mouse.click(800, 480);
  await page.mouse.move(900, 500);
  await page.getByRole('button', { name: '切换绘制类型' }).click();
  await page.mouse.click(900, 350);
  const state = () => page.evaluate(() => {
    const map = (window as any).__page.map;
    const layers = map.map.getStyle().layers.filter((l: any) => l.source === 'wgs-s-draw-layer');
    const fc = map.map.getSource('wgs-s-draw-layer')._data;
    const features = (fc?.geojson ?? fc).features;
    return {
      layerIds: layers.map((l: any) => l.id),
      circleFilter: layers.find((l: any) => l.id === 'wgs-l-draw-layer-circle')?.filter,
      count: features.length,
      lastGeom: features[features.length - 1]?.geometry?.type,
      recCount: map.getLayer('draw-layer')?.features?.features.length,
    };
  });
  await expect.poll(async () => (await state()).lastGeom).toBe('Point');
  const afterPoint = await state();
  expect(afterPoint.layerIds).toEqual(expect.arrayContaining(['wgs-l-draw-layer-fill', 'wgs-l-draw-layer-circle']));
  expect(JSON.stringify(afterPoint.circleFilter)).toContain('geometry-type');
  expect(afterPoint.count).toBe(4); // 面 + 圆 + 矩形 + 点
  expect(afterPoint.recCount).toBe(4);
  // 撤销点要素：从源与图层记录中真正移除，不再需要的 circle 层同步移除
  await page.getByRole('button', { name: '撤销' }).click();
  await expect.poll(async () => (await state()).count).toBe(3);
  const afterUndo = await state();
  expect(afterUndo.recCount).toBe(3);
  expect(afterUndo.layerIds).not.toContain('wgs-l-draw-layer-circle');
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 绘制线：双击结束后坐标写入源并真实渲染', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '切换绘制类型' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('当前绘制：line');
  await page.mouse.click(500, 400);
  await page.mouse.click(700, 430);
  await page.mouse.dblclick(760, 450);
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    const d = m.getSource('wgs-s-draw-layer')?._data;
    const f = (d?.geojson ?? d)?.features?.[0];
    return f?.geometry?.type === 'LineString' && f.geometry.coordinates.length >= 2
      && m.queryRenderedFeatures({ layers: ['wgs-l-draw-layer-line'] }).length > 0;
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 绘制混合几何：线不被 fill 层填充成面', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  // 默认 polygon 画一个面
  await page.mouse.click(420, 280);
  await page.mouse.click(520, 280);
  await page.mouse.click(520, 360);
  await page.mouse.dblclick(450, 350);
  await page.mouse.move(700, 400);
  // 切到 line 画一条折线
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '切换绘制类型' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('当前绘制：line');
  await page.mouse.click(600, 400);
  await page.mouse.click(740, 430);
  await page.mouse.dblclick(800, 380);
  await page.mouse.move(900, 500);
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    const d = m.getSource('wgs-s-draw-layer')?._data;
    const features = (d?.geojson ?? d)?.features ?? [];
    const fillHits = m.queryRenderedFeatures({ layers: ['wgs-l-draw-layer-fill'] });
    const lineHits = m.queryRenderedFeatures({ layers: ['wgs-l-draw-layer-line'] });
    return features.length === 2
      && features.some((f: any) => f.geometry.type === 'Polygon')
      && features.some((f: any) => f.geometry.type === 'LineString')
      && fillHits.length > 0 && fillHits.every((f: any) => f.geometry.type === 'Polygon')
      && lineHits.some((f: any) => f.geometry.type === 'LineString');
  })).toBe(true);
  const fillFilter = await page.evaluate(() => (window as any).__page.map.map
    .getStyle().layers.find((l: any) => l.id === 'wgs-l-draw-layer-fill')?.filter);
  expect(JSON.stringify(fillFilter)).toContain('geometry-type');
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 绘制清空：切换绘制类型后清空整个图层且可继续绘制', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-draw-edit');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const state = () => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    const d = m.getSource('wgs-s-draw-layer')?._data;
    const features = (d?.geojson ?? d)?.features ?? [];
    return {
      count: features.length,
      types: features.map((f: any) => f.geometry.type),
      recCount: (window as any).__page.map.getLayer('draw-layer')?.features?.features.length ?? 0,
      hits: m.queryRenderedFeatures({
        layers: m.getStyle().layers.filter((l: any) => l.source === 'wgs-s-draw-layer').map((l: any) => l.id),
      }).length,
    };
  });
  // 默认 polygon 画一个面
  await page.mouse.click(420, 280);
  await page.mouse.click(520, 280);
  await page.mouse.click(520, 360);
  await page.mouse.dblclick(450, 350);
  // 切到 line 画一条线
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '切换绘制类型' }).click();
  await page.mouse.click(600, 400);
  await page.mouse.click(740, 430);
  await page.mouse.dblclick(800, 380);
  await expect.poll(async () => (await state()).count).toBe(2);
  // 清空绘制：两种几何都从源与图层记录中移除，画布无渲染要素
  await page.getByRole('button', { name: '清空绘制' }).click();
  await expect.poll(async () => (await state()).count).toBe(0);
  const afterClear = await state();
  expect(afterClear.recCount).toBe(0);
  // GeoJSONSource.setData 由 worker 异步重算，等待渲染缓存刷新
  await expect.poll(async () => (await state()).hits).toBe(0);
  // 清空后继续绘制可正常写入新要素
  await page.mouse.click(600, 300);
  await page.mouse.click(700, 330);
  await page.mouse.dblclick(740, 280);
  await expect.poll(async () => (await state()).count).toBe(1);
  await expectNoRuntimeErrors(page, 'maplibre-draw-edit');
});

test('MapLibre 工具条测距 / 测面：双击结束后持久上图并随相机同步', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-page-shell');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.locator('.wgs-toolbar [data-tool="measure-distance"]').click();
  await page.mouse.click(420, 280);
  await page.mouse.click(520, 280);
  await page.mouse.click(520, 360);
  await page.mouse.dblclick(450, 350);
  await page.mouse.move(700, 400);
  await page.locator('.wgs-toolbar [data-tool="measure-area"]').click();
  await page.mouse.click(650, 260);
  await page.mouse.click(780, 270);
  await page.mouse.click(760, 380);
  await page.mouse.dblclick(670, 360);
  await page.mouse.move(900, 450);
  const state = () => page.evaluate(() => {
    const m = (window as any).__page.map;
    const ids = m.getLayerTree().map((x: any) => x.id);
    const labels = [...document.querySelectorAll('.wgs-measure-label')].map((e) => ({
      text: e.textContent, transform: (e as HTMLElement).style.transform,
    }));
    return {
      ids, labels,
      svgEmpty: !document.querySelector('.wgs-ml-interaction-overlay svg')?.innerHTML,
      measureLayers: m.map.getStyle().layers.filter((l: any) => /wgs-measure-/.test(l.id)).map((l: any) => l.id),
    };
  });
  await expect.poll(async () => (await state()).ids.filter((id: string) => id.startsWith('wgs-measure-')).length).toBe(2);
  const s = await state();
  expect(s.svgEmpty).toBe(true);
  expect(s.labels.length).toBe(2);
  expect(s.labels[0].text).toMatch(/km|m$/);
  expect(s.labels[1].text).toMatch(/km²|m²$/);
  expect(s.measureLayers).toEqual(expect.arrayContaining([
    'wgs-l-wgs-measure-distance-1-line', 'wgs-l-wgs-measure-area-2-fill', 'wgs-l-wgs-measure-area-2-line',
  ]));
  // 相机平移后数值标签跟随投影
  const before = s.labels[0].transform;
  await page.mouse.move(900, 400);
  await page.mouse.down();
  await page.mouse.move(700, 300, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await state()).labels[0].transform).not.toBe(before);
  // clearMeasurements 清除全部持久图层与标签
  await page.evaluate(() => (window as any).__page.map.clearMeasurements());
  await expect.poll(async () => (await state()).ids.filter((id: string) => id.startsWith('wgs-measure-')).length).toBe(0);
  expect((await state()).labels.length).toBe(0);
  await expectNoRuntimeErrors(page, 'maplibre-page-shell');
});

test('MapLibre 多窗格：拖动任意窗格时主图与其余窗格相机同步', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-layout-suite');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.evaluate(() => {
    (window as any).__panes = (window as any).__page.map.multiPaneLayout({
      panes: [{ id: 'p1', title: '视图一' }, { id: 'p2', title: '视图二' }, { id: 'p3', title: '视图三' }],
    });
  });
  await expect.poll(() => page.evaluate(() => (window as any).__panes?.panes?.length)).toBe(3);
  const cameras = () => page.evaluate(() => {
    const m = (window as any).__page.map;
    return [m.map.getCenter().toArray(), ...(window as any).__panes.panes.map((p: any) => p.map.getCenter().toArray())];
  });
  const before = await cameras();
  await page.mouse.move(400, 130);
  await page.mouse.down();
  await page.mouse.move(260, 80, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => {
    const c = await cameras();
    return c.every((p: number[]) => Math.abs(p[0] - c[0][0]) < 1e-6 && Math.abs(p[1] - c[0][1]) < 1e-6)
      && c[0][0] !== before[0][0];
  }).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-layout-suite');
});

test('MapLibre MVT / PMTiles GPU 矢量瓦片：默认上图、要素拾取与表达式高亮', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-service-mvt-pmtiles');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getStyle().layers
    .filter((l: any) => l.id.startsWith('wgs-l-pm-demo-demo-')).length)).toBe(3);
  await page.getByRole('button', { name: '矢量要素查询' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('命中');
  const text = await page.locator('#r-controls').innerText();
  expect(Number(/命中\s*(\d+)\s*个要素/.exec(text)?.[1] ?? 0)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '表达式高亮' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getStyle().layers
    .some((l: any) => l.id.startsWith('wgs-vec-hl') && l['source-layer'] === 'demo'))).toBe(true);
  const mvtTileSizes: number[] = [];
  page.on('response', async (r) => {
    if (/\/mock-ogc\/mvt\/\d+\/\d+\/\d+\.pbf/.test(r.url())) {
      try { mvtTileSizes.push((await r.body()).length); } catch { /* 忽略已释放响应 */ }
    }
  });
  await page.getByRole('button', { name: '加载 MVT 瓦片' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getStyle().layers
    .filter((l: any) => l.id.startsWith('wgs-l-mvt-demo-') && l['source-layer'] === 'demo').length)).toBeGreaterThan(0);
  // 仅断言图层存在会漏掉 Worker 中相对 URL 构造失败与空瓦片问题，必须验证真实渲染要素
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    const ids = m.getStyle().layers.filter((l: any) => String(l.id).startsWith('wgs-l-mvt-demo-')).map((l: any) => l.id);
    return m.queryRenderedFeatures({ layers: ids }).length;
  })).toBeGreaterThan(0);
  expect(mvtTileSizes.some((n) => n > 0)).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-service-mvt-pmtiles');
});

test('MapLibre 3D 地形：Terrarium DEM、hillshade 图层与天空大气生效', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-terrain');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  await page.getByRole('button', { name: '加载 DEM 地形' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return Boolean(m.getTerrain()?.source) && Boolean(m.getLayer('wgs-l-dem-hillshade')) && Boolean(m.getSky());
  })).toBe(true);
  const src = await page.evaluate(() => (window as any).__page.map.map.getStyle().sources['wgs-s-dem']);
  expect(src.type).toBe('raster-dem');
  expect(src.tiles[0]).toContain('terrarium');
  await expectNoRuntimeErrors(page, 'maplibre-terrain');
});

test('MapLibre 动效：停止后通过暂停/恢复重建并继续动画', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-effects-suite');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const snap = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.wgs-ml-effects-canvas')?.toDataURL().slice(-100) ?? '');
  await page.getByRole('button', { name: '停止全部' }).click();
  const stopped = await snap();
  await page.getByRole('button', { name: '暂停 / 恢复' }).click();
  await expect.poll(async () => (await snap()) !== stopped).toBe(true);
  const a = await snap();
  await page.waitForTimeout(300);
  expect(await snap()).not.toBe(a);
  await expectNoRuntimeErrors(page, 'maplibre-effects-suite');
});

test('MapLibre 顶点编辑与吸附：参考点/边吸附、开关与提交写回', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-vertex-edit-snap');
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.isStyleLoaded())).toBe(true);
  const geom = () => page.evaluate(() => {
    const m = (window as any).__page.map;
    const sid = m.editController.active.sourceId;
    const data = m.map.getSource(sid)._data;
    return (data.geojson ?? data).features[0].geometry.coordinates[0];
  });
  const project = (ll: number[]) => page.evaluate((c) => {
    const m = (window as any).__page.map.map;
    const q = m.project(c as never);
    const top = document.getElementById('map-root')?.getBoundingClientRect().top ?? 0;
    return { x: q.x, y: q.y + top };
  }, ll);
  const drag = async (from: number[], to: number[], dx = 0, dy = 0) => {
    const a = await project(from);
    const b = await project(to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x + dx, b.y + dy, { steps: 10 });
    await page.mouse.up();
  };
  // 参考点吸附：顶点应精确落到 [116.376, 39.900]
  await drag([116.384, 39.898], [116.376, 39.9], -3, 2);
  await expect.poll(async () => (await geom())[0]).toEqual([116.376, 39.9]);
  // 参考边吸附：拖到紫色线段中点附近，落点应位于线段上
  await drag([116.404, 39.914], [116.381, 39.917], 2, -2);
  await expect.poll(async () => (await geom())[2][0]).toBeLessThan(116.39);
  const edgeHit = (await geom())[2];
  // 线段方向 (0.018, 0.010)，校验叉积距离接近 0
  const cross = Math.abs((edgeHit[0] - 116.372) * 0.010 - (edgeHit[1] - 39.912) * 0.018) / Math.hypot(0.018, 0.010);
  expect(cross).toBeLessThan(0.0005);
  // 关闭吸附后再次拖拽，不再精确吸附到参考点
  await page.getByRole('button', { name: '吸附：开 / 关' }).click();
  await drag([116.404, 39.898], [116.376, 39.9], -4, 3);
  expect((await geom())[1]).not.toEqual([116.376, 39.9]);
  const finalGeom = await geom();
  await page.getByRole('button', { name: '提交编辑' }).click();
  const committed = await page.evaluate(() => {
    const m = (window as any).__page.map;
    const d = m.map.getSource('wgs-s-edit-poly')._data;
    return ((d.geojson ?? d).features[0].geometry.coordinates[0]);
  });
  expect(committed).toEqual(finalGeom);
  // 参考点 / 参考线 / 参考面同样可编辑，提交后源图层真实更新
  await page.getByRole('button', { name: '切换编辑目标' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('当前编辑：吸附参考点');
  await drag([116.376, 39.9], [116.374, 39.905]);
  await expect.poll(async () => (await geom())[0]).not.toBe(116.376);
  await page.getByRole('button', { name: '提交编辑' }).click();
  const pointSource = await page.evaluate(() => {
    const d = (window as any).__page.map.map.getSource('wgs-s-snap-refs')._data;
    return (d.geojson ?? d).features.find((f: any) => f.id === 'snap-point').geometry.coordinates;
  });
  expect(pointSource[0]).not.toBe(116.376);
  await page.getByRole('button', { name: '切换编辑目标' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('当前编辑：吸附参考线');
  await drag([116.372, 39.912], [116.370, 39.916]);
  await expect.poll(async () => (await geom())[0][0]).not.toBe(116.372);
  await page.getByRole('button', { name: '提交编辑' }).click();
  // 线提交后不能覆盖同图层中无 properties.id 的参考点
  const refsAfterLine = await page.evaluate(() => {
    const d = (window as any).__page.map.map.getSource('wgs-s-snap-refs')._data;
    return (d.geojson ?? d).features.map((f: any) => ({ id: f.id, type: f.geometry.type }));
  });
  expect(refsAfterLine).toEqual([
    { id: 'snap-point', type: 'Point' },
    { id: 'snap-line', type: 'LineString' },
    { id: 'snap-poly', type: 'Polygon' },
  ]);
  await page.getByRole('button', { name: '切换编辑目标' }).click();
  await expect.poll(() => page.locator('#r-controls').innerText()).toContain('当前编辑：吸附参考面');
  await drag([116.412, 39.902], [116.408, 39.900]);
  await expect.poll(async () => (await geom())[0][0][0]).not.toBe(116.412);
  await expectNoRuntimeErrors(page, 'maplibre-vertex-edit-snap');
});

test('MapLibre 离线中文标注：本机 CJK 字形生效且不请求远程 glyphs', async ({ page }) => {
  const glyphRequests: string[] = [];
  page.on('request', (req) => {
    if (/glyphs|\.pbf(\?|$)/i.test(req.url())) glyphRequests.push(req.url());
  });
  await page.goto('/example.html?demo=maplibre-local-labels');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('本机 CJK 字形');
  const state = await page.evaluate(() => {
    const map = (window as any).__page.map;
    const style = map.map.getStyle();
    const symbol = style.layers.find((l: any) => l.id === 'wgs-l-cn-labels-symbol');
    return {
      localIdeograph: map.localIdeographFontFamily,
      glyphs: style.glyphs,
      symbolFont: symbol?.layout?.['text-font'],
      symbolField: symbol?.layout?.['text-field'],
      featureCount: (() => {
        const raw = map.map.getSource('wgs-s-cn-labels')?._data;
        const data = typeof raw === 'string' ? JSON.parse(raw) : (raw?.geojson ?? raw);
        return data?.features?.length;
      })(),
    };
  });
  expect(state.localIdeograph).toContain('Microsoft YaHei');
  expect(state.glyphs).toBeUndefined();
  expect(state.symbolFont[0]).toBe('Microsoft YaHei');
  expect(state.symbolField).toEqual(['get', 'name']);
  expect(state.featureCount).toBe(8);
  await page.getByRole('button', { name: '切换本机字体栈' }).click();
  await expect(page.locator('#r-controls')).toContainText('PingFang SC');
  expect(glyphRequests).toEqual([]);
  await expectNoRuntimeErrors(page, 'maplibre-local-labels');
});

test('MapLibre COG 栅格源：cog:// 协议与色带模式注册成功', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-cog-raster');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    return map?.getSource('wgs-s-cog-rgb')?.url ?? '';
  })).toContain('cog://https://maplibre.org/');
  expect(await page.evaluate(() => Boolean((window as any).__page.map.map.getLayer('wgs-l-cog-rgb-raster')))).toBe(true);
  await page.getByRole('button', { name: '色带 COG' }).click();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    return map?.getSource('wgs-s-cog-ramp')?.url ?? '';
  })).toContain('#color:BrewerSpectral9,1.7,1.8,c');
  // kriging.tif 实际覆盖 0.500°E–0.505°E / 41.652°N–41.661°N，视角必须落在数据范围内
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    const c = map.getCenter();
    return Math.abs(c.lng - 0.5026) < 0.05 && Math.abs(c.lat - 41.6565) < 0.05 && map.getZoom() > 14;
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-cog-raster');
});

test('MapLibre 原生 Custom Style Layer 与贴地自定义层挂载和销毁', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-custom-webgl');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const l = (window as any).__page?.map?.map?.getLayer('wgs-gl-triangle');
    return l?.type;
  })).toBe('custom');
  await page.getByRole('button', { name: '贴地网格 + 高程立点' }).click();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    return Boolean(map?.getLayer('wgs-terrain-grid') && map?.getLayer('wgs-terrain-points'));
  })).toBe(true);
  await page.getByRole('button', { name: '移除自定义层' }).click();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    return ['wgs-gl-triangle', 'wgs-terrain-grid', 'wgs-terrain-points'].some((id) => Boolean(map?.getLayer(id)));
  })).toBe(false);
  await expectNoRuntimeErrors(page, 'maplibre-custom-webgl');
});

test('MapLibre 高级地形：等高线、多向山体阴影、色彩浮雕与悬浮标注', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-terrain-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page?.map?.map;
    return Boolean(
      map?.getLayer('wgs-l-adv-contour-line') &&
      map?.getLayer('wgs-l-adv-hill-hillshade') &&
      map?.getLayer('wgs-l-adv-peaks-symbol'),
    );
  })).toBe(true);
  const state = await page.evaluate(() => {
    const map = (window as any).__page.map.map;
    const style = map.getStyle();
    const hill = style.layers.find((l: any) => l.id === 'wgs-l-adv-hill-hillshade');
    const sym = style.layers.find((l: any) => l.id === 'wgs-l-adv-peaks-symbol');
    return {
      hillMethod: hill?.paint?.['hillshade-method'],
      heightOffset: sym?.layout?.['symbol-height-offset'],
      terrain: Boolean(map.getTerrain()),
      contourSource: Boolean(map.getSource('wgs-s-adv-contour-contour')),
    };
  });
  expect(state.hillMethod).toBe('multidirectional');
  expect(state.heightOffset).toEqual(['get', 'height']);
  expect(state.terrain).toBe(true);
  expect(state.contourSource).toBe(true);
  await page.getByRole('button', { name: '高程色彩浮雕' }).click();
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page.map.map;
    return map.getStyle().layers.find((l: any) => l.id === 'wgs-l-adv-relief-relief')?.type;
  })).toBe('color-relief');
  await expectNoRuntimeErrors(page, 'maplibre-terrain-advanced');
});

test('MapLibre 3D Tiles + Three.js 挂载与射线拾取', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-3d-tiles-raycast');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getLayer('wgs-3d-tiles')?.type)).toBe('custom');
  await expect(page.locator('#r-controls')).toContainText('3D Tiles 已加载');
  // AGI HQ 公开 b3dm 从 S3 下载较慢，轮询等待真实射线命中而不是仅检查按钮响应
  await expect.poll(async () => {
    await page.getByRole('button', { name: '中心射线拾取' }).click();
    return page.locator('#r-controls').innerText();
  }, { timeout: 45_000 }).toContain('命中 WGS84');
  await page.getByRole('button', { name: '销毁 3D Tiles' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-3d-tiles')))).toBe(false);
  await expectNoRuntimeErrors(page, 'maplibre-3d-tiles-raycast');
});

test('MapLibre MLT 矢量瓦片与 addProtocol 属性变换', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-mlt-protocol');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const src = (window as any).__page?.map?.map?.getSource('wgs-s-mlt-world-maplibre');
    return src?.url ?? '';
  })).toContain('/tiles-mlt/plain/tiles.json');
  await page.getByRole('button', { name: '启用属性变换' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-l-mvt-transform-mvt-circle')))).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const map = (window as any).__page.map.map;
    return map.queryRenderedFeatures({ layers: ['wgs-l-mvt-transform-mvt-circle'] }).length;
  })).toBeGreaterThan(0);
  await page.getByRole('button', { name: '查询变换后属性' }).click();
  await expect(page.locator('#r-controls')).toContainText('例示 seliTMP');
  await expectNoRuntimeErrors(page, 'maplibre-mlt-protocol');
});

test('MapLibre 非墨卡托投影：EPSG:3413 / EPSG:25832 / identity 切换', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-non-mercator');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getProjection()?.type)).toBe('EPSG:3413');
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-l-polar-3413-base')))).toBe(true);
  await page.getByRole('button', { name: 'UTM 32N EPSG:25832' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getProjection()?.type)).toBe('EPSG:25832');
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-l-utm-25832')))).toBe(true);
  await page.getByRole('button', { name: 'Identity 平面图片' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getProjection()?.type)).toBe('identity');
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-l-identity-img-img')))).toBe(true);
  await page.getByRole('button', { name: '回到墨卡托' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getProjection()?.type)).toBe('mercator');
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('wgs-l-offline-grid-tile')))).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-non-mercator');
});

test('MapLibre 球体与全球进阶：大气 / 世界副本 / 跨 180° 经线 / 球体地形热力', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-globe-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__page?.map?.map?.getProjection()?.type)).toBe('globe');
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('globe-route')))).toBe(true);
  const state = await page.evaluate(() => {
    const map = (window as any).__page.map.map;
    return {
      sky: map.getStyle().sky,
      route: map.getStyle().layers.find((l: any) => l.id === 'globe-route'),
      worldCopies: map.getRenderWorldCopies(),
    };
  });
  expect(state.sky?.['atmosphere-blend']).toEqual(['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0]);
  expect(state.route.source).toBe('globe-route-src');
  await page.getByRole('button', { name: '切换世界副本' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getRenderWorldCopies())).toBe(false);
  // globe 不绘制平铺世界副本；切到 mercator 后关闭副本会把中心约束在单幅世界内（<100°E），
  // 再次开启则允许定位到 180° 经线并绘制重复世界
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return m.getProjection()?.type === 'mercator' && m.getCenter().lng < 100;
  })).toBe(true);
  await page.getByRole('button', { name: '切换世界副本' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return m.getRenderWorldCopies() && Math.abs(m.getCenter().lng - 179) < 2;
  })).toBe(true);
  await page.getByRole('button', { name: '球体地形热力图' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getLayer('globe-heat')))).toBe(true);
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getTerrain()))).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-globe-advanced');
});

test('MapLibre 动态源与实时数据：Canvas / 降级图标 / 实时数据流', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-dynamic-sources');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('dyn-canvas')))).toBe(true);
  const state = await page.evaluate(() => {
    const map = (window as any).__page.map.map;
    return {
      canvas: Boolean(map.getSource('dyn-canvas-src')),
      fallbackIcon: JSON.stringify(map.getStyle().layers.find((l: any) => l.id === 'dyn-fallback')?.layout?.['icon-image']),
    };
  });
  expect(state.canvas).toBe(true);
  expect(state.fallbackIcon).toContain('coalesce');
  await page.getByRole('button', { name: '降级图标', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getCenter().lng < -70)).toBe(true);
  await page.getByRole('button', { name: '可拉伸九宫格图标' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getLayer('dyn-stretch')))).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const c = (window as any).__page.map.map.getCenter();
    return Math.abs(c.lng) < 10 && Math.abs(c.lat - 25) < 5;
  })).toBe(true);
  await page.getByRole('button', { name: '实时数据流开关' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getSource('dyn-live')))).toBe(true);
  // 实时流必须同时具备可见渲染层并存在要素，避免只有 source 无画面
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return Boolean(m.getLayer('dyn-live-live-point')) && m.querySourceFeatures('dyn-live').length > 0;
  })).toBe(true);
  await expect(page.locator('#r-controls')).toContainText('实时数据流运行中');
  await expectNoRuntimeErrors(page, 'maplibre-dynamic-sources');
});

test('MapLibre 标注与图标进阶：富文本 / 语言切换 / 符号过滤 / 生成图标', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-labels-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('lbl-icon')))).toBe(true);
  const initial = await page.evaluate(() => {
    const map = (window as any).__page.map.map;
    return JSON.stringify(map.getStyle().layers.find((l: any) => l.id === 'lbl-cities')?.layout?.['text-field']);
  });
  expect(initial).toContain('format');
  await page.getByRole('button', { name: '切换语言' }).click();
  await expect.poll(() => page.evaluate(() =>
    JSON.stringify((window as any).__page.map.map.getStyle().layers.find((l: any) => l.id === 'lbl-cities')?.layout?.['text-field']),
  )).toContain('name:zh');
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.queryRenderedFeatures().filter((f: any) => f.layer.id === 'lbl-cities').map((f: any) => f.properties.name_zh),
  )).toContain('奥地利');
  await page.getByRole('button', { name: '过滤 Austria' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.queryRenderedFeatures().filter((f: any) => f.layer.id === 'lbl-cities').map((f: any) => f.properties.name_zh),
  )).toEqual(['奥地利']);
  await page.getByRole('button', { name: '清除过滤' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return m.getFilter('lbl-cities') === undefined
      && m.queryRenderedFeatures().filter((f: any) => f.layer.id === 'lbl-cities').length === 4;
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-labels-advanced');
});

test('MapLibre 表达式与相机动效进阶：渐变虚线 / 环绕相机 / 跟随鼠标', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-expressions-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('expr-route')))).toBe(true);
  const paint = await page.evaluate(() => (window as any).__page.map.map.getStyle().layers.find((l: any) => l.id === 'expr-route')?.paint);
  expect(JSON.stringify(paint['line-gradient'])).toContain('line-progress');
  expect(paint['line-dasharray']).toEqual([10, 2.4]);
  await page.getByRole('button', { name: '跟随鼠标符号' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getLayer('expr-follow')))).toBe(true);
  const before = await page.evaluate(() => (window as any).__page.map.map.getBearing());
  await page.getByRole('button', { name: '环绕相机开关' }).click();
  await expect.poll(() => page.evaluate((b0) => {
    const b = (window as any).__page.map.map.getBearing();
    return Math.abs(((b - b0 + 540) % 360) - 180);
  }, before)).toBeGreaterThan(0.5);
  await expectNoRuntimeErrors(page, 'maplibre-expressions-advanced');
});

test('MapLibre 交互与导航进阶：性能监视 / 交互开关 / hash 路由 / 区域约束', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-interaction-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.locator('#r-controls').innerText(), { timeout: 15_000 }).toContain('FPS');
  await page.getByRole('button', { name: '关闭旋转与双击缩放' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.dragRotate.isEnabled())).toBe(false);
  await page.getByRole('button', { name: 'URL hash 路由' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('#');
  await page.getByRole('button', { name: '限制平移范围' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getMaxBounds()))).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-interaction-advanced');
});

test('MapLibre 室内 3D 与 HTML 聚类：楼层挤出 / 环形图 Marker / 人口密度', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-indoor-cluster');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page?.map?.map?.getLayer('ind-floor')))).toBe(true);
  const spec = await page.evaluate(() => (window as any).__page.map.map.getStyle().layers.find((l: any) => l.id === 'ind-floor'));
  expect(spec.type).toBe('fill-extrusion');
  expect(spec.paint['fill-extrusion-height']).toEqual(['get', 'height']);
  await page.getByRole('button', { name: '室内楼层切换' }).click();
  await expect.poll(() => page.evaluate(() =>
    JSON.stringify((window as any).__page.map.map.getFilter('ind-floor')),
  )).toBe(JSON.stringify(['==', ['get', 'level'], 1]));
  await page.getByRole('button', { name: 'HTML 环形图聚类' }).click();
  await expect.poll(() => page.locator('.maplibregl-marker').count()).toBeGreaterThan(0);
  // HTML Marker 不受原生 visibility 控制，图层树关闭 ind-cluster 必须同步隐藏环形图
  await page.locator('.wgs-layer-row[data-layer-id="ind-cluster"] input[type="checkbox"]').uncheck();
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.maplibregl-marker')].every((m) => m.style.display === 'none'),
  )).toBe(true);
  await page.locator('.wgs-layer-row[data-layer-id="ind-cluster"] input[type="checkbox"]').check();
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.maplibregl-marker')].some((m) => m.style.display !== 'none'),
  )).toBe(true);
  await page.getByRole('button', { name: '人口密度热力' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return Boolean(m.getLayer('ind-density'))
      && m.querySourceFeatures('ind-density-src').length > 0
      && Array.isArray(m.getPaintProperty('ind-density', 'heatmap-opacity'));
  })).toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-indoor-cluster');
});

test('MapLibre 地图级选项：抬高中心点 / 协作手势 / 署名位置', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-map-options-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  const init = await page.evaluate(() => ({
    maxPitch: (window as any).__page.map.map.getMaxPitch(),
    elevation: (window as any).__page.map.getCenterElevation(),
    cooperative: (window as any).__page.map.isCooperativeGesturesEnabled(),
  }));
  expect(init.maxPitch).toBeGreaterThanOrEqual(100);
  expect(init.elevation).toBe(541);
  expect(init.cooperative).toBe(true);
  await page.getByRole('button', { name: '中心抬高 541m + pitch 100' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getPitch())).toBeGreaterThan(95);
  await page.getByRole('button', { name: '协作手势开关' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.isCooperativeGesturesEnabled())).toBe(false);
  await page.getByRole('button', { name: '署名位置切换' }).click();
  await expect(page.locator('#r-controls')).toContainText('右下角');
  await expectNoRuntimeErrors(page, 'maplibre-map-options-advanced');
});

test('MapLibre 图标与字体进阶：远程 SVG / 动画图标 / 帧序列 / font-faces / Web Font', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-symbols-fonts');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await page.getByRole('button', { name: '远程 SVG 符号' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.hasImage('https://maplibre.org/maplibre-gl-js/docs/assets/logo.svg'),
  ), { timeout: 15_000 }).toBe(true);
  await page.getByRole('button', { name: 'Canvas 动画图标' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return m.hasImage('sf-pulse') && m.queryRenderedFeatures().filter((f: any) => f.layer.id === 'sf-pulse').length > 0;
  }), { timeout: 15_000 }).toBe(true);
  await page.getByRole('button', { name: '雷达帧序列' }).click();
  await expect.poll(() => page.evaluate(() =>
    String((window as any).__page.map.map.getSource('sf-radar-src')?.url ?? ''),
  ), { timeout: 15_000 }).toContain('radar');
  await page.getByRole('button', { name: 'Font Faces 小语种' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    return Boolean(m.getFontFaces()) && m.queryRenderedFeatures().filter((f: any) => f.layer.id === 'sf-font-layer').length > 0;
  }), { timeout: 20_000 }).toBe(true);
  await page.getByRole('button', { name: 'Web Font 标注' }).click();
  await expect.poll(() => page.evaluate(() =>
    JSON.stringify((window as any).__page.map.map.getStyle().layers.find((l: any) => l.id === 'sf-font-layer')?.layout?.['text-font']),
  ), { timeout: 20_000 }).toContain('Rampart One');
  await expectNoRuntimeErrors(page, 'maplibre-symbols-fonts');
});

test('MapLibre Globe 自定义 WebGL 层：三角面 / 细分瓦片 / 缩放换算', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-globe-custom-advanced');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getProjection()?.type)).toBe('globe');
  await page.getByRole('button', { name: 'Globe 三角面' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getLayer('gc-tri')?.type)).toBe('custom');
  await page.getByRole('button', { name: '细分瓦片网格' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getLayer('gc-mesh')?.type)).toBe('custom');
  await page.getByRole('button', { name: '保持星球大小飞行' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getCenter().lat), { timeout: 10_000 })
    .toBeGreaterThan(75);
  await expectNoRuntimeErrors(page, 'maplibre-globe-custom-advanced');
});

test('MapLibre 非墨卡托 GeoJSON 与 Nominatim 地理编码：Worker 投影 / 在线与离线回退', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-polar-geojson-geocode');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getProjection()?.type)).toBe('EPSG:3413');
  // Worker 注入 proj4 投影处理器后，EPSG:3413 下原生经纬度 GeoJSON 必须真实切片并渲染
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.querySourceFeatures('wgs-s-pg-polar').length > 0
    && (window as any).__page.map.map.queryRenderedFeatures().some((f: any) => f.layer.id === 'wgs-l-pg-polar'),
  ), { timeout: 25_000 }).toBe(true);
  await page.getByRole('button', { name: 'Worker 投影处理器' }).click();
  await expect(page.locator('#r-controls')).toContainText('已注入');
  await page.getByRole('button', { name: 'Nominatim 地理编码' }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.queryRenderedFeatures().some((f: any) => f.layer.id === 'pg-geocode-layer'),
  ), { timeout: 25_000 }).toBe(true);
  await expect(page.locator('#r-controls')).toContainText('命中 3 条');
  await expectNoRuntimeErrors(page, 'maplibre-polar-geojson-geocode');
});

test('MapLibre Quantized Mesh 地形：raster-dem 协议源、hillshade、高程查询与移除', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-quantized-mesh');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__quantized)), { timeout: 30_000 }).toBe(true);
  const state = await page.evaluate(() => {
    const h = (window as any).__quantized;
    const m = (window as any).__page.map.map;
    return {
      protocol: h.protocol,
      terrain: m.getTerrain(),
      hasSource: Boolean(m.getSource(h.terrainSourceId)),
      hasHillshade: Boolean(m.getLayer(h.hillshadeLayerId)),
      maxZoom: h.dataset.maxZoom,
    };
  });
  expect(state.protocol).toMatch(/^quantized-mesh/);
  expect(state.terrain.source).toBeTruthy();
  expect(state.hasSource).toBe(true);
  expect(state.hasHillshade).toBe(true);
  expect(state.maxZoom).toBeGreaterThanOrEqual(10);
  await page.getByRole('button', { name: '查看中心高程' }).click();
  await expect(page.locator('#r-controls')).toContainText('高程');
  await expect(page.locator('#r-controls')).not.toContainText('无数据');
  await page.getByRole('button', { name: '放大地形夸张' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getTerrain()?.exaggeration)).toBe(2.4);
  await page.getByRole('button', { name: '移除地形' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getTerrain())).toBeNull();
  await expectNoRuntimeErrors(page, 'maplibre-quantized-mesh');
});

test('MapLibre Babylon.js 3D 模型：Custom Layer 共享 GL 上下文与相机同步', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-babylon-model');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const h = (window as any).__babylon;
    return Boolean(h?.getState?.()?.scene);
  }), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as any).__babylon.getState().scene.meshes.length), { timeout: 30_000 })
    .toBeGreaterThan(2);
  await expect(page.locator('#r-controls')).toContainText('Babylon.js glTF 模型就绪');
  await page.getByRole('button', { name: '强调俯视视角' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.getPitch())).toBeGreaterThan(70);
  await expect(page.evaluate(() => Boolean((window as any).__page.map.map.getLayer('bb-model')))).resolves.toBe(true);
  await expectNoRuntimeErrors(page, 'maplibre-babylon-model');
});

test('MapLibre Terra Draw 第三方绘制控件挂载与要素读取', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-terra-draw');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__terraDraw?.control)), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.locator('.maplibregl-ctrl-top-left button').count()).toBeGreaterThan(8);
  await expect(page.locator('.maplibregl-ctrl-top-left button[title="Point"]')).toBeVisible();
  await page.getByRole('button', { name: '查看已绘制要素' }).click();
  await expect(page.locator('#r-controls')).toContainText('Terra Draw 已绘制要素：0 个');
  await expectNoRuntimeErrors(page, 'maplibre-terra-draw');
});

test('MapLibre Mapbox GL Draw 多边形绘制与球面面积计算', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-mapbox-draw');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__mapboxDraw?.control)), { timeout: 20_000 }).toBe(true);
  // 通过官方 draw.create 事件链路注入一个 0.01° 方形多边形，验证 MapLibre 类名兼容样式与面积计算
  await page.evaluate(() => {
    const draw = (window as any).__mapboxDraw.control;
    draw.add({
      type: 'Feature', properties: {},
      geometry: { type: 'Polygon', coordinates: [[[-91.9, 42.7], [-91.89, 42.7], [-91.89, 42.71], [-91.9, 42.71], [-91.9, 42.7]]] },
    });
    (window as any).__page.map.map.fire('draw.create', { features: draw.getAll().features });
  });
  await expect(page.locator('[data-testid="mapbox-draw-area"]')).toContainText('平方米');
  await expect(page.locator('[data-testid="mapbox-draw-area"]')).toContainText('要素 1 个');
  await expect.poll(() => page.evaluate(() =>
    (window as any).__page.map.map.getStyle().layers.some((l: any) =>
      l.id.startsWith('gl-draw-polygon-fill-inactive')),
  )).toBe(true);
  await page.getByRole('button', { name: '清空绘制' }).click();
  await expect(page.locator('[data-testid="mapbox-draw-area"]')).toContainText('点击左上角多边形工具开始绘制');
  await expectNoRuntimeErrors(page, 'maplibre-mapbox-draw');
});

test('MapLibre 本地 GeoJSON：File System Access 封装、点线面分层与移除', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-local-geojson');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__localGeoJson)), { timeout: 20_000 }).toBe(true);
  await page.getByRole('button', { name: '加载内置点线面样例' }).click();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as any).__page.map.map;
    const sid = (window as any).__localGeoJson.sourceId;
    const src = m.getSource(sid) as any;
    return (src?._data?.geojson?.features?.length ?? src?._data?.features?.length) === 4
      && ['-polygons', '-lines', '-points'].every((suffix) =>
        m.getLayer((window as any).__localGeoJson.layerId + suffix));
  }), { timeout: 15_000 }).toBe(true);
  await expect(page.locator('#r-controls')).toContainText('4 个要素');
  await expect.poll(() => page.evaluate(() => (window as any).__page.map.map.queryRenderedFeatures()
    .some((f: any) => f.layer.id.endsWith('-points')))).toBe(true);
  await page.getByRole('button', { name: '移除本地图层' }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__page.map.map.getSource((window as any).__localGeoJson.sourceId))))
    .toBe(false);
  await expectNoRuntimeErrors(page, 'maplibre-local-geojson');
});

test('MapLibre 360° 全景：标记进入、全景模式与退出恢复', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-photosphere');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__photosphere)), { timeout: 20_000 }).toBe(true);
  await expect(page.locator('[data-testid="photosphere-marker"]')).toBeVisible();
  await page.getByRole('button', { name: '直接进入全景' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__photosphere.getMode()), { timeout: 15_000 }).toBe('inside');
  await expect(page.locator('[data-testid="photosphere-exit"]')).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('已进入全景');
  await page.locator('[data-testid="photosphere-exit"]').click();
  await expect.poll(() => page.evaluate(() => (window as any).__photosphere.getMode()), { timeout: 15_000 }).toBe('outside');
  await expect(page.locator('#r-controls')).toContainText('已退出全景');
  await expectNoRuntimeErrors(page, 'maplibre-photosphere');
});

test('MapLibre 滚动叙事：章节滚动驱动 flyTo 与高亮同步', async ({ page }) => {
  await page.goto('/example.html?demo=maplibre-scroll-story');
  await expect(page.locator('#map-root canvas.maplibregl-canvas').first()).toBeVisible();
  await expect(page.locator('#wgs-scroll-story section')).toHaveCount(8);
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__scrollStory)), { timeout: 20_000 }).toBe(true);
  await page.evaluate(() => {
    const el = document.querySelector('#wgs-scroll-story section#aldgate');
    (document.querySelector('#wgs-scroll-story') as HTMLElement).scrollTop = (el as HTMLElement).offsetTop;
  });
  await expect.poll(() => page.evaluate(() => (window as any).__scrollStory.getActiveChapter()), { timeout: 10_000 })
    .toBe('aldgate');
  await expect(page.locator('#wgs-scroll-story section#aldgate')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() =>
    Math.abs((window as any).__page.map.map.getCenter().lng - (-0.07571203)) < 0.02,
  ), { timeout: 15_000 }).toBe(true);
  await page.getByRole('button', { name: '下一章' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__scrollStory.getActiveChapter())).toBe('london-bridge');
  await expectNoRuntimeErrors(page, 'maplibre-scroll-story');
});
