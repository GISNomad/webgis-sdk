import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, openExample } from './helpers';

const DEMO = 'viewport-timeline';

test('视口时间轴：默认加载、节点渲染与属性透传', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openExample(page, DEMO);
  await expect(page.locator('.wgs-vtl')).toBeVisible();
  await expect(page.locator('.wgs-vtl-node').first()).toBeVisible();
  await expect(page.locator('.wgs-vtl-stat')).toContainText('时间节点');
  await expect(page.locator('.g-controls')).toContainText('选中节点');
  await expect(page.locator('.g-controls')).toContainText('REC-');
  await expect(page.locator('.wgs-vtl-toggle')).toBeVisible();
  await expect(page.locator('.wgs-vtl-fields')).toBeHidden();
  await expect(page.locator('.wgs-vtl-spin')).toBeHidden();
  await expect(page.locator('.wgs-vtl-btn[title="追加下一页数据"]')).toBeHidden();
  await page.locator('.wgs-vtl-toggle').click();
  await expect(page.locator('.wgs-vtl-filters select').first()).toBeVisible();
  await expectNoRuntimeErrors(page, DEMO);
  expect(errors).toEqual([]);
});

test('视口时间轴：地图窗口变化只检索可视范围数据', async ({ page }) => {
  await openExample(page, DEMO);
  await expect(page.locator('.wgs-vtl-node').first()).toBeVisible();
  const before = await page.evaluate(() => ({
    count: (window as unknown as { __viewportTimeline: { getBuckets(): unknown[] } }).__viewportTimeline.getBuckets().length,
    extent: (window as unknown as { __viewportTimeline: { getCurrent(): { extent: number[] } | null } }).__viewportTimeline.getCurrent()?.extent,
  }));

  // 缩放到另一个小区域，等待 fitBounds 动画 + 防抖 + 检索完成
  await page.evaluate(() => {
    (window as unknown as { __page: { map: { fitBounds(b: number[]): void } } }).__page.map.fitBounds([116.2, 39.7, 116.3, 39.78]);
  });
  await expect.poll(async () => page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getCurrent(): { extent: number[] } | null } }).__viewportTimeline.getCurrent()?.extent?.[0] ?? -1,
  ), { timeout: 10_000 }).toBeGreaterThan(before.extent![0]);

  const after = await page.evaluate(() => ({
    count: (window as unknown as { __viewportTimeline: { getBuckets(): unknown[] } }).__viewportTimeline.getBuckets().length,
    extent: (window as unknown as { __viewportTimeline: { getCurrent(): { extent: number[] } | null } }).__viewportTimeline.getCurrent()?.extent,
  }));
  expect(after.extent).toBeTruthy();
  expect(after.count).toBeLessThanOrEqual(before.count);
  await expectNoRuntimeErrors(page, `${DEMO} 视口变化`);
});

test('视口时间轴：注册式下拉过滤与播放', async ({ page }) => {
  await openExample(page, DEMO);
  await expect(page.locator('.wgs-vtl-node').first()).toBeVisible();
  const before = await page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getBuckets(): unknown[] } }).__viewportTimeline.getBuckets().length);

  await page.locator('.wgs-vtl-toggle').click();
  await page.locator('.wgs-vtl-filters select').first().selectOption('A');
  await page.waitForTimeout(500);
  const filter = await page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getFilters(): Record<string, unknown> } }).__viewportTimeline.getFilters());
  expect(filter.category).toBe('A');
  const after = await page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getBuckets(): unknown[] } }).__viewportTimeline.getBuckets().length);
  expect(after).toBeLessThanOrEqual(before);

  const timeBefore = await page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getCurrent(): { time: number } | null } }).__viewportTimeline.getCurrent()?.time);
  await page.locator('.wgs-vtl-btn[title="播放 / 暂停"]').click();
  await page.waitForTimeout(700);
  await page.locator('.wgs-vtl-btn[title="播放 / 暂停"]').click();
  const timeAfter = await page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getCurrent(): { time: number } | null } }).__viewportTimeline.getCurrent()?.time);
  expect(timeAfter).not.toBe(timeBefore);
  await expectNoRuntimeErrors(page, `${DEMO} 过滤与播放`);
});

test('视口时间轴：2000 节点高密度下概览条、密度柱、缩放聚焦与筛选折叠', async ({ page }) => {
  await openExample(page, DEMO);
  await expect(page.locator('.wgs-vtl-node').first()).toBeVisible();
  await page.getByRole('button', { name: '高密度压力（2000 节点）' }).click();
  await expect(page.locator('.wgs-vtl-stat')).toContainText('2000 个时间节点');

  const metrics = await page.evaluate(() => ({
    nodes: document.querySelectorAll('.wgs-vtl-node').length,
    overviewHeight: (document.querySelector('.wgs-vtl-overview') as HTMLElement | null)?.offsetHeight ?? 0,
    densityDisplay: (document.querySelector('.wgs-vtl-density') as HTMLElement | null)?.style.display,
    trackWidth: (document.querySelector('.wgs-vtl-track') as HTMLElement | null)?.offsetWidth ?? 0,
    viewportWidth: (document.querySelector('.wgs-vtl-viewport') as HTMLElement | null)?.clientWidth ?? 0,
    collapsed: (document.querySelector('.wgs-vtl-fields') as HTMLElement | null)?.hidden,
    filterCount: document.querySelectorAll('.wgs-vtl-fields .wgs-vtl-field').length,
  }));
  expect(metrics.nodes).toBeLessThanOrEqual(170);
  expect(metrics.overviewHeight).toBeGreaterThan(0);
  expect(metrics.densityDisplay).toBe('block');
  expect(metrics.trackWidth).toBeLessThanOrEqual(metrics.viewportWidth);
  expect(metrics.collapsed).toBe(true);
  expect(metrics.filterCount).toBe(10);

  await page.locator('.wgs-vtl-toggle').click();
  await expect(page.locator('.wgs-vtl-fields')).toBeVisible();
  await page.locator('.wgs-vtl-btn[title="放大时间轴"]').click();
  await expect(page.locator('.wgs-vtl-stat')).toContainText('2×');

  // 概览条框选一段时间，验证 timeRange 下推到数据源
  const box = await page.locator('.wgs-vtl-overview').boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + 120, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + 360, box!.y + box!.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getTimeRange(): unknown } }).__viewportTimeline.getTimeRange(),
  ), { timeout: 5000 }).not.toBeNull();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __lastQueryTimeRange: unknown }).__lastQueryTimeRange,
  ), { timeout: 5000 }).not.toBeNull();

  await page.locator('.wgs-vtl-btn[title="适配全量时间范围"]').click();
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __viewportTimeline: { getTimeRange(): unknown } }).__viewportTimeline.getTimeRange(),
  ), { timeout: 5000 }).toBeNull();
  await expectNoRuntimeErrors(page, `${DEMO} 高密度压力`);
});
