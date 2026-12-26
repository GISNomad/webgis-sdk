import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, openExample } from './helpers';

test('E4/E5 网格统计与六边形聚合：图例、图层与伪拉伸生效', async ({ page }) => {
  await openExample(page, 'thematic-grid-hex');
  const info = await page.evaluate(() => {
    const t = (window as unknown as {
      __thematic: {
        grid: { legend: unknown[] };
        hex: { legend: unknown[] };
        page: { map: { getAllLayers(): unknown[] } };
      };
    }).__thematic;
    return {
      gridLegend: t.grid.legend.length,
      hexLegend: t.hex.legend.length,
      layers: t.page.map.getAllLayers().length,
    };
  });
  expect(info.gridLegend).toBeGreaterThan(1);
  expect(info.hexLegend).toBeGreaterThan(1);
  expect(info.layers).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#r-log-list')).toContainText('网格图例');
  await expectNoRuntimeErrors(page, 'thematic-grid-hex');
});

test('E6 等值线/等值面：色带图例与等值线图层可见', async ({ page }) => {
  await openExample(page, 'thematic-isoline');
  const info = await page.evaluate(() => {
    const t = (window as unknown as {
      __thematic: { iso: { legend: unknown[] } };
    }).__thematic;
    const map = (window as unknown as {
      __page?: { map: { getLayer(id: string): unknown } };
    }).__page;
    return { legend: t.iso.legend.length, hasLayer: Boolean(map?.map.getLayer('demo-iso')) };
  });
  expect(info.legend).toBeGreaterThan(1);
  expect(info.hasLayer).toBe(true);
  await expect(page.locator('#r-log-list')).toContainText('等值线图例');
  await expectNoRuntimeErrors(page, 'thematic-isoline');
});

test('图标精灵与渐变/图案填充：注册与图层渲染正常', async ({ page }) => {
  await openExample(page, 'style-sprite-gradient');
  const info = await page.evaluate(() => {
    const reg = (window as unknown as {
      __sprites: { has(name: string): boolean; resolve(name: string): string | undefined };
    }).__sprites;
    return {
      hasRed: reg.has('pin-red'),
      hasBlue: reg.has('pin-blue'),
      src: reg.resolve('pin-red'),
    };
  });
  expect(info.hasRed).toBe(true);
  expect(info.hasBlue).toBe(true);
  expect(info.src).toContain('data:image/svg+xml');
  await expect(page.locator('.wgs-map canvas').first()).toBeVisible();
  await expectNoRuntimeErrors(page, 'style-sprite-gradient');
});

test('页面壳自定义 CSS 插槽：挂载与主题变量生效', async ({ page }) => {
  await openExample(page, 'shell-slots');
  const badge = page.locator('.wgs-page .my-badge');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('业务插槽');
  await expect(page.locator('.wgs-toolbar .my-badge')).toBeVisible();
  const css = await page.locator('style[data-wgs-custom-css]').textContent();
  expect(css).toContain('.my-badge');
  const accent = await page.locator('.wgs-page').evaluate((el: HTMLElement) => el.style.getPropertyValue('--wgs-accent'));
  expect(accent).toBe('#7c3aed');
  await expectNoRuntimeErrors(page, 'shell-slots');
});
