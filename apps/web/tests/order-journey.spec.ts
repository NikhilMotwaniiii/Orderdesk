import { test, expect, type Page } from '@playwright/test';
let phoneSequence = 30;
async function completeCheckout(page: Page) {
  await page.getByRole('button', { name: 'Continue to customer' }).click();
  await page
    .getByRole('textbox', { name: 'Customer mobile number' })
    .fill('+9190000000' + String(++phoneSequence));
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await page.getByRole('button', { name: 'Open simulated inbox' }).click();
  const inbox = page.getByText('Development inbox:', { exact: false });
  await expect(inbox).toBeVisible();
  const code = (await inbox.innerText()).match(/\b\d{6}\b/)![0];
  await page.getByRole('textbox', { name: 'Six-digit code' }).fill(code);
  await page.getByRole('button', { name: 'Verify mobile', exact: true }).click();
  await page.getByLabel('Customer full name').fill('Synthetic Journey Customer');
  await page.getByLabel('Address line 1', { exact: true }).fill('12 Example Street');
  await page.getByLabel('City', { exact: true }).fill('Pune');
  await page.getByLabel('State', { exact: true }).fill('Maharashtra');
  await page.getByLabel('Postal code', { exact: true }).fill('411001');
  await page.getByRole('button', { name: 'Review order' }).click();
}

test('create, find, pack and ship an order using keyboard-accessible controls', async ({
  page,
}) => {
  await page.goto('/orders/new');
  await page.getByRole('button', { name: 'Add Mechanical Keyboard', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Add USB-C Cable', exact: true }).click();
  await completeCheckout(page);
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await expect(page.getByText('You’re all set.')).toBeVisible();
  await page.getByRole('link', { name: 'View order', exact: true }).click();
  await expect(page.locator('h1')).toContainText('ORD-');
  const reference = await page.locator('h1').innerText();
  await page.getByRole('button', { name: 'Mark as packed', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await expect(page.getByRole('button', { name: 'Mark as shipped', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as shipped', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await page.getByRole('button', { name: 'Mark as delivered', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await expect(page.getByText('This order has completed its fulfilment workflow.')).toBeVisible();
  await page.goto('/orders');
  await page.getByRole('textbox', { name: 'Search order reference' }).fill(reference);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Delivered');
});
test('cancel an order and restore inventory once', async ({ page, request }) => {
  const before = await (await request.get('/api/products')).json();
  const product = before.find((p: { sku: string }) => p.sku === 'UC-006');
  await page.goto('/orders/new');
  await page.getByRole('button', { name: 'Add USB-C Cable', exact: true }).click();
  await completeCheckout(page);
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await page.getByRole('link', { name: 'View order', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel order', exact: true }).click();
  await expect(page.getByText('+1 units')).toBeVisible();
  await page.getByLabel('Reason (required)').fill('Synthetic customer cancellation');
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(
    page.getByText('This order is cancelled. Its allocated stock was released back to inventory.'),
  ).toBeVisible();
  const after = await (await request.get(`/api/products/${product.id}`)).json();
  expect(after.availableStock).toBe(product.availableStock);
});
test('shows unavailable products and preserves the cart on a confirmed stock conflict', async ({
  page,
}) => {
  await page.goto('/orders/new');
  await expect(
    page.getByRole('button', { name: 'Add Wireless Headphones', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Add Wireless Mouse', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Quantity for Wireless Mouse' }).fill('999');
  await completeCheckout(page);
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No order was created' })).toContainText(
    'No order was created and no stock was deducted.',
  );
  await expect(page.getByRole('spinbutton', { name: 'Quantity for Wireless Mouse' })).toHaveValue(
    '999',
  );
});
test('recovers from an unknown network outcome without losing cart', async ({ page }) => {
  await page.goto('/orders/new');
  await page.getByRole('button', { name: 'Add Desk Mat', exact: true }).click();
  await page.route('**/api/orders', (route) =>
    route.request().method() === 'POST' ? route.abort('failed') : route.continue(),
  );
  await completeCheckout(page);
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Response not confirmed' })).toContainText(
    'response could not be confirmed',
  );
  await expect(page.getByRole('spinbutton', { name: 'Quantity for Desk Mat' })).toHaveValue('1');
});
