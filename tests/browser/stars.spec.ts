import type { Page } from '@playwright/test';
import { STAR_NAMES } from '../../src/data/star-names';
import { starDirection } from '../../src/view/sky';
import { expect, test } from './helpers';

const names = (page: Page) => page.locator('.star-label:visible');
const figures = (page: Page) => page.locator('.constellation-label:visible');

/** Press a key on the picture many times at once, which is far quicker than one by one. */
const press = (page: Page, key: string, times: number) => page.locator('#view').evaluate((canvas, [k, n]) => {
  for (let i = 0; i < n; i++) canvas.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}, [key, times] as const);

/** Wait for the camera to glide to a stop. */
async function settle(page: Page): Promise<void> {
  const places = () => page.locator('#labels').evaluate((e) => [...e.children].map((c) => (c as HTMLElement).style.transform).join());
  let last = '', now = await places();
  while (now !== last) {
    await page.waitForTimeout(250);
    last = now;
    now = await places();
  }
}

/** The page opens looking down at the planets. Level out to face the sky. */
async function lookUp(page: Page): Promise<void> {
  await press(page, 'ArrowDown', 14);
  await settle(page);
}

/** Turn to put a star beside the Sun, and return where it is. */
async function face(page: Page, name: string): Promise<{ x: number; y: number }> {
  const d = starDirection(STAR_NAMES.find((s) => s.name === name)!.hip);
  // The camera starts at 0.8 up and 0.6 back, looking at the center. Each key press turns it 0.08 radians.
  const right = Math.round(-Math.atan2(-d.x, -d.z) / 0.08) + 3, down = Math.round((Math.acos(-d.y) - Math.acos(0.8)) / 0.08);
  await press(page, right > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(right));
  await press(page, down > 0 ? 'ArrowDown' : 'ArrowUp', Math.abs(down));
  await settle(page);
  const label = page.locator('.star-label', { hasText: name });
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  return { x: box.x, y: box.y + box.height / 2 };
}

test.beforeEach(({ page }) => page.locator('#pause').click());

test('no names overlap, all the way around', async ({ page }) => {
  await page.locator('#show-constellations').click();
  await lookUp(page);
  let most = 0;
  for (let turn = 0; turn < 8; turn++) {
    const overlaps = await page.evaluate(() => {
      const shown = [...document.querySelectorAll<HTMLElement>('#labels span')].filter((e) => getComputedStyle(e).visibility === 'visible');
      const boxes = shown.map((e) => ({ text: e.textContent, r: e.getBoundingClientRect() }));
      return { count: shown.length, bad: boxes.flatMap((a, i) => boxes.slice(i + 1)
        .filter((b) => a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1)
        .map((b) => `${a.text}/${b.text}`)) };
    });
    expect(overlaps.bad).toEqual([]);
    most = Math.max(most, overlaps.count);
    await press(page, 'ArrowRight', 10);
    await page.waitForTimeout(400); // the rule holds while the camera glides too
  }
  expect(most).toBeGreaterThan(12);
});

test('star names have their own button, which rests while the stars are hidden', async ({ page }) => {
  await lookUp(page);
  await expect(names(page)).not.toHaveCount(0);
  const planets = await page.locator('.label:visible').count();
  await page.locator('#show-star-names').click();
  await expect(names(page)).toHaveCount(0);
  await expect(page.locator('.label:visible')).toHaveCount(planets);
  await page.keyboard.press('t');
  await expect(names(page)).not.toHaveCount(0);
  await page.keyboard.press('n');
  await expect(page.locator('.label:visible')).toHaveCount(0);
  await expect(names(page)).not.toHaveCount(0);
  await page.locator('#show-stars').click();
  await expect(names(page)).toHaveCount(0);
  await expect(page.locator('#show-star-names')).toBeDisabled();
  await page.keyboard.press('t');
  await expect(page.locator('#show-star-names')).toHaveText('Hide star names');
  await page.locator('#show-stars').click();
  await expect(names(page)).not.toHaveCount(0);
  await expect(page.locator('#show-star-names')).toBeEnabled();
});

test('constellations start hidden, stay when the orbit lines go, and go with the stars', async ({ page }) => {
  await lookUp(page);
  await expect(figures(page)).toHaveCount(0);
  await page.locator('#show-constellations').click();
  await expect(figures(page)).not.toHaveCount(0);
  await page.locator('#show-lines').click();
  await expect(figures(page)).not.toHaveCount(0);
  await page.locator('#show-stars').click();
  await expect(figures(page)).toHaveCount(0);
  await expect(page.locator('#show-constellations')).toBeDisabled();
});

test('clicking a named star opens its card, which Close, Escape and picking a planet replace', async ({ page }) => {
  const { x, y } = await face(page, 'Betelgeuse');
  const card = page.locator('#star-card');
  const open = async () => {
    await page.mouse.click(x - 5, y);
    await expect(card).toBeVisible();
  };
  await open();
  await expect(card).toContainText('Betelgeuse');
  await expect(card).toContainText('Orion');
  await expect(card).toContainText('498 light-years');
  await expect(card).toContainText('van Leeuwen 2007');
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#star-marker')).toBeVisible();
  await page.screenshot({ path: 'test-results/stars-card.png' });
  await card.locator('button').click();
  await expect(card).toBeHidden();
  await open();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await open();
  await page.locator('#body-list button', { hasText: 'Mars' }).click();
  await expect(card).toBeHidden();
  await expect(page.locator('#name')).toHaveText('Mars');
});

test('only the 20 brightest stars are named on a phone', async ({ page }) => {
  const faint = page.locator('.star-label:visible', { hasText: /^(Dubhe|Alioth|Mizar|Alnilam|Alnitak|Regulus|Castor|Polaris|Bellatrix)$/ });
  await page.setViewportSize({ width: 375, height: 812 });
  await lookUp(page);
  let seen = 0;
  for (let i = 0; i < 9; i++) {
    seen += await names(page).count();
    await expect(faint).toHaveCount(0);
    await press(page, 'ArrowRight', 9);
    await page.waitForTimeout(400);
  }
  expect(seen).toBeGreaterThan(0);
});
