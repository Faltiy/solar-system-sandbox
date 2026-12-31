import type { Page } from '@playwright/test';
import { caughtUp, expect, pick, setSlider, test } from './helpers';

const row = (page: Page, name: string) => page.locator('#body-list button', { hasText: name });
const marker = async (page: Page) => {
  await caughtUp(page);
  const b = (await page.locator('#marker').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const pause = (page: Page) => page.locator('#pause').click();
/** Try points out from the selected body until the pointer would be over the arrow's tip, then move there. */
async function findTip(page: Page) {
  const c = await marker(page);
  // Tried inside the page: hundreds of real mouse moves take too long when drawing in software.
  const tip = await page.locator('#view').evaluate((view, c) => {
    for (let r = 20; r < 200; r += 10) {
      for (let a = 0; a < 2 * Math.PI; a += 12 / r) {
        const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a);
        view.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
        if ((view as HTMLElement).style.cursor === 'move') return { x, y };
      }
    }
    return null;
  }, c);
  if (!tip) throw new Error('no arrow tip');
  await page.mouse.move(tip.x, tip.y);
  return tip;
}

test('speed and size can be changed, undone and reset', async ({ page }) => {
  await pause(page);
  await pick(page, 'Mars');
  const speed = await page.locator('#speed').textContent();
  await setSlider(page, '#speed-change', 0.5);
  await expect(page.locator('#speed')).not.toHaveText(speed!);
  await expect(page.locator('#speed-change')).toHaveValue('1');
  await setSlider(page, '#size', 1);
  await expect(page.locator('output[for=size]')).toHaveText('10× real');
  await page.keyboard.press('Control+z');
  await expect(page.locator('output[for=size]')).toHaveText('1× real');
  await page.locator('#undo').click();
  await expect(page.locator('#speed')).toHaveText(speed!);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('undo goes back in time', async ({ page }) => {
  await pause(page);
  await setSlider(page, '#gravity', 2);
  await caughtUp(page);
  const time = await page.locator('#time').textContent();
  await pause(page);
  await page.waitForTimeout(600);
  await pause(page);
  await expect(page.locator('#time')).not.toHaveText(time!);
  await page.keyboard.press('Meta+z');
  await expect(page.locator('#time')).toHaveText(time!);
  await expect(page.locator('#gravity-value')).toHaveText('1.00×');
});

test('facts open by keyboard without pausing', async ({ page }) => {
  await pick(page, 'Jupiter');
  await expect(page.locator('#facts dl')).toBeHidden();
  await page.locator('#facts summary').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#facts')).toContainText('142,984 km');
  await expect(page.locator('#pause')).toHaveText('Pause');
  await page.locator('#facts .note').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/facts.png' });
});

test('bodies can be removed, all of them, and put back', async ({ page }) => {
  await pick(page, 'Jupiter');
  await page.locator('#remove').click();
  await expect(row(page, 'Jupiter')).toContainText('removed');
  await expect(page.locator('.label:visible', { hasText: 'Jupiter' })).toHaveCount(0);
  await row(page, 'Jupiter').click();
  await expect(row(page, 'Jupiter')).not.toContainText('removed');
  await expect(page.locator('#name')).toHaveText('Jupiter');
  for (const name of ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) {
    await pick(page, name);
    await page.locator('#remove').click();
  }
  await page.locator('#whole').click();
  await page.waitForTimeout(300);
  await page.locator('#reset').click();
  await expect(page.locator('#body-list small', { hasText: 'removed' })).toHaveCount(0);
});

test('a planet can be added, changed, undone and reset, up to the limit', async ({ page }) => {
  await pause(page);
  await page.locator('#add-planet').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#add-planet')).toHaveText('Add planet');
  await page.locator('#add-planet').click();
  await page.mouse.click(760, 420);
  await expect(page.locator('#name')).toHaveText('Planet 1');
  await expect(page.locator('#mass-multiple')).toHaveText('1× real');
  await setSlider(page, '#mass', 1);
  await pause(page);
  await page.waitForTimeout(800);
  await pause(page);
  await page.screenshot({ path: 'test-results/added.png' });
  await page.locator('#undo').click();
  await page.locator('#undo').click();
  await expect(row(page, 'Planet 1')).toHaveCount(0);
  await expect(page.locator('#panel')).toBeHidden();
  await page.locator('#whole').click();
  for (let n = 0; n < 15; n++) {
    await page.locator('#add-planet').click();
    await page.mouse.click(460 + 28 * n, 180);
    await expect(row(page, `Planet ${n + 1}`).first()).toBeVisible();
  }
  await expect(page.locator('#add-planet')).toBeDisabled();
  await expect(page.locator('#add-planet')).toHaveText('Limit: 24 bodies');
  await page.screenshot({ path: 'test-results/full.png' });
  await page.locator('#reset').click();
  await expect(page.locator('#body-list button')).toHaveCount(9);
  await expect(page.locator('#add-planet')).toBeEnabled();
});

test('dragging the arrow launches a planet, and Escape cancels', async ({ page }) => {
  await pause(page);
  await pick(page, 'Earth');
  const before = await page.locator('#speed').textContent();
  const at = await marker(page), tip = await findTip(page);
  await page.screenshot({ path: 'test-results/arrow.png' });
  await page.mouse.down();
  await page.mouse.move(tip.x + 60, tip.y + 40, { steps: 4 });
  await expect(page.locator('.drag-note')).toContainText('km/s');
  await expect(page.locator('#speed')).not.toHaveText(before!);
  await page.screenshot({ path: 'test-results/launch.png' });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('#speed')).toHaveText(before!);
  await expect(page.locator('#undo')).toBeDisabled();
  await page.mouse.move(tip.x, tip.y);
  await page.mouse.down();
  await page.mouse.move(tip.x + 60, tip.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#speed')).not.toHaveText(before!);
  await expect(page.locator('#pause')).toHaveText('Resume');
  const now = await marker(page);
  expect(Math.hypot(now.x - at.x, now.y - at.y)).toBeLessThan(1.5); // neither the view nor the planet moved
});

test('time holds still during a drag and goes on after it', async ({ page }) => {
  await setSlider(page, '#speed-slider', 0);
  await pick(page, 'Earth');
  await page.locator('#move').click();
  const at = await marker(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y - 30, { steps: 4 });
  await expect(page.locator('.drag-note')).toContainText('AU from the Sun');
  const time = page.locator('#time'), still = await time.textContent();
  await page.waitForTimeout(1200);
  await expect(time).toHaveText(still!);
  const now = await marker(page);
  expect(Math.hypot(now.x - at.x - 50, now.y - at.y + 30)).toBeLessThan(4);
  await page.screenshot({ path: 'test-results/move.png' });
  await page.mouse.up();
  await setSlider(page, '#speed-slider', 0.5);
  await expect(time).not.toHaveText(still!);
});

test('a planet dropped on the Sun merges with it', async ({ page }) => {
  await pause(page);
  await pick(page, 'Sun');
  const sun = await marker(page);
  await pick(page, 'Venus');
  await page.locator('#move').click();
  const at = await marker(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(sun.x + 2, sun.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#messages')).toContainText('Venus hit the Sun');
  await expect(page.locator('#name')).toHaveText('Sun');
  await page.keyboard.press('Control+z');
  await expect(row(page, 'Venus')).toBeEnabled();
  await expect(row(page, 'Venus')).not.toContainText('in Sun');
});

for (const reduced of [false, true]) {
  test(`a double-click flies to a body and follows it${reduced ? ' at once with less motion' : ''}`, async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
    await pause(page);
    for (const name of ['Mars', 'Sun']) {
      await page.locator('#inner').click();
      await pick(page, name);
      const at = await marker(page);
      await page.mouse.dblclick(at.x, at.y);
      if (!reduced) await page.waitForTimeout(1500);
      await expect(page.locator('#name')).toHaveText(name);
      await expect(page.locator('#follow')).toBeChecked();
      await caughtUp(page);
      const box = (await page.locator('#marker').boundingBox())!;
      expect((box.width - 12) / 800, name).toBeGreaterThan(0.28);
      expect((box.width - 12) / 800, name).toBeLessThan(0.4);
    }
    await page.screenshot({ path: 'test-results/fly.png' });
  });
}

test('scrolling stops the flight', async ({ page }) => {
  await pause(page);
  await pick(page, 'Mars');
  const at = await marker(page);
  // Scroll from inside the page, or on a busy machine it may come after the flight is over.
  await page.locator('#view').evaluate((view) => {
    view.addEventListener('dblclick', () => setTimeout(() => view.dispatchEvent(new WheelEvent('wheel', { deltaY: 10, bubbles: true, cancelable: true })), 150));
  });
  await page.mouse.dblclick(at.x, at.y);
  await page.waitForTimeout(1300);
  expect((await page.locator('#marker').boundingBox())!.width).toBeLessThan(200);
  await expect(page.locator('#follow')).not.toBeChecked();
});

test.describe('by touch', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 667 } });

  test('the arrow can be dragged, and a double tap flies to a body', async ({ page }) => {
    await pause(page);
    await pick(page, 'Earth');
    const before = await page.locator('#mass-kg').textContent();
    const tip = await findTip(page);
    const touch = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await send('touchStart', tip.x, tip.y);
    for (let i = 1; i <= 4; i++) await send('touchMove', tip.x + 8 * i, tip.y - 6 * i);
    await expect(page.locator('.drag-note')).toContainText('km/s');
    await send('touchEnd');
    await expect(page.locator('.drag-note')).toBeHidden();
    await expect(page.locator('#undo')).toBeEnabled();
    await expect(page.locator('#mass-kg')).toHaveText(before!);
    const at = await marker(page);
    await page.touchscreen.tap(at.x, at.y);
    await page.touchscreen.tap(at.x, at.y);
    await expect(page.locator('#follow')).toBeChecked();
    await page.waitForTimeout(1300);
    expect((await page.locator('#marker').boundingBox())!.width).toBeGreaterThan(150);
    await page.locator('#more').click();
    await page.screenshot({ path: 'test-results/touch.png' });
  });
});

test('the predicted path follows a drag, stays after letting go, and Escape brings the old one back', async ({ page }) => {
  await pause(page);
  await pick(page, 'Earth');
  const note = page.locator('#path-note'), orbit = 'The dashed line shows one orbit ahead.', away = 'On its way out of the system.';
  await expect(note).toHaveText(orbit);
  const tip = await findTip(page), at = await marker(page);
  const far = 260 / Math.hypot(tip.x - at.x, tip.y - at.y);
  const to = { x: at.x + far * (tip.x - at.x), y: at.y + far * (tip.y - at.y) };
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(note).toHaveText(away);
  await page.screenshot({ path: 'test-results/path-drag.png' });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(note).toHaveText(orbit);
  await page.mouse.move(tip.x, tip.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(note).toHaveText(away);
});

test('removing a planet by keyboard keeps the focus on its row', async ({ page }) => {
  await pick(page, 'Mars');
  await page.locator('#remove').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#body-list button', { hasText: 'Mars' })).toBeFocused();
});

test('on the smallest phones, the open card leaves room for the sliders', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator('#experiments').click();
  await page.locator('#experiment-list button').first().click();
  await pick(page, 'Mars');
  await page.locator('#more').click();
  await page.screenshot({ path: 'test-results/smallest.png' });
  for (const id of ['#speed-slider', '#gravity', '#close']) await expect(page.locator(id)).toBeInViewport({ ratio: 0.9 });
  const card = (await page.locator('#panel').boundingBox())!, controls = (await page.locator('#controls').boundingBox())!;
  expect(card.y + card.height).toBeLessThanOrEqual(controls.y);
  expect(card.height).toBeGreaterThan(80);
});
