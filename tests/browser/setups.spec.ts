import type { Page } from '@playwright/test';
import { expect, pick, setSlider, test } from './helpers';

const DAMAGED = 'This link is damaged, so this is the real solar system.';

/** Open a link in the same tab as a fresh page. */
async function visit(page: Page, hash: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`./${hash}`);
  await expect(page.locator('#time')).toContainText('years');
}

test('an experiment starts, says what to watch for, and is undone by a reset', async ({ page }) => {
  const speed = await page.locator('#speed-slider').inputValue();
  await page.locator('#pause').click();
  await pick(page, 'Jupiter');
  await page.locator('#experiments').click();
  await page.locator('#experiment-list button', { hasText: 'Jupiter becomes a star' }).click();
  await expect(page.locator('#experiment-list')).toBeHidden();
  await expect(page.locator('#watch')).toContainText('Earth falls into the Sun');
  await expect(page.locator('#mass-multiple')).toHaveText('1,000× real');
  await expect(page.locator('#mass')).toHaveValue('3');
  await expect(page.locator('#pause')).toHaveText('Pause');
  expect(await page.locator('#speed-slider').inputValue()).not.toBe(speed);
  await expect(page.locator('#messages')).toContainText('Earth hit the Sun', { timeout: 40_000 });
  await page.locator('#reset').click();
  await expect(page.locator('#watch')).toBeHidden();
  await expect(page.locator('#mass-multiple')).toHaveText('1× real');
  await expect(page.locator('#speed-slider')).toHaveValue(speed);
});

test('the experiments menu works by keyboard', async ({ page }) => {
  await page.locator('#experiments').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#experiments')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#experiment-list')).toBeHidden();
  await page.keyboard.press('Enter');
  await page.locator('#experiment-list button', { hasText: 'No gravity' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#gravity-value')).toHaveText('0.00×');
  await expect(page.locator('#gravity')).toHaveValue('0');
  await expect(page.locator('#experiments')).toBeFocused();
});

for (const [width, height] of [[375, 667], [375, 812], [812, 375]]) {
  test(`the experiments menu and its sentence fit at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.locator('#experiments').click();
    expect((await page.locator('#experiment-list').boundingBox())!.y).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/menu-${width}x${height}.png` });
    for (const button of await page.locator('#experiment-list button').all()) {
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 0.9 });
    }
    await page.locator('#experiment-list button', { hasText: 'The Sun orbits Jupiter' }).click();
    await expect(page.locator('#watch')).toBeInViewport({ ratio: 1 });
    await page.locator('#reset').scrollIntoViewIfNeeded();
    await expect(page.locator('#reset')).toBeInViewport({ ratio: 0.99 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `test-results/experiment-${width}x${height}.png` });
  });
}

test('a copied link opens the same setup in another browser', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await pick(page, 'Jupiter');
  await setSlider(page, '#mass', 2.37);
  await setSlider(page, '#gravity', 0.65);
  await page.locator('#copy-link').click();
  await expect(page.locator('#messages')).toContainText('It starts again from 1 January 2000');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/solar-system-sandbox\/#v=1&g=0\.65&jupiter=234\.42\d*$/);

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.locator('#gravity-value')).toHaveText('0.65×');
  await expect(other.locator('#gravity')).toHaveValue('0.65');
  await pick(other, 'Jupiter');
  await expect(other.locator('#mass-multiple')).toHaveText('234× real');
  await expect(other.locator('#mass')).toHaveValue('2.37');
  await other.context().close();
});

test('the link can be copied by hand when the browser refuses', async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await setSlider(page, '#gravity', 2);
  for (const [width, height] of [[1280, 800], [375, 667], [812, 375]]) {
    await page.setViewportSize({ width, height });
    await page.locator('#copy-link').click();
    await expect(page.locator('#link')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#link')).toHaveValue(/#v=1&g=2$/);
    await expect(page.locator('#link')).toBeFocused();
    await expect(page.locator('#copy-by-hand')).toContainText('1 January 2000');
    await page.screenshot({ path: `test-results/copy-${width}x${height}.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('#copy-by-hand')).toBeHidden();
  }
});

test('damaged links load the real solar system and say so', async ({ page }) => {
  for (const hash of ['#g=99', '#jupiter=<img src=x onerror=alert(1)>', '#%E0%A4%A', '#pluto=3&g=2']) {
    await visit(page, hash);
    await expect(page.locator('#messages')).toHaveText(DAMAGED);
    await expect(page.locator('#gravity-value')).toHaveText('1.00×');
    await expect(page.locator('#ui img')).toHaveCount(0);
  }
  await visit(page, '#v=3&removed=earth');
  await expect(page.locator('#messages')).toContainText('newer version');
});

test('links also open in a page that is already open, and a reset leaves them behind', async ({ page }) => {
  await visit(page, '#g=2');
  await expect(page.locator('#gravity-value')).toHaveText('2.00×');
  await page.evaluate(() => { location.hash = '#g=3'; });
  await expect(page.locator('#gravity-value')).toHaveText('3.00×');
  await page.locator('#reset').click();
  await expect(page.locator('#gravity-value')).toHaveText('1.00×');
  expect(new URL(page.url()).hash).toBe('');
});

test('an experiment started in a moon close-up leaves it, and undo takes the whole experiment back', async ({ page }) => {
  const speed = await page.locator('#speed-slider').inputValue();
  await page.locator('#body-list button', { hasText: 'Jupiter' }).click();
  await page.locator('#explore').click();
  await expect(page.locator('#back')).toBeVisible();
  await page.locator('#experiments').click();
  await page.locator('#experiment-list button', { hasText: 'Jupiter becomes a star' }).click();
  await expect(page.locator('#back')).toBeHidden();
  await expect(page.locator('#watch')).toBeVisible();
  await page.locator('#undo').click();
  await expect(page.locator('#watch')).toBeHidden();
  await expect(page.locator('#speed-slider')).toHaveValue(speed);
});
