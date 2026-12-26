import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, openExample } from './helpers';

test('D14–D18 地形高程分析：五项分析切换、统计图表与上图', async ({ page }) => {
  await openExample(page, 'terrain-analysis');
  const card = page.locator('.g-terrain-card');

  // 默认淹没模拟
  await expect(card.locator('.g-terrain-title')).toHaveText('淹没模拟 D16');
  await expect(card.locator('.g-terrain-stat')).toContainText('水位 520 m');
  await expect(card.locator('.g-terrain-legend span').first()).toBeVisible();
  expect(await page.evaluate(() => Boolean(
    (window as unknown as { __page?: { map: { getLayer(id: string): unknown } } }).__page?.map.getLayer('demo-terrain-flood'),
  ))).toBe(true);

  // 剖面：SVG 高程曲线
  await page.locator('.g-terrain-bar button[data-terrain="profile"]').click();
  await expect(card.locator('.g-terrain-title')).toHaveText('地形剖面 D15');
  await expect(card.locator('.g-terrain-stat')).toContainText('全长');
  await expect(card.locator('svg.g-terrain-svg path')).toHaveCount(2);
  expect(await page.evaluate(() => Boolean(
    (window as unknown as { __page?: { map: { getLayer(id: string): unknown } } }).__page?.map.getLayer('demo-terrain-profile'),
  ))).toBe(true);

  // 通视：视线剖面与遮挡结论
  await page.locator('.g-terrain-bar button[data-terrain="lineOfSight"]').click();
  await expect(card.locator('.g-terrain-title')).toHaveText('通视分析 D14');
  await expect(card.locator('.g-terrain-stat')).toContainText('距离');

  // 坡度坡向
  await page.locator('.g-terrain-bar button[data-terrain="slope"]').click();
  await expect(card.locator('.g-terrain-title')).toHaveText('坡度坡向 D17');
  await expect(card.locator('.g-terrain-stat')).toContainText('主导坡向');

  // 天际线：方位射线图
  await page.locator('.g-terrain-bar button[data-terrain="skyline"]').click();
  await expect(card.locator('.g-terrain-title')).toHaveText('天际线分析 D18');
  await expect(card.locator('.g-terrain-stat')).toContainText('72 方位');
  const rayCount = await card.locator('svg.g-terrain-svg line').count();
  expect(rayCount).toBe(72);

  await expect(page.locator('#r-log-list')).toContainText('地形分析结果');
  await expectNoRuntimeErrors(page, 'terrain-analysis');
});
