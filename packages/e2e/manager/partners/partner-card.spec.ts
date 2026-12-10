import { test, expect } from '@playwright/test';

import {
    PARTNER_ALPHA,
    PARTNER_UNMANAGED,
    SITE_NO_ADDRESS,
    SITE_NO_LOCATION,
    SITE_OK,
} from '../../fixtures/seed-partners';
import { MANAGER_NAME, openPartner } from '../../fixtures/partners/ui';

test.describe('partner card @on:manager-general-director @read-only', () => {
    test('the header shows the name, the number and the responsible manager', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const main = page.getByRole('main');
        await expect(main.getByText(/^Partner number \d+$/)).toBeVisible();
        await expect(main.getByRole('heading', { name: 'Responsible manager' })).toBeVisible();
        await expect(main.getByText(MANAGER_NAME, { exact: true })).toBeVisible();
    });

    test('a partner without a manager shows "Not assigned"', async ({ page }) => {
        await openPartner(page, PARTNER_UNMANAGED.name);
        await expect(page.getByRole('main').getByText('Not assigned')).toBeVisible();
        await expect(page.getByRole('main').getByRole('button', { name: 'Assign' })).toBeDisabled();
    });

    test('the credit block is read-only and says the figures change only by approval', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const credit = page.getByTestId('partner-credit');
        await expect(credit.getByRole('heading', { name: 'Credit' })).toBeVisible();
        await expect(credit.getByText('Credit limit of the partner')).toBeVisible();
        await expect(credit.getByTestId('partner-credit-limit')).toHaveText('Not set');
        await expect(credit.getByText('Payment term of the partner')).toBeVisible();
        await expect(credit.getByText(/only through the credit-change approval/)).toBeVisible();
        await expect(credit.getByRole('button')).toHaveCount(0);
        await expect(credit.getByRole('textbox')).toHaveCount(0);
    });

    test('the counterparties section lists each counterparty with its tax id', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Counterparties (2)' })).toBeVisible();
        for (const c of PARTNER_ALPHA.counterparties) {
            const item = main
                .locator('.partner-cp__list')
                .getByRole('listitem')
                .filter({ hasText: c.shortName });
            await expect(item.getByRole('link', { name: c.shortName })).toBeVisible();
            await expect(item).toContainText(`Tax id ${c.inn}`);
        }
    });

    test('the sites section lists the sites of the counterparties with their defects', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Sites (3)' })).toBeVisible();
        const ok = main.getByRole('listitem').filter({ hasText: SITE_OK.name });
        await expect(ok).toContainText(SITE_OK.address);
        await expect(ok).toContainText('via counterparty');
        await expect(ok).not.toContainText('No coordinates');
        const noAddress = main.getByRole('listitem').filter({ hasText: SITE_NO_ADDRESS.name });
        await expect(noAddress).toContainText('No address');
        await expect(noAddress).toContainText('No coordinates');
        const noLocation = main.getByRole('listitem').filter({ hasText: SITE_NO_LOCATION.name });
        await expect(noLocation).toContainText(SITE_NO_LOCATION.address);
        await expect(noLocation).toContainText('No coordinates');
    });

    test('the structure section offers its operations and an empty history', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Structure', exact: true })).toBeVisible();
        for (const name of [
            'Move a counterparty',
            'Split the partner',
            'Merge into another partner',
        ])
            await expect(main.getByRole('button', { name })).toBeEnabled();
        await expect(main.getByText('No structure changes yet.')).toBeVisible();
    });
});
