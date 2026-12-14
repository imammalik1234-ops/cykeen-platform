import { test, expect } from '@playwright/test';

for (const width of [320, 375, 768, 1440]) {
  test(`synthetic components reflow at ${width}px`, async ({ page }, info) => {
    const errors: string[] = [];
    const apiRequests: string[] = [];
    const externalRequests: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) apiRequests.push(url.pathname);
      if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1')
        externalRequests.push(url.origin);
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/__design');
    await expect(page.getByRole('heading', { name: 'Clarity in every detail.' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByLabel('Invalid example')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Invalid example')).toHaveAccessibleDescription(
      'This is a synthetic validation error.',
    );
    await expect(page.getByLabel('Unavailable field')).toBeDisabled();
    await expect(page.getByRole('table', { name: 'Synthetic work items' })).toBeVisible();
    if (width < 576) {
      const region = page.getByRole('region', { name: 'Synthetic work items' });
      await region.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      await region.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    const icon = await page.getByRole('button', { name: 'More example actions' }).boundingBox();
    expect(icon?.width).toBeGreaterThanOrEqual(44);
    expect(icon?.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: info.outputPath(`components-${width}.png`),
      fullPage: true,
      animations: 'disabled',
    });
    if (width === 1440)
      await page.screenshot({
        path: info.outputPath('overview-desktop.png'),
        animations: 'disabled',
      });
    expect(errors).toEqual([]);
    expect(apiRequests).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
}

test('rendered semantic text and control boundaries have measured contrast', async ({
  page,
}, info) => {
  await page.goto('/__design');
  await expect(page.getByRole('heading', { name: 'Clarity in every detail.' })).toBeVisible();
  await page.getByLabel('Example name', { exact: true }).focus();
  const measurements = await page.evaluate(() => {
    function rgb(value: string) {
      return (value.match(/[\d.]+/g) || []).map(Number);
    }
    function luminance(color: number[]) {
      const linear = color.slice(0, 3).map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }
    function ratio(a: number[], b: number[]) {
      const x = luminance(a),
        y = luminance(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }
    function background(element: Element): number[] {
      const color = rgb(getComputedStyle(element).backgroundColor);
      if (color.length === 3 || color[3] === 1) return color;
      return element.parentElement ? background(element.parentElement) : [255, 255, 255];
    }
    const selectors = [
      '#preview-primary',
      '.ui-button-outline',
      '.ds-intro h1',
      '.ds-section-heading p',
      '.ds-notice',
      '.field-hint',
      '.field-error',
      '.status-badge',
      '.priority-badge',
      '.feedback',
      '.ui-tabs-trigger:not(:disabled)',
      '.ui-table th',
    ];
    const results = selectors.flatMap((selector) =>
      Array.from(document.querySelectorAll(selector)).map((element) => ({
        selector,
        kind: 'text',
        ratio: ratio(rgb(getComputedStyle(element).color), background(element)),
        minimum: 4.5,
      })),
    );
    const input = document.querySelector<HTMLInputElement>('[data-slot="input"]:not(:disabled)')!;
    results.push({
      selector: 'input boundary',
      kind: 'boundary',
      ratio: ratio(rgb(getComputedStyle(input).borderTopColor), background(input)),
      minimum: 3,
    });
    results.push({
      selector: 'input focus indicator',
      kind: 'focus',
      ratio: ratio(rgb(getComputedStyle(input).outlineColor), background(input.parentElement!)),
      minimum: 3,
    });
    return results;
  });
  expect(measurements.length).toBeGreaterThan(20);
  for (const measurement of measurements)
    expect(measurement.ratio, JSON.stringify(measurement)).toBeGreaterThanOrEqual(
      measurement.minimum,
    );
  await info.attach('rendered-contrast.json', {
    body: Buffer.from(JSON.stringify(measurements, null, 2)),
    contentType: 'application/json',
  });
  await page.getByLabel('Example name', { exact: true }).focus();
  const focus = await page.getByLabel('Example name', { exact: true }).evaluate((input) => ({
    style: getComputedStyle(input).outlineStyle,
    width: getComputedStyle(input).outlineWidth,
    offset: getComputedStyle(input).outlineOffset,
  }));
  expect(focus).toEqual({ style: 'solid', width: '3px', offset: '3px' });
  const primary = page.locator('#preview-primary');
  const resting = await primary.evaluate((element) => getComputedStyle(element).backgroundColor);
  const hoverReference = await page
    .locator('[data-preview-state="hover"]')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  const activeReference = await page
    .locator('[data-preview-state="active"]')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(hoverReference).not.toBe(resting);
  expect(activeReference).not.toBe(hoverReference);
  await primary.hover();
  await expect(primary).toHaveCSS('background-color', hoverReference);
  await page.mouse.down();
  await expect(primary).toHaveCSS('background-color', activeReference);
  await page.mouse.up();
});

test('keyboard menus, tabs, choices, dialogs and notifications retain focus behavior', async ({
  page,
}) => {
  await page.goto('/__design');
  const primary = page.getByRole('button', { name: 'Create item', exact: true });
  await primary.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('Example action completed.')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeFocused();
  await page.getByRole('button', { name: 'More example actions' }).focus();
  await expect(page.getByRole('tooltip')).toHaveText('More example actions');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'View example' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Pin example' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Synthetic example pinned.')).toBeVisible();
  await expect(menu).toBeFocused();
  await page.getByRole('tab', { name: 'Overview', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Activity', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tabpanel')).toHaveText('Synthetic activity is shown here.');
  await page.getByLabel('List', { exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Board', { exact: true })).toBeChecked();
  await page.getByLabel('Include a summary').focus();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Include a summary')).not.toBeChecked();
  const open = page.getByRole('button', { name: 'Open dialog' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Edit example' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Save example' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close dialog' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  const remove = page.getByRole('button', { name: 'Remove example', exact: true });
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  await page.getByRole('button', { name: 'Show notification' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Example saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss notification' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Example saved', { exact: true })).toBeHidden();
});

test('reduced motion and mobile dialogs remain usable', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__design');
  await expect(page.locator('.skeleton').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.ds-spin')).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Open dialog' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Dialog name')).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  await page.screenshot({ path: info.outputPath('dialog-mobile.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('preview is opt-in and does not accept mutation requests', async ({ request }) => {
  const normal = await request.get('http://127.0.0.1:5176/__design');
  expect(normal.status()).toBe(404);
  expect(await normal.text()).toBe('Not found');
  const mutation = await request.post('/__design');
  expect(mutation.status()).toBe(405);
  expect(mutation.headers().allow).toBe('GET, HEAD');
});
