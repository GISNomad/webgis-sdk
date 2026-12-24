import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, openExample } from './helpers';

test('页面壳：图层面板可折叠展开、工具条可切换方位', async ({ page }) => {
  await openExample(page, 'layer-group');
  const panelHead = page.locator('.wgs-panel-head').first();
  await expect(panelHead).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.wgs-layer-row.wgs-layer-group')).toContainText('演示分组');

  await panelHead.click();
  await expect(panelHead).toHaveAttribute('aria-expanded', 'false');
  await panelHead.click();
  await expect(panelHead).toHaveAttribute('aria-expanded', 'true');

  await openExample(page, 'page-toolbar');
  await page.getByRole('button', { name: '切换工具条方位' }).click();
  await expectNoRuntimeErrors(page, '工具条方位切换');
});

test('图层组：分组显隐与成员移出实时生效', async ({ page }) => {
  await openExample(page, 'layer-group');
  const groupRow = page.locator('.wgs-layer-row.wgs-layer-group');
  await expect(groupRow).toBeVisible();
  await page.getByRole('button', { name: '隐藏分组' }).click();
  await expect(page.getByRole('button', { name: '显示分组' })).toBeVisible();
  await page.getByRole('button', { name: '移出标注' }).click();
  await expect(page.getByRole('button', { name: '移入标注' })).toBeVisible();
  await expectNoRuntimeErrors(page, '图层组控制');
});

test('动效：5 个 canvas 叠加在视口内且连续帧变化，暂停后静止', async ({ page }) => {
  await openExample(page, 'effects-animation');
  const canvases = page.locator('#map-root canvas[data-effect-id]');
  await expect(canvases).toHaveCount(5);

  const stage = (await page.locator('#map-root').boundingBox())!;
  for (const canvas of await canvases.all()) {
    const box = (await canvas.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(stage.x - 2);
    expect(box.y).toBeGreaterThanOrEqual(stage.y - 2);
    expect(box.x).toBeLessThan(stage.x + stage.width);
    expect(box.y).toBeLessThan(stage.y + stage.height);
  }

  const snapshot = () => canvases.first().evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const frameA = await snapshot();
  await page.waitForTimeout(400);
  const frameB = await snapshot();
  expect(frameA).not.toBe(frameB);

  await page.getByRole('button', { name: '暂停全部' }).click();
  await expect(page.getByRole('button', { name: '恢复全部' })).toBeVisible();
  const paused = await snapshot();
  await page.waitForTimeout(400);
  expect(await snapshot()).toBe(paused);
});

test('WKT 快视图：切换裁切与图片后正常渲染', async ({ page }) => {
  await openExample(page, 'wkt-quickview');
  const controls = page.locator('#r-controls');
  await expect(controls).toContainText('WKT 外包框');
  await page.getByRole('button', { name: '裁切：开' }).click();
  await expect(page.getByRole('button', { name: '裁切：关' })).toBeVisible();
  await page.getByRole('button', { name: '换一张快视图' }).click();
  await expect(controls).toContainText('非等比拉伸自适应');
  await expectNoRuntimeErrors(page, 'WKT 快视图切换');
});

test('OGC 批量服务：图层面板展开且单选服务可切换', async ({ page }) => {
  await openExample(page, 'service-ogc-batch');
  await expect(page.locator('.wgs-panel-head').first()).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'TileJSON' }).click();
  await page.getByRole('button', { name: 'OGC API Features' }).click();
  await expect(page.locator('.wgs-layer-row').first()).toBeVisible();
  await expectNoRuntimeErrors(page, 'OGC 批量服务切换');
});

test('交互编辑：提交修改写回原图层', async ({ page }) => {
  await openExample(page, 'interaction');
  const controls = page.locator('#r-controls');
  await expect(controls).toContainText('编辑已开启');
  await page.getByRole('button', { name: '提交修改' }).click();
  await expect(controls).toContainText('已提交修改');
  await expectNoRuntimeErrors(page, '编辑提交');
});
