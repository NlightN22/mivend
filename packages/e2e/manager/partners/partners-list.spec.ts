import { test, expect, type Locator, type Page } from '@playwright/test';

import {
    OVERLAP_TAX_ID,
    PARTNER_ALPHA,
    PARTNER_OVERLAP_A,
    PARTNER_OVERLAP_B,
    PARTNER_UNMANAGED,
} from '../../fixtures/seed-partners';
import { MANAGER_NAME } from '../../fixtures/partners/ui';

const row = (page: Page, name: string): Locator =>
    page.getByRole('main').getByRole('row').filter({ hasText: name });

test.describe('partner list @on:manager-general-director @read-only', () => {
    test('a partner row shows its manager, status and counterparty count', async ({ page }) => {
        await page.goto(`/partners?psearch=${encodeURIComponent(PARTNER_ALPHA.name)}`);
        const alpha = row(page, PARTNER_ALPHA.name);
        await expect(alpha).toBeVisible();
        await expect(alpha).toContainText(MANAGER_NAME);
        await expect(alpha).toContainText('Active');
        await expect(alpha.getByRole('cell', { name: '2', exact: true })).toBeVisible();
    });

    test('the "No manager" quick view keeps only partners without a manager', async ({ page }) => {
        await page.goto('/partners');
        const main = page.getByRole('main');
        const toggle = main.getByRole('button', { name: 'No manager' });
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        await expect(row(page, PARTNER_UNMANAGED.name)).toBeVisible();
        await expect(row(page, PARTNER_ALPHA.name)).toHaveCount(0);
        await expect(row(page, PARTNER_UNMANAGED.name)).toContainText('—');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        await page.getByRole('main').getByPlaceholder('Search by name').fill(PARTNER_ALPHA.name);
        await expect(row(page, PARTNER_ALPHA.name)).toBeVisible();
    });

    test('search by name narrows the list to the matching partners', async ({ page }) => {
        await page.goto('/partners');
        await page.getByRole('main').getByPlaceholder('Search by name').fill('E2E Partner Overlap');
        await expect(row(page, PARTNER_OVERLAP_A.name)).toBeVisible();
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
        await expect(row(page, PARTNER_ALPHA.name)).toHaveCount(0);
    });

    test('a name condition from the Filter builder shows a chip and survives a reload', async ({
        page,
    }) => {
        await page.goto('/partners');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-name').click();
        await page.getByTestId('filter-operator').selectOption('contains');
        await page.getByTestId('filter-value').fill('Overlap B');
        await page.getByRole('button', { name: 'Apply filter' }).click();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
        await expect(row(page, PARTNER_OVERLAP_A.name)).toHaveCount(0);
        await page.reload();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
    });

    test('a row opens the partner card', async ({ page }) => {
        await page.goto(`/partners?psearch=${encodeURIComponent(PARTNER_ALPHA.name)}`);
        await row(page, PARTNER_ALPHA.name).getByText(PARTNER_ALPHA.name, { exact: true }).click();
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(
            page.getByRole('heading', { level: 1, name: PARTNER_ALPHA.name }),
        ).toBeVisible();
    });
});

test.describe('tax id overlap block @on:manager-general-director @read-only', () => {
    test('one tax id under two partners is listed once with both partners', async ({ page }) => {
        await page.goto('/partners');
        const main = page.getByRole('main');
        await expect(
            main.getByRole('heading', { name: /Same tax id under different partners/ }),
        ).toBeVisible();
        const overlap = main.getByRole('listitem').filter({ hasText: `Tax id ${OVERLAP_TAX_ID}` });
        await expect(overlap).toHaveCount(1);
        await expect(overlap).toContainText('2 partners, 2 counterparties');
        await expect(overlap.getByRole('link', { name: PARTNER_OVERLAP_A.name })).toBeVisible();
        await expect(overlap.getByRole('link', { name: PARTNER_OVERLAP_B.name })).toBeVisible();
    });

    test('a partner link of the block opens that partner', async ({ page }) => {
        await page.goto('/partners');
        const overlap = page
            .getByRole('main')
            .getByRole('listitem')
            .filter({ hasText: `Tax id ${OVERLAP_TAX_ID}` });
        await overlap.getByRole('link', { name: PARTNER_OVERLAP_B.name }).click();
        await expect(
            page.getByRole('heading', { level: 1, name: PARTNER_OVERLAP_B.name }),
        ).toBeVisible();
    });
});
