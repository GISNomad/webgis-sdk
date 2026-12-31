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
  'leaflet-service-mvt-pmtiles', 'leaflet-service-wcs-coverages',
  'leaflet-effects-blend', 'leaflet-effects-sprite', 'leaflet-effects-animation', 'leaflet-wkt-quickview',
  'leaflet-effects-suite',
  'leaflet-interaction', 'leaflet-select-context', 'leaflet-draw-marker', 'leaflet-overlay-three-deck',
  'leaflet-echarts-scatter', 'leaflet-echarts-lines', 'leaflet-echarts-custom',
  'leaflet-thematic-suite', 'leaflet-edit-snap',
  'leaflet-composition-suite', 'leaflet-timeline-suite', 'leaflet-view-location',
];

test('示例中心与 API 文档切换到 Leaflet 2D 引擎', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  await page.locator('#g-engine-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-engine-nav .wgs-nav-item')).toHaveCount(4);
  await page.locator('#g-engine-nav [data-id="leaflet"]').click();
  await expect(page.locator('.g-card')).toHaveCount(LEAFLET_EXAMPLES.length);
  await expect(page.locator('.g-cat-btn')).toHaveCount(11); // 全部示例 + 10 个 Leaflet 分类
  expect(page.url()).toContain('engine=leaflet');
  const ids = await page.locator('.g-card').evaluateAll((els) => els.map((el) => el.getAttribute('data-id')));
  expect(ids.sort()).toEqual([...LEAFLET_EXAMPLES].sort());

  await page.locator('#g-docs-nav .wgs-nav-trigger').click();
  await expect(page.locator('#g-docs-nav .wgs-nav-item')).toHaveCount(4);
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
  await expect(page.locator('.leaflet-popup')).toHaveCSS('opacity', '1');
  await expect(page.locator('.leaflet-popup')).toHaveCSS('visibility', 'visible');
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

  // 圆标绘两点完成后须生成闭合 POLYGON 并真正上图
  await page.getByRole('button', { name: '圆标绘' }).click();
  await page.mouse.click(box!.x + 500, box!.y + 380);
  await page.mouse.move(box!.x + 580, box!.y + 420, { steps: 4 });
  await page.mouse.click(box!.x + 580, box!.y + 420);
  await expect(page.locator('#r-controls')).toContainText('已绘制 圆标绘：POLYGON');
  await expect(page.locator('.leaflet-pane[class*="wgs-pane-draw"] path')).toHaveCount(2);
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
  await expect(page.locator('.leaflet-wgs-pane-pub-boua-2-pane')).toHaveCSS('clip-path', 'inset(0px 50% 0px 0px)');
  await expect(page.locator('.leaflet-wgs-pane-pub-lrdl-3-pane')).toHaveCSS('clip-path', 'inset(0px 0px 0px 50%)');
  await page.getByRole('button', { name: '卷帘 30%' }).click();
  // 分隔线位于 30% 时，A 只显示左侧 30%、B 从 30% 起向右显示，与分隔线同侧
  await expect(page.locator('.leaflet-wgs-pane-pub-boua-2-pane')).toHaveCSS('clip-path', 'inset(0px 70% 0px 0px)');
  await expect(page.locator('.leaflet-wgs-pane-pub-lrdl-3-pane')).toHaveCSS('clip-path', 'inset(0px 0px 0px 30%)');
  expect(await page.locator('.wgs-swipe-divider').evaluate((el) => (el as HTMLElement).style.left)).toBe('30%');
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

test('Leaflet 空间分析：400m 缓冲尺度正确，圆选命中面要素且最近点距离为米', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-analysis');
  // 400m 缓冲叠加在原 3.4km 面上，zoom 12 的 SVG 包围盒应在百像素级；若误按 400km 会铺满视口
  await expect.poll(() => page.locator('.leaflet-container svg path').first().evaluate(
    (el) => (el as SVGPathElement).getBBox().width,
  )).toBeGreaterThan(80);
  const width = await page.locator('.leaflet-container svg path').first().evaluate(
    (el) => (el as SVGPathElement).getBBox().width,
  );
  expect(width).toBeLessThan(220);

  await page.getByRole('button', { name: '半径查询' }).click();
  await expect(page.locator('#r-controls')).toContainText('2km 内命中 2 个要素');

  await page.getByRole('button', { name: '最近点' }).click();
  await expect(page.locator('#r-controls')).toContainText(/最近距离：1[0-9]{3} m/);
  await expectNoRuntimeErrors(page, 'leaflet-analysis');
});

test('Leaflet 缩放区间与图层锁定：切换 zoom 按 minZoom 显隐规划范围', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-layer-legend-control');
  const zonePane = page.locator('.leaflet-pane[class*="lg-zone"]');
  await expect(zonePane.locator('path')).toHaveCount(1);
  await expect(page.locator('.wgs-panel[data-panel="layers"] .wgs-layer-row[data-layer-id="lg-zone"]')).toContainText('规划范围');

  await page.getByRole('button', { name: '缩放到 10（隐藏）' }).click();
  await expect(zonePane.locator('path')).toHaveCount(0);
  await expect(page.locator('#r-controls')).toContainText('zoom 10：规划范围因 minZoom=11 隐藏');

  await page.getByRole('button', { name: '缩放到 12（显示）' }).click();
  await expect(zonePane.locator('path')).toHaveCount(1);
  await expect(page.locator('#r-controls')).toContainText('zoom 12：规划范围显示且已锁定');
  await expectNoRuntimeErrors(page, 'leaflet-layer-legend-control');
});

test('Leaflet 点图层卷帘：circleMarker 归入独立 pane 且拖动分隔线同步裁剪', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-compare-swipe');
  const paneA = page.locator('.leaflet-wgs-pane-lf-swipe-a-2-pane');
  const paneB = page.locator('.leaflet-wgs-pane-lf-swipe-b-3-pane');
  await expect(paneA.locator('path')).toHaveCount(18);
  await expect(paneB.locator('path')).toHaveCount(12);
  await expect(paneA).toHaveCSS('clip-path', 'inset(0px 50% 0px 0px)');
  await expect(paneB).toHaveCSS('clip-path', 'inset(0px 0px 0px 50%)');

  await page.evaluate(() => {
    const d = document.querySelector('.wgs-swipe-divider')!;
    d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 640, clientY: 400 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 320, clientY: 400 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  await expect(paneA).toHaveCSS('clip-path', 'inset(0px 75% 0px 0px)');
  await expect(paneB).toHaveCSS('clip-path', 'inset(0px 0px 0px 25%)');
  await expectNoRuntimeErrors(page, 'leaflet-compare-swipe');
});

test('Leaflet 弹窗与测角：地标弹窗、实时角度草图与最终夹角', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-popup-measure');
  await page.locator('.leaflet-interactive').first().click();
  await expect(page.locator('.leaflet-popup-content').last()).toContainText('天安门');
  await expect(page.locator('.leaflet-popup').last()).toHaveCSS('opacity', '1');
  await expect(page.locator('.leaflet-popup').last()).toHaveCSS('visibility', 'visible');

  await page.getByRole('button', { name: '量测方位角' }).click();
  const box = (await page.locator('.leaflet-container').boundingBox())!;
  await page.mouse.click(box.x + 500, box.y + 400);
  await page.mouse.move(box.x + 620, box.y + 460);
  await expect(page.locator('.leaflet-tooltip')).toHaveCount(1);
  await page.mouse.click(box.x + 620, box.y + 460);
  await page.mouse.move(box.x + 700, box.y + 340);
  await expect(page.locator('.leaflet-tooltip')).toContainText('°');
  await page.mouse.click(box.x + 700, box.y + 340);
  await page.mouse.dblclick(box.x + 700, box.y + 340);
  await expect(page.locator('#r-controls')).toContainText(/方位角：[\d.]+°/);
  await expect(page.locator('.leaflet-tooltip')).toHaveCount(1);
  await expectNoRuntimeErrors(page, 'leaflet-popup-measure');
});

test('Leaflet 图标精灵与渐变标注：注册 SVG 精灵渲染为真实图标', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-effects-sprite');
  const icons = page.locator('img.leaflet-marker-icon');
  await expect(icons).toHaveCount(3);
  expect(await icons.first().evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await icons.first().getAttribute('src')).toContain('data:image/svg+xml');
  await expect(page.locator('.wgs-sprite-pin')).toHaveCount(0);
  await expectNoRuntimeErrors(page, 'leaflet-effects-sprite');
});

test('Leaflet 上海书签、逐帧导出与轨迹平滑移动', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-view-locate');
  await page.getByRole('button', { name: '回到上海书签' }).click();
  await expect(page.locator('#r-controls')).toContainText('当前视图：上海 · zoom 10');
  await page.mouse.move(600, 400);
  await expect(page.locator('.wgs-statusbar')).toContainText('经度 121.');
  await expectNoRuntimeErrors(page, 'leaflet-view-locate');

  await page.goto('/example.html?demo=leaflet-frames-export');
  await page.getByRole('button', { name: '导出当前帧' }).click();
  await expect(page.locator('#r-controls img')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('#r-controls')).toContainText('当前帧 PNG');
  await expectNoRuntimeErrors(page, 'leaflet-frames-export');

  await page.goto('/example.html?demo=leaflet-trajectory');
  const marker = page.locator('.leaflet-marker-icon').first();
  const p0 = await marker.evaluate((el) => (el as HTMLElement).style.transform);
  await page.getByRole('button', { name: '播放 / 暂停' }).click();
  await page.waitForTimeout(400);
  const p1 = await marker.evaluate((el) => (el as HTMLElement).style.transform);
  expect(p1).not.toBe(p0);
  await expect(page.locator('#r-controls')).toContainText(/轨迹进度 [1-9]%/);
  await expectNoRuntimeErrors(page, 'leaflet-trajectory');
});

test('Leaflet WMS / XYZ / TMS：WMS 与 TMS 瓦片真实上图', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-services');
  await expect(page.locator('#r-controls')).toContainText('XYZ 公开底图 + WMS + TMS 已加载');
  await expect.poll(() => page.locator('img.leaflet-tile').count()).toBeGreaterThan(0);
  await page.getByRole('button', { name: '仅显示 TMS' }).click();
  await expect(page.locator('.leaflet-pane[class*="tms-tiles"] img.leaflet-tile').first()).toBeVisible();
  await expect(page.locator('.leaflet-pane[class*="wms-topo"] img.leaflet-tile')).toHaveCount(0);
  await page.getByRole('button', { name: '仅显示 WMS' }).click();
  await expect(page.locator('.leaflet-pane[class*="wms-topo"] img.leaflet-tile').first()).toBeVisible({ timeout: 20_000 });
  await expectNoRuntimeErrors(page, 'leaflet-services');
});

test('Leaflet 扩展联动：Three.js / deck.gl 与 ECharts 覆盖底图且随平移同步', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-overlay-three-deck');
  await expect(page.locator('.wgs-three-overlay canvas').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.wgs-deck-overlay canvas').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#r-controls')).toContainText('Three.js 立体地标与管道流 + deck.gl 光环、弧线已透明叠加');

  // 叠加宿主须位于 leaflet-map-pane(400) 之上，避免被底图与矢量层遮盖
  const zIndexes = await page.evaluate(() => ({
    mapPane: Number(getComputedStyle(document.querySelector('.leaflet-map-pane')!).zIndex),
    overlayHost: Number(getComputedStyle(document.querySelector('.wgs-overlay-host')!).zIndex),
  }));
  expect(zIndexes.overlayHost).toBeGreaterThan(zIndexes.mapPane);

  const deckData = () => page.evaluate(() =>
    (document.querySelector('.wgs-deck-overlay canvas') as HTMLCanvasElement | null)?.toDataURL() ?? '');
  const deckBefore = await deckData();
  const box = (await page.locator('.leaflet-container').boundingBox())!;
  await page.mouse.move(box.x + 600, box.y + 450);
  await page.mouse.down();
  await page.mouse.move(box.x + 760, box.y + 530, { steps: 10 });
  const followTransform = await page.evaluate(() =>
    (document.querySelector('.wgs-overlay-host') as HTMLElement | null)?.style.transform ?? '');
  expect(followTransform).toMatch(/^translate3d\(/);
  await page.mouse.up();
  await page.waitForTimeout(700);
  expect(await deckData()).not.toBe(deckBefore);
  await expectNoRuntimeErrors(page, 'leaflet-overlay-three-deck');

  await page.goto('/example.html?demo=leaflet-echarts-scatter');
  await expect(page.locator('.wgs-echarts-overlay canvas').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#r-controls')).toContainText('拖动地图观察 ECharts 散点随视图同步');
  await expect(page.locator('.wgs-echarts-overlay')).toHaveCSS('pointer-events', 'none');
  const echartsZ = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.wgs-echarts-overlay')!).zIndex));
  expect(echartsZ).toBeGreaterThan(400);

  // 统计非透明像素质心，验证图表随地图平移重新投影
  const centroid = () => page.evaluate(() => {
    const c = document.querySelector('.wgs-echarts-overlay canvas') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0, sx = 0, sy = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 40) { n++; sx += x; sy += y; }
      }
    }
    return [sx / Math.max(1, n), sy / Math.max(1, n)];
  });
  const before = await centroid();
  await page.mouse.move(box.x + 600, box.y + 450);
  await page.mouse.down();
  await page.mouse.move(box.x + 760, box.y + 530, { steps: 10 });
  const echartsFollowTransform = await page.evaluate(() =>
    ((document.querySelector('.wgs-echarts-overlay') as HTMLElement | null)?.style.transform ?? ''));
  expect(echartsFollowTransform).toMatch(/^translate3d\(/);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const after = await centroid();
  expect(after[0] - before[0]).toBeGreaterThan(30);
  await expectNoRuntimeErrors(page, 'leaflet-echarts-scatter');
});

test('Leaflet 新增服务：PMTiles Canvas 栅格瓦片、WCS/Coverages 覆盖层与 WFS-T 事务', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/example.html?demo=leaflet-service-mvt-pmtiles');
  await expect.poll(() => page.locator('canvas.wgs-mvt-tile').count()).toBeGreaterThan(0);
  await page.getByRole('button', { name: '加载 PMTiles 归档' }).click();
  await expect(page.locator('#r-controls')).toContainText('PMTiles 句柄：lf-pmtiles');
  await expectNoRuntimeErrors(page, 'leaflet-service-mvt-pmtiles');

  await page.goto('/example.html?demo=leaflet-service-wcs-coverages');
  await expect(page.locator('img.leaflet-image-layer').first()).toBeVisible();
  await page.getByRole('button', { name: 'WFS-T 事务' }).click();
  await expect(page.locator('#r-controls')).toContainText('WFS-T 成功：新增 1 个要素');
  await expectNoRuntimeErrors(page, 'leaflet-service-wcs-coverages');
});

test('Leaflet 新增交互：专题图六类切换、顶点编辑与吸附', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-thematic-suite');
  await expect(page.locator('.leaflet-container svg path').first()).toBeVisible();
  await page.getByRole('button', { name: '聚合' }).click();
  await expect(page.locator('.wgs-cluster-label').first()).toBeVisible();
  await page.getByRole('button', { name: '等值线' }).click();
  await expect(page.locator('#r-controls')).toContainText('等值线');
  await expectNoRuntimeErrors(page, 'leaflet-thematic-suite');

  await page.goto('/example.html?demo=leaflet-edit-snap');
  await expect.poll(() => page.locator('.leaflet-wgs-edit-pane-pane path').count()).toBeGreaterThanOrEqual(6);
  await page.getByRole('button', { name: '提交' }).click();
  await expect(page.locator('#r-controls')).toContainText('已提交写回源图层');
  await expectNoRuntimeErrors(page, 'leaflet-edit-snap');
});

test('Leaflet 新增编排与时空：鹰眼/差异高亮、时间轴播放与定位地理编码', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-composition-suite');
  await expect(page.locator('.wgs-overview')).toBeVisible();
  await page.getByRole('button', { name: '差异高亮' }).click();
  await expect(page.locator('#r-controls')).toContainText('A − B 差集：1 个要素');
  await page.getByRole('button', { name: '放大镜' }).click();
  await expect(page.locator('#r-controls')).toContainText('放大镜跟随光标');
  await expectNoRuntimeErrors(page, 'leaflet-composition-suite');

  await page.goto('/example.html?demo=leaflet-timeline-suite');
  await expect(page.locator('.wgs-leaflet-timeline')).toBeVisible();
  await page.getByRole('button', { name: '播放 / 暂停' }).click();
  await expect(page.locator('#r-controls')).toContainText('播放中');
  await expectNoRuntimeErrors(page, 'leaflet-timeline-suite');

  await page.goto('/example.html?demo=leaflet-view-location');
  await page.getByRole('button', { name: '显示定位点' }).click();
  await expect(page.locator('.leaflet-wgs-locate-pane-pane path').first()).toBeVisible();
  await page.getByRole('button', { name: '离线地理编码' }).click();
  await expect(page.locator('#r-controls')).toContainText('编码结果：121.505, 31.233');
  await expectNoRuntimeErrors(page, 'leaflet-view-location');
});

test('Leaflet 新增动效：雷达扫描与暂停 / 恢复 / 清除', async ({ page }) => {
  await page.goto('/example.html?demo=leaflet-effects-suite');
  await page.getByRole('button', { name: '雷达扫描' }).click();
  await expect(page.locator('.wgs-radar-icon')).toBeVisible();
  await page.getByRole('button', { name: '暂停 / 恢复' }).click();
  await expect(page.locator('#r-controls')).toContainText('已暂停');
  await page.getByRole('button', { name: '清除动效' }).click();
  await expect(page.locator('.wgs-radar-icon')).toHaveCount(0);
  await expect(page.locator('#r-controls')).toContainText('已清除');
  await expectNoRuntimeErrors(page, 'leaflet-effects-suite');
});
