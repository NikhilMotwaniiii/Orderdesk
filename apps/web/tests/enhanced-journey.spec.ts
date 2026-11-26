import { test, expect } from '@playwright/test';
import sharp from 'sharp';
test('verify a synthetic customer, reduce quantities, upload packing evidence and deliver', async ({
  page,
}) => {
  await page.goto('/orders/new');
  await page.getByRole('button', { name: 'Add Portable SSD', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Quantity for Portable SSD' }).fill('3');
  await page.getByRole('button', { name: 'Continue to customer' }).click();
  await page.getByRole('textbox', { name: 'Customer mobile number' }).fill('+919000000021');
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await page.getByRole('button', { name: 'Open simulated inbox' }).click();
  const inbox = page.getByText('Development inbox:', { exact: false });
  await expect(inbox).toBeVisible();
  const code = (await inbox.innerText()).match(/\b\d{6}\b/)![0];
  await page.getByRole('textbox', { name: 'Six-digit code' }).fill(code);
  await page.getByRole('button', { name: 'Verify mobile', exact: true }).click();
  await page.getByLabel('Customer full name').fill('Synthetic Demo Customer');
  await page.getByLabel('Address line 1', { exact: true }).fill('12 Example Street');
  await page.getByLabel('City', { exact: true }).fill('Pune');
  await page.getByLabel('State', { exact: true }).fill('Maharashtra');
  await page.getByLabel('Postal code', { exact: true }).fill('411001');
  await page.getByRole('button', { name: 'Review order' }).click();
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await page.getByRole('link', { name: 'View order', exact: true }).click();
  await page.getByRole('button', { name: 'Modify quantities', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Quantity for Portable SSD' }).fill('2');
  await page.getByLabel('Reason (required)').fill('Customer needs fewer drives');
  await page.getByRole('button', { name: 'Confirm quantity reduction' }).click();
  await expect(page.getByText('Order quantities updated.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as packed', exact: true }).click();
  const buffer = await sharp({
    create: { width: 32, height: 32, channels: 3, background: '#193c35' },
  })
    .png()
    .toBuffer();
  await page
    .locator('input[type=file][multiple]')
    .setInputFiles({ name: 'synthetic-packing.png', mimeType: 'image/png', buffer });
  await page.getByRole('button', { name: 'Upload selected photos' }).click();
  await expect(page.getByText('Uploaded', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await expect(page.getByRole('heading', { name: 'Photo evidence', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as shipped', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await page.getByRole('button', { name: 'Mark as delivered', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm status update' }).click();
  await expect(page.getByText('This order has completed its fulfilment workflow.')).toBeVisible();
  await expect(page.locator('main').getByText('Delivered', { exact: true })).toHaveCount(2);
});
