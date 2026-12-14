import { test, expect } from '@playwright/test';
import { openCounterpartyCard } from '../../helpers/counterparty-card';

test('the customer card starts acting as this customer and opens the storefront ticket page in a new tab @on:manager-operator', async ({
    page,
}) => {
    await openCounterpartyCard(page, 'E2E Co');

    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Act as counterparty' }).click();
    const popup = await popupPromise;
    await popup.waitForURL(/\/acting#ticket=.+/, { timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Act as counterparty' })).toBeEnabled();
});
