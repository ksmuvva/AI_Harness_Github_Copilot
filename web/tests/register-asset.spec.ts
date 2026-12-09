import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('CSX-3/AC1 posts an asset and shows success after 201', async ({ page }) => {
  let requestCount = 0;
  await page.route('**/assets', async (route) => {
    requestCount += 1;
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toEqual({
      name: 'Laptop',
      tag: 'A-123455',
    });
    await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/assets/new');
  await page.getByLabel('Name').fill('Laptop');
  await page.getByLabel('Asset tag').fill('A-123455');
  await page.getByRole('button', { name: 'Register asset' }).click();

  await expect(page.getByRole('status')).toHaveText('Asset registered.');
  expect(requestCount).toBe(1);
});

test('CSX-3/AC2 shows a linked name error and sends no request', async ({ page }) => {
  let requestCount = 0;
  await page.route('**/assets', async (route) => {
    requestCount += 1;
    await route.abort();
  });

  await page.goto('/assets/new');
  await page.getByRole('button', { name: 'Register asset' }).click();

  const name = page.getByLabel('Name');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveAccessibleDescription('Enter a name');
  await expect(page.getByText('Enter a name')).toBeVisible();
  expect(requestCount).toBe(0);
});

test('CSX-3/AC3 shows the duplicate-tag error after 409', async ({ page }) => {
  await page.route('**/assets', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      body: '{}',
    }),
  );

  await page.goto('/assets/new');
  await page.getByLabel('Name').fill('Laptop');
  await page.getByLabel('Asset tag').fill('A-123455');
  await page.getByRole('button', { name: 'Register asset' }).click();

  await expect(page.getByRole('alert')).toHaveText('An asset with this tag already exists.');
});

test('CSX-3/AC4 has no axe violations initially or after the name error', async ({ page }) => {
  await page.goto('/assets/new');

  let results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);

  await page.getByRole('button', { name: 'Register asset' }).click();

  results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
