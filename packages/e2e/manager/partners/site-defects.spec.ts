import { test, expect } from '@playwright/test';

import { loadUntil } from '../../fixtures/partners/ui';
import { PARTNER_ALPHA, SITE_OWNER } from '../../fixtures/seed-partners';

const [ALPHA_ONE, ALPHA_TWO] = PARTNER_ALPHA.counterparties;

test.describe('site defects page @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('sites without an address or coordinates are queued with their owner counterparty', async ({
        page,
    }) => {
        const main = page.getByRole('main');
        await loadUntil(page, '/partners/defects?tab=sites', fast =>
            fast(main.getByRole('heading', { level: 1, name: 'Data quality' })).toBeVisible(),
        );
        const noAddress = main.getByRole('row').filter({ hasText: ALPHA_ONE.shortName });
        await expect(noAddress).toContainText('No address');
        await expect(noAddress).toContainText('No coordinates');
        const noLocation = main.getByRole('row').filter({ hasText: ALPHA_TWO.shortName });
        await expect(noLocation).toContainText('Alpha Street 2');
        await expect(noLocation).toContainText('No coordinates');
        await expect(noLocation).not.toContainText('No address');
    });

    test('a site with an address and coordinates is not queued', async ({ page }) => {
        const queued = page
            .getByRole('main')
            .getByRole('row')
            .filter({ hasText: ALPHA_ONE.shortName });
        await loadUntil(page, '/partners/defects?tab=sites', fast => fast(queued).toBeVisible());
        await expect(
            page.getByRole('main').getByRole('row').filter({ hasText: SITE_OWNER.shortName }),
        ).toHaveCount(0);
    });

    test('the owner link opens the counterparty to fix', async ({ page }) => {
        const link = page
            .getByRole('main')
            .getByRole('row')
            .filter({ hasText: ALPHA_TWO.shortName })
            .getByRole('link', { name: ALPHA_TWO.shortName });
        await loadUntil(page, '/partners/defects?tab=sites', fast => fast(link).toBeVisible());
        await link.click();
        await expect(page).toHaveURL(/\/(customers|counterparties)\/\d+/);
        await expect(page.getByRole('heading', { name: ALPHA_TWO.shortName })).toBeVisible();
    });
});
