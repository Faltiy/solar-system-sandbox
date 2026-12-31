import { caughtUp, draws, expect, pick, setSlider, test, toggle } from './helpers';

test('time runs, pauses and resumes', async ({ page }) => {
  const time = page.locator('#time');
  const first = await time.textContent();
  await expect(time).not.toHaveText(first!);
  await page.locator('#pause').click();
  await expect(page.locator('#pause')).toHaveText('Resume');
  await caughtUp(page);
  const still = await time.textContent();
  await page.waitForTimeout(400);
  await expect(time).toHaveText(still!);
  await page.keyboard.press('Space');
  await expect(page.locator('#pause')).toHaveText('Pause');
});

test('a mass can be changed and reset', async ({ page }) => {
  await pick(page, 'Jupiter');
  await setSlider(page, '#mass', 3);
  await expect(page.locator('#mass-multiple')).toHaveText('1,000× real');
  await expect(page.locator('#mass-note')).toContainText("95% of the Sun's mass");
  await page.locator('#reset').click();
  await expect(page.locator('#mass-multiple')).toHaveText('1× real');
});

test('closing the card by keyboard goes back to the body in the list', async ({ page }) => {
  await pick(page, 'Earth');
  await page.locator('#close').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#body-list button', { hasText: 'Earth' })).toBeFocused();
  await pick(page, 'Earth');
  await page.locator('#close').click();
  await page.keyboard.press('Space');
  await expect(page.locator('#pause')).toHaveText('Resume');
});

test('nothing is drawn while paused and untouched, but changes still show', async ({ page }) => {
  await page.locator('#pause').click();
  await page.waitForTimeout(500);
  let count = await draws(page);
  await page.waitForTimeout(700);
  expect(await draws(page)).toBe(count);
  const changes = [() => pick(page, 'Mars'), () => toggle(page, 'lines'), () => page.locator('#whole').click(), () => page.setViewportSize({ width: 1000, height: 700 })];
  for (const change of changes) {
    count = await draws(page);
    await change();
    await expect.poll(() => draws(page)).toBeGreaterThan(count);
    await page.waitForTimeout(300);
  }
});

test('clicking a name selects its body', async ({ page }) => {
  await page.locator('#pause').click();
  await page.locator('#whole').click();
  const label = page.locator('.label', { hasText: 'Neptune' });
  await expect(label).toBeVisible();
  await caughtUp(page);
  const box = (await label.boundingBox())!;
  await page.mouse.move(box.x + box.width - 3, box.y + box.height / 2);
  await expect(page.locator('#view')).toHaveCSS('cursor', 'pointer');
  await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2);
  await expect(page.locator('#name')).toHaveText('Neptune');
});

test('zooming all the way in keeps a large planet on screen', async ({ page }) => {
  await page.locator('#pause').click();
  for (const name of ['Jupiter', 'Saturn', 'Sun', 'Mercury']) {
    await pick(page, name);
    await page.locator('#follow').check();
    await page.locator('#view').focus();
    for (let i = 0; i < 80; i++) await page.keyboard.press('+');
    await page.waitForTimeout(600);
    await expect(page.locator('#marker')).toBeVisible();
    const marker = (await page.locator('#marker').boundingBox())!;
    expect(marker.width, name).toBeLessThan(1000);
  }
});

test('the camera follows whatever absorbs the followed body', async ({ page }) => {
  await page.locator('#pause').click(); // or Mercury is gone before it can be picked
  await pick(page, 'Sun');
  await setSlider(page, '#mass', 3);
  await setSlider(page, '#gravity', 5);
  await pick(page, 'Mercury');
  await page.locator('#follow').check();
  await setSlider(page, '#speed-slider', 0.6);
  await page.locator('#pause').click();
  await expect(page.locator('#name')).toHaveText('Sun', { timeout: 20_000 });
  await expect(page.locator('#follow')).toBeChecked();
});

test('display settings have keys and are remembered', async ({ page }) => {
  await page.keyboard.press('n');
  await expect(page.locator('#show-names')).toHaveText('Show names');
  await expect(page.locator('.label:visible')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#show-names')).toHaveText('Show names');
  await page.locator('#reset').click();
  await expect(page.locator('#show-names')).toHaveText('Show names');
});

for (const [width, height] of [[375, 667], [375, 812], [812, 375], [667, 375], [1280, 500], [1280, 800]]) {
  test(`every control can be reached at ${width}x${height}`, async ({ page }) => {
    test.slow(); // Steps through every control, which takes a while when drawing in software
    await page.setViewportSize({ width, height });
    for (const selected of [false, true]) {
      if (selected) await pick(page, 'Earth');
      for (const control of await page.locator('#ui :is(button, input):visible').all()) {
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport({ ratio: 0.9 });
      }
    }
    const [bodies, panel, controls] = await Promise.all(['#bodies', '#panel', '#controls'].map(async (id) => (await page.locator(id).boundingBox())!));
    const clear = panel.width > width * 0.6
      ? controls.y - (panel.y + panel.height)
      : Math.min(controls.y, panel.x - bodies.x - bodies.width);
    expect(clear).toBeGreaterThanOrEqual(200);
    await page.screenshot({ path: `test-results/size-${width}x${height}.png` });
  });
}

for (const [width, height, clear] of [[375, 667, 200], [320, 568, 60]]) {
  test(`wide letters and slowed time leave room for the planets at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addStyleTag({ content: ':root { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    // Too few frames to keep up, so the page also says which speed was asked for.
    await page.evaluate(() => {
      const real = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (run) => { setTimeout(() => real(run), 250); return 0; };
    });
    await pick(page, 'Mars');
    await expect(page.locator('#speed-value')).toContainText('asked for', { timeout: 20_000 });
    const [panel, controls] = await Promise.all(['#panel', '#controls'].map(async (id) => (await page.locator(id).boundingBox())!));
    expect(controls.y - (panel.y + panel.height)).toBeGreaterThanOrEqual(clear);
    await page.locator('#more').click();
    expect((await page.locator('#panel').boundingBox())!.height).toBeGreaterThan(80);
    await page.locator('#show').click();
    await expect(page.locator('#spin-note-brief')).toContainText('turning slower');
  });
}
