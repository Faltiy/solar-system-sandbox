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

/**
 * Wait until the page shows everything done so far. Frames can take longer than any fixed wait when drawing in
 * software, and the text that changes with time is up to 0.1 seconds behind.
 */
export const caughtUp = (page: Page) => page.evaluate(async () => {
  const frame = () => new Promise(requestAnimationFrame);
  const begin = performance.now();
  while (performance.now() - begin < 120) await frame();
  await frame();
  await frame();
});

/** Press a key on the picture many times at once, which is far quicker than one by one. */
export const press = (page: Page, key: string, times: number) => page.locator('#view').evaluate((canvas, [k, n]) => {
  for (let i = 0; i < n; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}, [key, times] as const);

/** Wait for the camera to glide to a stop: no name moves for three frames. */
export const settle = (page: Page) => page.locator('#labels').evaluate(async (labels) => {
  const places = () => [...labels.children].map((c) => (c as HTMLElement).style.transform).join();
  let last = '';
  for (let same = 0; same < 3; same++) {
    await new Promise(requestAnimationFrame);
    const now = places();
    if (now !== last) same = 0;
    last = now;
  }
});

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
