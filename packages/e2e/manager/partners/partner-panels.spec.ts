import { test, expect } from '@playwright/test';

import { loadUntil, openPartner } from '../../fixtures/partners/ui';
import { PARTNER_ALPHA } from '../../fixtures/seed-partners';
import { collectConsoleErrors } from '../../helpers/console-errors';

test.describe('partner panels @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 90_000 });

    test('the card shows the territories and the relationship state blocks', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        await openPartner(page, PARTNER_ALPHA.name);
        const territories = page.getByTestId('partner-overview-territories');
        await expect(territories.getByRole('heading', { name: 'Territories' })).toBeVisible();
        await expect(
            territories.getByText(
                /Territories holding the partner: \d+|The partner is in no territory\./,
            ),
        ).toBeVisible();
        const lifecycle = page.getByTestId('partner-lifecycle');
        await expect(lifecycle.getByRole('heading', { name: 'Relationship state' })).toBeVisible();
        await expect(lifecycle.getByText('The history could not load.')).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('the partners list filters by relationship state', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        await loadUntil(page, '/partners', fast =>
            fast(page.getByTestId('filter-trigger').first()).toBeVisible(),
        );
        await page.getByTestId('filter-trigger').first().click();
        await page.getByTestId('filter-column-lifecycleState').click();
        await expect(page.getByTestId('filter-editor')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('the data quality sites tab says that it queues active sites', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        const hint = page.getByRole('main').getByText(/^Active sites without an address/);
        await loadUntil(page, '/partners/defects?tab=sites', fast => fast(hint).toBeVisible());
        expect(errors).toEqual([]);
    });
});
