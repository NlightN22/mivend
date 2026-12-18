import { test, expect } from '@playwright/test';
import { openCounterpartyCard } from '../../helpers/counterparty-card';
import { pageTitle } from '../../helpers/page-title';

test('proforma invoices page loads and shows rows for an all-scope account @on:manager-operator @read-only', async ({
    page,
}) => {
    await page.goto('/proforma-invoices');
    await expect(page.getByRole('heading', { name: pageTitle('Proforma invoices') })).toBeVisible({
        timeout: 15000,
    });
    await expect(page.locator('.mv-advanced-data-table__grid tbody tr a').first()).toBeVisible({
        timeout: 15000,
    });
});

test('payments page loads and shows rows for an all-scope account @on:manager-operator @read-only', async ({
    page,
}) => {
    await page.goto('/payments');
    await expect(page.getByRole('heading', { name: pageTitle('Payments') })).toBeVisible({
        timeout: 15000,
    });
    await expect(page.locator('.mv-advanced-data-table__grid tbody tr a').first()).toBeVisible({
        timeout: 15000,
    });
});

// The customer tab lists its proforma invoices in place; the standalone page keeps the deep link.
test('proforma invoices page pre-filters to one customer from the counterpartyId link @on:manager-operator @read-only', async ({
    page,
}) => {
    // The seeded e2e counterparty is the one every role project can see.
    await openCounterpartyCard(page, 'E2E Co');
    await expect(page).toHaveURL(/\/(customers|counterparties)\/\d+/);
    const counterpartyId = new URL(page.url()).pathname.split('/').pop();

    await page.goto(`/proforma-invoices?counterpartyId=${counterpartyId}`);
    await expect(page.getByText('Filtered to one counterparty')).toBeVisible({ timeout: 15000 });
});
