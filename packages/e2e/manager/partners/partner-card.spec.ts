import { test, expect } from '@playwright/test';

import {
    PARTNER_ALPHA,
    PARTNER_UNMANAGED,
    SITE_NO_ADDRESS,
    SITE_NO_LOCATION,
    SITE_OK,
} from '../../fixtures/seed-partners';
import { MANAGER_NAME, loadUntil, openPartner, openPartnerTab } from '../../fixtures/partners/ui';

test.describe('partner card @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 90_000 });

    test('the header shows the name, the number and the responsible manager', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const header = page.getByTestId('partner-header');
        await expect(header.getByText(/^Partner number \d+$/)).toBeVisible();
        await expect(header.getByText(MANAGER_NAME, { exact: true })).toBeVisible();
        const responsible = page.getByRole('main').locator('.partner-responsible');
        await expect(
            responsible.getByRole('heading', { name: 'Responsible manager' }),
        ).toBeVisible();
        await expect(responsible.getByText(MANAGER_NAME, { exact: true })).toBeVisible();
    });

    test('the tabs are links, the open one is marked and survives a reload', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        const nav = page.getByRole('main').getByRole('navigation', { name: 'Partner sections' });
        await expect(nav.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute(
            'aria-current',
            'page',
        );
        await openPartnerTab(page, 'Sites');
        await expect(page).toHaveURL(/\?tab=sites$/);
        await loadUntil(page, null, fast =>
            fast(nav.getByRole('link', { name: 'Sites', exact: true })).toHaveAttribute(
                'aria-current',
                'page',
            ),
        );
        await page.goBack();
        await expect(nav.getByRole('link', { name: 'Overview', exact: true })).toHaveAttribute(
            'aria-current',
            'page',
        );
    });

    test('the overview counts link to their tabs', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await page
            .getByRole('main')
            .getByRole('link', { name: /Sites$/ })
            .filter({ hasText: '3' })
            .click();
        await expect(page).toHaveURL(/\?tab=sites$/);
    });

    test('a partner without a manager shows "Not assigned"', async ({ page }) => {
        await openPartner(page, PARTNER_UNMANAGED.name);
        await expect(page.getByTestId('partner-header').getByText('Not assigned')).toBeVisible();
        const main = page.getByRole('main');
        await expect(main.locator('.partner-responsible').getByText('Not assigned')).toBeVisible();
        await expect(main.getByRole('button', { name: 'Assign' })).toBeDisabled();
        await expect(page.getByTestId('partner-attention')).toContainText(
            'No responsible manager is assigned.',
        );
    });

    test('the credit figures are not editable inline and change only through a request', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await openPartnerTab(page, 'Finance');
        const credit = page.getByTestId('partner-credit');
        await expect(credit.getByRole('heading', { name: 'Credit' })).toBeVisible();
        await expect(credit.getByText('Credit limit of the partner')).toBeVisible();
        await expect(credit.getByTestId('partner-credit-limit')).toHaveText('Not set');
        await expect(credit.getByText('Payment term of the partner')).toBeVisible();
        await expect(credit.getByText(/only through the credit-change approval/)).toBeVisible();
        const actions = credit.getByTestId(
            /^partner-credit-(changeLimit|changeTerm|createApproval)$/,
        );
        await expect(actions).toHaveCount(3);
        for (const action of await actions.all()) {
            if (await action.isDisabled()) await expect(action).toHaveAttribute('title', /.+/);
        }
        await expect(credit.getByRole('textbox')).toHaveCount(0);
    });

    test('the counterparties section lists each counterparty with its tax id', async ({ page }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await openPartnerTab(page, 'Structure');
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Counterparties (2)' })).toBeVisible();
        for (const c of PARTNER_ALPHA.counterparties) {
            const item = main.getByTestId('counterparty-row').filter({ hasText: c.shortName });
            await expect(item.getByRole('link', { name: c.shortName })).toBeVisible();
            await expect(item).toContainText(c.inn);
        }
    });

    test('the sites section lists the sites of the counterparties with their defects', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await openPartnerTab(page, 'Sites');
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

    test('the structure tab offers its operations and the history tab is empty', async ({
        page,
    }) => {
        await openPartner(page, PARTNER_ALPHA.name);
        await openPartnerTab(page, 'Structure');
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Structure', exact: true })).toBeVisible();
        for (const name of [
            'Move a counterparty',
            'Split the partner',
            'Merge into another partner',
        ])
            await expect(main.getByRole('button', { name })).toBeEnabled();
        await openPartnerTab(page, 'History');
        await expect(main.getByText('No structure changes yet.')).toBeVisible();
    });
});
