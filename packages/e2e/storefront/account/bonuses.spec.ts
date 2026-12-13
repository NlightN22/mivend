import { test, expect } from '@playwright/test';

// A published agreement needs the approval service, which e2e does not run (the rebate plugin cannot activate an agreement
// without it), so only the entry point and the empty state are covered; terms and ladder are unit-tested.
test.describe('Bonuses page', () => {
    test('is reachable from the account menu and shows the empty state without a published agreement', async ({
        page,
    }) => {
        await page.goto('/orders');

        const nav = page.getByRole('navigation');
        await nav.getByRole('link', { name: 'Bonuses' }).click();

        await expect(page).toHaveURL(/\/account\/bonuses$/);
        await expect(page.getByRole('heading', { name: 'Bonuses', level: 1 })).toBeVisible();
        await expect(page.getByText('No bonus programs yet')).toBeVisible();
        await expect(page.getByText('Rate steps')).toHaveCount(0);
    });
});
