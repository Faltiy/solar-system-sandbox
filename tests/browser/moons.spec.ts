import type { Page } from '@playwright/test';
import { caughtUp, draws, expect, pick, setSlider, test } from './helpers';

const row = (page: Page, name: string) => page.locator('#body-list li.moon button', { hasText: name });
const label = (page: Page, name: string) => page.locator('.moon-label', { hasText: new RegExp(`^${name}$`) });

async function explore(page: Page, planet: string): Promise<void> {
  await pick(page, planet);
  const more = page.locator('#more');
  if (await more.isVisible() && (await more.textContent()) === 'More') await more.click();
  await page.locator('#explore').click();
  await expect(page.locator('#back')).toBeVisible();
}
/** The camera has arrived once names are showing. */
const arrive = async (page: Page, moon: string) => {
  await expect(label(page, moon)).toBeVisible();
  await page.waitForTimeout(1200);
};

const PLANETS: [string, string[]][] = [
  ['Earth', ['Moon']], ['Mars', ['Phobos', 'Deimos']], ['Jupiter', ['Io', 'Europa', 'Ganymede', 'Callisto']],
  ['Saturn', ['Mimas', 'Titan']], ['Uranus', ['Miranda', 'Oberon']], ['Neptune', ['Triton']],
];
for (const [planet, moons] of PLANETS) {
  test(`${planet} opens with its moons in view`, async ({ page }) => {
    await explore(page, planet);
    await expect(row(page, moons[0])).toBeVisible();
    await expect(page.locator('#body-list li:not(.moon)').first()).toBeHidden();
    await arrive(page, moons.at(-1)!);
    await page.screenshot({ path: `test-results/moons-${planet}.png` });
    const box = (await label(page, moons.at(-1)!).boundingBox())!;
    const controls = (await page.locator('#controls').boundingBox())!;
    expect(box.y).toBeGreaterThan(0);
    expect(box.y).toBeLessThan(controls.y);
    await row(page, moons[0]).click();
    await expect(page.locator('#name')).toHaveText(moons[0]);
    await expect(page.locator('#moon-distance')).toContainText('km');
  });
}

test('there is no button for bodies without moon data', async ({ page }) => {
  await pick(page, 'Venus');
  await expect(page.locator('#explore')).toBeHidden();
  await pick(page, 'Sun');
  await expect(page.locator('#explore')).toBeHidden();
});

test('time slows down in a close-up, and everything comes back on leaving', async ({ page }) => {
  await setSlider(page, '#speed-slider', 0.6);
  const speed = await page.locator('#speed-slider').getAttribute('aria-valuetext');
  const scale = await page.locator('#scale-note').textContent();
  await explore(page, 'Jupiter');
  await expect(page.locator('#speed-slider')).toHaveAttribute('aria-valuetext', '2.1 hours per second');
  await expect(page.locator('#scale-note')).toContainText('true sizes');
  const years = async () => parseFloat((await page.locator('#time').textContent())!);
  const before = await years();
  await setSlider(page, '#speed-slider', 0);
  await expect(page.locator('#speed-slider')).toHaveAttribute('aria-valuetext', '0.5 hours per second');
  await arrive(page, 'Io');
  expect(Math.abs((await years()) - before)).toBeLessThan(0.05);
  await page.keyboard.press('Escape');
  await expect(page.locator('#back')).toBeHidden();
  await expect(page.locator('#body-list button', { hasText: 'Venus' })).toBeVisible();
  await expect(page.locator('#speed-slider')).toHaveAttribute('aria-valuetext', speed!);
  await expect(page.locator('#scale-note')).toHaveText(scale!.trim());
  await expect(page.locator('#name')).toHaveText('Jupiter');
});

test('leaving puts the view back exactly, and nothing is drawn while paused', async ({ page }) => {
  await page.locator('#pause').click();
  await pick(page, 'Earth');
  await page.waitForTimeout(600);
  const venus = page.locator('.label', { hasText: 'Venus' });
  const before = await venus.boundingBox();
  await explore(page, 'Earth');
  await arrive(page, 'Moon');
  const count = await draws(page);
  await page.waitForTimeout(500);
  expect(await draws(page)).toBe(count);
  const at = (await label(page, 'Moon').boundingBox())!;
  await page.locator('#view').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await label(page, 'Moon').boundingBox())!.x).not.toBe(at.x);
  await page.locator('#back').click();
  await expect.poll(async () => {
    const after = await venus.boundingBox();
    return after ? Math.abs(after.x - before!.x) + Math.abs(after.y - before!.y) : Infinity;
  }, { timeout: 15_000 }).toBeLessThan(0.5);
});

test('moons move without shaking at the slowest speed', async ({ page }) => {
  await explore(page, 'Neptune');
  await setSlider(page, '#speed-slider', 0);
  await arrive(page, 'Triton');
  const places = await page.evaluate(async () => {
    const names = [...document.querySelectorAll<HTMLElement>('.moon-label')];
    const out: number[][] = [];
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame);
      out.push(names.flatMap((n) => { const m = new DOMMatrix(getComputedStyle(n).transform); return [m.e, m.f]; }));
    }
    return out;
  });
  places.slice(1).forEach((p, i) => {
    expect(Math.hypot(p[0] - places[i][0], p[1] - places[i][1])).toBeLessThan(0.3); // the planet stays put
    expect(Math.hypot(p[2] - places[i][2], p[3] - places[i][3])).toBeLessThan(2);
  });
});

test('a moon can be clicked and changed, and the planet still works', async ({ page }) => {
  await explore(page, 'Earth');
  await arrive(page, 'Moon');
  await page.locator('#pause').click();
  await caughtUp(page);
  const box = (await label(page, 'Moon').boundingBox())!;
  await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2);
  await expect(page.locator('#name')).toHaveText('Moon');
  await expect(page.locator('#moon-period')).toHaveText('27.32 days');
  await setSlider(page, '#moon-mass', 1);
  await expect(page.locator('#moon-mass-multiple')).toHaveText('10× real');
  await page.locator('#moon-mass-reset').click();
  await expect(page.locator('#moon-mass-multiple')).toHaveText('1× real');
  await row(page, 'Earth').click();
  await setSlider(page, '#mass', 2);
  await expect(page.locator('#mass-multiple')).toHaveText('100× real');
  await page.locator('#pause').click();
  await expect(page.locator('#messages')).toContainText('The Moon hit Earth and they merged.', { timeout: 20_000 });
  await expect(row(page, 'Moon')).toBeDisabled();
  await page.locator('#reset').click();
  await expect(row(page, 'Moon')).toBeEnabled();
});

for (const [width, height] of [[375, 667], [375, 812], [812, 375]]) {
  test(`the close-up works at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await explore(page, 'Saturn');
    await page.locator('#all-moons').click();
    await arrive(page, 'Iapetus');
    await page.screenshot({ path: `test-results/moons-all-${width}x${height}.png` });
    await page.locator('#near-moons').click();
    if (await page.locator('#more').isVisible()) await page.locator('#more').click();
    for (const name of ['Saturn', 'Titan']) {
      await row(page, name).click();
      for (const control of await page.locator('#ui :is(button, input):visible').all()) {
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport({ ratio: 0.9 });
      }
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/moons-${width}x${height}.png` });
  });
}

test('undo takes back a moon mass, and nothing else', async ({ page }) => {
  await pick(page, 'Mars');
  await setSlider(page, '#mass', 1);
  await explore(page, 'Earth');
  await row(page, 'Moon').click();
  await setSlider(page, '#moon-mass', 1);
  const heavier = await page.locator('#moon-mass').inputValue();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#moon-mass')).not.toHaveValue(heavier);
  await page.locator('#back').click();
  await pick(page, 'Mars');
  await expect(page.locator('#mass-multiple')).toHaveText('10× real');
});
