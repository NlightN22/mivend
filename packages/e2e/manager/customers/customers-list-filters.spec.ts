import { test, expect } from '@playwright/test';

// Customers list (#344): name suggestions inside the Filter builder, and the credit filter.
test.describe('customers list filters @on:manager-general-director @read-only', () => {
    test('the name filter suggests values from the caller scope and applies one as a chip', async ({
        page,
    }) => {
        await page.goto('/customers');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-shortName').click();

        const value = page.getByTestId('filter-value');
        await value.pressSequentially('E2E');
        const suggestions = page.getByTestId('filter-suggestion');
        await expect(suggestions.first()).toBeVisible({ timeout: 15000 });
        await expect
            .poll(async () =>
                (await suggestions.allInnerTexts()).every(t => t.toLowerCase().includes('e2e')),
            )
            .toBe(true);
        expect(await suggestions.count()).toBeLessThanOrEqual(10);

        const chosen = (await suggestions.first().innerText()).trim();
        await suggestions.first().click();
        await expect(page.getByTestId('filter-picked')).toHaveCount(1);
        await expect(page.getByTestId('filter-picked')).toContainText(chosen);
        await page.getByRole('button', { name: 'Apply filter' }).click();

        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(page.getByRole('row').filter({ hasText: chosen }).first()).toBeVisible();
    });

    test('the picker lists up to ten names on open, before anything is typed', async ({ page }) => {
        await page.goto('/customers');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-shortName').click();
        await page.getByTestId('filter-value').focus();
        const suggestions = page.getByTestId('filter-suggestion');
        await expect(suggestions.first()).toBeVisible({ timeout: 15000 });
        expect(await suggestions.count()).toBeLessThanOrEqual(10);
    });

    test('a credit limit condition shows a chip and survives a reload', async ({ page }) => {
        await page.goto('/customers');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-creditLimit').click();
        await page.getByTestId('filter-operator').selectOption('gt');
        await page.getByTestId('filter-value').fill('1');
        await page.getByRole('button', { name: 'Apply filter' }).click();

        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(page).toHaveURL(/filters=/);
        await page.reload();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
    });

    test('the manager picker shows the first managers on open and narrows them by typing (#377, #416)', async ({
        page,
    }) => {
        await page.goto('/customers');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-manager').click();

        const value = page.getByTestId('filter-value');
        await expect(value).toBeVisible({ timeout: 15000 });
        await value.focus();
        const options = page.getByTestId('filter-suggestion');
        await expect(options.first()).toBeVisible();
        // Ten managers plus the Not specified row; that row shows before the shared list has arrived.
        await expect.poll(() => options.count()).toBeGreaterThan(8);
        expect(await options.count()).toBeLessThanOrEqual(11);

        await value.fill('Manager3');
        await expect(options).toHaveCount(1);
        await value.fill('no-such-manager');
        await expect(page.getByTestId('filter-picker-empty')).toBeVisible();

        await value.fill('Manager3');
        await options.first().click();
        await expect(page.getByTestId('filter-picked')).toHaveCount(1);
        await page.getByRole('button', { name: 'Apply filter' }).click();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
    });

    test('Not specified is a pickable branch value that combines with a named branch', async ({
        page,
    }) => {
        await page.goto('/customers');
        await page.getByTestId('filter-trigger').click();
        await page.getByTestId('filter-column-branch').click();

        await page.getByTestId('filter-value').focus();
        await page
            .locator('[data-testid="filter-suggestion"][data-value="<not-specified>"]')
            .click();
        await page.getByTestId('filter-value').focus();
        await page
            .locator('[data-testid="filter-suggestion"]:not([data-value="<not-specified>"])')
            .first()
            .click();
        await expect(page.getByTestId('filter-picked')).toHaveCount(2);
        await page.getByRole('button', { name: 'Apply filter' }).click();
        await expect(page.getByTestId('filter-chip')).toHaveCount(1);
        await expect(page).toHaveURL(/filters=branch(:|%3A)in/);
    });
});
