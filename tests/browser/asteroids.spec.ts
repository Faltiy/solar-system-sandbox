import { caughtUp, draws, expect, pick, setSlider, test } from './helpers';

const count = '#asteroid-count';

test('asteroids can be hidden, which saves a drawing call, and the count goes with them', async ({ page }) => {
  await expect(page.locator(count)).toHaveText('1,000 of 1,000 asteroids left');
  await expect(page.locator('#scale-note')).toContainText('not real, named asteroids');
  await page.locator('#pause').click();
  /** Drawing calls in one frame, asked for by a key that moves nothing but redraws. */
  const perFrame = () => page.evaluate(async () => {
    const w = window as unknown as { draws: number };
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    for (let i = 0; i < 60; i++) await frame(); // let the camera settle
    const before = w.draws;
    window.dispatchEvent(new Event('resize'));
    document.getElementById('clear-trails')!.click();
    await frame();
    await frame();
    return w.draws - before;
  });
  const shown = await perFrame();
  await page.keyboard.press('b');
  await expect(page.locator('#show-asteroids')).toHaveText('Show asteroids');
  await expect(page.locator(count)).toBeHidden();
  expect(await perFrame()).toBe(shown - 1);
  await page.waitForTimeout(300);
  const still = await draws(page);
  await page.waitForTimeout(400);
  expect(await draws(page)).toBe(still);
});

test('small screens also say that the asteroids are made up', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.locator('#show').click();
  await expect(page.locator('.asteroid-note-brief')).toBeVisible();
  await page.screenshot({ path: 'test-results/belt-phone.png' });
});

test('a planet behind the belt can still be clicked', async ({ page }) => {
  await page.locator('#pause').click();
  await page.locator('#whole').click();
  const label = page.locator('.label', { hasText: 'Jupiter' });
  await expect(label).toBeVisible();
  await caughtUp(page);
  const box = (await label.boundingBox())!;
  await page.mouse.click(box.x - 5, box.y + 9);
  await expect(page.locator('#name')).toHaveText('Jupiter');
});

test('a very heavy Jupiter scatters the belt, and reset brings it back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.locator('#whole').click();
  await page.screenshot({ path: 'test-results/belt-before.png' });
  await pick(page, 'Jupiter');
  await setSlider(page, '#mass', 3);
  await setSlider(page, '#speed-slider', 0.85);
  await expect(page.locator(count)).toHaveText(/^[1-8]\d\d of 1,000 asteroids left$/, { timeout: 60_000 });
  await page.screenshot({ path: 'test-results/belt-scattered.png' });
  await expect(page.locator('#messages')).not.toContainText('steroid');
  await page.locator('#pause').click();
  await page.locator('#reset').click();
  await expect(page.locator(count)).toHaveText('1,000 of 1,000 asteroids left');
});
