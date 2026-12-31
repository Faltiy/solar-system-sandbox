import { expect, test as base, type Page } from '@playwright/test';

/** Opens the page, and fails the test if anything is logged as an error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => {
      const counter = window as unknown as { draws: number };
      counter.draws = 0;
      for (const name of ['drawElements', 'drawArrays'] as const) {
        const real = WebGL2RenderingContext.prototype[name] as (...args: unknown[]) => void;
        (WebGL2RenderingContext.prototype as unknown as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
          counter.draws++;
          return real.apply(this, args);
        };
      }
    });
    await page.goto('./');
    await expect(page.locator('#time')).toContainText('years');
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export const pick = (page: Page, name: string) => page.locator('#body-list button', { hasText: name }).click();
export const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws);

export async function setSlider(page: Page, id: string, value: number): Promise<void> {
  await page.locator(id).evaluate((el, v) => {
    (el as HTMLInputElement).value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** Press one of the buttons in the Show menu, such as `lines` or `star-names`. */
export async function toggle(page: Page, what: string): Promise<void> {
  if (!(await page.locator('#show-list').isVisible())) await page.locator('#show').click();
  await page.locator(`#show-${what}`).click();
}
