import { test, expect, type Page } from '@playwright/test';

import { loadUntil } from '../../fixtures/partners/ui';

const TABS = [
    {
        tab: 'unmanaged',
        name: /^Partners without a manager/,
        hint: /Active partners with no responsible manager/,
    },
    {
        tab: 'portal-users',
        name: /^Portal users without a partner/,
        hint: /Active portal users whose counterparty has no current partner/,
    },
] as const;

async function rowsOrEmpty(page: Page): Promise<void> {
    await expect(page.getByRole('main').getByRole('row').nth(1)).toBeVisible();
}

test.describe('partner data defects tabs @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    for (const { tab, name, hint } of TABS) {
        test(`the ${tab} tab shows its count and its list or empty state`, async ({ page }) => {
            const main = page.getByRole('main');
            const link = main.getByRole('link', { name });
            await loadUntil(page, '/partners/defects', fast => fast(link).toHaveText(/\d+$/));
            await link.click();
            await expect(page).toHaveURL(new RegExp(`tab=${tab}`));
            await expect(link).toHaveAttribute('aria-current', 'page');
            await expect(main.getByText(hint)).toBeVisible();
            await rowsOrEmpty(page);
        });
    }
});
