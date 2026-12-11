import { test, expect } from '@playwright/test';

import { PARTNER_EDITABLE, SITE_FOREIGN } from '../../fixtures/seed-partners';
import { partnerIdByName, unlinkDirectSites } from '../../fixtures/partners/setup';
import { clickAndAwait, openPartner, openPartnerTab } from '../../fixtures/partners/ui';

test.describe('link a site to a partner @on:manager-general-director', () => {
    test.describe.configure({ timeout: 90_000 });

    let partnerId: string;

    test.beforeAll(async () => {
        partnerId = await partnerIdByName(PARTNER_EDITABLE.name);
    });

    test.afterEach(async () => {
        await unlinkDirectSites(partnerId);
    });

    test('a site of another counterparty is linked directly and unlinked after confirmation', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_EDITABLE.name);
        await openPartnerTab(page, 'Sites');
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Sites (0)' })).toBeVisible();

        await main.getByPlaceholder('Address or name').fill(SITE_FOREIGN.address);
        await clickAndAwait(
            page,
            main
                .locator('.site-picker__list')
                .getByRole('listitem')
                .filter({ hasText: SITE_FOREIGN.name })
                .getByRole('button', { name: 'Link', exact: true }),
            'linkPartnerSite',
        );
        await expect(main.getByRole('heading', { name: 'Sites (1)' })).toBeVisible();
        const linked = main
            .locator('.partner-sites__list')
            .getByRole('listitem')
            .filter({ hasText: SITE_FOREIGN.name });
        await expect(linked).toContainText('linked directly');

        await linked.getByRole('button', { name: 'Unlink' }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByText(`Unlink the site "${SITE_FOREIGN.name}"`)).toBeVisible();
        await clickAndAwait(
            page,
            dialog.getByRole('button', { name: 'Unlink' }),
            'unlinkPartnerSite',
        );
        await expect(main.getByRole('heading', { name: 'Sites (0)' })).toBeVisible();
    });
});
