import { draws, expect, pick, setSlider, test } from './helpers';

test('the path ahead is worked out for the selected planet, and can be turned off', async ({ page }) => {
  await page.locator('#pause').click();
  await pick(page, 'Earth');
  const note = page.locator('#path-note');
  await expect(note).toHaveText('The dashed line shows one orbit ahead.');
  await page.waitForTimeout(500);
  const count = await draws(page);
  await page.waitForTimeout(500);
  expect(await draws(page)).toBe(count); // finished, so nothing more to draw
  await page.keyboard.press('p');
  await expect(page.locator('#show-path')).toHaveText('Show path ahead');
  await expect(note).toBeHidden();
});

test('changing mass or gravity while paused works the path out again and marks a collision', async ({ page }) => {
  await page.locator('#pause').click();
  await pick(page, 'Sun');
  await setSlider(page, '#mass', 3);
  await pick(page, 'Mercury');
  const note = page.locator('#path-note');
  await expect(note).not.toContainText('Working');
  await setSlider(page, '#gravity', 0);
  await expect(note).toHaveText('On its way out of the system.');
  await expect(page.locator('.path-hit')).toBeHidden();
  await setSlider(page, '#gravity', 5);
  await expect(note).toContainText('Will collide with the Sun in', { timeout: 15_000 });
  await expect(page.locator('.path-hit')).toBeVisible();
  await page.locator('#reset').click();
  await expect(note).toHaveText('The dashed line shows one orbit ahead.');
  await expect(page.locator('.path-hit')).toBeHidden();
});

test('real orbits are off at first, and the page says when their dots run out', async ({ page }) => {
  const button = page.locator('#show-ghosts');
  await expect(button).toHaveText('Show real orbits');
  await page.keyboard.press('o');
  await expect(button).toHaveText('Hide real orbits');
  await expect(page.locator('#ghost-note')).toBeHidden();
  await setSlider(page, '#speed-slider', 1);
  await expect(page.locator('#ghost-note')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#ghost-note')).toContainText('1800 to 2050');
  await page.keyboard.press('o');
  await expect(page.locator('#ghost-note')).toBeHidden();
});

test("clicking the dot at a planet's real place selects nothing", async ({ page }) => {
  await page.locator('#whole').click();
  await page.keyboard.press('o');
  await pick(page, 'Sun');
  const middle = async () => {
    const box = (await page.locator('#marker').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await page.waitForTimeout(300);
  const sun = await middle();
  await setSlider(page, '#mass', 3);
  await pick(page, 'Saturn');
  // The ring around the selected body moves with the next frame.
  await expect.poll(async () => { const now = await middle(); return Math.hypot(now.x - sun.x, now.y - sun.y); }, { intervals: [20] }).toBeGreaterThan(30);
  const real = await middle(); // its dot barely moves in the short time Saturn takes to fall away from there
  await expect.poll(async () => { const now = await middle(); return Math.hypot(now.x - real.x, now.y - real.y); }, { intervals: [50] }).toBeGreaterThan(32);
  await page.locator('#pause').click();
  await page.screenshot({ path: 'test-results/dot.png' });
  await page.mouse.click(real.x, real.y);
  await expect(page.locator('#panel')).toBeHidden();
});
