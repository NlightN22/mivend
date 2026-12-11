import { test, expect } from '@playwright/test';

import { PARTNER_ALPHA } from '../../fixtures/seed-partners';
import { openPartner, openPartnerTab } from '../../fixtures/partners/ui';

// No contract commitments are seeded, so this is a smoke check; a positive case needs a commitment seed.
test.describe('partner commitments smoke @on:manager-general-director @read-only', () => {
    test('the partners list has a Commitments column', async ({ page }) => {
        await page.setViewportSize({ width: 1600, height: 900 });
        await page.goto('/partners');
        await expect(
            page.getByRole('main').getByRole('columnheader', { name: 'Commitments' }),
        ).toBeVisible();
    });

    test('the Finance tab renders the credit block and no commitments error', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await openPartnerTab(page, 'Finance');
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Credit', exact: true })).toBeVisible();
        await expect(main.getByText('The commitments could not load')).toHaveCount(0);
        await expect(main.getByText('The credit figures could not load')).toHaveCount(0);
    });
});
