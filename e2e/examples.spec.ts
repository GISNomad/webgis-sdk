import { test, expect } from '@playwright/test';
import { expectNoRuntimeErrors, getExampleIds, openExample } from './helpers';

test('示例中心：卡片完整、ID 唯一、分类导航不重复追加', async ({ page }) => {
  const ids = await getExampleIds(page);
  expect(ids.length).toBeGreaterThanOrEqual(49);
  expect(new Set(ids).size).toBe(ids.length);

  const navCount = await page.locator('.g-cat-btn').count();
  expect(navCount).toBeGreaterThan(1);
  for (let i = 0; i < 4; i += 1) {
    await page.locator('.g-cat-btn').nth(i).click();
    await expect(page.locator('.g-cat-btn')).toHaveCount(navCount);
  }
});

test('全量示例默认运行：画布可见且无运行异常', async ({ page }) => {
  test.setTimeout(300_000);
  const ids = await getExampleIds(page);
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  for (const id of ids) {
    pageErrors.length = 0;
    await openExample(page, id);
    await expectNoRuntimeErrors(page, `示例 ${id}`);
    expect(pageErrors, `示例 ${id} 出现未捕获异常`).toEqual([]);
  }
});

for (const id of ['page-standard', 'wkt-quickview', 'effects-animation']) {
  test(`示例 ${id}：源码可编辑并重新运行`, async ({ page }) => {
    await openExample(page, id);
    await page.locator('#r-source').click();
    const editor = page.locator('#r-source-code');
    const original = await editor.inputValue();
    expect(original).toContain("createMapPage('#map-root'");

    await editor.fill(`${original}\nconsole.log('E2E_EDIT_MARKER');`);
    await page.locator('#r-source-run').click();
    await expect(page.locator('#r-log-list')).toContainText('E2E_EDIT_MARKER');
    await expectNoRuntimeErrors(page, `示例 ${id} 编辑运行`);

    // 「运行代码」完成后会自动打开日志抽屉，需关闭才能点击源码抽屉内的「恢复默认」
    await page.locator('#r-log-drawer [data-close]').click();
    await page.locator('#r-source-reset').click();
    await expectNoRuntimeErrors(page, `示例 ${id} 恢复默认`);
    await expect(editor).toHaveValue(original);
  });
}
