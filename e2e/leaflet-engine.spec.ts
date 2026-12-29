import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors } from './helpers';

const LEAFLET_EXAMPLES = [
  'leaflet-page-shell', 'leaflet-page-blank', 'leaflet-page-toolbar', 'leaflet-page-statusbar',
  'leaflet-page-theme', 'leaflet-page-update', 'leaflet-page-custom-tool', 'leaflet-shell-slots',
  'leaflet-data-vector', 'leaflet-data-csv-topo', 'leaflet-data-kml-gpx',
  'leaflet-data-label-highlight', 'leaflet-data-pick', 'leaflet-data-wkb', 'leaflet-data-geojson-properties',
  'leaflet-analysis', 'leaflet-wkt-utils', 'leaflet-analysis-spatial', 'leaflet-thematic-classify',
  'leaflet-analysis-nearest', 'leaflet-analysis-boolean',
  'leaflet-layer-ops', 'leaflet-layer-group', 'leaflet-layer-order', 'leaflet-layer-legend-control',
  'leaflet-compare', 'leaflet-compare-swipe', 'leaflet-layout-diff', 'leaflet-layout-panes', 'leaflet-layout-inset',
  'leaflet-export', 'leaflet-view-locate', 'leaflet-popup-measure', 'leaflet-frames-export',
  'leaflet-trajectory', 'leaflet-timeline-filter', 'leaflet-map-composer', 'leaflet-view-history',
  'leaflet-services', 'leaflet-service-wfs', 'leaflet-service-ogc', 'leaflet-service-public-wfs',
  'leaflet-service-eox-wmts', 'leaflet-service-arcgis', 'leaflet-service-ogc-batch', 'leaflet-service-wms-xyz',
  'leaflet-effects-blend', 'leaflet-effects-sprite', 'leaflet-effects-animation', 'leaflet-wkt-quickview',
  'leaflet-interaction', 'leaflet-select-context', 'leaflet-draw-marker',
];

test('示例中心与 API 文档切换到 Leaflet 2D 引擎', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-item')).toHaveCount(3);
  await page.locator('#g-engine-nav [data-id="leaflet"]').click();
  await expect(page.locator('.g-card')).toHaveCount(LEAFLET_EXAMPLES.length);
  await expect(page.locator('.g-cat-btn')).toHaveCount(10); // 全部示例 + 9 个 Leaflet 分类
  expect(page.url()).toContain('engine=leaflet');
  const ids = await page.locator('.g-card').evaluateAll((els) => els.map((el) => el.getAttribute('data-id')));
  expect(ids.sort()).toEqual([...LEAFLET_EXAMPLES].sort());

  await page.locator('#g-docs-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-docs-nav .wgs-nav-item')).toHaveCount(3);
  await page.locator('#g-docs-nav a[data-id="doc-leaflet"]').click();
  await expect(page.locator('h1')).toContainText('Leaflet');
  await expect(page.locator('#docs-toc a').first()).toBeVisible();
});

for (const id of LEAFLET_EXAMPLES) {
  test(`Leaflet 示例 ${id}：画布与页面壳正常、无运行异常`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(`/example.html?engine=leaflet&demo=${id}`);
    await expect(page.locator('#r-code')).toHaveText(/^\d{2,3}$/);
    await expect(page.locator('#r-title')).not.toBeEmpty();
    await expect(page.locator('.leaflet-container').first()).toBeVisible();
    await expect(page.locator('.wgs-page').first()).toBeVisible();
    await expectNoRuntimeErrors(page, id);
    expect(pageErrors, `示例 ${id} 出现未捕获异常`).toEqual([]);
  });
}

test('Leaflet 页面壳：工具条、缩放与状态栏联动', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-page-shell');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await expect(page.locator('#r-controls')).toContainText('Leaflet 页面壳已就绪');
  await page.getByRole('button', { name: '放大一级' }).click();
  await expect(page.locator('#r-controls')).toContainText('缩放：12');
  await page.getByRole('button', { name: '定位北京' }).click();
  await page.getByRole('button', { name: '明暗主题' }).click();
  await expect(page.locator('#r-controls')).toContainText('主题：深色');
  await expectNoRuntimeErrors(page, 'leaflet-page-shell');
});

test('Leaflet 矢量样式与表达式：点线面渲染到 SVG', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-data-vector');
  await expect(page.locator('.leaflet-pane path').first()).toBeVisible();
  const paths = await page.locator('.leaflet-pane path').count();
  expect(paths).toBeGreaterThanOrEqual(4);
  await expect(page.locator('#r-controls')).toContainText('矢量图层：3 个');
  await page.getByRole('button', { name: '缩放到 GeoJSON' }).click();
  await expectNoRuntimeErrors(page, 'leaflet-data-vector');
});

test('Leaflet 图层操作：属性过滤与 DOM mix-blend-mode', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-layer-ops');
  await expect(page.locator('.leaflet-pane path').first()).toBeVisible();
  const before = await page.locator('.leaflet-pane path').count();
  await page.getByRole('button', { name: '过滤 pop>80' }).click();
  await expect(page.locator('#r-controls')).toContainText('仅保留 pop>80');
  await expect(page.locator('.leaflet-pane path')).toHaveCount(before - 1);
  await page.getByRole('button', { name: '清除过滤' }).click();
  await expect(page.locator('.leaflet-pane path')).toHaveCount(before);
  await page.getByRole('button', { name: 'multiply 混合' }).click();
  const blend = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>('[class*="wgs-pane-area"]');
    return pane ? getComputedStyle(pane).mixBlendMode : '';
  });
  expect(blend).toBe('multiply');
  await page.getByRole('button', { name: 'normal' }).click();
  await expectNoRuntimeErrors(page, 'leaflet-layer-ops');
});

test('Leaflet 交互：要素点击弹窗与悬停提示', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-interaction');
  await expect(page.locator('.leaflet-interactive').first()).toBeVisible();
  await page.locator('.leaflet-interactive').first().hover();
  await expect(page.locator('.wgs-tooltip')).toBeVisible();
  await expect(page.locator('.wgs-tooltip')).toContainText('天安门');
  await page.locator('.leaflet-interactive').first().click();
  await expect(page.locator('.leaflet-popup')).toHaveCount(1);
  await expect(page.locator('.leaflet-popup')).toContainText('天安门');
  await expect(page.locator('#r-log-list')).toContainText('featureclick');
  await expectNoRuntimeErrors(page, 'leaflet-interaction');
});

test('Leaflet 卷帘对比：分隔线拖动与位置更新', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-compare');
  await expect(page.locator('.wgs-swipe-divider')).toBeVisible();
  await page.getByRole('button', { name: '卷帘 30%' }).click();
  await expect(page.locator('#r-controls')).toContainText('卷帘位置 30%');
  await page.getByRole('button', { name: '闪烁对比' }).click();
  await expect(page.locator('#r-controls')).toContainText('800ms 交替');
  await expectNoRuntimeErrors(page, 'leaflet-compare');
});

test('Leaflet 高 DPI 导出：生成 PNG 缩略图', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-export');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: '保存视图状态' }).click();
  await expect(page.locator('#r-controls')).toContainText('已保存 zoom=');
  await page.getByRole('button', { name: '导出 2x PNG' }).click();
  await expect(page.locator('#r-controls')).toContainText('导出成功', { timeout: 20000 });
  await expect(page.locator('#r-controls img')).toBeVisible();
  await expectNoRuntimeErrors(page, 'leaflet-export');
});

test('Leaflet 空间分析：缓冲、差集与半径查询', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-analysis');
  await expect(page.locator('.leaflet-pane path').first()).toBeVisible();
  await page.getByRole('button', { name: '半径查询' }).click();
  await expect(page.locator('#r-controls')).toContainText('2km 内命中');
  await page.getByRole('button', { name: '最近点' }).click();
  await expect(page.locator('#r-controls')).toContainText('最近距离：');
  await expectNoRuntimeErrors(page, 'leaflet-analysis');
});

test('Leaflet WKT 工具：面积、长度、四至与 GCJ-02 转换', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-wkt-utils');
  await expect(page.locator('#r-controls')).toContainText('面积');
  await expect(page.locator('#r-controls')).toContainText('长度');
  await page.getByRole('button', { name: 'GCJ-02 转换' }).click();
  await expect(page.locator('#r-controls')).toContainText('GCJ-02 首点');
  await page.getByRole('button', { name: '查看四至与节点数' }).click();
  await expect(page.locator('#r-controls')).toContainText('四至：');
  await expectNoRuntimeErrors(page, 'leaflet-wkt-utils');
});

test('Leaflet 像素拾取与图层分组显隐', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-data-pick');
  await page.locator('.leaflet-interactive').first().click();
  await expect(page.locator('#r-controls')).toContainText('命中：');
  await expectNoRuntimeErrors(page, 'leaflet-data-pick');

  await page.goto('/example.html?demo=leaflet-layer-group');
  await expect(page.locator('.wgs-layer-group').first()).toBeVisible();
  await page.getByRole('button', { name: '隐藏 / 显示分组' }).click();
  await expect(page.locator('#r-controls')).toContainText('分组已隐藏');
  await expectNoRuntimeErrors(page, 'leaflet-layer-group');
});

test('Leaflet 视图书签、复位与 DOM 混合模式', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-view-locate');
  await expect(page.locator('#r-controls')).toContainText('缩放限制 8–16');
  await page.getByRole('button', { name: '回到上海书签' }).click();
  await expect(page.locator('#r-controls')).toContainText('当前视图：上海');
  await page.locator('#r-controls').getByRole('button', { name: '复位视图' }).click();
  await expect(page.locator('#r-controls')).toContainText('已复位');
  await expectNoRuntimeErrors(page, 'leaflet-view-locate');

  await page.goto('/example.html?demo=leaflet-effects-blend');
  await page.getByRole('button', { name: '切换混合模式' }).click();
  await expect(page.locator('#r-controls')).toContainText('multiply');
  const blend = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>('[class*="wgs-pane-lf-blend"]');
    return pane ? getComputedStyle(pane).mixBlendMode : '';
  });
  expect(blend).toBe('multiply');
  await expectNoRuntimeErrors(page, 'leaflet-effects-blend');
});

test('Leaflet WFS / OGC API Features 与右键菜单', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-service-wfs');
  await expect(page.locator('.leaflet-pane path').first()).toBeVisible();
  await page.getByRole('button', { name: 'WFS 状态' }).click();
  await expect(page.locator('#r-controls')).toContainText('WFS：');
  await expectNoRuntimeErrors(page, 'leaflet-service-wfs');

  await page.goto('/example.html?demo=leaflet-select-context');
  const box = await page.locator('.leaflet-container').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + 240, box!.y + 160, { button: 'right' });
  await expect(page.locator('.wgs-context-menu')).toBeVisible();
  await expect(page.locator('.wgs-context-menu')).toContainText('查看中心坐标');
  await expectNoRuntimeErrors(page, 'leaflet-select-context');
});

test('页面壳层级：工具条与底图切换器不被引擎画布遮盖', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-page-shell');
  await expect(page.locator('.wgs-toolbar')).toBeVisible();
  const layers = await page.evaluate(() => {
    const map = document.querySelector<HTMLElement>('.wgs-map')!;
    const toolbar = document.querySelector<HTMLElement>('.wgs-toolbar')!;
    const basemap = document.querySelector<HTMLElement>('.wgs-basemap-switch')!;
    const ms = getComputedStyle(map);
    const rect = toolbar.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      mapZ: Number(ms.zIndex),
      isolation: ms.isolation,
      toolbarZ: Number(getComputedStyle(toolbar).zIndex),
      basemapZ: Number(getComputedStyle(basemap).zIndex),
      toolbarHit: toolbar.contains(hit),
    };
  });
  expect(layers.mapZ).toBe(0);
  expect(layers.isolation).toBe('isolate');
  expect(layers.toolbarZ).toBeGreaterThan(layers.mapZ);
  expect(layers.basemapZ).toBeGreaterThan(layers.mapZ);
  expect(layers.toolbarHit).toBe(true);
  await expectNoRuntimeErrors(page, 'leaflet-page-shell');
});

test('Leaflet 绘制过程：mousemove 实时草图与顶点提交', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-draw-marker');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  await page.getByRole('button', { name: '面标绘' }).click();
  const box = await page.locator('.leaflet-container').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + 380, box!.y + 220);
  await page.mouse.move(box!.x + 520, box!.y + 240, { steps: 4 });
  await page.mouse.click(box!.x + 520, box!.y + 240);
  await page.mouse.move(box!.x + 470, box!.y + 360, { steps: 4 });
  await expect(page.locator('.leaflet-wgsDrawPreview-pane path')).toHaveCount(3);
  await page.mouse.dblclick(box!.x + 470, box!.y + 360);
  await expect(page.locator('#r-controls')).toContainText('已绘制 面标绘');
  await expectNoRuntimeErrors(page, 'leaflet-draw-marker');
});

test('Leaflet 卷帘：pane 铺满视口且 clip-path 真正裁剪公开 WFS 图层', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-compare');
  await expect(page.locator('.leaflet-pane path').first()).toBeVisible();
  const size = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>('.leaflet-map-pane')!;
    const r = pane.getBoundingClientRect();
    return { w: r.width, h: r.height };
  });
  expect(size.w).toBeGreaterThan(200);
  expect(size.h).toBeGreaterThan(200);
  await expect(page.locator('.wgs-swipe-label')).toHaveCount(2);
  await expect(page.locator('.leaflet-wgs-pane-pub-lrdl-3-pane')).toHaveCSS('clip-path', 'inset(0px 0px 0px 50%)');
  await page.getByRole('button', { name: '卷帘 30%' }).click();
  await expect(page.locator('.leaflet-wgs-pane-pub-lrdl-3-pane')).toHaveCSS('clip-path', 'inset(0px 0px 0px 70%)');
  await expect(page.locator('#r-controls')).toContainText('卷帘位置 30%');
  await expectNoRuntimeErrors(page, 'leaflet-compare');
});

test('Leaflet 公开 OGC 服务：天地图 WFS 与本地 OGC 批量调度', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/example.html?demo=leaflet-service-public-wfs');
  await expect(page.locator('#r-controls')).toContainText('公开 WFS 公路已上图', { timeout: 30_000 });
  await expectNoRuntimeErrors(page, 'leaflet-service-public-wfs');

  await page.goto('/example.html?demo=leaflet-service-ogc-batch');
  await expect(page.locator('#r-controls')).toContainText('批量 5/5', { timeout: 30_000 });
  await expectNoRuntimeErrors(page, 'leaflet-service-ogc-batch');
});

test('Leaflet 图层树与分级填色：面板可见且三档 fillColor 独立生效', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-thematic-classify');
  const panel = page.locator('.wgs-panel[data-panel="layers"]');
  await expect(panel).toHaveAttribute('data-open', 'true');
  await expect(panel.locator('.wgs-layer-row')).toHaveCount(3);

  await expect.poll(() => page.locator('.leaflet-container svg path').evaluateAll(
    (els) => els.slice(0, 3).map((el) => `${el.getAttribute('fill')}/${el.getAttribute('fill-opacity')}`),
  )).toEqual(['#93c5fd/0.55', '#f59e0b/0.55', '#dc2626/0.55']);
  await expectNoRuntimeErrors(page, 'leaflet-thematic-classify');
});
