import { test, expect, type Locator, type Page } from '@playwright/test';

import { INN_MISSING } from '../../fixtures/seed-inn';
import { PARTNER_ALPHA, TAX_DEFECT_REPEAT, TAX_DEFECT_SHORT } from '../../fixtures/seed-partners';

const row = (page: Page, name: string): Locator =>
    page.getByRole('main').getByRole('row').filter({ hasText: name });

async function search(page: Page, term: string): Promise<void> {
    await page.goto('/partners/defects?tab=tax-id');
    await page.getByRole('main').getByPlaceholder('Search by name').fill(term);
}

test.describe('tax id defects tab @on:manager-general-director @read-only', () => {
    test('each invalid tax id is listed with its reason, as stored', async ({ page }) => {
        await search(page, 'E2E Taxdefect');
        const main = page.getByRole('main');
        await expect(
            main.getByRole('heading', { level: 1, name: 'Partner data defects' }),
        ).toBeVisible();
        await expect(
            main.getByRole('link', { name: /^Counterparties without a tax id/ }),
        ).toHaveAttribute('aria-current', 'page');
        await expect(row(page, TAX_DEFECT_SHORT.shortName)).toContainText('Wrong length');
        await expect(row(page, TAX_DEFECT_SHORT.shortName)).toContainText(TAX_DEFECT_SHORT.inn!);
        await expect(row(page, TAX_DEFECT_REPEAT.shortName)).toContainText('Repeated digit');
        await expect(row(page, TAX_DEFECT_REPEAT.shortName)).toContainText(TAX_DEFECT_REPEAT.inn!);
    });

    test('a counterparty without any tax id is listed as empty', async ({ page }) => {
        await search(page, INN_MISSING.shortName);
        const missing = row(page, INN_MISSING.shortName);
        await expect(missing).toContainText('Empty');
        await expect(missing).toContainText('—');
    });

    test('the old tax id address opens the tax id tab', async ({ page }) => {
        await page.goto('/partners/tax-id-defects');
        await expect(page).toHaveURL(/\/partners\/defects\?tab=tax-id/);
        await expect(
            page.getByRole('main').getByRole('link', { name: /^Counterparties without a tax id/ }),
        ).toHaveAttribute('aria-current', 'page');
    });

    test('a counterparty with a valid tax id is not listed', async ({ page }) => {
        await search(page, PARTNER_ALPHA.counterparties[0].shortName);
        await expect(page.getByText('No counterparties match the filters')).toBeVisible();
        await expect(row(page, PARTNER_ALPHA.counterparties[0].shortName)).toHaveCount(0);
    });

    test('the page is read-only and a name opens the counterparty', async ({ page }) => {
        await search(page, TAX_DEFECT_SHORT.shortName);
        await expect(row(page, TAX_DEFECT_REPEAT.shortName)).toHaveCount(0);
        await expect(page.getByRole('main').getByText(/the list is read-only/)).toBeVisible();
        await row(page, TAX_DEFECT_SHORT.shortName)
            .getByRole('link', { name: TAX_DEFECT_SHORT.shortName })
            .click();
        await expect(page).toHaveURL(/\/customers\/\d+/);
        await expect(page.getByRole('heading', { name: TAX_DEFECT_SHORT.shortName })).toBeVisible();
    });
});
