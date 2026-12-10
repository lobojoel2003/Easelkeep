import { expect, test, type Page } from '@playwright/test';

// A small gradient PNG standing in for a photo of a painting.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAyEAIAAADxQdKEAAAAt0lEQVRo3u3a4Q2FIBADYDDu4xTvLeDKDoCr3P3V4Baa8NEJaHot5UI9jn3ftsJgvbOc9ff1Md4kHB0jnKXV/9fHeJNwlHPBFMZGOjTCqY109MYpzKU0pzDmYU5hLbQCC61renhskF26WSOd2gJAS2nRw9i1lEVrWlpoie/h6eGBIXbpjo30bFpjY71DCy1t43GJKW0RBlMaW/F4HtYIi+/hhQotsWlZhMGNh6awl9Lzr+XI4Dz8ANRkoJIcBZVuAAAAAElFTkSuQmCC',
  'base64',
);

async function ready(page: Page, path = '/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`./#${path}`);
  await expect(page.locator('.sidebar')).toBeVisible({ timeout: 45_000 });
  return errors;
}

test('home shows what is out, what is owed, and sales', async ({ page }) => {
  const errors = await ready(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mara');
  await expect(page.getByText('Out in the world')).toBeVisible();
  await expect(page.locator('.place-card', { hasText: 'Harbor Light Gallery' })).toBeVisible();
  await expect(page.getByText('Awaiting payment')).toBeVisible();
  await expect(page.locator('.list-item', { hasText: 'Fern Street Gallery' })).toContainText(
    'overdue',
  );
  await expect(page.getByRole('img', { name: /Sales by month/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a photo becomes a record, filled in from its file name', async ({ page }) => {
  await ready(page, '/inventory');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add from photos' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'Blue Heron - oil on canvas - 24x36 - 2024.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Blue Heron' })).toBeVisible();
  await expect(page.locator('.subtitle').first()).toContainText(
    'Oil on canvas · 24 × 36 in · 2024',
  );
  await expect(page.getByText('Created from')).toBeVisible();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByText('Created from')).toHaveCount(0);
});

test('consign a batch in two taps and get the paperwork', async ({ page }) => {
  await ready(page, '/inventory?filter=available');
  for (const title of ['Quiet Harbor', 'Cedar Shadows']) {
    const card = page.locator('.art-card', { hasText: title });
    await card.hover();
    await card.locator('.art-check').click();
  }
  await expect(page.locator('.selection-bar')).toContainText('2 works selected');
  await page
    .locator('.selection-bar')
    .getByRole('button', { name: /Consign/ })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.option', { hasText: 'Juniper & Ash' }).click(); // tap one
  await expect(dialog).toContainText('Or. Rev. Stat. §§ 359.200–359.255');
  await dialog.getByRole('button', { name: 'Consign & print' }).click(); // tap two
  await expect(dialog.getByRole('heading', { name: 'Consigned' })).toBeVisible();
  await expect(dialog).toContainText('2 works are on the way to Juniper & Ash');
  await dialog.getByRole('button', { name: 'View consignment' }).click();
  await expect(page.locator('h1')).toContainText('Juniper & Ash');
  await expect(page.getByRole('button', { name: 'Agreement' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Receipt' })).toBeVisible();
  await expect(page.locator('table.data tbody tr')).toHaveCount(2);
});

test('record a gallery sale and see it waiting for payment', async ({ page }) => {
  await ready(page, '/inventory');
  await page.locator('.art-card', { hasText: 'Ember Field' }).click();
  await page.getByRole('button', { name: 'Record sale' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('through Harbor Light Gallery');
  await dialog.getByPlaceholder('Name').fill('Alex Rivera');
  await expect(dialog).toContainText('You receive $1,050.00');
  await dialog.getByRole('button', { name: 'Record sale' }).click();
  await expect(dialog.getByRole('heading', { name: /Sold/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Open certificate' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('With Alex Rivera')).toBeVisible();
  await page.locator('.sidebar').getByRole('link', { name: /Sales/ }).click();
  await expect(page.locator('.card', { hasText: 'Harbor Light Gallery' }).first()).toContainText(
    'Ember Field',
  );
});

test('a polite reminder is drafted for an overdue gallery', async ({ page }) => {
  await ready(page, '/sales');
  await page
    .locator('.card', { hasText: 'Fern Street Gallery' })
    .getByRole('button', { name: 'Send reminder' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'To', exact: true })).toHaveValue(
    'ana@fernstreet.example',
  );
  await expect(dialog.locator('textarea')).toHaveValue(/Hi Ana,/);
  await dialog.getByRole('tab', { name: 'Friendly nudge' }).click();
  await expect(dialog.locator('textarea')).toHaveValue(
    /thank you for finding a home|Thank you again for finding a home/,
  );
});

test('settings show the version and build', async ({ page }) => {
  await ready(page, '/settings');
  await expect(page.getByRole('heading', { name: 'About Easelkeep' })).toBeVisible();
  await expect(page.locator('.kv').last()).toContainText('Version');
  await expect(page.locator('.kv').last()).toContainText('Build');
});
