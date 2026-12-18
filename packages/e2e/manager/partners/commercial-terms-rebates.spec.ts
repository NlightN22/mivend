import { test, expect, type Locator, type Page } from '@playwright/test';
import { pageTitle } from '../../helpers/page-title';

import { PARTNER_ALPHA } from '../../fixtures/seed-partners';
import { loadUntil } from '../../fixtures/partners/ui';

const searchBox = (page: Page): Locator =>
    page.getByRole('main').getByPlaceholder('Number or partner');

const openRegistry = (page: Page, url = '/commercial-terms/rebates'): Promise<void> =>
    loadUntil(page, url, fast => fast(searchBox(page)).toBeVisible());

test.describe('commercial terms: rebate registry @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('the section opens on the overview and leads to the agreements and settlements', async ({
        page,
    }) => {
        const main = page.getByRole('main');
        await loadUntil(page, '/commercial-terms', fast =>
            fast(main.getByTestId('commercial-tab-rebates')).toBeVisible(),
        );
        await expect(page).toHaveURL(/\/commercial-terms$/);
        await expect(main.getByRole('heading', { name: pageTitle('Overview') })).toBeVisible();
        await main.getByTestId('commercial-tab-rebates').click();
        await expect(page).toHaveURL(/\/commercial-terms\/rebates$/);
        await expect(main.getByRole('heading', { name: 'Retro bonus agreements' })).toBeVisible();
        await expect(main.getByTestId('rebate-agreements-table')).toBeVisible();
        await main.getByTestId('commercial-tab-rebateSettlements').click();
        await expect(page).toHaveURL(/\/commercial-terms\/rebates\/settlements$/);
        await expect(main.getByRole('heading', { name: 'Retro bonus settlements' })).toBeVisible();
        await expect(main.getByTestId('rebate-settlements-table')).toBeVisible();
    });

    test('a search by a partner name is kept in the URL and survives a reload', async ({
        page,
    }) => {
        await openRegistry(page);
        await searchBox(page).fill(PARTNER_ALPHA.name);
        await expect(page).toHaveURL(/ragsearch=/);
        await loadUntil(page, null, fast => fast(searchBox(page)).toHaveValue(PARTNER_ALPHA.name));
    });

    test('Create agreement opens the agreement page, which asks for the partner by search', async ({
        page,
    }) => {
        await openRegistry(page);
        await page.getByTestId('rebate-create').click();
        await expect(page).toHaveURL(/\/commercial-terms\/rebate-agreements\/new$/);
        const picker = page.getByTestId('rebate-partner-picker');
        await picker.getByPlaceholder('Start typing the partner name').fill(PARTNER_ALPHA.name);
        await picker.getByRole('button', { name: 'Choose' }).first().click();
        const form = page.getByTestId('rebate-draft-form');
        await expect(form).toBeVisible();
        await expect(form.getByRole('button', { name: 'Save draft' })).toBeVisible();
        await expect(page.getByRole('dialog')).toHaveCount(0);
    });
});
