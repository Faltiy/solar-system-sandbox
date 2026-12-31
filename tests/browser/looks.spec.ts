import { test as plain, type Page } from '@playwright/test';
import { draws, expect, pick, test } from './helpers';

/** Follow a body and zoom all the way in. */
async function visit(page: Page, name: string): Promise<void> {
  await pick(page, name);
  await page.locator('#follow').check();
  await page.locator('#view').focus();
  for (let i = 0; i < 80; i++) await page.keyboard.press('+');
  await page.waitForTimeout(1200);
}

test('surfaces load only when a planet is seen up close', async ({ page }) => {
  const images: string[] = [];
  page.on('response', (r) => { if (/\.(webp|png)$/.test(r.url())) images.push(`${r.status()} ${r.url()}`); });
  await page.locator('#pause').click();
  await page.waitForTimeout(500);
  expect(images.filter((i) => !i.includes('sun'))).toEqual([]);
  await visit(page, 'Earth');
  expect(images.filter((i) => /^200 .*\/solar-system-sandbox\/assets\/earth-/.test(i))).toHaveLength(1);
});

for (const name of ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) {
  test(`${name} looks right up close`, async ({ page }) => {
    await page.locator('#pause').click();
    await visit(page, name);
    // For a person to look at.
    await page.screenshot({ path: `test-results/look-${name}.png` });
  });
}

test('nothing more is drawn once a surface has loaded and time is paused', async ({ page }) => {
  await page.locator('#pause').click();
  await visit(page, 'Saturn');
  // The path ahead may still be filling in, but that has to come to an end.
  await expect.poll(async () => {
    const count = await draws(page);
    await page.waitForTimeout(600);
    return (await draws(page)) - count;
  }, { timeout: 30_000 }).toBe(0);
});

test('the page says how long a day is and when spin is slowed', async ({ page }) => {
  await expect(page.locator('#spin-note')).toContainText('shown turning slower');
  await pick(page, 'Venus');
  await expect(page.locator('#day-length')).toHaveText('243.0 days, backward');
  await pick(page, 'Earth');
  await expect(page.locator('#day-length')).toHaveText('23.93 hours');
});

plain('a planet keeps its plain color when its surface fails to load', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let blocked = 0;
  await page.route('**/*.webp', (route) => { blocked++; return route.abort(); });
  await page.goto('./');
  await page.locator('#pause').click();
  await visit(page, 'Earth');
  await page.screenshot({ path: 'test-results/look-plain.png' });
  expect(blocked).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await expect(page.locator('#marker')).toBeVisible();
});
