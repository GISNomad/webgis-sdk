import { expect, type Page } from '@playwright/test';

/** 从示例中心首页读取全部示例 ID，随示例增减自动适配 */
export async function getExampleIds(page: Page): Promise<string[]> {
  await page.goto('/');
  await expect(page.locator('.g-card').first()).toBeVisible();
  return page.locator('.g-card').evaluateAll((els) =>
    els
      .map((el) => el.getAttribute('data-id'))
      .filter((id): id is string => Boolean(id)),
  );
}

export async function openExample(page: Page, id: string): Promise<void> {
  await page.goto(`/example.html?demo=${id}`);
  await expect(page.locator('#r-code')).toHaveText(/^\d{2,3}$/);
  await expect(page.locator('#r-title')).not.toBeEmpty();
  await expect(page.locator('#map-root canvas').first()).toBeVisible();
}

/** 运行器捕获的脚本异常统一写入日志中的 [运行异常] 标记 */
export async function expectNoRuntimeErrors(page: Page, label: string): Promise<void> {
  await expect(page.locator('#r-log-list'), `${label} 出现运行异常`).not.toContainText('[运行异常]');
}
