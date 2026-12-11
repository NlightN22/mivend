import { test, expect, type Page } from '@playwright/test';

const TABS = [
    {
        tab: 'unmanaged',
        name: /^Partners without a manager/,
        hint: /Active partners with no responsible manager/,
        empty: 'Every partner in your scope has a manager.',
    },
    {
        tab: 'portal-users',
        name: /^Portal users without a partner/,
        hint: /Active portal users whose counterparty has no current partner/,
        empty: 'Every portal user belongs to a counterparty with a partner.',
    },
] as const;

async function rowsOrEmpty(page: Page, empty: string): Promise<void> {
    const main = page.getByRole('main');
    await expect(main.getByRole('row').nth(1).or(main.getByText(empty))).toBeVisible();
}

test.describe('partner data defects tabs @on:manager-general-director @read-only', () => {
    for (const { tab, name, hint, empty } of TABS) {
        test(`the ${tab} tab shows its count and its list or empty state`, async ({ page }) => {
            await page.goto('/partners/defects');
            const main = page.getByRole('main');
            const link = main.getByRole('link', { name });
            await expect(link).toHaveText(/\d+$/);
            await link.click();
            await expect(page).toHaveURL(new RegExp(`tab=${tab}`));
            await expect(link).toHaveAttribute('aria-current', 'page');
            await expect(main.getByText(hint)).toBeVisible();
            await rowsOrEmpty(page, empty);
        });
    }
});
