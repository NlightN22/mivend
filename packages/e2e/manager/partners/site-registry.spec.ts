import { test, expect, type Locator, type Page } from '@playwright/test';

import {
    PARTNER_ALPHA,
    SITE_FOREIGN,
    SITE_NO_ADDRESS,
    SITE_NO_LOCATION,
    SITE_OK,
} from '../../fixtures/seed-partners';
import { loadUntil } from '../../fixtures/partners/ui';

const row = (page: Page, name: string): Locator =>
    page.getByRole('main').getByRole('row').filter({ hasText: name });

const searchBox = (page: Page): Locator =>
    page.getByRole('main').getByPlaceholder('Search by name or address');

async function search(page: Page, term: string): Promise<void> {
    await loadUntil(page, '/sites', fast => fast(searchBox(page)).toBeVisible());
    await searchBox(page).fill(term);
}

test.describe('sites registry @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('the page opens with its title and the column headers', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const main = page.getByRole('main');
        await loadUntil(page, '/sites', fast =>
            fast(main.getByRole('heading', { level: 1, name: 'Sites' })).toBeVisible(),
        );
        // Anchored: an unanchored "Check" also matches the "Last checked" header.
        for (const name of ['Name', 'Address', 'Counterparty', 'Partners', 'Check'])
            await expect(
                main.getByRole('columnheader', { name: new RegExp(`^${name}`) }),
            ).toBeVisible();
    });

    test('search by the address finds the site with its counterparty and partner', async ({
        page,
    }) => {
        await search(page, SITE_OK.address);
        const found = row(page, SITE_OK.name);
        await expect(found).toBeVisible();
        await expect(found).toContainText(PARTNER_ALPHA.counterparties[0].shortName);
        await expect(
            found.getByRole('link', { name: PARTNER_ALPHA.name, exact: true }),
        ).toBeVisible();
        await expect(row(page, SITE_FOREIGN.name)).toHaveCount(0);
    });

    test('search by the name finds the site and a site without a partner says so', async ({
        page,
    }) => {
        await search(page, SITE_FOREIGN.name);
        const found = row(page, SITE_FOREIGN.name);
        await expect(found).toBeVisible();
        await expect(found).toContainText('No partner');
        await expect(row(page, SITE_OK.name)).toHaveCount(0);
    });

    test('the check status filter keeps only the sites with that defect', async ({ page }) => {
        await loadUntil(
            page,
            '/sites?ssearch=E2E Partner Site&sfilters=check:in:NO_ADDRESS',
            fast => fast(row(page, SITE_NO_ADDRESS.name)).toBeVisible(),
        );
        await expect(row(page, SITE_NO_ADDRESS.name)).toContainText('No address');
        await expect(row(page, SITE_OK.name)).toHaveCount(0);
        await expect(row(page, SITE_NO_LOCATION.name)).toHaveCount(0);
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
    });

    test('the partner link opens the partner card', async ({ page }) => {
        await search(page, SITE_OK.address);
        // The debounced search re-renders the list: click only after it has settled.
        await expect(row(page, SITE_FOREIGN.name)).toHaveCount(0);
        const link = row(page, SITE_OK.name).getByRole('link', {
            name: PARTNER_ALPHA.name,
            exact: true,
        });
        await expect(link).toHaveAttribute('href', /\/partners\/\d+$/);
        await Promise.all([page.waitForURL(/\/partners\/\d+$/), link.click()]);
        await expect(
            page.getByRole('heading', { level: 1, name: PARTNER_ALPHA.name }),
        ).toBeVisible();
    });
});
