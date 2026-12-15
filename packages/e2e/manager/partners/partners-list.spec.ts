import { test, expect, type Locator, type Page } from '@playwright/test';

import {
    OVERLAP_TAX_ID,
    PARTNER_ALPHA,
    PARTNER_OVERLAP_A,
    PARTNER_OVERLAP_B,
    PARTNER_UNMANAGED,
} from '../../fixtures/seed-partners';
import { MANAGER_NAME, loadUntil } from '../../fixtures/partners/ui';

const row = (page: Page, name: string): Locator =>
    page.getByRole('main').getByRole('row').filter({ hasText: name });

const searchBox = (page: Page): Locator =>
    page.getByRole('main').getByPlaceholder('Search by name');

const openList = (page: Page, url = '/partners'): Promise<void> =>
    loadUntil(page, url, fast => fast(searchBox(page)).toBeVisible());

test.describe('partner list @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('a partner row shows its manager, status and counterparty count', async ({ page }) => {
        await openList(page, `/partners?psearch=${encodeURIComponent(PARTNER_ALPHA.name)}`);
        const alpha = row(page, PARTNER_ALPHA.name);
        await expect(alpha).toBeVisible();
        await expect(alpha).toContainText(MANAGER_NAME);
        await expect(alpha).toContainText('Active');
        // The partner number is a cell of its own and can also be 2, so the counterparties cell is the last match.
        await expect(alpha.getByRole('cell', { name: '2', exact: true }).last()).toBeVisible();
    });

    test('the "No manager" quick view keeps only partners without a manager', async ({ page }) => {
        await openList(page);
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
        await searchBox(page).fill(PARTNER_ALPHA.name);
        await expect(row(page, PARTNER_ALPHA.name)).toBeVisible();
    });

    test('search by name narrows the list to the matching partners', async ({ page }) => {
        await openList(page);
        await searchBox(page).fill('E2E Partner Overlap');
        await expect(row(page, PARTNER_OVERLAP_A.name)).toBeVisible();
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
        await expect(row(page, PARTNER_ALPHA.name)).toHaveCount(0);
    });

    test('search by the partner number finds that partner', async ({ page }) => {
        await openList(page);
        const number = (
            await row(page, PARTNER_ALPHA.name).getByRole('cell').first().innerText()
        ).trim();
        await searchBox(page).fill(number);
        await expect(row(page, PARTNER_ALPHA.name)).toBeVisible();
        await expect(row(page, PARTNER_OVERLAP_A.name)).toHaveCount(0);
    });

    test('a name condition from the Filter builder shows a chip and survives a reload', async ({
        page,
    }) => {
        await openList(page);
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-name').click();
        await page.getByTestId('filter-operator').selectOption('contains');
        await page.getByTestId('filter-value').fill('Overlap B');
        await page.getByRole('button', { name: 'Apply filter' }).click();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
        await expect(row(page, PARTNER_OVERLAP_A.name)).toHaveCount(0);
        await loadUntil(page, null, fast => fast(page.getByTestId('filter-chip')).toHaveCount(1));
        await expect(row(page, PARTNER_OVERLAP_B.name)).toBeVisible();
    });

    test('a row opens the partner card', async ({ page }) => {
        await openList(page, `/partners?psearch=${encodeURIComponent(PARTNER_ALPHA.name)}`);
        await row(page, PARTNER_ALPHA.name).getByText(PARTNER_ALPHA.name, { exact: true }).click();
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(
            page.getByRole('heading', { level: 1, name: PARTNER_ALPHA.name }),
        ).toBeVisible();
    });
});

test.describe('tax id overlap block @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('one tax id under two partners is listed once with both partners', async ({ page }) => {
        const main = page.getByRole('main');
        const block = main.getByRole('heading', { name: /Same tax id under different partners/ });
        await loadUntil(page, '/partners', fast => fast(block).toBeVisible());
        const overlap = main.getByRole('listitem').filter({ hasText: `Tax id ${OVERLAP_TAX_ID}` });
        await expect(overlap).toHaveCount(1);
        await expect(overlap).toContainText('2 partners, 2 counterparties');
        await expect(overlap.getByRole('link', { name: PARTNER_OVERLAP_A.name })).toBeVisible();
        await expect(overlap.getByRole('link', { name: PARTNER_OVERLAP_B.name })).toBeVisible();
    });

    test('a partner link of the block opens that partner', async ({ page }) => {
        const overlap = page
            .getByRole('main')
            .getByRole('listitem')
            .filter({ hasText: `Tax id ${OVERLAP_TAX_ID}` });
        await loadUntil(page, '/partners', fast => fast(overlap).toHaveCount(1));
        await overlap.getByRole('link', { name: PARTNER_OVERLAP_B.name }).click();
        await expect(
            page.getByRole('heading', { level: 1, name: PARTNER_OVERLAP_B.name }),
        ).toBeVisible();
    });
});
